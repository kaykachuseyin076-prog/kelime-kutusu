import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/schema';
import { resetEntryProgress, deleteEntry } from '../db/repo';
import { createLearnSession, setLearnBox, answerLearn } from './learnSession';
import { answerReview, createReviewSession, setReviewBox } from './reviewSession';
import { commitLearnSession, commitReviewSession } from './commit';
import { selectDueCards, selectNewCards } from './queue';
import { toCardRef } from './sessionTypes';
import { loadSession, peekSession, saveSession } from './sessionStore';
import { makeDeck, playLearn, settingsWith } from './test-helpers';

const D = 30_000;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('commitLearnSession', () => {
  it('kartları seçilen kutuyla yazar, ReviewLog(kind=learn) ekler, kayıtlı oturumu siler', async () => {
    await makeDeck(4);
    const s = settingsWith();
    const cards = await selectNewCards(s, D);
    let st = playLearn(createLearnSession(cards.map(toCardRef), { day: D, rounds: 3 }), (r, x) => (r.cardId === cards[1].id && x.round === 2 ? 'wrong' : 'correct'));
    st = setLearnBox(st, cards[2].id, 'month');
    st = setLearnBox(st, cards[3].id, 'learned');
    await saveSession(st);

    const res = await commitLearnSession(st, s, 123);
    expect(res).toMatchObject({ saved: 4, skipped: 0, correct: 3, wrong: 1, byBox: { day: 1, week: 1, month: 1, learned: 1 } });

    const after = await db.cards.bulkGet(cards.map((c) => c.id));
    expect(after.map((c) => [c!.box, c!.due, c!.introducedDay, c!.lastReviewedDay, c!.reviews, c!.lapses])).toEqual([
      ['week', D + 7, D, D, 1, 0],
      ['day', D + 1, D, D, 1, 0],
      ['month', D + 30, D, D, 1, 0],
      ['learned', D + 90, D, D, 1, 0],
    ]);
    const logs = await db.reviews.orderBy('id').toArray();
    expect(logs).toHaveLength(4);
    expect(logs.every((l) => l.kind === 'learn' && l.day === D && l.ts === 123 && l.fromBox === 'new')).toBe(true);
    expect(logs.map((l) => [l.result, l.toBox])).toEqual([['correct', 'week'], ['wrong', 'day'], ['correct', 'month'], ['correct', 'learned']]);
    expect(await db.sessions.get('learn')).toBeUndefined();
  });

  it('learnedRecheckDays=null → öğrenildi kartının vadesi null', async () => {
    await makeDeck(1);
    const s = settingsWith({ learnedRecheckDays: null });
    const cards = await selectNewCards(s, D);
    const st = setLearnBox(playLearn(createLearnSession(cards.map(toCardRef), { day: D, rounds: 2 })), cards[0].id, 'learned');
    await commitLearnSession(st, s);
    expect((await db.cards.get(cards[0].id))!.due).toBeNull();
  });

  it('iki kez kaydetmek kartları bozmaz; silinen kart atlanır; bitmemiş oturum kaydedilmez', async () => {
    const { entries } = await makeDeck(3);
    const s = settingsWith();
    const cards = await selectNewCards(s, D);
    const st = playLearn(createLearnSession(cards.map(toCardRef), { day: D, rounds: 2 }));
    await deleteEntry(entries[2].id);
    const r1 = await commitLearnSession(st, s);
    expect([r1.saved, r1.skipped]).toEqual([2, 1]);
    const r2 = await commitLearnSession(st, s);
    expect([r2.saved, r2.skipped]).toEqual([0, 3]);
    expect(await db.reviews.count()).toBe(2);

    const unfinished = answerLearn(createLearnSession(cards.map(toCardRef), { day: D, rounds: 2 }), 'correct');
    await expect(commitLearnSession(unfinished, s)).rejects.toThrow();
  });
});

