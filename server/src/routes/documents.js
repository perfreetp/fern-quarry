/**
 * server/src/routes/documents.js
 * 文献登记单:登记、列表、详情、修改、删除;提交时服务端按模板复验。
 */
import {
  getDb, nowIso, insertAudit, rowToDocument,
} from '../db.js';
import { requireUser } from './auth.js';
import { HttpErrorShim, nextNo, loadDocument } from './helpers.js';
import { validateTemplate } from '../../../shared/engine.js';
import { registrationTemplate } from '../../../shared/templates/registration.js';

export function registerDocumentRoutes(app) {
  const docListSql = `
    SELECT d.*,
      (SELECT COUNT(*) FROM annotation_tasks t WHERE t.document_id = d.id) AS task_count,
      u.display_name AS creator_name
    FROM documents d
    LEFT JOIN users u ON u.id = d.created_by
  `;

  const decorate = (row) => ({
    ...rowToDocument(row),
    taskCount: row.task_count,
    creatorName: row.creator_name,
  });

  // 列表:状态/关键词筛选 + 分页
  app.get('/api/documents', (ctx) => {
    requireUser(ctx.headers);
    const { status, keyword, page = 1, pageSize = 10 } = ctx.query;
    const where = [];
    const args = [];
    if (status) {
      where.push('d.status = ?');
      args.push(status);
    }
    if (keyword) {
      where.push('(d.title LIKE ? OR d.doc_no LIKE ?)');
      const like = `%${keyword}%`;
      args.push(like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(Number(pageSize) || 10, 100);
    const offset = ((Number(page) || 1) - 1) * limit;
    const total = getDb()
      .prepare(`SELECT COUNT(*) c FROM documents d ${whereSql}`)
      .get(...args).c;
    const items = getDb()
      .prepare(`${docListSql} ${whereSql} ORDER BY d.id DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset)
      .map(decorate);
    ctx.json(200, { items, total, page: Number(page) || 1, pageSize: limit });
  });

  app.get('/api/documents/:id', (ctx) => {
    requireUser(ctx.headers);
    const row = loadDocument(ctx.params.id);
    const tasks = getDb()
      .prepare(
        `SELECT t.*, u.display_name AS assignee_name
         FROM annotation_tasks t LEFT JOIN users u ON u.id = t.assignee_id
         WHERE t.document_id = ? ORDER BY t.id`,
      )
      .all(row.id)
      .map((r) => ({ ...r, assigneeName: r.assignee_name }));
    ctx.json(200, { document: decorate(row), tasks });
  });

  // 新建登记单(草稿状态,不做必填强校验)
  app.post('/api/documents', (ctx) => {
    const user = requireUser(ctx.headers);
    const { formData = {}, title } = ctx.body || {};
    const docNo = nextNo('REG', 'documents', 'doc_no');
    const finalTitle = title || formData.reg_title || '未命名文献';
    const result = getDb()
      .prepare(
        `INSERT INTO documents (doc_no, title, status, tpl_version, form_data, created_by, created_at, updated_at)
         VALUES (?, ?, 'draft', 1, ?, ?, ?, ?)`,
      )
      .run(docNo, finalTitle, JSON.stringify(formData), user.id, nowIso(), nowIso());
    const id = Number(result.lastInsertRowid);
    insertAudit({
      entityType: 'document', entityId: id, action: 'create', toStatus: 'draft',
      detail: { docNo }, operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(201, { document: decorate(loadDocument(id)) });
  });

  // 修改草稿/退回单据的字段
  app.patch('/api/documents/:id', (ctx) => {
    const user = requireUser(ctx.headers);
    const row = loadDocument(ctx.params.id);
    if (!['draft', 'returned', 'pending_annotation'].includes(row.status)) {
      throw new HttpErrorShim(409, `登记单当前状态「${row.status}」不可编辑`, { currentStatus: row.status });
    }
    const formData = { ...JSON.parse(row.form_data || '{}'), ...(ctx.body.formData || {}) };
    const title = ctx.body.title || formData.reg_title || row.title;
    getDb()
      .prepare('UPDATE documents SET form_data = ?, title = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(formData), title, nowIso(), row.id);
    insertAudit({
      entityType: 'document', entityId: row.id, action: 'update', fromStatus: row.status,
      toStatus: row.status, detail: { fields: Object.keys(ctx.body.formData || {}) },
      operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(200, { document: decorate(loadDocument(row.id)) });
  });

  // 提交登记单:服务端按模板复验,通过后进入待标注
  app.post('/api/documents/:id/submit', (ctx) => {
    const user = requireUser(ctx.headers);
    const row = loadDocument(ctx.params.id);
    if (!['draft', 'returned'].includes(row.status)) {
      throw new HttpErrorShim(409, `登记单当前状态「${row.status}」,不能提交`, { currentStatus: row.status });
    }
    const formData = { ...JSON.parse(row.form_data || '{}'), ...(ctx.body.formData || {}) };
    const result = validateTemplate(registrationTemplate, formData);
    if (!result.valid) {
      ctx.json(422, { error: '校验未通过,请修正后再提交', validation: result });
      return;
    }
    getDb()
      .prepare("UPDATE documents SET status = 'pending_annotation', form_data = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(formData), nowIso(), row.id);
    insertAudit({
      entityType: 'document', entityId: row.id, action: 'submit',
      fromStatus: row.status, toStatus: 'pending_annotation',
      detail: { errorCount: 0 }, operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(200, { document: decorate(loadDocument(row.id)) });
  });

  app.post('/api/documents/:id/delete', (ctx) => {
    const user = requireUser(ctx.headers);
    const row = loadDocument(ctx.params.id);
    const taskCount = getDb()
      .prepare('SELECT COUNT(*) c FROM annotation_tasks WHERE document_id = ?')
      .get(row.id).c;
    if (taskCount > 0) {
      throw new HttpErrorShim(409, `该登记单下还有 ${taskCount} 张标注任务单,不能删除`);
    }
    getDb().prepare('DELETE FROM documents WHERE id = ?').run(row.id);
    insertAudit({
      entityType: 'document', entityId: row.id, action: 'delete',
      fromStatus: row.status, detail: { docNo: row.doc_no },
      operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(200, { ok: true });
  });
}
