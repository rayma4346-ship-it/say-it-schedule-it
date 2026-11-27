import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { configurePlatform } from '../core/platform';
import { createMobileApi } from './api';
import '../renderer/src/styles.css';
import { App } from '../renderer/src/App';

configurePlatform({
  name: Capacitor.getPlatform() === 'android' ? 'android' : 'web',
  isOnline: () => navigator.onLine,
  // The phone calls Claude directly with your own key (there's no separate background process).
  browserClient: true,
  // Browser test builds only (never in the Android app): ?api=http://127.0.0.1:8787
  anthropicBaseURL: !Capacitor.isNativePlatform() && import.meta.env.VITE_TEST_HOOKS === '1' ? (new URLSearchParams(location.search).get('api') ?? undefined) : undefined,
});
document.documentElement.classList.add('is-mobile');

void createMobileApi().then((api) => {
  (window as unknown as { api: typeof api }).api = api;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
