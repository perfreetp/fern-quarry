/**
 * server/src/seed.js
 * 初始化/重置 SQLite 并写入演示数据:
 * 用户、两套模板、5 张文献登记单、若干标注任务单、草稿、标注版本、核对意见单、审计日志。
 * 用法:node server/src/seed.js --reset
 */
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { rmSync } from 'node:fs';
import { openDb, getDb, nowIso, insertAudit, deriveDocumentStatus } from './db.js';
import { registrationTemplate } from '../../shared/templates/registration.js';
import { annotationTemplate } from '../../shared/templates/annotation.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(__dirname, '../data/app.db');
const reset = process.argv.includes('--reset');

if (reset) {
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(dbPath + suffix, { force: true });
  }
}

const db = openDb(dbPath);
const t = (offsetMin) => new Date(Date.now() + offsetMin * 60000).toISOString();

// —— 用户(本地模拟,无密码;前端用 x-user-id 切换身份)——
const users = [
  { username: 'li.ming', display_name: '李明(标注员)', role: 'annotator' },
  { username: 'wang.fang', display_name: '王芳(核对员)', role: 'reviewer' },
  { username: 'zhao.lei', display_name: '赵磊(管理员)', role: 'admin' },
];
const insUser = db.prepare('INSERT INTO users (username, display_name, role, created_at) VALUES (?, ?, ?, ?)');
const userId = {};
for (const u of users) {
  const r = insUser.run(u.username, u.display_name, u.role, t(-60 * 24 * 30));
  userId[u.username] = Number(r.lastInsertRowid);
}
const LI = userId['li.ming'];
const WANG = userId['wang.fang'];
const ZHAO = userId['zhao.lei'];

// —— 模板 ——
const insTpl = db.prepare(
  'INSERT INTO templates (tpl_key, name, version, content, created_at) VALUES (?, ?, ?, ?, ?)',
);
insTpl.run(
  registrationTemplate.key,
  registrationTemplate.name,
  registrationTemplate.version,
  JSON.stringify(registrationTemplate),
  t(-60 * 24 * 30),
);
insTpl.run(
  annotationTemplate.key,
  annotationTemplate.name,
  annotationTemplate.version,
  JSON.stringify(annotationTemplate),
  t(-60 * 24 * 30),
);

