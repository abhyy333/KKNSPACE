import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'out');
fs.mkdirSync(outDir, { recursive: true });

const req = createRequire(path.join(root, 'package.json'));
const { openBrowser, selectComposition, renderMedia } = req('@remotion/renderer');

const chromeExe = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const serveUrl = path.resolve(root, 'build');

function runOrFail(cmd, args, label) {
  console.log(`\n[Story3D] ${label}...`);
  const res = spawnSync(cmd, args, { stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`[Story3D] Failed: ${label} (exit ${res.status})`);
    process.exit(res.status || 1);
  }
}

async function renderAndMaster(browser, propsFile, rawName, finalName) {
  const inputProps = JSON.parse(fs.readFileSync(path.join(root, propsFile), 'utf8'));
  const rawMp4 = path.join(outDir, rawName);
  const finalMp4 = path.join(outDir, finalName);

  console.log(`\n[Story3D] Remotion renderMedia -> ${rawName}...`);
  const composition = await selectComposition({
    serveUrl,
    id: 'KKNSpace-Story3D-9x16',
    inputProps,
    puppeteerInstance: browser,
  });

  let lastPct = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    pixelFormat: 'yuv420p',
    crf: 18,
    concurrency: 4,
    timeoutInMilliseconds: 90000,
    outputLocation: rawMp4,
    inputProps,
    puppeteerInstance: browser,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 10) {
        lastPct = pct;
        console.log(`  [${rawName}] ${pct}%`);
      }
    },
  });

  // FFmpeg final mastering: EBU R128 loudnorm (-14 LUFS, -1.5 dBTP) + AAC 48kHz 192k + faststart
  runOrFail(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'warning',
      '-i',
      rawMp4,
      '-c:v',
      'copy',
      '-af',
      'loudnorm=I=-14:TP=-1.5:LRA=11',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      finalMp4,
    ],
    `FFmpeg mastering (-14 LUFS + faststart) -> ${finalName}`
  );

  if (fs.existsSync(rawMp4)) {
    fs.unlinkSync(rawMp4);
  }
}

const browser = await openBrowser('chrome', {
  chromeMode: 'chrome-for-testing',
  browserExecutable: chromeExe,
});

try {
  await renderAndMaster(
    browser,
    'story3d-props.json',
    'KKNSpace-Story3D-9x16-raw.mp4',
    'KKNSpace-Story3D-9x16.mp4'
  );

  await renderAndMaster(
    browser,
    'story3d-nobgm-props.json',
    'KKNSpace-Story3D-9x16-nobgm-raw.mp4',
    'KKNSpace-Story3D-9x16-nobgm.mp4'
  );
} finally {
  await browser.close({ silent: true });
}

// Extract 3x3 QA contact sheet from final mastered MP4
const finalBgm = path.join(outDir, 'KKNSpace-Story3D-9x16.mp4');
const contactSheet = path.join(outDir, 'KKNSpace-Story3D-9x16-contact-sheet.png');
runOrFail(
  'ffmpeg',
  [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    finalBgm,
    '-vf',
    'fps=1/5.2,scale=420:-1,tile=3x3',
    '-frames:v',
    '1',
    contactSheet,
  ],
  'FFmpeg 3x3 QA contact sheet'
);

// Audio loudness & stream verification
runOrFail(
  'ffmpeg',
  ['-hide_banner', '-i', finalBgm, '-af', 'volumedetect', '-vn', '-f', 'null', '-'],
  'FFmpeg volumedetect verification (BGM master)'
);

runOrFail(
  'ffmpeg',
  [
    '-hide_banner',
    '-i',
    path.join(outDir, 'KKNSpace-Story3D-9x16-nobgm.mp4'),
    '-af',
    'volumedetect',
    '-vn',
    '-f',
    'null',
    '-',
  ],
  'FFmpeg volumedetect verification (No-BGM master)'
);

console.log('\n[Story3D] Dual mastered deliverables ready:');
console.log(`  - ${finalBgm}`);
console.log(`  - ${path.join(outDir, 'KKNSpace-Story3D-9x16-nobgm.mp4')}`);
console.log(`  - ${contactSheet}`);
