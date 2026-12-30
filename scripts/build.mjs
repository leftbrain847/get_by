#!/usr/bin/env node
// Builds the self-contained app page: src/app.html with every data file inlined.
//   node scripts/build.mjs [out.html]     (default out/get_by.html, gitignored)
// Audio: clips come from audio_clips/ (fresh renders) or are reused from live/Get By.html; nothing is fetched.
import { readFileSync, writeFileSync, mkdirSync, existsSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG = {
  src: 'src/app.html', dataDir: 'data', out: 'out/get_by.html', marker: '/*__DATA__*/',
  audioDir: 'audio_clips', // newly rendered clips (gitignored): scripts/render_local.py (Kokoro), scripts/render_piper.py (Piper)
  live: 'live/Get By.html', // the living version is the archive of every clip already recorded
};

const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

export function loadData() {
  const languages = readJson(join(CONFIG.dataDir, 'languages.json'));
  const phrases = readJson(join(CONFIG.dataDir, 'phrases.json'));
  const lang = Object.fromEntries(languages.languages.map((l) => [l.code, readJson(join(CONFIG.dataDir, 'lang', `${l.code}.json`))]));
  // Optional per-language phrases beyond the core list: data/extra/<code>.json.
  const extra = {};
  for (const l of languages.languages) {
    const f = join(CONFIG.dataDir, 'extra', `${l.code}.json`);
    if (existsSync(join(ROOT, f))) extra[l.code] = readJson(f);
  }
  return { languages, phrases, lang, extra };
}

// Signature of what a clip says and in which voice: a clip is reused only while both are unchanged.
export const clipSig = (voice, text) => createHash('sha1').update(`${voice}|${text}`).digest('hex').slice(0, 10);

// The data block of the committed living version ({} if there is none yet).
export function readLive(path = join(ROOT, CONFIG.live)) {
  if (!existsSync(path)) return {};
  const m = readFileSync(path, 'utf8').match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]) : {};
}

// A clip must be a regular file: never follow a symlink out of audio_clips/ into another local file.
const isPlainFile = (f) => existsSync(f) && lstatSync(f).isFile();

// Clips keyed lang -> phrase id (+ "_f" for female forms), plus their signatures. For each phrase a newly rendered clip
// in audioDir wins if its manifest text and voice match the phrase; otherwise the clip already in the living version is
// reused if its signature still matches. An edited phrase or a changed voice never plays stale audio: it has no clip
// until it is rendered again.
export function loadAudio(data, dir = join(ROOT, CONFIG.audioDir), live = readLive()) {
  const mf = join(dir, 'manifest.json');
  const manifest = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : {};
  const audio = {}, sig = {};
  for (const l of data.languages.languages) {
    const voice = l.kokoro_voice || l.piper_voice;
    if (!voice) continue;
    const entries = [...data.phrases.phrases.map((p) => [p.id, data.lang[l.code].phrases[p.id]]),
      ...(data.extra?.[l.code]?.phrases ?? []).map((p) => [p.id, p])];
    for (const [id, e] of entries) {
      for (const [suffix, text] of [['', e.t], ['_f', e.tf]]) {
        if (!text) continue;
        const key = id + suffix, file = `${l.code}/${key}.mp3`, m = manifest[file], s = clipSig(voice, text);
        let b64 = null;
        if (m && m.text === text && m.voice === voice && isPlainFile(join(dir, file))) b64 = readFileSync(join(dir, file)).toString('base64');
        else if (live.audioSig?.[l.code]?.[key] === s && live.audio?.[l.code]?.[key]) b64 = live.audio[l.code][key];
        if (!b64) continue;
        (audio[l.code] ??= {})[key] = b64;
        (sig[l.code] ??= {})[key] = s;
      }
    }
  }
  return { audio, sig };
}

export function build(data = loadData(), clips = loadAudio(data)) {
  data = { ...data, audio: clips.audio, audioSig: clips.sig };
  const tpl = readFileSync(join(ROOT, CONFIG.src), 'utf8');
  if (!tpl.includes(CONFIG.marker)) throw new Error(`data marker missing from ${CONFIG.src}`);
  // </script> inside JSON would end the tag early; escape every "<".
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return tpl.replace(CONFIG.marker, () => json);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || join(ROOT, CONFIG.out));
  mkdirSync(dirname(out), { recursive: true });
  const html = build();
  writeFileSync(out, html);
  const d = JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  console.log('clips:', Object.entries(d.audio).map(([k, v]) => `${k} ${Object.keys(v).length}`).join(', '));
  console.log(`wrote ${out}`);
}
