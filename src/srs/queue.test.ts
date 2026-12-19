import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/schema';
import { updateDeck, updateSettings } from '../db/repo';
import { selectDueCards, selectDueDetailed, selectNewCards, nextDueAfter } from './queue';
import { createReviewSession, answerReview } from './reviewSession';
import { commitReviewSession } from './commit';
import { entryOrderOf, makeDeck, runLearnDay, seqRng, settingsWith } from './test-helpers';

const D = 20_000; // keyfi bir "bugün"

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const range = (a: number, b: number, dir: string) => Array.from({ length: b - a + 1 }, (_, i) => `w${a + i}:${dir}`);

describe('selectNewCards — kardeş kuralı ve günlük sınır', () => {
  it('1. gün 1–20 EN→TR, 2. gün 1–20 TR→EN, 3. gün 21–40 EN→TR (limit 20, aralık 1)', async () => {
    await makeDeck(50);
    const s = settingsWith({ dailyNewLimit: 20, siblingSpacingDays: 1 });

    const day1 = await runLearnDay(s, D);
    expect(await entryOrderOf(day1.map((c) => c.id))).toEqual(range(1, 20, 'en-tr'));

    const day2 = await runLearnDay(s, D + 1);
    expect(await entryOrderOf(day2.map((c) => c.id))).toEqual(range(1, 20, 'tr-en'));

    const day3 = await runLearnDay(s, D + 2);
    expect(await entryOrderOf(day3.map((c) => c.id))).toEqual(range(21, 40, 'en-tr'));

    const day4 = await selectNewCards(s, D + 3);
    expect(await entryOrderOf(day4.map((c) => c.id))).toEqual(range(21, 40, 'tr-en'));
  });

  it('bir yön tanıştırılan gün diğer yön asla gelmez (limit yüksek olsa da)', async () => {
    await makeDeck(5);
    const s = settingsWith({ dailyNewLimit: 100 });
    const day1 = await runLearnDay(s, D);
    expect(await entryOrderOf(day1.map((c) => c.id))).toEqual(range(1, 5, 'en-tr'));
    expect(await selectNewCards(s, D)).toEqual([]); // aynı gün kardeşler gelmez
    const day2 = await selectNewCards(s, D + 1);
    expect(await entryOrderOf(day2.map((c) => c.id))).toEqual(range(1, 5, 'tr-en'));
  });

  it('siblingSpacingDays=2: ikinci yön en erken 2 gün sonra', async () => {
    await makeDeck(60);
    const s = settingsWith({ dailyNewLimit: 20, siblingSpacingDays: 2 });
    await runLearnDay(s, D); // 1–20 en-tr
    const d2 = await runLearnDay(s, D + 1);
    expect(await entryOrderOf(d2.map((c) => c.id))).toEqual(range(21, 40, 'en-tr'));
    const d3 = await runLearnDay(s, D + 2);
    expect(await entryOrderOf(d3.map((c) => c.id))).toEqual(range(1, 20, 'tr-en'));
    const d4 = await selectNewCards(s, D + 3);
    expect(await entryOrderOf(d4.map((c) => c.id))).toEqual(range(21, 40, 'tr-en'));
  });

  it('siblingSpacingDays=0 olsa da iki yön aynı gün tanıştırılmaz', async () => {
    await makeDeck(3);
    const s = settingsWith({ dailyNewLimit: 20, siblingSpacingDays: 0 });
    const d1 = await selectNewCards(s, D);
    expect(await entryOrderOf(d1.map((c) => c.id))).toEqual(range(1, 3, 'en-tr'));
  });

  it('günlük sınır bugün zaten tanışılan kartları sayar', async () => {
    await makeDeck(50);
    await runLearnDay(settingsWith({ dailyNewLimit: 5 }), D);
    const more = await selectNewCards(settingsWith({ dailyNewLimit: 20 }), D);
    expect(more).toHaveLength(15);
    expect(await entryOrderOf(more.map((c) => c.id))).toEqual(range(6, 20, 'en-tr'));
    await runLearnDay(settingsWith({ dailyNewLimit: 20 }), D);
    expect(await selectNewCards(settingsWith({ dailyNewLimit: 20 }), D)).toEqual([]);
    // Ertesi gün sınır sıfırlanır
    expect(await selectNewCards(settingsWith({ dailyNewLimit: 20 }), D + 1)).toHaveLength(20);
  });

  it('inDaily=false setler ve askıdaki kartlar dahil edilmez', async () => {
    const a = await makeDeck(3, 'A');
    await makeDeck(3, 'B', 5_000);
    await updateDeck(a.deck.id, { inDaily: false });
    await updateSettings({ directions: 'en-tr' }); // tr-en askıya alınır
    const s = settingsWith({ directions: 'en-tr', dailyNewLimit: 20 });
    const day1 = await runLearnDay(s, D);
    expect(day1.every((c) => c.deckId !== a.deck.id && c.dir === 'en-tr')).toBe(true);
    expect(day1).toHaveLength(3);
    // Yalnız en-tr çalışılırken askıdaki kardeş kuralı engellemez; yeni kart kalmadı
    expect(await selectNewCards(s, D + 1)).toEqual([]);
  });

  it('eski set önce gelir (sortKey sırası)', async () => {
    await makeDeck(2, 'Eski');
    await makeDeck(2, 'Yeni', 10_000);
    const s = settingsWith({ dailyNewLimit: 3 });
    const d1 = await selectNewCards(s, D);
    const decks = await db.decks.orderBy('createdAt').toArray();
    expect(d1.map((c) => c.deckId)).toEqual([decks[0].id, decks[0].id, decks[1].id]);
  });

  it('rastgele sırada da iki yön aynı gün gelmez ve sayı doğru', async () => {
    await makeDeck(30);
    const s = settingsWith({ dailyNewLimit: 20, newCardOrder: 'random' });
    const picked = await selectNewCards(s, D, { rng: seqRng(42) });
    expect(picked).toHaveLength(20);
    expect(new Set(picked.map((c) => c.entryId)).size).toBe(20);
    const few = await selectNewCards(settingsWith({ dailyNewLimit: 50, newCardOrder: 'random' }), D, { rng: seqRng(3) });
    expect(few).toHaveLength(30); // 30 kayıt → en fazla 30 kart (kayıt başına bir yön)
  });
});

