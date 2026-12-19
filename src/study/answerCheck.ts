// Yazılı cevap kontrolü (SPEC §5). İmza sabittir: checkAnswer(input, expected, lang): CheckResult.
// Kurallar ve uygulama: answerCore.ts (çeldirici seçimi de oradaki yardımcıları kullanır).
export type { CheckVerdict, CheckResult, DetailedCheckResult } from './answerCore';
export {
  checkAnswer,
  checkAnswerDetailed,
  normalizeAnswer,
  foldTurkish,
  splitMeanings,
  meaningKeys,
  editDistance,
  typoTolerance,
  NOTE_TURKISH_CHARS,
  NOTE_TYPO,
} from './answerCore';
