// Service worker: guarda os arquivos do app para ele abrir mesmo sem internet.
// Arquivos do app: busca primeiro na internet (para pegar versões novas) e usa a cópia guardada se estiver offline.
// Bibliotecas e fontes de fora (jsdelivr, Google Fonts): usa a cópia guardada, que não muda.
// Os dados da nuvem (Supabase) não passam por aqui: o app já guarda a última cópia por conta própria.
const CACHE = 'financas-v1.27';
// O endereço github.io é dividido com os outros apps: aqui só pode apagar as cópias antigas DESTE app.
const MEU = k => k.startsWith('financas-');
const BASICOS = ['./', 'index.html', 'manifest.webmanifest', 'icones/icone-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => MEU(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.hostname.endsWith('supabase.co')) return;
  const deFora = /jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.hostname);
  if (url.origin !== location.origin && !deFora) return;
  if (deFora) {
    e.respondWith(caches.match(r).then(c => c || fetch(r).then(resp => guardar(r, resp))));
  } else {
    e.respondWith(fetch(r).then(resp => guardar(r, resp)).catch(() => caches.match(r, {ignoreSearch: true})
      .then(c => c || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  }
});

function guardar(r, resp) {
  if (resp && (resp.ok || resp.type === 'opaque')) {
    const copia = resp.clone();
    caches.open(CACHE).then(c => c.put(r, copia));
  }
  return resp;
}
