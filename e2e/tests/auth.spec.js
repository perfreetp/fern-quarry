// @ts-check
// 登录与复核单列表
const { test, expect, login, resetDb } = require('./helpers');

test.beforeEach(async ({ request }) => resetDb(request));

test('未登录访问自动跳转登录页', async ({ page }) => {
  await page.goto('/orders');
  await expect(page).toHaveURL(/\/login/);
});

test('三种角色均可登录并进入复核单列表', async ({ page }) => {
  for (const [u, name] of [['tech01', '王实验'], ['reviewer01', '李复核'], ['boss01', '赵主管']]) {
    await login(page, u);
    await expect(page.getByTestId('current-user')).toContainText(name);
    await page.getByTestId('logout').click();
    await expect(page).toHaveURL(/\/login/);
  }
});

test('错误密码提示登录失败', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-username').fill('reviewer01');
  await page.getByTestId('login-password').fill('wrong');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-error')).toContainText('用户名或密码错误');
});

test('复核单列表展示与状态筛选', async ({ page }) => {
  await login(page, 'reviewer01');
  await expect(page.getByTestId('order-table')).toBeVisible();
  // 种子数据覆盖 待复核/复核中/退回 三种状态
  await expect(page.locator('[data-testid^="order-status-"]', { hasText: '待复核' }).first()).toBeVisible();
  await expect(page.locator('[data-testid^="order-status-"]', { hasText: '复核中' }).first()).toBeVisible();
  await expect(page.locator('[data-testid^="order-status-"]', { hasText: '退回' }).first()).toBeVisible();
  // 按状态筛选(种子数据恰有 2 张待复核单)
  await page.getByTestId('tab-待复核').click();
  const statuses = page.locator('[data-testid^="order-status-"]');
  await expect(statuses).toHaveCount(2);
  for (let i = 0; i < 2; i++) await expect(statuses.nth(i)).toHaveText('待复核');
});
