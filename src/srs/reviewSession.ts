// "Tekrarlar" oturumu — saf, serileştirilebilir durum makinesi (SPEC §3.2).
//  Her vadeli kart bir kez sorulur; ilk cevap kutuyu belirler. Bilinemeyenler sonda doğru
//  bilinene kadar yeniden sorulur (kutuyu etkilemez). Özet ekranında kutular düzeltilebilir.
import type { Box, Card, ReviewResult } from '../db/types';
import { boxForReviewResult, type StudyBox } from './scheduler';
import { shuffledAvoiding, toCardRef, type Rng, type SessionCardRef, type SessionProgress } from './sessionTypes';

export type ReviewPhase = 'first' | 'reask' | 'summary';

export interface ReviewCardRef extends SessionCardRef {
  /** Oturum başındaki kutu */
  fromBox: Box;
  /** Oturum başındaki vade (kayıtta kartın arada değişip değişmediğini anlamak için) */
  due: number | null;
}

export interface ReviewState {
  kind: 'review';
  version: 1;
  day: number;
  cards: ReviewCardRef[];
  phase: ReviewPhase;
  queue: string[];
  index: number;
  /** İlk cevaplar — kutuyu belirler */
  first: Record<string, ReviewResult>;
  /** Yeniden sorma turuna giren kartlar */
  reaskIds: string[];
  /** Yeniden sormada doğru bilinenler */
  reaskDone: string[];
  reaskSkipped: boolean;
  /** Özet ekranındaki (önerilen ya da elle değiştirilmiş) hedef kutular */
  boxes: Record<string, StudyBox>;
  startedAt: number;
}

export function toReviewRef(c: Card): ReviewCardRef {
  return { ...toCardRef(c), fromBox: c.box, due: c.due };
}

export function createReviewSession(cards: (Card | ReviewCardRef)[], opts: { day: number; now?: number }): ReviewState {
  const refs = cards.map((c) => ('cardId' in c ? c : toReviewRef(c)));
  const seen = new Set<string>();
  const uniq = refs.filter((c) => (seen.has(c.cardId) ? false : (seen.add(c.cardId), true)));
  const s: ReviewState = {
    kind: 'review',
    version: 1,
    day: opts.day,
    cards: uniq,
    phase: 'first',
    queue: uniq.map((c) => c.cardId),
    index: 0,
    first: {},
    reaskIds: [],
    reaskDone: [],
    reaskSkipped: false,
    boxes: {},
    startedAt: opts.now ?? Date.now(),
  };
  return uniq.length ? s : toSummary(s);
}

export function isReviewState(x: unknown): x is ReviewState {
  const s = x as ReviewState | null;
  return (
    !!s && typeof s === 'object' && s.kind === 'review' && s.version === 1 && Array.isArray(s.cards) && Array.isArray(s.queue) &&
    typeof s.index === 'number' && typeof s.day === 'number' && ['first', 'reask', 'summary'].includes(s.phase) &&
    !!s.first && !!s.boxes
  );
}

export function currentReviewCard(s: ReviewState): ReviewCardRef | null {
  if (s.phase === 'summary') return null;
  const id = s.queue[s.index];
  return id == null ? null : (s.cards.find((c) => c.cardId === id) ?? null);
}

/** İlk cevaba göre önerilen hedef kutu. */
export function suggestedReviewBox(s: ReviewState, cardId: string): StudyBox {
  const ref = s.cards.find((c) => c.cardId === cardId);
  return boxForReviewResult(ref?.fromBox ?? 'day', s.first[cardId] ?? 'wrong');
}

function toSummary(s: ReviewState): ReviewState {
  const boxes: Record<string, StudyBox> = {};
  for (const c of s.cards) boxes[c.cardId] = s.boxes[c.cardId] ?? suggestedReviewBox(s, c.cardId);
  return { ...s, phase: 'summary', queue: [], index: 0, boxes };
}

function advancePass(s: ReviewState, rng: Rng): ReviewState {
  if (s.phase === 'first') {
    const wrong = s.cards.map((c) => c.cardId).filter((id) => s.first[id] === 'wrong');
    if (wrong.length) {
      return {
        ...s,
        phase: 'reask',
        queue: shuffledAvoiding(wrong, s.queue[s.queue.length - 1], rng),
        index: 0,
        reaskIds: wrong,
        reaskDone: [],
      };
    }
  }
  return toSummary(s);
}

