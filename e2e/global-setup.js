// 全局准备:构建前端,保证服务启动时 dist 是最新的
const { execSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function globalSetup() {
  const webDir = path.join(__dirname, '..', 'web');
  console.log('[global-setup] 构建前端…');
  execSync('npm run build', { cwd: webDir, stdio: 'inherit' });
};
