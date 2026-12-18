import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './schema';
import { addEntries, createDeck, deleteDeck, getEntries, updateSettings } from './repo';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('repo', () => {
  it('her kayıt için iki yön kartı oluşturur', async () => {
    const d = await createDeck('Test');
    await addEntries(d.id, [{ en: 'give up', tr: 'vazgeçmek' }, { en: 'look after', tr: 'bakmak' }]);
    const entries = await getEntries(d.id);
    expect(entries.map((e) => e.order)).toEqual([0, 1]);
    const cards = await db.cards.where('deckId').equals(d.id).toArray();
    expect(cards).toHaveLength(4);
    expect(cards.every((c) => c.box === 'new' && !c.suspended)).toBe(true);
  });

  it('yön ayarı kartları askıya alır', async () => {
    const d = await createDeck('Test');
    await addEntries(d.id, [{ en: 'a', tr: 'b' }]);
    await updateSettings({ directions: 'en-tr' });
    const cards = await db.cards.toArray();
    expect(cards.find((c) => c.dir === 'tr-en')!.suspended).toBe(true);
    expect(cards.find((c) => c.dir === 'en-tr')!.suspended).toBe(false);
  });

  it('set silinince her şey silinir', async () => {
    const d = await createDeck('Test');
    await addEntries(d.id, [{ en: 'a', tr: 'b' }]);
    await deleteDeck(d.id);
    expect(await db.entries.count()).toBe(0);
    expect(await db.cards.count()).toBe(0);
  });
});
