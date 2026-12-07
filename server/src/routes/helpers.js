/**
 * server/src/routes/helpers.js
 * 路由公共工具:HttpError 转发、编号生成、状态守卫。
 */
import { HttpError } from '../http.js';
import { getDb, nowIso, TASK_STATUSES } from '../db.js';

export { getDb, nowIso };
export class HttpErrorShim extends HttpError {}

/**
 * 生成业务编号,形如 TASK-2026-0007。
 * 注意:后缀按数值取最大值,不能依赖字符串排序(历史数据可能存在不同补零宽度)。
 */
export function nextNo(prefix, table, column) {
  const year = new Date().getFullYear();
  const like = `${prefix}-${year}-%`;
  const rows = getDb()
    .prepare(`SELECT ${column} AS no FROM ${table} WHERE ${column} LIKE ?`)
    .all(like);
  let maxSeq = 0;
  for (const row of rows) {
    const tail = Number(String(row.no).split('-').pop());
    if (Number.isInteger(tail) && tail > maxSeq) maxSeq = tail;
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function assertTaskStatusAllowed(current, allowed, action) {
  if (!allowed.includes(current)) {
    throw new HttpErrorShim(409, `当前任务状态为「${current}」,无法执行「${action}」`, {
      currentStatus: current,
      allowedStatuses: allowed,
    });
  }
}

export function loadTask(taskId) {
  const task = getDb().prepare('SELECT * FROM annotation_tasks WHERE id = ?').get(Number(taskId));
  if (!task) throw new HttpErrorShim(404, '标注任务单不存在');
  return task;
}

export function loadDocument(docId) {
  const doc = getDb().prepare('SELECT * FROM documents WHERE id = ?').get(Number(docId));
  if (!doc) throw new HttpErrorShim(404, '文献登记单不存在');
  return doc;
}

export { TASK_STATUSES };
