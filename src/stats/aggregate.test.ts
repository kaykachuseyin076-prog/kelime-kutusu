import { describe, expect, it } from 'vitest';
import type { Card, ReviewLog } from '../db/types';
import {
  aggregateReviews, boxDistribution, buildHeatmap, computeStreaks, dayLabel, forecast, hardestEntries,
  lastDays, levelFor, niceMax, weekdayMonFirst,
} from './aggregate';

// 2026-12-18 (Cuma) gün numarası
const TODAY = Math.round(Date.UTC(2026, 11, 18) / 86_400_000);

function log(day: number, result: ReviewLog['result'] = 'correct', entryId = 'e1', kind: ReviewLog['kind'] = 'review') {
  return { day, result, entryId, kind };
}

function card(box: Card['box'], due: number | null, extra: Partial<Card> = {}): Pick<Card, 'box' | 'due' | 'suspended' | 'deckId'> {
  return { box, due, suspended: false, deckId: 'd', ...extra };
}

describe('takvim yardımcıları', () => {
  it('haftanın günü Pazartesi = 0', () => {
    expect(weekdayMonFirst(0)).toBe(3); // 1 Ocak 1970 Perşembe
    expect(weekdayMonFirst(TODAY)).toBe(4); // Cuma
    expect(dayLabel(TODAY)).toBe('18 Aralık Cuma');
  });
});

describe('aggregateReviews', () => {
  it('gün ve kayıt bazında toplar', () => {
    const a = aggregateReviews([log(TODAY), log(TODAY, 'wrong', 'e2'), log(TODAY, 'correct', 'e2', 'learn'), log(TODAY - 1, 'wrong', 'e2')]);
    expect(a.byDay.get(TODAY)).toEqual({ total: 3, correct: 2, wrong: 1, learn: 1 });
    expect(a.byDay.get(TODAY - 1)).toEqual({ total: 1, correct: 0, wrong: 1, learn: 0 });
    expect(a.wrongByEntry.get('e2')).toBe(2);
    expect(a.totalByEntry.get('e2')).toBe(3);
    expect(a.totalAnswers).toBe(4);
  });
});

describe('computeStreaks', () => {
  it('güncel seri bugün yoksa dünden sayılır; en uzun seri ayrı', () => {
    const days = [TODAY - 1, TODAY - 2, TODAY - 3, TODAY - 10, TODAY - 11, TODAY - 12, TODAY - 13, TODAY - 14];
    expect(computeStreaks(days, TODAY)).toEqual({ current: 3, longest: 5, totalDays: 8, today: false });
    expect(computeStreaks([...days, TODAY], TODAY)).toMatchObject({ current: 4, longest: 5, today: true });
    expect(computeStreaks([TODAY - 2], TODAY)).toMatchObject({ current: 0, longest: 1 });
    expect(computeStreaks([], TODAY)).toEqual({ current: 0, longest: 0, totalDays: 0, today: false });
  });
});

describe('buildHeatmap', () => {
  it('12 hafta × 7 gün, Pazartesi başlangıç, son sütun bugünün haftası', () => {
    const counts = new Map([[TODAY, 40], [TODAY - 1, 10], [TODAY - 80, 1]]);
    const h = buildHeatmap((d) => counts.get(d) ?? 0, TODAY, 12);
    expect(h.weeks).toHaveLength(12);
    expect(h.weeks.every((w) => w.length === 7)).toBe(true);
    expect(h.weeks.every((w) => weekdayMonFirst(w[0].day) === 0)).toBe(true);
    const last = h.weeks[11];
    expect(last[4]).toMatchObject({ day: TODAY, count: 40, level: 4, future: false });
    expect(last[5].future).toBe(true);
    expect(last[6].future).toBe(true);
    expect(last[3]).toMatchObject({ count: 10, level: 1 });
    expect(h.max).toBe(40);
    expect(h.total).toBe(51);
    expect(h.activeDays).toBe(3);
    // İlk sütun 28 Eylül–4 Ekim (1 Ekim'i içerir) → etiketler Eki, Kas, Ara
    expect(h.months.map((m) => m.label)).toEqual(['Eki', 'Kas', 'Ara']);
    expect(h.months[0].col).toBe(0);
    expect(h.months.map((m) => m.col)).toEqual([...h.months.map((m) => m.col)].sort((a, b) => a - b));
  });

  it('seviye eşikleri', () => {
    expect(levelFor(0, 10)).toBe(0);
    expect(levelFor(1, 100)).toBe(1);
    expect(levelFor(50, 100)).toBe(2);
    expect(levelFor(51, 100)).toBe(3);
    expect(levelFor(100, 100)).toBe(4);
  });
});

describe('lastDays / forecast', () => {
  it('son 7 gün eksik günleri sıfırla doldurur', () => {
    const a = aggregateReviews([log(TODAY), log(TODAY - 6, 'wrong'), log(TODAY - 7)]);
    const d = lastDays(a.byDay, TODAY, 7);
    expect(d).toHaveLength(7);
    expect(d[0]).toEqual({ day: TODAY - 6, correct: 0, wrong: 1, total: 1 });
    expect(d[6]).toEqual({ day: TODAY, correct: 1, wrong: 0, total: 1 });
    expect(d.slice(1, 6).every((x) => x.total === 0)).toBe(true);
  });

  it('gelecek 7 gün: birikmişler bugüne, yeni/askıdaki/vadesiz hariç', () => {
    const cards = [
      card('day', TODAY - 3), card('week', TODAY), card('week', TODAY + 1), card('month', TODAY + 6), card('month', TODAY + 7),
      card('new', null), card('learned', null), card('day', TODAY, { suspended: true }), card('day', TODAY + 2, { deckId: 'x' }),
    ];
    const f = forecast(cards, TODAY, 7);
    expect(f.map((x) => x.count)).toEqual([2, 1, 1, 0, 0, 0, 1]);
    expect(f[0].overdue).toBe(1);
    expect(forecast(cards, TODAY, 7, (id) => id !== 'x')[2].count).toBe(0);
  });
});

describe('boxDistribution / hardestEntries / niceMax', () => {
  it('kutu yüzdeleri', () => {
    const r = boxDistribution([card('new', null), card('new', null), card('day', 1), card('learned', 1), card('week', 1, { suspended: true })]);
    expect(r.total).toBe(4);
    expect(r.boxes.map((b) => [b.box, b.count, b.pct])).toEqual([['new', 2, 50], ['day', 1, 25], ['week', 0, 0], ['month', 0, 0], ['learned', 1, 25]]);
  });

  it('en çok yanlış → önce; lapses yedek', () => {
    const wrong = new Map([['a', 5], ['b', 2], ['c', 2]]);
    const total = new Map([['a', 10], ['b', 3], ['c', 8]]);
    const lapses = new Map([['d', 4], ['b', 1]]);
    expect(hardestEntries(wrong, total, lapses, 10).map((h) => h.entryId)).toEqual(['a', 'd', 'b', 'c']);
    expect(hardestEntries(wrong, total, lapses, 2)).toHaveLength(2);
    expect(hardestEntries(new Map(), new Map(), new Map())).toEqual([]);
  });

  it('niceMax', () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(7)).toBe(8);
    expect(niceMax(23)).toBe(25);
    expect(niceMax(140)).toBe(150);
    expect(niceMax(1000)).toBe(1000);
  });
});
