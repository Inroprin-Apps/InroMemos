// Reemplaza al trabajador de la app vieja (GitHub Pages): borra lo que guardó
// y se retira, para que el teléfono abra la redirección y no una copia vieja.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((cs) => cs.forEach((c) => c.navigate(c.url))),
  );
});
