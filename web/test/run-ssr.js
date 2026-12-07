/**
 * test/run-ssr.js —— 以中间件模式启动 Vite(自动套用 vite.config.js 的别名与插件),
 * 用 ssrLoadModule 执行组件测试,结束后关闭。
 */
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});
try {
  await vite.ssrLoadModule('/test/ssr-check.js');
} finally {
  await vite.close();
}
