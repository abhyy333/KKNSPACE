import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const fps = 30;
const transitionFrames = 12;
const captionsPath = path.join(cwd, 'public', 'captions.json');
const voicePath = path.join(cwd, 'public', 'audio', 'voiceover.wav');

const captions = fs.existsSync(captionsPath)
  ? JSON.parse(fs.readFileSync(captionsPath, 'utf-8'))
  : [];

let voiceDurationSec = 12;
if (fs.existsSync(voicePath)) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', voicePath],
    { encoding: 'utf-8' }
  ).trim();
  const parsed = Number.parseFloat(out);
  if (Number.isFinite(parsed) && parsed > 0) {
    voiceDurationSec = parsed;
  }
}

// Ensure total timeline covers full voiceover + 0.8s tail breathing room
const totalRequiredFrames = Math.ceil((voiceDurationSec + 0.8) * fps);
const sceneCount = 2;
const perSceneFrames = Math.ceil((totalRequiredFrames + (sceneCount - 1) * transitionFrames) / sceneCount);

const props = {
  brandName: 'KKN SPACE',
  brandSubtitle: 'KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027',
  accentColor: '#23382B',
  surfaceColor: '#F7F5F0',
  inkColor: '#1C221E',
  voiceoverAudio: 'audio/voiceover.wav',
  bgmAudio: 'audio/bgm.mp3',
  sfxAudio: 'audio/sfx-pop.wav',
  bgmVolume: 0.12,
  captions,
  scenes: [
    {
      id: 'home',
      eyebrow: 'Portal Publik',
      headline: 'KKN Universitas Mataram di Desa Pringgasela Selatan',
      subline: 'Portal resmi program kerja, geoportal tujuh dusun, dan dokumentasi lapangan.',
      screenshot: 'captures/home.png',
      durationInFrames: perSceneFrames,
      camera: [
        { atProgress: 0, scale: 1.0, focusX: 0.5, focusY: 0.35 },
        { atProgress: 0.5, scale: 1.16, focusX: 0.5, focusY: 0.42 },
        { atProgress: 1, scale: 1.06, focusX: 0.5, focusY: 0.5 },
      ],
      sfxAtFrames: [8],
    },
    {
      id: 'programs',
      eyebrow: 'Transparansi',
      headline: 'Program Kerja & Dokumentasi Terpublikasi',
      subline: 'Masyarakat memantau capaian kegiatan dan galeri foto secara langsung.',
      screenshot: 'captures/programs.png',
      durationInFrames: perSceneFrames,
      camera: [
        { atProgress: 0, scale: 1.0, focusX: 0.5, focusY: 0.3 },
        { atProgress: 0.5, scale: 1.15, focusX: 0.5, focusY: 0.5 },
        { atProgress: 1, scale: 1.04, focusX: 0.5, focusY: 0.45 },
      ],
      sfxAtFrames: [8],
    },
  ],
};

fs.writeFileSync(path.join(cwd, 'test-props.json'), JSON.stringify(props, null, 2), 'utf-8');
console.log('Wrote test-props.json with', captions.length, 'Whisper word captions.');
