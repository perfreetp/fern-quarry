/**
 * server/src/db.js
 * 基于 Node 内置 node:sqlite 的数据访问层(零第三方依赖、免本地编译)。
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

let db;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('annotator','reviewer','admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tpl_key TEXT NOT NULL,
  name TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(tpl_key, version)
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  tpl_version INTEGER NOT NULL DEFAULT 1,
  form_data TEXT NOT NULL DEFAULT '{}',
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS annotation_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_no TEXT NOT NULL UNIQUE,
  document_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_annotation',
  assignee_id INTEGER,
  tpl_version INTEGER NOT NULL DEFAULT 1,
  current_version_no INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id),
  FOREIGN KEY (assignee_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS task_drafts (
  task_id INTEGER PRIMARY KEY,
  form_data TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (task_id) REFERENCES annotation_tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS annotation_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  version_no INTEGER NOT NULL,
  form_data TEXT NOT NULL,
  validation_summary TEXT NOT NULL DEFAULT '{}',
  submitted_by INTEGER NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(task_id, version_no),
  FOREIGN KEY (task_id) REFERENCES annotation_tasks(id),
  FOREIGN KEY (submitted_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS review_opinions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  review_no TEXT NOT NULL UNIQUE,
  task_id INTEGER NOT NULL,
  version_id INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved','returned')),
  opinion TEXT NOT NULL DEFAULT '',
  field_comments TEXT NOT NULL DEFAULT '{}',
  reviewer_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (task_id) REFERENCES annotation_tasks(id),
  FOREIGN KEY (version_id) REFERENCES annotation_versions(id),
  FOREIGN KEY (reviewer_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  detail TEXT NOT NULL DEFAULT '{}',
  operator_id INTEGER NOT NULL,
  operator_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_doc ON annotation_tasks(document_id);
CREATE INDEX IF NOT EXISTS idx_versions_task ON annotation_versions(task_id);
CREATE INDEX IF NOT EXISTS idx_reviews_task ON review_opinions(task_id);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
`;

export function openDb(dbPath) {
  mkdirSync(dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  return db;
}

export function getDb() {
  if (!db) throw new Error('DB not initialized');
  return db;
}

export function nowIso() {
  return new Date().toISOString();
}

export function parseJson(value, fallback) {
  try {
    return value == null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function insertAudit(entry) {
  getDb()
    .prepare(
      `INSERT INTO audit_logs
       (entity_type, entity_id, action, from_status, to_status, detail, operator_id, operator_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.entityType,
      entry.entityId,
      entry.action,
      entry.fromStatus ?? null,
      entry.toStatus ?? null,
      JSON.stringify(entry.detail ?? {}),
      entry.operatorId,
      entry.operatorName,
      nowIso(),
    );
}

export function rowToDocument(row) {
  if (!row) return null;
  return {
    ...row,
    formData: parseJson(row.form_data, {}),
    tplVersion: row.tpl_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
  };
}

export function rowToTask(row) {
  if (!row) return null;
  return {
    ...row,
    tplVersion: row.tpl_version,
    documentId: row.document_id,
    assigneeId: row.assignee_id,
    currentVersionNo: row.current_version_no,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * 文献登记单的汇总状态由其名下标注任务单推导:
 * 全部通过 -> reviewed;存在待核对/退回/待标注 -> 取流程最靠前的状态。
 */
export function deriveDocumentStatus(taskStatuses) {
  if (!taskStatuses.length) return 'pending_annotation';
  if (taskStatuses.every((s) => s === 'approved')) return 'reviewed';
  const priority = ['pending_annotation', 'pending_review', 'returned'];
  for (const s of priority) {
    if (taskStatuses.includes(s)) return s;
  }
  return 'pending_annotation';
}

export const TASK_STATUSES = ['pending_annotation', 'pending_review', 'approved', 'returned'];
export const DOC_STATUSES = ['draft', 'pending_annotation', 'pending_review', 'returned', 'reviewed'];
