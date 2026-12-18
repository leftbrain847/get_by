// Content contract: every phrase exists in every language, with romanization where the language needs it.
import { test } from 'node:test';
import assert from 'node:assert';
import { loadData } from '../scripts/build.mjs';

const { languages, phrases, lang } = loadData();
const ids = phrases.phrases.map((p) => p.id);
const cats = new Set(phrases.categories.map((c) => c.id));

test('100 unique phrases, each in a known category', () => {
  assert.equal(ids.length, 100);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of phrases.phrases) {
    assert.ok(cats.has(p.cat), `${p.id}: unknown category ${p.cat}`);
    assert.ok(!/[<>]/.test(p.en + (p.ctx || '')), `${p.id}: markup in English`);
  }
  for (const c of cats) assert.ok(phrases.phrases.some((p) => p.cat === c), `empty category ${c}`);
});

for (const l of languages.languages) {
  test(`${l.code}: every phrase translated, nothing extra`, () => {
    const file = lang[l.code];
    assert.equal(file.lang, l.code);
    const got = Object.keys(file.phrases);
    assert.deepEqual(got.filter((id) => !ids.includes(id)), [], 'ids not in phrases.json');
    for (const id of ids) {
      const e = file.phrases[id];
      assert.ok(e && typeof e.t === 'string' && e.t.trim(), `${l.code}.${id}: missing text`);
      if (l.needs_roman) {
        assert.ok(typeof e.r === 'string' && e.r.trim(), `${l.code}.${id}: missing romanization`);
        if (e.tf) assert.ok(e.rf, `${l.code}.${id}: female form has no romanization`);
      }
      assert.ok(!/[<>]/.test([e.t, e.r, e.tf, e.rf, e.n].join('')), `${l.code}.${id}: markup in text`);
    }
  });
}

test('every language has an engine and a BCP 47 tag', () => {
  for (const l of languages.languages) {
    assert.ok(['device', 'auto'].includes(l.engine || languages.defaults.engine), l.code);
    assert.match(l.bcp47, /^[a-z]{2}-[A-Z]{2}$/);
  }
});

test('speech timing settings exist and the page reads them', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../src/app.html', import.meta.url), 'utf8');
  for (const k of ['speech_timeout_ms', 'after_cancel_ms', 'normal_rate', 'slow_rate', 'slow_clip_rate']) {
    assert.ok(languages.defaults[k] > 0, `defaults.${k} must be a positive number`);
    assert.ok(page.includes(`cfg.${k}`), `src/app.html never reads cfg.${k}`);
  }
});

test('active phrase set names real phrases, and every one has audio-ready text in every language', () => {
  const s = phrases.sets;
  if (!s || !s.active) return;
  const set = s[s.active];
  assert.ok(Array.isArray(set) && set.length > 0, `set ${s.active} missing`);
  for (const id of set) assert.ok(ids.includes(id), `set ${s.active}: unknown phrase ${id}`);
});
