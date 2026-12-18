import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './schema';
import { getSettings } from './repo';
import { DEFAULT_SETTINGS, type Settings } from './types';

/** Ayarları canlı izler (değişince bileşen yenilenir). */
export function useSettings(): Settings {
  return useLiveQuery(() => getSettings(), [], DEFAULT_SETTINGS) ?? DEFAULT_SETTINGS;
}

export function useDeck(deckId: string | undefined) {
  return useLiveQuery(() => (deckId ? db.decks.get(deckId) : undefined), [deckId]);
}
