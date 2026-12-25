// 我的材料庫：離線用的快取
// - APP 畫面：有網路時拿最新版（順便存一份），沒網路、或 1.5 秒內連不上時用存下來的那份。
// - 照片縮圖：看過的照片（APP 也會在背景先存好）會存起來，離線時也看得到（最多 1000 張，舊的會自動清掉）。
//   離線時如果沒有同樣大小的縮圖，就拿同一張照片其他大小的來用。
// - 檢查新版本（index.html?v=…）一律走網路。
// - 只清掉材料庫自己的舊快取，同一個網站上的「我的鉤織小屋」不受影響。
// - 資料不經過這裡：資料由 APP 自己存在裝置上，送到後台的請求（POST）不快取。
var SHELL = 'ml-shell-v4', PHOTOS = 'ml-photos-v1', MAX_PHOTOS = 1000;
var FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return Promise.all(FILES.map(function (f) { return c.add(new Request(f, { cache: 'reload' })).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^ml-/.test(k) && k !== SHELL && k !== PHOTOS; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function trim() {
  return caches.open(PHOTOS).then(function (c) {
    return c.keys().then(function (ks) { return Promise.all(ks.slice(0, Math.max(0, ks.length - MAX_PHOTOS)).map(function (k) { return c.delete(k); })); });
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    // APP 檢查有沒有新版時（網址帶 ?v=），一定要去網路拿，不能用存起來的舊版
    if (url.searchParams.has('v') || req.cache === 'no-store') { e.respondWith(fetch(req, { cache: 'no-store' })); return; }
    if (req.mode === 'navigate') {
      var isApp = /\/(index\.html)?$/.test(url.pathname);
      var old = function () { return caches.open(SHELL).then(function (c) { return c.match('./index.html').then(function (r) { return r || c.match('./'); }); }); };
      var net = fetch(req, { cache: 'no-store' }).then(function (res) {
        if (!res.ok || !isApp) return res;
        var cp = res.clone(); return caches.open(SHELL).then(function (c) { return c.put('./index.html', cp); }).catch(function () {}).then(function () { return res; });
      });
      e.waitUntil(net.catch(function () {}));
      // 網路慢的時候最多等 1.5 秒，就先用存起來的畫面打開；新的下載好會存起來，APP 也會自己檢查新版
      e.respondWith(new Promise(function (ok, no) {
        var t = isApp ? setTimeout(function () { old().then(function (r) { if (r) ok(r); }); }, 1500) : 0;
        net.then(function (r) { clearTimeout(t); ok(r); }, function (err) { clearTimeout(t); old().then(function (r) { if (r) ok(r); else no(err); }); });
      }));
      return;
    }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res.ok) { var cp = res.clone(); caches.open(SHELL).then(function (c) { c.put(req, cp); }); }
        return res;
      });
      return hit || net;
    }));
    return;
  }
  if ((url.hostname === 'drive.google.com' && url.pathname === '/thumbnail') || /googleusercontent\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(PHOTOS).then(function (c) {
      return c.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res.ok || res.type === 'opaque') { c.put(req, res.clone()).then(trim).catch(function () {}); }
          return res;
        }).catch(function (err) {
          // 離線：找同一張照片（同樣的 id）其他大小的縮圖
          var id = url.searchParams.get('id');
          if (!id) throw err;
          return c.keys().then(function (ks) {
            var k = ks.filter(function (r) { try { return new URL(r.url).searchParams.get('id') === id; } catch (x) { return false; } }).pop();
            if (!k) throw err;
            return c.match(k);
          });
        });
      });
    }));
  }
});
