// Yalnızca testlerde kullanılan yardımcılar.
import { db } from '../db/schema';
import { addEntries, createDeck } from '../db/repo';
import { DEFAULT_SETTINGS, type Card, type Deck, type Entry, type ReviewResult, type Settings } from '../db/types';
import { answerLearn, createLearnSession, currentLearnCard, type LearnState } from './learnSession';
import { selectNewCards } from './queue';
import { toCardRef, type SessionCardRef } from './sessionTypes';
import { commitLearnSession } from './commit';

export function settingsWith(patch: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...patch, intervals: { ...DEFAULT_SETTINGS.intervals, ...(patch.intervals ?? {}) } };
}

/** n kayıtlı bir set oluşturur: en = w1..wn, tr = k1..kn */
export async function makeDeck(n: number, name = 'Test', createdAtOffset = 0): Promise<{ deck: Deck; entries: Entry[] }> {
  const deck = await createDeck(name);
  if (createdAtOffset) {
    deck.createdAt += createdAtOffset;
    await db.decks.put(deck);
  }
  const rows = Array.from({ length: n }, (_, i) => ({ en: `w${i + 1}`, tr: `k${i + 1}` }));
  const entries = await addEntries(deck.id, rows);
  return { deck, entries };
}

/** Sabit sırayla "karıştıran" rng (testlerde tekrarlanabilirlik için). */
export function seqRng(seed = 1): () => number {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

/** Oturumu sonuna kadar oynatır; cevap fonksiyonu (kart, tur/aşama) → sonuç. */
export function playLearn(
  s: LearnState,
  answer: (ref: SessionCardRef, st: LearnState) => ReviewResult = () => 'correct',
  maxSteps = 10_000,
): LearnState {
  let st = s;
  for (let i = 0; i < maxSteps && st.phase !== 'summary'; i++) {
    const ref = currentLearnCard(st);
    if (!ref) throw new Error('kart yok ama özet değil');
    st = answerLearn(st, answer(ref, st), seqRng(i + 7));
  }
  if (st.phase !== 'summary') throw new Error('oturum bitmedi');
  return st;
}

/** Bir günün yeni kart oturumunu baştan sona yapar ve kaydeder. */
export async function runLearnDay(
  settings: Settings,
  day: number,
  answer: (ref: SessionCardRef, st: LearnState) => ReviewResult = () => 'correct',
): Promise<Card[]> {
  const cards = await selectNewCards(settings, day);
  if (!cards.length) return [];
  const st = playLearn(createLearnSession(cards.map(toCardRef), { day, rounds: settings.learnRounds }), answer);
  await commitLearnSession(st, settings, 1_000 + day);
  return cards;
}

export async function entryOrderOf(cardIds: string[]): Promise<string[]> {
  const cards = (await db.cards.bulkGet(cardIds)).filter(Boolean) as Card[];
  const entries = await db.entries.bulkGet(cards.map((c) => c.entryId));
  return cards.map((c, i) => `${entries[i]!.en}:${c.dir}`);
}
