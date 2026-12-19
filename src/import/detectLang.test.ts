import { describe, expect, test } from 'vitest';
import { detectLang, isSentenceLike, scoreLang } from './detectLang';

const FIXTURES = import.meta.glob<string>('./fixtures/*.txt', { query: '?raw', import: 'default', eager: true });

describe('dil tespiti', () => {
  test.each([
    ['vazgeçmek', 'tr'],
    ['(bir şeyi) ertelemek', 'tr'],
    ['-e rağmen', 'tr'],
    ['-den kurtulmak', 'tr'],
    ['bir şeyi yapmaktan kaçınmak', 'tr'],
    ['kalem', 'tr'],
    ['masa', 'tr'],
    ['ara', 'tr'],
    ['uzun vadeli', 'tr'],
    ['İstanbul\'da yaşamak', 'tr'],
    ['give up', 'en'],
    ['to give up', 'en'],
    ['put sth off', 'en'],
    ['get on sb\'s nerves', 'en'],
    ['make up one’s mind', 'en'],
    ['pencil', 'en'],
    ['bat', 'en'],
    ['don\'t', 'en'],
    ['the government', 'en'],
    ['carefully', 'en'],
    ['information', 'en'],
    ['well-known', 'en'],
    ['façade', 'en'],
  ])('%s → %s', (text, lang) => {
    expect(detectLang(text)).toBe(lang);
  });

  test('sayısal puan ve güven döner', () => {
    const tr = scoreLang('vazgeçmek');
    const en = scoreLang('give up');
    expect(tr.score).toBeGreaterThan(3);
    expect(en.score).toBeLessThan(-3);
    expect(tr.confidence).toBeGreaterThan(0.7);
    const amb = scoreLang('pot');
    expect(Math.abs(amb.score)).toBeLessThan(3);
    expect(amb.confidence).toBeLessThan(tr.confidence);
  });

  test('parantez içi yarım ağırlıkla sayılır', () => {
    expect(scoreLang('take off (uçak)').score).toBeLessThan(0);
    expect(scoreLang('take off').score).toBeLessThan(scoreLang('take off (uçak)').score);
  });

  test('cümle benzerliği', () => {
    expect(isSentenceLike('She gave up smoking last year.')).toBe(true);
    expect(isSentenceLike('make up one\'s mind')).toBe(false);
    expect(isSentenceLike('Don\'t exaggerate!')).toBe(false);
  });

  test('fikstürlerdeki tüm kelimeler: taraf bazında doğruluk ≥ %95', () => {
    // Doğru ayrıştırılmış fikstürlerden her iki tarafı tek tek puanla
    const files = ['excel-tab.txt', 'phrasal-sb-sth.txt', 'dash-numbered.txt', 'comma-multi.txt'];
    let ok = 0;
    let n = 0;
    for (const f of files) {
      const text = FIXTURES[`./fixtures/${f}`];
      for (const line of text.split('\n').slice(1)) {
        const m = /^(?:\d+[.)-]\s*|[•*-]\s*|[a-d]\)\s*)?(.+?)\s*(?:\t|\s[-–]\s|:\s)\s*(.+?)(?:\t.*)?$/.exec(line.trim());
        if (!m) continue;
        n += 2;
        if (scoreLang(m[1]).score < 0) ok++;
        if (scoreLang(m[2]).score > 0) ok++;
      }
    }
    expect(n).toBeGreaterThan(150);
    expect(ok / n).toBeGreaterThanOrEqual(0.95);
  });
});
