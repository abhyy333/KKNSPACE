import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const cliArgs = process.argv.slice(2);
const argVal = (flag, fallback) =>
  cliArgs.find((a) => a.startsWith(`${flag}=`))?.slice(flag.length + 1) || fallback;

const manifestRel = argVal('--manifest', 'public/audio/reels-public-segments.json');
const audioRel = argVal('--audio', 'audio/reels-public-vo.wav');
const bgmRel = argVal('--bgm', 'audio/bgm.mp3');
const bgmVol = Number.parseFloat(argVal('--bgm-vol', '0.10'));
const propsOutRel = argVal('--props', 'reels-public-props.json');
const vttOutRel = argVal('--vtt', 'out/KKNSpace-PublicReels-9x16.vtt');
const tailHoldMs = Number.parseInt(argVal('--tail-ms', '900'), 10);

const manifestPath = path.resolve(cwd, manifestRel);
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

function splitIntoTwoLineCues(text, maxLineChars = 36, maxLines = 2) {
  const NO_END_WORDS = new Set(['di', 'ke', 'dari', 'dan', 'yang', 'untuk', 'dengan', 'pada', 'atau']);

  function wrapLines(str) {
    const words = str.split(/\s+/);
    const lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxLineChars) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);

    for (let i = 0; i < lines.length - 1; i += 1) {
      const parts = lines[i].split(' ');
      const last = parts[parts.length - 1]?.toLowerCase();
      if (parts.length > 2 && last && NO_END_WORDS.has(last)) {
        const moved = parts.pop();
        const nextCandidate = `${moved} ${lines[i + 1]}`;
        if (nextCandidate.length <= maxLineChars) {
          lines[i] = parts.join(' ');
          lines[i + 1] = nextCandidate;
        }
      }
    }
    return lines;
  }

  const sentences = text
    .split(/(?<=\.\.\.|[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cues = [];
  for (const sentence of sentences) {
    const lines = wrapLines(sentence);
    if (lines.length <= maxLines) {
      cues.push(lines);
      continue;
    }
    // Split cleanly at comma if both halves are substantial (>=18 chars), otherwise split words evenly in half
    const commaIdx = sentence.indexOf(', ');
    if (commaIdx > 16 && sentence.length - commaIdx > 18) {
      const left = sentence.slice(0, commaIdx + 1).trim();
      const right = sentence.slice(commaIdx + 2).trim();
      cues.push(wrapLines(left).slice(0, maxLines));
      cues.push(wrapLines(right).slice(0, maxLines));
      continue;
    }
    const words = sentence.split(/\s+/);
    const mid = Math.ceil(words.length / 2);
    const firstHalf = words.slice(0, mid).join(' ');
    const secondHalf = words.slice(mid).join(' ');
    cues.push(wrapLines(firstHalf).slice(0, maxLines));
    cues.push(wrapLines(secondHalf).slice(0, maxLines));
  }
  return cues;
}

function formatVttTime(ms) {
  const totalSec = Math.max(0, ms) / 1000;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.round((totalSec - Math.floor(totalSec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

const captions = [];
for (const seg of manifest.segments) {
  const cues = splitIntoTwoLineCues(seg.text, 36, 2);
  const weights = cues.map((lines) => Math.max(6, lines.join(' ').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const spokenSpan = Math.max(1000, seg.spokenEndMs - seg.startMs);

  let cursor = seg.startMs;
  for (let i = 0; i < cues.length; i += 1) {
    const share = Math.round((weights[i] / totalWeight) * spokenSpan);
    const startMs = cursor;
    const endMs =
      i === cues.length - 1
        ? seg.spokenEndMs
        : Math.min(seg.spokenEndMs - 70, cursor + share - 50);
    captions.push({
      startMs,
      endMs: Math.max(startMs + 850, endMs),
      lines: cues[i],
    });
    cursor += share;
  }
}

for (let i = 0; i < captions.length - 1; i += 1) {
  if (captions[i].endMs >= captions[i + 1].startMs) {
    captions[i].endMs = Math.max(captions[i].startMs + 400, captions[i + 1].startMs - 50);
  }
}

const props = {
  brandName: 'KKN SPACE',
  identityLine: 'KKN Universitas Mataram · Pringgasela Selatan 2026–2027',
  ctaUrl: 'kknspace.vercel.app',
  voiceoverAudio: audioRel,
  bgmAudio: bgmRel,
  sfxAudio: 'audio/sfx-pop.wav',
  bgmVolume: Number.isFinite(bgmVol) ? bgmVol : 0.1,
  totalDurationMs: manifest.totalDurationMs,
  tailHoldMs,
  beats: manifest.segments.map((s) => ({
    id: s.id,
    text: s.text,
    startMs: s.startMs,
    spokenEndMs: s.spokenEndMs,
    endMs: s.endMs,
    durationMs: s.durationMs,
  })),
  captions,
};

fs.writeFileSync(path.resolve(cwd, propsOutRel), JSON.stringify(props, null, 2), 'utf-8');

const vttAbs = path.resolve(cwd, vttOutRel);
fs.mkdirSync(path.dirname(vttAbs), { recursive: true });
const vttLines = ['WEBVTT', ''];
captions.forEach((c, idx) => {
  vttLines.push(String(idx + 1));
  vttLines.push(`${formatVttTime(c.startMs)} --> ${formatVttTime(c.endMs)}`);
  vttLines.push(...c.lines);
  vttLines.push('');
});
fs.writeFileSync(vttAbs, vttLines.join('\n'), 'utf-8');

const maxLineLen = Math.max(...captions.flatMap((c) => c.lines.map((l) => l.length)));
console.log(
  `Wrote ${propsOutRel} (${manifest.segments.length} beats, ${captions.length} cues, maxLineLen=${maxLineLen}, totalMs=${manifest.totalDurationMs}).`
);
