import './styles';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import AccessGate from './auth/AccessGate';
import NativeStatus from './mobile/NativeStatus';
import {Capacitor} from '@capacitor/core';
import {registerServiceWorker} from './pwa/registerServiceWorker';
import {aplicarTema,temaSalvo} from './lib/tema';

// Antes de desenhar a tela, para o tema escolhido não piscar no claro.
aplicarTema(temaSalvo());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeStatus/><AccessGate />
  </StrictMode>
);


registerServiceWorker({native:Capacitor.isNativePlatform(),hasServiceWorker:'serviceWorker' in navigator,addLoad:fn=>window.addEventListener('load',fn),register:url=>navigator.serviceWorker.register(url),warn:m=>console.warn(m)});
