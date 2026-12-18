import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/theme.css';
import { db } from './db/schema';
import * as repo from './db/repo';
import { addSampleDeck } from './data/sample';

// Tarayıcıdan verinin silinmemesi için kalıcı depolama iste (APK'da zaten kalıcı).
navigator.storage?.persist?.().catch(() => {});
db.open().catch((e) => console.error('DB açılamadı', e));

// Uçtan uca testler için (Playwright) veri hazırlama kancası.
(window as unknown as { __kk: unknown }).__kk = { db, repo, addSampleDeck };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
