import { toJpeg, toBlob } from 'html-to-image';
import './style.css';
import { parseEmbed } from './parse.js';
import { hydratePosts } from './media.js';
import { renderCard, formatTime } from './render.js';

const DEFAULT_TEMPLATE = '資料來源 [threads @{user}]({url})';
const $ = (id) => document.getElementById(id);

const ui = {
  form: $('form'),
  url: $('url'),
  go: $('go'),
  status: $('status'),
  result: $('result'),
  preview: $('preview'),
  time: $('opt-time'),
  theme: $('opt-theme'),
  actions: $('opt-actions'),
  parent: $('opt-parent'),
  parentWrap: $('opt-parent-wrap'),
  download: $('download'),
  copyImage: $('copy-image'),
  sourceText: $('source-text'),
  sourceTemplate: $('source-template'),
  copySource: $('copy-source'),
};

let state = null; // { username, code, url, posts }

// ---------- persisted preferences ----------
const prefs = JSON.parse(localStorage.getItem('tp-prefs') || '{}');
ui.time.value = prefs.time || 'relative';
ui.theme.value = prefs.theme || 'gray';
ui.actions.checked = prefs.actions ?? true;
ui.sourceTemplate.value = prefs.template || DEFAULT_TEMPLATE;
function savePrefs() {
  localStorage.setItem(
    'tp-prefs',
    JSON.stringify({
      time: ui.time.value,
      theme: ui.theme.value,
      actions: ui.actions.checked,
      template: ui.sourceTemplate.value,
    })
  );
}

// ---------- helpers ----------
function parseUrl(input) {
  try {
    const u = new URL(input.trim());
    if (!/^(www\.)?threads\.(com|net)$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/@([A-Za-z0-9._]+)\/post\/([A-Za-z0-9_-]+)/);
    if (m) return { username: m[1], code: m[2] };
    // share links (https://www.threads.com/share/XXXX) are resolved by the server
    if (/^\/share\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) return { share: true };
    return null;
  } catch {
    return null;
  }
}

function setStatus(msg, kind = '') {
  ui.status.textContent = msg;
  ui.status.className = `status ${kind}`;
}

function flash(button, text) {
  const original = button.dataset.label || button.textContent;
  button.dataset.label = original;
  button.textContent = text;
  clearTimeout(button._t);
  button._t = setTimeout(() => (button.textContent = original), 1500);
}

// ---------- rendering ----------
function visiblePosts() {
  if (!state) return [];
  return ui.parent.checked ? state.posts : state.posts.slice(-1);
}

function render() {
  if (!state) return;
  ui.preview.replaceChildren(
    renderCard(visiblePosts(), {
      theme: ui.theme.value,
      timeMode: ui.time.value,
      showActions: ui.actions.checked,
    })
  );
  fitPreview();
  updateSource();
}

// Shrink the on-screen preview on narrow screens. The card itself keeps its
// fixed width, so the exported JPG is always the same size.
function fitPreview() {
  const card = ui.preview.firstElementChild;
  if (!card) return;
  ui.preview.style.transform = '';
  ui.preview.style.height = '';
  const available = ui.preview.parentElement.clientWidth - 2 * parseFloat(getComputedStyle(ui.preview.parentElement).paddingLeft);
  const scale = Math.min(1, available / card.offsetWidth);
  if (scale < 1) {
    ui.preview.style.transform = `scale(${scale})`;
    ui.preview.style.height = `${card.offsetHeight * scale}px`;
  }
}
window.addEventListener('resize', fitPreview);

function updateSource() {
  if (!state) return;
  const target = state.posts[state.posts.length - 1];
  const date = formatTime(target.date, 'date');
  ui.sourceText.value = (ui.sourceTemplate.value || DEFAULT_TEMPLATE)
    .replaceAll('{user}', state.username)
    .replaceAll('{url}', state.url)
    .replaceAll('{date}', date);
}

// ---------- fetch ----------
async function load(input) {
  const parsed = parseUrl(input);
  if (!parsed) {
    setStatus(
      '請貼上 Threads 貼文網址，例如 https://www.threads.com/@username/post/XXXXXXXX 或 https://www.threads.com/share/XXXXXXXX',
      'error'
    );
    return;
  }
  ui.go.disabled = true;
  setStatus('抓取貼文中…');
  try {
    const res = await fetch(`/api/embed?url=${encodeURIComponent(input.trim())}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `伺服器回應 ${res.status}`);
    }
    // the server reports which post it fetched (needed for /share/ links)
    const code = res.headers.get('x-threads-code') || parsed.code;
    const posts = parseEmbed(await res.text());
    setStatus('載入圖片中…');
    await hydratePosts(posts);

    // the last block is the post the URL points at; trust the page for the username
    const username = posts[posts.length - 1].username || res.headers.get('x-threads-user') || parsed.username;
    state = {
      username,
      code,
      url: `https://www.threads.com/@${username}/post/${code}`,
      posts,
    };
    ui.parentWrap.hidden = posts.length < 2;
    ui.parent.checked = true;
    ui.result.hidden = false;
    render();
    setStatus(posts.length > 1 ? '完成：這是一則留言，已一併顯示原貼文。' : '完成', 'ok');
  } catch (err) {
    console.error(err);
    setStatus(err.message || String(err), 'error');
  } finally {
    ui.go.disabled = false;
  }
}

// ---------- export ----------
async function exportOptions() {
  const node = ui.preview.firstElementChild;
  return {
    node,
    opts: { pixelRatio: 3, quality: 0.95, backgroundColor: '#ffffff', cacheBust: false },
  };
}

ui.download.addEventListener('click', async () => {
  if (!state) return;
  const { node, opts } = await exportOptions();
  try {
    const dataUrl = await toJpeg(node, opts);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `threads_${state.username}_${state.code}.jpg`;
    a.click();
    flash(ui.download, '已下載');
  } catch (err) {
    console.error(err);
    setStatus(`輸出圖片失敗：${err.message || err}`, 'error');
  }
});

ui.copyImage.addEventListener('click', async () => {
  if (!state) return;
  const { node, opts } = await exportOptions();
  try {
    // Safari needs the ClipboardItem to be created synchronously with a promise
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(node, opts) })]);
    flash(ui.copyImage, '已複製');
  } catch (err) {
    console.error(err);
    setStatus(`這個瀏覽器不支援複製圖片，請改用下載。`, 'error');
  }
});

ui.copySource.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ui.sourceText.value);
  } catch {
    ui.sourceText.select();
    document.execCommand('copy');
  }
  flash(ui.copySource, '已複製');
});

// ---------- events ----------
ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  load(ui.url.value);
});
for (const input of [ui.time, ui.theme, ui.actions, ui.parent]) {
  input.addEventListener('change', () => {
    savePrefs();
    render();
  });
}
ui.sourceTemplate.addEventListener('input', () => {
  savePrefs();
  updateSource();
});

// Allow ?url=... deep links
const initial = new URLSearchParams(location.search).get('url');
if (initial) {
  ui.url.value = initial;
  load(initial);
}
