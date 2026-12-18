// End to end on the main path: build the page from a clean checkout and check it is self-contained and carries all data.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { build, loadData } from '../scripts/build.mjs';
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
  // Rebuild with the clips the live file itself carries, so CI needs no network and no audio branch to check it.
  const live = readFileSync(new URL('../live/Get By.html', import.meta.url), 'utf8');
  const m = live.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(m, 'live file has no data block');
  assert.equal(live, makePublic(build(data, JSON.parse(m[1]).audio)), 'live/Get By.html is stale: rebuild and run snapshot.mjs --live');
});
