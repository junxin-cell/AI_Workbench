/* 个人工作台 Service Worker
 * 策略（v2 起改为网络优先，避免手机端拿到改版前的旧缓存样式）：
 * - 静态资源（页面/样式/脚本/图标）：网络优先，成功后更新缓存，失败时回退缓存（离线可用）
 * - /api/* 数据接口：永远走网络（数据要最新），网络失败时返回离线提示
 */
const CACHE = 'workbench-v2';
const STATIC_ASSETS = ['/', '/index.html', '/style.css', '/app.js', '/manifest.json', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  /* API 数据请求：直接走网络，失败给离线 JSON */
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request).catch(() =>
        new Response(JSON.stringify({ error: 'OFFLINE', message: '电脑上的工作台服务未运行，请先在电脑上启动服务' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    );
    return;
  }

  /* 静态资源：网络优先（保证最新），失败回退缓存 */
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(e.request))
  );
});
