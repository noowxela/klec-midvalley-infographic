// Consistency check for the agent-facing docs and UI strings. No dependencies.
// Usage: npm run docs:check   (exit 1 on any problem)
//  1. relative links in tracked live .md files (archive/ excluded: it is a historical snapshot) point at files that exist
//  2. mentions of docs/height-sources.md resolve (the file lives in map-assets/, at docs/ or areas/klec-midvalley/)
//  3. no live doc states a Node version below package.json engines.node
//  4. the chapter-number mapping table ("v14–v15 | before v14") appears only once
//  5. src/i18n/*.ts: a path written in UI text exists in the repo
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const problems = [];
const bad = (file, line, msg) => problems.push(`${file}:${line}: ${msg}`);
const tracked = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
const liveDocs = tracked.filter((f) => f.endsWith('.md') && !f.startsWith('archive/') && !f.startsWith('map-assets/'));
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

// 1. relative markdown links
for (const f of liveDocs) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const path = normalize(join(dirname(f), decodeURIComponent(target.split('#')[0])));
    if (!existsSync(path)) bad(f, lineOf(text, m.index), `link target does not exist: ${target}`);
  }
}

// 2. height-sources references in live docs
const heightCandidates = ['docs/height-sources.md', 'map-assets/docs/height-sources.md', 'map-assets/areas/klec-midvalley/height-sources.md'];
for (const f of liveDocs) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/[\w./-]*height-sources\.md/g)) {
    const ref = m[0];
    const rel = normalize(join(dirname(f), ref));
    const resolved = existsSync(rel) || existsSync(ref) || heightCandidates.some((c) => c.endsWith(ref.replace(/^(\.\.\/)+/, '')) && existsSync(c));
    if (!resolved) bad(f, lineOf(text, m.index), `references ${ref}, which is not in this repo or in map-assets/`);
  }
}

// 3. Node version in live docs vs engines.node
const engines = JSON.parse(readFileSync('package.json', 'utf8')).engines?.node ?? '';
const minNode = +(engines.match(/(\d+)/)?.[1] ?? 0);
for (const f of liveDocs) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/Node(?:\.js)?\s+(\d+)/g)) {
    if (+m[1] < minNode) bad(f, lineOf(text, m.index), `says "${m[0]}" but package.json engines.node is ${engines}`);
  }
}

// 4. chapter mapping table only once
const tables = [];
for (const f of liveDocs) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/^\|[^\n]*v14–v15[^\n]*before v14[^\n]*\|$/gm)) tables.push(`${f}:${lineOf(text, m.index)}`);
}
if (tables.length > 1) problems.push(`chapter-number mapping table appears ${tables.length} times (${tables.join(', ')}); keep it only in README.md`);

// 5. paths written in UI strings
for (const f of tracked.filter((f) => /^src\/i18n\/(en|zh|ms)\.ts$/.test(f))) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\b((?:docs|map-assets|src|scripts)\/[\w./-]+\.(?:md|json|ts|mjs))/g)) {
    if (!existsSync(m[1])) bad(f, lineOf(text, m.index), `UI text mentions ${m[1]}, which does not exist`);
  }
}

if (problems.length) {
  console.log(`docs-check: ${problems.length} problem(s)\n` + problems.map((p) => `  ✗ ${p}`).join('\n'));
  process.exit(1);
}
console.log(`docs-check OK (${liveDocs.length} live docs: links resolve, Node version matches engines.node ${engines}, chapter table once, UI paths exist)`);
