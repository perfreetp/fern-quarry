// @ts-check
// 异常回溯:自动上报(页面报错/慢接口)、按接口名与样本号筛选、操作轨迹回放、跳转复核单
const { test, expect, login, resetDb, claimFirstPending } = require('./helpers');

test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ request }) => resetDb(request));

test('页面报错与慢接口自动上报并携带操作上下文', async ({ page }) => {
  await login(page, 'reviewer01');
  // 进入工作台产生操作轨迹(领取、选中峰、改峰名)
  const orderId = await claimFirstPending(page);
  const nameInput = page.locator('[data-testid^="name-input-"]').first();
  const peakId = (await nameInput.getAttribute('data-testid')).replace('name-input-', '');
  await nameInput.fill('回放验证峰');
  await page.getByTestId(`grade-${peakId}`).selectOption('可疑');
  await page.getByTestId(`save-peak-${peakId}`).click();
  await expect(page.getByTestId('save-msg')).toBeVisible();
  // 触发一次页面报错(带工作台上下文:样本号+复核单号)
  await page.evaluate(() => {
    window.dispatchEvent(new ErrorEvent('error', { message: '模拟工作台运行时报错' }));
  });
  // 触发一次慢接口(走受监控的 api 封装)
  await page.evaluate(() => window.__api('/api/slow?ms=900'));
  await page.waitForTimeout(600);

  // 异常回溯页:能看到两类上报
  await page.goto('/anomalies');
  await expect(page.locator('[data-testid^="error-row-"]', { hasText: '模拟工作台运行时报错' })).toBeVisible();
  await expect(page.locator('[data-testid^="error-row-"]', { hasText: '慢接口' }).first()).toBeVisible();

  // 按样本号筛选
  await page.getByTestId('filter-sample').fill('S20261201-001');
  const rows = page.locator('[data-testid^="error-row-"]');
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(rows.nth(i)).toContainText('S20261201-001');
  await page.getByTestId('filter-sample').fill('');

  // 按接口名筛选
  await page.getByTestId('filter-api').fill('/api/slow');
  await expect(page.locator('[data-testid^="error-row-"]').first()).toContainText('/api/slow');
  await expect(page.locator('[data-testid^="error-row-"]', { hasText: '模拟工作台' })).toHaveCount(0);
  await page.getByTestId('filter-api').fill('');

  // 回放:出错前几步点选与改峰记录
  const errRow = page.locator('[data-testid^="error-row-"]', { hasText: '模拟工作台运行时报错' });
  await errRow.locator('[data-testid^="detail-"]').click();
  await expect(page.getByTestId('error-detail')).toBeVisible();
  const steps = page.locator('[data-testid^="trail-step-"]');
  expect(await steps.count()).toBeGreaterThan(1);
  await expect(page.getByTestId('error-detail')).toContainText('回放验证峰'); // 改了哪个峰
  await expect(page.getByTestId('error-detail')).toContainText('领取'); // 出错前的点选

  // 跳转到对应复核单
  await page.getByTestId('detail-jump').click();
  await expect(page).toHaveURL(new RegExp(`/workbench/${orderId}`));
});

test('状态页自检按钮触发上报', async ({ page }) => {
  await login(page, 'tech01');
  await page.goto('/status');
  await page.getByTestId('trigger-slow').click();
  await expect(page.getByTestId('self-msg')).toContainText('慢接口已触发');
  await page.getByTestId('trigger-500').click();
  await expect(page.getByTestId('self-msg')).toContainText('接口500已触发');
  await page.goto('/anomalies');
  await expect(page.locator('[data-testid^="error-row-"]', { hasText: '/api/slow' })).toBeVisible();
  await expect(page.locator('[data-testid^="error-row-"]', { hasText: '/api/boom' })).toBeVisible();
});
