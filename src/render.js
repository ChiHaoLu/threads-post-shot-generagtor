// Build the Threads-style card DOM from parsed posts.
// All images are passed in already converted to data: URLs so the JPG export
// never touches a cross-origin resource.

const ICONS = {
  // Icons adapted from Lucide (ISC license)
  like: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  reply: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  repost: '<path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/>',
  share: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
};

const VERIFIED =
  '<svg class="tp-verified" viewBox="0 0 40 40" width="14" height="14" aria-label="Verified"><circle cx="20" cy="20" r="20" fill="#0095F6"/><path d="M12 20.5l5.2 5.2L28.5 14.5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const PLAY =
  '<div class="tp-play"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M8 5.5v13l11-6.5z" fill="#fff"/></svg></div>';

function el(tag, className, html) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

export function formatTime(date, mode, now = new Date()) {
  if (!date || mode === 'none') return '';
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (mode === 'date') return ymd;
  if (mode === 'datetime') return `${ymd} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  // relative, same style as the Threads app
  const s = Math.max(0, (now - date) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return ymd;
}

function renderMedia(media) {
  const wrap = el('div', `tp-media tp-media-${media.length > 3 ? 'grid' : 'row'}`);
  for (const m of media) {
    const item = el('div', 'tp-media-item');
    const ar = m.width && m.height ? m.width / m.height : 1;
    if (media.length === 1) {
      // keep very tall images from taking over the whole screenshot
      item.style.aspectRatio = String(Math.max(ar, 0.75));
    } else if (media.length <= 3) {
      // equal heights, widths proportional to aspect ratio
      item.style.flex = `${ar} 1 0`;
      item.style.aspectRatio = String(ar);
    }
    if (m.dataUrl) {
      const img = el('img');
      img.src = m.dataUrl;
      img.alt = '';
      item.append(img);
    } else {
      item.classList.add('tp-media-missing');
    }
    if (m.type === 'video') item.insertAdjacentHTML('beforeend', PLAY);
    wrap.append(item);
  }
  return wrap;
}

function renderActions(counts) {
  const bar = el('div', 'tp-actions');
  for (const key of ['like', 'reply', 'repost', 'share']) {
    const a = el('span', 'tp-action');
    a.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[key]}</svg>`;
    if (counts[key]) {
      const c = el('span', 'tp-count');
      c.textContent = counts[key];
      a.append(c);
    }
    bar.append(a);
  }
  return bar;
}

/**
 * @param posts  parsed posts (parent first, target post last) with media[].dataUrl and avatarDataUrl
 * @param opts   { theme, timeMode, showActions }
 */
export function renderCard(posts, opts) {
  const card = el('div', `tp-card tp-theme-${opts.theme}`);
  posts.forEach((post, i) => {
    const isLast = i === posts.length - 1;
    const row = el('div', `tp-post${isLast ? '' : ' tp-has-line'}`);

    const left = el('div', 'tp-left');
    const avatar = el('div', 'tp-avatar');
    if (post.avatarDataUrl) {
      const img = el('img');
      img.src = post.avatarDataUrl;
      img.alt = '';
      avatar.append(img);
    }
    left.append(avatar);
    if (!isLast) left.append(el('div', 'tp-line'));

    const right = el('div', 'tp-right');
    const head = el('div', 'tp-head');
    const user = el('span', 'tp-user');
    user.textContent = post.username;
    head.append(user);
    if (post.verified) head.insertAdjacentHTML('beforeend', VERIFIED);
    const time = formatTime(post.date, opts.timeMode);
    if (time) {
      const t = el('span', 'tp-time');
      t.textContent = time;
      head.append(t);
    }
    right.append(head);

    if (post.text) {
      const text = el('div', 'tp-text');
      text.textContent = post.text;
      right.append(text);
    }
    if (post.media.length) right.append(renderMedia(post.media));
    if (opts.showActions) right.append(renderActions(post.counts));

    row.append(left, right);
    card.append(row);
  });
  return card;
}
