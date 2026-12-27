import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const manifestPath = path.join(cwd, 'public', 'audio', 'explainer-segments.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

/**
 * Split an Indonesian sentence cleanly at clause punctuation / word boundaries
 * into cues of at most 2 lines with <= 42 characters per line, never clipping words.
 */
function splitIntoTwoLineCues(text, maxLineChars = 42, maxLines = 2) {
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

  // Split at sentence / ellipsis boundaries first so intro words ("Nah,", "Akhirnya,", "Tenang,", "Yuk,") never orphan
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
    // Only split inside a sentence at commas if the sentence exceeds 2 lines
    const clauses = sentence
      .split(/(?<=,)\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const sentenceCues = [];
    for (const clause of clauses) {
      const prev = sentenceCues[sentenceCues.length - 1];
      if (prev) {
        const combined = wrapLines(`${prev.join(' ')} ${clause}`);
        if (combined.length <= maxLines) {
          sentenceCues[sentenceCues.length - 1] = combined;
          continue;
        }
      }
      const cLines = wrapLines(clause);
      for (let i = 0; i < cLines.length; i += maxLines) {
        sentenceCues.push(cLines.slice(i, i + maxLines));
      }
    }
    cues.push(...sentenceCues);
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
  const cues = splitIntoTwoLineCues(seg.text, 42, 2);
  const weights = cues.map((lines) => Math.max(6, lines.join(' ').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const spokenSpan = Math.max(1000, seg.spokenEndMs - seg.startMs);

  let cursor = seg.startMs;
  for (let i = 0; i < cues.length; i += 1) {
    const share = Math.round((weights[i] / totalWeight) * spokenSpan);
    const startMs = cursor;
    const endMs = i === cues.length - 1 ? seg.spokenEndMs : Math.min(seg.spokenEndMs - 80, cursor + share - 60);
    captions.push({
      startMs,
      endMs: Math.max(startMs + 950, endMs),
      lines: cues[i],
    });
    cursor += share;
  }
}

// Enforce strictly non-overlapping cue end times so each cue clears before the next starts
for (let i = 0; i < captions.length - 1; i += 1) {
  if (captions[i].endMs >= captions[i + 1].startMs) {
    captions[i].endMs = Math.max(captions[i].startMs + 400, captions[i + 1].startMs - 50);
  }
}

const props = {
  brandName: 'KKN SPACE',
  identityLine: 'KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027',
  ctaUrl: 'kknspace.vercel.app',
  voiceoverAudio: 'audio/explainer-vo.wav',
  bgmAudio: 'audio/bgm.mp3',
  sfxAudio: 'audio/sfx-pop.wav',
  bgmVolume: 0.08,
  totalDurationMs: manifest.totalDurationMs,
  tailHoldMs: 900,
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

fs.writeFileSync(path.join(cwd, 'explainer-props.json'), JSON.stringify(props, null, 2), 'utf-8');

fs.mkdirSync(path.join(cwd, 'out'), { recursive: true });
const vttLines = ['WEBVTT', ''];
captions.forEach((c, idx) => {
  vttLines.push(String(idx + 1));
  vttLines.push(`${formatVttTime(c.startMs)} --> ${formatVttTime(c.endMs)}`);
  vttLines.push(...c.lines);
  vttLines.push('');
});
fs.writeFileSync(path.join(cwd, 'out', 'KKNSpace-Explainer-16x9.vtt'), vttLines.join('\n'), 'utf-8');

const maxLineLen = Math.max(...captions.flatMap((c) => c.lines.map((l) => l.length)));
console.log(
  `Wrote explainer-props.json (${manifest.segments.length} beats, ${captions.length} cues, maxLineLen=${maxLineLen}, totalMs=${manifest.totalDurationMs}).`
);
