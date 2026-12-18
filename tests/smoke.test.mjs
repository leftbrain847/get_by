// End to end on the main path: build the page from a clean checkout and check it is self-contained and carries all data.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { build, loadData, loadAudio } from '../scripts/build.mjs';
import { makePublic } from '../scripts/snapshot.mjs';

const html = build();
const data = loadData();

test('builds one self-contained page with every language inlined', () => {
  assert.ok(!html.includes('/*__DATA__*/'), 'data not inlined');
  const m = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(m, 'data block missing');
  const d = JSON.parse(m[1]);
  assert.equal(d.languages.languages.length, data.languages.languages.length);
  for (const l of d.languages.languages) assert.equal(Object.keys(d.lang[l.code].phrases).length, 100);
});

test('loads nothing from another host', () => {
  assert.ok(!/<(script|link|img|iframe|source|audio|video)[^>]+(src|href)=["']?(https?:)?\/\//i.test(html), 'external resource');
  assert.ok(!/url\(\s*["']?(https?:)?\/\//i.test(html), 'external CSS url()');
  assert.ok(!/fetch\(|XMLHttpRequest/.test(html), 'network call');
  assert.ok(!/fonts\.googleapis|@import/i.test(html), 'external font');
});

test('committed living version matches the current build', () => {
  // Rebuild with only the clips the live file itself carries (no fresh renders), so CI needs no audio files.
  const live = readFileSync(new URL('../live/Get By.html', import.meta.url), 'utf8');
  assert.equal(live, makePublic(build(data, loadAudio(data, '/nonexistent'))), 'live/Get By.html is stale: rebuild and run snapshot.mjs --live');
});
