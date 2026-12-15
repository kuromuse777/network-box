/* =========================================================
   NETWORK BOX — Service Worker
   Cache du shell statique uniquement (index, manifest, icônes).
   Aucune donnée utilisateur n'est mise en cache : ni progression,
   ni sites, ni brouillons — tout ça reste en localStorage.
   Stratégie : réseau d'abord pour la page (index.html) — toujours la
   dernière version en ligne, cache en secours hors-ligne ;
   stale-while-revalidate pour le manifest et les icônes.
   Le nom du cache porte le md5 du HTML (tamponné par build.js) :
   chaque mise à jour du site = nouveau cache, l'ancien est supprimé
   à l'activation. Nouvelle version = activation immédiate
   (skipWaiting + clients.claim).
   ========================================================= */
const CACHE_NAME = 'network-box-256c315b';
const PRECACHE = ['./index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => { /* hors-ligne au 1er chargement : pas bloquant */ })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // uniquement le site lui-même
  // Chemins relatifs au dossier du Service Worker : le site peut vivre
  // à la racine d'un domaine (network-box.pages.dev) ou dans un sous-chemin
  // (user.github.io/network-box/) — le scope règle les deux cas.
  const scopePath = new URL('./', self.location).pathname;
  const rel = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : null;
  const SHELL = ['index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
  const isShell = rel !== null && (rel === '' || SHELL.indexOf(rel) !== -1);
  if (!isShell) return; // le reste (rien d'autre n'existe) passe par le réseau
  const isPage = rel === '' || rel === 'index.html';
  if (isPage) {
    // Réseau d'abord : la dernière version dès qu'on est en ligne,
    // le cache uniquement en secours (hors-ligne).
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
        }
        return res;
      }).catch(() => caches.match(new URL('./index.html', self.location)))
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      // Mise à jour en arrière-plan : on rafraîchit le cache sans attendre.
      const update = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => undefined);
      if (cached) return cached;
      return update.then((res) => res || caches.match(new URL('./index.html', self.location)));
    })
  );
});
