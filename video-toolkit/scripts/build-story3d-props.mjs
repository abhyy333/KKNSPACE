import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const segmentsPath = path.join(root, 'public/audio/story3d-segments.json');
const rawCaptionsPath = path.join(root, 'public/story3d-captions.json');

const segmentsData = JSON.parse(fs.readFileSync(segmentsPath, 'utf8'));
const rawCaptions = JSON.parse(fs.readFileSync(rawCaptionsPath, 'utf8'));

// Preserve Whisper's exact word-level timestamps while normalizing Indonesian ASR proper nouns & sentence casing.
const cleaned = [];
for (let i = 0; i < rawCaptions.length; i++) {
  const cur = { ...rawCaptions[i] };
  const next = rawCaptions[i + 1];

  // Merge "Ini" + "lahping" + "gasela" -> "Inilah" + "Pringgasela"
  if (
    cur.text.trim() === 'Ini' &&
    next &&
    next.text.trim().toLowerCase() === 'lahping' &&
    rawCaptions[i + 2] &&
    rawCaptions[i + 2].text.trim().toLowerCase() === 'gasela'
  ) {
    const t2 = rawCaptions[i + 2];
    const splitMs = next.startMs + Math.round((next.endMs - next.startMs) * 0.45);
    cleaned.push({
      text: ' Inilah',
      startMs: cur.startMs,
      endMs: splitMs,
      timestampMs: Math.round((cur.startMs + splitMs) / 2),
      confidence: cur.confidence,
    });
    cleaned.push({
      text: ' Pringgasela',
      startMs: splitMs,
      endMs: t2.endMs,
      timestampMs: Math.round((splitMs + t2.endMs) / 2),
      confidence: t2.confidence,
    });
    i += 2;
    continue;
  }

  // Merge "pengabdiannya" + "ta" -> "pengabdian" + "nyata"
  if (cur.text.trim() === 'pengabdiannya' && next && next.text.trim() === 'ta') {
    const splitMs = cur.endMs - 140;
    cleaned.push({
      text: ' pengabdian',
      startMs: cur.startMs,
      endMs: splitMs,
      timestampMs: Math.round((cur.startMs + splitMs) / 2),
      confidence: cur.confidence,
    });
    cleaned.push({
      text: ' nyata',
      startMs: splitMs,
      endMs: next.endMs,
      timestampMs: Math.round((splitMs + next.endMs) / 2),
      confidence: next.confidence,
    });
    i += 1;
    continue;
  }

  // Split "KKN" (at 2880ms in hook: "di kaki Gunung Rinjani")
  if (cur.text.trim() === 'KKN' && cur.startMs < 4000) {
    const mid = Math.round((cur.startMs + cur.endMs) / 2);
    cleaned.push({
      text: ' kaki',
      startMs: cur.startMs,
      endMs: mid,
      timestampMs: Math.round((cur.startMs + mid) / 2),
      confidence: cur.confidence,
    });
    cleaned.push({
      text: ' Gunung',
      startMs: mid,
      endMs: cur.endMs,
      timestampMs: Math.round((mid + cur.endMs) / 2),
      confidence: cur.confidence,
    });
    continue;
  }

  const trim = cur.text.trim();
  const map = {
    'Halo,': 'Halo!',
    'yuk': 'Yuk',
    'selatan,': 'Selatan.',
    'resmi': 'Resmi',
    'makar': 'mekar',
    '2011,': '2011.',
    'tujuh': 'Tujuh',
    'dusunya': 'dusunnya',
    'terakh': 'trah',
    'masyarakat,': 'masyarakat.',
    'dari': cur.startMs > 13000 && cur.startMs < 14500 ? 'Dari' : 'dari',
    '-sampai': 'sampai',
    'festival': 'Festival',
    'menantarnya': 'mengantarnya',
    'desar': 'besar',
    'desa': cur.startMs > 19000 ? 'Desa' : 'desa',
    'Nasional,': 'Nasional.',
    'air': cur.startMs > 22000 && cur.startMs < 23000 ? 'Air' : 'air',
    'kramahan': 'keramahan',
    'mahasisual': 'mahasiswa',
    'Brody': 'prodi',
    'mengabdik': 'mengabdi',
    'pringgasela': 'Pringgasela',
    'ikuti': 'Ikuti',
    'SPACE.': 'SPACE!',
  };

  let t = map[trim] ?? trim;
  if (cleaned.length > 0) {
    t = ' ' + t;
  }

  // Clamp "Dan" cleanly to start of S5 team beat so it never bleeds into S4
  let startMs = cur.startMs;
  let endMs = cur.endMs;
  if (trim === 'Dan' && startMs < 29734 && endMs >= 29734) {
    startMs = 29734;
    endMs = Math.max(startMs + 180, endMs);
  }

  cleaned.push({
    ...cur,
    text: t,
    startMs,
    endMs,
    timestampMs: Math.round((startMs + endMs) / 2),
  });
}

// Per aesthetic-rules C1 & outro-group-photo-launch.md: S6 brand launch outro stays caption-free!
// S1-S5 (0..39935ms) display full Whisper word-level captions strictly bounded by shot cuts & sentences.
const storyCaptions = cleaned.filter((c) => c.startMs < 39900);

const baseProps = {
  brandName: 'KKN SPACE',
  identityLine: 'KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027',
  ctaUrl: 'kknspace.vercel.app',
  voiceoverAudio: 'audio/story3d-vo.wav',
  bgmAudio: 'audio/bgm.mp3',
  bgm: true,
  bgmVolume: 0.13,
  totalDurationMs: segmentsData.totalDurationMs,
  tailHoldMs: 1850,
  beats: segmentsData.segments,
  captions: storyCaptions,
  allCaptions: cleaned,
};

fs.writeFileSync(
  path.join(root, 'story3d-props.json'),
  JSON.stringify(baseProps, null, 2),
  'utf8'
);
fs.writeFileSync(
  path.join(root, 'src/story3d/defaultProps.json'),
  JSON.stringify(baseProps, null, 2),
  'utf8'
);
fs.writeFileSync(
  path.join(root, 'story3d-nobgm-props.json'),
  JSON.stringify({ ...baseProps, bgm: false }, null, 2),
  'utf8'
);

console.log(
  `[story3d] Rebuilt props (${storyCaptions.length} S1-S5 captions / ${cleaned.length} total Whisper words, clean sentence casing)`
);
