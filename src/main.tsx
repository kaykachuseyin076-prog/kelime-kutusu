import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/theme.css';
import { db } from './db/schema';

// Tarayıcıdan verinin silinmemesi için kalıcı depolama iste (APK'da zaten kalıcı).
navigator.storage?.persist?.().catch(() => {});
db.open().catch((e) => console.error('DB açılamadı', e));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
