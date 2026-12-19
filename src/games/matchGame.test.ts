import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/schema';
import type { Entry } from '../db/types';
import { bestKey, formatTenths, getBest, isNewBest, isPair, makeTiles, recordTime } from './matchGame';

function entry(i: number, en = `word${i}`, tr = `kelime${i}`): Entry {
  return { id: `e${i}`, deckId: 'd', en, tr, starred: false, order: i, createdAt: 0, updatedAt: 0 };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('makeTiles', () => {
  it('6 çift → 12 kutucuk, her kaydın iki yüzü', () => {
    const tiles = makeTiles(Array.from({ length: 20 }, (_, i) => entry(i)));
    expect(tiles).toHaveLength(12);
    const byEntry = new Map<string, string[]>();
    for (const t of tiles) byEntry.set(t.entryId, [...(byEntry.get(t.entryId) ?? []), t.side]);
    expect(byEntry.size).toBe(6);
    for (const sides of byEntry.values()) expect(sides.sort()).toEqual(['en', 'tr']);
  });

  it('az kayıtta hepsi; aynı metinli kayıtlardan biri', () => {
    expect(makeTiles([entry(1), entry(2), entry(3)])).toHaveLength(6);
    const dup = [entry(1, 'look after', 'bakmak'), entry(2, 'take care of', 'bakmak'), entry(3)];
    expect(makeTiles(dup)).toHaveLength(4);
  });
});

describe('isPair', () => {
  it('aynı kaydın farklı yüzleri eşleşir; aynı taraf eşleşmez', () => {
    const [a, b] = [entry(1), entry(2)];
    const tiles = makeTiles([a, b]);
    const aEn = tiles.find((t) => t.id === 'e1:en')!;
    const aTr = tiles.find((t) => t.id === 'e1:tr')!;
    const bTr = tiles.find((t) => t.id === 'e2:tr')!;
    const bEn = tiles.find((t) => t.id === 'e2:en')!;
    expect(isPair(aEn, aTr)).toBe(true);
    expect(isPair(aTr, aEn)).toBe(true);
    expect(isPair(aEn, bTr)).toBe(false);
    expect(isPair(aEn, bEn)).toBe(false);
    expect(isPair(aEn, aEn)).toBe(false);
  });
});

describe('süre', () => {
  it('onda bir saniye, Türkçe virgül', () => {
    expect(formatTenths(0)).toBe('0,0');
    expect(formatTenths(12_345)).toBe('12,3');
    expect(formatTenths(59_999)).toBe('59,9');
    expect(formatTenths(72_300)).toBe('1:12,3');
  });

  it('rekor kuralı: daha çok çift veya aynı çiftte daha kısa süre', () => {
    expect(isNewBest(null, 20_000, 6)).toBe(true);
    expect(isNewBest({ ms: 15_000, pairs: 6, at: 0 }, 14_000, 6)).toBe(true);
    expect(isNewBest({ ms: 15_000, pairs: 6, at: 0 }, 16_000, 6)).toBe(false);
    expect(isNewBest({ ms: 15_000, pairs: 6, at: 0 }, 5_000, 3)).toBe(false);
    expect(isNewBest({ ms: 9_000, pairs: 3, at: 0 }, 30_000, 6)).toBe(true);
  });

  it('db.meta match-best:<deckId> anahtarına yazar', async () => {
    expect(await getBest('d1')).toBeNull();
    expect((await recordTime('d1', 20_000, 6)).isBest).toBe(true);
    const r = await recordTime('d1', 25_000, 6);
    expect(r).toMatchObject({ isBest: false, prev: { ms: 20_000, pairs: 6 } });
    expect((await recordTime('d1', 18_500, 6)).isBest).toBe(true);
    expect((await db.meta.get(bestKey('d1')))?.value).toMatchObject({ ms: 18_500, pairs: 6 });
    expect(await getBest('d2')).toBeNull();
  });
});
