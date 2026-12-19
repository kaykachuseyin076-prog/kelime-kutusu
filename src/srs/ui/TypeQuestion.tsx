// Yazarak cevap: answerCheck ile kontrol. "Neredeyse" → "Doğru say" seçeneği; yanlışta doğru cevap gösterilir.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../ui/components';
import { facesFor } from '../../study/cardFaces';
import { checkAnswer, type CheckResult } from '../../study/answerCheck';
import { useAutoSpeak, useSpeech, useTimeout } from './hooks';
import { EntryExtras, PromptCard, SpeakButton, type QuestionProps } from './parts';

export interface TypeQuestionProps extends QuestionProps {
  /** Doğru cevaptan sonra otomatik devam (ms); null = bekle. Not içeren doğrularda her zaman bekler. */
  autoAdvanceMs?: number | null;
}

/** Her soru için yeniden oluşturun (key). Enter: kontrol et → (cevaptan sonra) devam. */
export function TypeQuestion({ entry, dir, onAnswer, autoSpeak, speechRate, autoAdvanceMs = 1100 }: TypeQuestionProps) {
  const faces = facesFor(entry, dir);
  const [value, setValue] = useState('');
  const [res, setRes] = useState<CheckResult | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fbRef = useRef<HTMLDivElement>(null);
  const later = useTimeout();
  const { auto, rate, say } = useSpeech(autoSpeak, speechRate);
  useAutoSpeak(entry, faces.frontLang === 'en' || (res != null && faces.backLang === 'en'), auto, rate);

  useEffect(() => {
    if (res) fbRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [res]);

  const finish = (r: 'correct' | 'wrong') => {
    if (done) return;
    setDone(true);
    onAnswer(r);
  };

  const check = () => {
    if (res) return;
    if (!value.trim()) {
      inputRef.current?.focus();
      return;
    }
    const r = checkAnswer(value, faces.back, faces.backLang);
    setRes(r);
    if (r.verdict === 'correct' && !r.note && autoAdvanceMs != null) later(() => finish('correct'), autoAdvanceMs);
  };

  const dontKnow = () => {
    if (res) return;
    setGaveUp(true);
    setRes({ verdict: 'wrong' });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!res) check();
    else finish(res.verdict === 'correct' ? 'correct' : 'wrong');
  };

  const v = res?.verdict;
  const showSpeaker = faces.frontLang === 'en' || res != null;

  return (
    <div className="srs-q srs-typeq" data-testid="type-question">
      <PromptCard text={faces.front} lang={faces.frontLang} speaker={showSpeaker ? <SpeakButton onSpeak={() => say(entry)} /> : undefined} />
      <form className="srs-typeform" onSubmit={onSubmit}>
        <label className="srs-instr" htmlFor="srs-type-input">
          {faces.backLang === 'tr' ? 'Türkçesini yaz' : 'İngilizcesini yaz'}
        </label>
        <input
          id="srs-type-input"
          ref={inputRef}
          className={`input srs-type-input ${v === 'correct' ? 'is-correct' : v === 'almost' ? 'is-almost' : v === 'wrong' ? 'is-wrong' : ''}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={res != null}
          autoFocus
          lang={faces.backLang}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint={res ? 'next' : 'done'}
          placeholder={gaveUp ? '' : 'Cevabın…'}
          aria-label="Cevap"
        />
        {!res && (
          <div className="srs-grade">
            <Button variant="secondary" size="lg" onClick={dontKnow}>
              Bilmiyorum
            </Button>
            <Button size="lg" type="submit" disabled={!value.trim()}>
              Kontrol et
            </Button>
          </div>
        )}
      </form>

      {res && (
        <div ref={fbRef} className={`srs-feedback ${v === 'correct' ? 'ok' : v === 'almost' ? 'almost' : 'bad'}`} role="status">
          <div className="srs-feedback-title">{v === 'correct' ? 'Doğru!' : v === 'almost' ? 'Neredeyse!' : gaveUp ? 'Doğru cevap' : 'Yanlış'}</div>
          {res.note && <div className="srs-feedback-note">{res.note}</div>}
          {(v !== 'correct' || !sameText(value, faces.back)) && (
            <div className="srs-feedback-line">
              {v === 'correct' ? 'Tam cevap: ' : gaveUp ? '' : 'Doğru cevap: '}
              <b>{faces.back}</b>
            </div>
          )}
          {v !== 'correct' && !gaveUp && (
            <div className="srs-feedback-line srs-yours">
              Senin cevabın: <s>{value}</s>
            </div>
          )}
          <EntryExtras entry={entry} />
          {v === 'almost' ? (
            <div className="srs-grade">
              <Button size="lg" variant="secondary" onClick={() => finish('wrong')} disabled={done}>
                Yanlış say
              </Button>
              <Button size="lg" variant="success" icon="check" onClick={() => finish('correct')} disabled={done}>
                Doğru say
              </Button>
            </div>
          ) : (
            <>
              <Button block size="lg" variant={v === 'correct' ? 'success' : 'primary'} onClick={() => finish(v === 'correct' ? 'correct' : 'wrong')} disabled={done}>
                Devam
              </Button>
              {v === 'wrong' && !gaveUp && (
                <button type="button" className="srs-override" onClick={() => finish('correct')} disabled={done}>
                  Aslında doğruydu — doğru say
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function sameText(a: string, b: string): boolean {
  const n = (x: string) => x.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
}
