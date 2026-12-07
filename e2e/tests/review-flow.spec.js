// @ts-check
// 关键流程:领取复核单 → 叠加谱图缩放取峰 → 标注峰名丰度 → 逐峰定级 → 提交结论 → 主管通过
const { test, expect, login, resetDb, claimFirstPending, gradeAllPeaks } = require('./helpers');

test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ request }) => resetDb(request));

test('复核全流程:领取→取峰→标注→定级→提交→主管通过', async ({ page }) => {
  // 1. 复核人登录并领取复核单
  await login(page, 'reviewer01');
  const orderId = await claimFirstPending(page);
  await expect(page.getByTestId('wb-status')).toHaveText('复核中');

  // 2. 叠加谱图渲染,滚轮缩放后 m/z 范围变化
  const canvas = page.getByTestId('spectrum-canvas');
  await expect(canvas).toBeVisible();
  const rangeBefore = await page.getByTestId('view-range').innerText();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await expect(page.getByTestId('view-range')).not.toHaveText(rangeBefore);

  // 3. 游标联动读数
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2);
  await expect(page.getByTestId('cursor-readout')).toContainText('m/z');
  await expect(page.getByTestId('cursor-readout')).toContainText('样本谱图');
  await expect(page.getByTestId('cursor-readout')).toContainText('对照谱图');

  // 4. 点击峰表行选中峰(联动高亮)
  const firstRow = page.locator('[data-testid^="peak-row-"]').first();
  await firstRow.click();
  await expect(firstRow).toHaveClass(/selected/);

  // 5. 可疑峰自动标注并说明判定原因
  const susBadges = page.locator('[data-testid^="sus-"]');
  expect(await susBadges.count()).toBeGreaterThan(0);
  await expect(page.locator('text=低于噪声阈值').first()).toBeVisible();
  await expect(page.locator('text=超出常规代谢物范围').first()).toBeVisible();
  await expect(page.locator('text=疑似污染').first()).toBeVisible();

  // 6. 标注峰名与丰度
  const nameInput = page.locator('[data-testid^="name-input-"]').first();
  const peakTestId = await nameInput.getAttribute('data-testid');
  const peakId = peakTestId.replace('name-input-', '');
  await nameInput.fill('目标代谢物X');
  await page.getByTestId(`ab-input-${peakId}`).fill('123456');
  await page.getByTestId(`grade-${peakId}`).selectOption('可疑');
  await page.getByTestId(`note-${peakId}`).fill('需复测确认');
  await page.getByTestId(`save-peak-${peakId}`).click();
  await expect(page.getByTestId('save-msg')).toBeVisible();

  // 7. 其余峰全部定级后提交结论
  await gradeAllPeaks(page);
  await page.getByTestId('conclusion-input').fill('样本整体合格,1个峰需复测');
  await page.getByTestId('submit-conclusion').click();
  await expect(page.locator('text=结论已提交,待主管审阅')).toBeVisible();

  // 8. 主管登录审阅通过
  await page.getByTestId('logout').click();
  await login(page, 'boss01');
  await page.goto(`/workbench/${orderId}`);
  await page.getByTestId('judge-comment').fill('复核结论认可,予以通过');
  await page.getByTestId('approve-btn').click();
  await expect(page.getByTestId('wb-status')).toHaveText('通过');

  // 9. 流转记录包含操作人与时间
  await expect(page.locator('[data-testid^="event-"]', { hasText: '领取复核单' })).toContainText('reviewer01');
  await expect(page.locator('[data-testid^="event-"]', { hasText: '提交复核结论' })).toContainText('reviewer01');
  await expect(page.locator('[data-testid^="event-"]', { hasText: '审阅通过' })).toContainText('boss01');
});

test('未定级完不能提交结论', async ({ page }) => {
  await login(page, 'reviewer01');
  await claimFirstPending(page);
  await page.getByTestId('conclusion-input').fill('尝试提前提交');
  await page.getByTestId('submit-conclusion').click();
  await expect(page.getByTestId('err-msg')).toContainText('未定级');
});
