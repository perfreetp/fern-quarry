/**
 * server/src/routes/auth.js
 * 本地模拟认证:前端在请求头 x-user-id 携带用户 id,无状态、无密码。
 */
import { getDb, HttpErrorShim } from './helpers.js';

export function currentUser(headers) {
  const raw = headers['x-user-id'];
  if (!raw) return null;
  const id = Number(raw);
  if (!Number.isInteger(id)) return null;
  return getDb().prepare('SELECT id, username, display_name, role FROM users WHERE id = ?').get(id) || null;
}

export function requireUser(headers) {
  const user = currentUser(headers);
  if (!user) throw new HttpErrorShim(401, '未选择登录用户,请先在右上角切换身份');
  return user;
}

export function requireRole(headers, roles) {
  const user = requireUser(headers);
  if (!roles.includes(user.role)) {
    throw new HttpErrorShim(403, `当前角色「${user.role}」无权执行该操作,需要:${roles.join(' / ')}`);
  }
  return user;
}
