import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { LanguageProvider } from './lib/i18n.tsx';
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
    <App />
  </LanguageProvider>
);
