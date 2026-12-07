/**
 * server/src/server.js
 * 零依赖本地模拟接口服务入口(Node 内置 http + node:sqlite)。
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { openDb } from './db.js';
import { createApp } from './http.js';
import { registerCommonRoutes } from './routes/common.js';
import { registerDocumentRoutes } from './routes/documents.js';
import { registerTaskRoutes } from './routes/tasks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.APP_DB || resolve(__dirname, '../data/app.db');
const PORT = Number(process.env.API_PORT) || 4173;

if (!existsSync(dbPath)) {
  console.error(`数据库不存在:${dbPath}\n请先执行:npm run seed:reset`);
  process.exit(1);
}

openDb(dbPath);
const app = createApp();
registerCommonRoutes(app);
registerDocumentRoutes(app);
registerTaskRoutes(app);

app.listen(PORT, () => {
  console.log(`[api] 模拟接口服务已启动:http://localhost:${PORT}`);
  console.log(`[api] SQLite:${dbPath}`);
});
