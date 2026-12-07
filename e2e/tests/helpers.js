// @ts-check
// 公共辅助:登录 + 重置数据
const { test, expect } = require('@playwright/test');

async function resetDb(request) {
  await request.post('/api/test/reset');
}

async function login(page, username) {
  await page.goto('/login');
  await page.getByTestId('login-username').fill(username);
  await page.getByTestId('login-password').fill('123456');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/orders/);
}

/** 在列表页"待复核"页签领取指定单号并进入工作台 */
async function claimOrder(page, id) {
  await page.goto('/orders');
  await page.getByTestId('tab-待复核').click();
  await page.getByTestId(`claim-${id}`).click();
  await expect(page).toHaveURL(new RegExp(`/workbench/${id}`));
  await expect(page.getByTestId('wb-status')).toHaveText('复核中');
  return String(id);
}

/** 复核人领取第一张待复核单并进入工作台,返回单号 */
async function claimFirstPending(page) {
  return claimOrder(page, 1);
}

/** 给所有峰定级并保存(满足提交前置条件) */
async function gradeAllPeaks(page) {
  const selects = page.locator('[data-testid^="grade-"]');
  const n = await selects.count();
  for (let i = 0; i < n; i++) {
    const sel = selects.nth(i);
    await sel.selectOption('正常');
    const id = await sel.getAttribute('data-testid');
    const peakId = id.replace('grade-', '');
    await page.getByTestId(`save-peak-${peakId}`).click();
  }
  await expect(page.getByTestId('save-msg').last()).toBeVisible();
}

module.exports = { test, expect, login, resetDb, claimFirstPending, claimOrder, gradeAllPeaks };
