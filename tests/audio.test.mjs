// Clip embedding: only clips rendered from a phrase's current text with its language's current voice get in.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAudio, loadData, build } from '../scripts/build.mjs';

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
  const a = loadAudio(data, dir);
  assert.deepEqual(Object.keys(a.es).sort(), ['hello', 'vegetarian_f']);
  assert.equal(Buffer.from(a.es.hello, 'base64').toString(), 'ok');
});

test('no manifest means no clips, and the page still builds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-'));
  assert.deepEqual(loadAudio(data, dir), {});
  assert.ok(build(data, {}).includes('"audio":{}'));
});

test('a symlinked clip is never embedded', () => {
  const dir = fakeAudio([['es/hello.mp3', { text: t('hello').t, voice: es.kokoro_voice }, null]]);
  const secret = join(dir, 'secret.txt');
  writeFileSync(secret, 'do not publish');
  symlinkSync(secret, join(dir, 'es/hello.mp3'));
  assert.deepEqual(loadAudio(data, dir), {});
});
