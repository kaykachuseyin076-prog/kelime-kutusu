// Yazılı cevap kontrolü. (Agent D bu dosyayı geliştirir ve test eder; imza sabittir.)
import type { Lang } from './cardFaces';

export type CheckVerdict = 'correct' | 'almost' | 'wrong';

export interface CheckResult {
  verdict: CheckVerdict;
  /** Eşleşen kabul edilebilir cevap (varsa) */
  matched?: string;
  /** Kullanıcıya kısa açıklama, ör. "Küçük yazım hatası" */
  note?: string;
}

/** input: kullanıcının yazdığı; expected: kartın arka yüzü (virgül/; / ile ayrılmış alternatifler olabilir). */
export function checkAnswer(input: string, expected: string, lang: Lang): CheckResult {
  const norm = (s: string) => s.toLocaleLowerCase(lang === 'tr' ? 'tr' : 'en').replace(/[.!?]/g, '').trim();
  const alts = expected.split(/[,;/]/).map(norm).filter(Boolean);
  return alts.includes(norm(input)) ? { verdict: 'correct', matched: expected } : { verdict: 'wrong' };
}
