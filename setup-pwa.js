import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// --- 1. Pure-Node Anti-Aliased PNG Generator (zero npm dependencies) ---
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size, { maskable = false } = {}) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const scale = maskable ? 0.76 : 1.0;

  const ringR = size * 0.29 * scale;
  const ringHalfThick = size * 0.052 * scale;
  const dotR = size * 0.068 * scale;
  const haloR = dotR * 1.48;
  const centerDotR = size * 0.055 * scale;
  const dotX = cx + Math.cos(-Math.PI / 4) * ringR;
  const dotY = cy + Math.sin(-Math.PI / 4) * ringR;

  const bg = [237, 230, 217];    // #EDE6D9 Warm Beige
  const olive = [63, 79, 36];    // #3F4F24 Rich Olive
  const ochre = [181, 116, 26];  // #B5741A Warm Ochre

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const blend = (dst, src, a) => [
    Math.round(dst[0] * (1 - a) + src[0] * a),
    Math.round(dst[1] * (1 - a) + src[1] * a),
    Math.round(dst[2] * (1 - a) + src[2] * a),
  ];

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      let col = bg;

      const ringAlpha = clamp01(0.5 - (Math.abs(dist - ringR) - ringHalfThick));
      if (ringAlpha > 0) col = blend(col, olive, ringAlpha);

      const dDot = Math.hypot(x + 0.5 - dotX, y + 0.5 - dotY);
      const haloAlpha = clamp01(0.5 - (dDot - haloR));
      if (haloAlpha > 0) col = blend(col, bg, haloAlpha);

      const oDotAlpha = clamp01(0.5 - (dDot - dotR));
      if (oDotAlpha > 0) col = blend(col, ochre, oDotAlpha);

      const cDotAlpha = clamp01(0.5 - (dist - centerDotR));
      if (cDotAlpha > 0) col = blend(col, olive, cDotAlpha);

      const idx = rowStart + 1 + x * 4;
      raw[idx] = col[0];
      raw[idx + 1] = col[1];
      raw[idx + 2] = col[2];
      raw[idx + 3] = 255;
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- 2. Create Directories ---
fs.mkdirSync(path.join('public', 'icons'), { recursive: true });
fs.mkdirSync(path.join('public', '.well-known'), { recursive: true });

// --- 3. Write Icons ---
fs.writeFileSync('public/icons/icon-192.png', createIconPng(192));
fs.writeFileSync('public/icons/icon-512.png', createIconPng(512));
fs.writeFileSync('public/icons/icon-maskable-512.png', createIconPng(512, { maskable: true }));
fs.writeFileSync('public/icons/apple-touch-icon.png', createIconPng(180));

// --- 4. Write Web App Manifest ---
const manifest = {
  id: '/',
  name: 'Attendance — 75% B.Tech Tracker',
  short_name: 'Attendance',
  description: 'Subject-wise 75% B.Tech attendance tracker with AI timetable & calendar sync.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#EDE6D9',
  theme_color: '#EDE6D9',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
fs.writeFileSync('public/manifest.webmanifest', JSON.stringify(manifest, null, 2));

// --- 5. Write Safe Service Worker (bypasses /api/* and Firebase Auth) ---
const swCode = `const CACHE_NAME = 'attendance-pwa-v1';
const OFFLINE_ASSETS = ['/offline.html', '/manifest.webmanifest', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.well-known/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline.html'))
    );
  }
});
`;
fs.writeFileSync('public/sw.js', swCode);

// --- 6. Write Offline Fallback Page ---
const offlineHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offline — Attendance</title>
  <style>
    body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #EDE6D9; color: #14190E; font-family: system-ui, -apple-system, sans-serif; padding: 24px; }
    .card { max-width: 360px; width: 100%; background: rgba(254,252,248,0.92); border: 1px solid rgba(63,79,36,0.16); border-radius: 22px; padding: 28px 24px; text-align: center; box-shadow: 0 18px 40px -16px rgba(28,34,20,0.18); }
    h1 { font-size: 1.35rem; margin: 0 0 8px; }
    p { font-size: 0.92rem; color: #434A3C; line-height: 1.5; margin: 0 0 20px; }
    button { background: #3F4F24; color: #FFFDF8; border: 0; border-radius: 999px; padding: 12px 22px; font-size: 0.95rem; font-weight: 600; cursor: pointer; }
    .foot { margin-top: 20px; font-size: 0.72rem; letter-spacing: 0.14em; color: #7A7E6E; font-family: monospace; }
  </style>
</head>
<body>
  <div class="card">
    <h1>You're offline</h1>
    <p>Reconnect to the internet to sync your attendance, notices, and timetable.</p>
    <button onclick="location.reload()">Try Again</button>
    <div class="foot">By 061</div>
  </div>
</body>
</html>
`;
fs.writeFileSync('public/offline.html', offlineHtml);

// --- 7. Placeholder Digital Asset Links ---
const assetLinksPath = path.join('public', '.well-known', 'assetlinks.json');
if (!fs.existsSync(assetLinksPath)) {
  fs.writeFileSync(assetLinksPath, '[]\n');
}

// --- 8. Safe Vercel Headers (only create if missing) ---
if (!fs.existsSync('vercel.json')) {
  const vercelConfig = {
    headers: [
      {
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
    ],
  };
  fs.writeFileSync('vercel.json', JSON.stringify(vercelConfig, null, 2));
  console.log('Created vercel.json');
} else {
  console.log('Skipped vercel.json (already exists — verify /.well-known/* is not rewritten to index.html)');
}

console.log('PWA icons, manifest, service worker, offline page, and .well-known created.');