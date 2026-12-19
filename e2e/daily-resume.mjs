// Agent A: uygulama kapanınca kaldığı yerden devam + "mixed" cevap biçimi (tur 2 çoktan seçmeli, tur 3 yazma).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const { preview } = require('vite');

const SHOTS = 'e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });
const server = await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/resume-${name}.png` }); };
const btn = (name) => page.getByRole('button', { name, exact: true });
const wait = (ms = 340) => page.waitForTimeout(ms);
const counter = async () => (await page.getByTestId('session-counter').textContent().catch(() => '')) ?? '';
const title = async () => (await page.locator('.screen-header h1').textContent()) ?? '';
const assert = (c, m) => { if (!c) { console.error('BAŞARISIZ:', m); process.exitCode = 1; } else console.log('✓', m); };
/** Kayıtlı oturumdaki geçerli kartın beklenen cevabı (arka yüz) */
const expected = () => page.evaluate(async () => {
  const st = (await window.__kk.db.sessions.get('learn')).state;
  const card = await window.__kk.db.cards.get(st.queue[st.index]);
  const e = await window.__kk.db.entries.get(card.entryId);
  return card.dir === 'en-tr' ? e.tr : e.en;
});

await page.goto(url);
await page.waitForFunction(() => window.__kk);
await page.evaluate(async () => {
  await window.__kk.addSampleDeck();
  await window.__kk.repo.updateSettings({ answerMode: 'mixed' });
});
await wait(500);
await page.getByTestId('start-learn').click();
await btn('Başla').click();
for (let i = 0; i < 5; i++) {
  await wait();
  await btn('Çevir').click();
  await wait(100);
  await btn('Sonraki').click();
}
await wait();
assert((await counter()) === '6/20', `5 karttan sonra sayaç 6/20 (${await counter()})`);
const cardBefore = await page.locator('.flip-face.front .flip-term').textContent();

// Uygulama "öldürülür": sayfayı yeniden yükle
await page.goto('about:blank');
await page.goto(url);
await page.waitForFunction(() => window.__kk);
await wait(600);
await shot('today');
const meta = await page.getByTestId('task-new').textContent();
assert(meta.includes('Devam et') && meta.includes('Kaldığın yer'), `Bugün ekranında devam seçeneği (${meta})`);
await page.getByTestId('start-learn').click();
await wait(500);
assert((await counter()) === '6/20', `devamda sayaç 6/20 (${await counter()})`);
const cardAfter = await page.locator('.flip-face.front .flip-term').textContent();
assert(cardBefore === cardAfter, `aynı kart: ${cardBefore} = ${cardAfter}`);

for (let i = 5; i < 20; i++) {
  await wait();
  await btn('Çevir').click();
  await wait(100);
  await btn('Sonraki').click();
}
await page.getByTestId('round-intro').waitFor();
await btn('Başla').click();
await page.getByTestId('choice-question').waitFor();
assert(true, 'mixed: tur 2 çoktan seçmeli');
await wait();
await shot('choice');
// Tur 2: ilk 2 yanlış, gerisi doğru
for (let i = 0; i < 20; i++) {
  await wait();
  const exp = await expected();
  const opts = page.locator('.srs-choice');
  const texts = await opts.allTextContents();
  const idx = texts.findIndex((t) => t.endsWith(exp));
  const pick = i < 2 ? texts.findIndex((t) => !t.endsWith(exp)) : idx;
  await opts.nth(pick).click();
  await wait(150);
  if (i < 2) await btn('Devam').click();
  else await page.waitForTimeout(950); // doğru → kendiliğinden devam
}
await page.getByTestId('round-intro').waitFor();
assert((await title()).includes('Tur 3/3'), `tur 3 tanıtımı (${await title()})`);
await btn('Başla').click();
await page.getByTestId('type-question').waitFor();
assert(true, 'mixed: tur 3 yazma');
for (let i = 0; i < 20; i++) {
  await wait();
  const exp = await expected();
  const ans = exp.split(/[,;]/)[0].trim();
  await page.locator('.srs-type-input').fill(ans);
  await page.keyboard.press('Enter');
  await wait(150);
  if (i === 0) await shot('type-correct');
  await page.keyboard.press('Enter'); // hemen devam
}
await page.getByTestId('summary-list').waitFor();
await shot('summary');
const counts = await page.getByTestId('box-counts').textContent();
assert(counts.includes('1 Gün 2') && counts.includes('1 Hafta 18'), `kontrol turuna göre kutular (${counts})`);
await page.getByTestId('save-session').click();
await page.waitForURL(/#\/$/);
await wait(500);
const db = await page.evaluate(async () => {
  const cards = await window.__kk.db.cards.toArray();
  return { day: cards.filter((c) => c.box === 'day').length, week: cards.filter((c) => c.box === 'week').length, logs: await window.__kk.db.reviews.count(), sessions: await window.__kk.db.sessions.count() };
});
assert(db.day === 2 && db.week === 18 && db.logs === 20 && db.sessions === 0, `veritabanı: ${JSON.stringify(db)}`);
await shot('today-done');
assert(errors.length === 0, `sayfa hatası yok ${errors.join(' | ')}`);
await browser.close();
await server.close();
