// Service worker de campo-app.
//
// Existe por dos razones: que Chrome ofrezca "Instalar app" (exige que la app
// responda algo sin internet) y que si se corta la señal en el campo la
// pantalla no quede en blanco.
//
// Estrategia: SIEMPRE A LA RED PRIMERO. El caché es solo el paracaídas de
// cuando no hay conexión. Es a propósito: la app se deploya seguido y un caché
// que "gane" dejaría a la familia viendo una versión vieja sin enterarse.
//
// Además solo se intercepta la navegación (abrir la app). Los pedidos a
// Supabase van directo a la red siempre, sin tocar: datos viejos servidos
// desde caché serían peor que un error visible.

const CACHE = 'campo-app-shell-v1'

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.add('/'))
      .catch(() => {})          // si falla el precache, la app igual funciona
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  // Solo la navegación. Todo lo demás (JS, CSS, Supabase) va directo a la red.
  if (e.request.mode !== 'navigate') return

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // Guardamos la última versión buena para poder abrir sin señal.
        const copia = res.clone()
        caches.open(CACHE).then((c) => c.put('/', copia)).catch(() => {})
        return res
      })
      .catch(() => caches.match('/'))   // sin internet: la última que vimos
  )
})
