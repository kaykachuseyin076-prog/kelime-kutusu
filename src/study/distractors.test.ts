import type { Entry } from '../db/types';
import { pickChoices } from './distractors';

let seq = 0;
const E = (en: string, tr: string): Entry => ({
  id: `e${++seq}`, deckId: 'd', en, tr, starred: false, order: seq, createdAt: 0, updatedAt: 0,
});

const giveUp = E('give up', 'vazgeçmek, bırakmak');
const phrasal = [E('take off', 'havalanmak'), E('set up', 'kurmak'), E('put off', 'ertelemek'), E('carry on', 'devam etmek')];
const singles = [E('apple', 'elma'), E('beautiful', 'güzel'), E('quickly', 'hızlıca'), E('table', 'masa'), E('window', 'pencere'), E('dog', 'köpek')];

describe('pickChoices', () => {
  it('doğru cevabı içerir, n şık ve tekrar yok', () => {
    for (let i = 0; i < 30; i++) {
      const c = pickChoices(giveUp, [giveUp, ...phrasal, ...singles], 'en', 4);
      expect(c).toHaveLength(4);
      expect(c).toContain('give up');
      expect(new Set(c).size).toBe(4);
    }
  });

  it('phrasal verb için phrasal verb çeldiricileri seçer', () => {
    for (let i = 0; i < 30; i++) {
      const c = pickChoices(giveUp, [...singles, ...phrasal], 'en', 4);
      expect(c.filter((x) => x.includes(' '))).toHaveLength(4);
    }
  });

  it('Türkçe tarafta fiil için fiil çeldiricileri seçer', () => {
    for (let i = 0; i < 30; i++) {
      const c = pickChoices(giveUp, [...singles, ...phrasal], 'tr', 4);
      expect(c.every((x) => /m[ae]k\b/.test(x))).toBe(true);
    }
  });

  it('normalleştirince aynı ya da anlam paylaşan şıkları eler', () => {
    const pool = [
      E('quit', 'bırakmak'), // ortak anlam
      E('abandon', 'Vazgeçmek!'), // aynı (normalleştirince)
      E('Give up', 'pes etmek'), // soru tarafı aynı → o da doğru olurdu
      E('look after', 'bakmak'),
      E('get over', 'atlatmak'),
    ];
    for (let i = 0; i < 20; i++) {
      const c = pickChoices(giveUp, pool, 'tr', 4);
      expect(c.sort()).toEqual(['atlatmak', 'bakmak', 'vazgeçmek, bırakmak']);
    }
  });

  it('küçük havuzda daha az şık döner', () => {
    expect(pickChoices(giveUp, [], 'en', 4)).toEqual(['give up']);
    expect(pickChoices(giveUp, [giveUp], 'en', 4)).toEqual(['give up']);
    const c = pickChoices(giveUp, [phrasal[0], phrasal[1]], 'en', 4);
    expect(c).toHaveLength(3);
    expect(c).toContain('give up');
  });

  it('boş metinli kayıtları atlar', () => {
    expect(pickChoices(giveUp, [E('', ''), E('  ', 'x')], 'en', 4)).toEqual(['give up']);
  });
});
