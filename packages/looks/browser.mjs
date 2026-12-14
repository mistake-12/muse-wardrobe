import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function replayBrowser(app, origins, t) {
  const origin = await app.listen({ host: '127.0.0.1', port: 0 });
  origins.push(origin);
  const browser = await chromium.launch({ channel: process.env.WO04_BROWSER });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  const errors = [],
    external = [];
  await page.route('**/*', (r) => {
    if (
      r
        .request()
        .url()
        .startsWith(origin + '/')
    ) {
      const path = new URL(r.request().url()).pathname;
      if (path === '/') return r.fulfill({ path: 'dist/index.html' });
      if (/^\/assets\/[a-zA-Z0-9_.-]+\.(css|js)$/.test(path))
        return r.fulfill({ path: 'dist' + path });
      return r.continue();
    }
    external.push(r.request().url().split('?')[0]);
    return r.abort();
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      errors.push(r.status() + ' ' + r.url());
  });
  try {
    await page.goto(origin);
    await expect(page.locator('[data-arch="arch-a"]')).toBeVisible();
    const input = page.getByLabel('向 Lumi 提问');
    let count = 0;
    for (const q of [
      '明天通勤，围绕黑裤搭，想买件外套，300 以内',
      '为什么推荐短款？',
      '裤子不动，换便宜的',
      '看第二件的尺码',
      '买它之后还能怎么穿？',
      '先不买，明天穿 A',
    ]) {
      await input.fill(q);
      await page.getByRole('button', { name: '发送', exact: true }).click();
      await expect(page.locator('[data-turn-id]')).toHaveCount(++count);
    }
    const cards = page.locator('[data-card-type]');
    const order = async () =>
      cards.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('data-card-type')),
      );
    const types = await order();
    assert.deepEqual(types, [
      'OutfitCard',
      'OutfitCard',
      'ProductCard',
      'ProductCard',
      'OutfitCard',
      'SizeCard',
      'OutfitCard',
      'CalendarCard',
    ]);
    await page
      .locator('[data-card-type="OutfitCard"]')
      .nth(2)
      .getByRole('button', { name: /虚拟试衣/ })
      .click();
    await expect(page.getByRole('dialog')).toContainText('iKawn');
    await page.keyboard.press('Escape');
    await page.locator('[data-card-type="SizeCard"] button').first().click();
    await expect(page.getByRole('dialog')).toContainText('藏蓝');
    await page.keyboard.press('Escape');
    for (const name of ['衣橱', '发现', '我的', '今日', 'Lumi'])
      await page
        .locator('.wn-mobile-tabs button')
        .filter({ hasText: name })
        .first()
        .click();
    await expect(page.locator('[data-turn-id]')).toHaveCount(count);
    await page.reload();
    await expect(page.locator('[data-turn-id]')).toHaveCount(count);
    assert.deepEqual(await order(), types);
    await input.fill('明天灰夹克配黑裤要不要把针织衫塞进去？');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('[data-turn-id]')).toHaveCount(7);
    assert.deepEqual(errors, []);
    assert.equal(external.filter((u) => u.includes('ikawn')).length, 0);
    t.diagnostic(
      'Chromium mobile · five tabs · reload · ' +
        types.join(' > ') +
        ' · 0 iKawn',
    );
  } catch (e) {
    t.diagnostic(JSON.stringify(errors));
    throw e;
  } finally {
    await browser.close();
  }
}
