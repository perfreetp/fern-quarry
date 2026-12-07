/** 单据状态的中文展示与配色(前后端状态码一致) */
export const TASK_STATUS_META = {
  pending_annotation: { label: '待标注', cls: 'status-pending' },
  pending_review: { label: '待核对', cls: 'status-review' },
  approved: { label: '已通过', cls: 'status-approved' },
  returned: { label: '已退回', cls: 'status-returned' },
};

export const DOC_STATUS_META = {
  draft: { label: '草稿', cls: 'status-draft' },
  pending_annotation: { label: '待标注', cls: 'status-pending' },
  pending_review: { label: '待核对', cls: 'status-review' },
  approved: { label: '已通过', cls: 'status-approved' },
  returned: { label: '已退回', cls: 'status-returned' },
  reviewed: { label: '已完成', cls: 'status-approved' },
};

export const AUDIT_ACTION_META = {
  create: '创建',
  update: '修改',
  submit: '提交',
  autosave: '自动保存草稿',
  review: '核对',
  assign: '指派',
  delete: '删除',
};

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
