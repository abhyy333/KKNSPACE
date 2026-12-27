import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = 'https://kknspace.vercel.app';
const OUT_DIR = path.resolve(process.cwd(), 'public', 'reels-public');
fs.mkdirSync(OUT_DIR, { recursive: true });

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

async function waitForImages(page, timeoutMs = 12000) {
  await page.waitForTimeout(1200);
  await page
    .waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
          const rect = img.getBoundingClientRect();
          return rect.width > 20 && rect.height > 20;
        });
        if (imgs.length === 0) return true;
        return imgs.every((img) => img.complete && img.naturalWidth > 0);
      },
      { timeout: timeoutMs }
    )
    .catch(() => {});
  await page.waitForTimeout(600);
}

async function reportLoadedImages(page, label) {
  const stats = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const loaded = imgs.filter((i) => i.complete && i.naturalWidth > 0).length;
    const missingText = document.body.innerText.includes('Foto tidak tersedia');
    return { total: imgs.length, loaded, missingText };
  });
  console.log(`[Live Public Capture] ${label} -> imgs=${stats.loaded}/${stats.total}, missingPlaceholder=${stats.missingText}`);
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

    // 1. Beranda Portal Publik (Hero)
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page);
    await reportLoadedImages(page, 'pub-home.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-home.png') });

    // 2. Galeri Dokumentasi Publik (Real photos!)
    await page.goto(`${BASE_URL}/dokumentasi`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 15000);
    // Scroll slightly so photo cards fill the mobile screen cleanly
    await page.evaluate(() => {
      const card = document.querySelector('article, a[href^="/dokumentasi/"]');
      if (card) card.scrollIntoView({ block: 'center' });
    });
    await waitForImages(page, 10000);
    await reportLoadedImages(page, 'pub-gallery.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-gallery.png') });

    // 3. Detail Album Dokumentasi (Click first real album with photo)
    const firstAlbumHref = await page.evaluate(() => {
      const link = document.querySelector('a[href^="/dokumentasi/"]');
      return link ? link.getAttribute('href') : null;
    });
    if (firstAlbumHref) {
      await page.goto(`${BASE_URL}${firstAlbumHref}`, { waitUntil: 'networkidle', timeout: 30000 });
      await waitForImages(page, 15000);
      await reportLoadedImages(page, `pub-doc-detail.png (${firstAlbumHref})`);
      await page.screenshot({ path: path.join(OUT_DIR, 'pub-doc-detail.png') });

      // Also capture scrolled gallery grid inside album detail
      await page.evaluate(() => window.scrollBy(0, 360));
      await waitForImages(page, 8000);
      await page.screenshot({ path: path.join(OUT_DIR, 'pub-doc-photos.png') });
    }

    // 4. Profil Desa Pringgasela Selatan
    await page.goto(`${BASE_URL}/profil-desa`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 15000);
    await reportLoadedImages(page, 'pub-village.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-village.png') });

    // 5. Peta Wilayah & Geoportal 7 Dusun (scroll directly to interactive map)
    await page.goto(`${BASE_URL}/profil-desa/wilayah`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 15000);
    await page.evaluate(() => {
      const mapEl = document.querySelector('.leaflet-container, .maplibregl-map, canvas');
      if (mapEl) mapEl.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(2000);
    await reportLoadedImages(page, 'pub-geoportal.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-geoportal.png') });

    // 6. Profil Tim KKN
    await page.goto(`${BASE_URL}/tim`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 15000);
    await reportLoadedImages(page, 'pub-team.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-team.png') });

    // 7. Budaya / Potensi Desa (check if photo-rich)
    await page.goto(`${BASE_URL}/profil-desa/budaya`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 15000);
    await reportLoadedImages(page, 'pub-culture.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-culture.png') });

    // 8. Timeline KKN
    await page.goto(`${BASE_URL}/timeline-kkn`, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForImages(page, 12000);
    await reportLoadedImages(page, 'pub-timeline.png');
    await page.screenshot({ path: path.join(OUT_DIR, 'pub-timeline.png') });

    await ctx.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
