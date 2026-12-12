// Service worker: cache aplikasi agar bisa dibuka offline. API tidak di-cache.
const V = 'jpos-v173', ASSETS = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css', 'js/device.js', 'fonts/inter-Regular.woff2', 'fonts/inter-Medium.woff2', 'fonts/inter-SemiBold.woff2', 'fonts/inter-Bold.woff2', 'fonts/inter-ExtraBold.woff2',
  'fonts/poppins-400.woff2', 'fonts/poppins-500.woff2', 'fonts/poppins-600.woff2', 'fonts/poppins-700.woff2', 'fonts/manrope-400.woff2', 'fonts/manrope-500.woff2', 'fonts/manrope-600.woff2', 'fonts/manrope-700.woff2', 'fonts/space-grotesk-400.woff2', 'fonts/space-grotesk-500.woff2', 'fonts/space-grotesk-600.woff2', 'fonts/space-grotesk-700.woff2',
  'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/xlsx.full.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'vendor/zxing.min.js', 'vendor/qrcode.js',
  ...['core', 'ico', 'ux', 'native', 'net', 'ota', 'charts', 'print', 'faktur', 'pos', 'guard', 'prod', 'outlet', 'report', 'export', 'team', 'face', 'bio', 'absen', 'buy', 'kas', 'kirim', 'retur', 'field', 'target', 'pay', 'shift', 'lapor', 'kios', 'mitra', 'kanvas', 'gaji', 'gps', 'track', 'order', 'barcode', 'pusat', 'hub', 'web', 'chat', 'xls', 'perm', 'dash', 'online', 'ana', 'kunj', 'jadwal', 'ana2', 'buyer', 'demo', 'main'].map((n) => 'js/' + n + '.js')];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x != V).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method != 'GET' || u.pathname.startsWith('/api/')) return;
  if (u.origin == location.origin) { // jaringan dulu (agar update cepat), cache bila offline
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
  } else if (/tile\.openstreetmap/.test(u.host)) {
    e.respondWith(caches.open(V + '-t').then((c) => c.match(e.request).then((r) => r || fetch(e.request).then((n) => { c.put(e.request, n.clone()); return n; }).catch(() => new Response('', { status: 504 })))));
  }
});
