// Ayarlar ekranı için küçük denetimler (Agent C).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import '../screens.css';

export const APP_VERSION = '1.0.0';

/** Ayar grubu: başlık + kart. */
export function SettingsGroup({ title, icon, children }: { title: string; icon?: Parameters<typeof Icon>[0]['name']; children: ReactNode }) {
  return (
    <section className="cfg-group">
      <h2 className="cfg-group-title">
        {icon && <Icon name={icon} />}
        {title}
      </h2>
      <div className="card cfg-card">{children}</div>
    </section>
  );
}

/** Tek ayar satırı: etiket, yardım metni, sağda (veya altta) denetim. */
export function SettingRow({
  label, help, children, stacked, htmlFor, testId,
}: {
  label: ReactNode;
  help?: ReactNode;
  children?: ReactNode;
  /** Denetim etiketin altında tam genişlikte */
  stacked?: boolean;
  htmlFor?: string;
  testId?: string;
}) {
  return (
    <div className={`cfg-row ${stacked ? 'stacked' : ''}`} data-testid={testId}>
      <div className="cfg-row-text">
        {htmlFor ? (
          <label className="cfg-label" htmlFor={htmlFor}>{label}</label>
        ) : (
          <div className="cfg-label">{label}</div>
        )}
        {help && <div className="cfg-help">{help}</div>}
      </div>
      {children && <div className="cfg-row-control">{children}</div>}
    </div>
  );
}

/** − değer + */
export function Stepper({
  value, min, max, step = 1, onChange, format, testId,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  testId?: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="cfg-stepper" data-testid={testId}>
      <button type="button" aria-label="Azalt" onClick={() => onChange(clamp(value - step))} disabled={value <= min}>
        <span aria-hidden="true">−</span>
      </button>
      <output aria-live="polite">{format ? format(value) : value}</output>
      <button type="button" aria-label="Artır" onClick={() => onChange(clamp(value + step))} disabled={value >= max}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

/**
 * Kayıtlı değeri anında gösteren ama yazmayı bekleten yerel durum:
 * hızlı dokunuşlarda (stepper) veya kaydırıcıda değer atlamasın diye.
 */
export function useLocalSetting<T>(stored: T, save: (v: T) => void, delay = 0): [T, (v: T) => void] {
  const [local, setLocal] = useState(stored);
  const pending = useRef<number | undefined>(undefined);
  /** Yazılması beklenen son değer (JSON); null = beklenen yazma yok */
  const awaiting = useRef<string | null>(null);
  const storedKey = JSON.stringify(stored) ?? '';
  const storedRef = useRef(stored);
  storedRef.current = stored;
  useEffect(() => {
    if (awaiting.current === null) setLocal(storedRef.current);
    else if (awaiting.current === storedKey) awaiting.current = null; // yazma tamamlandı
  }, [storedKey]);
  useEffect(() => () => window.clearTimeout(pending.current), []);
  const set = (v: T) => {
    setLocal(v);
    const key = JSON.stringify(v) ?? '';
    awaiting.current = key === storedKey ? null : key;
    window.clearTimeout(pending.current);
    if (delay > 0) pending.current = window.setTimeout(() => save(v), delay);
    else save(v);
  };
  return [local, set];
}
