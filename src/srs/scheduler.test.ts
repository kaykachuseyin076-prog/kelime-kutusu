import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Box, type ReviewResult } from '../db/types';
import { boxForLearnResult, dueFor, intervalFor, intervalLabel, nextBoxAfterReview, promoteBox } from './scheduler';
import { questionKindFor } from './answerMode';

const S = DEFAULT_SETTINGS;
const T = 20_000;

describe('nextBoxAfterReview — SPEC §3 tablosu', () => {
  const table: [Box, ReviewResult, Box, number | null, number][] = [
    ['day', 'correct', 'week', T + 7, 0],
    ['day', 'wrong', 'day', T + 1, 1],
    ['week', 'correct', 'month', T + 30, 0],
    ['week', 'wrong', 'day', T + 1, 1],
    ['month', 'correct', 'learned', T + 90, 0],
    ['month', 'wrong', 'day', T + 1, 1],
    ['learned', 'correct', 'learned', T + 90, 0],
    ['learned', 'wrong', 'day', T + 1, 1],
  ];
  it.each(table)('%s + %s → %s', (from, result, box, due, lapseInc) => {
    const r = nextBoxAfterReview({ box: from, lapses: 2 }, result, S, T);
    expect(r).toEqual({ box, due, lapses: 2 + lapseInc });
  });

  it('learnedRecheckDays=null → öğrenildi kartı bir daha gelmez', () => {
    const s = { ...S, learnedRecheckDays: null };
    expect(nextBoxAfterReview({ box: 'month', lapses: 0 }, 'correct', s, T)).toEqual({ box: 'learned', due: null, lapses: 0 });
    expect(nextBoxAfterReview({ box: 'learned', lapses: 0 }, 'correct', s, T).due).toBeNull();
  });

  it('özel aralıklar kullanılır; 0 ya da negatif aralık 1 güne yükseltilir', () => {
    const s = { ...S, intervals: { day: 2, week: 10, month: 45 }, learnedRecheckDays: 120 };
    expect(dueFor('day', s, T)).toBe(T + 2);
    expect(dueFor('week', s, T)).toBe(T + 10);
    expect(dueFor('month', s, T)).toBe(T + 45);
    expect(dueFor('learned', s, T)).toBe(T + 120);
    expect(intervalFor('day', { ...S, intervals: { day: 0, week: 7, month: 30 } })).toBe(1);
  });

  it('yardımcılar', () => {
    expect(boxForLearnResult('correct')).toBe('week');
    expect(boxForLearnResult('wrong')).toBe('day');
    expect(promoteBox('new')).toBe('week');
    expect(intervalLabel('day', S)).toBe('Yarın tekrar');
    expect(intervalLabel('week', S)).toBe('7 gün sonra tekrar');
    expect(intervalLabel('learned', { ...S, learnedRecheckDays: null })).toBe('Bir daha sorulmaz');
  });
});

describe('questionKindFor', () => {
  it('tur 1 her zaman tanışma', () => {
    for (const m of ['flip', 'choice', 'type', 'mixed'] as const) expect(questionKindFor(m, 'intro')).toBe('intro');
  });
  it('karışık: kontrol çoktan seçmeli, sonrası yazma', () => {
    expect(questionKindFor('mixed', 'check')).toBe('choice');
    expect(questionKindFor('mixed', 'reinforce')).toBe('type');
    expect(questionKindFor('mixed', 'memorize')).toBe('type');
    expect(questionKindFor('mixed', 'review')).toBe('type');
    expect(questionKindFor('mixed', 'reask')).toBe('type');
  });
  it('tek biçimler', () => {
    expect(questionKindFor('flip', 'review')).toBe('flip');
    expect(questionKindFor('choice', 'check')).toBe('choice');
    expect(questionKindFor('type', 'reinforce')).toBe('type');
  });
});
