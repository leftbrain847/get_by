#!/usr/bin/env node
// Builds the self-contained app page: src/app.html with every data file inlined.
//   node scripts/build.mjs [out.html]     (default out/get_by.html, gitignored)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG = { src: 'src/app.html', dataDir: 'data', out: 'out/get_by.html', marker: '/*__DATA__*/' };

const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

export function loadData() {
  const languages = readJson(join(CONFIG.dataDir, 'languages.json'));
  const phrases = readJson(join(CONFIG.dataDir, 'phrases.json'));
  const lang = Object.fromEntries(languages.languages.map((l) => [l.code, readJson(join(CONFIG.dataDir, 'lang', `${l.code}.json`))]));
  return { languages, phrases, lang };
}

export function build(data = loadData()) {
  const tpl = readFileSync(join(ROOT, CONFIG.src), 'utf8');
  if (!tpl.includes(CONFIG.marker)) throw new Error(`data marker missing from ${CONFIG.src}`);
  // </script> inside JSON would end the tag early; escape every "<".
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return tpl.replace(CONFIG.marker, () => json);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || join(ROOT, CONFIG.out));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, build());
  console.log(`wrote ${out}`);
}
