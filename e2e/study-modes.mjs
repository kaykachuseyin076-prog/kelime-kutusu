import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { preview } from 'vite';
const S = 'e2e/screenshots';
const errors = [];
const server = await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('CONSOLE: ' + m.text()));
const wait = (ms) => page.waitForTimeout(ms);
const log = (...a) => console.log(...a);
await page.goto(url);
await page.waitForFunction(() => window.__kk);
const deck = await page.evaluate(() => window.__kk.addSampleDeck());
const entries = await page.evaluate(() => window.__kk.db.entries.toArray());
const en2tr = Object.fromEntries(entries.map((e) => [e.en, e.tr]));
const tr2en = Object.fromEntries(entries.map((e) => [e.tr, e.en]));
const go = async (p) => { await page.goto(`${url}#${p}`); await wait(500); };

// ---------- Kartlar (açık tema)
await go(`/deck/${deck.id}/study/flashcards?dir=en-tr`);
await page.getByTestId('fc-card').click(); await wait(550);
await page.screenshot({ path: `${S}/1-fc-flipped-light.png` });
const pos = () => page.getByTestId('fc-pos').textContent();
// fare ile sürükleme (sağa) — yarıda görüntü al
let box = await page.getByTestId('fc-card').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 14, box.y + box.height / 2 + i);
await page.screenshot({ path: `${S}/2-fc-drag.png` });
await page.mouse.up(); await wait(400);
log('after drag right:', await pos());
// küçük sürükleme → geri yaylanmalı, çevirmemeli
box = await page.getByTestId('fc-card').boundingBox();
await page.mouse.move(box.x + 150, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + 180, box.y + 150, { steps: 4 }); await page.mouse.up(); await wait(400);
log('after small drag (same):', await pos(), 'flipped?', await page.locator('.fc-card .flip.flipped').count());
// dokunmatik kaydırma (sola) — pointer olaylarıyla
box = await page.getByTestId('fc-card').boundingBox();
await page.evaluate(({ x, y }) => {
  const el = document.querySelector('[data-testid=fc-card]');
  const ev = (t, cx) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: cx, clientY: y, isPrimary: true }));
  ev('pointerdown', x); for (let i = 1; i <= 8; i++) ev('pointermove', x - i * 25); ev('pointerup', x - 200);
}, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
await wait(400);
log('after touch swipe left:', await pos(), 'pills', await page.locator('.fc-pill').allTextContents());
await page.keyboard.press('Space'); await wait(300);
log('space flipped:', await page.locator('.fc-card .flip.flipped').count());
await page.keyboard.press('ArrowRight'); await wait(350);
await page.getByTestId('fc-undo').click(); await wait(200);
log('after undo:', await pos());
await page.getByTestId('fc-star').click(); await wait(200);
log('starred:', await page.evaluate(() => window.__kk.db.entries.filter((e) => e.starred).count()));
await page.getByTestId('fc-shuffle').click();
for (let i = 0; i < 30 && !(await page.getByTestId('fc-summary').count()); i++) { await page.keyboard.press(i % 3 ? 'ArrowRight' : 'ArrowLeft'); await wait(300); }
await page.screenshot({ path: `${S}/3-fc-summary.png` });
await page.getByTestId('fc-continue').click(); await wait(300);
log('continue with unknown:', await pos());

// ---------- Boş durumlar
await go(`/deck/nope/study/learn`);
log('missing deck:', await page.locator('.empty h3').textContent());
await page.evaluate(async (id) => { const es = await window.__kk.db.entries.where('deckId').equals(id).toArray(); for (const e of es) if (e.starred) await window.__kk.repo.toggleStar(e.id); }, deck.id);
await go(`/deck/${deck.id}/study/write?starred=1`);
log('no stars:', await page.locator('.empty h3').textContent());
await page.getByRole('button', { name: 'Tüm kelimelerle çalış' }).click(); await wait(500);
log('after all-words:', await page.getByTestId('wr-pos').textContent());

