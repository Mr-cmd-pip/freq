import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installErrorReporting } from './errorReport';
import '@fontsource-variable/geist';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './index.css';

installErrorReporting();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// Production only: in dev a service worker would serve stale code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
