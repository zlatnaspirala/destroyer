'use strict';

/**
 * @description cacheVersion
 * Dynamic App Cache Service Worker.
 * Increment cacheVersion (or let the build/server auto-increment cache-version.json)
 * to purge outdated caches and serve fresh frontend & 3D engine assets.
 *
 * From second refresh new update will load directly from worker Cache Storage.
 * For DEV regime (when debugger is opened) use CTRL+F5 to bypass cache if needed.
 */

var cacheVersion = 3;
var prefix = 'destroyer-engine-cache-v';
var cacheName = prefix + cacheVersion;

const ENGINE_PACK = [];
const CORE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png'
];

function cleanOldCaches() {
  return caches.keys().then(function (keys) {
    return Promise.all(
      keys.map(function (key) {
        if (
          key !== cacheName &&
          (key.indexOf(prefix) === 0 ||
            key.indexOf('destroyer-') === 0 ||
            key.indexOf('workbox-') === 0 ||
            key.indexOf('matrix-engine-') === 0)
        ) {
          return caches.delete(key);
        }
        return Promise.resolve(false);
      })
    );
  });
}

function isCacheableUrl(rawUrl) {
  try {
    var url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    var p = url.pathname;
    if (
      p === '/cache-worker.js' ||
      p === '/sw.js' ||
      p === '/dev-sw.js' ||
      p.indexOf('/api/') === 0 ||
      p.indexOf('/ws') === 0 ||
      p.indexOf('/__vite') === 0
    ) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function isCacheableResponse(response) {
  if (!response) return false;
  if (response.status === 206) {
    // statusText: "Partial Content" — Cache API does not support 206
    return false;
  }
  return response.status === 200 || response.type === 'opaque';
}

function cacheUrlList(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return Promise.resolve();
  return caches.open(cacheName).then(function (cache) {
    return Promise.all(
      urls.map(function (rawUrl) {
        if (typeof rawUrl !== 'string' || !isCacheableUrl(rawUrl)) {
          return Promise.resolve();
        }
        var req = new Request(rawUrl, { method: 'GET' });
        return cache.match(req).then(function (existing) {
          if (existing) return existing;
          return fetch(req)
            .then(function (res) {
              if (isCacheableResponse(res)) {
                return cache.put(req, res.clone());
              }
              return null;
            })
            .catch(function () {
              return null;
            });
        });
      })
    );
  });
}

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    cleanOldCaches().then(function () {
      return cacheUrlList(CORE_ASSETS);
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    cleanOldCaches().then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') {
    return;
  }
  if (event.request.headers && event.request.headers.has('range')) {
    return;
  }
  if (!isCacheableUrl(event.request.url)) {
    return;
  }

  event.respondWith(
    caches.open(cacheName).then(function (cache) {
      return cache.match(event.request).then(function (cachedResponse) {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request).then(function (networkResponse) {
          if (isCacheableResponse(networkResponse)) {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        });
      });
    })
  );
});

self.addEventListener('message', function (event) {
  var data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(cacheUrlList(data.urls));
  }
});
