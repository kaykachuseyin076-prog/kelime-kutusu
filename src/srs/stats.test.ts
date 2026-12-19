import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/schema';
import { updateDeck } from '../db/repo';
import type { ReviewLog } from '../db/types';
import { countByBox, getDailyCounts, getStreak, getTodayOverview } from './stats';
import { nextDueAfter, selectDueDetailed, selectNewCards } from './queue';
import { makeDeck, runLearnDay, settingsWith } from './test-helpers';

const D = 40_000;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

function log(day: number, kind: ReviewLog['kind'] = 'review'): ReviewLog {
  return { cardId: `c${day}`, entryId: 'e', deckId: 'd', ts: day, day, kind, result: 'correct', fromBox: 'day', toBox: 'week' };
}

describe('getStreak', () => {
  it('bugün çalışıldıysa bugünden, çalışılmadıysa dünden geriye sayar', async () => {
    expect(await getStreak(D)).toBe(0);
    await db.reviews.bulkAdd([log(D - 3), log(D - 2), log(D - 1), log(D - 1)]);
    expect(await getStreak(D)).toBe(3); // bugün henüz yok → dünden geriye
    await db.reviews.add(log(D, 'learn'));
    expect(await getStreak(D)).toBe(4);
    expect(await getStreak(D + 2)).toBe(0); // bir gün atlandı → seri bitti
    await db.reviews.add(log(D - 5));
    expect(await getStreak(D)).toBe(4); // aradaki boşluk eski günleri saymaz
  });

  it('getDailyCounts gün başına cevap sayısı', async () => {
    await db.reviews.bulkAdd([log(D), log(D), log(D - 1), log(D - 9)]);
    const m = await getDailyCounts(D - 2, D);
    expect([...m.entries()].sort()).toEqual([[D - 1, 1], [D, 2]]);
  });
});

describe('countByBox', () => {
  it('kutu başına (askıdakiler hariç), isteğe bağlı set filtresiyle', async () => {
    const a = await makeDeck(3, 'A');
    await makeDeck(2, 'B', 5_000);
    const cards = await db.cards.where('deckId').equals(a.deck.id).toArray();
    await db.cards.update(cards[0].id, { box: 'week' });
    await db.cards.update(cards[1].id, { box: 'learned' });
    await db.cards.update(cards[2].id, { suspended: true });
    expect(await countByBox(a.deck.id)).toEqual({ new: 3, day: 0, week: 1, month: 0, learned: 1 });
    expect(await countByBox()).toEqual({ new: 7, day: 0, week: 1, month: 0, learned: 1 });
  });
});

describe('getTodayOverview', () => {
  it('yeni/tekrar sayıları ve sıradaki vade', async () => {
    const { deck } = await makeDeck(30);
    const s = settingsWith({ dailyNewLimit: 20 });
    let o = await getTodayOverview(s, D);
    expect(o).toMatchObject({ dueCount: 0, newAvailable: 20, newDoneToday: 0, newLimit: 20, newRemainingTotal: 60, reviewedToday: 0, nextDue: null, dailyCardCount: 60 });

    // İlk gün: 5'i kontrol turunda yanlış → 1 Gün (yarın), 15'i 1 Hafta
    let n = 0;
    await runLearnDay(s, D, (_r, st) => (st.round === 2 ? (n++ < 5 ? 'wrong' : 'correct') : 'correct'));
    o = await getTodayOverview(s, D);
    expect(o).toMatchObject({ dueCount: 0, newAvailable: 0, newDoneToday: 20, answersToday: 20, nextDue: { day: D + 1, count: 5 } });

    o = await getTodayOverview(s, D + 1);
    expect(o).toMatchObject({ dueCount: 5, newAvailable: 20, newDoneToday: 0 });

    await updateDeck(deck.id, { inDaily: false });
    o = await getTodayOverview(s, D + 1);
    expect(o).toMatchObject({ dueCount: 0, newAvailable: 0, dailyCardCount: 0 });
  });
});

describe('getTodayOverview ↔ seçiciler tutarlılığı', () => {
  it('tek geçişli özet selectNewCards / selectDueDetailed / countByBox / nextDueAfter ile aynı sonucu verir', async () => {
    await makeDeck(40);
    await makeDeck(5, 'Kapalı', 3_000);
    const decks = await db.decks.orderBy('createdAt').toArray();
    await updateDeck(decks[1].id, { inDaily: false });
    const cards = (await db.cards.toArray()).sort((a, b) => a.sortKey - b.sortKey);
    // Karışık durumlar: kardeşler aynı gün vadeli, gecikmiş, öğrenildi (due=null), askıda, bugün tanışılmış
    const patch = async (i: number, p: Record<string, unknown>) => db.cards.update(cards[i].id, p);
    await patch(0, { box: 'day', due: D, introducedDay: D - 9, lastReviewedDay: D - 1 });
    await patch(1, { box: 'week', due: D - 3, introducedDay: D - 9, lastReviewedDay: D - 10 });
    await patch(2, { box: 'month', due: D - 1, introducedDay: D - 40 });
    await patch(4, { box: 'learned', due: null, introducedDay: D - 200, lastReviewedDay: D - 100 });
    await patch(6, { box: 'day', due: D, suspended: true });
    await patch(8, { box: 'week', due: D + 7, introducedDay: D, lastReviewedDay: D });
    await patch(10, { box: 'day', due: D + 2, introducedDay: D - 5 });
    await db.reviews.add({ cardId: cards[12].id, entryId: cards[12].entryId, deckId: cards[12].deckId, ts: 1, day: D, kind: 'review', result: 'correct', fromBox: 'day', toBox: 'week' });
    for (const s of [settingsWith(), settingsWith({ maxReviewsPerDay: 2, dailyNewLimit: 7 }), settingsWith({ learnedRecheckDays: null, siblingSpacingDays: 3 })]) {
      const o = await getTodayOverview(s, D);
      const due = await selectDueDetailed(s, D);
      expect([o.dueCount, o.dueTotal, o.buriedCount, o.cappedCount]).toEqual([due.cards.length, due.dueTotal, due.buried, due.capped]);
      expect(o.newAvailable).toBe((await selectNewCards(s, D)).length);
      expect(o.boxCounts).toEqual(await countByBox());
      expect(o.nextDue).toEqual(await nextDueAfter(s, D));
    }
  });
});

