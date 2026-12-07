/**
 * shared/templates/registration.js
 * 文献登记单模板。登记单是流程入口,字段相对简单,全部为平铺两组。
 */

export const registrationTemplate = {
  key: 'doc-registration',
  name: '文献登记单模板',
  version: 1,
  groups: [
    { key: 'g_source', title: '一、文献来源', description: '记录文献的检索来源与唯一标识' },
    { key: 'g_pub', title: '二、出版与分类信息', description: '题录信息与初步纳入判断' },
  ],
  fields: [
    // —— 一、文献来源 ——
    { group: 'g_source', key: 'reg_title', label: '文献题名', type: 'text', required: true, maxLength: 300, span: 2 },
    { group: 'g_source', key: 'reg_authors', label: '作者', type: 'text', required: true, maxLength: 200, span: 2 },
    { group: 'g_source', key: 'reg_doi', label: 'DOI', type: 'text', required: false, pattern: '^10\\.[0-9]{4,9}/[-._;()/:A-Za-z0-9]+$', patternMessage: 'DOI 格式不正确,示例:10.1000/xyz123' },
    { group: 'g_source', key: 'reg_pmid', label: 'PubMed ID', type: 'text', required: false },
    { group: 'g_source', key: 'reg_database', label: '检索数据库', type: 'select', required: true,
      options: ['PubMed', 'Embase', 'Cochrane Library', 'Web of Science', 'CNKI', '万方', '其他'] },
    { group: 'g_source', key: 'reg_otherDatabase', label: '其他数据库名称', type: 'text', required: true,
      visibleWhen: { all: [{ field: 'reg_database', op: 'eq', value: '其他' }] } },
    { group: 'g_source', key: 'reg_keyword', label: '检索关键词 / 检索式', type: 'textarea', required: false, span: 2 },
    { group: 'g_source', key: 'reg_url', label: '原文链接', type: 'text', required: false, span: 2 },

    // —— 二、出版与分类 ——
    { group: 'g_pub', key: 'reg_journal', label: '期刊 / 会议名称', type: 'text', required: true, span: 2 },
    { group: 'g_pub', key: 'reg_year', label: '发表年份', type: 'number', required: true, min: 1900, max: 2100 },
    { group: 'g_pub', key: 'reg_language', label: '语种', type: 'select', required: true, options: ['中文', '英文', '日文', '其他'] },
    { group: 'g_pub', key: 'reg_docType', label: '文献类型', type: 'select', required: true,
      options: ['期刊论文', '会议论文', '学位论文', '指南', '系统综述', '其他'] },
    { group: 'g_pub', key: 'reg_researcher', label: '登记人', type: 'text', required: true },
    { group: 'g_pub', key: 'reg_abstract', label: '摘要', type: 'textarea', required: false, span: 2 },
    { group: 'g_pub', key: 'reg_includeDecision', label: '初筛结论', type: 'radio', required: true,
      options: ['纳入', '排除', '待定'] },
    { group: 'g_pub', key: 'reg_excludeReason', label: '排除理由', type: 'textarea', required: true,
      visibleWhen: { all: [{ field: 'reg_includeDecision', op: 'eq', value: '排除' }] }, span: 2 },
    { group: 'g_pub', key: 'reg_duplicate', label: '是否重复文献', type: 'radio', required: true, options: ['否', '是'] },
    { group: 'g_pub', key: 'reg_duplicateOf', label: '重复文献标识', type: 'text', required: true,
      visibleWhen: { all: [{ field: 'reg_duplicate', op: 'eq', value: '是' }] } },
    { group: 'g_pub', key: 'reg_funder', label: '基金资助', type: 'text', required: false },
    { group: 'g_pub', key: 'reg_conflict', label: '利益冲突声明', type: 'select', required: true, options: ['无', '有', '未声明'] },
    { group: 'g_pub', key: 'reg_note', label: '备注', type: 'textarea', required: false, span: 2 },
  ],
  crossRules: [
    {
      type: 'requireWhen',
      field: 'reg_doi',
      params: { triggerField: 'reg_year', op: 'gte', value: 2010 },
      message: '2010 年及以后发表的文献原则上应有 DOI,请补充或在备注说明',
      alsoFields: ['reg_note'],
    },
  ],
};

export default registrationTemplate;