// —— 文献登记单 ——
const insDoc = db.prepare(
  `INSERT INTO documents (doc_no, title, status, tpl_version, form_data, created_by, created_at, updated_at)
   VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
);
const docs = [
  {
    no: 'REG-2026-0001', title: '二甲双胍联合胰岛素治疗2型糖尿病的随机对照研究',
    status: 'pending_review', by: LI,
    data: {
      reg_title: '二甲双胍联合胰岛素治疗2型糖尿病的随机对照研究', reg_authors: '陈曦, 周涛',
      reg_doi: '10.1001/jamad.2026.0001', reg_pmid: '39000001', reg_database: 'PubMed',
      reg_keyword: 'metformin AND insulin AND T2DM', reg_url: 'https://example.org/p/001',
      reg_journal: 'JAMA Diabetes', reg_year: 2026, reg_language: '英文', reg_docType: '期刊论文',
      reg_researcher: '李明', reg_abstract: '评估联合用药对糖化血红蛋白的影响。',
      reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无', reg_note: '',
    },
  },
  {
    no: 'REG-2026-0002', title: '社区老年人跌倒预防干预的队列研究',
    status: 'pending_annotation', by: LI,
    data: {
      reg_title: '社区老年人跌倒预防干预的队列研究', reg_authors: '孙倩', reg_doi: '',
      reg_database: 'CNKI', reg_keyword: '跌倒 AND 老年人 AND 队列',
      reg_journal: '中华流行病学杂志', reg_year: 2025, reg_language: '中文', reg_docType: '期刊论文',
      reg_researcher: '李明', reg_abstract: '随访两年观察干预与跌倒发生率。',
      reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无', reg_note: '',
    },
  },
  {
    no: 'REG-2026-0003', title: '远程随访对高血压患者用药依从性影响的Meta分析',
    status: 'reviewed', by: ZHAO,
    data: {
      reg_title: '远程随访对高血压患者用药依从性影响的Meta分析', reg_authors: 'Healy J, Park S',
      reg_doi: '10.1002/meta.2025.0042', reg_database: 'Cochrane Library',
      reg_keyword: 'telemonitoring AND adherence AND hypertension',
      reg_journal: 'Cochrane Database of Systematic Reviews', reg_year: 2025, reg_language: '英文',
      reg_docType: '系统综述', reg_researcher: '赵磊', reg_abstract: '纳入 24 项研究的系统综述。',
      reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '未声明', reg_note: '',
    },
  },
  {
    no: 'REG-2026-0004', title: '重症患者早期肠内营养时机的病例对照研究',
    status: 'returned', by: LI,
    data: {
      reg_title: '重症患者早期肠内营养时机的病例对照研究', reg_authors: '林岚', reg_doi: '',
      reg_database: '万方', reg_keyword: '肠内营养 AND 重症 AND 病例对照',
      reg_journal: '中华危重病急救医学', reg_year: 2024, reg_language: '中文', reg_docType: '期刊论文',
      reg_researcher: '李明', reg_abstract: '', reg_includeDecision: '待定', reg_duplicate: '否',
      reg_conflict: '无', reg_note: '样本量信息待补',
    },
  },
  {
    no: 'REG-2026-0005', title: '青少年睡眠与抑郁症状关联的横断面调查',
    status: 'pending_annotation', by: ZHAO,
    data: {
      reg_title: '青少年睡眠与抑郁症状关联的横断面调查', reg_authors: 'Nguyen T', reg_doi: '',
      reg_database: 'PubMed', reg_keyword: 'sleep AND depression AND adolescent AND cross-sectional',
      reg_journal: 'Sleep Medicine', reg_year: 2026, reg_language: '英文', reg_docType: '期刊论文',
      reg_researcher: '赵磊', reg_abstract: '问卷调查,PHQ-9 量表。',
      reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无', reg_note: '',
    },
  },
];
const docIdByNo = {};
for (const [i, d] of docs.entries()) {
  const r = insDoc.run(d.no, d.title, d.status, JSON.stringify(d.data), d.by, t(-60 * (24 - i)), t(-30 * i));
  docIdByNo[d.no] = Number(r.lastInsertRowid);
  insertAudit({
    entityType: 'document', entityId: Number(r.lastInsertRowid), action: 'create',
    toStatus: d.status, detail: { docNo: d.no }, operatorId: d.by,
    operatorName: users.find((u) => u.username === (d.by === LI ? 'li.ming' : 'zhao.lei')).display_name,
  });
}

// —— 标注任务单 ——
const insTask = db.prepare(
  `INSERT INTO annotation_tasks
   (task_no, document_id, title, status, assignee_id, tpl_version, current_version_no, created_by, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
);
const insDraft = db.prepare(
  'INSERT INTO task_drafts (task_id, form_data, updated_at) VALUES (?, ?, ?)',
);
const insVersion = db.prepare(
  `INSERT INTO annotation_versions (task_id, version_no, form_data, validation_summary, submitted_by, submitted_at)
   VALUES (?, ?, ?, ?, ?, ?)`,
);
const insReview = db.prepare(
  `INSERT INTO review_opinions (review_no, task_id, version_id, decision, opinion, field_comments, reviewer_id, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);

function makeTask(spec) {
  const r = insTask.run(
    spec.no, spec.docId, spec.title, spec.status, spec.assignee, spec.versionNo,
    LI, spec.createdAt, spec.updatedAt,
  );
  const taskId = Number(r.lastInsertRowid);
  insertAudit({
    entityType: 'task', entityId: taskId, action: 'create', toStatus: spec.status,
    detail: { taskNo: spec.no, docId: spec.docId }, operatorId: LI, operatorName: '李明(标注员)',
  });
  return taskId;
}

// 任务1:已提交待核对,含 v1 标注版本
const task1 = makeTask({
  no: 'TASK-2026-0001', docId: docIdByNo['REG-2026-0001'], title: '标注:二甲双胍联合胰岛素 RCT',
  status: 'pending_review', assignee: LI, versionNo: 1, createdAt: t(-60 * 20), updatedAt: t(-60 * 2),
});
const v1Data = {
  annotator_name: '李明', annotator_org: '循证医学中心', review_id_ref: 'REG-2026-0001', annotator_round: '第1轮',
  annotator_independent: '是', study_type: 'RCT(随机对照试验)', study_multicenter: '是', study_center_count: 3,
  study_country: '中国', study_followup_months: 6, study_protocol_registered: '是',
  study_registration_no: 'ChiCTR2600001234', study_ethics: '已获批',
  sample_total: 240, sample_intervention: 120, sample_control: 120, sample_arm_count: 2,
  sample_age_mean: 58.4, sample_age_sd: 9.2, sample_female_pct: 46, sample_dropout_pct: 5.8,
  sample_size_calculated: '是', sample_target_size: 220, sample_power: 0.9,
  intervention_name: '二甲双胍联合基础胰岛素', intervention_dose: '500mg bid', intervention_route: '口服+皮下注射',
  intervention_duration_days: 168, intervention_frequency: 2, control_name: '基础胰岛素+安慰剂',
  control_type: '安慰剂', intervention_compliance: '有', intervention_compliance_pct: 94,
  primary_outcome_name: '糖化血红蛋白变化值', primary_outcome_type: '客观',
  primary_outcome_timepoint: '治疗结束', primary_unit: '%', primary_effect_value: -0.8,
  primary_ci_lower: -1.1, primary_ci_upper: -0.5, primary_p_value: 0.002,
  secondary_outcome_name: '低血糖事件发生率', secondary_outcome_type: '安全性',
  stat_method_primary: 't检验/方差分析', stat_software: 'SPSS 27', stat_analysis_set: 'ITT',
  stat_alpha: 0.05, stat_significance_level: 0.05, stat_sided: '双侧',
  stat_intention_to_treat: '是', stat_missing_handling: '多重插补', stat_subgroup: '否',
  bias_random_judgement: '低风险', bias_allocation_judgement: '低风险', bias_blinding_judgement: '低风险',
  bias_incomplete_judgement: '不清楚', bias_selective_judgement: '低风险', bias_overall: '低风险',
  conclusion_supports_hypothesis: '支持', conclusion_applicability: '高', conclusion_evidence_level: '1b',
  conclusion_summary: '联合用药显著降低 HbA1c,安全性可接受。',
  conclusion_uncertainty: '失访偏倚判定依据不足,请核对。',
};
const v1 = insVersion.run(
  task1, 1, JSON.stringify(v1Data), JSON.stringify({ valid: true, errorCount: 0 }), LI, t(-60 * 2),
);
insertAudit({
  entityType: 'task', entityId: task1, action: 'submit', fromStatus: 'pending_annotation',
  toStatus: 'pending_review', detail: { versionNo: 1 }, operatorId: LI, operatorName: '李明(标注员)',
});

// 任务2:待标注,带自动保存的草稿(未提交)
const task2 = makeTask({
  no: 'TASK-2026-0002', docId: docIdByNo['REG-2026-0002'], title: '标注:老年人跌倒预防队列',
  status: 'pending_annotation', assignee: LI, versionNo: 0, createdAt: t(-60 * 10), updatedAt: t(-25),
});
insDraft.run(
  task2,
  JSON.stringify({
    annotator_name: '李明', review_id_ref: 'REG-2026-0002', annotator_round: '第1轮',
    study_type: '队列研究', study_multicenter: '否', study_country: '中国',
    sample_total: 860, sample_age_mean: 72.1, sample_size_calculated: '否',
    obs_exposure_def: '社区防跌倒综合干预(运动+家居改造)', obs_followup_years: 2,
    obs_adjustment: '是', obs_confounders: '年龄、性别、基础疾病',
  }),
  t(-25),
);

// 任务3:已通过核对(Meta 分析),v1 + approved
const task3 = makeTask({
  no: 'TASK-2026-0003', docId: docIdByNo['REG-2026-0003'], title: '标注:远程随访依从性 Meta',
  status: 'approved', assignee: LI, versionNo: 1, createdAt: t(-60 * 18), updatedAt: t(-60 * 4),
});
const v3Data = {
  annotator_name: '李明', review_id_ref: 'REG-2026-0003', annotator_round: '第1轮',
  annotator_independent: '是', study_type: 'Meta分析/系统综述', study_multicenter: '未报告',
  study_protocol_registered: '是', study_registration_no: 'PROSPERO CRD42025001', study_ethics: '豁免',
  sample_total: 12480, sample_size_calculated: '未报告',
  meta_study_count: 24, meta_participant_total: 12480, meta_effect_model: '随机效应模型',
  meta_effect_measure: 'OR', meta_heterogeneity_i2: 38, meta_heterogeneity_p: 0.08,
  meta_publication_bias: 'Egger检验', meta_grade: '中',
  primary_outcome_name: '用药依从率', primary_outcome_type: '客观', primary_effect_value: 1.42,
  primary_ci_lower: 1.18, primary_ci_upper: 1.71, primary_p_value: 0.001,
  stat_method_primary: 'Meta分析', stat_software: 'RevMan 5.4', stat_subgroup: '是',
  stat_subgroup_desc: '按干预方式分层', bias_overall: '低风险',
  conclusion_supports_hypothesis: '支持', conclusion_applicability: '中', conclusion_evidence_level: '1a',
  conclusion_summary: '远程随访提高依从性,证据质量中等。',
};
const v3 = insVersion.run(
  task3, 1, JSON.stringify(v3Data), JSON.stringify({ valid: true, errorCount: 0 }), LI, t(-60 * 6),
);
insReview.run(
  'REV-2026-0001', task3, Number(v3.lastInsertRowid), 'approved',
  '提取完整,异质性与 GRADE 分级填写规范,核对通过。', '{}', WANG, t(-60 * 4),
);
insertAudit({
  entityType: 'task', entityId: task3, action: 'submit', fromStatus: 'pending_annotation',
  toStatus: 'pending_review', detail: { versionNo: 1 }, operatorId: LI, operatorName: '李明(标注员)',
});
insertAudit({
  entityType: 'task', entityId: task3, action: 'review', fromStatus: 'pending_review',
  toStatus: 'approved', detail: { reviewNo: 'REV-2026-0001' }, operatorId: WANG, operatorName: '王芳(核对员)',
});

// 任务4:退回状态,v1 + returned 核对意见(挂在具体版本上)
const task4 = makeTask({
  no: 'TASK-2026-0004', docId: docIdByNo['REG-2026-0004'], title: '标注:肠内营养时机病例对照',
  status: 'returned', assignee: LI, versionNo: 1, createdAt: t(-60 * 12), updatedAt: t(-60 * 1),
});
const v4Data = {
  annotator_name: '李明', review_id_ref: 'REG-2026-0004', annotator_round: '第1轮',
  study_type: '病例对照研究', study_multicenter: '否', study_protocol_registered: '未报告', study_ethics: '未报告',
  sample_total: 96, sample_intervention: 48, sample_control: 48,
  sample_age_mean: 61.3, sample_size_calculated: '否',
  obs_exposure_def: '入ICU 48h 内启动肠内营养', obs_control_source: '同期住院患者',
  obs_matching: '是', obs_matching_factors: '年龄、APACHE II 评分', obs_adjustment: '否',
  primary_outcome_name: '28天病死率', primary_outcome_type: '客观', primary_effect_value: 0.72,
  primary_ci_lower: 0.41, primary_ci_upper: 1.26, primary_p_value: 0.25,
  stat_method_primary: '卡方检验', stat_subgroup: '否',
  bias_random_judgement: '高风险', bias_overall: '高风险',
  conclusion_supports_hypothesis: '无法判断', conclusion_applicability: '低',
};
const v4 = insVersion.run(
  task4, 1, JSON.stringify(v4Data),
  JSON.stringify({ valid: true, errorCount: 0, note: '提交时通过机器校验,人工核对退回' }), LI, t(-60 * 3),
);
insReview.run(
  'REV-2026-0002', task4, Number(v4.lastInsertRowid), 'returned',
  '存在两处需修正:① 高风险偏倚缺少判定依据;② 观察性研究样本量分组填写了试验组字段。请修改后重新提交。',
  JSON.stringify({
    bias_random_rationale: '高风险必须填写判定依据/描述',
    sample_intervention: '病例对照研究应使用暴露/对照口径,该字段不适用',
  }),
  WANG, t(-60 * 1),
);
insertAudit({
  entityType: 'task', entityId: task4, action: 'submit', fromStatus: 'pending_annotation',
  toStatus: 'pending_review', detail: { versionNo: 1 }, operatorId: LI, operatorName: '李明(标注员)',
});
insertAudit({
  entityType: 'task', entityId: task4, action: 'review', fromStatus: 'pending_review',
  toStatus: 'returned', detail: { reviewNo: 'REV-2026-0002' }, operatorId: WANG, operatorName: '王芳(核对员)',
});

// —— 按任务状态回写文献登记单的汇总状态 ——
const deriveStmt = db.prepare('SELECT status FROM annotation_tasks WHERE document_id = ?');
const updDocStatus = db.prepare('UPDATE documents SET status = ?, updated_at = ? WHERE id = ?');
for (const [no, id] of Object.entries(docIdByNo)) {
  const statuses = deriveStmt.all(id).map((r) => r.status);
  const derived = deriveDocumentStatus(statuses);
  updDocStatus.run(derived, t(-5), id);
}

console.log('Seed completed:');
console.log(`  users:        ${users.length}`);
console.log(`  templates:    2 (registration ${registrationTemplate.fields.length} fields / annotation ${annotationTemplate.fields.length} fields)`);
console.log(`  documents:    ${docs.length}`);
console.log(`  tasks:        4 (pending_review / pending_annotation / approved / returned 各覆盖)`);
console.log(`  drafts:       1, versions: 3, reviews: 2, audit logs: ${db.prepare('SELECT COUNT(*) c FROM audit_logs').get().c}`);
console.log(`  db path:      ${dbPath}`);

