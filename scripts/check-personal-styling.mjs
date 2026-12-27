// Run after npm run build and npm run test:db. Isolated Fastify + PostgreSQL
// + production bundle. No access to development accounts or external providers.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { createApp } from '../apps/api/app.mjs';
import { Worker } from '../apps/worker/runtime.mjs';
import { migrate, one, ensureUser, transaction } from '../packages/db/index.mjs';
import { enqueueDueRecommendations } from '../packages/scheduler/member-five.mjs';

const database = new URL(
  process.env.TEST_DATABASE_URL || 'postgres://muse:muse_local_dev@127.0.0.1:55432/muse_test',
);
assert.match(database.pathname, /^\/muse_test[a-z0-9_]*$/);
const schema = 'ui_' + randomUUID().replaceAll('-', '');
const pool = new pg.Pool({
  connectionString: database.href,
  options: '-c search_path=' + schema,
});
const root = await mkdtemp(join(tmpdir(), 'muse-styling-'));
const owner = randomUUID();
let app, server, browser;
try {
  await pool.query('CREATE SCHEMA ' + schema);
  await migrate(pool);
  await transaction(pool, (db) => ensureUser(db, owner));
  for (const [slot, image, name] of [
    ['top', 'tee', '轻薄亚麻短袖'],
    ['top', 'red-knit', '保暖羊毛针织'],
    ['coat', 'oat', '防风外套'],
    ['bottom', 'jeans', '直筒长裤'],
    ['shoes', 'shoe', '乐福鞋'],
  ]) {
    const id = randomUUID();
    const photo = await readFile('public/assets/garments/' + image + '.png');
    await writeFile(join(root, id), photo);
    await pool.query(
      "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,'garment',$3,'image/png',$4,'ready')",
      [id, owner, id, photo.length],
    );
    await pool.query(
      "INSERT INTO garments(id,owner_id,name,category,image_asset_id,source) VALUES($1,$2,$3,$4,$5,'upload')",
      [randomUUID(), owner, name, slot, id],
    );
  }
  const appOrigins = [];
  const config = {
    devAuth: true,
    devUserId: owner,
    sessionSecret: randomUUID(),
    schedulerEnabled: true,
    mediaRoot: root,
    appOrigins,
  };
  app = await createApp({ ...config, pool });
  const target = await app.listen({ host: '127.0.0.1', port: 0 });
  server = await preview({
    configFile: false,
    envFile: false,
    preview: {
      host: '127.0.0.1',
      port: 5197,
      strictPort: false,
      proxy: { '/api': { target } },
    },
  });
  const base = new URL(server.resolvedUrls.local[0]).origin;
  appOrigins.push(base);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + new URL(res.url()).pathname);
  });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const profile = () => page.goto(base + '/?screen=profile');
  const model = page.getByRole('region', { name: '个人穿搭模型' });
  const saved = () =>
    one(pool, 'SELECT base_profile FROM style_profiles WHERE owner_id=$1', [owner]);
  await profile();
  await btn('设置个人穿搭模型').click();
  await btn('上班通勤').click();
  await btn('胯腿宽松').click();
  await page.getByLabel('常住城市或地区').fill('上海');
  await btn('多雨').click();
  await page.getByLabel('常穿环境气温').fill('16');
  await btn('偏怕冷').click();
  const price = page.getByLabel('每套添购预算');
  await price.fill('12.345');
  await btn('保存穿搭模型').click();
  await expect(page.getByRole('alert')).toContainText('小数');
  await price.fill('350.05');
  await btn('保存穿搭模型').click();
  await expect(model.getByAltText('保暖羊毛针织')).toBeVisible();
  assert.equal((await saved()).base_profile.budget_max_fen, 35005);
  await page.reload();
  await expect(model).toContainText('上海');
  await expect(model).toContainText('16°C');
  await expect(model.getByAltText('防风外套')).toBeVisible();
  await tab('定时提醒').click();
  await expect(page.getByLabel('每周好物预算（元）')).toHaveValue('350.05');
  await btn('确认订阅').first().click();
  await expect(btn('暂停')).toBeVisible();
  await pool.query(
    "UPDATE schedules SET next_run_at=now()-interval '1 minute' WHERE owner_id=$1",
    [owner],
  );
  await enqueueDueRecommendations(pool);
  await new Worker({ pool, config, media: app.media }).runOnce();
  await page.goto(base + '/?screen=lumi');
  await expect(
    page.getByRole('region', { name: '档案搭配' }).getByAltText('保暖羊毛针织'),
  ).toBeVisible();
  await btn('收件箱').click();
  await page.getByRole('dialog').locator('summary').click();
  await expect(page.getByRole('dialog').getByAltText('保暖羊毛针织')).toBeVisible();
  await page.keyboard.press('Escape');
  await profile();
  await btn('用到今日搭配').click();
  await expect(page.getByRole('heading', { name: '今日搭配', exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: '定时推荐' }).getByAltText('保暖羊毛针织'),
  ).toBeVisible();
  await btn('试穿这套').click();
  await expect(tab('照片试穿')).toHaveAttribute('aria-selected', 'true');
  await tab('实时换装').click();
  await expect(btn('开启摄像头')).toBeVisible();
  await page.keyboard.press('Escape');
  await btn('就穿这套').click();
  await expect
    .poll(async () => (await one(pool, 'SELECT count(*)::int AS n FROM style_adoptions')).n)
    .toBe(1);
  await profile();
  await btn('查看试穿图片与搭配收藏').click();
  await expect(page.getByText(/还没有收藏的试穿图片/)).toBeVisible();
  await tab('搭配方案（1）').click();
  await page.keyboard.press('Escape');
  await tab('报告与成长').click();
  await expect(page.getByText(/采纳 1 · 确认实穿 0/)).toBeVisible();
  await tab('风格记忆').click();
  await expect(page.getByText('Lumi 眼中的你')).toBeVisible();
  await tab('风格档案').click();
  await btn('编辑个人穿搭模型').click();
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [430, 932],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(btn('保存穿搭模型')).toBeInViewport();
    assert.ok(
      await page
        .locator('.m2-overlay-body')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await page.getByLabel('常穿环境气温').fill('31');
  await price.fill('0');
  await btn('保存穿搭模型').click();
  await expect(model).toContainText('只用衣橱');
  await expect(model.getByAltText('轻薄亚麻短袖')).toBeVisible();
  await expect(model.getByAltText('防风外套')).toHaveCount(0);
  await btn('编辑个人穿搭模型').click();
  await btn('清空选项').click();
  await btn('保存穿搭模型').click();
  await expect(btn('设置个人穿搭模型')).toBeVisible();
  assert.deepEqual((await saved()).base_profile, {});
  assert.deepEqual(errors, []);
  console.log(
    'PASS: 4 viewports, profile, weather and budget, actual scheduled delivery, try-on tabs, adoption, favorites, memory, reports, reset.',
  );
} finally {
  await browser?.close();
  await server?.close();
  await app?.close();
  await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await pool.end();
  await rm(root, { recursive: true, force: true });
}
