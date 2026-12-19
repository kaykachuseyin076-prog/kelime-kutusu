import { describe, expect, it } from 'vitest';
import { dateToDay, dayNumber, dayToDate, formatDayLong, formatDayShort, greeting, relativeDayLabel, today } from './day';

describe('dayNumber', () => {
  it('1970-01-01 yerel gece yarısından sonrası 0. gündür (kaydırmasız)', () => {
    expect(dayNumber(new Date(1970, 0, 1, 0, 0), 0)).toBe(0);
    expect(dayNumber(new Date(1970, 0, 2, 12, 0), 0)).toBe(1);
  });

  it('gün 04:00\'te değişir', () => {
    const d18 = dayNumber(new Date(2026, 11, 18, 12, 0), 4);
    expect(dayNumber(new Date(2026, 11, 18, 4, 0), 4)).toBe(d18);
    expect(dayNumber(new Date(2026, 11, 18, 3, 59), 4)).toBe(d18 - 1);
    expect(dayNumber(new Date(2026, 11, 19, 2, 0), 4)).toBe(d18); // gece 02:00 önceki güne sayılır
    expect(dayNumber(new Date(2026, 11, 19, 4, 0), 4)).toBe(d18 + 1);
    expect(dayNumber(new Date(2026, 11, 18, 23, 59), 4)).toBe(d18);
  });

  it('ay ve yıl sınırlarında doğru', () => {
    const dec31 = dayNumber(new Date(2026, 11, 31, 10), 4);
    expect(dayNumber(new Date(2027, 0, 1, 3, 0), 4)).toBe(dec31);
    expect(dayNumber(new Date(2027, 0, 1, 5, 0), 4)).toBe(dec31 + 1);
    expect(dayNumber(new Date(2026, 2, 1, 1, 0), 4)).toBe(dayNumber(new Date(2026, 1, 28, 12), 4));
  });

  it('sayı (ms) da kabul eder; today() ayarı kullanır', () => {
    const d = new Date(2026, 11, 18, 3, 0);
    expect(dayNumber(d.getTime(), 4)).toBe(dayNumber(d, 4));
    expect(today({ dayStartHour: 4 }, d)).toBe(dayNumber(d, 4));
    expect(today({ dayStartHour: 0 }, d)).toBe(dayNumber(d, 4) + 1);
  });

  it('dayToDate / dateToDay birbirinin tersi', () => {
    const n = dayNumber(new Date(2026, 11, 18, 12), 4);
    const d = dayToDate(n);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 18, 0]);
    expect(dateToDay(d)).toBe(n);
  });
});

describe('etiketler', () => {
  const n = dayNumber(new Date(2026, 11, 18, 12), 4);
  it('Türkçe tarih', () => {
    expect(formatDayShort(n)).toBe('18 Aralık');
    expect(formatDayLong(n)).toBe('18 Aralık Cuma');
    expect(formatDayLong(n + 1)).toBe('19 Aralık Cumartesi');
  });
  it('göreli gün', () => {
    expect(relativeDayLabel(n, n)).toBe('bugün');
    expect(relativeDayLabel(n + 1, n)).toBe('yarın');
    expect(relativeDayLabel(n + 3, n)).toBe('3 gün sonra');
    expect(relativeDayLabel(n - 1, n)).toBe('dün');
    expect(relativeDayLabel(n + 30, n)).toBe('17 Ocak');
  });
  it('selam', () => {
    expect(greeting(new Date(2026, 0, 1, 8))).toBe('Günaydın');
    expect(greeting(new Date(2026, 0, 1, 14))).toBe('İyi günler');
    expect(greeting(new Date(2026, 0, 1, 20))).toBe('İyi akşamlar');
    expect(greeting(new Date(2026, 0, 1, 2))).toBe('İyi geceler');
  });
});
