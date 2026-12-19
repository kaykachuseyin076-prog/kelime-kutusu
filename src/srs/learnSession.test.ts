import { describe, expect, it } from 'vitest';
import {
  answerLearn, createLearnSession, currentLearnCard, dropLearnCards, finalLearnBoxes, isLearnState, learnBoxCounts,
  learnProgress, learnStage, setLearnBox, skipMemorize, type LearnState,
} from './learnSession';
import type { SessionCardRef } from './sessionTypes';
import { playLearn, seqRng } from './test-helpers';

const refs = (n: number): SessionCardRef[] =>
  Array.from({ length: n }, (_, i) => ({ cardId: `e${i + 1}:en-tr`, entryId: `e${i + 1}`, deckId: 'd', dir: 'en-tr' }));

const ids = (s: LearnState) => s.cards.map((c) => c.cardId);

/** Bir geçişi (geçerli tur/ezber kuyruğu) cevap fonksiyonuyla bitirir. */
function finishPass(s: LearnState, answer: (id: string) => 'correct' | 'wrong'): LearnState {
  const startPhase = s.phase;
  const startRound = s.round;
  let st = s;
  let guard = 0;
  while (st.phase === startPhase && st.round === startRound && st.phase !== 'summary' && guard++ < 1000) {
    st = answerLearn(st, answer(currentLearnCard(st)!.cardId), seqRng(guard));
  }
  return st;
}

