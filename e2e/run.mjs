// Uçtan uca testleri sırayla çalıştırır: `npm run e2e` (önce web derlemesi yapılır).
// Her senaryo Pixel 7 ekranında gerçek tıklamalarla uygulamayı gezer; sayfa hatası olursa başarısız sayılır.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const only = process.argv.slice(2);
const build = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const scripts = readdirSync('e2e')
  .filter((f) => f.endsWith('.mjs') && !['run.mjs', 'shot.mjs'].includes(f))
  .filter((f) => !only.length || only.some((o) => f.includes(o)))
  .sort();

const failed = [];
for (const s of scripts) {
  console.log(`\n▶ ${s}`);
  const r = spawnSync('node', [`e2e/${s}`], { stdio: ['ignore', 'ignore', 'inherit'], timeout: 10 * 60_000 });
  if (r.status === 0) console.log(`✓ ${s}`);
  else { console.log(`✗ ${s} (çıkış kodu ${r.status})`); failed.push(s); }
}
console.log(failed.length ? `\nBAŞARISIZ: ${failed.join(', ')}` : `\nTüm senaryolar geçti (${scripts.length}).`);
process.exit(failed.length ? 1 : 0);
