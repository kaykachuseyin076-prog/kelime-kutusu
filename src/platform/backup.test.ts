import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/schema';
import { addEntries, createDeck, createFolder, getSettings, updateEntry, updateSettings } from '../db/repo';
import type { Card, ReviewLog } from '../db/types';
import {
  BackupError,
  LAST_BACKUP_KEY,
  buildBackup,
  buildCsv,
  parseBackup,
  restoreBackup,
  rowsToCsv,
  serializeBackup,
} from './backup';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const byId = <T extends { id?: string | number }>(xs: T[]) => [...xs].sort((a, b) => String(a.id).localeCompare(String(b.id)));
const stripIds = (rs: ReviewLog[]) => rs.map(({ id: _id, ...r }) => r).sort((a, b) => a.ts - b.ts || a.cardId.localeCompare(b.cardId));

async function seed() {
  const folder = await createFolder('Okul');
  const a = await createDeck('Phrasal Verbs', { folderId: folder.id, description: 'test' });
  const b = await createDeck('Kalıplar');
  const ea = await addEntries(a.id, [
    { en: 'give up', tr: 'vazgeçmek, bırakmak', example: 'She gave up.' },
    { en: 'look after', tr: 'bakmak', note: 'kişi/şey' },
  ]);
  const eb = await addEntries(b.id, [{ en: 'in spite of', tr: '-e rağmen' }]);
  await updateEntry(ea[0].id, { starred: true });
  await db.cards.update(`${ea[0].id}:en-tr`, { box: 'week', due: 20450, introducedDay: 20443, lastReviewedDay: 20443, reviews: 2 });
  const log: ReviewLog = {
    cardId: `${ea[0].id}:en-tr`, entryId: ea[0].id, deckId: a.id, ts: 1_700_000_000_000, day: 20443,
    kind: 'learn', result: 'correct', fromBox: 'new', toBox: 'week',
  };
  await db.reviews.add({ ...log });
  await db.reviews.add({ ...log, ts: log.ts + 1000, result: 'wrong', fromBox: 'week', toBox: 'day' });
  await updateSettings({ dailyNewLimit: 30, theme: 'dark' });
  await db.meta.put({ key: 'matchBest:' + a.id, value: 21.4 });
  await db.meta.put({ key: LAST_BACKUP_KEY, value: 123 });
  return { folder, a, b, ea, eb };
}

async function snapshot() {
  return {
    folders: byId(await db.folders.toArray()),
    decks: byId(await db.decks.toArray()),
    entries: byId(await db.entries.toArray()),
    cards: byId(await db.cards.toArray()),
    reviews: stripIds(await db.reviews.toArray()),
    settings: await getSettings(),
    meta: (await db.meta.toArray()).filter((m) => m.key !== LAST_BACKUP_KEY),
  };
}

