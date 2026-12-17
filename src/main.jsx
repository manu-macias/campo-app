import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { iniciarDeepLinkAuth, esNativo } from './lib/nativeAuth.js'
import './styles.css'

// En nativo (Capacitor) escucha el deep link de vuelta del OAuth para completar
// el login. En web es un no-op.
iniciarDeepLinkAuth()

// Service worker: es lo que hace que Chrome ofrezca "Instalar app" en el menú.
// Solo en web — dentro de la app nativa (Capacitor) no hace falta.
if (!esNativo && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
