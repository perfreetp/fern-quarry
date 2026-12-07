/**
 * server/src/routes/common.js
 * 用户、模板、审计日志、仪表盘接口。
 */
import { getDb, parseJson, nowIso } from '../db.js';
import { currentUser, requireUser } from './auth.js';
import { HttpErrorShim } from './helpers.js';

export function registerCommonRoutes(app) {
  // 当前登录用户(未登录返回 null,由前端引导切换身份)
  app.get('/api/me', (ctx) => {
    ctx.json(200, { user: currentUser(ctx.headers) });
  });

  app.get('/api/users', (ctx) => {
    requireUser(ctx.headers);
    const items = getDb()
      .prepare('SELECT id, username, display_name, role, created_at FROM users ORDER BY id')
      .all();
    ctx.json(200, { items });
  });

  app.get('/api/templates/:key', (ctx) => {
    requireUser(ctx.headers);
    const row = getDb()
      .prepare('SELECT * FROM templates WHERE tpl_key = ? ORDER BY version DESC LIMIT 1')
      .get(ctx.params.key);
    if (!row) throw new HttpErrorShim(404, `模板 ${ctx.params.key} 不存在`);
    ctx.json(200, {
      key: row.tpl_key,
      name: row.name,
      version: row.version,
      template: parseJson(row.content, {}),
    });
  });

  // 审计日志:支持按实体类型/实体 id 过滤
  app.get('/api/audit-logs', (ctx) => {
    requireUser(ctx.headers);
    const { entityType, entityId, limit } = ctx.query;
    const where = [];
    const args = [];
    if (entityType) {
      where.push('entity_type = ?');
      args.push(entityType);
    }
    if (entityId) {
      where.push('entity_id = ?');
      args.push(Number(entityId));
    }
    const sql = `
      SELECT * FROM audit_logs ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY id DESC LIMIT ?`;
    args.push(Math.min(Number(limit) || 100, 500));
    const items = getDb()
      .prepare(sql)
      .all(...args)
      .map((r) => ({ ...r, detail: parseJson(r.detail, {}) }));
    ctx.json(200, { items });
  });

  // 仪表盘:各状态单据计数 + 最近动态
  app.get('/api/dashboard', (ctx) => {
    const user = requireUser(ctx.headers);
    const d = getDb();
    const count = (sql, ...args) => d.prepare(sql).get(...args).c;
    const stats = {
      documents: {
        total: count('SELECT COUNT(*) c FROM documents'),
        pendingAnnotation: count("SELECT COUNT(*) c FROM documents WHERE status = 'pending_annotation'"),
        pendingReview: count("SELECT COUNT(*) c FROM documents WHERE status = 'pending_review'"),
        returned: count("SELECT COUNT(*) c FROM documents WHERE status = 'returned'"),
        reviewed: count("SELECT COUNT(*) c FROM documents WHERE status = 'reviewed'"),
      },
      tasks: {
        total: count('SELECT COUNT(*) c FROM annotation_tasks'),
        pendingAnnotation: count("SELECT COUNT(*) c FROM annotation_tasks WHERE status = 'pending_annotation'"),
        pendingReview: count("SELECT COUNT(*) c FROM annotation_tasks WHERE status = 'pending_review'"),
        approved: count("SELECT COUNT(*) c FROM annotation_tasks WHERE status = 'approved'"),
        returned: count("SELECT COUNT(*) c FROM annotation_tasks WHERE status = 'returned'"),
        mine: count('SELECT COUNT(*) c FROM annotation_tasks WHERE assignee_id = ?', user.id),
      },
      reviews: count('SELECT COUNT(*) c FROM review_opinions'),
    };
    const recentLogs = d
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12')
      .all()
      .map((r) => ({ ...r, detail: parseJson(r.detail, {}) }));
    ctx.json(200, { stats, recentLogs, now: nowIso() });
  });
}
