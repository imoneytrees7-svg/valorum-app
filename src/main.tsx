import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import AccessGate from './auth/AccessGate';
import './index.css';
import './mobile/mobile.css';
import NativeStatus from './mobile/NativeStatus';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeStatus/><AccessGate />
  </StrictMode>
);

