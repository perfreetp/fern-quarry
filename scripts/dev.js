/**
 * scripts/dev.js
 * 一条命令并行启动后端 API(4173)与前端 Vite(5173),统一前缀输出。
 * 全部用 node 可执行文件直接拉起 JS 入口,不经过 shell,
 * 避免 Windows 上带空格路径的引号问题,也不依赖 npm/npx 可执行脚本。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const colors = { api: '\x1b[36m', web: '\x1b[35m', reset: '\x1b[0m' };

function run(name, entry, cwd) {
  const child = spawn(process.execPath, entry, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `${colors[name]}[${name}]${colors.reset}`;
  for (const stream of ['stdout', 'stderr']) {
    child[stream].on('data', (chunk) => {
      String(chunk)
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => console.log(`${prefix} ${line}`));
    });
  }
  child.on('exit', (code) => {
    console.log(`${prefix} 进程退出,code=${code}`);
    process.exit(code ?? 0);
  });
  return child;
}

const children = [
  run('api', ['--no-warnings', resolve(root, 'server/src/server.js')], root),
  run('web', [resolve(root, 'web/node_modules/vite/bin/vite.js')], resolve(root, 'web')),
];

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const c of children) c.kill();
    process.exit(0);
  });
}
