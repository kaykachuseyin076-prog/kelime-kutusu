// Ortak arayüz bileşenleri. Yeni ekranlar bunları kullanmalı.
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

export function Button({
  variant = 'primary', size, block, icon, children, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'lg'; block?: boolean; icon?: IconName }) {
  const cls = ['btn', `btn-${variant}`, size ? `btn-${size}` : '', block ? 'btn-block' : '', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, active, filled, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; active?: boolean; filled?: boolean }) {
  return (
    <button type="button" className={`icon-btn ${active ? 'active' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} filled={filled} />
    </button>
  );
}

/** Ekran iskeleti: başlık, geri butonu, sağ aksiyonlar, kaydırılabilir gövde, isteğe bağlı alt bölüm. */
export function Screen({
  title, back, actions, children, footer, withNav, bodyClassName = '',
}: {
  title?: ReactNode;
  /** true => tarayıcı geçmişinde geri; string => o rotaya git */
  back?: boolean | string;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  withNav?: boolean;
  bodyClassName?: string;
}) {
  const nav = useNavigate();
  return (
    <div className="screen">
      <header className="screen-header">
        {back && (
          <IconButton icon="back" label="Geri" onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))} />
        )}
        <h1>{title}</h1>
        {actions}
      </header>
      <main className={`screen-body ${withNav ? 'with-nav' : ''} ${bodyClassName}`}>{children}</main>
      {footer && <footer className="screen-footer">{footer}</footer>}
    </div>
  );
}

export function ProgressBar({ value, max, color }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function EmptyState({ icon = 'box', title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** Açık katmanlar (sayfa/diyalog) yığını: Android geri tuşu önce en üsttekini kapatır. */
const backStack: (() => void)[] = [];

/** Geri tuşu bir katmanı kapattıysa true döner (App.tsx kullanır). */
export function closeTopLayer(): boolean {
  const top = backStack[backStack.length - 1];
  if (!top) return false;
  top();
  return true;
}

/** Bir ekran kendi geri davranışını eklemek isterse (ör. oturumdan çıkış onayı). */
export function useBackHandler(active: boolean, handler: () => void) {
  useEffect(() => {
    if (!active) return;
    const fn = () => handler();
    backStack.push(fn);
    return () => {
      const i = backStack.lastIndexOf(fn);
      if (i >= 0) backStack.splice(i, 1);
    };
  }, [active, handler]);
}

/** Alttan açılan sayfa (modal). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useBackHandler(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="toggle" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

/** Kutu renk noktası */
export function BoxDot({ box }: { box: string }) {
  return <span className={`box-dot box-${box}`} />;
}
