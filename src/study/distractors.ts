// Çoktan seçmeli şıklar. İmza sabittir: pickChoices(correct, pool, side, n).
// - Doğru cevapla benzer biçimdeki çeldiriciler tercih edilir: phrasal verb ↔ phrasal verb (aynı fiil ya da
//   aynı parçacık daha da iyi), tek kelime ↔ tek kelime, Türkçede fiil (-mak/-mek) ↔ fiil, benzer uzunluk.
// - Normalleştirince aynı olan ya da doğru cevapla bir anlamı paylaşan şıklar elenir (iki doğru şık olmasın).
// - Havuz küçükse daha az şık döner (en az doğru cevap; havuz boşsa tek eleman).
import type { Entry } from '../db/types';
import type { Lang } from './cardFaces';
import { foldTurkish, meaningKeys, normalizeAnswer } from './answerCore';

const PARTICLES = new Set([
  'up', 'down', 'in', 'out', 'on', 'off', 'over', 'away', 'back', 'at', 'for', 'with', 'into', 'about',
  'around', 'by', 'through', 'after', 'along', 'across', 'of', 'from', 'apart', 'forward', 'ahead',
]);

interface Shape {
  kind: string;
  words: number;
  len: number;
  first: string;
  particles: Set<string>;
  multi: boolean;
}

function shapeOf(text: string, side: Lang): Shape {
  const firstAlt = text.split(/[,;]/)[0] ?? text;
  const norm = normalizeAnswer(firstAlt.replace(/\(.*?\)/g, ' '), side);
  const words = norm.split(' ').filter(Boolean);
  const w = side === 'en' && words[0] === 'to' && words.length > 1 ? words.slice(1) : words;
  const particles = new Set(w.slice(1).filter((x) => PARTICLES.has(x)));
  let kind: string;
  if (side === 'en') {
    if (w.length === 1) kind = 'word';
    else if (particles.size > 0 && w.length <= 4) kind = 'phrasal';
    else kind = 'phrase';
  } else {
    const last = foldTurkish(w[w.length - 1] ?? '');
    kind = /m[ae]k$/.test(last) ? (w.length > 1 ? 'verb-phrase' : 'verb') : w.length > 1 ? 'phrase' : 'word';
  }
  return { kind, words: w.length, len: norm.length, first: w[0] ?? '', particles, multi: /[,;/]/.test(text) };
}

function similarity(a: Shape, b: Shape, side: Lang): number {
  let s = 0;
  if (a.kind === b.kind) s += 4;
  else if (a.kind.startsWith('verb') && b.kind.startsWith('verb')) s += 2.5;
  s -= Math.min(3, Math.abs(a.words - b.words)) * 0.7;
  s -= (Math.abs(a.len - b.len) / Math.max(a.len, b.len, 1)) * 2;
  if (side === 'en' && a.kind === 'phrasal' && b.kind === 'phrasal') {
    if (a.first === b.first) s += 1.5; // take off ↔ take on
    for (const p of a.particles) {
      if (b.particles.has(p)) {
        s += 1; // give up ↔ set up
        break;
      }
    }
  }
  if (a.multi === b.multi) s += 0.4;
  return s;
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * correct kaydının `side` tarafı doğru cevap olacak şekilde en fazla n şık döndürür (karışık sırada).
 * pool: aynı setten (veya tüm setlerden) diğer kayıtlar.
 */
export function pickChoices(correct: Entry, pool: Entry[], side: Lang, n = 4): string[] {
  const right = correct[side];
  const want = Math.max(0, Math.floor(n) - 1);
  const other: Lang = side === 'en' ? 'tr' : 'en';
  const rightKeys = meaningKeys(right, side);
  const promptKeys = meaningKeys(correct[other], other);
  const seen = new Set<string>([foldTurkish(normalizeAnswer(right, side))]);
  const target = shapeOf(right, side);

  const cands: { text: string; score: number }[] = [];
  for (const e of pool) {
    if (e.id === correct.id) continue;
    const text = e[side];
    if (!text || !text.trim()) continue;
    const key = foldTurkish(normalizeAnswer(text, side));
    if (!key || seen.has(key)) continue;
    // Doğru cevapla ortak anlam → ikinci bir doğru şık olur.
    if ([...meaningKeys(text, side)].some((k) => rightKeys.has(k))) continue;
    // Soru tarafı aynı anlamı taşıyan kayıt (ör. aynı kelime iki kez girilmiş) → o da doğru sayılırdı.
    if ([...meaningKeys(e[other] ?? '', other)].some((k) => promptKeys.has(k))) continue;
    seen.add(key);
    cands.push({ text, score: similarity(target, shapeOf(text, side), side) + Math.random() * 1.5 });
  }
  cands.sort((a, b) => b.score - a.score);
  return shuffle([right, ...cands.slice(0, want).map((c) => c.text)]);
}