describe('yedek: dışa aktar → içe aktar', () => {
  it('JSON biçimi sürümlü ve tüm tabloları içerir', async () => {
    await seed();
    const b = await buildBackup();
    expect(b.app).toBe('kelime-kutusu');
    expect(b.version).toBe(1);
    expect(typeof b.exportedAt).toBe('string');
    expect(b.data.decks).toHaveLength(2);
    expect(b.data.entries).toHaveLength(3);
    expect(b.data.cards).toHaveLength(6);
    expect(b.data.reviews).toHaveLength(2);
    expect(b.data.reviews[0]).not.toHaveProperty('id');
    expect(b.data.settings?.dailyNewLimit).toBe(30);
    expect(b.data.meta.map((m) => m.key)).not.toContain(LAST_BACKUP_KEY);
  });

  it('tümünü değiştir: boş veritabanına aynen geri yükler', async () => {
    await seed();
    const before = await snapshot();
    const text = serializeBackup(await buildBackup());

    // Telefon sıfırlandı + başka bir şey eklendi; geri yükleme hepsini değiştirmeli.
    await db.delete();
    await db.open();
    const other = await createDeck('Silinecek');
    await addEntries(other.id, [{ en: 'x', tr: 'y' }]);
    await db.sessions.put({ key: 'learn', day: 1, state: {}, updatedAt: 1 });

    const sum = await restoreBackup(parseBackup(text), 'replace');
    expect(sum).toMatchObject({ mode: 'replace', decksAdded: 2, entriesAdded: 3, cardsWritten: 6, reviewsAdded: 2, settingsRestored: true, skipped: 0 });
    const after = await snapshot();
    expect(after).toEqual(before);
    expect(await db.sessions.count()).toBe(0);
  });

  it('birleştir: olmayan setleri ekler, kelimeleri id ile günceller, mükerrer kayıt üretmez', async () => {
    const { a, b, ea } = await seed();
    const parsed = parseBackup(serializeBackup(await buildBackup()));

    // Yedekten sonra telefonda değişiklikler:
    await db.transaction('rw', [db.decks, db.entries, db.cards, db.reviews], async () => {
      await db.reviews.where('deckId').equals(b.id).delete();
      await db.cards.where('deckId').equals(b.id).delete();
      await db.entries.where('deckId').equals(b.id).delete();
      await db.decks.delete(b.id);
    });
    await new Promise((r) => setTimeout(r, 5));
    await updateEntry(ea[0].id, { tr: 'vazgeçmek (yerel düzenleme)' }); // yerel daha yeni → korunmalı
    const [added] = await addEntries(a.id, [{ en: 'carry on', tr: 'devam etmek' }]); // yalnızca yerelde var
    await updateSettings({ dailyNewLimit: 10 }); // birleştirmede ayarlar değişmemeli

    // Yedekteki bir kelime daha yeni olsun ve bir kartın ilerlemesi daha ileride olsun.
    const e1 = parsed.file.data.entries.find((e) => e.id === ea[1].id)!;
    e1.en = 'look after (yedek)';
    e1.updatedAt = Date.now() + 60_000;
    const c1 = parsed.file.data.cards.find((c) => c.id === `${ea[1].id}:tr-en`)!;
    Object.assign(c1, { box: 'month', due: 20480, lastReviewedDay: 20450, reviews: 4 } satisfies Partial<Card>);
    // Yerelde daha ileride olan kart yedekle ezilmemeli.
    await db.cards.update(`${ea[0].id}:en-tr`, { box: 'month', due: 20490, lastReviewedDay: 20460, reviews: 3 });

    const sum = await restoreBackup(parsed, 'merge');
    expect(sum.decksAdded).toBe(1);
    expect(sum.decksKept).toBe(1);
    expect(sum.entriesAdded).toBe(1); // b setinin kelimesi
    expect(sum.entriesUpdated).toBe(1); // e1
    expect(sum.entriesUnchanged).toBe(1); // yerel düzenleme daha yeni
    expect(sum.settingsRestored).toBe(false);

    expect(await db.decks.get(b.id)).toBeTruthy();
    expect(await db.entries.where('deckId').equals(b.id).count()).toBe(1);
    expect(await db.cards.where('deckId').equals(b.id).count()).toBe(2);
    expect((await db.entries.get(ea[0].id))!.tr).toBe('vazgeçmek (yerel düzenleme)');
    expect((await db.entries.get(ea[1].id))!.en).toBe('look after (yedek)');
    expect(await db.entries.get(added.id)).toBeTruthy();
    expect((await db.cards.get(`${ea[1].id}:tr-en`))!.box).toBe('month');
    expect((await db.cards.get(`${ea[0].id}:en-tr`))!.box).toBe('month');
    expect((await db.cards.get(`${ea[0].id}:en-tr`))!.due).toBe(20490);
    expect((await getSettings()).dailyNewLimit).toBe(10);
    // Silinen setin 0 kaydı vardı (b'nin kayıtları silindi); a'nınkiler mükerrer olmamalı.
    expect(await db.reviews.count()).toBe(2);

    // Aynı yedeği ikinci kez birleştirmek hiçbir şeyi çoğaltmaz.
    const again = await restoreBackup(parsed, 'merge');
    expect(again.decksAdded).toBe(0);
    expect(again.entriesAdded).toBe(0);
    expect(again.reviewsAdded).toBe(0);
    expect(await db.entries.count()).toBe(4);
    expect(await db.cards.count()).toBe(8);
  });

  it('birleştirme yön ayarına göre kartları askıya alır', async () => {
    await seed();
    const parsed = parseBackup(serializeBackup(await buildBackup()));
    await db.delete();
    await db.open();
    await updateSettings({ directions: 'en-tr' });
    await restoreBackup(parsed, 'merge');
    const cards = await db.cards.toArray();
    expect(cards.filter((c) => c.dir === 'tr-en').every((c) => c.suspended)).toBe(true);
    expect(cards.filter((c) => c.dir === 'en-tr').every((c) => !c.suspended)).toBe(true);
  });
});

