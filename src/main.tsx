import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { LanguageProvider } from './lib/i18n.tsx';
import { KtffPlayersProvider } from './components/PlayerLookupContext.tsx';
import {
  applyAndSaveAccentColor,
  applyAndSaveThemeMode,
  loadSavedAccentColor,
  loadSavedThemeMode,
} from './utils/themeSettings.ts';

applyAndSaveThemeMode(loadSavedThemeMode());
applyAndSaveAccentColor(loadSavedAccentColor());

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <KtffPlayersProvider>
      <App />
    </KtffPlayersProvider>
  </LanguageProvider>
);

if (typeof window !== 'undefined') {
  const preventGesture = (e: Event) => {
    e.preventDefault();
  };
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('gestureend', preventGesture, { passive: false });
  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  const win = window as unknown as {
    __cegaSplashStartMs?: number;
    __cegaDismissSplash?: () => void;
  };
  const elapsed = Date.now() - (win.__cegaSplashStartMs ?? Date.now());
  const remaining = Math.max(0, 750 - elapsed);
  window.setTimeout(() => {
    requestAnimationFrame(() => {
      win.__cegaDismissSplash?.();
    });
  }, remaining);
}
