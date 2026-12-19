import { describe, expect, it } from 'vitest';
import type { Entry } from '../db/types';
import {
  allocate, answeredCount, emptyAnswers, generateTest, gradeTest, itemCount, meaningSet, pickFalseMeaning,
  splitBlocks, wrongEntries, type ChoiceQ, type MatchQ, type QType, type TfQ, type WrittenQ,
} from './testGen';

function entry(i: number, en = `word${i}`, tr = `kelime${i}`): Entry {
  return { id: `e${i}`, deckId: 'd', en, tr, starred: false, order: i, createdAt: 0, updatedAt: 0 };
}
const deck = (n: number) => Array.from({ length: n }, (_, i) => entry(i + 1));

function rng(seed = 7): () => number {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

const ALL: QType[] = ['written', 'choice', 'tf', 'match'];

describe('allocate', () => {
  it('soruları tiplere eşit böler, toplam korunur', () => {
    expect(allocate(20, ALL)).toEqual({ written: 5, choice: 5, tf: 5, match: 5 });
    const a = allocate(22, ALL);
    expect(a.written + a.choice + a.tf + a.match).toBe(22);
    expect(allocate(7, ['written'])).toEqual({ written: 7, choice: 0, tf: 0, match: 0 });
  });

  it('eşleştirme en az 3 kelime alır; yer yoksa diğer tiplere dağıtılır', () => {
    const a = allocate(8, ALL); // 2'şer → eşleştirme 3'e tamamlanır
    expect(a.match).toBe(3);
    expect(a.written + a.choice + a.tf + a.match).toBe(8);
    expect(Math.min(a.written, a.choice, a.tf)).toBeGreaterThanOrEqual(1);
    const b = allocate(4, ALL); // 3 + 3 diğer = 6 > 4 → eşleştirme yok
    expect(b.match).toBe(0);
    expect(b.written + b.choice + b.tf).toBe(4);
    expect(allocate(1, ['match'])).toEqual({ written: 1, choice: 0, tf: 0, match: 0 });
    expect(allocate(2, ['match']).match).toBe(2);
  });

  it('boş tip listesi veya 0 soru', () => {
    expect(allocate(10, [])).toEqual({ written: 0, choice: 0, tf: 0, match: 0 });
    expect(allocate(0, ALL)).toEqual({ written: 0, choice: 0, tf: 0, match: 0 });
  });
});

describe('splitBlocks', () => {
  it('6\'ya kadar tek blok, fazlası 4–5\'lik bloklar', () => {
    expect(splitBlocks(5)).toEqual([5]);
    expect(splitBlocks(6)).toEqual([6]);
    expect(splitBlocks(7)).toEqual([4, 3]);
    expect(splitBlocks(10)).toEqual([5, 5]);
    expect(splitBlocks(11)).toEqual([4, 4, 3]);
    expect(splitBlocks(0)).toEqual([]);
  });
});

describe('generateTest', () => {
  it('istenen sayıda madde, her kelime bir kez, bölüm sırası D/Y → şıklı → eşleştirme → yazılı', () => {
    const entries = deck(30);
    const qs = generateTest(entries, entries, { count: 20, types: ALL, dir: 'en-tr' }, rng());
    expect(itemCount(qs)).toBe(20);
    const ids = qs.flatMap((q) => (q.kind === 'match' ? q.entries.map((e) => e.id) : [q.entry.id]));
    expect(new Set(ids).size).toBe(20);
    const kinds = qs.map((q) => q.kind);
    const order = ['tf', 'choice', 'match', 'written'];
    expect([...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(kinds);
    expect(qs.map((q) => q.id)).toEqual(qs.map((_, i) => `q${i}`));
    expect(qs.every((q) => q.dir === 'en-tr')).toBe(true);
  });

  it('soru sayısı setten büyükse set kadar', () => {
    const entries = deck(5);
    const qs = generateTest(entries, entries, { count: 50, types: ['written'], dir: 'tr-en' }, rng());
    expect(itemCount(qs)).toBe(5);
  });

  it('çoktan seçmeli: doğru cevap şıklarda, 4 şık', () => {
    const entries = deck(10);
    const qs = generateTest(entries, entries, { count: 10, types: ['choice'], dir: 'en-tr' }, rng()) as ChoiceQ[];
    for (const q of qs) {
      expect(q.kind).toBe('choice');
      expect(q.choices).toHaveLength(4);
      expect(q.choices).toContain(q.entry.tr);
    }
  });

  it('doğru/yanlış: yanlış ifadede gösterilen anlam başka kaydın ve örtüşmez', () => {
    const entries = [entry(1, 'look after', 'bakmak, ilgilenmek'), entry(2, 'take care of', 'ilgilenmek'), ...deck(10).slice(2)];
    for (let s = 1; s < 30; s++) {
      const qs = generateTest(entries, entries, { count: 12, types: ['tf'], dir: 'en-tr' }, rng(s)) as TfQ[];
      for (const q of qs) {
        if (q.isTrue) expect(q.shown).toBe(q.entry.tr);
        else {
          expect(q.shown).not.toBe(q.entry.tr);
          const a = meaningSet(q.shown, 'tr');
          for (const m of meaningSet(q.entry.tr, 'tr')) expect(a.has(m)).toBe(false);
        }
      }
    }
  });

  it('doğru/yanlış: başka anlam yoksa ifade doğru olur', () => {
    const one = [entry(1, 'give up', 'vazgeçmek')];
    expect(pickFalseMeaning(one[0], one, 'tr')).toBeNull();
    const qs = generateTest(one, one, { count: 1, types: ['tf'], dir: 'en-tr' }, () => 0.9) as TfQ[];
    expect(qs[0].isTrue).toBe(true);
  });

  it('eşleştirme: blok seçenekleri bloktaki anlamlar; karışık yönde blok tek yönlü', () => {
    const entries = deck(12);
    const qs = generateTest(entries, entries, { count: 12, types: ['match'], dir: 'mixed' }, rng(3)) as MatchQ[];
    expect(qs.map((q) => q.entries.length)).toEqual([4, 4, 4]);
    for (const q of qs) {
      const backs = q.entries.map((e) => (q.dir === 'en-tr' ? e.tr : e.en)).sort();
      expect([...q.options].sort()).toEqual(backs);
    }
  });

  it('tek kelimelik sette çoktan seçmeli yazılıya döner', () => {
    const one = [entry(1)];
    const qs = generateTest(one, one, { count: 1, types: ['choice'], dir: 'en-tr' }, rng());
    expect(qs[0].kind).toBe('written');
  });
});

describe('gradeTest', () => {
  const e1 = entry(1, 'give up', 'vazgeçmek');
  const e2 = entry(2, 'put off', 'ertelemek');
  const e3 = entry(3, 'look after', 'bakmak');
  const e4 = entry(4, 'carry on', 'devam etmek');
  const w: WrittenQ = { kind: 'written', id: 'q0', dir: 'en-tr', entry: e1 };
  const w2: WrittenQ = { kind: 'written', id: 'q1', dir: 'tr-en', entry: e2 };
  const c: ChoiceQ = { kind: 'choice', id: 'q2', dir: 'en-tr', entry: e3, choices: ['bakmak', 'ertelemek', 'vazgeçmek', 'devam etmek'] };
  const t: TfQ = { kind: 'tf', id: 'q3', dir: 'en-tr', entry: e4, shown: 'ertelemek', isTrue: false };
  const m: MatchQ = { kind: 'match', id: 'q4', dir: 'en-tr', entries: [e1, e2, e3], options: ['bakmak', 'vazgeçmek', 'ertelemek'] };
  const qs = [w, w2, c, t, m];

  it('her tipi puanlar; boş = yanlış; eşleştirmede her kelime bir madde', () => {
    const a = emptyAnswers();
    a.written.q0 = 'Vazgeçmek';
    a.written.q1 = '';
    a.choice.q2 = 'bakmak';
    a.tf.q3 = false;
    a.match.q4 = { e1: 1, e2: 0 }; // e1 doğru, e2 yanlış, e3 boş
    expect(answeredCount(qs, a)).toBe(5);
    const r = gradeTest(qs, a);
    expect(r.total).toBe(7);
    expect(r.items.map((i) => i.verdict)).toEqual(['correct', 'blank', 'correct', 'correct', 'correct', 'wrong', 'blank']);
    expect(r.correct).toBe(4);
    expect(r.pct).toBe(57);
    expect(r.items.map((i) => i.num)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(wrongEntries(r).map((e) => e.id)).toEqual(['e2', 'e3']);
  });

  it('"Doğru say" yalnızca yazılı maddeyi doğru sayar', () => {
    const a = emptyAnswers();
    a.written.q0 = 'yanlış bir şey';
    a.tf.q3 = true;
    const r = gradeTest(qs, a, new Set(['q0', 'q3']));
    expect(r.items[0]).toMatchObject({ verdict: 'wrong', counted: true, overridden: true });
    expect(r.items.find((i) => i.key === 'q3')).toMatchObject({ verdict: 'wrong', counted: false, tfIsTrue: false, given: 'Doğru' });
  });
});
