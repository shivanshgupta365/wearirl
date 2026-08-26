const CACHE = 'wearirl-local-assets-v2';
const ASSETS = [
  '/mediapipe/face_landmarker.task',
  '/mediapipe/pose_landmarker_lite.task',
  '/mediapipe/hand_landmarker.task',
  '/mediapipe/selfie_multiclass_256x256.tflite',
  '/mediapipe/wasm/vision_wasm_internal.js',
  '/mediapipe/wasm/vision_wasm_internal.wasm',
  '/demo/eyewear-sun.svg', '/demo/eyewear-round.svg', '/demo/eyewear-clear.svg',
  '/demo/head-cap.svg', '/demo/head-beanie.svg', '/demo/head-bucket.svg',
  '/demo/top-jacket-blue.svg', '/demo/top-bomber.svg', '/demo/top-overshirt.svg',
  '/demo/nail-blue.svg', '/demo/nail-chrome.svg', '/demo/nail-ink.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('wearirl-local-assets-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/mediapipe/') || url.pathname.startsWith('/demo/')) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => { const copy = response.clone(); void caches.open(CACHE).then((cache) => cache.put(event.request, copy)); return response; })));
  }
});
