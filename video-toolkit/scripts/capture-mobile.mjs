import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';

const BUILD_DIR = path.join(os.homedir(), '.video-demo', 'kkn', '.build');
const OUT_DIR = path.resolve(process.cwd(), 'public', 'reels');
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function setupMock(page, seedMod, { signedIn, role = 'ketua' }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const refDate = new Date('2026-12-24T09:00:00.000Z');
  const seed = seedMod.createSeedData(refDate);
  const userId = seedMod.DEMO_USER_ID;

  const membership =
    role === 'dpl'
      ? { ...seed.membership, role: 'dpl', division: 'Dosen Pembimbing Lapangan' }
      : seed.membership;

  const profile =
    role === 'dpl'
      ? { ...seed.profile, full_name: 'Dr. Hendra Wijaya, M.T.', email: 'dpl@kkn-demo.local' }
      : seed.profile;

  const demoUser = {
    id: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: profile.email,
    user_metadata: { full_name: profile.full_name },
    app_metadata: { provider: 'email' },
    created_at: profile.created_at,
  };
  const demoSession = {
    access_token: 'demo-access-token',
    refresh_token: 'demo-refresh-token',
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: Math.floor(refDate.getTime() / 1000) + 86400,
    user: demoUser,
  };

  if (signedIn) {
    await page.addInitScript(
      ({ key, value }) => {
        try {
          window.localStorage.setItem(key, JSON.stringify(value));
        } catch {}
      },
      { key: 'sb-demo-kkn-auth-token', value: demoSession }
    );
  }

  const json = (route, body, status = 200, extra = {}) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'content-range',
        ...extra,
      },
      body: JSON.stringify(body),
    });

  const respondRest = (route, rows) => {
    const req = route.request();
    const accept = (req.headers()['accept'] || '').toLowerCase();
    const wantsObj = accept.includes('application/vnd.pgrst.object+json');
    if (req.method() === 'HEAD') {
      return route.fulfill({
        status: 200,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'content-range',
          'content-range': rows.length > 0 ? `0-${rows.length - 1}/${rows.length}` : '*/0',
        },
        body: '',
      });
    }
    if (wantsObj) return json(route, rows[0] ?? null);
    return json(route, rows, 200, {
      'content-range': rows.length > 0 ? `0-${rows.length - 1}/${rows.length}` : '*/0',
    });
  };

  await page.route('**/rest/v1/**', (route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    return respondRest(route, []);
  });

  await page.route('**/auth/v1/**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (!signedIn) return json(route, { message: 'No session' }, 401);
    if (req.url().includes('/user')) return json(route, demoUser);
    return json(route, demoSession);
  });

  await page.route('**/functions/v1/**', (route) => json(route, { signedUrl: '' }));
  await page.route('**/rest/v1/profiles**', (route) => respondRest(route, signedIn ? [profile] : []));
  await page.route('**/rest/v1/system_admins**', (route) => respondRest(route, []));
  await page.route('**/rest/v1/memberships**', (route) => respondRest(route, signedIn ? [membership] : []));
  await page.route('**/rest/v1/group_settings**', (route) => respondRest(route, [seed.groupSettings]));
  await page.route('**/rest/v1/kkn_team_directory**', (route) => respondRest(route, seed.teamDirectory));
  await page.route('**/rest/v1/announcements**', (route) => respondRest(route, seed.announcements));
  await page.route('**/rest/v1/tasks**', (route) => respondRest(route, seed.tasks));
  await page.route('**/rest/v1/work_programs**', (route) => respondRest(route, seed.workPrograms));
  await page.route('**/rest/v1/activity_documentations**', (route) => respondRest(route, seed.activityDocumentations));
  await page.route('**/rest/v1/inventory_items**', (route) => respondRest(route, seed.inventoryItems));
  await page.route('**/rest/v1/finance_books**', (route) => respondRest(route, seed.financeBooks));
  await page.route('**/rest/v1/finance_categories**', (route) => respondRest(route, seed.financeCategories));
  await page.route('**/rest/v1/finance_transactions**', (route) => respondRest(route, seed.financeTransactions));

  await page.route('**/rest/v1/rpc/get_public_documentation_list**', (route) =>
    json(
      route,
      seed.activityDocumentations.map((d) => ({
        id: d.id,
        slug: d.slug,
        title: d.title,
        caption: d.short_description,
        category: d.category,
        event_date: d.activity_date,
        location: d.location_name,
        primary_file_id: null,
        photo_count: 3,
        published_at: d.published_at,
        created_at: d.created_at,
      }))
    )
  );
  await page.route('**/rest/v1/rpc/get_public_documentation_count**', (route) =>
    json(route, seed.activityDocumentations.length)
  );
  await page.route('**/rest/v1/rpc/get_public_hero_settings**', (route) =>
    json(route, [
      {
        hero_eyebrow: 'KKN PRINGGASELA SELATAN 2026–2027 · UNIVERSITAS MATARAM',
        hero_title: 'KKN Universitas Mataram di Desa Pringgasela Selatan 2026–2027',
        hero_description:
          'Portal resmi Kuliah Kerja Nyata mahasiswa Universitas Mataram di Desa Pringgasela Selatan, Lombok Timur.',
        hero_primary_cta_label: 'Masuk Workspace',
        hero_secondary_cta_label: 'Profil Tim KKN',
        hero_show_secondary_cta: true,
        hero_show_logo: true,
      },
    ])
  );
  await page.route('**/rest/v1/rpc/get_public_team_profiles**', (route) => json(route, seed.teamDirectory));
  await page.route('**/rest/v1/rpc/get_workspace_members**', (route) =>
    json(
      route,
      seed.teamDirectory.map((m) => ({
        user_id: m.linked_user_id,
        full_name: m.full_name,
        role: m.role,
        status: 'active',
        position_label: m.position_label,
      }))
    )
  );
}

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

async function main() {
  const seedUrl = new URL(
    'file:///' + path.join(os.homedir(), '.video-demo', 'kkn', 'seed', 'kknData.ts').replace(/\\/g, '/')
  );
  const seedMod = await import(seedUrl.href);
  const { server, baseUrl } = await startStaticServer(BUILD_DIR);

  const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
  try {
    const shots = [
      { name: 'm-home.png', url: '/', signedIn: false },
      {
        name: 'm-login.png',
        url: '/auth/login',
        signedIn: false,
        afterLoad: async (page) => {
          await page.fill('input[type="email"]', 'ketua@kkn-demo.local');
          await page.fill('input[type="password"]', 'KKNDemo2026!');
          await page.waitForTimeout(250);
        },
      },
      { name: 'm-calendar.png', url: '/workspace/documentation', signedIn: true },
      { name: 'm-inventory.png', url: '/workspace/inventory', signedIn: true },
      { name: 'm-finance.png', url: '/workspace/finance', signedIn: true },
      { name: 'm-gallery.png', url: '/dokumentasi', signedIn: false },
      { name: 'm-geoportal.png', url: '/profil-desa/wilayah', signedIn: false },
      { name: 'm-dpl.png', url: '/workspace', signedIn: true, role: 'dpl' },
    ];

    for (const s of shots) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();
      await setupMock(page, seedMod, { signedIn: s.signedIn, role: s.role || 'ketua' });
      await page.goto(`${baseUrl}${s.url}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(900);
      if (s.afterLoad) await s.afterLoad(page);
      const outPath = path.join(OUT_DIR, s.name);
      await page.screenshot({ path: outPath, fullPage: false });
      console.log('[Mobile Capture]', s.name);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
