const CACHE_NAME = 'task-planner-v9-9';
const APP_SHELL = ['./', './index.html', './src/styles/ui.css?v=9', './src/styles/fx.css?v=9', './src/styles/scenes.css?v=9', './src/scenes.js?v=9', './src/theme.js?v=9', './src/app.js?v=9', './src/palette.js?v=9', './src/core/store.js', './icons/icon.svg', './icons/icon-192.png', './src/modules/agents/agents.js', './src/modules/agents/mac.js', './src/modules/quality/quality.js', './src/core/state.js', './src/modules/sources/ingest.js', './src/modules/requirements/reqparse.js', './src/modules/figma/figma.js', './src/modules/comparison/compare.js', './src/modules/planning/estimate.js', './src/modules/export/export.js', './manifest.webmanifest', './samples/URD-mau.md', './samples/figma-danh-sach.txt'];

// Pages cho trình duyệt giữ file 10 phút; không hỏi lại server thì HTML mới sẽ chạy với CSS/JS cũ.
const REVALIDATE = { cache: 'no-cache' };
const LIBRARY_ORIGINS = ['https://cdnjs.cloudflare.com', 'https://cdn.sheetjs.com', 'https://cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(APP_SHELL.map((file) => cache.add(new Request(file, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('task-planner-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, REVALIDATE);
        if (response.ok) (await caches.open(CACHE_NAME)).put('./index.html', response.clone());
        return response;
      } catch (error) {
        const cached = await caches.match('./index.html') || await caches.match('./');
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  if (LIBRARY_ORIGINS.includes(url.origin)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request.mode === 'no-cors' ? new Request(request, { mode: 'cors', credentials: 'omit' }) : request);
      if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    })());
    return;
  }

  if (sameOrigin) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, REVALIDATE);
        if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
        return response;
      } catch (error) {
        const cached = await caches.match(request);
        if (cached) return cached;
        throw error;
      }
    })());
  }
});
