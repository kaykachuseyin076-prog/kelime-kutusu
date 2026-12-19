import { describe, expect, it } from 'vitest';
import type { Box } from '../db/types';
import {
  answerReview, createReviewSession, currentReviewCard, dropReviewCards, finalReviewBoxes, isReviewState, reviewProgress,
  reviewTally, setReviewBox, skipReask, type ReviewCardRef, type ReviewState,
} from './reviewSession';
import { seqRng } from './test-helpers';

const ref = (i: number, fromBox: Box): ReviewCardRef => ({ cardId: `e${i}:en-tr`, entryId: `e${i}`, deckId: 'd', dir: 'en-tr', fromBox, due: 99 });

function answerAll(s: ReviewState, answer: (id: string, st: ReviewState) => 'correct' | 'wrong'): { s: ReviewState; asked: string[] } {
  const asked: string[] = [];
  let st = s;
  let i = 0;
  while (st.phase !== 'summary' && i++ < 500) {
    const id = currentReviewCard(st)!.cardId;
    asked.push(id);
    st = answerReview(st, answer(id, st), seqRng(i));
  }
  return { s: st, asked };
}

describe('reviewSession', () => {
  it('her kart bir kez sorulur; ilk cevap kutuyu belirler; yanlışlar sonda doğru bilinene kadar gelir', () => {
    const s0 = createReviewSession([ref(1, 'day'), ref(2, 'week'), ref(3, 'month'), ref(4, 'learned')], { day: 100 });
    expect(reviewProgress(s0).counter).toBe('1/4');
    const wrongTimes: Record<string, number> = { 'e2:en-tr': 3 }; // ilk geçişte + 2 kez yeniden sormada yanlış
    const { s, asked } = answerAll(s0, (id) => {
      if ((wrongTimes[id] ?? 0) > 0) {
        wrongTimes[id]--;
        return 'wrong';
      }
      return 'correct';
    });
    expect(asked.slice(0, 4)).toEqual(['e1:en-tr', 'e2:en-tr', 'e3:en-tr', 'e4:en-tr']);
    expect(asked.slice(4)).toEqual(['e2:en-tr', 'e2:en-tr', 'e2:en-tr']);
    expect(s.first).toEqual({ 'e1:en-tr': 'correct', 'e2:en-tr': 'wrong', 'e3:en-tr': 'correct', 'e4:en-tr': 'correct' });
    expect(finalReviewBoxes(s)).toEqual({ 'e1:en-tr': 'week', 'e2:en-tr': 'day', 'e3:en-tr': 'learned', 'e4:en-tr': 'learned' });
    const t = reviewTally(s);
    expect([t.correct, t.wrong, t.promoted, t.demoted, t.stayed]).toEqual([3, 1, 2, 1, 1]);
  });

  it('yeniden sorma kutuyu değiştirmez ve atlanabilir', () => {
    let s = createReviewSession([ref(1, 'month'), ref(2, 'day')], { day: 1 });
    s = answerReview(s, 'wrong');
    s = answerReview(s, 'wrong');
    expect(s.phase).toBe('reask');
    expect(reviewProgress(s)).toMatchObject({ label: 'Yanlışları tekrar', counter: '2 kaldı' });
    s = answerReview(s, 'correct');
    expect(reviewProgress(s).counter).toBe('1 kaldı');
    s = skipReask(s);
    expect(s.phase).toBe('summary');
    expect(finalReviewBoxes(s)).toEqual({ 'e1:en-tr': 'day', 'e2:en-tr': 'day' });
  });

  it('hepsi doğruysa yeniden sorma yok', () => {
    const { s, asked } = answerAll(createReviewSession([ref(1, 'day'), ref(2, 'day')], { day: 1 }), () => 'correct');
    expect(asked).toHaveLength(2);
    expect(s.phase).toBe('summary');
  });

  it('özet ekranında hedef kutu düzeltilebilir', () => {
    let { s } = answerAll(createReviewSession([ref(1, 'week')], { day: 1 }), (_id, st) => (st.phase === 'first' ? 'wrong' : 'correct'));
    expect(finalReviewBoxes(s)['e1:en-tr']).toBe('day');
    s = setReviewBox(s, 'e1:en-tr', 'month');
    expect(finalReviewBoxes(s)['e1:en-tr']).toBe('month');
    expect(reviewTally(s).promoted).toBe(1);
  });

  it('Card nesnelerinden oluşturulabilir; JSON ile kaldığı yerden devam eder', () => {
    const card = { id: 'x:tr-en', entryId: 'x', deckId: 'd', dir: 'tr-en' as const, box: 'week' as const, due: 5, reviews: 1, lapses: 0, suspended: false, sortKey: 1 };
    let s = createReviewSession([card, { ...card, id: 'y:tr-en', entryId: 'y' }], { day: 5 });
    expect(s.cards[0]).toEqual({ cardId: 'x:tr-en', entryId: 'x', deckId: 'd', dir: 'tr-en', fromBox: 'week', due: 5 });
    s = answerReview(s, 'wrong');
    const restored = JSON.parse(JSON.stringify(s));
    expect(isReviewState(restored)).toBe(true);
    let r = answerReview(restored, 'correct');
    r = answerReview(r, 'correct');
    expect(r.phase).toBe('summary');
    expect(finalReviewBoxes(r)).toEqual({ 'x:tr-en': 'day', 'y:tr-en': 'month' });
    expect(isReviewState({ kind: 'review', version: 1 })).toBe(false);
  });

  it('silinen kartlar çıkarılır', () => {
    let s = createReviewSession([ref(1, 'day'), ref(2, 'day'), ref(3, 'day')], { day: 1 });
    s = answerReview(s, 'correct');
    const d = dropReviewCards(s, ['e2:en-tr'])!;
    expect(currentReviewCard(d)!.cardId).toBe('e3:en-tr');
    expect(dropReviewCards(s, ['e1:en-tr', 'e2:en-tr', 'e3:en-tr'])).toBeNull();
  });
});
