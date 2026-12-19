// Agent E: Test, Eşleştir ve İstatistik ekranlarını telefon ekranında uçtan uca dener.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { preview } = await import('vite');

const OUT = 'e2e/screenshots';
mkdirSync(OUT, { recursive: true });
const server = await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('SAYFA HATASI: ' + e.message + '\n' + e.stack));
page.on('console', (m) => m.type() === 'error' && errors.push('KONSOL: ' + m.text()));
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const log = (...a) => console.log('•', ...a);

await page.goto(url);
await page.waitForFunction(() => window.__kk);
const deckId = await page.evaluate(async () => {
  const { db, repo, addSampleDeck } = window.__kk;
  const deck = await addSampleDeck();
  const more = [
    ['bring up', 'gündeme getirmek; büyütmek'], ['call off', 'iptal etmek'], ['look up to', 'saygı duymak, örnek almak'],
    ['put up with', 'katlanmak, tahammül etmek'], ['make up one’s mind about something', 'bir konuda karar vermek'],
    ['get rid of', 'kurtulmak'], ['hold on', 'beklemek'], ['give in', 'pes etmek, teslim olmak'], ['pass away', 'vefat etmek'], ['show up', 'ortaya çıkmak, gelmek'],
  ].map(([en, tr]) => ({ en, tr }));
  await repo.addEntries(deck.id, more);
  const entries = await repo.getEntries(deck.id);
  for (const e of entries.slice(0, 6)) await repo.toggleStar(e.id);
  // 3 aylık sahte geçmiş
  const now = new Date();
  const s = new Date(now); s.setHours(s.getHours() - 4);
  const today = Math.round(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate()) / 864e5);
  const cards = await db.cards.where('deckId').equals(deck.id).toArray();
  let seed = 42; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const logs = [];
  for (let d = today - 95; d <= today; d++) {
    if (rnd() < 0.22 && d !== today && d !== today - 1) continue;
    const n = 5 + Math.floor(rnd() * 45);
    for (let i = 0; i < n; i++) {
      const c = cards[Math.floor(rnd() * cards.length)];
      const hard = c.entryId === entries[3].id || c.entryId === entries[9].id || c.entryId === entries[22].id;
      logs.push({ cardId: c.id, entryId: c.entryId, deckId: deck.id, ts: d * 864e5, day: d, kind: i < 3 ? 'learn' : 'review', result: rnd() < (hard ? 0.4 : 0.82) ? 'correct' : 'wrong', fromBox: 'day', toBox: 'week' });
    }
  }
  await db.reviews.bulkAdd(logs);
  const boxes = ['new', 'day', 'week', 'month', 'learned'];
  for (const [i, c] of cards.entries()) {
    const box = boxes[i % 7 === 0 ? 0 : 1 + (i % 4)];
    await db.cards.update(c.id, { box, due: box === 'new' ? null : today - 2 + (i % 9), lapses: i % 5 === 0 ? 2 : 0, introducedDay: box === 'new' ? null : today - 30 });
  }
  return deck.id;
});
log('set', deckId);
const entries = await page.evaluate((id) => window.__kk.repo.getEntries(id), deckId);
const byEn = new Map(entries.map((e) => [e.en, e]));
const byTr = new Map(entries.map((e) => [e.tr, e]));
const answerOf = (front) => (byEn.get(front) ? byEn.get(front).tr : byTr.get(front)?.en);

