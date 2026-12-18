#!/usr/bin/env node
// Builds the self-contained app page: src/app.html with every data file inlined.
//   node scripts/build.mjs [out.html]     (default out/get_by.html, gitignored)
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, lstatSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG = {
  src: 'src/app.html', dataDir: 'data', out: 'out/get_by.html', marker: '/*__DATA__*/',
  audioBranch: 'audio', audioDir: 'audio_clips', // rendered clips live on the audio branch, fetched here (gitignored)
};

const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

export function loadData() {
  const languages = readJson(join(CONFIG.dataDir, 'languages.json'));
  const phrases = readJson(join(CONFIG.dataDir, 'phrases.json'));
  const lang = Object.fromEntries(languages.languages.map((l) => [l.code, readJson(join(CONFIG.dataDir, 'lang', `${l.code}.json`))]));
  return { languages, phrases, lang };
}

// Pull the rendered clips from the audio branch into audioDir. No branch yet = no clips (the page falls back to device speech).
export function fetchAudio(dir = join(ROOT, CONFIG.audioDir)) {
  rmSync(dir, { recursive: true, force: true });
  // Tell "no audio branch yet" apart from "fetch failed": only the first may build without clips.
  const heads = execFileSync('git', ['-C', ROOT, 'ls-remote', '--heads', 'origin', CONFIG.audioBranch], { encoding: 'utf8' });
  if (!heads.trim()) return false;
  execFileSync('git', ['-C', ROOT, 'fetch', '-q', '--depth', '1', 'origin', CONFIG.audioBranch], { stdio: 'pipe' });
  mkdirSync(dir, { recursive: true });
  const tar = execFileSync('git', ['-C', ROOT, 'archive', 'FETCH_HEAD'], { maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  return true;
}

// A clip must be a regular file: never follow a symlink from the audio branch into a local file.
const isPlainFile = (f) => existsSync(f) && lstatSync(f).isFile();

// Base64 clips keyed lang -> phrase id (+ "_f" for female forms). A clip is embedded only if the manifest says it was
// rendered from the phrase's current text with the language's current voice, so an edited phrase never plays stale audio.
export function loadAudio(data, dir = join(ROOT, CONFIG.audioDir)) {
  const mf = join(dir, 'manifest.json');
  if (!existsSync(mf)) return {};
  const manifest = JSON.parse(readFileSync(mf, 'utf8'));
  const out = {};
  for (const l of data.languages.languages) {
    for (const p of data.phrases.phrases) {
      const e = data.lang[l.code].phrases[p.id];
      for (const [suffix, text] of [['', e.t], ['_f', e.tf]]) {
        if (!text) continue;
        const file = `${l.code}/${p.id}${suffix}.mp3`, m = manifest[file];
        if (!m || m.text !== text || m.voice !== (l.kokoro_voice || l.piper_voice) || !isPlainFile(join(dir, file))) continue;
        (out[l.code] ??= {})[p.id + suffix] = readFileSync(join(dir, file)).toString('base64');
      }
    }
  }
  return out;
}

export function build(data = loadData(), audio = loadAudio(data)) {
  data = { ...data, audio };
  const tpl = readFileSync(join(ROOT, CONFIG.src), 'utf8');
  if (!tpl.includes(CONFIG.marker)) throw new Error(`data marker missing from ${CONFIG.src}`);
  // </script> inside JSON would end the tag early; escape every "<".
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return tpl.replace(CONFIG.marker, () => json);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || join(ROOT, CONFIG.out));
  mkdirSync(dirname(out), { recursive: true });
  if (!process.argv.includes('--no-fetch')) console.log(fetchAudio() ? 'audio: fetched' : 'audio: no audio branch yet');
  writeFileSync(out, build());
  console.log(`wrote ${out}`);
}
