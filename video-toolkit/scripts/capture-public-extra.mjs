import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = 'https://kknspace.vercel.app';
const OUT_DIR = path.resolve(process.cwd(), 'public', 'reels-public');

function findChromium() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(base)) {
    for (const entry of fs.readdirSync(base)) {
      if (!entry.startsWith('chromium-')) continue;
      const exe = path.join(base, entry, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  return undefined;
}

async function waitImgs(page) {
  await page.waitForTimeout(1500);
  await page
    .waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll('img')).filter((i) => {
          const r = i.getBoundingClientRect();
          return r.width > 20 && r.height > 20;
        });
        return imgs.length === 0 || imgs.every((i) => i.complete && i.naturalWidth > 0);
      },
      { timeout: 12000 }
    )
    .catch(() => {});
  await page.waitForTimeout(600);
}

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });

    // 1. Open /dokumentasi and grab the second album (Observasi Survei real field photos)
    await page.goto(`${BASE_URL}/dokumentasi`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitImgs(page);
    const hrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a'))
        .map((a) => a.getAttribute('href') || '')
        .filter((h) => h.startsWith('/dokumentasi/') && h.length > '/dokumentasi/'.length)
    );
    const uniqueHrefs = [...new Set(hrefs)];
    console.log('Albums:', uniqueHrefs);
    const secondHref = uniqueHrefs[1] || uniqueHrefs[0];
    if (secondHref) {
      await page.goto(`${BASE_URL}${secondHref}`, { waitUntil: 'networkidle', timeout: 30000 });
      await waitImgs(page);
      await page.screenshot({ path: path.join(OUT_DIR, 'pub-survei-detail.png') });
      console.log('Saved pub-survei-detail.png');
    }

    // 2. Village hero banner (/profil-desa scrolled to green village hero)
    await page.goto(`${BASE_URL}/profil-desa`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitImgs(page);
    await page.evaluate(() => window.scrollBy(0, 620));
    await waitImgs(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-village-hero.png') });
    console.log('Saved pub-village-hero.png');

    // 3. Potensi Desa (/profil-desa/potensi-desa scrolled to photo cards)
    await page.goto(`${BASE_URL}/profil-desa/potensi-desa`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitImgs(page);
    await page.evaluate(() => window.scrollBy(0, 620));
    await waitImgs(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-potensi.png') });
    console.log('Saved pub-potensi.png');

    await ctx.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
