// Phrases only one language has (data/extra/<code>.json): content contract, recorded audio, and the page showing them.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadData, loadAudio, build, readLive, clipSig } from '../scripts/build.mjs';

const data = loadData();
const core = data.phrases;
const it = data.extra.it;

test('Italian has 1000 extra phrases', () => assert.equal(it.phrases.length, 1000));

for (const [code, x] of Object.entries(data.extra)) {
  test(`${code} extras: unique, complete, in a known category`, () => {
    assert.equal(x.lang, code);
    const cats = [...core.categories, ...x.categories].map((c) => c.id);
    assert.equal(new Set(cats).size, cats.length, 'category id used twice');
    const ids = new Set(core.phrases.map((p) => p.id)), en = new Set(core.phrases.map((p) => `${p.en}|${p.ctx || ''}`));
    const text = new Set(Object.values(data.lang[code].phrases).map((e) => e.t.toLowerCase()));
    const roman = data.languages.languages.find((l) => l.code === code).needs_roman;
    for (const p of x.phrases) {
      const k = `${p.en}|${p.ctx || ''}`, t = p.t.toLowerCase();
      assert.match(p.id, /^[a-z0-9_]+$/);
      assert.ok(!p.id.endsWith('_f'), `${p.id}: _f is the female-clip suffix`);
      assert.ok(!ids.has(p.id), `${p.id}: id used twice`);
      assert.ok(!en.has(k), `${p.id}: English used twice`);
      assert.ok(!text.has(t), `${p.id}: "${p.t}" used twice`);
      ids.add(p.id); en.add(k); text.add(t);
      assert.ok(cats.includes(p.cat) && p.sub?.trim() && p.en.trim() && p.t.trim(), `${p.id}: incomplete`);
      if (roman) assert.ok(p.r?.trim(), `${p.id}: missing romanization`);
      assert.ok(!/[<>{}~^]/.test([p.en, p.ctx, p.t, p.tf, p.n].join('')), `${p.id}: markup`);
      assert.notEqual(p.tf, p.t, `${p.id}: female form is the same`);
    }
    for (const c of x.categories) assert.ok(x.phrases.some((p) => p.cat === c.id), `empty category ${c.id}`);
    // A heading prints when sub changes, so a category's groups must be contiguous.
    const runs = x.phrases.filter((p, i) => p.sub !== x.phrases[i - 1]?.sub || p.cat !== x.phrases[i - 1]?.cat).map((p) => `${p.cat}|${p.sub}`);
    assert.equal(new Set(runs).size, runs.length, 'a heading appears twice in a category');
  });
}

test('every extra Italian phrase has a recorded clip in the living version', () => {
  const live = readLive(), voice = data.languages.languages.find((l) => l.code === 'it').kokoro_voice;
  for (const p of it.phrases) for (const [k, t] of [[p.id, p.t], [`${p.id}_f`, p.tf]]) {
    if (t) assert.equal(live.audioSig.it[k], clipSig(voice, t), `${k}: no current clip`);
  }
});

test('extra clips embed from fresh renders, only while the text matches', () => {
  const dir = mkdtempSync(join(tmpdir(), 'extra-')), voice = data.languages.languages.find((l) => l.code === 'it').kokoro_voice;
  mkdirSync(join(dir, 'it'));
  const [a, b] = it.phrases;
  for (const p of [a, b]) writeFileSync(join(dir, `it/${p.id}.mp3`), 'x');
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ [`it/${a.id}.mp3`]: { text: a.t, voice }, [`it/${b.id}.mp3`]: { text: 'old wording', voice } }));
  assert.deepEqual(Object.keys(loadAudio(data, dir, {}).audio.it), [a.id]);
});

// Run the page's own script against a tiny DOM stand-in and look at what it renders.
function openPage(lang, cat) {
  const html = build(data, { audio: {}, sig: {} });
  const els = {}, saved = { 'get_by.lang': lang, 'get_by.cat': cat };
  const el = (id) => (els[id] ??= { id, innerHTML: '', textContent: '', dataset: {}, hidden: false, on: {}, classList: { add() {}, remove() {}, contains: () => false }, addEventListener(t, f) { this.on[t] = f; } });
  el('data').textContent = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const script = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  const document = { getElementById: el, querySelectorAll: () => [], documentElement: {} };
  const localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
  new Function('document', 'localStorage', 'window', 'Audio', 'addEventListener', 'scrollTo', script)(document, localStorage, {}, class {}, () => {}, () => {});
  return { els, pick: (l) => els.langs.on.click({ target: { closest: () => ({ dataset: { l } }) } }) };
}
const count = (s, re) => (s.match(re) || []).length;

test('page: Italian shows the extra categories, headings and phrases; other languages keep the core list', () => {
  const { els, pick } = openPage('it', 'cafe_bar');
  const nCats = core.categories.length + it.categories.length, inCat = it.phrases.filter((p) => p.cat === 'cafe_bar');
  assert.equal(count(els.tiles.innerHTML, /class="tile"/g), nCats);
  assert.equal(count(els.cards.innerHTML, /<article/g), inCat.length);
  assert.equal(count(els.cards.innerHTML, /<h2 class="sub">/g), new Set(inCat.map((p) => p.sub)).size);
  // Switching away while on an Italian-only category lands on a category the new language has.
  pick('es');
  assert.equal(count(els.tiles.innerHTML, /class="tile"/g), core.categories.length);
  assert.equal(els.ctitle.textContent, core.categories[0].name);
  assert.equal(count(els.cards.innerHTML, /<article/g), core.phrases.filter((p) => p.cat === core.categories[0].id).length);
});
