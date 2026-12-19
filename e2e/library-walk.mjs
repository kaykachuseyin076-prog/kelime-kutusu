// Agent C görsel/işlevsel gezinti: node e2e/library-walk.mjs (cwd = proje kökü)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const projReq = createRequire(new URL('../package.json', import.meta.url));
const { preview } = await import(projReq.resolve('vite'));

const SHOTS = 'e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });
const server = await preview({ build: { outDir: 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.error('SAYFA HATASI:', e.message); });
page.on('console', (m) => m.type() === 'error' && console.error('KONSOL:', m.text()));

const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/${name}.png` }); console.log('📸', name); };
const go = async (r) => { await page.goto(`${url}#${r}`); await page.waitForTimeout(400); };
const check = (cond, msg) => { if (!cond) { console.error('BAŞARISIZ:', msg); process.exitCode = 1; } else console.log('✓', msg); };
const evalDb = (fn, arg) => page.evaluate(fn, arg);

// ---------------- seed
await page.goto(url);
await page.waitForFunction(() => window.__kk);
await go('/decks');
await shot('01-decks-empty');
const seeded = await evalDb(async () => {
  const { repo, db, addSampleDeck } = window.__kk;
  const sample = await addSampleDeck();
  const big = await repo.createDeck('YDS Kelimeleri (600)');
  const rows = [];
  for (let i = 0; i < 600; i++) rows.push({ en: `word number ${i + 1}${i % 7 === 0 ? ' with a rather long phrasal tail to wrap' : ''}`, tr: `kelime ${i + 1}, anlam ${i % 5}`, example: i % 3 ? undefined : `Example sentence ${i}.` });
  await repo.addEntries(big.id, rows);
  // kutulara dağıt
  const now = new Date(Date.now() - 4 * 3600e3);
  const today = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);
  const boxes = ['new', 'day', 'week', 'month', 'learned'];
  await db.cards.where('deckId').equals(big.id).modify((c) => {
    const n = parseInt(c.entryId.slice(-2), 16) % 10;
    const b = n < 4 ? 'new' : boxes[(n % 4) + 1];
    c.box = b;
    c.due = b === 'new' ? null : today + ((n % 3) - 1);
    c.reviews = b === 'new' ? 0 : n;
    c.lapses = n % 3;
    c.lastReviewedDay = b === 'new' ? null : today - 1;
  });
  await db.decks.update(sample.id, { inDaily: false });
  return { sample: sample.id, big: big.id };
});
console.log('seed', seeded);

