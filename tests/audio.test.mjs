// Clip embedding: only clips rendered from a phrase's current text with its language's current voice get in.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAudio, loadData, build, clipSig } from '../scripts/build.mjs';

const data = loadData();
const es = data.languages.languages.find((l) => l.code === 'es');
const t = (id) => data.lang.es.phrases[id];

function fakeAudio(entries) {
  const dir = mkdtempSync(join(tmpdir(), 'audio-'));
  mkdirSync(join(dir, 'es'));
  const manifest = {};
  for (const [file, m, bytes] of entries) {
    manifest[file] = m;
    if (bytes) writeFileSync(join(dir, file), bytes);
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return dir;
}

test('embeds current clips, skips stale text, wrong voice and missing files', () => {
  const dir = fakeAudio([
    ['es/hello.mp3', { text: t('hello').t, voice: es.kokoro_voice }, Buffer.from('ok')],
    ['es/vegetarian_f.mp3', { text: t('vegetarian').tf, voice: es.kokoro_voice }, Buffer.from('f')],
    ['es/goodbye.mp3', { text: 'old wording', voice: es.kokoro_voice }, Buffer.from('stale')],
    ['es/please.mp3', { text: t('please').t, voice: 'em_alex' }, Buffer.from('voice')],
    ['es/yes.mp3', { text: t('yes').t, voice: es.kokoro_voice }, null],
  ]);
  const a = loadAudio(data, dir, {}).audio;
  assert.deepEqual(Object.keys(a.es).sort(), ['hello', 'vegetarian_f']);
  assert.equal(Buffer.from(a.es.hello, 'base64').toString(), 'ok');
});

test('no manifest means no clips, and the page still builds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-'));
  assert.deepEqual(loadAudio(data, dir, {}), { audio: {}, sig: {} });
  assert.ok(build(data, { audio: {}, sig: {} }).includes('"audio":{}'));
});

test('a symlinked clip is never embedded', () => {
  const dir = fakeAudio([['es/hello.mp3', { text: t('hello').t, voice: es.kokoro_voice }, null]]);
  const secret = join(dir, 'secret.txt');
  writeFileSync(secret, 'do not publish');
  symlinkSync(secret, join(dir, 'es/hello.mp3'));
  assert.deepEqual(loadAudio(data, dir, {}).audio, {});
});

test('a Piper language embeds clips matching its piper_voice, not other voices', () => {
  const vi = data.languages.languages.find((l) => l.code === 'vi');
  const dir = mkdtempSync(join(tmpdir(), 'audio-'));
  mkdirSync(join(dir, 'vi'));
  const h = data.lang.vi.phrases.hello.t, y = data.lang.vi.phrases.yes.t;
  writeFileSync(join(dir, 'vi/hello.mp3'), 'ok');
  writeFileSync(join(dir, 'vi/yes.mp3'), 'wrong voice');
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
    'vi/hello.mp3': { text: h, voice: vi.piper_voice },
    'vi/yes.mp3': { text: y, voice: 'some_other_voice' },
  }));
  assert.deepEqual(Object.keys(loadAudio(data, dir, {}).audio.vi), ['hello']);
});

test('clips in the living version are reused only while their text and voice are unchanged', () => {
  const t = data.lang.es.phrases;
  const live = {
    audio: { es: { hello: 'AAA', goodbye: 'BBB' } },
    audioSig: { es: { hello: clipSig(es.kokoro_voice, t.hello.t), goodbye: clipSig(es.kokoro_voice, 'old wording') } },
  };
  const got = loadAudio(data, mkdtempSync(join(tmpdir(), 'none-')), live);
  assert.deepEqual(got.audio.es, { hello: 'AAA' });
  assert.equal(got.sig.es.hello, clipSig(es.kokoro_voice, t.hello.t));
});

test('a fresh render wins over the living version', () => {
  const dir = fakeAudio([['es/hello.mp3', { text: t('hello').t, voice: es.kokoro_voice }, Buffer.from('new')]]);
  const live = { audio: { es: { hello: 'b2xk' } }, audioSig: { es: { hello: clipSig(es.kokoro_voice, t('hello').t) } } };
  assert.equal(Buffer.from(loadAudio(data, dir, live).audio.es.hello, 'base64').toString(), 'new');
});
