// Soru bileşenlerinin ortak kancaları.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../db/hooks';
import type { Entry } from '../../db/types';
import { speak } from '../../platform/tts';
import { dayNumber } from '../day';

/** Ses ayarları: prop verilmişse o, yoksa kayıtlı ayarlar. */
export function useSpeech(autoSpeak?: boolean, speechRate?: number) {
  const s = useSettings();
  const rate = speechRate ?? s.speechRate;
  const auto = autoSpeak ?? s.autoSpeak;
  const say = useCallback((entry: Pick<Entry, 'en'>) => void speak(entry.en, 'en', rate), [rate]);
  return { auto, rate, say };
}

/** İngilizce taraf görünür olduğunda (ve autoSpeak açıksa) bir kez seslendirir. */
export function useAutoSpeak(entry: Pick<Entry, 'id' | 'en'>, englishVisible: boolean, auto: boolean, rate: number) {
  const spoken = useRef(false);
  useEffect(() => {
    if (!auto || !englishVisible || spoken.current) return;
    spoken.current = true;
    void speak(entry.en, 'en', rate);
  }, [auto, englishVisible, entry.en, rate]);
}

/**
 * Bileşen yeni açıldıysa (ms içinde) dokunuşları yok say — bir önceki soruya hızlı çift dokunuş
 * yeni sorunun şıkkını seçmesin.
 */
export function useMountGuard(ms = 280): () => boolean {
  const t0 = useRef(0);
  useEffect(() => {
    t0.current = Date.now();
  }, []);
  return useCallback(() => t0.current > 0 && Date.now() - t0.current >= ms, [ms]);
}

/** Zamanlayıcı; bileşen kapanınca iptal edilir. */
export function useTimeout() {
  const ref = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(ref.current), []);
  return useCallback((fn: () => void, ms: number) => {
    window.clearTimeout(ref.current);
    ref.current = window.setTimeout(fn, ms);
  }, []);
}

/** Uzun basma (ve Android'deki bağlam menüsü) + normal dokunma. */
export function useLongPress(onLongPress: () => void, onTap: () => void, ms = 480) {
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  const clear = () => window.clearTimeout(timer.current);
  useEffect(() => clear, []);
  return {
    onPointerDown: () => {
      fired.current = false;
      clear();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLongPress();
      }, ms);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      clear();
      if (!fired.current) {
        fired.current = true;
        onLongPress();
      }
    },
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onTap();
    },
  };
}

/** Güncel gün numarası; gün değişince (ör. 04:00) yenilenir. */
export function useCurrentDay(dayStartHour: number): number {
  const [day, setDay] = useState(() => dayNumber(Date.now(), dayStartHour));
  useEffect(() => {
    const upd = () => setDay(dayNumber(Date.now(), dayStartHour));
    upd();
    const t = window.setInterval(upd, 30_000);
    document.addEventListener('visibilitychange', upd);
    window.addEventListener('focus', upd);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', upd);
      window.removeEventListener('focus', upd);
    };
  }, [dayStartHour]);
  return day;
}

/** Uzun metinler için yazı boyutu sınıfı. */
export function termSizeClass(text: string): string {
  const n = text.length;
  if (n <= 16) return '';
  if (n <= 30) return 'srs-term-m';
  if (n <= 60) return 'srs-term-s';
  return 'srs-term-xs';
}
