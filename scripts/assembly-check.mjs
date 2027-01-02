// Opening of 00 Overview: the blocks assemble themselves after the loader. Checks that the site starts empty and fills
// up, that the last frame of the pieces is the same picture as the finished model (no jump at the hand-over), that
// leaving 00 ends the build at once, that a theme change reaches the pieces, and that the opening is skipped on a deep
// link, under prefers-reduced-motion and with ?skipLoader=1. The clock is stepped by hand, so a slow GPU does not matter.
// Screenshots -> shots-assembly/. Usage: node scripts/assembly-check.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots-assembly', { recursive: true });
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal', '--hide-scrollbars'] });
const errors = []; const bad = [];
async function open(name, q, { rm = false, mobile = false } = {}) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, ...(rm ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [])]);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] console.error: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  await page.setViewport(mobile ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1280, height: 720 });
  await page.goto(`${base}?${q}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__mv?.ready === true, { timeout: 60000, polling: 100 });
  // from here on frames are drawn only by adv(seconds since the start of the opening)
  await page.evaluate(() => {
    const w = window.__mv.world; w.renderer.setAnimationLoop(null);
    let clock = 0, t = performance.now(); const draw = w.renderer.render;
    window.adv = (s) => { w.renderer.render = () => {}; while (clock < s - 1e-6) { clock += 0.05; t += 50; if (clock >= s - 1e-6) w.renderer.render = draw; w.frame(t); } w.renderer.render = draw; return w.assemblyState; }; // only the last step is drawn
    window.pixels = () => { w.renderer.render(w.scene, w.camera); const c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(w.renderer.domElement, 0, 0, 480, 270); return x.getImageData(0, 0, 480, 270).data; };
    window.differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 36) n++; return (n * 400) / a.length; }; // % of pixels
  });
  await page.waitForFunction(() => window.__mv?.revealed === true, { timeout: 60000, polling: 100 });
  return page;
}
const shot = (p, name) => p.screenshot({ path: `shots-assembly/${name}.png` });
for (const [name, q, o] of [['light', 'lang=en&theme=light', {}], ['dark', 'lang=zh&theme=dark', {}], ['mobile', 'lang=en&theme=light', { mobile: true }]]) {
  const p = await open(name, q, o);
  const s0 = await p.evaluate(() => window.__mv.world.assemblyState);
  if (!s0 || s0.progress !== 0 || s0.pieces < 500) bad.push(`${name}: opening not ready at reveal (${JSON.stringify(s0)})`);
  for (const t of [1.5, 3, 4.5]) { await p.evaluate((x) => { window.adv(x); }, t); await shot(p, `${name}-${t}s`); }
  const r = await p.evaluate(() => {
    const w = window.__mv.world; window.adv(6.95); const a = window.pixels(); const before = w.assemblyState;
    w.endAssembly(); const b = window.pixels(); return { before, diff: window.differ(a, b), after: w.assemblyState };
  });
  await shot(p, `${name}-end`); console.log(name, JSON.stringify(r));
  if (!r.before || r.after) bad.push(`${name}: wrong state around the hand-over`);
  if (r.diff > 0.5) bad.push(`${name}: ${r.diff.toFixed(2)} % of the picture changes at the hand-over`);
  await p.close();
}
{ // ends by itself; theme change and chapter change half-way
  const p = await open('ends', 'lang=en&theme=light');
  if (await p.evaluate(() => window.adv(8))) bad.push('the opening did not end by itself');
  await p.close();
  const q = await open('interrupt', 'lang=en&theme=light');
  const r = await q.evaluate(() => {
    window.adv(5); const a = window.pixels(); document.getElementById('btn-theme').click(); window.adv(5.05); const b = window.pixels();
    document.querySelector('#chapter-tabs .tab:nth-child(2)').click(); return { themeDiff: window.differ(a, b), after: window.__mv.world.assemblyState };
  });
  console.log('interrupt', JSON.stringify(r));
  if (r.themeDiff < 50) bad.push('theme change did not reach the scene during the opening'); if (r.after) bad.push('leaving 00 did not end the opening');
  await q.close();
}
for (const [name, q, o] of [['deep link', 'chapter=3', {}], ['reduced motion', 'chapter=0', { rm: true }], ['skipLoader', 'skipLoader=1', {}]]) {
  const p = await open(name, q, o); const s = await p.evaluate(() => window.__mv.world.assemblyState); if (s) bad.push(`${name}: the opening should be skipped`); await p.close();
}
await browser.close();
if (errors.length) bad.push(...errors);
console.log(bad.length ? `BAD ${bad.join(' | ')}` : 'assembly OK (empty -> finished model, no jump, ends on chapter change, follows the theme, skipped when it should be)');
process.exit(bad.length ? 1 : 0);
