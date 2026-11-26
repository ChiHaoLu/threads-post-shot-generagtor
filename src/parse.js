// Parse the HTML of https://www.threads.com/@user/post/CODE/embed into data.
//
// The embed page renders one block per post. A plain post has one block; a
// reply has the parent post first (with a thread line) and the reply last.
// Each block looks like:
//   .OuterContainer
//     .AvatarContainer img
//     .HeaderContainer .HeaderLink span   (username) + optional .VerifiedBadge
//     .BodyContainer | .BodyContainerNoThreadLine
//       .BodyTextContainer                (text)
//       .MediaScrollContainer img / video (media)
//       .Timestamp                        ("12:00 PM · Dec 3, 2025", Pacific time)
//       .ActionBarIcon × 4                (like, reply, repost, share; count optional)

export function parseEmbed(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = [...doc.querySelectorAll('.OuterContainer')];
  const posts = blocks.map(parseBlock).filter((p) => p.username);
  if (!posts.length) {
    throw new Error('抓不到貼文內容：貼文可能已刪除、設為私人，或 Threads 改了格式。');
  }
  return posts;
}

function parseBlock(block) {
  const body =
    block.querySelector('.BodyContainer, .BodyContainerNoThreadLine') ||
    // fall back to the next sibling in case the markup is not nested
    block.nextElementSibling;

  const textEl = body?.querySelector('.BodyTextContainer');
  let text = '';
  if (textEl) {
    textEl.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    text = textEl.textContent.trim();
  }

  const media = [];
  body?.querySelectorAll('img, video').forEach((el) => {
    if (el.closest('.AvatarContainer')) return;
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src');
      if (src && /^https:/.test(src)) media.push({ type: 'image', src });
    } else {
      const src = el.querySelector('source')?.getAttribute('src') || el.getAttribute('src');
      const poster = el.getAttribute('poster');
      if (src) media.push({ type: 'video', src, poster });
    }
  });

  const counts = [...(body?.querySelectorAll('.ActionBarIcon') ?? [])].map(
    (icon) => icon.querySelector('.ActionBarCount')?.textContent.trim() || ''
  );
  while (counts.length < 4) counts.push('');

  const rawTime = body?.querySelector('.Timestamp')?.textContent.trim() || '';

  return {
    username: block.querySelector('.HeaderLink span, .HeaderLink')?.textContent.trim() || '',
    avatar: block.querySelector('.AvatarContainer img')?.getAttribute('src') || '',
    verified: !!block.querySelector('.VerifiedBadge'),
    text,
    media,
    counts: { like: counts[0], reply: counts[1], repost: counts[2], share: counts[3] },
    rawTime,
    date: parsePacificTime(rawTime),
  };
}

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

/** "12:00 PM · Dec 3, 2025" (America/Los_Angeles) → Date, or null. */
export function parsePacificTime(str) {
  const m = str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*·\s*([A-Z][a-z]{2})\w*\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return null;
  let hour = Number(m[1]) % 12;
  if (m[3] === 'PM') hour += 12;
  const month = MONTHS[m[4]];
  if (month === undefined) return null;
  const wall = Date.UTC(Number(m[6]), month, Number(m[5]), hour, Number(m[2]));

  // Pacific is UTC-8 (PST) or UTC-7 (PDT). Pick the offset that round-trips.
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  });
  for (const offset of [7, 8]) {
    const candidate = new Date(wall + offset * 3600_000);
    const p = Object.fromEntries(fmt.formatToParts(candidate).map((x) => [x.type, x.value]));
    if (Number(p.hour) === hour && Number(p.minute) === Number(m[2]) && Number(p.day) === Number(m[5])) {
      return candidate;
    }
  }
  return new Date(wall + 8 * 3600_000);
}
