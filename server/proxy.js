// Shared proxy logic used by both the Vite dev/preview server and the Vercel
// functions in /api. Everything returns a standard web `Response`.
//
// Why a proxy at all: threads.com does not send CORS headers, and the images
// on Meta's CDN would taint the <canvas> used to export the JPG. So the
// browser asks us, we fetch from Threads, and we hand the bytes back from our
// own origin.

const THREADS_HOST = /^(www\.)?threads\.(com|net)$/i;
const MEDIA_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const MAX_HTML_BYTES = 2 * 1024 * 1024;

/**
 * Turn any Threads post URL into { username, code }.
 * Accepts threads.com / threads.net, with or without www, query strings,
 * trailing "/media", "/embed", etc.
 */
export function parseThreadsUrl(input) {
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !THREADS_HOST.test(url.hostname)) return null;
  const m = url.pathname.match(/^\/@([A-Za-z0-9._]+)\/post\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  return { username: m[1], code: m[2] };
}

/** Is this a share link like https://www.threads.com/share/F693gyv5M ? */
export function isShareUrl(input) {
  try {
    const url = new URL(String(input).trim());
    return THREADS_HOST.test(url.hostname) && /^\/share\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

/** Follow a /share/ link's redirect to the real /@user/post/CODE URL. */
async function resolveShareUrl(input) {
  const url = new URL(String(input).trim());
  const res = await fetch(`https://www.threads.com${url.pathname}`, { redirect: 'manual' });
  const location = res.headers.get('location');
  return location ? parseThreadsUrl(new URL(location, 'https://www.threads.com').href) : null;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/**
 * GET /api/embed?url=<threads post url or /share/ link>  →  raw embed HTML (text/html)
 * The resolved post is reported in the x-threads-user / x-threads-code headers.
 */
export async function handleEmbed(requestUrl) {
  const target = new URL(requestUrl).searchParams.get('url');
  let parsed = parseThreadsUrl(target);
  if (!parsed && isShareUrl(target)) {
    try {
      parsed = await resolveShareUrl(target);
    } catch (err) {
      return json(502, { error: `無法解析分享連結：${err.message}` });
    }
    if (!parsed) return json(404, { error: '分享連結沒有指向任何貼文（可能已失效）' });
  }
  if (!parsed) return json(400, { error: '不是有效的 Threads 貼文網址' });

  const embedUrl = `https://www.threads.com/@${parsed.username}/post/${parsed.code}/embed`;
  let upstream;
  try {
    upstream = await fetch(embedUrl, {
      headers: { 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' },
      redirect: 'follow',
    });
  } catch (err) {
    return json(502, { error: `連不到 Threads：${err.message}` });
  }
  if (!upstream.ok) return json(upstream.status === 404 ? 404 : 502, { error: `Threads 回應 ${upstream.status}` });

  const buf = await upstream.arrayBuffer();
  if (buf.byteLength > MAX_HTML_BYTES) return json(502, { error: 'Threads 回應過大' });

  return new Response(buf, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
      // tells the frontend which post this was (matters for /share/ links)
      'x-threads-user': parsed.username,
      'x-threads-code': parsed.code,
    },
  });
}

/** GET /api/media?url=<cdninstagram/fbcdn url>  →  the image / video bytes */
export async function handleMedia(requestUrl, rangeHeader) {
  const target = new URL(requestUrl).searchParams.get('url');
  let url;
  try {
    url = new URL(target);
  } catch {
    return json(400, { error: 'bad url' });
  }
  if (url.protocol !== 'https:' || !MEDIA_HOST.test(url.hostname)) {
    return json(400, { error: 'host not allowed' });
  }

  const headers = {};
  if (rangeHeader) headers.range = rangeHeader;
  let upstream;
  try {
    upstream = await fetch(url, { headers });
  } catch (err) {
    return json(502, { error: err.message });
  }
  if (!upstream.ok && upstream.status !== 206) return json(502, { error: `media ${upstream.status}` });

  const out = new Headers({ 'cache-control': 'public, max-age=86400' });
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