// ---------------- TEST
await page.goto(`${url}#/deck/${deckId}/study/test?dir=mixed`);
await page.getByTestId('test-start').waitFor();
await page.locator('.test-range').fill('24');
await shot('01-test-setup');
await page.getByTestId('test-start').click();
await page.getByTestId('test-q').first().waitFor();
const qs = page.getByTestId('test-q');
const nq = await qs.count();
let w = 0, c = 0, t = 0;
for (let i = 0; i < nq; i++) {
  const q = qs.nth(i);
  const kind = await q.getAttribute('data-kind');
  if (kind === 'written') {
    const front = (await q.locator('.tq-term').innerText()).trim();
    const ans = answerOf(front);
    const first = ans.split(/[,;]/)[0].trim();
    const typed = w === 0 ? first.slice(0, -1) + (first.endsWith('k') ? 'x' : 'k') : w === 1 ? 'bilmiyorum' : first;
    w++;
    await q.locator('input').fill(typed);
  } else if (kind === 'choice') {
    const front = (await q.locator('.tq-term').innerText()).trim();
    const ans = answerOf(front);
    const opts = q.locator('.tq-choice');
    const n = await opts.count();
    for (let k = 0; k < n; k++) {
      const txt = (await opts.nth(k).locator('.grow').innerText()).trim();
      if ((c === 0) !== (txt === ans)) { await opts.nth(k).click(); break; }
    }
    c++;
  } else if (kind === 'tf') {
    const front = (await q.locator('.tq-tf-side .tq-term').first().innerText()).trim();
    const shown = (await q.locator('.tq-shown').innerText()).trim();
    const truth = answerOf(front) === shown;
    await q.locator('.tq-tf-btn').nth((truth !== (t === 0)) ? 0 : 1).click();
    t++;
  } else if (kind === 'match') {
    const terms = q.getByTestId('match-term');
    const n = await terms.count();
    for (let k = 0; k < n; k++) {
      const front = (await terms.nth(k).locator('.tq-m-front').innerText()).trim();
      const ans = answerOf(front);
      await terms.nth(k).click();
      const opts = q.getByTestId('match-option');
      const m = await opts.count();
      for (let j = 0; j < m; j++) {
        const txt = (await opts.nth(j).locator('.grow').innerText()).trim();
        if (txt === ans) { await opts.nth(j).click(); break; }
      }
    }
    if (i === nq - 1 || true) await q.scrollIntoViewIfNeeded();
  }
}
log('sorular', nq, 'ilerleme', await page.getByTestId('test-progress').innerText());
const matchQ = page.locator('[data-kind="match"]').first();
if (await matchQ.count()) { await matchQ.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await shot('02-test-match'); }
await page.getByTestId('test-finish').click();
await page.waitForTimeout(800);
await shot('debug-after-finish');
console.log(errors.join('\n'));
await page.getByTestId('test-score').waitFor({ timeout: 5000 });
log('puan', await page.getByTestId('test-score').innerText(), 'yanlış madde', await page.locator('[data-ok="0"]').count());
await shot('03-test-results');
if (await page.getByTestId('override').count()) {
  await page.getByTestId('override').first().click();
  log('doğru say sonrası', await page.getByTestId('test-score').innerText());
}
await page.getByTestId('retake-wrong').click();
await page.getByTestId('test-q').first().waitFor();
log('yanlışlar testi soru', await page.getByTestId('test-q').count(), await page.getByTestId('test-progress').innerText());

// ---------------- EŞLEŞTİR
await page.goto(`${url}#/deck/${deckId}/study/match`);
await page.getByTestId('match-start').click();
await page.getByTestId('match-grid').waitFor();
await page.waitForTimeout(200);
await shot('04-match-grid');
const ids = await page.getByTestId('match-tile').evaluateAll((els) => els.map((e) => e.dataset.id));
const ents = [...new Set(ids.map((x) => x.split(':')[0]))];
// bir yanlış eşleşme
await page.locator(`[data-id="${ents[0]}:en"]`).click();
await page.locator(`[data-id="${ents[1]}:tr"]`).click();
await page.waitForTimeout(500);
for (const e of ents) {
  await page.locator(`[data-id="${e}:en"]`).click();
  await page.locator(`[data-id="${e}:tr"]`).click();
  await page.waitForTimeout(60);
}
await page.getByTestId('match-done').waitFor();
await page.waitForTimeout(300);
log('eşleştir süre', await page.getByTestId('match-time').innerText());
await shot('05-match-done');
const best = await page.evaluate((id) => window.__kk.db.meta.get(`match-best:${id}`), deckId);
log('rekor kaydı', JSON.stringify(best));

// ---------------- İSTATİSTİK
await page.setViewportSize({ width: 412, height: 2300 });
await page.goto(`${url}#/stats`);
await page.getByTestId('st-heat').waitFor();
await page.waitForTimeout(400);
await shot('06-stats-light');
await page.evaluate(() => window.__kk.repo.updateSettings({ theme: 'dark' }));
await page.waitForTimeout(500);
await shot('07-stats-dark');
await page.locator('.st-hard-row').first().click();
await page.waitForTimeout(300);
log('zor kelime bağlantısı →', page.url().split('#')[1]);
await page.setViewportSize({ width: 412, height: 915 });
await page.goto(`${url}#/deck/${deckId}/study/test?dir=en-tr&starred=1`);
await page.getByTestId('test-start').waitFor();
log('yıldızlı soru sayısı', await page.getByTestId('test-count').innerText());
await shot('08-test-setup-dark');

// boş geçmiş
await page.evaluate(async () => { await window.__kk.db.reviews.clear(); });
await page.goto(`${url}#/stats`);
await page.waitForTimeout(600);
await shot('09-stats-empty-dark');

console.log(errors.length ? errors.join('\n') : 'HATA YOK');
await browser.close();
await server.close();
if (errors.length) process.exit(1);
