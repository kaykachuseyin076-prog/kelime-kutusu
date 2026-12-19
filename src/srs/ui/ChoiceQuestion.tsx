// 4 şıklı çoktan seçmeli soru. Doğru → yeşil, kısa süre sonra kendiliğinden devam;
// yanlış → seçilen kırmızı, doğru şık yeşil, "Devam" ile devam. Şık yoksa (havuz küçük) çevirmeli karta düşer.
import { useEffect, useState } from 'react';
import { Button } from '../../ui/components';
import { Icon } from '../../ui/Icon';
import { facesFor } from '../../study/cardFaces';
import { pickChoices } from '../../study/distractors';
import { useAutoSpeak, useMountGuard, useSpeech, useTimeout } from './hooks';
import { EntryExtras, isTypingTarget, PromptCard, SpeakButton, type QuestionProps } from './parts';
import { FlipQuestion } from './FlipQuestion';

export interface ChoiceQuestionProps extends QuestionProps {
  /** Şık sayısı (varsayılan 4) */
  count?: number;
  /** Doğru cevaptan sonra otomatik devam süresi (ms); null = bekle */
  autoAdvanceMs?: number | null;
}

/** Her soru için yeniden oluşturun (key). Klavye: 1–4 şık seçer, Enter devam eder. */
export function ChoiceQuestion(props: ChoiceQuestionProps) {
  const { entry, dir, pool = [], count = 4 } = props;
  const faces = facesFor(entry, dir);
  const [choices] = useState(() => pickChoices(entry, pool, faces.backLang, count));
  if (choices.length < 2) return <FlipQuestion {...props} />;
  return <ChoiceInner {...props} choices={choices} />;
}

function ChoiceInner({ entry, dir, onAnswer, autoSpeak, speechRate, autoAdvanceMs = 900, choices }: ChoiceQuestionProps & { choices: string[] }) {
  const faces = facesFor(entry, dir);
  const right = faces.back;
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const ready = useMountGuard();
  const later = useTimeout();
  const { auto, rate, say } = useSpeech(autoSpeak, speechRate);
  const isRight = picked === right;
  useAutoSpeak(entry, faces.frontLang === 'en' || (picked != null && faces.backLang === 'en'), auto, rate);

  const finish = (r: 'correct' | 'wrong') => {
    if (done) return;
    setDone(true);
    onAnswer(r);
  };

  const pick = (c: string) => {
    if (picked != null || !ready()) return;
    setPicked(c);
    if (c === right && autoAdvanceMs != null) later(() => finish('correct'), autoAdvanceMs);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.repeat) return;
      const n = Number(e.key);
      if (picked == null && n >= 1 && n <= choices.length) pick(choices[n - 1]);
      else if (picked != null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        finish(isRight ? 'correct' : 'wrong');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const showSpeaker = faces.frontLang === 'en' || picked != null;

  return (
    <div className="srs-q srs-choiceq" data-testid="choice-question">
      <PromptCard text={faces.front} lang={faces.frontLang} speaker={showSpeaker ? <SpeakButton onSpeak={() => say(entry)} /> : undefined} />
      <div className="srs-instr">{faces.backLang === 'tr' ? 'Türkçe anlamını seç' : 'İngilizcesini seç'}</div>
      <div className="srs-choices" role="list">
        {choices.map((c, i) => {
          let cls = 'srs-choice';
          if (picked != null) {
            if (c === right) cls += ' is-correct';
            else if (c === picked) cls += ' is-wrong';
            else cls += ' is-dim';
          }
          return (
            <button key={c} type="button" role="listitem" className={cls} onClick={() => pick(c)} disabled={picked != null && c !== right && c !== picked}>
              <span className="srs-choice-num">
                {picked != null && c === right ? <Icon name="check" /> : picked === c ? <Icon name="x" /> : i + 1}
              </span>
              <span className="srs-choice-text">{c}</span>
            </button>
          );
        })}
      </div>
      {picked != null && (
        <div className={`srs-feedback ${isRight ? 'ok' : 'bad'}`} role="status">
          <div className="srs-feedback-title">{isRight ? 'Doğru!' : 'Yanlış'}</div>
          {!isRight && (
            <div className="srs-feedback-line">
              Doğru cevap: <b>{right}</b>
            </div>
          )}
          <EntryExtras entry={entry} />
          <Button block size="lg" variant={isRight ? 'success' : 'primary'} onClick={() => finish(isRight ? 'correct' : 'wrong')} disabled={done}>
            Devam
          </Button>
        </div>
      )}
    </div>
  );
}