// ---------------- Setler
await go('/decks');
await shot('02-decks');
await page.click('[data-testid=fab]');
await shot('03-fab-sheet');
await page.click('[data-testid=new-folder]');
await page.fill('#lib-prompt', 'Okul');
await shot('04-new-folder-prompt');
await page.click('form button[type=submit]');
await page.waitForURL(/#\/folder\//);
await page.waitForTimeout(300);
await shot('05-folder-empty');
await page.click('[data-testid=move-in]');
await page.click('.lib-pick-row:has-text("YDS")');
await shot('06-folder-pick');
await page.click('[data-testid=move-in-confirm]');
await page.waitForTimeout(300);
await shot('07-folder-with-deck');
const inFolder = await evalDb(async (id) => (await window.__kk.db.decks.get(id)).folderId, seeded.big);
check(!!inFolder, 'set klasöre taşındı');
await go('/decks');
await shot('08-decks-with-folder');
// klasör yeniden adlandır
await page.click('[data-testid=folder-tile]');
await page.click('[data-testid=folder-menu]');
await page.click('[data-testid=rename-folder]');
await page.fill('#lib-prompt', 'Okul 2026');
await page.click('form button[type=submit]');
await page.waitForTimeout(300);
check((await page.textContent('.screen-header h1')) === 'Okul 2026', 'klasör yeniden adlandırıldı');
// set kartı menüsü → klasörden çıkar
await page.click('.lib-deck .lib-more');
await shot('09-deck-menu-in-folder');
await page.click('text=Klasörden çıkar');
await page.waitForTimeout(300);
const outFolder = await evalDb(async (id) => (await window.__kk.db.decks.get(id)).folderId, seeded.big);
check(outFolder == null, 'set klasörden çıkarıldı');
// MoveDeckSheet ile geri taşı
await go('/decks');
await page.click(`.lib-deck:has-text("YDS") .lib-more`);
await page.click('[data-testid=move-deck]');
await shot('10-move-sheet');
await page.click('.lib-action:has-text("Okul 2026")');
await page.waitForTimeout(300);
check(!!(await evalDb(async (id) => (await window.__kk.db.decks.get(id)).folderId, seeded.big)), 'MoveDeckSheet ile taşındı');
// arama
await page.fill('.lib-search input', 'yds');
await shot('11-decks-search');
await page.fill('.lib-search input', '');

// ---------------- Set sayfası (600 kelime) + performans
const t0 = Date.now();
await go(`/deck/${seeded.big}`);
await page.waitForSelector('[data-testid=word-row]');
const tRender = Date.now() - t0;
const rowsInitial = await page.locator('[data-testid=word-row]').count();
console.log(`600 kelimelik set açılışı: ${tRender} ms (goto dahil), ilk çizilen satır: ${rowsInitial}`);
await shot('12-deck-top');
const perf = await page.evaluate(async () => {
  const body = document.querySelector('.screen-body');
  const t = performance.now();
  let frames = 0; let worst = 0; let last = performance.now();
  for (let i = 0; i < 120; i++) {
    body.scrollTop += 400;
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(); worst = Math.max(worst, now - last); last = now; frames++;
  }
  return { ms: Math.round(performance.now() - t), frames, worstFrame: Math.round(worst), rows: document.querySelectorAll('[data-testid=word-row]').length, scrollH: body.scrollHeight };
});
console.log('kaydırma ölçümü', perf);
check(perf.rows === 600, 'kaydırdıkça 600 satırın hepsi çizildi');
await shot('13-deck-bottom');
await page.evaluate(() => { document.querySelector('.screen-body').scrollTop = 0; });
// kelime listesine in
await page.locator('[data-testid=word-list]').scrollIntoViewIfNeeded();
await page.evaluate(() => { const b = document.querySelector('.screen-body'); b.scrollTop = document.querySelector('.lib-words-title').offsetTop - 60; });
await shot('14-deck-words');
// yıldızla
const firstRow = page.locator('[data-testid=word-row]').first();
const firstId = await firstRow.getAttribute('data-id');
await firstRow.locator('[data-act=star]').click();
await page.waitForTimeout(200);
check(await evalDb(async (id) => (await window.__kk.db.entries.get(id)).starred, firstId), 'yıldız kaydedildi');
// sıralama: en çok yanılınan
await page.click('.lib-sort button:has-text("En çok yanılınan")');
await page.waitForTimeout(200);
await shot('15-deck-sort-mistakes');
await page.click('.lib-sort button:has-text("Set sırası")');
// arama
await page.fill('.lib-search input', 'kelime 42,');
await page.waitForTimeout(200);
check((await page.locator('[data-testid=word-row]').count()) === 1, 'kelime araması tek sonuç');
await page.fill('.lib-search input', '');
// uzun basma / sağ tık menüsü
await page.locator('[data-testid=word-row]').nth(1).click({ button: 'right' });
await shot('16-entry-menu');
await page.click('[data-testid=reset-entry]');
await page.waitForTimeout(200);
await shot('17-reset-confirm');
await page.click('.dialog-actions .btn-danger');
await page.waitForTimeout(200);
// sadece yıldızlılar + yön → mod linki
await page.click('.lib-study-opts .segmented button:has-text("TR → EN")');
await page.click('[data-testid=starred-only]');
await page.click('[data-testid=mode-learn]');
await page.waitForTimeout(200);
check(page.url().includes(`/deck/${seeded.big}/study/learn?dir=tr-en&starred=1`), 'mod bağlantısı sorgu parametreleriyle: ' + page.url().split('#')[1]);
await page.goBack();
await page.waitForTimeout(300);

// kelimeyi düzenle
await go(`/deck/${seeded.big}`);
await page.locator('[data-testid=word-row]').first().locator('.lib-word-text').click();
await page.waitForURL(/entry\//);
await page.waitForTimeout(300);
await shot('18-entry-edit');
await page.fill('[data-testid=entry-en]', 'abandon');
await page.fill('[data-testid=entry-tr]', 'terk etmek, bırakmak');
await page.click('[data-testid=save-word]');
await page.waitForURL(new RegExp(`deck/${seeded.big}$`));
check((await evalDb(async (id) => (await window.__kk.db.entries.get(id)).en, firstId)) === 'abandon', 'kelime düzenlendi ve geri dönüldü');

// kelime ekle
await page.click('[data-testid=add-word]');
await page.waitForURL(/entry\/new/);
await page.fill('[data-testid=entry-en]', 'vazgeçmek');
await page.fill('[data-testid=entry-tr]', 'give up');
await page.click('[data-testid=swap]');
check((await page.inputValue('[data-testid=entry-en]')) === 'give up', 'yer değiştir çalışıyor');
await page.fill('[data-testid=entry-en]', 'word number 5');
await page.waitForTimeout(100);
await shot('19-entry-new-duplicate');
await page.fill('[data-testid=entry-en]', 'give up');
await page.click('[data-testid=save-new-word]');
await page.waitForTimeout(300);
check((await page.inputValue('[data-testid=entry-en]')) === '', 'Kaydet ve yeni ekle formu temizledi');
await page.fill('[data-testid=entry-en]', 'carry on');
await page.fill('[data-testid=entry-tr]', 'devam etmek');
await page.press('[data-testid=entry-tr]', 'Enter');
await page.waitForTimeout(300);
await page.fill('[data-testid=entry-en]', 'look after');
await page.fill('[data-testid=entry-tr]', 'bakmak');
await page.click('[data-testid=save-word]');
await page.waitForURL(new RegExp(`deck/${seeded.big}$`));
check((await evalDb(async (id) => window.__kk.db.entries.where('deckId').equals(id).count(), seeded.big)) === 603, '3 kelime eklendi (603)');
// kartların durumu olan bir kelime
const someBoxed = await evalDb(async (id) => (await window.__kk.db.cards.where('deckId').equals(id).filter((c) => c.box === 'week').first()).entryId, seeded.big);
await go(`/deck/${seeded.big}/entry/${someBoxed}`);
await page.evaluate(() => { const b = document.querySelector('.screen-body'); b.scrollTop = b.scrollHeight; });
await shot('20-entry-cardinfo');

// set düzenle
await go(`/deck/${seeded.sample}/edit`);
await shot('21-deck-edit');
await page.fill('#deck-name', 'Örnek: Phrasal Verbs (düzenlendi)');
await page.selectOption('#deck-folder', { label: 'Okul 2026' });
await page.click('[data-testid=save-deck]');
await page.waitForTimeout(300);
const sampleDeck = await evalDb(async (id) => window.__kk.db.decks.get(id), seeded.sample);
check(sampleDeck.name.endsWith('(düzenlendi)') && !!sampleDeck.folderId, 'set adı ve klasörü kaydedildi');
await go(`/deck/${seeded.sample}`);
await shot('22-sample-deck');

// ---------------- Ayarlar
await go('/settings');
await shot('23-settings');
await page.click('[data-testid=set-daily-new] button[aria-label=Artır]');
await page.click('[data-testid=set-daily-new] button[aria-label=Artır]');
await page.click('[data-testid=set-answer] button:has-text("Yazarak")');
await page.click('[data-testid=set-directions] button:has-text("Sadece EN→TR")');
await page.click('[data-testid=set-maxrev] .toggle');
await page.click('[data-testid=iv-week] button[aria-label=Artır]');
await page.click('[data-testid=set-theme] button:has-text("Koyu")');
await page.waitForTimeout(500);
await page.reload();
await page.waitForTimeout(700);
const st = await evalDb(() => window.__kk.repo.getSettings());
check(st.dailyNewLimit === 30 && st.answerMode === 'type' && st.directions === 'en-tr' && st.maxReviewsPerDay === 100 && st.intervals.week === 8 && st.theme === 'dark', 'ayarlar yeniden yüklemeden sonra kalıcı: ' + JSON.stringify({ d: st.dailyNewLimit, a: st.answerMode, dir: st.directions, m: st.maxReviewsPerDay, w: st.intervals.week, t: st.theme }));
check((await page.textContent('[data-testid=set-daily-new] output')) === '30', 'UI 30 gösteriyor');
check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'koyu tema uygulandı');
await shot('24-settings-dark');
await page.evaluate(() => { document.querySelector('.screen-body').scrollTop = 900; });
await shot('25-settings-dark-mid');
await page.evaluate(() => { const b = document.querySelector('.screen-body'); b.scrollTop = b.scrollHeight; });
await shot('26-settings-dark-bottom');
// hatırlatma (web: toast)
await page.click('.cfg-group:has-text("Hatırlatma") .toggle');
await page.waitForTimeout(300);
await shot('27-reminder-toast');

// koyu temada diğer ekranlar
await go('/decks');
await shot('28-decks-dark');
await go(`/deck/${seeded.big}`);
await shot('29-deck-dark');
await page.evaluate(() => { const b = document.querySelector('.screen-body'); b.scrollTop = document.querySelector('.lib-words-title').offsetTop - 60; });
await shot('30-deck-words-dark');
await go(`/deck/${seeded.big}/entry/${someBoxed}`);
await shot('31-entry-dark');
await go(`/folder/${inFolder}`);
await shot('32-folder-dark');

// ---------------- Yedek
await go('/settings/backup');
await shot('33-backup-dark');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-json]')]);
const backupPath = 'e2e/screenshots/backup.json';
await dl.saveAs(backupPath);
const bj = JSON.parse(readFileSync(backupPath, 'utf8'));
check(bj.app === 'kelime-kutusu' && bj.version === 1 && bj.data.entries.length === 623 && bj.data.cards.length === 1246, `yedek indirildi (${dl.suggestedFilename()}, ${bj.data.entries.length} kelime)`);
await page.waitForTimeout(300);
await shot('34-backup-after-export');
// CSV
const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-csv]')]);
await csvDl.saveAs('e2e/screenshots/all.csv');
const csv = readFileSync('e2e/screenshots/all.csv', 'utf8');
check(csv.split('\r\n').length >= 624, `CSV indirildi (${csvDl.suggestedFilename()})`);

