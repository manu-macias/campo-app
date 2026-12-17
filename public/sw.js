// Service worker mínimo: existe para que Chrome considere la app "instalable"
// y ofrezca "Instalar app" en el menú, en vez de esconderlo detrás de
// "Agregar a la pantalla principal".
//
// A PROPÓSITO no cachea nada. La app se deploya seguido y un caché viejo haría
// que la familia siga viendo una versión vieja sin enterarse; ese problema es
// peor que no funcionar sin internet (que igual no serviría: todos los datos
// vienen de Supabase).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
