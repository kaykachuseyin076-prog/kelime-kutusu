import type { ReactNode } from 'react';

/** Dokununca dönen kart. front/back içerik; flipped dışarıdan kontrol edilir. */
export function FlipCard({
  flipped, onFlip, front, back, frontLabel, backLabel, actions, minHeight = 300, hint = 'Çevirmek için dokun',
}: {
  flipped: boolean;
  onFlip: () => void;
  front: ReactNode;
  back: ReactNode;
  frontLabel?: string;
  backLabel?: string;
  /** Sağ üstte gösterilecek butonlar (ses, yıldız). Tıklamaları kartı çevirmez. */
  actions?: ReactNode;
  minHeight?: number;
  hint?: string | null;
}) {
  return (
    <div className={`flip ${flipped ? 'flipped' : ''}`} onClick={onFlip} role="button" aria-label="Kartı çevir" data-testid="flipcard">
      <div className="flip-inner" style={{ minHeight }}>
        <div className="flip-face front" aria-hidden={flipped}>
          {frontLabel && <span className="flip-lang">{frontLabel}</span>}
          {actions && !flipped && <div className="flip-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
          {front}
          {hint && <span className="flip-hint">{hint}</span>}
        </div>
        <div className="flip-face back" aria-hidden={!flipped}>
          {backLabel && <span className="flip-lang">{backLabel}</span>}
          {actions && flipped && <div className="flip-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
          {back}
        </div>
      </div>
    </div>
  );
}
