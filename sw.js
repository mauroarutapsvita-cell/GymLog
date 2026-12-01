/* GymLog service worker: l'app funziona anche senza connessione */
var VERSION = 'gymlog-v1';
var CHART = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
var CORE = ['./index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    var c = await caches.open(VERSION);
    await Promise.all(CORE.map(function (u) { return c.add(u).catch(function () {}); }));
    await c.add(CHART).catch(function () {}); /* se manca la rete ora, verrà salvato al primo uso online */
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

function withTimeout(p, ms) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
    p.then(function (v) { clearTimeout(t); resolve(v); }, function (err) { clearTimeout(t); reject(err); });
  });
}

/* Pagina: prima la rete (così gli aggiornamenti arrivano subito), se manca o è lenta uso la copia salvata */
async function pageRequest(req) {
  var c = await caches.open(VERSION);
  try {
    var res = await withTimeout(fetch(req), 3000);
    if (res && res.ok) c.put('./index.html', res.clone());
    return res;
  } catch (err) {
    return (await c.match('./index.html')) || Response.error();
  }
}

/* Chart.js: prima la copia salvata; se non c'è la scarico e la salvo */
async function chartRequest(req) {
  var c = await caches.open(VERSION);
  var hit = await c.match(CHART);
  if (hit) return hit;
  var res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) c.put(CHART, res.clone());
  return res;
}

/* Altri file dell'app (icone, manifest): copia salvata subito, aggiornata in background */
async function assetRequest(req) {
  var c = await caches.open(VERSION);
  var hit = await c.match(req);
  var net = fetch(req).then(function (res) {
    if (res && res.ok) c.put(req, res.clone());
    return res;
  }).catch(function () { return null; });
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === location.origin) { e.respondWith(pageRequest(req)); return; }
  if (url.href === CHART) { e.respondWith(chartRequest(req)); return; }
  if (url.origin === location.origin) { e.respondWith(assetRequest(req)); }
});
