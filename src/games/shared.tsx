// Test ve Eşleştir ekranlarının ortak parçaları: oyun iskeleti, sorgu parametreleri, sığdırılan metin.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconButton, ProgressBar } from '../ui/components';
import type { DirMode } from './testGen';
import './games.css';

/** ?dir=en-tr|tr-en|mixed&starred=1 */
export function useStudyParams(): { dir: DirMode | null; starred: boolean } {
  const [sp] = useSearchParams();
  const d = sp.get('dir');
  return { dir: d === 'en-tr' || d === 'tr-en' || d === 'mixed' ? d : null, starred: sp.get('starred') === '1' };
}

/** Kapat düğmeli oyun iskeleti (screen sınıflarıyla). */
export function GameShell({
  title, onClose, right, done, total, children, footer, bodyClassName = '',
}: {
  title: ReactNode;
  onClose: () => void;
  right?: ReactNode;
  done?: number;
  total?: number;
  children: ReactNode;
  footer?: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <div className="screen game">
      <header className="screen-header game-header">
        <IconButton icon="close" label="Kapat" onClick={onClose} />
        <h1>{title}</h1>
        {right}
      </header>
      {total != null && (
        <div className="game-progress">
          <ProgressBar value={done ?? 0} max={total} />
        </div>
      )}
      <main className={`screen-body ${bodyClassName}`}>{children}</main>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </div>
  );
}

/** Kutusuna sığana kadar yazı boyutunu küçültür (uzun phrasal verb'ler için). */
export function FitText({ text, max = 18, min = 11, className = '' }: { text: string; max?: number; min?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      el.style.overflowWrap = 'normal';
      while (size > min && (el.scrollWidth > box.clientWidth - 12 || el.offsetHeight > box.clientHeight - 12)) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
      if (size <= min) el.style.overflowWrap = 'anywhere';
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, [text, max, min]);
  return (
    <span ref={ref} className={`fit-text ${className}`}>
      {text}
    </span>
  );
}
