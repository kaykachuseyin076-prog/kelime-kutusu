// Eşleştir oyunu: kutucuk üretimi, eşleşme kuralı, süre biçimi ve en iyi süre (db.meta).
import { db } from '../db/schema';
import type { Entry } from '../db/types';

export const MATCH_PAIRS = 6;
/** Yanlış eşleşme cezası */
export const PENALTY_MS = 1000;

export interface Tile {
  id: string;
  entryId: string;
  side: 'en' | 'tr';
  text: string;
  /** Kaydın iki yüzü (aynı metinli farklı kayıtlar da eşleşebilsin diye) */
  en: string;
  tr: string;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Rastgele `pairs` kayıt seçip 2×pairs kutucuğu karışık sırada döndürür. */
export function makeTiles(entries: Entry[], pairs = MATCH_PAIRS, rng: () => number = Math.random): Tile[] {
  // Aynı İngilizce ya da Türkçe metne sahip kayıtlardan yalnızca biri seçilsin (karışıklık olmasın).
  const seenEn = new Set<string>();
  const seenTr = new Set<string>();
  const chosen: Entry[] = [];
  for (const e of shuffle(entries, rng)) {
    if (chosen.length >= pairs) break;
    const en = e.en.trim().toLocaleLowerCase('en');
    const tr = e.tr.trim().toLocaleLowerCase('tr');
    if (!en || !tr || seenEn.has(en) || seenTr.has(tr)) continue;
    seenEn.add(en);
    seenTr.add(tr);
    chosen.push(e);
  }
  const tiles: Tile[] = [];
  for (const e of chosen) {
    tiles.push({ id: `${e.id}:en`, entryId: e.id, side: 'en', text: e.en, en: e.en, tr: e.tr });
    tiles.push({ id: `${e.id}:tr`, entryId: e.id, side: 'tr', text: e.tr, en: e.en, tr: e.tr });
  }
  return shuffle(tiles, rng);
}

/** İki kutucuk bir çift mi? (Farklı taraflar ve aynı kayıt — ya da birebir aynı metinli kayıtlar.) */
export function isPair(a: Tile, b: Tile): boolean {
  if (a.side === b.side || a.id === b.id) return false;
  return a.entryId === b.entryId || a.en === b.en || a.tr === b.tr;
}

/** 12345 ms → "12,3"; 72300 → "1:12,3" (Türkçe ondalık virgül). */
export function formatTenths(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const totalSec = Math.floor(tenths / 10);
  const t = tenths % 10;
  if (totalSec < 60) return `${totalSec},${t}`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')},${t}`;
}

export interface MatchBest {
  ms: number;
  pairs: number;
  at: number;
}

export const bestKey = (deckId: string) => `match-best:${deckId}`;

/** Yeni süre rekor mu? Daha az çiftli oyun (ör. az yıldızlı) daha çok çiftli rekoru geçemez. */
export function isNewBest(prev: MatchBest | null | undefined, ms: number, pairs: number): boolean {
  if (!prev) return true;
  if (pairs > prev.pairs) return true;
  return pairs === prev.pairs && ms < prev.ms;
}

function asBest(v: unknown): MatchBest | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<MatchBest>;
  if (typeof o.ms !== 'number' || !Number.isFinite(o.ms)) return null;
  return { ms: o.ms, pairs: typeof o.pairs === 'number' ? o.pairs : MATCH_PAIRS, at: typeof o.at === 'number' ? o.at : 0 };
}

export async function getBest(deckId: string): Promise<MatchBest | null> {
  const row = await db.meta.get(bestKey(deckId));
  return asBest(row?.value);
}

/** Süreyi kaydeder; rekor kırıldıysa önceki rekorla birlikte true döner. */
export async function recordTime(deckId: string, ms: number, pairs: number): Promise<{ isBest: boolean; prev: MatchBest | null }> {
  return db.transaction('rw', db.meta, async () => {
    const prev = await getBest(deckId);
    const isBest = isNewBest(prev, ms, pairs);
    if (isBest) await db.meta.put({ key: bestKey(deckId), value: { ms, pairs, at: Date.now() } satisfies MatchBest });
    return { isBest, prev };
  });
}
