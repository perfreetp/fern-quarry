/**
 * server/src/routes/tasks.js
 * 标注任务单全生命周期:
 *   创建(pending_annotation) → 草稿自动保存 → 提交生成版本(pending_review)
 *   → 核对通过(approved)/退回(returned)→ 可再次修改并提交新版本。
 * 每次状态变动写 audit_logs,核对意见单挂在具体 annotation_versions 上。
 */
import {
  getDb, nowIso, insertAudit, rowToTask, parseJson, deriveDocumentStatus,
} from '../db.js';
import { requireUser, requireRole } from './auth.js';
import { HttpErrorShim, nextNo, loadTask, loadDocument, assertTaskStatusAllowed } from './helpers.js';
import { validateTemplate } from '../../../shared/engine.js';
import { annotationTemplate } from '../../../shared/templates/annotation.js';

function refreshDocumentStatus(documentId) {
  const d = getDb();
  const statuses = d
    .prepare('SELECT status FROM annotation_tasks WHERE document_id = ?')
    .all(documentId)
    .map((r) => r.status);
  const derived = deriveDocumentStatus(statuses);
  d.prepare('UPDATE documents SET status = ?, updated_at = ? WHERE id = ?')
    .run(derived, nowIso(), documentId);
  return derived;
}

export function registerTaskRoutes(app) {
  const taskListSql = `
    SELECT t.*, d.doc_no AS doc_no, d.title AS doc_title,
           u.display_name AS assignee_name
    FROM annotation_tasks t
    JOIN documents d ON d.id = t.document_id
    LEFT JOIN users u ON u.id = t.assignee_id
  `;
  const decorate = (row) => ({ ...rowToTask(row), docNo: row.doc_no, docTitle: row.doc_title, assigneeName: row.assignee_name });

  // 列表:可按状态、登记单、指派人过滤
  app.get('/api/tasks', (ctx) => {
    const user = requireUser(ctx.headers);
    const { status, documentId, mine } = ctx.query;
    const where = [];
    const args = [];
    if (status) {
      where.push('t.status = ?');
      args.push(status);
    }
    if (documentId) {
      where.push('t.document_id = ?');
      args.push(Number(documentId));
    }
    if (mine === '1') {
      where.push('t.assignee_id = ?');
      args.push(user.id);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const items = getDb()
      .prepare(`${taskListSql} ${whereSql} ORDER BY t.updated_at DESC`)
      .all(...args)
      .map(decorate);
    ctx.json(200, { items });
  });

  // 详情:任务 + 草稿 + 全部版本 + 各版本核对意见
  app.get('/api/tasks/:id', (ctx) => {
    requireUser(ctx.headers);
    const task = loadTask(ctx.params.id);
    const d = getDb();
    const draftRow = d.prepare('SELECT * FROM task_drafts WHERE task_id = ?').get(task.id);
    const versions = d
      .prepare(
        `SELECT v.*, u.display_name AS submitter_name
         FROM annotation_versions v JOIN users u ON u.id = v.submitted_by
         WHERE v.task_id = ? ORDER BY v.version_no DESC`,
      )
      .all(task.id)
      .map((r) => ({
        id: r.id,
        taskId: r.task_id,
        versionNo: r.version_no,
        formData: parseJson(r.form_data, {}),
        validationSummary: parseJson(r.validation_summary, {}),
        submitterName: r.submitter_name,
        submittedAt: r.submitted_at,
      }));
    const reviews = d
      .prepare(
        `SELECT r.*, u.display_name AS reviewer_name
         FROM review_opinions r JOIN users u ON u.id = r.reviewer_id
         WHERE r.task_id = ? ORDER BY r.id DESC`,
      )
      .all(task.id)
      .map((r) => ({
        id: r.id,
        reviewNo: r.review_no,
        taskId: r.task_id,
        versionId: r.version_id,
        decision: r.decision,
        opinion: r.opinion,
        fieldComments: parseJson(r.field_comments, {}),
        reviewerName: r.reviewer_name,
        createdAt: r.created_at,
      }));
    ctx.json(200, {
      task: decorate(task),
      draft: draftRow ? { formData: parseJson(draftRow.form_data, {}), updatedAt: draftRow.updated_at } : null,
      versions,
      reviews,
    });
  });

  // 在某张文献登记单下创建标注任务单(一对多)
  app.post('/api/documents/:id/tasks', (ctx) => {
    const user = requireUser(ctx.headers);
    const doc = loadDocument(ctx.params.id);
    const assigneeId = ctx.body.assigneeId ? Number(ctx.body.assigneeId) : user.id;
    const assignee = getDb().prepare('SELECT id FROM users WHERE id = ?').get(assigneeId);
    if (!assignee) throw new HttpErrorShim(400, '指派人不存在');
    const taskNo = nextNo('TASK', 'annotation_tasks', 'task_no');
    const title = ctx.body.title || `标注:${doc.title}`.slice(0, 120);
    const result = getDb()
      .prepare(
        `INSERT INTO annotation_tasks
         (task_no, document_id, title, status, assignee_id, tpl_version, current_version_no, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'pending_annotation', ?, 1, 0, ?, ?, ?)`,
      )
      .run(taskNo, doc.id, title, assigneeId, user.id, nowIso(), nowIso());
    const taskId = Number(result.lastInsertRowid);
    insertAudit({
      entityType: 'task', entityId: taskId, action: 'create', toStatus: 'pending_annotation',
      detail: { taskNo, documentId: doc.id, docNo: doc.doc_no },
      operatorId: user.id, operatorName: user.display_name,
    });
    refreshDocumentStatus(doc.id);
    ctx.json(201, { task: decorate(loadTask(taskId)) });
  });

  // 指派/改派
  app.patch('/api/tasks/:id/assign', (ctx) => {
    const user = requireUser(ctx.headers);
    const task = loadTask(ctx.params.id);
    const assigneeId = Number(ctx.body.assigneeId);
    const assignee = getDb().prepare('SELECT id, display_name FROM users WHERE id = ?').get(assigneeId);
    if (!assignee) throw new HttpErrorShim(400, '指派人不存在');
    getDb().prepare('UPDATE annotation_tasks SET assignee_id = ?, updated_at = ? WHERE id = ?')
      .run(assigneeId, nowIso(), task.id);
    insertAudit({
      entityType: 'task', entityId: task.id, action: 'assign', fromStatus: task.status, toStatus: task.status,
      detail: { assigneeId, assigneeName: assignee.display_name },
      operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(200, { task: decorate(loadTask(task.id)) });
  });

  // 草稿自动保存:不做必填拦截,只做 JSON 结构与体积保护
  app.put('/api/tasks/:id/draft', (ctx) => {
    const user = requireUser(ctx.headers);
    const task = loadTask(ctx.params.id);
    assertTaskStatusAllowed(task.status, ['pending_annotation', 'returned'], '保存草稿');
    const formData = ctx.body.formData;
    if (!formData || typeof formData !== 'object' || Array.isArray(formData)) {
      throw new HttpErrorShim(400, 'formData 必须是对象');
    }
    const payload = JSON.stringify(formData);
    getDb()
      .prepare(
        `INSERT INTO task_drafts (task_id, form_data, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(task_id) DO UPDATE SET form_data = excluded.form_data, updated_at = excluded.updated_at`,
      )
      .run(task.id, payload, nowIso());
    getDb().prepare('UPDATE annotation_tasks SET updated_at = ? WHERE id = ?').run(nowIso(), task.id);
    insertAudit({
      entityType: 'task', entityId: task.id, action: 'autosave', fromStatus: task.status,
      toStatus: task.status, detail: { fields: Object.keys(formData).length, bytes: payload.length },
      operatorId: user.id, operatorName: user.display_name,
    });
    ctx.json(200, { ok: true, savedAt: nowIso() });
  });

  // 提交:服务端复验 → 通过则生成不可变新版本并流转到待核对
  app.post('/api/tasks/:id/submit', (ctx) => {
    const user = requireUser(ctx.headers);
    const task = loadTask(ctx.params.id);
    assertTaskStatusAllowed(task.status, ['pending_annotation', 'returned'], '提交标注');
    const d = getDb();

    // 以提交内容为准;未传则回落到草稿
    let formData = ctx.body.formData;
    if (!formData) {
      const draft = d.prepare('SELECT form_data FROM task_drafts WHERE task_id = ?').get(task.id);
      formData = draft ? parseJson(draft.form_data, {}) : {};
    }

    const result = validateTemplate(annotationTemplate, formData);
    if (!result.valid) {
      ctx.json(422, { error: '标注单校验未通过,已禁止提交', validation: result });
      return;
    }

    const versionNo = task.current_version_no + 1;
    const v = d
      .prepare(
        `INSERT INTO annotation_versions (task_id, version_no, form_data, validation_summary, submitted_by, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(task.id, versionNo, JSON.stringify(formData),
        JSON.stringify({ valid: true, errorCount: 0 }), user.id, nowIso());
    const versionId = Number(v.lastInsertRowid);

    d.prepare(
      "UPDATE annotation_tasks SET status = 'pending_review', current_version_no = ?, updated_at = ? WHERE id = ?",
    ).run(versionNo, nowIso(), task.id);
    // 提交后草稿保留(作为再次编辑的起点),核对退回时继续沿用
    insertAudit({
      entityType: 'task', entityId: task.id, action: 'submit',
      fromStatus: task.status, toStatus: 'pending_review',
      detail: { versionNo, versionId }, operatorId: user.id, operatorName: user.display_name,
    });
    refreshDocumentStatus(task.document_id);
    ctx.json(200, { task: decorate(loadTask(task.id)), versionId, versionNo });
  });

  // 核对意见单:通过 / 退回,绑定具体版本
  app.post('/api/tasks/:id/reviews', (ctx) => {
    const reviewer = requireRole(ctx.headers, ['reviewer', 'admin']);
    const task = loadTask(ctx.params.id);
    assertTaskStatusAllowed(task.status, ['pending_review'], '核对');
    const { decision, opinion = '', fieldComments = {} } = ctx.body || {};
    if (!['approved', 'returned'].includes(decision)) {
      throw new HttpErrorShim(400, 'decision 必须是 approved 或 returned');
    }
    if (decision === 'returned' && !String(opinion).trim()) {
      throw new HttpErrorShim(400, '退回时必须填写核对意见');
    }
    const d = getDb();
    const version = d
      .prepare('SELECT * FROM annotation_versions WHERE task_id = ? ORDER BY version_no DESC LIMIT 1')
      .get(task.id);
    if (!version) throw new HttpErrorShim(409, '该任务还没有可核对的标注版本');

    const reviewNo = nextNo('REV', 'review_opinions', 'review_no');
    d.prepare(
      `INSERT INTO review_opinions (review_no, task_id, version_id, decision, opinion, field_comments, reviewer_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(reviewNo, task.id, version.id, decision, opinion, JSON.stringify(fieldComments || {}), reviewer.id, nowIso());

    const nextStatus = decision === 'approved' ? 'approved' : 'returned';
    d.prepare('UPDATE annotation_tasks SET status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, nowIso(), task.id);
    insertAudit({
      entityType: 'task', entityId: task.id, action: 'review',
      fromStatus: 'pending_review', toStatus: nextStatus,
      detail: { reviewNo, versionNo: version.version_no, decision },
      operatorId: reviewer.id, operatorName: reviewer.display_name,
    });
    refreshDocumentStatus(task.document_id);
    ctx.json(200, { task: decorate(loadTask(task.id)), reviewNo });
  });

  // 某版本详情(核对页查看该版冻结内容)
  app.get('/api/tasks/:id/versions/:versionId', (ctx) => {
    requireUser(ctx.headers);
    const task = loadTask(ctx.params.id);
    const version = getDb()
      .prepare(
        `SELECT v.*, u.display_name AS submitter_name
         FROM annotation_versions v JOIN users u ON u.id = v.submitted_by
         WHERE v.id = ? AND v.task_id = ?`,
      )
      .get(Number(ctx.params.versionId), task.id);
    if (!version) throw new HttpErrorShim(404, '标注版本不存在');
    const reviews = getDb()
      .prepare(
        `SELECT r.*, u.display_name AS reviewer_name FROM review_opinions r
         JOIN users u ON u.id = r.reviewer_id
         WHERE r.version_id = ? ORDER BY r.id`,
      )
      .all(version.id)
      .map((r) => ({ ...r, fieldComments: parseJson(r.field_comments, {}) }));
    ctx.json(200, {
      version: {
        id: version.id,
        taskId: version.task_id,
        versionNo: version.version_no,
        formData: parseJson(version.form_data, {}),
        validationSummary: parseJson(version.validation_summary, {}),
        submitterName: version.submitter_name,
        submittedAt: version.submitted_at,
      },
      reviews,
    });
  });
}
