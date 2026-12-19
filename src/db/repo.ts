// Veri erişim yardımcıları. Ekranlar doğrudan Dexie yerine bunları kullanmalı.
import { db } from './schema';
import { newId } from './id';
import { DEFAULT_SETTINGS, type Card, type Deck, type Direction, type Entry, type Folder, type Settings } from './types';

export interface NewEntryInput {
  en: string;
  tr: string;
  example?: string;
  note?: string;
}

export function cardId(entryId: string, dir: Direction): string {
  return `${entryId}:${dir}`;
}

export function makeSortKey(deckCreatedAt: number, order: number, dir: Direction): number {
  // deckCreatedAt (ms, ~1.8e12) çok büyük; saniyeye indirip sıra ile birleştir.
  return Math.floor(deckCreatedAt / 1000) * 1e6 + order * 2 + (dir === 'tr-en' ? 1 : 0);
}

function isDirActive(dir: Direction, s: Settings): boolean {
  return s.directions === 'both' || s.directions === dir;
}

function makeCard(entry: Entry, deck: Deck, dir: Direction, s: Settings): Card {
  return {
    id: cardId(entry.id, dir),
    entryId: entry.id,
    deckId: entry.deckId,
    dir,
    box: 'new',
    due: null,
    introducedDay: null,
    lastReviewedDay: null,
    reviews: 0,
    lapses: 0,
    suspended: !isDirActive(dir, s),
    sortKey: makeSortKey(deck.createdAt, entry.order, dir),
  };
}

// ---------- Ayarlar ----------
export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('app');
  return { ...DEFAULT_SETTINGS, ...(s ?? {}), intervals: { ...DEFAULT_SETTINGS.intervals, ...(s?.intervals ?? {}) } };
}

export async function updateSettings(patch: Partial<Omit<Settings, 'key'>>): Promise<Settings> {
  // Okuma + yazma tek işlemde: art arda hızlı değişiklikler birbirini ezmesin.
  return db.transaction('rw', db.settings, db.cards, async () => {
    const cur = await getSettings();
    const next: Settings = { ...cur, ...patch, key: 'app' };
    await db.settings.put(next);
    if (patch.directions && patch.directions !== cur.directions) {
      await applyDirectionSetting(next);
    }
    return next;
  });
}

/** Yön ayarı değişince kartları askıya al / aç. */
export async function applyDirectionSetting(s: Settings): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    await db.cards.toCollection().modify((c) => {
      c.suspended = !isDirActive(c.dir, s);
    });
  });
}

// ---------- Klasörler ----------
export async function createFolder(name: string): Promise<Folder> {
  const f: Folder = { id: newId(), name: name.trim(), createdAt: Date.now() };
  await db.folders.add(f);
  return f;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  await db.folders.update(id, { name: name.trim() });
}

/** Klasörü siler; içindeki setler klasörsüz kalır (silinmez). */
export async function deleteFolder(id: string): Promise<void> {
  await db.transaction('rw', db.folders, db.decks, async () => {
    await db.decks.where('folderId').equals(id).modify({ folderId: null });
    await db.folders.delete(id);
  });
}

// ---------- Setler ----------
export async function createDeck(name: string, opts: { description?: string; folderId?: string | null } = {}): Promise<Deck> {
  // sortKey saniye hassasiyetinde: aynı saniyede oluşturulan setlerin yeni kartları karışmasın diye
  // oluşturma zamanını son setten en az 1 sn sonraya kaydır.
  const lastDeck = await db.decks.orderBy('createdAt').last();
  const now = Math.max(Date.now(), lastDeck ? lastDeck.createdAt + 1000 : 0);
  const d: Deck = {
    id: newId(),
    name: name.trim() || 'Adsız set',
    description: opts.description,
    folderId: opts.folderId ?? null,
    inDaily: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.decks.add(d);
  return d;
}

export async function updateDeck(id: string, patch: Partial<Omit<Deck, 'id' | 'createdAt'>>): Promise<void> {
  await db.decks.update(id, { ...patch, updatedAt: Date.now() });
}

/** Seti ve tüm kayıt/kart/geçmişini siler. */
export async function deleteDeck(id: string): Promise<void> {
  await db.transaction('rw', [db.decks, db.entries, db.cards, db.reviews], async () => {
    await db.reviews.where('deckId').equals(id).delete();
    await db.cards.where('deckId').equals(id).delete();
    await db.entries.where('deckId').equals(id).delete();
    await db.decks.delete(id);
  });
}

// ---------- Kayıtlar ----------
export async function getEntries(deckId: string): Promise<Entry[]> {
  return db.entries.where('[deckId+order]').between([deckId, -Infinity], [deckId, Infinity]).toArray();
}

/** Sete toplu kayıt ekler; her kayıt için iki yön kartı oluşturur. */
export async function addEntries(deckId: string, rows: NewEntryInput[]): Promise<Entry[]> {
  const s = await getSettings();
  return db.transaction('rw', [db.decks, db.entries, db.cards], async () => {
    const deck = await db.decks.get(deckId);
    if (!deck) throw new Error('Set bulunamadı');
    const last = await db.entries.where('[deckId+order]').between([deckId, -Infinity], [deckId, Infinity]).last();
    let order = last ? last.order + 1 : 0;
    const now = Date.now();
    const entries: Entry[] = [];
    const cards: Card[] = [];
    for (const r of rows) {
      const en = r.en.trim();
      const tr = r.tr.trim();
      if (!en || !tr) continue;
      const e: Entry = {
        id: newId(),
        deckId,
        en,
        tr,
        example: r.example?.trim() || undefined,
        note: r.note?.trim() || undefined,
        starred: false,
        order: order++,
        createdAt: now,
        updatedAt: now,
      };
      entries.push(e);
      cards.push(makeCard(e, deck, 'en-tr', s), makeCard(e, deck, 'tr-en', s));
    }
    await db.entries.bulkAdd(entries);
    await db.cards.bulkAdd(cards);
    await db.decks.update(deckId, { updatedAt: now });
    return entries;
  });
}

export async function updateEntry(id: string, patch: Partial<Pick<Entry, 'en' | 'tr' | 'example' | 'note' | 'starred'>>): Promise<void> {
  await db.entries.update(id, { ...patch, updatedAt: Date.now() });
}

export async function toggleStar(id: string): Promise<void> {
  const e = await db.entries.get(id);
  if (e) await db.entries.update(id, { starred: !e.starred, updatedAt: Date.now() });
}

export async function deleteEntry(id: string): Promise<void> {
  await db.transaction('rw', [db.entries, db.cards, db.reviews], async () => {
    await db.reviews.where('entryId').equals(id).delete();
    await db.cards.where('entryId').equals(id).delete();
    await db.entries.delete(id);
  });
}

/** Bir kaydın kartlarını "yeni" durumuna döndürür (ilerlemeyi sıfırlar). */
export async function resetEntryProgress(id: string): Promise<void> {
  await db.cards.where('entryId').equals(id).modify({ box: 'new', due: null, introducedDay: null, lastReviewedDay: null, reviews: 0, lapses: 0 });
}

/** Bir setteki kelimeleri sıralı ve yıldız bilgisiyle getirir; çalışma modları için. */
export async function getStudyItems(deckId: string, opts: { starredOnly?: boolean } = {}): Promise<Entry[]> {
  const all = await getEntries(deckId);
  return opts.starredOnly ? all.filter((e) => e.starred) : all;
}
