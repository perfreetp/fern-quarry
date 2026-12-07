/**
 * scripts/test-engine.js
 * 共享规则引擎单元测试(零依赖,node --test 风格的轻量断言)。
 */
import { validateTemplate, computeVisibility, evalVisibleWhen } from '../shared/engine.js';
import { annotationTemplate } from '../shared/templates/annotation.js';
import { registrationTemplate } from '../shared/templates/registration.js';

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed += 1; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
  else { failed += 1; failures.push(name); console.log(`  \x1b[31m✗ ${name}\x1b[0m ${extra ?? ''}`); }
}

console.log('\n— 研究类型联动显隐 —');
{
  const rctModel = { study_type: 'RCT(随机对照试验)' };
  const visRct = computeVisibility(annotationTemplate, rctModel);
  check('RCT 时干预字段可见', visRct.intervention_name === true);
  check('RCT 时定性专项隐藏', visRct.qual_method === false);
  check('RCT 时 Meta 专项隐藏', visRct.meta_study_count === false);

  const qualModel = { study_type: '定性研究' };
  const visQual = computeVisibility(annotationTemplate, qualModel);
  check('定性研究时定性专项可见', visQual.qual_method === true);
  check('定性研究时干预字段隐藏', visQual.intervention_name === false);

  const metaModel = { study_type: 'Meta分析/系统综述' };
  const visMeta = computeVisibility(annotationTemplate, metaModel);
  check('Meta 分析时 meta_study_count 可见', visMeta.meta_study_count === true);

  // 二级联动:依从性=有 → 依从率字段可见
  check('二级联动默认隐藏', evalVisibleWhen(
    annotationTemplate.fields.find((f) => f.key === 'intervention_compliance_pct').visibleWhen,
    { study_type: 'RCT(随机对照试验)' },
  ) === false);
  check('二级联动条件满足后可见', evalVisibleWhen(
    annotationTemplate.fields.find((f) => f.key === 'intervention_compliance_pct').visibleWhen,
    { study_type: 'RCT(随机对照试验)', intervention_compliance: '有' },
  ) === true);
}

console.log('\n— 必填与类型校验 —');
{
  const r = validateTemplate(annotationTemplate, {});
  check('空表单校验不通过', r.valid === false);
  check('必填缺失标出原因', r.errors.annotator_name?.[0]?.includes('必填'));
  check('隐藏字段不参与必填校验(干预字段在空 study_type 下隐藏)', !r.errors.intervention_name);

  const num = validateTemplate(annotationTemplate, {
    study_type: 'RCT(随机对照试验)',
    sample_total: 'abc',
    sample_age_mean: 999,
  });
  check('非数值输入报错', num.errors.sample_total?.[0]?.includes('数值'));
  check('超出 max 报错', num.errors.sample_age_mean?.[0]?.includes('不能大于 120'));
}

console.log('\n— 跨字段校验:置信区间 —');
{
  const model = {
    study_type: 'RCT(随机对照试验)',
    sample_total: 240,
    primary_ci_lower: 1.5, primary_ci_upper: 0.8,
  };
  const r = validateTemplate(annotationTemplate, model);
  check('CI 下限 ≥ 上限 报错', r.errors.primary_ci_lower?.some((m) => m.includes('下限必须小于上限')));
  check('错误同时标注上下限两个字段', !!r.errors.primary_ci_upper);

  const fixed = validateTemplate(annotationTemplate, {
    ...model, primary_ci_lower: 0.8, primary_ci_upper: 1.5, primary_effect_value: 1.1,
  });
  check('区间成立且效应量在内时无 CI 错误',
    !fixed.errors.primary_ci_lower && !fixed.errors.primary_effect_value);

  const outside = validateTemplate(annotationTemplate, {
    ...model, primary_ci_lower: 0.8, primary_ci_upper: 1.5, primary_effect_value: 2.0,
  });
  check('效应量落在区间外报错', outside.errors.primary_effect_value?.some((m) => m.includes('不在其 95%CI')));

  const partial = validateTemplate(annotationTemplate, {
    ...model, primary_ci_lower: 1.5, primary_ci_upper: '',
  });
  check('只填一边时暂不判定区间规则(避免误报)', !partial.errors.primary_ci_lower?.some((m) => m.includes('下限必须小于上限')));
}

console.log('\n— 跨字段校验:条件必填与求和 —');
{
  const small = validateTemplate(annotationTemplate, { study_type: 'RCT(随机对照试验)', sample_total: 20 });
  check('小样本 N≤30 未报 CI 被拦截', small.errors.primary_ci_lower?.some((m) => m.includes('小样本')));

  const big = validateTemplate(annotationTemplate, { study_type: 'RCT(随机对照试验)', sample_total: 240 });
  check('大样本不触发小样本规则', !big.errors.primary_ci_lower?.some((m) => m.includes('小样本')));

  const sum = validateTemplate(annotationTemplate, {
    study_type: 'RCT(随机对照试验)',
    sample_total: 240, sample_intervention: 100, sample_control: 120,
  });
  check('分组样本量之和 ≠ 总量报错', sum.errors.sample_total?.some((m) => m.includes('不一致')));

  const sumOk = validateTemplate(annotationTemplate, {
    study_type: 'RCT(随机对照试验)',
    sample_total: 220, sample_intervention: 100, sample_control: 120,
  });
  check('分组样本量之和 = 总量时通过', !sumOk.errors.sample_total?.some((m) => m.includes('不一致')));

  // 隐藏字段的规则整体跳过:定性研究下样本量分组字段隐藏,求和规则不应生效
  const hidden = validateTemplate(annotationTemplate, {
    study_type: '定性研究', sample_total: 50, sample_intervention: 30, sample_control: 30,
  });
  check('规则引用字段隐藏时整条规则跳过', !hidden.errors.sample_total?.some((m) => m.includes('不一致')));
}

console.log('\n— 登记单模板 —');
{
  const noDoi = validateTemplate(registrationTemplate, {
    reg_title: 't', reg_authors: 'a', reg_database: 'PubMed', reg_journal: 'j',
    reg_year: 2026, reg_language: '英文', reg_docType: '期刊论文', reg_researcher: 'r',
    reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无',
  });
  check('2010 年后缺 DOI 提示补充', noDoi.errors.reg_doi?.[0]?.includes('DOI'));

  const withDoi = validateTemplate(registrationTemplate, {
    reg_title: 't', reg_authors: 'a', reg_database: 'PubMed', reg_doi: '10.9999/smoke.x1',
    reg_journal: 'j', reg_year: 2026, reg_language: '英文', reg_docType: '期刊论文',
    reg_researcher: 'r', reg_includeDecision: '纳入', reg_duplicate: '否', reg_conflict: '无',
  });
  check('小写 DOI 通过正则', !withDoi.errors.reg_doi);

  const exclude = validateTemplate(registrationTemplate, {
    reg_title: 't', reg_authors: 'a', reg_database: 'PubMed', reg_journal: 'j', reg_year: 2001,
    reg_language: '英文', reg_docType: '期刊论文', reg_researcher: 'r',
    reg_includeDecision: '排除', reg_duplicate: '否', reg_conflict: '无',
  });
  check('选择排除时排除理由必填(联动)', exclude.errors.reg_excludeReason?.[0]?.includes('必填'));
}

console.log(`\n结果:${passed} 通过 / ${failed} 失败`);
if (failed) {
  console.log('失败项:', failures.join('; '));
  process.exit(1);
}
console.log('全部通过 ✅');
