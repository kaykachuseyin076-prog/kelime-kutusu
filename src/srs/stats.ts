// Bugün paneli ve istatistik ekranı için sorgular. Hepsi salt okunur (liveQuery içinde kullanılabilir).
import { db } from '../db/schema';
import { BOX_ORDER, type Box, type Card, type Settings } from '../db/types';
import {
  countReviewLogs, dailyDeckIds, dailyNewLimit, effectiveDue, findNextDue, introducedOn, isReviewable, pickDueCards, pickNewCards,
} from './queue';
import { today as todayOf } from './day';

/**
 * Seri: art arda en az bir ReviewLog olan günler. Bugün çalışıldıysa bugün dahil,
 * çalışılmadıysa dünden geriye sayılır (bugün henüz çalışmamak seriyi bozmaz).
 */
export async function getStreak(today: number): Promise<number> {
  const days = new Set((await db.reviews.orderBy('day').uniqueKeys()) as number[]);
  let d = days.has(today) ? today : today - 1;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  return n;
}

/** Çalışılan (en az bir cevap) günlerin sıralı listesi. */
export async function getStudyDays(): Promise<number[]> {
  return (await db.reviews.orderBy('day').uniqueKeys()) as number[];
}

/** [fromDay, toDay] aralığında gün başına cevap (ReviewLog) sayısı — ısı haritası için. */
export async function getDailyCounts(fromDay: number, toDay: number): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const logs = await db.reviews.where('day').between(fromDay, toDay, true, true).toArray();
  for (const r of logs) out.set(r.day, (out.get(r.day) ?? 0) + 1);
  return out;
}

/** Kutu başına kart sayısı (askıdaki kartlar hariç). deckId verilmezse tüm setler. */
export async function countByBox(deckId?: string): Promise<Record<Box, number>> {
  const counts = Object.fromEntries(BOX_ORDER.map((b) => [b, 0])) as Record<Box, number>;
  const cards = deckId ? await db.cards.where('deckId').equals(deckId).toArray() : await db.cards.toArray();
  for (const c of cards) if (!c.suspended) counts[c.box] = (counts[c.box] ?? 0) + 1;
  return counts;
}

export interface TodayOverview {
  today: number;
  /** Bugün sorulacak tekrar sayısı (gömme ve üst sınır uygulanmış) */
  dueCount: number;
  /** Vadesi gelmiş toplam (gömmeden önce) */
  dueTotal: number;
  /** Kardeşi yüzünden yarına kalan tekrar */
  buriedCount: number;
  /** Günlük tekrar sınırı yüzünden kalan */
  cappedCount: number;
  /** Şimdi başlatılırsa yeni kart oturumuna gelecek kart sayısı */
  newAvailable: number;
  /** Bugün tanışılan yeni kart */
  newDoneToday: number;
  newLimit: number;
  /** Günlük setlerde henüz tanışılmamış toplam kart (kardeş kuralı/limit hariç) */
  newRemainingTotal: number;
  /** Bugün tekrar oturumunda cevaplanan kart */
  reviewedToday: number;
  /** Bugünkü tüm cevaplar (learn + review) */
  answersToday: number;
  /** Sıradaki vade (bugünden sonra) */
  nextDue: { day: number; count: number } | null;
  /** Günlük çalışmaya dahil setlerdeki etkin kart sayısı */
  dailyCardCount: number;
  /** Tüm setlerde kutu başına kart (askıdakiler hariç) — countByBox() ile aynı */
  boxCounts: Record<Box, number>;
}

/**
 * Bugün paneli için tek seferlik özet. Kartları bir kez okur ve queue.ts'deki saf seçicileri
 * kullanır (selectNewCards / selectDueDetailed ile aynı sonuç). liveQuery içinde kullanılabilir.
 */
export async function getTodayOverview(settings: Settings, today: number = todayOf(settings)): Promise<TodayOverview> {
  const dailyDecks = await dailyDeckIds();
  const cards = await db.cards.toArray();
  const logs = await db.reviews.where('day').equals(today).toArray();
  const byId = new Map<string, Card>();
  for (const c of cards) byId.set(c.id, c);
  const lookup = (id: string) => byId.get(id);

  const boxCounts = Object.fromEntries(BOX_ORDER.map((b) => [b, 0])) as Record<Box, number>;
  const newCandidates: Card[] = [];
  const due: Card[] = [];
  let newDoneToday = 0;
  let newRemainingTotal = 0;
  let dailyCardCount = 0;
  for (const c of cards) {
    if (introducedOn(c, today)) newDoneToday++;
    if (c.suspended) continue;
    boxCounts[c.box] = (boxCounts[c.box] ?? 0) + 1;
    if (!dailyDecks.has(c.deckId)) continue;
    dailyCardCount++;
    if (c.box === 'new') {
      newRemainingTotal++;
      newCandidates.push(c);
    } else if (isReviewable(c, dailyDecks, settings)) {
      const e = effectiveDue(c, settings);
      if (e != null && e <= today) due.push(c);
    }
  }

  const reviewedToday = countReviewLogs(logs);
  const dueSel = pickDueCards(due, lookup, { settings, today, reviewedToday });
  const remaining = Math.max(0, dailyNewLimit(settings) - newDoneToday);
  const fresh = pickNewCards(newCandidates, lookup, { settings, today, remaining, dailyDecks });
  return {
    today,
    dueCount: dueSel.cards.length,
    dueTotal: dueSel.dueTotal,
    buriedCount: dueSel.buried,
    cappedCount: dueSel.capped,
    newAvailable: fresh.length,
    newDoneToday,
    newLimit: dailyNewLimit(settings),
    newRemainingTotal,
    reviewedToday,
    answersToday: logs.length,
    nextDue: findNextDue(cards, { settings, today, dailyDecks }),
    dailyCardCount,
    boxCounts,
  };
}
