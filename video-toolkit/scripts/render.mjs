import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const comp = args.find((a) => a.startsWith('--comp='))?.slice('--comp='.length) || 'Demo-16x9';
const outName = args.find((a) => a.startsWith('--name='))?.slice('--name='.length) || comp;
const propsPath = args.find((a) => a.startsWith('--props='))?.slice('--props='.length);

const outDir = path.resolve(process.cwd(), 'out');
fs.mkdirSync(outDir, { recursive: true });

const mp4Out = path.join(outDir, `${outName}.mp4`);
const contactSheetOut = path.join(outDir, `${outName}-contact-sheet.png`);

function findPlaywrightChrome() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const bases = [
    path.join(localAppData, 'ms-playwright'),
    path.join(process.env.HOME || process.env.USERPROFILE || '', '.cache', 'ms-playwright'),
  ].filter(Boolean);
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      if (!entry.startsWith('chromium-')) continue;
      const winExe = path.join(base, entry, 'chrome-win64', 'chrome.exe');
      const linuxExe = path.join(base, entry, 'chrome-linux', 'chrome');
      if (fs.existsSync(winExe)) return winExe;
      if (fs.existsSync(linuxExe)) return linuxExe;
    }
  }
  return null;
}

const chromeExe = findPlaywrightChrome();
const remotionBin = path.resolve(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'remotion.cmd' : 'remotion'
);

const remotionArgs = [
  'render',
  'src/index.ts',
  comp,
  mp4Out,
  '--codec=h264',
  '--concurrency=2',
  '--timeout=60000',
  ...(chromeExe ? [`--browser-executable=${chromeExe}`] : []),
  ...(propsPath ? [`--props=${propsPath}`] : []),
];

console.log(`[Render] Rendering ${comp} -> ${mp4Out}`);
const renderRes = spawnSync(remotionBin, remotionArgs, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (renderRes.status !== 0) {
  process.exit(renderRes.status || 1);
}

console.log(`[QA] Generating frame contact sheet -> ${contactSheetOut}`);
const durProbe = spawnSync(
  'ffprobe',
  ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp4Out],
  { encoding: 'utf-8' }
);
const durSec = Number.parseFloat((durProbe.stdout || '').trim()) || 12;
const stepSec = Math.max(1.2, durSec / 9.2);
const ffRes = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    mp4Out,
    '-vf',
    `fps=1/${stepSec.toFixed(2)},scale=480:-1,tile=3x3`,
    '-frames:v',
    '1',
    contactSheetOut,
  ],
  { stdio: 'inherit' }
);

if (ffRes.status !== 0) {
  process.exit(ffRes.status || 1);
}

console.log(`[Done] Video: ${mp4Out}`);
console.log(`[Done] QA Contact Sheet: ${contactSheetOut}`);
