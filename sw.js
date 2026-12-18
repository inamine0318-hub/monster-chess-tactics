// オフラインでも遊べるようにするサービスワーカー。
// ネット優先：つながっていれば常に最新版を取りに行き、取れたらキャッシュを更新する。
// 圏外のときだけキャッシュから出す（push した更新がすぐ反映されるように）。
const CACHE = 'mct-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/style.css', 'css/pixel.css',
  'js/rules.js', 'js/ai.js', 'js/campaign.js', 'js/icons.js', 'js/pixelart.js',
  'js/sound.js', 'js/bgm.js', 'js/ui.js',
  'assets/logo.png', 'assets/logo.webp',
  'assets/icons/icon-180.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
