// Gmail Expenses: service worker. Keeps the app's own files so it opens
// offline. Online, each file comes fresh from the network, so a new version
// shows at once; the kept copy is used only when the network fails. Requests
// to other origins are never touched, except DOMPurify's. The Firebase SDK
// files are kept too.
"use strict";

const CACHE = "gastos";
const PURIFY
  = "https://cdn.jsdelivr.net/npm/dompurify@3.5.2/dist/purify.min.js";
const FILES = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  PURIFY,
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "/__/firebase/12.6.0/firebase-app-compat.js",
  "/__/firebase/12.6.0/firebase-auth-compat.js",
  "/__/firebase/12.6.0/firebase-firestore-compat.js",
  "/__/firebase/init.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || (url.origin !== self.location.origin && request.url !== PURIFY)
    || url.pathname.startsWith("/__/auth/")) return;

  event.respondWith(caches.open(CACHE).then(async (cache) => {
    try {
      const response = await fetch(request, { cache: "no-cache" });
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      const kept = await cache.match(request, { ignoreSearch: true });
      if (kept) return kept;
      throw error;
    }
  }));
});
