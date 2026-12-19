// Hangi aşamada hangi soru biçimi kullanılacak (SPEC §3.3).
import type { AnswerMode } from '../db/types';

export type QuestionKind = 'intro' | 'flip' | 'choice' | 'type';
export type QuestionStage = 'intro' | 'check' | 'reinforce' | 'memorize' | 'review' | 'reask';

/**
 * flip/choice/type: tüm puanlanan aşamalarda o biçim.
 * mixed: tur 2 (kontrol) çoktan seçmeli; pekiştirme, ezber, tekrar ve yeniden sorma yazma.
 * Tur 1 (tanışma) her zaman 'intro' (çevir → Sonraki).
 */
export function questionKindFor(mode: AnswerMode, stage: QuestionStage): QuestionKind {
  if (stage === 'intro') return 'intro';
  if (mode === 'mixed') return stage === 'check' ? 'choice' : 'type';
  return mode === 'choice' || mode === 'type' ? mode : 'flip';
}
