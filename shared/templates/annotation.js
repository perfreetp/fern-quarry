/**
 * shared/templates/annotation.js
 * 标注任务单模板(结构化信息提取单)。
 * 共 110 个字段、12 个分组;通过 study_type(研究类型)驱动大量字段的联动显隐,
 * 跨字段校验规则集中在 crossRules(见 shared/engine.js)。
 */

const STUDY_TYPES = [
  'RCT(随机对照试验)',
  '非随机对照研究',
  '队列研究',
  '病例对照研究',
  '横断面研究',
  '定性研究',
  'Meta分析/系统综述',
  '其他',
];

/** 干预 / 实验性研究类型,样本量分组中试验相关字段仅对它们显示 */
const INTERVENTION_TYPES = ['RCT(随机对照试验)', '非随机对照研究'];
/** 观察性研究类型 */
const OBSERVATIONAL_TYPES = ['队列研究', '病例对照研究', '横断面研究'];

const typeIs = (values) => ({ field: 'study_type', op: 'eq', value: values.length === 1 ? values[0] : values });

// —— 便捷构造函数,保持模板可读 ——
const f = (group, key, label, type, extra = {}) => ({ group, key, label, type, ...extra });
const text = (group, key, label, extra = {}) => f(group, key, label, 'text', extra);
const num = (group, key, label, extra = {}) => f(group, key, label, 'number', extra);
const sel = (group, key, label, options, extra = {}) => f(group, key, label, 'select', { options, ...extra });
const radio = (group, key, label, options, extra = {}) => f(group, key, label, 'radio', { options, ...extra });
const area = (group, key, label, extra = {}) => f(group, key, label, 'textarea', { span: 2, ...extra });
const wide = (field) => ({ ...field, span: 2 });

const biasDomain = (group, prefix, name) => [
  radio(group, `${prefix}_judgement`, `${name} 判定`, ['低风险', '高风险', '不清楚'], { required: true }),
  area(group, `${prefix}_rationale`, `${name} 判定依据/描述`, {
    required: true,
    visibleWhen: { all: [{ field: `${prefix}_judgement`, op: 'eq', value: '高风险' }] },
  }),
];

const groups = [
  { key: 'g_basic', title: '一、基本信息', description: '标注人、研究基本标识' },
  { key: 'g_design', title: '二、研究设计', description: '研究类型决定后续字段的显隐与校验' },
  { key: 'g_sample', title: '三、样本量', description: '含样本量与置信区间的跨字段校验' },
  { key: 'g_intervention', title: '四、干预方式(实验性研究)', description: '仅 RCT / 非随机对照研究显示' },
  { key: 'g_observational', title: '五、暴露与对照(观察性研究)', description: '仅队列 / 病例对照 / 横断面研究显示' },
  { key: 'g_qualitative', title: '六、定性研究专项', description: '仅定性研究显示' },
  { key: 'g_meta', title: '七、Meta分析专项', description: '仅 Meta分析/系统综述显示' },
  { key: 'g_primary', title: '八、主要结局指标', description: '主要终点' },
  { key: 'g_secondary', title: '九、次要结局指标', description: '次要终点' },
  { key: 'g_stats', title: '十、统计分析', description: '效应量、置信区间与检验' },
  { key: 'g_bias', title: '十一、偏倚风险评估', description: '各领域判定及依据' },
  { key: 'g_conclusion', title: '十二、结论与标注备注', description: '' },
];

