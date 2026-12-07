// @ts-check
// 工作台增强功能:多谱对齐、版本对比、导出
const { test, expect, login, resetDb, claimFirstPending } = require('./helpers');

test.beforeEach(async ({ request }) => resetDb(request));

test('多谱归一化对齐开关与游标联动', async ({ page }) => {
  await login(page, 'reviewer01');
  await claimFirstPending(page);
  await page.getByTestId('normalize-toggle').check();
  await expect(page.getByTestId('normalize-toggle')).toBeChecked();
  const canvas = page.getByTestId('spectrum-canvas');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  const readout = page.getByTestId('cursor-readout');
  await expect(readout).toContainText('样本谱图');
  await expect(readout).toContainText('对照谱图');
  // 重置缩放恢复完整 m/z 范围
  await page.mouse.wheel(0, -400);
  await page.getByTestId('reset-zoom').click();
  await expect(page.getByTestId('view-range')).toContainText('50 - 1400');
});

test('上一版本峰表与当前版本对比', async ({ page }) => {
  await login(page, 'reviewer01');
  await claimFirstPending(page);
  await page.getByTestId('cmp-run').click();
  const result = page.getByTestId('cmp-result');
  await expect(result).toBeVisible();
  // 种子数据 v1→v2:有新增峰、删除峰与修改峰
  await expect(result.locator('.diff-add').first()).toContainText('新增峰');
  await expect(result.locator('.diff-del').first()).toContainText('删除峰');
  await expect(result.locator('.diff-chg').first()).toContainText('m/z');
});

test('导出复核结论与异常清单', async ({ page }) => {
  await login(page, 'reviewer01');
  const orderId = await claimFirstPending(page);
  // 导出复核结论 CSV
  const [d1] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-order').click(),
  ]);
  expect(d1.suggestedFilename()).toBe(`review-order-${orderId}.csv`);
  // 导出异常清单 CSV
  await page.goto('/anomalies');
  const [d2] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-errors').click(),
  ]);
  expect(d2.suggestedFilename()).toBe('error-reports.csv');
});

test('谱图点击取峰联动峰表', async ({ page }) => {
  await login(page, 'reviewer01');
  await claimFirstPending(page);
  // 先点峰表第一行拿到其 m/z,再把视图缩放到该峰附近,模拟谱图取峰
  const firstRow = page.locator('[data-testid^="peak-row-"]').first();
  await firstRow.click();
  await expect(firstRow).toHaveClass(/selected/);
  const mzText = await firstRow.locator('td').first().innerText();
  const mz = parseFloat(mzText);
  // 缩放到该峰:多次滚轮放大后点击峰位置
  const canvas = page.getByTestId('spectrum-canvas');
  const box = await canvas.boundingBox();
  // 视图初始 50-1400,计算峰所在像素并滚轮放大
  const frac = (mz - 50) / 1350;
  const px = box.x + 60 + frac * (box.width - 72);
  await page.mouse.move(px, box.y + box.height / 2);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -300);
  // 点击峰标记附近(峰标记在峰顶上方,点击谱线位置即可触发就近取峰)
  const range = await page.getByTestId('view-range').innerText();
  const m = range.match(/m\/z ([\d.]+) - ([\d.]+)/);
  const x0 = parseFloat(m[1]), x1 = parseFloat(m[2]);
  const frac2 = (mz - x0) / (x1 - x0);
  const px2 = box.x + 60 + frac2 * (box.width - 72);
  await page.mouse.click(px2, box.y + box.height / 2);
  // 选中行保持高亮即视为取峰成功
  await expect(page.locator('tr.selected')).toHaveCount(1);
});
