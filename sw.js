'use strict';
const CACHE = 'orin-scan-v32-20261229';
const OCR_CACHE = 'orin-ocr-assets-1'; // terpisah supaya tidak diunduh ulang (±8 MB) setiap app diperbarui
const SHELL = ['index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
const OCR = ['ocr-lib.js','ocr-worker.js','ocr-core.js','ocr-core-simd.js','eng.traineddata.gz'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('orin-scan-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => {
      if (!res.ok) throw new Error('Navigation unavailable');
      const copy = res.clone();
      return caches.open(CACHE).then(c => c.put('index.html', copy)).catch(() => {}).then(() => res);
    }).catch(() => caches.match('index.html')));
    return;
  }
  if (SHELL.some(path => u.href === new URL(path,self.registration.scope).href)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r)));
    return;
  }
  if (OCR.some(path => u.href === new URL(path,self.registration.scope).href)) {
    e.respondWith(caches.open(OCR_CACHE).then(c => c.match(r.url).then(m => m || fetch(r).then(res => {
      if (res.ok && res.status === 200) c.put(r.url, res.clone()).catch(() => {});
      return res;
    }))));
  }
});