describe('selectDueCards — vadeli tekrarlar', () => {
  async function setCard(entryIdx: number, dir: 'en-tr' | 'tr-en', patch: Record<string, unknown>) {
    const entries = (await db.entries.toArray()).sort((a, b) => a.order - b.order);
    const id = `${entries[entryIdx].id}:${dir}`;
    await db.cards.update(id, { box: 'day', introducedDay: D - 30, lastReviewedDay: D - 10, ...patch });
    return id;
  }

  it('kaçırılan günler: gecikmiş kartlar kaybolmaz, en eski vade önce gelir', async () => {
    await makeDeck(5);
    const a = await setCard(0, 'en-tr', { due: D });
    const b = await setCard(1, 'en-tr', { due: D - 5, box: 'week' });
    const c = await setCard(2, 'en-tr', { due: D - 2 });
    await setCard(3, 'en-tr', { due: D + 1 }); // henüz değil
    const due = await selectDueCards(settingsWith(), D);
    expect(due.map((x) => x.id)).toEqual([b, c, a]);
  });

  it('kardeş gömme: iki yön aynı gün vadeliyse biri sorulur, diğeri ertesi gün gelir', async () => {
    await makeDeck(2);
    const s = settingsWith();
    const en = await setCard(0, 'en-tr', { due: D });
    const tr = await setCard(0, 'tr-en', { due: D });
    const other = await setCard(1, 'tr-en', { due: D });
    let det = await selectDueDetailed(s, D);
    expect(det.cards.map((c) => c.id)).toEqual([en, other]);
    expect(det.buried).toBe(1);
    expect(det.dueTotal).toBe(3);

    // Öndekini tekrar et ve kaydet → gömülen bugün yine çıkmaz
    let st = createReviewSession(det.cards, { day: D });
    st = answerReview(st, 'wrong');
    st = answerReview(st, 'correct');
    st = answerReview(st, 'correct'); // yeniden sorma
    await commitReviewSession(st, s);
    expect((await selectDueCards(s, D)).map((c) => c.id)).toEqual([]);

    // Ertesi gün: gömülen (daha eski vadeli) öne geçer, diğer yön (yanlış → yarın) gömülür
    det = await selectDueDetailed(s, D + 1);
    expect(det.cards.map((c) => c.id)).toEqual([tr]);
    expect(det.buried).toBe(1);
  });

  it('kardeşi bugün tanıştırılan kart gömülmez (tanışma ≠ tekrar)', async () => {
    await makeDeck(1);
    const s = settingsWith();
    const en = await setCard(0, 'en-tr', { due: D });
    await setCard(0, 'tr-en', { box: 'week', due: D + 7, introducedDay: D, lastReviewedDay: D });
    expect((await selectDueCards(s, D)).map((c) => c.id)).toEqual([en]);
  });

  it('maxReviewsPerDay bugün yapılan tekrarları da sayar', async () => {
    await makeDeck(6);
    for (let i = 0; i < 6; i++) await setCard(i, 'en-tr', { due: D - i });
    const s = settingsWith({ maxReviewsPerDay: 4 });
    const first = await selectDueDetailed(s, D);
    expect(first.cards).toHaveLength(4);
    expect(first.capped).toBe(2);
    let st = createReviewSession(first.cards.slice(0, 3), { day: D });
    for (let i = 0; i < 3; i++) st = answerReview(st, 'correct');
    await commitReviewSession(st, s);
    expect(await selectDueCards(s, D)).toHaveLength(1);
  });

  it('yeni, askıdaki ve inDaily=false kartlar gelmez', async () => {
    const { deck } = await makeDeck(3);
    await setCard(0, 'en-tr', { due: D, suspended: true });
    await db.cards.update((await db.cards.toArray()).find((c) => c.box === 'new')!.id, { due: D }); // bozuk veri: new + due
    const ok = await setCard(1, 'en-tr', { due: D });
    expect((await selectDueCards(settingsWith(), D)).map((c) => c.id)).toEqual([ok]);
    await updateDeck(deck.id, { inDaily: false });
    expect(await selectDueCards(settingsWith(), D)).toEqual([]);
  });

  it('öğrenildi kontrolü kapalıysa learned kartlar gelmez; açılınca due=null olanlar da gelir', async () => {
    await makeDeck(2);
    const a = await setCard(0, 'en-tr', { box: 'learned', due: D - 1 });
    const b = await setCard(1, 'en-tr', { box: 'learned', due: null, lastReviewedDay: D - 100 });
    expect(await selectDueCards(settingsWith({ learnedRecheckDays: null }), D)).toEqual([]);
    expect((await selectDueCards(settingsWith({ learnedRecheckDays: 90 }), D)).map((c) => c.id)).toEqual([b, a]);
  });

  it('nextDueAfter: sıradaki vade günü ve kayıt sayısı', async () => {
    await makeDeck(3);
    await setCard(0, 'en-tr', { due: D + 3 });
    await setCard(0, 'tr-en', { due: D + 3 });
    await setCard(1, 'en-tr', { due: D + 3 });
    await setCard(2, 'en-tr', { due: D + 9 });
    expect(await nextDueAfter(settingsWith(), D)).toEqual({ day: D + 3, count: 2 });
    expect(await nextDueAfter(settingsWith(), D + 10)).toBeNull();
  });
});
