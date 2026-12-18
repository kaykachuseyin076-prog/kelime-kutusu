// Hızlı ekran görüntüsü aracı: node e2e/shot.mjs /decks /settings ...
// Önce `npm run build` gerekir. Görüntüler e2e/screenshots/ altına yazılır.
import { createRequire } from 'node:module';
// Playwright bu ortamda global kurulu (require ile bulunur); projeye eklenmedi.
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/'];
mkdirSync('e2e/screenshots', { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('SAYFA HATASI:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('KONSOL:', m.text()));
for (const r of routes) {
  await page.goto(`${url}#${r}`);
  await page.waitForTimeout(600);
  const name = r.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home';
  await page.screenshot({ path: `e2e/screenshots/${name}.png` });
  console.log('kaydedildi', name);
}
await browser.close();
await server.close();
