// @ts-check
// 退回重审流程:主管退回(意见挂到具体峰位) → 状态变退回 → 复核人重新领取
const { test, expect, login, resetDb, claimFirstPending, gradeAllPeaks } = require('./helpers');

test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ request }) => resetDb(request));

test('主管退回重审,意见挂到具体峰位,复核人重新领取', async ({ page }) => {
  // 复核人完成复核并提交
  await login(page, 'reviewer01');
  const orderId = await claimFirstPending(page);
  await gradeAllPeaks(page);
  await page.getByTestId('conclusion-input').fill('复核完成');
  await page.getByTestId('submit-conclusion').click();
  await expect(page.locator('text=结论已提交')).toBeVisible();

  // 主管退回,意见挂到第一个峰
  await page.getByTestId('logout').click();
  await login(page, 'boss01');
  await page.goto(`/workbench/${orderId}`);
  const returnInput = page.locator('[data-testid^="return-input-"]').first();
  const peakId = (await returnInput.getAttribute('data-testid')).replace('return-input-', '');
  await returnInput.fill('该峰定性依据不足,请补充碎片离子信息');
  await page.getByTestId('judge-comment').fill('整体退回,请复核污染峰');
  await page.getByTestId('return-btn').click();
  await expect(page.getByTestId('wb-status')).toHaveText('退回');
  // 退回意见挂在对应峰行
  await expect(page.getByTestId(`rc-${peakId}`)).toContainText('定性依据不足');
  await expect(page.locator('[data-testid^="event-"]', { hasText: '退回重审' })).toContainText('boss01');

  // 复核人重新领取,状态回到复核中,退回意见仍可见
  await page.getByTestId('logout').click();
  await login(page, 'reviewer01');
  await page.goto(`/workbench/${orderId}`);
  await expect(page.getByTestId(`rc-${peakId}`)).toBeVisible();
  await page.getByTestId('wb-claim').click();
  await expect(page.getByTestId('wb-status')).toHaveText('复核中');
  await expect(page.locator('[data-testid^="event-"]', { hasText: '重新领取' })).toContainText('reviewer01');
});

test('种子数据中的退回单展示历史退回意见', async ({ page }) => {
  await login(page, 'reviewer01');
  await page.goto('/orders');
  const returnedRow = page.locator('tr', { has: page.locator('[data-testid^="order-status-"]', { hasText: '退回' }) }).first();
  await returnedRow.locator('[data-testid^="open-"]').click();
  await expect(page).toHaveURL(/\/workbench\/\d+/);
  await expect(page.locator('[data-testid^="rc-"]').first()).toContainText('DEHP');
});
