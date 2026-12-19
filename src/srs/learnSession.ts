// "Yeni kartlar" oturumu — saf, serileştirilebilir durum makinesi (SPEC §3.1).
//  Tur 1 Tanışma (puanlanmaz) → Tur 2 Kontrol (önerilen kutuyu belirler) → Tur 3..N Pekiştirme
//  → Ezber turu (son turda bilinemeyenler, her biri bir kez doğru bilinene kadar; atlanabilir)
//  → Özet ("Kutulara ayır", kutular elle değiştirilebilir).
// Her fonksiyon yeni bir durum döndürür; girdiyi değiştirmez. Durum JSON.stringify ile kaydedilip
// JSON.parse ile geri yüklenebilir.
import type { ReviewResult } from '../db/types';
import { boxForLearnResult, type StudyBox } from './scheduler';
import { shuffledAvoiding, type Rng, type SessionCardRef, type SessionProgress } from './sessionTypes';

export type LearnPhase = 'round' | 'memorize' | 'summary';
export type LearnStage = 'intro' | 'check' | 'reinforce' | 'memorize' | 'summary';

export const MIN_LEARN_ROUNDS = 2;
export const MAX_LEARN_ROUNDS = 10;

export interface LearnState {
  kind: 'learn';
  version: 1;
  /** Oturumun günü (kayıtta introducedDay/due bu güne göre yazılır) */
  day: number;
  totalRounds: number;
  cards: SessionCardRef[];
  phase: LearnPhase;
  /** 1..totalRounds (ezber/özet sırasında totalRounds) */
  round: number;
  /** Geçerli geçişteki kart id sırası */
  queue: string[];
  /** queue içindeki konum */
  index: number;
  /** Tur 2 (Kontrol) sonuçları — önerilen kutuyu belirler */
  check: Record<string, ReviewResult>;
  /** Tur 2'den itibaren her turdaki sonuçlar (kart başına sırayla) */
  history: Record<string, ReviewResult[]>;
  /** Geçerli turda bilinemeyenler */
  missed: string[];
  /** Ezber turuna giren kartlar */
  memorizeIds: string[];
  /** Ezber turunda doğru bilinenler */
  memorizeDone: string[];
  memorizeSkipped: boolean;
  /** Özet ekranındaki (önerilen ya da elle değiştirilmiş) kutular */
  boxes: Record<string, StudyBox>;
  startedAt: number;
}

export function clampLearnRounds(n: number): number {
  if (!Number.isFinite(n)) return 3;
  return Math.min(MAX_LEARN_ROUNDS, Math.max(MIN_LEARN_ROUNDS, Math.round(n)));
}

export function createLearnSession(
  cards: SessionCardRef[],
  opts: { day: number; rounds: number; now?: number },
): LearnState {
  // Aynı kart iki kez gelmesin.
  const seen = new Set<string>();
  const uniq = cards.filter((c) => (seen.has(c.cardId) ? false : (seen.add(c.cardId), true)));
  const base: LearnState = {
    kind: 'learn',
    version: 1,
    day: opts.day,
    totalRounds: clampLearnRounds(opts.rounds),
    cards: uniq,
    phase: 'round',
    round: 1,
    queue: uniq.map((c) => c.cardId),
    index: 0,
    check: {},
    history: {},
    missed: [],
    memorizeIds: [],
    memorizeDone: [],
    memorizeSkipped: false,
    boxes: {},
    startedAt: opts.now ?? Date.now(),
  };
  return uniq.length ? base : toSummary(base);
}

export function isLearnState(x: unknown): x is LearnState {
  const s = x as LearnState | null;
  return (
    !!s && typeof s === 'object' && s.kind === 'learn' && s.version === 1 && Array.isArray(s.cards) && Array.isArray(s.queue) &&
    typeof s.index === 'number' && typeof s.round === 'number' && typeof s.day === 'number' &&
    ['round', 'memorize', 'summary'].includes(s.phase) && !!s.check && !!s.boxes
  );
}

export function learnStage(s: LearnState): LearnStage {
  if (s.phase === 'summary') return 'summary';
  if (s.phase === 'memorize') return 'memorize';
  if (s.round === 1) return 'intro';
  if (s.round === 2) return 'check';
  return 'reinforce';
}

export const LEARN_STAGE_LABEL: Record<LearnStage, string> = {
  intro: 'Tanışma',
  check: 'Kontrol',
  reinforce: 'Pekiştirme',
  memorize: 'Ezber turu',
  summary: 'Kutulara ayır',
};

/** Sıradaki kart (özet aşamasında null). */
export function currentLearnCard(s: LearnState): SessionCardRef | null {
  if (s.phase === 'summary') return null;
  const id = s.queue[s.index];
  return id == null ? null : (s.cards.find((c) => c.cardId === id) ?? null);
}

function toSummary(s: LearnState): LearnState {
  const boxes: Record<string, StudyBox> = {};
  for (const c of s.cards) boxes[c.cardId] = s.boxes[c.cardId] ?? boxForLearnResult(s.check[c.cardId] ?? 'wrong');
  return { ...s, phase: 'summary', round: s.totalRounds, queue: [], index: 0, boxes };
}

