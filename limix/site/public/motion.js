'use strict';
const mediaRoot = '/media';
const landing = mediaRoot + '/landing/videos/';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 767px)');
const touchScreen = matchMedia('(pointer: coarse)');
const inlinePlayback =
  'playsInline' in HTMLVideoElement.prototype &&
  !(navigator.maxTouchPoints && /\bwv\b|Zalo|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent));
let scrolling = false;
let settleTimer;
function preparePreview(video) {
  video.muted = video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('webkit-playsinline', '');
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  video.tabIndex = -1;
}
const stage = document.querySelector('#film');
const playlist = [4, 2, 5, 8, 3, 6, 7, 1];
let current = 0;
let visible = true;
let advance, preload;
function makeLayer(id) {
  const layer = document.createElement('video');
  preparePreview(layer);
  layer.loop = true;
  layer.preload = 'none';
  layer.dataset.clip = id;
  stage.append(layer);
  return layer;
}
const layers = playlist.map(makeLayer);
function loadLayer(index) {
  const video = layers[index];
  const path = landing + 'hero-' + playlist[index] + (phone.matches ? '-m' : '') + '.mp4';
  if (video.getAttribute('src') !== path) {
    video.preload = 'auto';
    video.src = path;
  }
  return video;
}
function canAnimate() {
  return (
    inlinePlayback &&
    !scrolling &&
    !document.querySelector('#studioAccount[open]') &&
    visible &&
    !document.hidden &&
    !reducedMotion.matches
  );
}
function playLayer(index) {
  if (!canAnimate()) return;
  const video = loadLayer(index);
  current = index;
  video
    .play()
    .then(() => {
      if (!canAnimate() || index !== current) {
        video.pause();
        return;
      }
      for (const layer of layers) {
        layer.classList.toggle('show', layer === video);
        if (layer !== video) layer.pause();
      }
    })
    .catch(() => {});
  clearTimeout(preload);
  clearTimeout(advance);
  const next = (index + 1) % layers.length;
  preload = setTimeout(() => loadLayer(next), 3500);
  advance = setTimeout(() => playLayer(next), 7000);
}
function syncPlayback() {
  clearTimeout(advance);
  clearTimeout(preload);
  if (canAnimate()) playLayer(current);
  else layers.forEach((layer) => layer.pause());
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  syncPlayback();
}).observe(stage);
document.addEventListener('visibilitychange', syncPlayback);
phone.addEventListener('change', syncPlayback);
reducedMotion.addEventListener('change', syncPlayback);
function updateClip(video) {
  if (video.dataset.visible === 'yes' && inlinePlayback && !document.hidden && !reducedMotion.matches) {
    if (scrolling) return;
    if (!video.src) video.src = video.dataset.src;
    if (video.paused) video.play().catch(() => {});
  } else video.pause();
}
function syncClips() {
  document.querySelectorAll('video[data-autoplay]').forEach(updateClip);
}
document.addEventListener('visibilitychange', syncClips);
reducedMotion.addEventListener('change', syncClips);
const clips = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      if (!target.isConnected) continue;
      target.dataset.visible = isIntersecting && intersectionRatio >= 0.15 ? 'yes' : 'no';
      updateClip(target);
    }
  },
  { threshold: 0.15 },
);
document.querySelector('main').addEventListener(
  'scroll',
  () => {
    if (!touchScreen.matches && !phone.matches) return;
    if (!scrolling) {
      scrolling = true;
      clearTimeout(advance);
      clearTimeout(preload);
    }
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      scrolling = false;
      syncClips();
      syncPlayback();
    }, 180);
  },
  { capture: true, passive: true },
);
function connectClips(root) {
  root.querySelectorAll('video[data-src]').forEach((video) => {
    preparePreview(video);
    clips.observe(video);
  });
}
function swapClips(root, markup) {
  root.querySelectorAll('video').forEach((video) => {
    clips.unobserve(video);
    video.pause();
  });
  root.innerHTML = markup;
  connectClips(root);
}
document.addEventListener(
  'error',
  (e) => {
    if (e.target.matches?.('img.media,video[data-src]')) e.target.hidden = true;
  },
  true,
);
const extraClips = ['cine-03', 'cine-04', 'aigc-01', 'aigc-03', 'aigc-04', 'aigc-02'];
function thumbnail(id, path, extra = '', format = 'webp') {
  return picture(id).replace(
    '</i>',
    `<img class="media" loading="eager" alt="" src="${mediaRoot}/${path}.${format}">${extra}</i>`,
  );
}
function clip(id, path, overlay = '', auto = true) {
  return picture(id).replace(
    '</i>',
    `<video poster="${mediaRoot}/${path}.preview.webp" data-src="${mediaRoot}/${path}.mp4" muted loop playsinline preload="none" ${auto ? 'data-autoplay' : ''}></video>${overlay}</i>`,
  );
}
const trendingImages = [
  'muse-ai-animation',
  'muse-video-2',
  'muse-video-editor',
  'ai-video-extender',
  'kling-4-5',
  'seedance-2-6',
  'ai-dance-generator',
  'animate-old-photos',
  'happywan',
  'ai-cat-dance',
  'text-to-image',
  'cartoon-video-generator',
];
const promptImages = [
  'models/muse-video-2-tennis',
  'models/kling-4-5-diner',
  'models/happywan-bookshop',
  'effects/fruit-talking-banana',
  'effects/santa-message',
  'models/seedance-2-5-vertical',
  'models/grok-imagine-barista',
  'models/kling-4-5-anime',
];
const navImages = [
  [],
  ['models/thumbs/muse-video-editor', 'models/thumbs/ai-video-extender'],
  ['models/thumbs/text-to-image', 'models/thumbs/image-to-image'],
  [
    'effects/thumbs/elf-caught-on-camera',
    'effects/thumbs/ai-animated-generator',
    'effects/thumbs/santa-caught-on-camera',
    'effects/thumbs/animated-christmas-card',
  ],
];
const modelVideos = [
  'seedance-2-6-wok',
  'muse-video-2-busker',
  'kling-4-5-conductor',
  'happywan-village',
  'grok-imagine-vendor',
  'wan-3-0-barista',
  'gemini-omni-mug',
];
const sampleVideos = ['cine-03', 'aigc-02', 'aigc-04', 'aigc-01', 'cine-04', 'cine-01', 'cine-02', 'aigc-03'];
const mosaicVideos = [
  'aigc-01',
  'cine-03',
  'aigc-02',
  'cine-04',
  'aigc-03',
  'cine-01',
  'aigc-04',
  'cine-02',
  'aigc-01',
  'cine-04',
  'cine-03',
  'aigc-02',
];
