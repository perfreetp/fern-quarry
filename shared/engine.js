/**
 * shared/engine.js
 * 模板驱动的纯函数引擎:字段可见性联动 + 校验(必填 / 类型 / 区间 / 跨字段)。
 * 前端(web)与后端(server)共用同一份实现:
 *  - 前端:输入时即时提示、提交前拦截
 *  - 后端:提交 / 核对时复验,作为最终权威
 * 不依赖任何运行时 API,可在 Node 与浏览器中直接运行。
 */

export function isEmpty(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function compareOp(left, op, right) {
  switch (op) {
    case 'eq': return left === right;
    case 'ne': return left !== right;
    case 'lt': return left < right;
    case 'lte': return left <= right;
    case 'gt': return left > right;
    case 'gte': return left >= right;
    default: return false;
  }
}

/**
 * 单条件: { field, op, value }
 * op: eq | ne | in | notIn | checked | filled | empty | lt | lte | gt | gte
 */
export function evalCondition(cond, model) {
  const actual = model[cond.field] ?? null;
  const expected = cond.value;
  switch (cond.op) {
    case 'eq':
      return Array.isArray(expected) ? expected.includes(actual) : actual === expected;
    case 'ne':
      return Array.isArray(expected) ? !expected.includes(actual) : actual !== expected;
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    case 'notIn':
      return Array.isArray(expected) && !expected.includes(actual);
    case 'checked':
      return actual === true;
    case 'filled':
      return !isEmpty(actual);
    case 'empty':
      return isEmpty(actual);
    case 'lt': case 'lte': case 'gt': case 'gte': {
      const n = toNumber(actual);
      const e = toNumber(expected);
      if (n === null || Number.isNaN(n) || e === null || Number.isNaN(e)) return false;
      return compareOp(n, cond.op, e);
    }
    default:
      return false;
  }
}

/**
 * 可见性规则: { mode?: 'all'|'any', all?: Cond[], any?: Cond[], not?: Cond[] }
 * 缺省(undefined)表示始终可见。
 */
export function evalVisibleWhen(rule, model) {
  if (!rule) return true;
  const all = rule.all || [];
  const any = rule.any || [];
  const not = rule.not || [];
  const allOk = all.length === 0 || all.every((c) => evalCondition(c, model));
  const anyOk = any.length === 0 || any.some((c) => evalCondition(c, model));
  const notOk = not.length === 0 || not.every((c) => !evalCondition(c, model));
  return allOk && anyOk && notOk;
}

/** 计算整模板的可见性映射 { fieldKey: boolean } */
export function computeVisibility(template, model) {
  const map = {};
  for (const field of template.fields || []) {
    map[field.key] = evalVisibleWhen(field.visibleWhen, model);
  }
  return map;
}

/** 收集跨字段规则引用到的全部字段 key */
function involvedFields(rule) {
  const p = rule.params || {};
  const keys = [
    rule.field,
    p.upperField, p.lowerField, p.valueField,
    p.triggerField, p.otherField,
    ...(p.addFields || []),
    ...(rule.alsoFields || []),
  ];
  return keys.filter((k) => typeof k === 'string');
}

/**
 * 跨字段规则返回错误文案;通过(或字段未填全、暂不判定)返回 null。
 * type:
 *  ciOrder     置信区间下限 < 上限
 *  withinCI    效应量落在区间内
 *  sumEquals   若干字段之和等于目标字段
 *  requireWhen 触发条件成立时目标字段必填
 *  compare     与常量或另一字段做数值比较
 */
function evalCrossRule(rule, model) {
  const p = rule.params || {};
  const get = (k) => (k === undefined ? undefined : model[k]);
  switch (rule.type) {
    case 'ciOrder': {
      const lo = toNumber(get(rule.field));
      const hi = toNumber(get(p.upperField));
      if (lo === null || hi === null || Number.isNaN(lo) || Number.isNaN(hi)) return null;
      return lo < hi ? null : rule.message;
    }
    case 'withinCI': {
      const v = toNumber(get(rule.field));
      const lo = toNumber(get(p.lowerField));
      const hi = toNumber(get(p.upperField));
      if ([v, lo, hi].some((x) => x === null || Number.isNaN(x))) return null;
      return v >= lo && v <= hi ? null : rule.message;
    }
    case 'sumEquals': {
      const total = toNumber(get(rule.field));
      const parts = (p.addFields || []).map((k) => toNumber(get(k)));
      if (total === null || Number.isNaN(total)) return null;
      if (parts.some((x) => x === null || Number.isNaN(x))) return null;
      return parts.reduce((a, b) => a + b, 0) === total ? null : rule.message;
    }
    case 'requireWhen': {
      const trigger = toNumber(get(p.triggerField));
      if (trigger === null || Number.isNaN(trigger)) return null;
      if (!compareOp(trigger, p.op, p.value)) return null;
      return isEmpty(get(rule.field)) ? rule.message : null;
    }
    case 'compare': {
      const v = toNumber(get(rule.field));
      if (v === null || Number.isNaN(v)) return null;
      if (p.otherField) {
        const o = toNumber(get(p.otherField));
        if (o === null || Number.isNaN(o)) return null;
        return compareOp(v, p.op, o) ? null : rule.message;
      }
      return compareOp(v, p.op, p.value) ? null : rule.message;
    }
    default:
      return null;
  }
}

/**
 * 全量校验。隐藏字段不参与校验;返回:
 * { valid, errorCount, errors: { fieldKey: string[] }, visibility: { fieldKey: boolean } }
 */
export function validateTemplate(template, model) {
  const visibility = computeVisibility(template, model);
  const errors = {};
  const push = (key, msg) => {
    if (!errors[key]) errors[key] = [];
    errors[key].push(msg);
  };

  for (const field of template.fields || []) {
    if (visibility[field.key] === false) continue;
    const raw = model[field.key];

    if (field.required && isEmpty(raw)) {
      push(field.key, `「${field.label}」为必填项,请补充`);
      continue;
    }
    if (isEmpty(raw)) continue;

    if (field.type === 'number') {
      const n = toNumber(raw);
      if (Number.isNaN(n)) {
        push(field.key, `「${field.label}」必须是数值`);
      } else {
        if (field.min !== undefined && field.min !== null && n < field.min) {
          push(field.key, `「${field.label}」不能小于 ${field.min}`);
        }
        if (field.max !== undefined && field.max !== null && n > field.max) {
          push(field.key, `「${field.label}」不能大于 ${field.max}`);
        }
      }
    }
    if (field.pattern && !new RegExp(field.pattern).test(String(raw))) {
      push(field.key, field.patternMessage || `「${field.label}」格式不正确`);
    }
    if (field.maxLength && String(raw).length > field.maxLength) {
      push(field.key, `「${field.label}」长度不能超过 ${field.maxLength} 个字符`);
    }
  }

  for (const rule of template.crossRules || []) {
    if (involvedFields(rule).some((k) => visibility[k] === false)) continue;
    const message = evalCrossRule(rule, model);
    if (message) {
      push(rule.field, message);
      for (const k of rule.alsoFields || []) push(k, message);
    }
  }

  const errorCount = Object.values(errors).reduce((sum, list) => sum + list.length, 0);
  return { valid: errorCount === 0, errorCount, errors, visibility };
}

/** 字段 key -> 字段定义 的索引,供渲染层使用 */
export function indexFields(template) {
  const map = {};
  for (const field of template.fields || []) map[field.key] = field;
  return map;
}
