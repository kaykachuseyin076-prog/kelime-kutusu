// Rotalar. Her ekran kendi dosyasında; yeni rota eklemek için buraya ekleyin.
import { useEffect } from 'react';
import { HashRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { BottomNav } from './ui/BottomNav';
import { closeTopLayer } from './ui/components';
import { UIProvider } from './ui/toast';
import { useSettings } from './db/hooks';
import { isNative } from './platform/native';

import TodayScreen from './screens/today/TodayScreen';
import LearnSessionScreen from './screens/today/LearnSessionScreen';
import ReviewSessionScreen from './screens/today/ReviewSessionScreen';
import DecksScreen from './screens/decks/DecksScreen';
import FolderScreen from './screens/decks/FolderScreen';
import DeckScreen from './screens/decks/DeckScreen';
import DeckEditScreen from './screens/decks/DeckEditScreen';
import EntryEditScreen from './screens/decks/EntryEditScreen';
import ImportScreen from './import/ImportScreen';
import SettingsScreen from './screens/SettingsScreen';
import BackupScreen from './screens/BackupScreen';
import FlashcardsMode from './study/FlashcardsMode';
import LearnMode from './study/LearnMode';
import WriteMode from './study/WriteMode';
import TestMode from './games/TestMode';
import MatchMode from './games/MatchMode';
import StatsScreen from './stats/StatsScreen';

function ThemeSync() {
  const { theme } = useSettings();
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return null;
}

/** Android geri tuşu: geçmişte geri git, ana ekrandaysa uygulamadan çık. */
function AndroidBack() {
  const nav = useNavigate();
  useEffect(() => {
    if (!isNative()) return;
    const h = CapApp.addListener('backButton', () => {
      if (closeTopLayer()) return;
      const hash = window.location.hash.replace(/^#/, '') || '/';
      if (hash === '/') CapApp.exitApp();
      else nav(-1);
    });
    return () => {
      h.then((x) => x.remove());
    };
  }, [nav]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <UIProvider>
        <ThemeSync />
        <AndroidBack />
        <div className="app">
          <Routes>
            <Route path="/" element={<TodayScreen />} />
            <Route path="/learn" element={<LearnSessionScreen />} />
            <Route path="/review" element={<ReviewSessionScreen />} />
            <Route path="/decks" element={<DecksScreen />} />
            <Route path="/folder/:folderId" element={<FolderScreen />} />
            <Route path="/import" element={<ImportScreen />} />
            <Route path="/deck/:deckId" element={<DeckScreen />} />
            <Route path="/deck/:deckId/edit" element={<DeckEditScreen />} />
            <Route path="/deck/:deckId/entry/new" element={<EntryEditScreen />} />
            <Route path="/deck/:deckId/entry/:entryId" element={<EntryEditScreen />} />
            <Route path="/deck/:deckId/import" element={<ImportScreen />} />
            <Route path="/deck/:deckId/study/flashcards" element={<FlashcardsMode />} />
            <Route path="/deck/:deckId/study/learn" element={<LearnMode />} />
            <Route path="/deck/:deckId/study/write" element={<WriteMode />} />
            <Route path="/deck/:deckId/study/test" element={<TestMode />} />
            <Route path="/deck/:deckId/study/match" element={<MatchMode />} />
            <Route path="/stats" element={<StatsScreen />} />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/settings/backup" element={<BackupScreen />} />
            <Route path="*" element={<TodayScreen />} />
          </Routes>
          <BottomNav />
        </div>
      </UIProvider>
    </HashRouter>
  );
}
