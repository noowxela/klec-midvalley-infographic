// Runs every browser check against a production preview and fails (exit 1) if any check fails.
// Usage: npm run check:all            (builds first, then serves dist/ on CHECK_PORT, default 4193)
//        npm run check:all -- --no-build   (reuse the existing dist/)
//        CHECK_PORT=4194 npm run check:all
// Never uses the dev-server ports 5173 / 5180 or 3000 / 4321.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const port = +(process.env.CHECK_PORT || 4193);
if ([5173, 5180, 3000, 4321].includes(port)) { console.error(`CHECK_PORT ${port} is reserved for a dev server; pick another port`); process.exit(2); }
const base = `http://127.0.0.1:${port}/`;
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

if (!process.argv.includes('--no-build')) {
  const b = spawnSync(npm, ['run', 'build'], { stdio: 'inherit' });
  if (b.status !== 0) { console.error('build failed'); process.exit(b.status ?? 1); }
}
if (!existsSync('dist/index.html')) { console.error('dist/index.html is missing: run npm run build'); process.exit(1); }

// refuse to test against someone else's server on that port
try { await fetch(base, { signal: AbortSignal.timeout(1500) }); console.error(`${base} is already in use; set CHECK_PORT to a free port`); process.exit(2); } catch {}

const preview = spawn(npm, ['exec', '--', 'vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
let previewLog = '';
preview.stdout.on('data', (d) => { previewLog += d; });
preview.stderr.on('data', (d) => { previewLog += d; });
const stop = () => { if (!preview.killed) preview.kill('SIGTERM'); };
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });

let up = false;
for (let i = 0; i < 60 && !up; i++) {
  if (preview.exitCode != null) break;
  try { up = (await fetch(base, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
  if (!up) await new Promise((r) => setTimeout(r, 500));
}
if (!up) { console.error(`preview did not start on ${base}\n${previewLog}`); stop(); process.exit(1); }

const checks = [
  ['screenshots', ['scripts/screenshots.mjs', base]],
  ['rail', ['scripts/rail-check.mjs', base]],
  ['bar', ['scripts/bar-check.mjs', base]],
  ['credit', ['scripts/credit-check.mjs', base]],
  ['compass', ['scripts/compass-check.mjs', base]],
  ['orbit', ['scripts/orbit-check.mjs', base]],
  ['assembly', ['scripts/assembly-check.mjs', base]],
  ['mobile', ['scripts/mobile-check.mjs', base]],
  ['trains', ['scripts/trains-check.mjs', base]],
  ['v7', ['scripts/v7-check.mjs', base]],
  ['firstload', ['scripts/firstload.mjs', 'shots-load']],
];
const results = [];
for (const [name, args] of checks) {
  console.log(`\n=== ${name} ===`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, BASE: base } });
  results.push({ name, code: r.status ?? 1, s: ((Date.now() - t0) / 1000).toFixed(0) });
}
stop();

console.log('\n=== check:all summary ===');
for (const r of results) console.log(`${r.code === 0 ? 'PASS' : 'FAIL'}  ${r.name}  (exit ${r.code}, ${r.s} s)`);
const failed = results.filter((r) => r.code !== 0);
console.log(failed.length ? `${failed.length} of ${results.length} checks failed` : `all ${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
