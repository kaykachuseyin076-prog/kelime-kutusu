// Çevirmeli kart sorusu: çevir → "Bildim" / "Bilemedim". variant="intro": çevir → "Sonraki" (puanlanmaz).
import { useEffect, useState } from 'react';
import { Button } from '../../ui/components';
import { FlipCard } from '../../ui/FlipCard';
import { facesFor, LANG_LABEL } from '../../study/cardFaces';
import { useAutoSpeak, useMountGuard, useSpeech } from './hooks';
import { EntryExtras, isTypingTarget, SpeakButton, Term, type QuestionProps } from './parts';

export interface FlipQuestionProps extends QuestionProps {
  /** 'grade' (varsayılan): Bildim/Bilemedim. 'intro': yalnızca "Sonraki" (onAnswer('correct') çağrılır). */
  variant?: 'grade' | 'intro';
  /** Kart yüksekliği (px). Varsayılan: ekran yüksekliğinin yarısı (280–480). */
  minHeight?: number;
}

/**
 * Her soru için yeniden oluşturun (key={cardId+tur}). Klavye: Boşluk/Enter çevirir;
 * çevrildikten sonra ← / 1 = Bilemedim, → / 2 = Bildim (intro'da Enter = Sonraki).
 */
export function FlipQuestion({ entry, dir, onAnswer, autoSpeak, speechRate, variant = 'grade', minHeight = defaultCardHeight() }: FlipQuestionProps) {
  const faces = facesFor(entry, dir);
  const [flipped, setFlipped] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);
  const ready = useMountGuard();
  const { auto, rate, say } = useSpeech(autoSpeak, speechRate);
  const englishVisible = (faces.frontLang === 'en' && !flipped) || (faces.backLang === 'en' && flipped);
  useAutoSpeak(entry, englishVisible, auto, rate);

  const flip = () => {
    if (!ready()) return; // önceki soruya çift dokunuş bu kartı çevirmesin
    setFlipped((f) => !f);
    setRevealed(true);
  };
  const answer = (r: 'correct' | 'wrong') => {
    if (done || !ready()) return;
    setDone(true);
    onAnswer(r);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.repeat) return;
      if (!revealed) {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          flip();
        }
        return;
      }
      if (variant === 'intro') {
        if (e.key === 'Enter' || e.key === 'ArrowRight') answer('correct');
        else if (e.key === ' ') flip();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === '1') answer('wrong');
      else if (e.key === 'ArrowRight' || e.key === '2') answer('correct');
      else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        flip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const showSpeaker = faces.frontLang === 'en' || revealed;

  return (
    <div className="srs-q srs-flipq" data-testid="flip-question">
      <FlipCard
        flipped={flipped}
        onFlip={flip}
        minHeight={minHeight}
        frontLabel={LANG_LABEL[faces.frontLang]}
        backLabel={LANG_LABEL[faces.backLang]}
        hint={revealed ? null : 'Çevirmek için dokun'}
        actions={showSpeaker ? <SpeakButton onSpeak={() => say(entry)} /> : undefined}
        front={<Term text={faces.front} />}
        back={
          <>
            <Term text={faces.back} />
            <EntryExtras entry={entry} />
          </>
        }
      />
      <div className="srs-actions">
        {!revealed ? (
          <Button block size="lg" variant="secondary" icon="refresh" onClick={flip}>
            {variant === 'intro' ? 'Çevir' : 'Cevabı göster'}
          </Button>
        ) : variant === 'intro' ? (
          <Button block size="lg" onClick={() => answer('correct')} disabled={done}>
            Sonraki
          </Button>
        ) : (
          <div className="srs-grade">
            <Button size="lg" variant="danger" icon="x" onClick={() => answer('wrong')} disabled={done}>
              Bilemedim
            </Button>
            <Button size="lg" variant="success" icon="check" onClick={() => answer('correct')} disabled={done}>
              Bildim
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function defaultCardHeight(): number {
  const h = typeof window === 'undefined' ? 600 : window.innerHeight;
  return Math.round(Math.min(480, Math.max(280, h * 0.5)));
}
