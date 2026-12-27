import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const totalDurationMs = 33228;
const tailHoldMs = 1100;

const beats = [
  {
    id: 'hook',
    text: 'Eh, KKN di Pringgasela Selatan tuh ngapain aja sih? Intip portalnya yuk!',
    startMs: 0,
    spokenEndMs: 5350,
    endMs: 5650,
    durationMs: 5650,
  },
  {
    id: 'village',
    text: 'Hmm, desanya punya apa ya? Wah, ada tenun songket, sampai wisata, lengkap!',
    startMs: 5650,
    spokenEndMs: 11600,
    endMs: 11800,
    durationMs: 6150,
  },
  {
    id: 'geoportal',
    text: 'Tujuh dusun? Bingung. Tenang, petanya ada di HP-mu.',
    startMs: 11800,
    spokenEndMs: 16250,
    endMs: 16400,
    durationMs: 4600,
  },
  {
    id: 'gallery',
    text: 'Terus foto kegiatannya ke mana? Nih, rapi di galeri, lengkap tanggal sama lokasinya.',
    startMs: 16400,
    spokenEndMs: 21580,
    endMs: 21750,
    durationMs: 5350,
  },
  {
    id: 'team_timeline',
    text: 'Timnya siapa aja? Dari Universitas Mataram, jadwal 45 harinya juga ada!',
    startMs: 21750,
    spokenEndMs: 26720,
    endMs: 26900,
    durationMs: 5150,
  },
  {
    id: 'cta',
    text: 'Satu portal buat cerita pengabdian yang nyata. Penasaran kan? Yuk, buka portal KKN SPACE sekarang!',
    startMs: 26900,
    spokenEndMs: 33050,
    endMs: totalDurationMs,
    durationMs: totalDurationMs - 26900,
  },
];

// Millisecond-exact cues derived from Whisper timestamps on user-vo.wav with 100% accurate Indonesian text
const captions = [
  { startMs: 450, endMs: 4120, lines: ['Eh, KKN di Pringgasela Selatan', 'tuh ngapain aja sih?'] },
  { startMs: 4220, endMs: 5500, lines: ['Intip portalnya yuk!'] },
  { startMs: 5750, endMs: 7650, lines: ['Hmm, desanya punya apa ya?'] },
  { startMs: 7880, endMs: 11620, lines: ['Wah, ada tenun songket,', 'sampai wisata... lengkap!'] },
  { startMs: 11900, endMs: 13720, lines: ['Tujuh dusun? Bingung.'] },
  { startMs: 13900, endMs: 16260, lines: ['Tenang, petanya ada di HP-mu.'] },
  { startMs: 16500, endMs: 18200, lines: ['Terus, foto kegiatannya ke mana?'] },
  { startMs: 18480, endMs: 21580, lines: ['Nih, rapi di galeri,', 'lengkap tanggal sama lokasinya.'] },
  { startMs: 21850, endMs: 22900, lines: ['Timnya siapa aja?'] },
  { startMs: 23100, endMs: 26720, lines: ['Dari Universitas Mataram,', 'jadwal 45 harinya juga ada!'] },
  { startMs: 27000, endMs: 29550, lines: ['Satu portal buat cerita', 'pengabdian yang nyata.'] },
  { startMs: 29620, endMs: 30820, lines: ['Penasaran kan?'] },
  { startMs: 30920, endMs: 33050, lines: ['Yuk, buka portal KKN SPACE', 'sekarang!'] },
];

function formatVttTime(ms) {
  const totalSec = Math.max(0, ms) / 1000;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.round((totalSec - Math.floor(totalSec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

const baseProps = {
  brandName: 'KKN SPACE',
  identityLine: 'KKN Universitas Mataram · Pringgasela Selatan 2026–2027',
  ctaUrl: 'kknspace.vercel.app',
  voiceoverAudio: 'audio/user-vo.wav',
  bgmAudio: 'audio/shotcraft/bgm-tech-house.mp3',
  sfxAudio: 'audio/sfx-pop.wav',
  totalDurationMs,
  tailHoldMs,
  beats,
  captions,
};

fs.writeFileSync(
  path.join(cwd, 'reels-uservo-props.json'),
  JSON.stringify({ ...baseProps, bgmVolume: 0.1 }, null, 2),
  'utf-8'
);
fs.writeFileSync(
  path.join(cwd, 'reels-uservo-nobgm-props.json'),
  JSON.stringify({ ...baseProps, bgmVolume: 0 }, null, 2),
  'utf-8'
);

fs.mkdirSync(path.join(cwd, 'out'), { recursive: true });
const vttLines = ['WEBVTT', ''];
captions.forEach((c, idx) => {
  vttLines.push(String(idx + 1));
  vttLines.push(`${formatVttTime(c.startMs)} --> ${formatVttTime(c.endMs)}`);
  vttLines.push(...c.lines);
  vttLines.push('');
});
fs.writeFileSync(path.join(cwd, 'out', 'KKNSpace-Shotcraft-UserVO-9x16.vtt'), vttLines.join('\n'), 'utf-8');

console.log(`Wrote reels-uservo-props.json & nobgm (${beats.length} beats, ${captions.length} cues, totalMs=${totalDurationMs}).`);
