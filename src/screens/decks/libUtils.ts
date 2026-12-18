// Set yönetimi ekranlarının ortak yardımcıları (Agent C).
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Box, Card } from '../../db/types';

const DAY_MS = 86_400_000;

/**
 * Bugünün gün numarası (SPEC §2): yerel takvime göre, `dayStartHour` kadar kaydırılmış,
 * 1970'ten bu yana gün sayısı. (srs/day.ts ile aynı hesap; burada bağımsız küçük bir kopya.)
 */
export function localToday(dayStartHour = 4, now: Date = new Date()): number {
  const shifted = new Date(now.getTime() - dayStartHour * 3_600_000);
  return Math.floor(Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate()) / DAY_MS);
}

/** Gün numarasını takvim tarihine çevirir ("24 Aralık"). */
export function formatDayDate(day: number, withYear = false): string {
  return new Date(day * DAY_MS).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** Vade için okunur metin: "Bugün", "Yarın", "5 gün sonra (24 Aralık)". */
export function formatDue(due: number, today: number): string {
  const diff = due - today;
  if (diff < 0) return `Gecikmiş (${formatDayDate(due)})`;
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Yarın';
  return `${diff} gün sonra · ${formatDayDate(due)}`;
}

/** Arama için metni sadeleştirir: küçük harf, Türkçe harfler ASCII'ye (ç→c, ı→i …). */
export function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export type BoxCounts = Record<Box, number>;

export function emptyBoxes(): BoxCounts {
  return { new: 0, day: 0, week: 0, month: 0, learned: 0 };
}

export interface DeckSummary {
  words: number;
  /** Askıya alınmamış kartların kutulara dağılımı */
  boxes: BoxCounts;
  /** Aktif kart sayısı (askıya alınmamış) */
  active: number;
  /** Vadesi gelmiş tekrar sayısı (due <= bugün, kutu ≠ yeni) */
  due: number;
}

export function emptySummary(): DeckSummary {
  return { words: 0, boxes: emptyBoxes(), active: 0, due: 0 };
}

/** Kartlardan set bazında kutu dağılımı ve vade sayısı çıkarır. */
export function summarizeCards(cards: Card[], today: number, into = new Map<string, DeckSummary>()): Map<string, DeckSummary> {
  for (const c of cards) {
    let s = into.get(c.deckId);
    if (!s) {
      s = emptySummary();
      into.set(c.deckId, s);
    }
    if (c.suspended) continue;
    s.active++;
    s.boxes[c.box] = (s.boxes[c.box] ?? 0) + 1;
    if (c.box !== 'new' && c.due != null && c.due <= today) s.due++;
  }
  return into;
}

/** Tüm setlerin özetini canlı izler (Setler ve Klasör ekranları). */
export function useDeckSummaries(dayStartHour: number): Map<string, DeckSummary> | undefined {
  return useLiveQuery(async () => {
    const [cards, entryDeckIds] = await Promise.all([
      db.cards.toArray(),
      db.entries.orderBy('deckId').keys() as Promise<string[]>,
    ]);
    const map = summarizeCards(cards, localToday(dayStartHour));
    for (const id of entryDeckIds) {
      let s = map.get(id);
      if (!s) {
        s = emptySummary();
        map.set(id, s);
      }
      s.words++;
    }
    return map;
  }, [dayStartHour]);
}

/** Uygulama içinde geri gidilecek geçmiş var mı? (HashRouter state.idx) */
export function canGoBack(): boolean {
  const st = window.history.state as { idx?: number } | null;
  return (st?.idx ?? 0) > 0;
}

/** Kaç adım geri gidilebilir? */
export function historyDepth(): number {
  const st = window.history.state as { idx?: number } | null;
  return st?.idx ?? 0;
}

/** Türkçe sayı biçimi (1.240) */
export function num(n: number): string {
  return n.toLocaleString('tr-TR');
}
