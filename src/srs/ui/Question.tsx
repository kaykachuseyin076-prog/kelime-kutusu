// Soru türüne göre doğru bileşeni seçer.
import type { QuestionKind } from '../answerMode';
import { ChoiceQuestion } from './ChoiceQuestion';
import { FlipQuestion } from './FlipQuestion';
import { TypeQuestion } from './TypeQuestion';
import type { QuestionProps } from './parts';

/** kind: 'intro' | 'flip' | 'choice' | 'type'. Her soru için key verin. */
export function Question({ kind, ...props }: QuestionProps & { kind: QuestionKind }) {
  switch (kind) {
    case 'intro':
      return <FlipQuestion {...props} variant="intro" />;
    case 'choice':
      return <ChoiceQuestion {...props} />;
    case 'type':
      return <TypeQuestion {...props} />;
    default:
      return <FlipQuestion {...props} />;
  }
}
