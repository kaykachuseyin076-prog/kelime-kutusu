// Çoktan seçmeli şıklar. (Agent D geliştirir; imza sabittir.)
import type { Entry } from '../db/types';
import type { Lang } from './cardFaces';

/**
 * correct kaydının `side` tarafı doğru cevap olacak şekilde n şık döndürür (karışık sırada).
 * pool: aynı setten (veya tüm setlerden) diğer kayıtlar.
 */
export function pickChoices(correct: Entry, pool: Entry[], side: Lang, n = 4): string[] {
  const right = correct[side];
  const others = pool.filter((e) => e.id !== correct.id && e[side] !== right).map((e) => e[side]);
  const uniq = Array.from(new Set(others));
  for (let i = uniq.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [uniq[i], uniq[j]] = [uniq[j], uniq[i]];
  }
  const choices = [right, ...uniq.slice(0, n - 1)];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}
