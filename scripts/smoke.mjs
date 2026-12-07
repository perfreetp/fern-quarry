/**
 * 端到端冒烟:启动 vite preview,驱动九个功能点的主链路,截图。
 * 用法:node scripts/smoke.mjs  (需先 npm run build)
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 4789;
const URL = `http://localhost:${PORT}/`;
const SHOTS = 'shots';
mkdirSync(SHOTS, { recursive: true });

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'],
  { stdio: 'pipe' },
);
const killServer = () => {
  try {
    spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  } catch { /* 已退出 */ }
};
await new Promise((resolve, reject) => {
  const to = setTimeout(() => reject(new Error('preview server timeout')), 20000);
  server.stdout.on('data', (d) => {
    process.stdout.write(`[preview] ${d}`);
    if (String(d).includes('Local')) {
      clearTimeout(to);
      resolve();
    }
  });
  server.stderr.on('data', (d) => process.stderr.write(`[preview-err] ${d}`));
  server.on('exit', (code) => reject(new Error(`preview exited ${code}`)));
});

const errors = [];
let failed = 0;
const check = (name, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failed++;
};

try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__motif?.engine, null, { timeout: 10000 });
  check('页面加载,引擎就绪', true);

  // 等字体
  await page.waitForTimeout(1500);

  // 1. 载入示例底稿
  await page.locator('region-canvas').locator('#sample').click();
  check('示例底稿载入', await page.evaluate(() => window.__motif.engine.hasArtwork));

  // 2. 圈样:在底稿上框选一块(底稿居中于 1400x1000 画布)
  await page.locator('region-canvas').locator('[data-mode="capture"]').click();
  const cv = page.locator('region-canvas').locator('canvas');
  const box = await cv.boundingBox();
  const sx = (lx) => box.x + (lx / 1400) * box.width;
  const sy = (ly) => box.y + (ly / 1000) * box.height;
  await page.mouse.move(sx(430), sy(380));
  await page.mouse.down();
  await page.mouse.move(sx(560), sy(520), { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const unitCount = await page.evaluate(() => window.__motif.store.project.units.length);
  check('圈样生成单元', unitCount >= 1);

  // 3. 添加幡帐预设(3 区域 + 2 接缝)
  await page.locator('region-canvas').locator('#preset-banner').click();
  await page.waitForTimeout(300);
  const counts = await page.evaluate(() => ({
    r: window.__motif.store.project.regions.length,
    s: window.__motif.store.project.seams.length,
  }));
  check('幡帐预设:3 区域 2 接缝', counts.r === 3 && counts.s === 2);

  // 4. 拖拽单元到主幅区域(HTML5 DnD)
  const card = page.locator('unit-library').locator('.card').first();
  await card.dragTo(cv, { targetPosition: { x: box.width / 2, y: box.height / 2 } });
  await page.waitForTimeout(400);
  const assigned = await page.evaluate(() => {
    const p = window.__motif.store.project;
    return p.regions.filter((r) => r.unitId).length;
  });
  check('单元拖入区域', assigned >= 1);

  // 5. 疏密滑块
  await page.locator('inspector-panel').locator('input[data-k="density"]').fill('2');
  await page.waitForTimeout(300);
  const density = await page.evaluate(() => {
    const p = window.__motif.store.project;
    return p.regions.find((r) => r.unitId)?.fill.density;
  });
  check('疏密滑块生效', Math.abs(density - 2) < 0.01);

  // 6. 镜像 + 旋转
  await page.locator('inspector-panel').locator('select[data-k="mirror"]').selectOption('both');
  await page.waitForTimeout(300);

  // 7. 接缝自动对齐:给左缘也赋同一单元,错位应被自动校正
  await page.evaluate(() => {
    const p = window.__motif.store.project;
    const unit = p.units[0];
    const left = p.regions.find((r) => r.name.includes('左缘'));
    const main = p.regions.find((r) => r.name.includes('主幅'));
    window.__motif.store.setRegionUnit(left.id, unit.id);
    window.__motif.store.updateFill(left.id, { offsetY: 13 });
    window.__motif.store.setRegionUnit(main.id, unit.id);
  });
  await page.waitForTimeout(400);
  const seamAligned = await page.evaluate(() => {
    const infos = window.__motif.engine.getSeamInfos();
    return infos.length > 0 && infos.every((i) => i.aligned);
  });
  check('接缝自动对齐', seamAligned);

  // 8. 文字单元生成
  await page.locator('text-panel').locator('#gen').click();
  await page.waitForTimeout(500);
  const textUnits = await page.evaluate(
    () => window.__motif.store.project.units.filter((u) => u.category === 'text').length,
  );
  check('文字字形转单元', textUnits >= 2);

  // 9. 颜色联动:改单元色,两处区域都重渲染(不报错即可,渲染断言交给截图)
  await page.evaluate(() => {
    const p = window.__motif.store.project;
    const u = p.units[0];
    const role = Object.keys(u.colors)[0];
    window.__motif.store.setUnitColor(u.id, role, '#ff0000');
  });
  await page.waitForTimeout(300);

  // 9b. 缩略图与导出贴图必须有实际内容(防空壳 SVG 回归)
  const svgLens = await page.evaluate(() => {
    const { store, engine } = window.__motif;
    const p = store.project;
    const thumb = engine.makeThumbnail(p.units[0]);
    const tex = engine.exportRegionSVG(p, p.regions.find((r) => r.unitId));
    return { thumb: thumb.length, tex: tex?.length ?? 0 };
  });
  check('缩略图 SVG 有内容', svgLens.thumb > 500);
  check('区域贴图 SVG 有内容', svgLens.tex > 2000);

  // 10. 导出 zip
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.locator('export-panel').locator('#export').click(),
  ]);
  const path = await download.path();
  const buf = (await import('node:fs')).readFileSync(path);
  check('导出 zip(PK 头)', buf[0] === 0x50 && buf[1] === 0x4b);
  check('zip 含 manifest', buf.includes(Buffer.from('manifest.json')));

  await page.screenshot({ path: `${SHOTS}/final.png`, fullPage: true });
  check('控制台无错误', errors.length === 0);
  if (errors.length) console.log('控制台错误:\n' + errors.join('\n'));

  await browser.close();
} finally {
  killServer();
}

console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);
