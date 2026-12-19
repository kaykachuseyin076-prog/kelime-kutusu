// Soru bileşenlerinin ortak parçaları.
import type { ReactNode } from 'react';
import { IconButton } from '../../ui/components';
import type { Direction, Entry, ReviewResult } from '../../db/types';
import { LANG_LABEL, type Lang } from '../../study/cardFaces';
import { termSizeClass } from './hooks';
import './srs.css';

/** Tüm soru bileşenlerinin ortak girdileri. */
export interface QuestionProps {
  entry: Entry;
  dir: Direction;
  /** Çoktan seçmeli şıklar için diğer kayıtlar (aynı set tercih edilir) */
  pool?: Entry[];
  onAnswer: (result: ReviewResult) => void;
  /** Verilmezse ayarlardan okunur */
  autoSpeak?: boolean;
  speechRate?: number;
}

export function SpeakButton({ onSpeak }: { onSpeak: () => void }) {
  return (
    <IconButton
      icon="speaker"
      label="Sesli oku"
      className="srs-speak"
      onClick={(e) => {
        e.stopPropagation();
        onSpeak();
      }}
    />
  );
}

export function Term({ text, className = '' }: { text: string; className?: string }) {
  return <div className={`flip-term srs-term ${termSizeClass(text)} ${className}`}>{text}</div>;
}

/** Çoktan seçmeli / yazma sorularındaki soru kartı. */
export function PromptCard({ text, lang, speaker, children }: { text: string; lang: Lang; speaker?: ReactNode; children?: ReactNode }) {
  return (
    <div className="srs-prompt">
      <span className="flip-lang">{LANG_LABEL[lang]}</span>
      {speaker && <div className="flip-actions">{speaker}</div>}
      <Term text={text} />
      {children}
    </div>
  );
}

/** Cevaptan sonra gösterilen örnek cümle / not. */
export function EntryExtras({ entry }: { entry: Entry }) {
  if (!entry.example && !entry.note) return null;
  return (
    <div className="srs-extras">
      {entry.example && <div className="srs-example">“{entry.example}”</div>}
      {entry.note && <div className="srs-note">{entry.note}</div>}
    </div>
  );
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