describe('yedek doğrulama', () => {
  it('yanlış dosyaları anlaşılır hatayla reddeder', () => {
    expect(() => parseBackup('merhaba')).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ app: 'quizlet', version: 1, data: {} }))).toThrow(/Kelime Kutusu yedeği değil/);
    expect(() => parseBackup(JSON.stringify({ app: 'kelime-kutusu', version: 99, data: { decks: [], entries: [] } }))).toThrow(/daha yeni/);
    expect(() => parseBackup(JSON.stringify({ app: 'kelime-kutusu', version: 1, data: {} }))).toThrow(BackupError);
  });

  it('bozuk kayıtları atlar, eksik kartları "yeni" olarak üretir', async () => {
    const text = JSON.stringify({
      app: 'kelime-kutusu',
      version: 1,
      exportedAt: '2026-12-01T10:00:00.000Z',
      data: {
        decks: [{ id: 'd1', name: 'Elle', createdAt: 1_700_000_000_000 }, { name: 'idsiz' }],
        entries: [
          { id: 'e1', deckId: 'd1', en: 'take off', tr: 'havalanmak' },
          { id: 'e2', deckId: 'yok', en: 'a', tr: 'b' },
          { id: 'e3', deckId: 'd1', en: '', tr: 'boş' },
        ],
        cards: [{ id: 'e1:en-tr', entryId: 'e1', dir: 'en-tr', box: 'day', due: 5 }, { entryId: 'e1', dir: 'xx', box: 'day' }],
        settings: { dailyNewLimit: 40, theme: 42 },
      },
    });
    const parsed = parseBackup(text);
    expect(parsed.skipped).toBe(4);
    expect(parsed.file.data.settings?.dailyNewLimit).toBe(40);
    expect(parsed.file.data.settings?.theme).toBe('system');
    await restoreBackup(parsed, 'replace');
    const cards = byId(await db.cards.toArray());
    expect(cards.map((c) => [c.id, c.box])).toEqual([['e1:en-tr', 'day'], ['e1:tr-en', 'new']]);
    expect((await db.decks.get('d1'))!.inDaily).toBe(true);
  });
});

describe('CSV', () => {
  it('virgül/tırnak içeren alanları tırnaklar ve BOM ekler', () => {
    const csv = rowsToCsv([{ en: 'give up', tr: 'vazgeçmek, bırakmak', example: 'He said "no".' }], false);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('İngilizce,Türkçe,Örnek cümle,Not');
    expect(lines[1]).toBe('give up,"vazgeçmek, bırakmak","He said ""no"".",');
  });

  it('tüm setleri set adıyla, tek seti set sütunsuz dışa aktarır', async () => {
    const { a } = await seed();
    const all = await buildCsv();
    expect(all.rows).toBe(3);
    expect(all.csv).toContain('Set,İngilizce');
    const one = await buildCsv(a.id);
    expect(one.rows).toBe(2);
    expect(one.name).toMatch(/^Phrasal-Verbs-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(one.csv).not.toContain('Kalıplar');
  });
});
