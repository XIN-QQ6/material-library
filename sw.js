// 讓手機把「我的材料庫」當成可以安裝的 APP。不快取任何資料，所有內容都直接從網路讀取。
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () {});