/** Geçiş bitince bir sonraki aşamaya geç. */
function advancePass(s: LearnState, rng: Rng): LearnState {
  const lastId = s.queue[s.queue.length - 1];
  if (s.phase === 'round') {
    if (s.round < s.totalRounds) {
      return {
        ...s,
        round: s.round + 1,
        queue: shuffledAvoiding(s.cards.map((c) => c.cardId), lastId, rng),
        index: 0,
        missed: [],
      };
    }
    // Son tur bitti → ezber turu (bilinemeyen varsa)
    if (s.missed.length) {
      return {
        ...s,
        phase: 'memorize',
        queue: shuffledAvoiding(s.missed, lastId, rng),
        index: 0,
        memorizeIds: [...s.missed],
        memorizeDone: [],
      };
    }
    return toSummary(s);
  }
  return toSummary(s);
}

/**
 * Geçerli karta cevap ver. Tur 1'de sonuç yok sayılır (yalnızca ilerler).
 * Ezber turunda yanlış bilinen kart kuyruğun sonuna eklenir.
 */
export function answerLearn(s: LearnState, result: ReviewResult, rng: Rng = Math.random): LearnState {
  if (s.phase === 'summary') return s;
  const id = s.queue[s.index];
  if (id == null) return advancePass(s, rng);
  let next: LearnState = { ...s, index: s.index + 1 };

  if (s.phase === 'round' && s.round >= 2) {
    next.history = { ...s.history, [id]: [...(s.history[id] ?? []), result] };
    if (s.round === 2) next.check = { ...s.check, [id]: result };
    if (result === 'wrong' && !s.missed.includes(id)) next.missed = [...s.missed, id];
  } else if (s.phase === 'memorize') {
    if (result === 'wrong') next.queue = [...s.queue, id];
    else if (!s.memorizeDone.includes(id)) next.memorizeDone = [...s.memorizeDone, id];
  }

  if (next.index >= next.queue.length) next = advancePass(next, rng);
  return next;
}

/** Ezber turunu atla / yarıda bırak → özet. Yalnızca ezber turunda etkilidir. */
export function skipMemorize(s: LearnState): LearnState {
  if (s.phase === 'summary') return s;
  if (s.phase === 'memorize') return toSummary({ ...s, memorizeSkipped: true });
  return s;
}

/** Özet ekranında kartın kutusunu değiştir. */
export function setLearnBox(s: LearnState, cardId: string, box: StudyBox): LearnState {
  if (s.phase !== 'summary' || !s.cards.some((c) => c.cardId === cardId)) return s;
  return { ...s, boxes: { ...s.boxes, [cardId]: box } };
}

/** Kontrol turuna göre önerilen kutu. */
export function suggestedLearnBox(s: LearnState, cardId: string): StudyBox {
  return boxForLearnResult(s.check[cardId] ?? 'wrong');
}

/** Özet: kart başına son (seçilmiş) kutu. */
export function finalLearnBoxes(s: LearnState): Record<string, StudyBox> {
  const out: Record<string, StudyBox> = {};
  for (const c of s.cards) out[c.cardId] = s.boxes[c.cardId] ?? suggestedLearnBox(s, c.cardId);
  return out;
}

/** Kutu başına kart sayısı (özet için). */
export function learnBoxCounts(s: LearnState): Record<StudyBox, number> {
  const counts: Record<StudyBox, number> = { day: 0, week: 0, month: 0, learned: 0 };
  for (const b of Object.values(finalLearnBoxes(s))) counts[b]++;
  return counts;
}

export function learnProgress(s: LearnState): SessionProgress {
  const n = s.cards.length;
  const stage = learnStage(s);
  if (s.phase === 'summary') return { done: 1, total: 1, label: LEARN_STAGE_LABEL.summary, counter: `${n} kart` };
  if (s.phase === 'memorize') {
    const total = s.memorizeIds.length;
    const done = s.memorizeDone.length;
    return { done, total, label: LEARN_STAGE_LABEL.memorize, counter: `${total - done} kaldı` };
  }
  return {
    done: (s.round - 1) * n + s.index,
    total: s.totalRounds * n,
    label: `Tur ${s.round}/${s.totalRounds} · ${LEARN_STAGE_LABEL[stage]}`,
    counter: `${Math.min(s.index + 1, n)}/${n}`,
  };
}

/** Silinmiş kartları oturumdan çıkar. Hiç kart kalmazsa null. */
export function dropLearnCards(s: LearnState, cardIds: Iterable<string>): LearnState | null {
  const drop = new Set(cardIds);
  if (!drop.size) return s;
  const cards = s.cards.filter((c) => !drop.has(c.cardId));
  if (!cards.length) return null;
  // Geçerli kartın (ya da silindiyse ondan sonrakinin) yeni konumu = önündeki kalan kart sayısı.
  const before = s.queue.slice(0, s.index).filter((id) => !drop.has(id)).length;
  const queue = s.queue.filter((id) => !drop.has(id));
  const omit = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.has(k)));
  let next: LearnState = {
    ...s,
    cards,
    queue,
    index: before,
    check: omit(s.check),
    history: omit(s.history),
    boxes: omit(s.boxes),
    missed: s.missed.filter((id) => !drop.has(id)),
    memorizeIds: s.memorizeIds.filter((id) => !drop.has(id)),
    memorizeDone: s.memorizeDone.filter((id) => !drop.has(id)),
  };
  if (next.phase !== 'summary' && next.index >= next.queue.length) next = advancePass(next, Math.random);
  return next;
}
