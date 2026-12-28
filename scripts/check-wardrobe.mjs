// Run through preview-wardrobe.mjs with --check and a local test database.
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

export async function checkStudio(origin) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const folder = '.local/wardrobe-qa';
  await mkdir(folder, { recursive: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1.5,
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
    const nav = (screen) =>
      page.locator('.muse-tabbar-dock a[href="?screen=' + screen + '"]').click();
    const preview = page.locator('.mw-swap');
    const waist = page.getByRole('spinbutton', { name: '腰围厘米' });
    const saved = async () => {
      await click('保存尺寸');
      await expect(page.locator('.mw-body .mw-note')).toContainText('已保存');
    };
    const pieces = () =>
      page
        .locator('.daily-piece')
        .evaluateAll((nodes) =>
          Object.fromEntries(
            nodes.map((el) => [
              Array.from(el.classList).find((n) => n !== 'daily-piece'),
              el.getAttribute('aria-label'),
            ]),
          ),
        );
    const wear = (key, desc) =>
      expect(page.locator('.daily-' + key + '.daily-piece')).toHaveAttribute(
        'aria-label',
        new RegExp(desc),
      );
    const swap = async (original, next) => {
      await expect(preview.locator('img')).toHaveCount(2);
      await expect(preview.locator('img').first()).toHaveAttribute('alt', original);
      await expect(preview.locator('img').last()).toHaveAttribute('alt', next);
    };
    async function shot(name) {
      await expect(page.locator('.muse-tabbar-dock a')).toHaveCount(5);
      const screen = new URL(page.url()).searchParams.get('screen');
      await expect(page.locator('.muse-tabbar-dock a[aria-current=page]')).toHaveAttribute(
        'href',
        '?screen=' + screen,
      );
      await page
        .locator('.phone img:visible')
        .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
      await page.evaluate(() => document.fonts.ready);
      // Allow the spring on the original tab bar to reach the selected icon.
      await page.waitForTimeout(450);
      expect(
        await page.locator('.app-content').evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toEqual(true);
      await page
        .locator('.phone')
        .screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' });
    }
    await page.goto(origin + '/?screen=today');
    await page.getByText('见面时刻', { exact: true }).first().click();
    await wear('top', '红色针织衫');
    await wear('bottom', '直筒牛仔裤');
    await expect(page.locator('.daily-piece')).toHaveCount(5);
    const outfit = await pieces();
    await shot('today');
    await click('养护这套单品');
    await expect(page.getByRole('tab', { name: '衣物养护' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await swap('红色针织衫', '白色针织上装');
    await shot('care');
    await click('标为待洗');
    await expect(page.locator('.mw-note')).toContainText('已标为待洗');
    await click('查看搭配');
    await wear('top', '白色针织上装');
    expect(await pieces()).toEqual({
      ...outfit,
      'daily-top': expect.stringContaining('白色针织上装'),
    });
    await shot('today-care');
    await page.locator('[data-replaced=top]').click();
    await click('专业送护');
    await page.getByRole('button', { name: /云杉衣物护理/ }).click();
    await expect(page.locator('.mw-quote button[aria-pressed=true]')).toContainText('¥49');
    await shot('store');
    await click('模拟送护');
    await expect(button('模拟取回')).toBeEnabled();
    await page.reload();
    await expect(page.locator('.mw-quote')).toContainText('云杉衣物护理');
    await click('模拟取回');
    await expect(button('确认归柜')).toBeEnabled();
    await swap('红色针织衫', '白色针织上装');
    await click('确认归柜');
    await expect(page.locator('.mw-note')).toContainText('已归柜');
    await nav('today');
    await wear('top', '红色针织衫');
    expect(await pieces()).toEqual(outfit);
    await nav('profile');
    await expect(page.getByLabel('好友帮选穿搭分享卡')).toContainText('红色针织衫');
    await shot('profile');
    await click('调整身材档案');
    await expect(waist).toHaveValue('68');
    await saved();
    await shot('body-68');
    const original = await page.locator('[data-form=current]').getAttribute('d');
    await waist.fill('140');
    await expect(button('保存尺寸')).toBeDisabled();
    await waist.fill('76');
    await swap('直筒牛仔裤', '灰褐阔腿裤');
    expect(await page.locator('[data-form=current]').getAttribute('d')).not.toBe(original);
    await saved();
    await page.reload();
    await expect(waist).toHaveValue('76');
    await expect(page.locator('[data-form=previous]')).toHaveAttribute('d', original);
    await expect(page.getByLabel('好友帮选穿搭分享卡')).toContainText('灰褐阔腿裤');
    await shot('body-76');
    await click('查看搭配');
    await wear('bottom', '灰褐阔腿裤');
    expect(await pieces()).toEqual({
      ...outfit,
      'daily-bottom': expect.stringContaining('灰褐阔腿裤'),
    });
    await shot('today-fit');
    await click('养护这套单品');
    await click('标为待洗');
    await expect(page.locator('.mw-note')).toContainText('已标为待洗');
    await click('查看搭配');
    await wear('top', '白色针织上装');
    await wear('bottom', '灰褐阔腿裤');
    await expect(page.locator('.mw-changes button')).toHaveCount(2);
    await nav('profile');
    const model = page.getByRole('region', { name: '个人穿搭模型' });
    const eligible = model.locator('.ps-availability');
    await expect(eligible).toContainText('可搭 10 件');
    await expect(eligible).toContainText('养护中 1 件');
    await expect(eligible).toContainText('待核对 1 件');
    await click('设置个人穿搭模型');
    await click('上班通勤');
    await click('胯腿宽松');
    await page.getByLabel('常住城市或地区').fill('上海');
    await page.getByLabel('常穿环境气温').fill('16');
    await click('偏怕冷');
    await page.getByLabel('每套添购预算').fill('0');
    await click('保存穿搭模型');
    await expect(model).toContainText('只用衣橱');
    await page.reload();
    await expect(model.locator('.mw-metrics')).toContainText('76');
    await expect(model).toContainText('上海');
    await expect(model).toContainText('16°C');
    await expect(model.locator('.ps-look')).toBeVisible();
    await expect(model.getByAltText(/直筒牛仔裤|红色针织衫/)).toHaveCount(0);
    await expect(model.getByAltText(/白色针织上装/)).toBeVisible();
    await shot('model');
    await click('尺寸待核对 1 件');
    await expect(waist).toHaveValue('76');
    await click('收起');
    await click('养护中 1 件');
    await expect(page.locator('.mw-care-hero')).toContainText('红色针织衫');
    await click('已洗好，确认归柜');
    await expect(page.locator('.mw-note')).toContainText('已归柜');
    await nav('today');
    await wear('top', '红色针织衫');
    await wear('bottom', '灰褐阔腿裤');
    await page.locator('[data-replaced=bottom]').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(waist).toHaveValue('76');
    await shot('body-mobile');
    await click('恢复上一版');
    await expect(waist).toHaveValue('68');
    await swap('灰褐阔腿裤', '直筒牛仔裤');
    await saved();
    await click('收起');
    await expect(page.locator('.mw-metrics')).toContainText('68');
    await nav('today');
    await wear('bottom', '直筒牛仔裤');
    expect(await pieces()).toEqual(outfit);
    await nav('wardrobe');
    await tab('衣物养护');
    await click('标为待洗');
    await expect(page.locator('.mw-note')).toContainText('已标为待洗');
    await swap('红色针织衫', '白色针织上装');
    await shot('care-mobile');
    await click('已洗好，确认归柜');
    await expect(page.locator('.mw-note')).toContainText('已归柜');
    await tab('单品');
    await expect(page.locator('.mw-care')).toHaveCount(0);
    await page.getByRole('button', { name: /查看 .*直筒牛仔裤 详情与生命周期/ }).click();
    await click('选择养护方式');
    await expect(page.locator('.mw-care-hero')).toContainText('直筒牛仔裤');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await nav('today');
    await wear('top', '红色针织衫');
    await page.getByText('周末漫步', { exact: true }).first().click();
    await click('养护这套单品');
    await expect(page.locator('.mw-care-hero')).toContainText('白色针织上装');
    await expect(preview).toContainText('周末漫步');
    await nav('profile');
    await click('尺码顾问');
    await tab('身材档案');
    await expect(waist).toHaveValue('68');
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(origin + '/?screen=care&scene=meeting');
    await expect(page.locator('.mw-care-hero')).toContainText('红色针织衫');
    await click('专业送护');
    await shot('store-mobile');
    await page.goto(origin + '/?screen=body');
    await expect(waist).toHaveValue('68');
    await page.getByRole('slider', { name: '腰围调节' }).press('ArrowRight');
    await expect(waist).toHaveValue('69');
    await click('撤销调整');
    await expect(waist).toHaveValue('68');
    await shot('body-small');
    await page.locator('.mw-extra summary').click();
    const chest = page.getByLabel('胸围 (cm)');
    const weight = page.getByLabel('体重 (kg)');
    await chest.fill('92');
    await weight.fill('60.5');
    await saved();
    await click('恢复上一版');
    await expect(chest).toHaveValue('');
    await expect(weight).toHaveValue('');
    await saved();
    await page.getByRole('spinbutton', { name: '肩宽厘米' }).fill('44');
    await waist.fill('76');
    await expect(preview).toHaveCount(2);
    await click('撤销调整');
    await expect(waist).toHaveValue('68');
    await click('收起');
    await expect(model).toContainText('上海');
    await expect(eligible).toContainText('可搭 12 件');
    await shot('model-mobile');
    await click('编辑个人穿搭模型');
    await click('清空选项');
    await click('保存穿搭模型');
    await expect(button('设置个人穿搭模型')).toBeVisible();
    await expect(model.locator('.mw-metrics')).toContainText('68');
    expect(errors).toEqual([]);
    console.log(
      'Verified inline care, simulated pickup, profile, version restore, friend sharing, selected scene, single-slot swaps, persisted data, and mobile navigation.',
    );
  } finally {
    await browser.close();
  }
}
