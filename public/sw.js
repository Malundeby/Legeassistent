// Legeassistent service worker.
//
// Strategy:
//   * Pages (HTML navigations): network first, cache only as offline fallback.
//     Users always get the newest deploy without a hard refresh.
//   * /_next/static/*, icons and /pdfjs/*: cache first. These files have content
//     hashes or versions in their names, so a new deploy uses new URLs and
//     never hits stale cache.
//   * Forms in /pdfs/ and data files: served from cache at once if present
//     (opens instantly, works offline) and refreshed in the background, so a
//     changed form is picked up on the next visit.
//   * Everything else (API, admin, auth, other origins such as Supabase):
//     not touched by the service worker at all.
//
// Bump CACHE_NAME when the strategy changes; old caches are deleted on activate.
const CACHE_NAME = "legeassistent-v5";
const OFFLINE_URL = "/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([OFFLINE_URL, "/manifest.webmanifest"]))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isImmutableAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/pdfjs/");
}

function isSwrAsset(url) {
  return url.pathname.startsWith("/pdfs/") || url.pathname === "/icpc2.json";
}

// Only whole, successful answers are kept (never parts of a file or errors).
function store(request, response) {
  if (response.status !== 200) return;
  const copy = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  // Requests for part of a file (pdf.js can ask for ranges) go straight to the network.
  if (request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/admin") ||
    // Personal pages and the phone page for patient photos are never stored on the device.
    url.pathname.startsWith("/bilder") ||
    url.pathname.startsWith("/profil") ||
    url.pathname.startsWith("/auth") ||
    url.pathname.startsWith("/login") ||
    url.pathname.startsWith("/signup") ||
    url.pathname.startsWith("/glemt-passord") ||
    url.pathname.startsWith("/nytt-passord")
  ) {
    return;
  }

  // Pages: always try the network first.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match(OFFLINE_URL)))
    );
    return;
  }

  // Hashed build files and icons: cache first.
  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            store(request, response);
            return response;
          })
      )
    );
    return;
  }

  // Forms and data: from cache at once, refreshed in the background.
  if (isSwrAsset(url)) {
    const key = new Request(url.origin + url.pathname);
    event.respondWith(
      caches.match(key).then((cached) => {
        const network = fetch(request).then((response) => {
          store(key, response);
          return response;
        });
        if (cached) {
          event.waitUntil(network.catch(() => undefined));
          return cached;
        }
        return network;
      })
    );
    return;
  }

  // Anything else (PDFs, manifest, data): network first, cache as offline fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
