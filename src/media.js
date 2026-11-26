// Load remote media through our own /api/media proxy and turn it into data:
// URLs, so html-to-image can draw it without tainting the canvas.

const proxied = (url) => `/api/media?url=${encodeURIComponent(url)}`;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function imageSize(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = src;
  });
}

export async function loadImage(url) {
  const res = await fetch(proxied(url));
  if (!res.ok) throw new Error(`image ${res.status}`);
  const dataUrl = await blobToDataUrl(await res.blob());
  return { dataUrl, ...(await imageSize(dataUrl)) };
}

/** Grab an early frame of a video as a JPEG data URL. */
export function loadVideoFrame(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const timer = setTimeout(() => reject(new Error('video timeout')), 20000);
    video.onloadeddata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
    };
    video.onseeked = () => {
      clearTimeout(timer);
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.92), width: canvas.width, height: canvas.height });
      video.removeAttribute('src');
      video.load();
    };
    video.onerror = () => {
      clearTimeout(timer);
      reject(new Error('video load failed'));
    };
    video.src = proxied(url);
  });
}

/** Fill in avatarDataUrl and media[].dataUrl/width/height on every post. */
export async function hydratePosts(posts) {
  const jobs = [];
  for (const post of posts) {
    if (post.avatar) {
      jobs.push(loadImage(post.avatar).then((r) => (post.avatarDataUrl = r.dataUrl), () => {}));
    }
    for (const m of post.media) {
      const job =
        m.type === 'image'
          ? loadImage(m.src)
          : m.poster
            ? loadImage(m.poster)
            : loadVideoFrame(m.src);
      jobs.push(job.then((r) => Object.assign(m, r), () => {}));
    }
  }
  await Promise.all(jobs);
  return posts;
}