const fields = [
  // —— 一、基本信息(8)——
  text('g_basic', 'annotator_name', '标注人', { required: true }),
  text('g_basic', 'annotator_org', '标注人所属机构'),
  text('g_basic', 'review_id_ref', '文献登记编号', { required: true }),
  text('g_basic', 'annotator_round', '标注轮次', { required: true }),
  num('g_basic', 'annotator_hours', '标注耗时(小时)', { min: 0, max: 999, step: '0.1' }),
  radio('g_basic', 'annotator_independent', '是否独立标注(双人独立)', ['是', '否'], { required: true }),
  text('g_basic', 'annotator_partner', '另一标注人'),
  area('g_basic', 'annotator_general_note', '总体阅读说明'),

  // —— 二、研究设计(10)——
  sel('g_design', 'study_type', '研究类型', STUDY_TYPES, { required: true, span: 2 }),
  text('g_design', 'study_design_detail', '设计亚型说明(如整群RCT、交叉设计)'),
  radio('g_design', 'study_multicenter', '是否多中心研究', ['是', '否', '未报告'], { required: true }),
  num('g_design', 'study_center_count', '中心数量', { min: 1, max: 9999 }),
  text('g_design', 'study_country', '研究国家/地区'),
  num('g_design', 'study_followup_months', '随访时长(月)', { min: 0, max: 600, step: '0.5' }),
  radio('g_design', 'study_protocol_registered', '是否有研究方案注册', ['是', '否', '未报告'], { required: true }),
  text('g_design', 'study_registration_no', '注册号', {
    visibleWhen: { all: [{ field: 'study_protocol_registered', op: 'eq', value: '是' }] },
  }),
  radio('g_design', 'study_ethics', '伦理审批', ['已获批', '豁免', '未报告'], { required: true }),
  area('g_design', 'study_design_rationale', '设计选择依据'),

  // —— 三、样本量(12)——
  num('g_sample', 'sample_total', '总样本量 N', { required: true, min: 1, max: 10000000 }),
  num('g_sample', 'sample_intervention', '试验组/暴露组样本量', { min: 0, max: 10000000,
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  num('g_sample', 'sample_control', '对照组样本量', { min: 0, max: 10000000,
    visibleWhen: { all: [typeIs([...INTERVENTION_TYPES, '队列研究', '病例对照研究'])] } }),
  num('g_sample', 'sample_arm_count', '组别数量', { min: 1, max: 50,
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  num('g_sample', 'sample_age_mean', '平均年龄(岁)', { min: 0, max: 120 }),
  num('g_sample', 'sample_age_sd', '年龄标准差', { min: 0, max: 120 }),
  num('g_sample', 'sample_female_pct', '女性占比(%)', { min: 0, max: 100 }),
  num('g_sample', 'sample_dropout_pct', '失访/脱落率(%)', { min: 0, max: 100 }),
  radio('g_sample', 'sample_size_calculated', '是否做样本量估算', ['是', '否', '未报告'], { required: true }),
  num('g_sample', 'sample_target_size', '估算目标样本量', { min: 1, max: 10000000,
    visibleWhen: { all: [{ field: 'sample_size_calculated', op: 'eq', value: '是' }] } }),
  num('g_sample', 'sample_power', '检验效能(1-β)', { min: 0, max: 1, step: '0.01',
    visibleWhen: { all: [{ field: 'sample_size_calculated', op: 'eq', value: '是' }] } }),
  area('g_sample', 'sample_inclusion', '纳入/排除标准摘要'),

  // —— 四、干预方式(10,仅实验性研究)——
  text('g_intervention', 'intervention_name', '干预名称', {
    required: true, visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  text('g_intervention', 'intervention_dose', '干预剂量/强度', { visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  text('g_intervention', 'intervention_route', '给药/实施途径', { visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  num('g_intervention', 'intervention_duration_days', '干预持续时间(天)', { min: 0, max: 3650,
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  num('g_intervention', 'intervention_frequency', '干预频次(次/周)', { min: 0, max: 100,
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  text('g_intervention', 'control_name', '对照措施', { required: true,
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  radio('g_intervention', 'control_type', '对照类型', ['安慰剂', '阳性药', '空白', '常规护理', '其他'], {
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  radio('g_intervention', 'intervention_compliance', '依从性评估', ['有', '无', '未报告'], {
    visibleWhen: { all: [typeIs(INTERVENTION_TYPES)] } }),
  num('g_intervention', 'intervention_compliance_pct', '依从率(%)', { min: 0, max: 100,
    visibleWhen: { all: [{ field: 'intervention_compliance', op: 'eq', value: '有' }] } }),
  area('g_intervention', 'intervention_note', '干预实施说明'),

  // —— 五、观察性研究专项(8)——
  text('g_observational', 'obs_exposure_def', '暴露因素定义', {
    required: true, visibleWhen: { all: [typeIs(OBSERVATIONAL_TYPES)] } }),
  text('g_observational', 'obs_exposure_measure', '暴露测量方法', { visibleWhen: { all: [typeIs(OBSERVATIONAL_TYPES)] } }),
  text('g_observational', 'obs_control_source', '对照来源', {
    visibleWhen: { all: [typeIs(['队列研究', '病例对照研究'])] } }),
  radio('g_observational', 'obs_matching', '是否配比', ['是', '否'], {
    visibleWhen: { all: [typeIs(['病例对照研究'])] } }),
  text('g_observational', 'obs_matching_factors', '配比因素', {
    visibleWhen: { all: [{ field: 'obs_matching', op: 'eq', value: '是' }] } }),
  num('g_observational', 'obs_followup_years', '随访年数', { min: 0, max: 100,
    visibleWhen: { all: [typeIs(['队列研究'])] } }),
  radio('g_observational', 'obs_adjustment', '是否做混杂调整', ['是', '否', '未报告'], {
    visibleWhen: { all: [typeIs(OBSERVATIONAL_TYPES)] } }),
  area('g_observational', 'obs_confounders', '调整的混杂因素'),

  // —— 六、定性研究专项(7)——
  text('g_qualitative', 'qual_method', '定性方法学(如访谈/焦点小组/扎根理论)', {
    required: true, visibleWhen: { all: [typeIs(['定性研究'])] } }),
  text('g_qualitative', 'qual_sampling', '抽样方法(目的抽样等)', {
    visibleWhen: { all: [typeIs(['定性研究'])] } }),
  num('g_qualitative', 'qual_participants', '参与者数量', { min: 0, max: 99999,
    visibleWhen: { all: [typeIs(['定性研究'])] } }),
  text('g_qualitative', 'qual_data_collection', '资料收集方式', {
    visibleWhen: { all: [typeIs(['定性研究'])] } }),
  text('g_qualitative', 'qual_analysis_approach', '分析方法(主题分析等)', {
    visibleWhen: { all: [typeIs(['定性研究'])] } }),
  radio('g_qualitative', 'qual_saturation', '是否报告资料饱和', ['是', '否', '未报告'], {
    visibleWhen: { all: [typeIs(['定性研究'])] } }),
  area('g_qualitative', 'qual_reflexivity', '研究者反身性说明'),

  // —— 七、Meta分析专项(8)——
  num('g_meta', 'meta_study_count', '纳入研究数量', { required: true, min: 1, max: 100000,
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  num('g_meta', 'meta_participant_total', '合并总样本量', { min: 1, max: 100000000,
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  text('g_meta', 'meta_effect_model', '效应模型(固定/随机)', {
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  text('g_meta', 'meta_effect_measure', '效应量类型(RR/OR/MD/SMD)', {
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  num('g_meta', 'meta_heterogeneity_i2', '异质性 I²(%)', { min: 0, max: 100,
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  num('g_meta', 'meta_heterogeneity_p', '异质性检验 P 值', { min: 0, max: 1, step: '0.001',
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  radio('g_meta', 'meta_publication_bias', '发表偏倚评估', ['漏斗图', 'Egger检验', '未评估'], {
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),
  radio('g_meta', 'meta_grade', '证据质量分级(GRADE)', ['高', '中', '低', '极低', '未分级'], {
    visibleWhen: { all: [typeIs(['Meta分析/系统综述'])] } }),

  // —— 八、主要结局指标(10)——
  text('g_primary', 'primary_outcome_name', '主要结局指标名称', { required: true, span: 2 }),
  sel('g_primary', 'primary_outcome_type', '指标类型', ['客观', '主观', '复合终点', '安全性'], { required: true }),
  sel('g_primary', 'primary_outcome_timepoint', '测量时点', ['基线', '治疗中', '治疗结束', '随访期', '其他']),
  text('g_primary', 'primary_measure_tool', '测量工具/量表'),
  text('g_primary', 'primary_unit', '计量单位'),
  num('g_primary', 'primary_effect_value', '效应量数值', { step: '0.0001' }),
  num('g_primary', 'primary_ci_lower', '95%CI 下限', { step: '0.0001' }),
  num('g_primary', 'primary_ci_upper', '95%CI 上限', { step: '0.0001' }),
  num('g_primary', 'primary_p_value', 'P 值', { min: 0, max: 1, step: '0.0001' }),
  area('g_primary', 'primary_outcome_note', '主要结局说明'),

  // —— 九、次要结局指标(10)——
  text('g_secondary', 'secondary_outcome_name', '次要结局指标名称', { span: 2 }),
  sel('g_secondary', 'secondary_outcome_type', '指标类型', ['客观', '主观', '复合终点', '安全性']),
  sel('g_secondary', 'secondary_outcome_timepoint', '测量时点', ['基线', '治疗中', '治疗结束', '随访期', '其他']),
  text('g_secondary', 'secondary_measure_tool', '测量工具/量表'),
  text('g_secondary', 'secondary_unit', '计量单位'),
  num('g_secondary', 'secondary_effect_value', '效应量数值', { step: '0.0001' }),
  num('g_secondary', 'secondary_ci_lower', '95%CI 下限', { step: '0.0001' }),
  num('g_secondary', 'secondary_ci_upper', '95%CI 上限', { step: '0.0001' }),
  num('g_secondary', 'secondary_p_value', 'P 值', { min: 0, max: 1, step: '0.0001' }),
  area('g_secondary', 'secondary_outcome_note', '次要结局说明'),

  // —— 十、统计分析(11)——
  sel('g_stats', 'stat_method_primary', '主要统计方法',
    ['t检验/方差分析', '卡方检验', '非参数检验', '回归分析', '生存分析', 'Meta分析', '其他'], { required: true }),
  text('g_stats', 'stat_software', '统计软件'),
  sel('g_stats', 'stat_analysis_set', '分析集', ['ITT', 'PP', 'FAS', '未说明']),
  num('g_stats', 'stat_alpha', '检验水准 α', { min: 0, max: 1, step: '0.01' }),
  num('g_stats', 'stat_significance_level', '显著性水平', { min: 0, max: 1, step: '0.01' }),
  radio('g_stats', 'stat_sided', '单/双侧检验', ['单侧', '双侧', '未说明']),
  radio('g_stats', 'stat_intention_to_treat', '是否 ITT 分析', ['是', '否', '未说明']),
  radio('g_stats', 'stat_missing_handling', '缺失值处理', ['完整病例', '插补', '多重插补', '未说明']),
  radio('g_stats', 'stat_subgroup', '是否做亚组分析', ['是', '否'], { required: true }),
  text('g_stats', 'stat_subgroup_desc', '亚组说明', {
    visibleWhen: { all: [{ field: 'stat_subgroup', op: 'eq', value: '是' }] } }),
  area('g_stats', 'stat_note', '统计分析补充说明'),

  // —— 十一、偏倚风险评估(5 领域 × 2 = 10 + 总评 1)——
  ...biasDomain('g_bias', 'bias_random', '随机序列产生(选择偏倚)'),
  ...biasDomain('g_bias', 'bias_allocation', '分配隐藏(选择偏倚)'),
  ...biasDomain('g_bias', 'bias_blinding', '盲法(实施/测量偏倚)'),
  ...biasDomain('g_bias', 'bias_incomplete', '不完整结局数据(失访偏倚)'),
  ...biasDomain('g_bias', 'bias_selective', '选择性报告(报告偏倚)'),
  radio('g_bias', 'bias_overall', '总体偏倚风险', ['低风险', '高风险', '不清楚'], { required: true, span: 2 }),

  // —— 十二、结论(5)——
  radio('g_conclusion', 'conclusion_supports_hypothesis', '结论是否支持研究假设', ['支持', '部分支持', '不支持', '无法判断'], { required: true }),
  radio('g_conclusion', 'conclusion_applicability', '临床/实践适用性', ['高', '中', '低'], { required: true }),
  text('g_conclusion', 'conclusion_evidence_level', '证据等级'),
  area('g_conclusion', 'conclusion_summary', '标注结论摘要'),
  area('g_conclusion', 'conclusion_uncertainty', '存疑/待核对事项(请核对人重点关注)'),
];

const crossRules = [
  // 1. 主要结局:置信区间下限必须小于上限
  {
    type: 'ciOrder', field: 'primary_ci_lower',
    params: { upperField: 'primary_ci_upper' },
    message: '主要结局 95%CI 下限必须小于上限,当前区间不成立',
    alsoFields: ['primary_ci_upper'],
  },
  // 2. 次要结局:同上
  {
    type: 'ciOrder', field: 'secondary_ci_lower',
    params: { upperField: 'secondary_ci_upper' },
    message: '次要结局 95%CI 下限必须小于上限,当前区间不成立',
    alsoFields: ['secondary_ci_upper'],
  },
  // 3. 主要结局:效应量应落在置信区间内
  {
    type: 'withinCI', field: 'primary_effect_value',
    params: { lowerField: 'primary_ci_lower', upperField: 'primary_ci_upper' },
    message: '主要结局效应量不在其 95%CI 区间内,请核对数值',
    alsoFields: ['primary_ci_lower', 'primary_ci_upper'],
  },
  // 4. 次要结局:同上
  {
    type: 'withinCI', field: 'secondary_effect_value',
    params: { lowerField: 'secondary_ci_lower', upperField: 'secondary_ci_upper' },
    message: '次要结局效应量不在其 95%CI 区间内,请核对数值',
    alsoFields: ['secondary_ci_lower', 'secondary_ci_upper'],
  },
  // 5. 小样本(N≤30)时必须报告置信区间
  {
    type: 'requireWhen', field: 'primary_ci_lower',
    params: { triggerField: 'sample_total', op: 'lte', value: 30 },
    message: '总样本量 N≤30 属于小样本,必须报告主要结局的 95%CI 下限',
    alsoFields: ['primary_ci_upper'],
  },
  // 6. 多组样本量之和应与总样本量一致
  {
    type: 'sumEquals', field: 'sample_total',
    params: { addFields: ['sample_intervention', 'sample_control'] },
    message: '试验组与对照组样本量之和与总样本量 N 不一致,请核对',
    alsoFields: ['sample_intervention', 'sample_control'],
  },
  // 7. 双侧检验显著性水平应 ≤ 0.05(常见报告规范)
  {
    type: 'compare', field: 'stat_significance_level',
    params: { op: 'lte', value: 0.05 },
    message: '显著性水平通常不高于 0.05,请确认填写是否正确',
  },
  // 8. P 值应在 [0,1](与字段 min/max 双保险,提示跨字段语义)
  {
    type: 'compare', field: 'primary_p_value',
    params: { op: 'gte', value: 0 },
    message: 'P 值必须 ≥ 0',
  },
];

export const annotationTemplate = {
  key: 'doc-annotation',
  name: '标注任务单模板',
  version: 1,
  groups,
  fields,
  crossRules,
};

export const studyTypes = STUDY_TYPES;
export default annotationTemplate;
