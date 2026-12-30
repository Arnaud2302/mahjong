/* Garde le jeu sur la tablette pour jouer sans connexion.
   Une nouvelle version est chargée en silence et sert au lancement suivant. */
const CACHE = 'mahjong-solitaire';
const FICHIERS = ['./', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-masque-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cle = e.request.mode === 'navigate' ? './' : e.request;
  const reseau = fetch(e.request, { cache: 'no-cache' }).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(cle, r.clone());
    return r;
  });
  e.respondWith(caches.match(cle).then((garde) => garde || reseau));
  e.waitUntil(reseau.catch(() => {}));
});