describe('commitReviewSession', () => {
  it('ilk cevaba göre kutu/vade/lapses yazar, ReviewLog(kind=review) ekler', async () => {
    await makeDeck(4);
    const s = settingsWith();
    const all = (await db.cards.toArray()).filter((c) => c.dir === 'en-tr');
    const boxes = ['day', 'week', 'month', 'learned'] as const;
    for (let i = 0; i < 4; i++) await db.cards.update(all[i].id, { box: boxes[i], due: D, introducedDay: D - 40, lapses: 1 });
    const due = await selectDueCards(s, D);
    expect(due).toHaveLength(4);
    let st = createReviewSession(due, { day: D });
    const wrongId = due.find((c) => c.box === 'week')!.id;
    for (const c of due) st = answerReview(st, c.id === wrongId ? 'wrong' : 'correct');
    st = answerReview(st, 'correct'); // yeniden sorma
    expect(st.phase).toBe('summary');
    await saveSession(st);

    const res = await commitReviewSession(st, s, 77);
    expect(res).toMatchObject({ saved: 4, correct: 3, wrong: 1, byBox: { day: 1, week: 1, month: 0, learned: 2 } });
    const byId = new Map((await db.cards.toArray()).map((c) => [c.id, c]));
    for (const c of due) {
      const a = byId.get(c.id)!;
      const expected = { day: ['week', D + 7, 1], week: ['day', D + 1, 2], month: ['learned', D + 90, 1], learned: ['learned', D + 90, 1] }[c.box as 'day'];
      expect([a.box, a.due, a.lapses]).toEqual(expected);
      expect([a.lastReviewedDay, a.reviews]).toEqual([D, 1]);
    }
    const logs = await db.reviews.toArray();
    expect(logs).toHaveLength(4); // yeniden sorma loglanmaz
    expect(logs.every((l) => l.kind === 'review' && l.day === D && l.ts === 77)).toBe(true);
    expect(logs.find((l) => l.cardId === wrongId)).toMatchObject({ result: 'wrong', fromBox: 'week', toBox: 'day' });
    expect(await db.sessions.get('review')).toBeUndefined();
  });

  it('elle yukarı taşınan yanlış kart lapses artırmaz; oturum sırasında sıfırlanan kart atlanır', async () => {
    const { entries } = await makeDeck(2);
    const s = settingsWith();
    const cards = (await db.cards.toArray()).filter((c) => c.dir === 'en-tr');
    for (const c of cards) await db.cards.update(c.id, { box: 'week', due: D, introducedDay: D - 10 });
    let st = createReviewSession(await selectDueCards(s, D), { day: D });
    st = answerReview(st, 'wrong');
    st = answerReview(st, 'wrong');
    st = answerReview(st, 'correct');
    st = answerReview(st, 'correct');
    const firstId = st.cards[0].cardId;
    st = setReviewBox(st, firstId, 'month');
    const other = st.cards[1];
    await resetEntryProgress(other.entryId);
    const res = await commitReviewSession(st, s);
    expect([res.saved, res.skipped]).toEqual([1, 1]);
    const a = (await db.cards.get(firstId))!;
    expect([a.box, a.due, a.lapses]).toEqual(['month', D + 30, 0]);
    expect((await db.cards.get(other.cardId))!.box).toBe('new');
    expect(entries).toHaveLength(2);
  });
});

describe('sessionStore', () => {
  it('bugünün oturumunu geri yükler; eski günün ya da bozuk kaydı silinir', async () => {
    const st = createLearnSession([{ cardId: 'a:en-tr', entryId: 'a', deckId: 'd', dir: 'en-tr' }], { day: D, rounds: 2 });
    await saveSession(st);
    expect(await peekSession('learn', D)).toEqual(st);
    expect(await loadSession('learn', D)).toEqual(st);
    expect(await peekSession('learn', D + 1)).toBeNull();
    expect(await loadSession('learn', D + 1)).toBeNull();
    expect(await db.sessions.get('learn')).toBeUndefined();

    await db.sessions.put({ key: 'review', day: D, state: { bozuk: true }, updatedAt: 0 });
    expect(await loadSession('review', D)).toBeNull();
    expect(await db.sessions.count()).toBe(0);
  });
});