// ---------- Koyu tema
await page.evaluate(() => window.__kk.repo.updateSettings({ theme: 'dark' }));

// ---------- Öğren (koyu)
await go(`/deck/${deck.id}/study/learn?dir=en-tr`);
let n = 0, wrongDone = false, almostShot = false, checkpoints = 0;
while (n++ < 200) {
  if (await page.getByTestId('ln-done').count()) break;
  if (await page.getByTestId('ln-checkpoint').count()) { checkpoints++; await page.getByTestId('ln-next-group').click(); await wait(450); continue; }
  const prompt = (await page.locator('.srs-prompt .flip-term').first().textContent()).trim();
  const ans = en2tr[prompt];
  if (await page.getByTestId('choice-question').count()) {
    const opts = page.locator('.srs-choice');
    if (!wrongDone) {
      wrongDone = true;
      const texts = await page.locator('.srs-choice-text').allTextContents();
      await opts.nth(texts.findIndex((t) => t !== ans)).click(); await wait(150);
      await page.getByRole('button', { name: 'Devam' }).click(); await wait(450); continue;
    }
    await page.locator('.srs-choice', { hasText: ans }).first().click(); await wait(1350);
  } else if (await page.getByTestId('type-question').count()) {
    const first = ans.split(/[,;]/)[0].replace(/\(.*?\)/g, '').trim();
    if (!almostShot && first.length >= 6) {
      await page.fill('#srs-type-input', first.slice(0, -2) + first.slice(-1)); await page.keyboard.press('Enter'); await wait(300);
      await page.screenshot({ path: `${S}/4-learn-almost-dark.png` });
      almostShot = true;
      await page.getByRole('button', { name: 'Doğru say' }).click(); await wait(450); continue;
    }
    await page.fill('#srs-type-input', first); await page.keyboard.press('Enter'); await wait(120);
    await page.keyboard.press('Enter'); await wait(450);
  } else { await wait(300); }
}
log('learn loops', n, 'checkpoints', checkpoints, 'done:', await page.getByTestId('ln-done').count(), 'mastered', await page.getByTestId('ln-mastered').count());
await page.screenshot({ path: `${S}/5-learn-done-dark.png` });

// ---------- Yaz (koyu, TR→EN)
await go(`/deck/${deck.id}/study/write?dir=tr-en`);
for (let i = 0; i < 25 && !(await page.getByTestId('wr-summary').count()); i++) {
  const prompt = (await page.locator('.srs-prompt .flip-term').first().textContent()).trim();
  const ans = tr2en[prompt];
  if (i === 0) { await page.fill('#srs-type-input', 'xyz'); await page.keyboard.press('Enter'); await wait(150); await page.keyboard.press('Enter'); }
  else if (i === 1) { await page.getByRole('button', { name: 'Bilmiyorum' }).click(); await wait(150); await page.getByRole('button', { name: 'Devam' }).click(); }
  else if (i === 2) { await page.fill('#srs-type-input', 'qqq'); await page.keyboard.press('Enter'); await wait(150); await page.getByRole('button', { name: /doğru say/i }).click(); }
  else { await page.fill('#srs-type-input', ans.replace('’', "'")); await page.keyboard.press('Enter'); await wait(120); await page.keyboard.press('Enter'); }
  await wait(420);
}
await page.screenshot({ path: `${S}/6-write-summary-dark.png`, fullPage: false });
log('write wrong list:', await page.locator('[data-testid=wr-wrong-list] .st-word').count());
await page.getByTestId('wr-retry').click(); await wait(400);
log('retry pos:', await page.getByTestId('wr-pos').textContent());
await page.screenshot({ path: `${S}/7-write-q-dark.png` });

log('ERRORS:', errors.length ? errors : 'none');
await browser.close(); await server.close();
if (errors.length) process.exit(1);