// yerelde değişiklik: örnek seti sil, sonra birleştir
await evalDb(async (id) => window.__kk.repo.deleteDeck(id), seeded.sample);
await page.setInputFiles('[data-testid=import-file]', backupPath);
await page.waitForSelector('[data-testid=restore-options]');
await shot('35-backup-pending');
await page.click('[data-testid=restore-merge]');
await page.waitForSelector('[data-testid=restore-result]');
await shot('36-backup-merged');
check(!!(await evalDb(async (id) => window.__kk.db.decks.get(id), seeded.sample)), 'birleştir: silinen set geri geldi');
check((await evalDb(() => window.__kk.db.entries.count())) === 623, 'birleştir: kelime sayısı 623');
// tümünü değiştir
await evalDb(async () => { const d = await window.__kk.repo.createDeck('Fazladan'); await window.__kk.repo.addEntries(d.id, [{ en: 'x', tr: 'y' }]); });
await page.setInputFiles('[data-testid=import-file]', backupPath);
await page.waitForSelector('[data-testid=restore-options]');
await page.click('[data-testid=restore-replace]');
await page.waitForTimeout(250);
await shot('37-replace-confirm');
await page.click('.dialog-actions .btn-danger');
await page.waitForSelector('[data-testid=restore-result]');
await shot('38-backup-replaced');
check((await evalDb(() => window.__kk.db.decks.count())) === 2, 'tümünü değiştir: yalnızca yedekteki 2 set');
// hatalı dosya
await page.setInputFiles('[data-testid=import-file]', { name: 'bozuk.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"başka"}') });
await page.waitForTimeout(300);
await shot('39-backup-error');

// açık tema ekranları (son kontrol)
await evalDb(() => window.__kk.repo.updateSettings({ theme: 'light' }));
await go('/settings/backup');
await shot('40-backup-light');
await go(`/deck/${seeded.big}/edit`);
await shot('41-deck-edit-light');
await page.click('[data-testid=delete-deck]');
await shot('42-delete-deck-confirm');
await page.click('.dialog-actions .btn-secondary');

await go('/settings');
await page.waitForTimeout(300);
await shot('43-settings-light-top');
await page.evaluate(() => { document.querySelector('.screen-body').scrollTop = 1000; });
await shot('44-settings-light-mid');
await page.evaluate(() => { const b = document.querySelector('.screen-body'); b.scrollTop = b.scrollHeight; });
await shot('45-settings-light-bottom');
await go(`/deck/${seeded.big}/entry/new`);
await shot('46-entry-new-light');
console.log('Sayfa hataları:', errors.length);
await browser.close();
await server.close();
if (errors.length) process.exit(1);
