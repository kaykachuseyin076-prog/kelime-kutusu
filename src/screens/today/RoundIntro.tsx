// Tur arası kısa tanıtım ekranları.
import type { ReactNode } from 'react';
import { Button } from '../../ui/components';
import { Icon, type IconName } from '../../ui/Icon';
import './today.css';

export function RoundIntro({
  icon, step, title, children, onStart, startText = 'Başla', onSkip, skipText = 'Atla',
}: {
  icon: IconName;
  step?: string;
  title: string;
  children?: ReactNode;
  onStart: () => void;
  startText?: string;
  onSkip?: () => void;
  skipText?: string;
}) {
  return (
    <div className="round-intro" data-testid="round-intro">
      <div className="round-intro-icon">
        <Icon name={icon} />
      </div>
      {step && <div className="round-intro-step">{step}</div>}
      <h2>{title}</h2>
      {children}
      <Button block size="lg" onClick={onStart} autoFocus>
        {startText}
      </Button>
      {onSkip && (
        <Button block variant="ghost" onClick={onSkip}>
          {skipText}
        </Button>
      )}
    </div>
  );
}

/** Yeni kart oturumunun tur planı (başlangıç ekranında). */
export function RoundPlan({ rounds, active }: { rounds: number; active: number }) {
  const items: { title: string; desc: string }[] = [
    { title: 'Tanışma', desc: 'Kartı çevir, iki yüzünü de oku.' },
    { title: 'Kontrol', desc: 'Bilirsen 1 Hafta, bilemezsen 1 Gün kutusuna.' },
  ];
  if (rounds > 2) items.push({ title: rounds > 3 ? `Pekiştirme (${rounds - 2} tur)` : 'Pekiştirme', desc: 'Hepsini bir kez daha sor.' });
  items.push({ title: 'Ezber turu', desc: 'Son turda bilemediklerin, doğru bilene kadar.' });
  return (
    <div className="round-plan">
      {items.map((it, i) => (
        <div key={it.title} className={`round-plan-item ${i + 1 === active ? 'active' : ''}`}>
          <span className="round-plan-num">{i + 1}</span>
          <div>
            <div className="round-plan-title">{it.title}</div>
            <div className="round-plan-desc">{it.desc}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
