/**
 * scripts/smoke-test.js
 * 端到端冒烟测试(零依赖,使用全局 fetch):
 * 覆盖鉴权、三种单据的创建/草稿/自动保存/校验拦截/提交/核对/审计日志全流程。
 * 用法:node scripts/smoke-test.js [baseUrl]
 */
const BASE = process.argv[2] || 'http://localhost:4173';

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  \x1b[31m✗ ${name}\x1b[0m ${extra ?? ''}`);
  }
}

async function api(method, path, { userId, body, expect } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(userId ? { 'x-user-id': String(userId) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (expect !== undefined) check(`HTTP ${method} ${path} → ${expect}`, res.status === expect, `实际 ${res.status} ${json.error || ''}`);
  return { status: res.status, json };
}

const LI = 1;   // 李明 annotator
const WANG = 2; // 王芳 reviewer
const ZHAO = 3; // 赵磊 admin

console.log('\n— 1. 鉴权 —');
{
  const r = await api('GET', '/api/me');
  check('未携带身份时 /api/me 返回 null', r.json.user === null);
  const r2 = await api('GET', '/api/tasks', { expect: 401 });
  const r3 = await api('GET', '/api/me', { userId: LI });
  check('携带 x-user-id 后识别为李明', r3.json.user?.username === 'li.ming');
}

console.log('\n— 2. 基础数据 —');
{
  const r = await api('GET', '/api/users', { userId: LI, expect: 200 });
  check('用户列表共 3 人', r.json.items?.length === 3);
  const t = await api('GET', '/api/templates/doc-annotation', { userId: LI, expect: 200 });
  check('标注模板含 110 个字段', t.json.template?.fields?.length === 110);
  const d = await api('GET', '/api/dashboard', { userId: LI, expect: 200 });
  check('仪表盘统计存在', d.json.stats?.documents?.total >= 5);
}

console.log('\n— 3. 文献登记单:创建 → 校验拦截 → 提交 —');
let docId;
{
  const r = await api('POST', '/api/documents', { userId: LI, expect: 201, body: { formData: {} } });
  docId = r.json.document?.id;
  check('新建登记单为 draft', r.json.document?.status === 'draft');

  const bad = await api('POST', `/api/documents/${docId}/submit`, { userId: LI, expect: 422, body: { formData: {} } });
  check('空表单提交被 422 拦截', bad.json.validation?.valid === false && bad.json.validation.errorCount > 0);
  check('错误信息定位到具体字段', !!bad.json.validation.errors?.reg_title);

  const validForm = {
    reg_title: '冒烟测试文献', reg_authors: '测试作者', reg_database: 'PubMed', reg_doi: '10.9999/smoke.2026.001',
    reg_journal: 'Test Journal', reg_year: 2026, reg_language: '英文', reg_docType: '期刊论文',
    reg_researcher: '李明', reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无',
  };
  const ok = await api('POST', `/api/documents/${docId}/submit`, { userId: LI, expect: 200, body: { formData: validForm } });
  check('校验通过后状态流转为 pending_annotation', ok.json.document?.status === 'pending_annotation');

  const repeat = await api('POST', `/api/documents/${docId}/submit`, { userId: LI, expect: 409, body: { formData: validForm } });
  check('非 draft/returned 状态重复提交返回 409', repeat.status === 409);
}

console.log('\n— 4. 标注任务单:创建 → 草稿自动保存 → 校验拦截 → 提交 → 核对 —');
let taskId;
{
  const r = await api('POST', `/api/documents/${docId}/tasks`, { userId: LI, expect: 201, body: {} });
  taskId = r.json.task?.id;
  check('登记单下可创建标注任务单(pending_annotation)', r.json.task?.status === 'pending_annotation');

  const draft = { annotator_name: '李明', review_id_ref: 'REG-X', study_type: 'RCT(随机对照试验)' };
  const saved = await api('PUT', `/api/tasks/${taskId}/draft`, { userId: LI, expect: 200, body: { formData: draft } });
  check('草稿自动保存成功并返回时间戳', !!saved.json.savedAt);

  const detail = await api('GET', `/api/tasks/${taskId}`, { userId: LI, expect: 200 });
  check('重新打开能读回草稿内容(关页面恢复)', detail.json.draft?.formData?.study_type === 'RCT(随机对照试验)');

  // 制造跨字段错误:CI 下限 > 上限 + 缺必填
  const badData = {
    ...draft,
    sample_total: 240, sample_intervention: 120, sample_control: 120,
    primary_outcome_name: '主要结局', primary_ci_lower: 1.5, primary_ci_upper: 0.8,
  };
  const bad = await api('POST', `/api/tasks/${taskId}/submit`, { userId: LI, expect: 422, body: { formData: badData } });
  check('CI 区间不成立时禁止提交(422)', bad.json.validation?.errors?.primary_ci_lower?.some((m) => m.includes('下限必须小于上限')));
  check('缺失必填项被标出', !!bad.json.validation.errors?.annotator_round);

  const goodData = {
    ...badData,
    annotator_org: '循证中心', annotator_round: '第1轮', annotator_independent: '是',
    study_multicenter: '否', study_protocol_registered: '未报告', study_ethics: '未报告',
    sample_size_calculated: '否',
    intervention_name: '干预A', control_name: '对照B',
    primary_outcome_type: '客观', primary_effect_value: 1.1, primary_ci_lower: 0.8, primary_ci_upper: 1.5,
    stat_method_primary: 't检验/方差分析', stat_subgroup: '否',
    bias_random_judgement: '低风险', bias_allocation_judgement: '低风险',
    bias_blinding_judgement: '低风险', bias_incomplete_judgement: '低风险',
    bias_selective_judgement: '低风险', bias_overall: '低风险',
    conclusion_supports_hypothesis: '支持', conclusion_applicability: '中',
  };
  const ok = await api('POST', `/api/tasks/${taskId}/submit`, { userId: LI, expect: 200, body: { formData: goodData } });
  check('校验通过后任务流转为 pending_review 并生成 v1', ok.json.task?.status === 'pending_review' && ok.json.versionNo === 1);

  const forbidden = await api('POST', `/api/tasks/${taskId}/reviews`, {
    userId: LI, expect: 403, body: { decision: 'approved' },
  });
  check('标注员无权核对(403)', forbidden.status === 403);

  const noOpinion = await api('POST', `/api/tasks/${taskId}/reviews`, {
    userId: WANG, expect: 400, body: { decision: 'returned', opinion: '' },
  });
  check('退回但不填意见被 400 拒绝', noOpinion.status === 400);

  const returned = await api('POST', `/api/tasks/${taskId}/reviews`, {
    userId: WANG, expect: 200,
    body: { decision: 'returned', opinion: '请补充盲法描述', fieldComments: { bias_blinding_rationale: '需说明施盲对象' } },
  });
  check('核对退回后状态为 returned', returned.json.task?.status === 'returned');

  const detail2 = await api('GET', `/api/tasks/${taskId}`, { userId: WANG });
  check('核对意见单挂在 v1 版本上', detail2.json.reviews?.[0]?.decision === 'returned'
    && detail2.json.versions?.some((v) => v.versionNo === 1));

  // 退回后修改再提交,产生 v2
  const v2 = { ...goodData, bias_blinding_judgement: '高风险', bias_blinding_rationale: '开放标签,无法对受试者施盲' };
  const resubmit = await api('POST', `/api/tasks/${taskId}/submit`, { userId: LI, expect: 200, body: { formData: v2 } });
  check('退回后可重新提交并生成 v2', resubmit.json.versionNo === 2 && resubmit.json.task?.status === 'pending_review');

  const approved = await api('POST', `/api/tasks/${taskId}/reviews`, {
    userId: WANG, expect: 200, body: { decision: 'approved', opinion: '修正到位,通过' },
  });
  check('再次核对通过 → approved', approved.json.task?.status === 'approved');

  const finalDoc = await api('GET', `/api/documents/${docId}`, { userId: LI });
  check('登记单汇总状态随任务通过变为 reviewed', finalDoc.json.document?.status === 'reviewed');
}

console.log('\n— 5. 审计日志 —');
{
  const r = await api('GET', `/api/audit-logs?entityType=task&entityId=${taskId}`, { userId: LI, expect: 200 });
  const actions = r.json.items.map((x) => x.action);
  check('任务审计包含 create/autosave/submit/review', ['create', 'autosave', 'submit', 'review'].every((a) => actions.includes(a)));
  check('每条审计都有操作人和时间', r.json.items.every((x) => x.operator_name && x.created_at));
}

console.log(`\n结果:${passed} 通过 / ${failed} 失败`);
if (failed) {
  console.log('失败项:', failures.join('; '));
  process.exit(1);
}
console.log('全部通过 ✅');
