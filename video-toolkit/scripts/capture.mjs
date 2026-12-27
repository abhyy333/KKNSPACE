import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const baseUrl =
  args.find((a) => a.startsWith('--url='))?.slice('--url='.length) ||
  'https://kknspace.vercel.app';

const routesArg = args.find((a) => a.startsWith('--routes='))?.slice('--routes='.length);
const routes = routesArg
  ? routesArg.split(',').map((entry) => {
      const [id, routePath] = entry.includes(':') ? entry.split(':') : [entry.replace(/\W+/g, '') || 'home', entry];
      return { id, path: routePath };
    })
  : [
      { id: 'home', path: '/' },
      { id: 'programs', path: '/program-kerja' },
      { id: 'village', path: '/profil-desa' },
    ];

const outDir = path.resolve(process.cwd(), 'public', 'captures');
fs.mkdirSync(outDir, { recursive: true });

// Reuse already-installed Playwright Chromium on Windows if present
const candidateBins = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  path.join(
    process.env.LOCALAPPDATA || '',
    'ms-playwright',
    'chromium-1234',
    'chrome-win64',
    'chrome.exe'
  ),
].filter(Boolean);

const executablePath = candidateBins.find((p) => p && fs.existsSync(p));

const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
});

const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
});

const layoutReport = {};

for (const item of routes) {
  const page = await context.newPage();
  const targetUrl = `${baseUrl.replace(/\/$/, '')}${item.path}`;
  console.log(`Capturing ${item.id} -> ${targetUrl}`);
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(800);

  const filePath = path.join(outDir, `${item.id}.png`);
  await page.screenshot({ path: filePath, fullPage: false });

  const metrics = await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    const h1Rect = h1 ? h1.getBoundingClientRect() : null;
    return {
      title: document.title,
      h1Text: h1?.textContent?.trim() || '',
      h1Rect: h1Rect ? { x: h1Rect.x, y: h1Rect.y, w: h1Rect.width, h: h1Rect.height } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  });

  layoutReport[item.id] = {
    url: targetUrl,
    file: `captures/${item.id}.png`,
    ...metrics,
  };

  await page.close();
}

await browser.close();
fs.writeFileSync(path.join(outDir, 'layout.json'), JSON.stringify(layoutReport, null, 2), 'utf-8');
console.log(`Saved ${routes.length} captures and layout.json to ${outDir}`);
