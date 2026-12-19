// Oturum sonuçlarını tek bir Dexie işleminde yazar: kartlar + ReviewLog + kayıtlı oturumun silinmesi.
import { db } from '../db/schema';
import type { Card, ReviewLog, Settings } from '../db/types';
import { finalLearnBoxes, type LearnState } from './learnSession';
import { finalReviewBoxes, type ReviewState } from './reviewSession';
import { dueFor, type IntervalSettings, type StudyBox } from './scheduler';

export interface CommitResult {
  /** Yazılan kart sayısı */
  saved: number;
  /** Silinmiş ya da oturum sırasında başka yerden değişmiş olduğu için atlanan */
  skipped: number;
  correct: number;
  wrong: number;
  byBox: Record<StudyBox, number>;
}

function emptyResult(): CommitResult {
  return { saved: 0, skipped: 0, correct: 0, wrong: 0, byBox: { day: 0, week: 0, month: 0, learned: 0 } };
}

/**
 * Yeni kart oturumunu kaydeder (özet ekranındaki son kutularla).
 * Kart: box=seçilen, due=gün+aralık (learned → learnedRecheckDays ya da null), introducedDay=gün,
 * lastReviewedDay=gün, reviews+1. ReviewLog(kind='learn', result=kontrol turu sonucu).
 * Artık 'new' olmayan kartlar (ör. iki kez kaydetme) atlanır.
 */
export async function commitLearnSession(
  state: LearnState,
  settings: IntervalSettings | Settings,
  now: number = Date.now(),
): Promise<CommitResult> {
  if (state.phase !== 'summary') throw new Error('Oturum henüz bitmedi');
  const boxes = finalLearnBoxes(state);
  const res = emptyResult();
  await db.transaction('rw', [db.cards, db.reviews, db.sessions], async () => {
    const cards = await db.cards.bulkGet(state.cards.map((c) => c.cardId));
    const updated: Card[] = [];
    const logs: ReviewLog[] = [];
    state.cards.forEach((ref, i) => {
      const card = cards[i];
      if (!card || card.box !== 'new') {
        res.skipped++;
        return;
      }
      const box = boxes[ref.cardId];
      const result = state.check[ref.cardId] ?? 'wrong';
      updated.push({
        ...card,
        box,
        due: dueFor(box, settings, state.day),
        introducedDay: state.day,
        lastReviewedDay: state.day,
        reviews: (card.reviews ?? 0) + 1,
      });
      logs.push({
        cardId: card.id,
        entryId: card.entryId,
        deckId: card.deckId,
        ts: now,
        day: state.day,
        kind: 'learn',
        result,
        fromBox: 'new',
        toBox: box,
      });
      res.saved++;
      res.byBox[box]++;
      if (result === 'correct') res.correct++;
      else res.wrong++;
    });
    if (updated.length) await db.cards.bulkPut(updated);
    if (logs.length) await db.reviews.bulkAdd(logs);
    await db.sessions.delete('learn');
  });
  return res;
}

/**
 * Tekrar oturumunu kaydeder. İlk cevap kutuyu belirler (özet ekranında elle değiştirilebilir).
 * Kart: box=hedef, due=gün+aralık, lastReviewedDay=gün, reviews+1,
 * lapses+1 (ilk cevap yanlış ve kart 1 Gün'e kondu ise — kullanıcı "aslında biliyordum" diyerek
 * yukarı taşıdıysa sayılmaz). ReviewLog(kind='review', result=ilk cevap). Yeniden sormalar loglanmaz.
 * Oturum başından beri kutusu/vadesi değişmiş kartlar (ör. sıfırlanmış) atlanır.
 */
export async function commitReviewSession(
  state: ReviewState,
  settings: IntervalSettings | Settings,
  now: number = Date.now(),
): Promise<CommitResult> {
  if (state.phase !== 'summary') throw new Error('Oturum henüz bitmedi');
  const boxes = finalReviewBoxes(state);
  const res = emptyResult();
  await db.transaction('rw', [db.cards, db.reviews, db.sessions], async () => {
    const cards = await db.cards.bulkGet(state.cards.map((c) => c.cardId));
    const updated: Card[] = [];
    const logs: ReviewLog[] = [];
    state.cards.forEach((ref, i) => {
      const card = cards[i];
      const result = state.first[ref.cardId];
      if (!card || !result || card.box !== ref.fromBox || (card.due ?? null) !== (ref.due ?? null)) {
        res.skipped++;
        return;
      }
      const box = boxes[ref.cardId];
      updated.push({
        ...card,
        box,
        due: dueFor(box, settings, state.day),
        lastReviewedDay: state.day,
        reviews: (card.reviews ?? 0) + 1,
        lapses: (card.lapses ?? 0) + (result === 'wrong' && box === 'day' ? 1 : 0),
      });
      logs.push({
        cardId: card.id,
        entryId: card.entryId,
        deckId: card.deckId,
        ts: now,
        day: state.day,
        kind: 'review',
        result,
        fromBox: card.box,
        toBox: box,
      });
      res.saved++;
      res.byBox[box]++;
      if (result === 'correct') res.correct++;
      else res.wrong++;
    });
    if (updated.length) await db.cards.bulkPut(updated);
    if (logs.length) await db.reviews.bulkAdd(logs);
    await db.sessions.delete('review');
  });
  return res;
}
