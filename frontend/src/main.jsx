// Browser entry point: service worker, unlock check, then the app.
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { checkGate } from './services/gate'

// Register PWA service worker in supported browser environments
// (first, so an old offline copy can always update itself)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      registerSW({ immediate: true });
    })
    .catch(() => {});
}

const startApp = () => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

// Unlock gate: a device that isn't unlocked goes to the unlock page before the app
// renders. Offline, the cached app starts as usual.
if (typeof window !== 'undefined' && import.meta.env.PROD) {
  checkGate().then((state) => {
    if (state !== 'locked') startApp();
  });
} else {
  startApp();
}
