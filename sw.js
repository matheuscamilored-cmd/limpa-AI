// Guarda a página para abrir sem internet. A limpeza não usa a rede.
const VERSAO = '1.0.0';
const CACHE = `limpador-${VERSAO}`;
const ARQUIVOS = [
  './',
  'index.html',
  `estilo.css?v=${VERSAO}`,
  `app.js?v=${VERSAO}`,
  `limpar.js?v=${VERSAO}`,
  `zip.js?v=${VERSAO}`,
  'manifest.webmanifest',
  'icone.svg',
  'icone-192.png',
  'icone-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('limpador-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  // página: tenta a rede primeiro (pega versão nova), cai no guardado sem internet
  if (pedido.mode === 'navigate') {
    e.respondWith(fetch(pedido).catch(() => caches.match('./').then((r) => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(pedido).then((guardado) => guardado || fetch(pedido)));
});
