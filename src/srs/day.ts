// Gün hesabı (SPEC §2). "Gün numarası" = yerel saate göre, dayStartHour kaydırmalı,
// 1970-01-01'den (yerel takvim) bu yana geçen gün sayısı. Gece 02:00'de çalışılan kart
// (dayStartHour=4 iken) önceki güne sayılır.
import type { Settings } from '../db/types';

export const MS_PER_DAY = 86_400_000;

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function clampHour(h: number): number {
  if (!Number.isFinite(h)) return 0;
  return Math.min(23, Math.max(0, Math.floor(h)));
}

/** Verilen anın gün numarası (yerel saat, dayStartHour kaydırmalı). */
export function dayNumber(date: Date | number, dayStartHour: number): number {
  const d = new Date(typeof date === 'number' ? date : date.getTime());
  // Yerel saat bileşenleriyle geri kaydır (yaz saati geçişlerinde de doğru takvim günü).
  d.setHours(d.getHours() - clampHour(dayStartHour));
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
}

/** Bugünün gün numarası (ayarlardaki gün başlangıç saatine göre). */
export function today(settings: Pick<Settings, 'dayStartHour'>, now: Date | number = Date.now()): number {
  return dayNumber(now, settings.dayStartHour);
}

/** Gün numarasının yerel takvim tarihini (gece yarısı) döndürür. */
export function dayToDate(day: number): Date {
  const u = new Date(day * MS_PER_DAY);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

/** Yerel takvim tarihinin gün numarası (saat yok sayılır, kaydırma yok). */
export function dateToDay(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);
}

/** "18 Aralık" */
export function formatDayShort(day: number): string {
  const d = dayToDate(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "18 Aralık Cuma" */
export function formatDayLong(day: number): string {
  const d = dayToDate(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${WEEKDAYS[d.getDay()]}`;
}

/** Hafta günü adı: "Cuma" */
export function weekdayName(day: number): string {
  return WEEKDAYS[dayToDate(day).getDay()];
}

/**
 * Bugüne göre göreli etiket: "bugün", "yarın", "3 gün sonra", "dün", "5 gün önce",
 * bir haftadan uzaksa "25 Aralık".
 */
export function relativeDayLabel(day: number, todayNum: number): string {
  const diff = day - todayNum;
  if (diff === 0) return 'bugün';
  if (diff === 1) return 'yarın';
  if (diff === -1) return 'dün';
  if (diff > 1 && diff < 7) return `${diff} gün sonra`;
  if (diff < -1 && diff > -7) return `${-diff} gün önce`;
  return formatDayShort(day);
}

/** Günün saatine göre selam. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'Günaydın';
  if (h >= 12 && h < 18) return 'İyi günler';
  if (h >= 18 && h < 22) return 'İyi akşamlar';
  return 'İyi geceler';
}