/** Geçerli karta cevap ver. İlk geçişte sonuç kutuyu belirler; yeniden sormada yanlış → sona eklenir. */
export function answerReview(s: ReviewState, result: ReviewResult, rng: Rng = Math.random): ReviewState {
  if (s.phase === 'summary') return s;
  const id = s.queue[s.index];
  if (id == null) return advancePass(s, rng);
  let next: ReviewState = { ...s, index: s.index + 1 };
  if (s.phase === 'first') {
    if (!(id in s.first)) next.first = { ...s.first, [id]: result };
  } else if (result === 'wrong') {
    next.queue = [...s.queue, id];
  } else if (!s.reaskDone.includes(id)) {
    next.reaskDone = [...s.reaskDone, id];
  }
  if (next.index >= next.queue.length) next = advancePass(next, rng);
  return next;
}

/** Yeniden sorma turunu atla → özet (kutular değişmez). */
export function skipReask(s: ReviewState): ReviewState {
  return s.phase === 'reask' ? toSummary({ ...s, reaskSkipped: true }) : s;
}

export function setReviewBox(s: ReviewState, cardId: string, box: StudyBox): ReviewState {
  if (s.phase !== 'summary' || !s.cards.some((c) => c.cardId === cardId)) return s;
  return { ...s, boxes: { ...s.boxes, [cardId]: box } };
}

export function finalReviewBoxes(s: ReviewState): Record<string, StudyBox> {
  const out: Record<string, StudyBox> = {};
  for (const c of s.cards) out[c.cardId] = s.boxes[c.cardId] ?? suggestedReviewBox(s, c.cardId);
  return out;
}

export interface ReviewTally {
  correct: number;
  wrong: number;
  /** Hedef kutu başına kart sayısı */
  byBox: Record<StudyBox, number>;
  /** Bir üst kutuya çıkan / 1 Gün'e düşen / yerinde kalan */
  promoted: number;
  demoted: number;
  stayed: number;
}

const RANK: Record<Box, number> = { new: 0, day: 1, week: 2, month: 3, learned: 4 };

export function reviewTally(s: ReviewState): ReviewTally {
  const boxes = finalReviewBoxes(s);
  const t: ReviewTally = { correct: 0, wrong: 0, byBox: { day: 0, week: 0, month: 0, learned: 0 }, promoted: 0, demoted: 0, stayed: 0 };
  for (const c of s.cards) {
    const r = s.first[c.cardId];
    if (r === 'correct') t.correct++;
    else if (r === 'wrong') t.wrong++;
    const to = boxes[c.cardId];
    t.byBox[to]++;
    const d = RANK[to] - RANK[c.fromBox];
    if (d > 0) t.promoted++;
    else if (d < 0) t.demoted++;
    else t.stayed++;
  }
  return t;
}

export function reviewProgress(s: ReviewState): SessionProgress {
  const n = s.cards.length;
  if (s.phase === 'summary') return { done: 1, total: 1, label: 'Özet', counter: `${n} kart` };
  if (s.phase === 'reask') {
    const total = s.reaskIds.length;
    const done = s.reaskDone.length;
    return { done, total, label: 'Yanlışları tekrar', counter: `${total - done} kaldı` };
  }
  return { done: s.index, total: n, label: 'Tekrar', counter: `${Math.min(s.index + 1, n)}/${n}` };
}

/** Silinmiş kartları oturumdan çıkar. Hiç kart kalmazsa null. */
export function dropReviewCards(s: ReviewState, cardIds: Iterable<string>): ReviewState | null {
  const drop = new Set(cardIds);
  if (!drop.size) return s;
  const cards = s.cards.filter((c) => !drop.has(c.cardId));
  if (!cards.length) return null;
  const before = s.queue.slice(0, s.index).filter((id) => !drop.has(id)).length;
  const omit = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.has(k)));
  let next: ReviewState = {
    ...s,
    cards,
    queue: s.queue.filter((id) => !drop.has(id)),
    index: before,
    first: omit(s.first),
    boxes: omit(s.boxes),
    reaskIds: s.reaskIds.filter((id) => !drop.has(id)),
    reaskDone: s.reaskDone.filter((id) => !drop.has(id)),
  };
  if (next.phase !== 'summary' && next.index >= next.queue.length) next = advancePass(next, Math.random);
  return next;
}