describe('learnSession', () => {
  it('tur 1 tanışma sırayla, sonuç sayılmaz; tur 2 kontrol kutuyu belirler', () => {
    let s = createLearnSession(refs(4), { day: 100, rounds: 3 });
    expect(learnStage(s)).toBe('intro');
    expect(learnProgress(s).label).toBe('Tur 1/3 · Tanışma');
    const seen: string[] = [];
    while (s.round === 1) {
      seen.push(currentLearnCard(s)!.cardId);
      s = answerLearn(s, 'wrong'); // tanışmada sonuç yok sayılır
    }
    expect(seen).toEqual(ids(s));
    expect(s.check).toEqual({});
    expect(learnStage(s)).toBe('check');
    expect(learnProgress(s).label).toBe('Tur 2/3 · Kontrol');

    s = finishPass(s, (id) => (id === 'e2:en-tr' ? 'wrong' : 'correct'));
    expect(s.check).toEqual({ 'e1:en-tr': 'correct', 'e2:en-tr': 'wrong', 'e3:en-tr': 'correct', 'e4:en-tr': 'correct' });
    expect(learnStage(s)).toBe('reinforce');
    expect(s.queue.slice().sort()).toEqual(ids(s).slice().sort()); // pekiştirmede tüm kartlar

    // Tur 3'te hepsi doğru → ezber yok, özet; önerilen kutular kontrol turuna göre
    s = finishPass(s, () => 'correct');
    expect(s.phase).toBe('summary');
    expect(finalLearnBoxes(s)).toEqual({ 'e1:en-tr': 'week', 'e2:en-tr': 'day', 'e3:en-tr': 'week', 'e4:en-tr': 'week' });
    expect(learnBoxCounts(s)).toEqual({ day: 1, week: 3, month: 0, learned: 0 });
  });

  it('pekiştirmedeki hata kutuyu değiştirmez', () => {
    let s = createLearnSession(refs(2), { day: 1, rounds: 3 });
    s = finishPass(s, () => 'correct'); // tur 1
    s = finishPass(s, () => 'correct'); // tur 2: hepsi doğru
    s = finishPass(s, () => 'wrong'); // tur 3: hepsi yanlış → ezber
    expect(s.phase).toBe('memorize');
    s = finishPass(s, () => 'correct');
    expect(finalLearnBoxes(s)).toEqual({ 'e1:en-tr': 'week', 'e2:en-tr': 'week' });
  });

  it('ezber turu: son turda bilinemeyenler her biri bir kez doğru bilinene kadar gelir', () => {
    let s = createLearnSession(refs(5), { day: 1, rounds: 3 });
    s = finishPass(s, () => 'correct');
    s = finishPass(s, () => 'correct');
    // Tur 3'te e1 ve e3 yanlış
    s = finishPass(s, (id) => (id === 'e1:en-tr' || id === 'e3:en-tr' ? 'wrong' : 'correct'));
    expect(s.phase).toBe('memorize');
    expect(s.memorizeIds.slice().sort()).toEqual(['e1:en-tr', 'e3:en-tr']);
    expect(learnProgress(s).counter).toBe('2 kaldı');

    // e1'i iki kez yanlış, sonra doğru; e3 ilk seferde doğru
    const wrongLeft: Record<string, number> = { 'e1:en-tr': 2 };
    const asked: string[] = [];
    let guard = 0;
    while (s.phase === 'memorize' && guard++ < 50) {
      const id = currentLearnCard(s)!.cardId;
      asked.push(id);
      const r = (wrongLeft[id] ?? 0) > 0 ? 'wrong' : 'correct';
      if (r === 'wrong') wrongLeft[id]--;
      s = answerLearn(s, r, seqRng(guard));
    }
    expect(s.phase).toBe('summary');
    expect(asked.filter((x) => x === 'e1:en-tr')).toHaveLength(3);
    expect(asked.filter((x) => x === 'e3:en-tr')).toHaveLength(1);
    expect(s.memorizeDone.slice().sort()).toEqual(['e1:en-tr', 'e3:en-tr']);
  });

  it('ezber turu atlanabilir', () => {
    let s = createLearnSession(refs(3), { day: 1, rounds: 2 });
    s = finishPass(s, () => 'correct');
    s = finishPass(s, () => 'wrong'); // tur 2 hem kontrol hem son tur
    expect(s.phase).toBe('memorize');
    s = skipMemorize(s);
    expect(s.phase).toBe('summary');
    expect(s.memorizeSkipped).toBe(true);
    expect(learnBoxCounts(s).day).toBe(3);
    // Ezber dışında atla etkisizdir
    const fresh = createLearnSession(refs(2), { day: 1, rounds: 3 });
    expect(skipMemorize(fresh)).toBe(fresh);
  });

  it('tur sayısı en az 2; aynı kart iki kez eklenmez; boş oturum doğrudan özet', () => {
    expect(createLearnSession(refs(2), { day: 1, rounds: 1 }).totalRounds).toBe(2);
    expect(createLearnSession([...refs(2), ...refs(2)], { day: 1, rounds: 3 }).cards).toHaveLength(2);
    expect(createLearnSession([], { day: 1, rounds: 3 }).phase).toBe('summary');
  });

  it('özet ekranında kutu elle değiştirilebilir (1 Ay / Öğrenildi dahil)', () => {
    let s = playLearn(createLearnSession(refs(3), { day: 1, rounds: 2 }), (r, st) => (r.cardId === 'e1:en-tr' && st.phase === 'round' ? 'wrong' : 'correct'));
    expect(finalLearnBoxes(s)['e1:en-tr']).toBe('day');
    s = setLearnBox(s, 'e1:en-tr', 'week');
    s = setLearnBox(s, 'e2:en-tr', 'learned');
    s = setLearnBox(s, 'yok', 'month'); // bilinmeyen kart → etkisiz
    expect(finalLearnBoxes(s)).toEqual({ 'e1:en-tr': 'week', 'e2:en-tr': 'learned', 'e3:en-tr': 'week' });
  });

  it('JSON olarak kaydedilip her adımda kaldığı yerden devam eder (aynı sonuç)', () => {
    const answer = (id: string, round: number) => ((id === 'e2:en-tr' && round === 2) || (id === 'e4:en-tr' && round === 3) ? 'wrong' : 'correct');
    const run = (persistEachStep: boolean) => {
      let s = createLearnSession(refs(5), { day: 7, rounds: 3, now: 0 });
      let i = 0;
      while (s.phase !== 'summary' && i < 500) {
        const id = currentLearnCard(s)!.cardId;
        s = answerLearn(s, answer(id, s.round), seqRng(++i));
        if (persistEachStep) {
          const restored = JSON.parse(JSON.stringify(s));
          expect(isLearnState(restored)).toBe(true);
          s = restored;
        }
      }
      return s;
    };
    const a = run(false);
    const b = run(true);
    expect(b).toEqual(a);
    expect(finalLearnBoxes(b)['e2:en-tr']).toBe('day');
    expect(b.memorizeIds).toEqual(['e4:en-tr']);
  });

  it('isLearnState bozuk veriyi reddeder', () => {
    expect(isLearnState(null)).toBe(false);
    expect(isLearnState({ kind: 'learn' })).toBe(false);
    expect(isLearnState({ ...createLearnSession(refs(1), { day: 1, rounds: 2 }), version: 2 })).toBe(false);
  });

  it('silinen kartlar oturumdan çıkarılır', () => {
    let s = createLearnSession(refs(4), { day: 1, rounds: 2 });
    s = answerLearn(s, 'correct'); // e1 görüldü; sıradaki e2
    const d = dropLearnCards(s, ['e2:en-tr'])!;
    expect(d.cards).toHaveLength(3);
    expect(currentLearnCard(d)!.cardId).toBe('e3:en-tr');
    expect(dropLearnCards(s, ids(s))).toBeNull();
    // Son kart silinirse bir sonraki tura geçer
    let t = createLearnSession(refs(2), { day: 1, rounds: 2 });
    t = answerLearn(t, 'correct');
    const t2 = dropLearnCards(t, ['e2:en-tr'])!;
    expect(t2.round).toBe(2);
    expect(currentLearnCard(t2)!.cardId).toBe('e1:en-tr');
  });

  it('ilerleme çubuğu turlar boyunca artar', () => {
    let s = createLearnSession(refs(2), { day: 1, rounds: 3 });
    const seen: number[] = [];
    while (s.phase === 'round') {
      const p = learnProgress(s);
      seen.push(p.done / p.total);
      s = answerLearn(s, 'correct', seqRng(seen.length));
    }
    expect(seen).toEqual([0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6]);
  });
});
