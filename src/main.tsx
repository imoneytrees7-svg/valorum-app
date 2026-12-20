import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import AccessGate from './auth/AccessGate';
import './index.css';
import './mobile/mobile.css';
import NativeStatus from './mobile/NativeStatus';
import {Capacitor} from '@capacitor/core';
import {registerServiceWorker} from './pwa/registerServiceWorker';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeStatus/><AccessGate />
  </StrictMode>
);


registerServiceWorker({native:Capacitor.isNativePlatform(),hasServiceWorker:'serviceWorker' in navigator,addLoad:fn=>window.addEventListener('load',fn),register:url=>navigator.serviceWorker.register(url),warn:m=>console.warn(m)});
