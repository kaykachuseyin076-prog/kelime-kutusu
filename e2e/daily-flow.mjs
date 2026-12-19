// Agent A görsel/uçtan uca kontrol: tam yeni kart oturumu + tekrar oturumu (Pixel 7).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const { preview } = require('vite');

const OUT = process.env.OUT_DIR || 'dist';
const SHOTS = process.env.SHOT_DIR || 'e2e/screenshots';
const SCHEME = process.env.SCHEME || 'light';
mkdirSync(SHOTS, { recursive: true });

const server = await preview({ build: { outDir: OUT }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, colorScheme: SCHEME });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.error('SAYFA HATASI:', e.message); });
page.on('console', (m) => m.type() === 'error' && (errors.push(m.text()), console.error('KONSOL:', m.text())));

let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(250);
  const file = `${SHOTS}/${SCHEME}-${String(++n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('📸', file);
};
const btn = (name) => page.getByRole('button', { name, exact: true });
const wait = (ms = 330) => page.waitForTimeout(ms);
const counter = async () => (await page.getByTestId('session-counter').textContent().catch(() => '')) ?? '';
const title = async () => (await page.locator('.screen-header h1').textContent()) ?? '';

await page.goto(url);
await page.waitForFunction(() => window.__kk);
await wait(400);
await shot('welcome');

// Örnek set
await btn('Örnek set ekle').click();
await page.getByTestId('task-new').waitFor();
await shot('today-new');

// ---- Yeni kart oturumu ----
await page.getByTestId('start-learn').click();
await page.getByTestId('round-intro').waitFor();
await shot('learn-intro');
await btn('Başla').click();
await wait();
await shot('learn-r1-front');
// Tur 1: çevir → sonraki
for (let i = 0; i < 20; i++) {
  await wait();
  await btn('Çevir').click();
  if (i === 0) await shot('learn-r1-back');
  await wait(120);
  await btn('Sonraki').click();
}
await page.getByTestId('round-intro').waitFor();
await shot('learn-r2-intro');
await btn('Başla').click();
// Tur 2: ilk 6 yanlış
for (let i = 0; i < 20; i++) {
  await wait();
  await btn('Cevabı göster').click();
  if (i === 0) await shot('learn-r2-graded');
  await wait(120);
  await btn(i < 6 ? 'Bilemedim' : 'Bildim').click();
}
await page.getByTestId('round-intro').waitFor();
console.log('tur 3 başlığı:', await title());
await btn('Başla').click();
// Tur 3: 3 yanlış → ezber
for (let i = 0; i < 20; i++) {
  await wait();
  await btn('Cevabı göster').click();
  await wait(120);
  await btn(i % 7 === 0 ? 'Bilemedim' : 'Bildim').click();
}
await page.getByTestId('round-intro').waitFor();
await shot('learn-memorize-intro');
await btn('Başla').click();
// Ezber: ilkini bir kez yanlış, sonra hepsi doğru
let guard = 0;
let first = true;
while ((await title()).includes('Ezber') && guard++ < 20) {
  await wait();
  if (guard === 1) await shot('learn-memorize');
  await btn('Cevabı göster').click();
  await wait(120);
  await btn(first ? 'Bilemedim' : 'Bildim').click();
  first = false;
}
await page.getByTestId('summary-list').waitFor();
await shot('learn-summary');
// Kutu değiştir: ilk satırın etiketine dokun (gün ↔ hafta), ikinci satırda menüden Öğrenildi
const rows = page.getByTestId('summary-row');
const chip0 = rows.nth(0).locator('.srs-boxchip');
const before0 = await chip0.textContent();
await chip0.click();
const after0 = await chip0.textContent();
console.log('etiket dokunuşu:', before0, '→', after0);
await rows.nth(1).getByRole('button', { name: 'Diğer kutular' }).click();
await page.locator('.srs-picker').waitFor();
await shot('learn-picker');
await page.locator('.srs-picker-opt', { hasText: 'Öğrenildi' }).click();
// Uzun basma (bağlam menüsü) üçüncü satır
await rows.nth(2).locator('.srs-boxchip').dispatchEvent('contextmenu');
await page.locator('.srs-picker').waitFor();
await page.locator('.srs-picker-opt', { hasText: '1 Ay' }).click();
await shot('learn-summary-edited');
const countsText = await page.getByTestId('box-counts').textContent();
console.log('özet sayıları:', countsText);
await page.getByTestId('save-session').click();
await page.waitForURL(/#\/$/);
await wait(500);
await shot('today-after-learn');

const stateAfterLearn = await page.evaluate(async () => {
  const cards = await window.__kk.db.cards.toArray();
  const by = {};
  for (const c of cards) by[c.box] = (by[c.box] || 0) + 1;
  return { by, logs: await window.__kk.db.reviews.count(), sessions: await window.__kk.db.sessions.count() };
});
console.log('öğrenme sonrası:', JSON.stringify(stateAfterLearn));

// ---- Tekrar oturumu: 8 kartın vadesini bugüne çek ----
await page.evaluate(async () => {
  const cards = (await window.__kk.db.cards.toArray()).filter((c) => c.box !== 'new').slice(0, 8);
  for (const c of cards) await window.__kk.db.cards.update(c.id, { due: 1, lastReviewedDay: 0 });
});
await wait(500);
await shot('today-reviews');
await page.getByTestId('start-review').click();
await wait();
await shot('review-q');
for (let i = 0; i < 8; i++) {
  await wait();
  await btn('Cevabı göster').click();
  await wait(120);
  await btn(i < 2 ? 'Bilemedim' : 'Bildim').click();
}
await page.getByTestId('round-intro').waitFor();
await shot('review-reask-intro');
await btn('Başla').click();
guard = 0;
while ((await title()).includes('Yanlış') && guard++ < 10) {
  await wait();
  await btn('Cevabı göster').click();
  await wait(120);
  await btn('Bildim').click();
}
await page.getByTestId('summary-list').waitFor();
await shot('review-summary');
await page.getByTestId('summary-row').nth(0).locator('.srs-boxchip').click();
await shot('review-summary-edited');
await page.getByTestId('save-session').click();
await page.waitForURL(/#\/$/);
await wait(500);
await shot('today-after-review');

// ---- Çoktan seçmeli ve yazma biçimleri ----
await page.evaluate(async () => {
  await window.__kk.repo.updateSettings({ answerMode: 'choice' });
  const cards = (await window.__kk.db.cards.toArray()).filter((c) => c.box !== 'new').slice(8, 11);
  for (const c of cards) await window.__kk.db.cards.update(c.id, { due: 1, lastReviewedDay: 0 });
});
await wait(400);
await page.getByTestId('start-review').click();
await page.getByTestId('choice-question').waitFor();
await wait();
await shot('choice-q');
// Yanlış şıkkı seç (doğru olmayan ilk şık)
const right = await page.evaluate(() => document.querySelector('.srs-prompt .flip-term')?.textContent);
console.log('soru:', right);
await page.locator('.srs-choice').nth(0).click();
await wait(200);
await shot('choice-feedback');
const fbBtn = btn('Devam');
if (await fbBtn.isVisible()) await fbBtn.click();
await wait(1200);
// Kalanlar için doğru şıkkı bulmak zor; sırayla ilk şık + Devam
for (let i = 0; i < 6; i++) {
  if (!(await page.getByTestId('choice-question').isVisible().catch(() => false))) break;
  await wait();
  await page.locator('.srs-choice').nth(0).click();
  await wait(150);
  if (await btn('Devam').isVisible().catch(() => false)) await btn('Devam').click().catch(() => {});
  await wait(1000);
}
console.log('çoktan seçmeli sonrası başlık:', await title());
// Oturumdan çık (onay)
await page.getByRole('button', { name: 'Kapat' }).click();
await page.locator('.sheet').waitFor();
await shot('close-confirm');
await btn('Çık').click();
await page.waitForURL(/#\/$/);
await wait(400);
await shot('today-resume');

// Yazma biçimi: kayıtlı oturumu silip yeni başlat
await page.evaluate(async () => {
  await window.__kk.repo.updateSettings({ answerMode: 'type' });
  await window.__kk.db.sessions.clear();
});
await wait(300);
await page.getByTestId('start-review').click();
await page.getByTestId('type-question').waitFor();
await wait();
await shot('type-q');
const exp = await page.evaluate(async () => {
  const st = (await window.__kk.db.sessions.get('review')).state;
  const id = st.queue[st.index];
  const card = await window.__kk.db.cards.get(id);
  const e = await window.__kk.db.entries.get(card.entryId);
  return card.dir === 'en-tr' ? e.tr : e.en;
});
console.log('beklenen:', exp);
await page.locator('.srs-type-input').fill('yanlis cevap');
await page.keyboard.press('Enter');
await wait(200);
await shot('type-wrong');
await page.keyboard.press('Enter');
await wait();
const exp2 = await page.evaluate(async () => {
  const st = (await window.__kk.db.sessions.get('review')).state;
  const id = st.queue[st.index];
  const card = await window.__kk.db.cards.get(id);
  const e = await window.__kk.db.entries.get(card.entryId);
  return card.dir === 'en-tr' ? e.tr : e.en;
});
await page.locator('.srs-type-input').fill(exp2.split(/[,;]/)[0].replace(/\(.*?\)/g, '').trim());
await page.keyboard.press('Enter');
await wait(150);
await shot('type-correct');
await wait(1400);
console.log('yazma sonrası başlık:', await title(), await counter());

// Koyu tema hızlı bakış için Bugün ekranı
await page.goto(`${url}#/`);
await wait(500);
await shot('today-final');

console.log('HATALAR:', errors.length ? errors : 'yok');
await browser.close();
await server.close();
if (errors.length) process.exit(1);
