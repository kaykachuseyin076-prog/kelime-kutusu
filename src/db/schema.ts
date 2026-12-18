import Dexie, { type Table } from 'dexie';
import type { Card, Deck, Entry, Folder, MetaRow, ReviewLog, SavedSession, Settings } from './types';

export class KelimeDB extends Dexie {
  folders!: Table<Folder, string>;
  decks!: Table<Deck, string>;
  entries!: Table<Entry, string>;
  cards!: Table<Card, string>;
  reviews!: Table<ReviewLog, number>;
  settings!: Table<Settings, string>;
  sessions!: Table<SavedSession, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'kelime-kutusu') {
    super(name);
    this.version(1).stores({
      folders: 'id, createdAt',
      decks: 'id, folderId, createdAt',
      entries: 'id, deckId, [deckId+order], starred, updatedAt',
      cards: 'id, entryId, deckId, box, due, [box+due], sortKey, suspended',
      reviews: '++id, cardId, entryId, deckId, day, ts',
      settings: 'key',
      sessions: 'key',
      meta: 'key',
    });
  }
}

export const db = new KelimeDB();
