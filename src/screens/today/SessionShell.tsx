// Günlük oturum ekranlarının iskeleti: kapat düğmesi, aşama etiketi, sayaç, ilerleme çubuğu.
import type { ReactNode } from 'react';
import { IconButton, ProgressBar } from '../../ui/components';
import './today.css';

export function SessionShell({
  title, counter, done = 0, total = 0, onClose, children, footer, center,
}: {
  title: ReactNode;
  counter?: ReactNode;
  done?: number;
  total?: number;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Gövdeyi dikeyde ortala */
  center?: boolean;
}) {
  return (
    <div className="screen session">
      <header className="screen-header session-header">
        <IconButton icon="close" label="Kapat" onClick={onClose} />
        <h1>{title}</h1>
        {counter != null && <span className="session-counter" data-testid="session-counter">{counter}</span>}
      </header>
      <div className="session-progress">
        <ProgressBar value={done} max={total} />
      </div>
      <main className="screen-body session-body">{center ? <div className="session-center">{children}</div> : children}</main>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </div>
  );
}
