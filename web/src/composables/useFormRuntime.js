/**
 * useFormRuntime.js
 * 模板驱动表单的运行时内核,性能设计:
 *  1. model 是单个 reactive 对象,输入只触发一次属性写入,不复制整表;
 *  2. 可见性与错误信息均按字段 key 存为 reactive Map,单个字段变化只影响
 *     依赖它的字段组件(Vue 的细粒度更新),110+ 字段连续输入不整表重渲染;
 *  3. 校验为纯函数 + 300ms 防抖,打字过程不做全量同步计算;
 *  4. 必填类错误只在"触碰过/提交过"后展示,跨字段与格式错误实时展示。
 */
import { reactive, computed, shallowRef, onBeforeUnmount } from 'vue';
import { validateTemplate, evalVisibleWhen } from '@shared/engine.js';

function debounce(fn, wait) {
  let timer = null;
  const wrapped = (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, wait);
  };
  wrapped.flush = (...args) => {
    if (timer) clearTimeout(timer);
    timer = null;
    fn(...args);
  };
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return wrapped;
}

export function useFormRuntime(templateRef, options = {}) {
  const {
    autosaveHandler = null, // (model) => Promise,返回保存时间
    autosaveInterval = 3000,
    validateDelay = 300,
  } = options;

  const model = reactive({});
  // 跨字段 / 格式 / 数值区间类错误(实时):fieldKey -> string[]
  const crossErrors = reactive({});
  // 字段是否已触碰(失焦或输入即标记)
  const touched = reactive({});
  const submitted = shallowRef(false);
  const saveState = reactive({ dirty: false, saving: false, lastSavedAt: null, error: '' });
  let firstDirtyAt = 0;

  const template = computed(() => templateRef.value || templateRef);

  /**
   * 整表校验快照:computed 缓存保证一轮响应式周期内无论多少个分组/锚点消费,
   * 全量校验只执行一次;model 未变时直接命中缓存。
   */
  const validationSnapshot = computed(() => {
    const tpl = template.value;
    if (!tpl) return { valid: true, errorCount: 0, errors: {}, visibility: {} };
    return validateTemplate(tpl, model);
  });

  function isVisible(field) {
    return evalVisibleWhen(field.visibleWhen, model);
  }

  /** 运行防抖校验:必填错误延迟到触碰后,其余实时呈现 */
  const runValidation = debounce(() => {
    const tpl = template.value;
    if (!tpl) return;
    const { errors, visibility } = validateTemplate(tpl, model);

    // 先清空再按键写入,保持响应式精确到字段
    for (const key of Object.keys(crossErrors)) delete crossErrors[key];
    for (const [key, msgs] of Object.entries(errors)) {
      // 必填错误交给字段本地判断(避免未触碰时满屏红字)
      const field = tpl.fields.find((f) => f.key === key);
      const nonRequired = msgs.filter((m) => !m.includes('必填'));
      if (nonRequired.length && field && visibility[key] !== false) {
        crossErrors[key] = nonRequired;
      }
    }
  }, validateDelay);

  /** 必填错误的本地计算(触碰或提交后才显示) */
  const localRequiredError = (field) => {
    if (!field.required) return '';
    if (!submitted.value && !touched[field.key]) return '';
    const v = model[field.key];
    const empty = v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    return empty ? `「${field.label}」为必填项,请补充` : '';
  };

  /** 字段当前要展示的全部错误(供字段组件直接渲染) */
  function fieldErrors(field) {
    if (!isVisible(field)) return [];
    const msgs = [];
    const req = localRequiredError(field);
    if (req) msgs.push(req);
    if (crossErrors[field.key]) msgs.push(...crossErrors[field.key]);
    return msgs;
  }

  function setValue(key, value) {
    if (model[key] === value) return;
    model[key] = value;
    touched[key] = true;
    if (!saveState.dirty) firstDirtyAt = Date.now();
    saveState.dirty = true;
    runValidation();
    // 连续输入超过两个保存周期仍未停顿,强制落库一次,保证草稿时效性
    if (Date.now() - firstDirtyAt > autosaveInterval * 2) {
      firstDirtyAt = Date.now();
      scheduleAutosave.flush();
    } else {
      scheduleAutosave();
    }
  }

  function markTouched(key) {
    touched[key] = true;
  }

  /** 一次性灌入数据(加载草稿/版本),重置触碰状态并做一次全量校验 */
  function loadData(data = {}, markClean = true) {
    for (const key of Object.keys(model)) delete model[key];
    Object.assign(model, data);
    for (const key of Object.keys(touched)) delete touched[key];
    submitted.value = false;
    if (markClean) {
      saveState.dirty = false;
      firstDirtyAt = 0;
    }
    runValidation.flush();
  }

  /** 提交前全量校验:同步执行,返回引擎完整结果 */
  function validateAll() {
    runValidation.flush();
    const tpl = template.value;
    const result = validateTemplate(tpl, model);
    submitted.value = true;
    // 把非必填错误也同步刷新一遍
    for (const key of Object.keys(crossErrors)) delete crossErrors[key];
    for (const [key, msgs] of Object.entries(result.errors)) {
      const nonRequired = msgs.filter((m) => !m.includes('必填'));
      if (nonRequired.length) crossErrors[key] = nonRequired;
    }
    return result;
  }

  function visibleErrorCount() {
    return validationSnapshot.value.errorCount;
  }

  /** 每个分组的错误数(锚点目录用),读缓存快照,不重复跑校验 */
  function groupErrorCount(groupKey) {
    const tpl = template.value;
    const errors = validationSnapshot.value.errors;
    return tpl.fields
      .filter((f) => f.group === groupKey && errors[f.key])
      .reduce((sum, f) => sum + errors[f.key].length, 0);
  }

  // —— 自动保存 ——
  const doSave = async () => {
    if (!autosaveHandler || !saveState.dirty || saveState.saving) return;
    saveState.saving = true;
    saveState.error = '';
    try {
      const snapshot = JSON.parse(JSON.stringify(model));
      const res = await autosaveHandler(snapshot);
      saveState.dirty = false;
      firstDirtyAt = 0;
      saveState.lastSavedAt = res?.savedAt || new Date().toISOString();
    } catch (err) {
      saveState.error = err.message || '自动保存失败';
    } finally {
      saveState.saving = false;
    }
  };
  const scheduleAutosave = debounce(doSave, autosaveInterval);

  async function flushSave() {
    if (!autosaveHandler) return;
    runValidation.flush();
    await doSave();
  }

  // 页面隐藏 / 关闭前尽量落库一次
  const onHide = () => {
    if (document.visibilityState === 'hidden' && saveState.dirty) {
      scheduleAutosave.flush();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onHide);
  }
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onHide);
    scheduleAutosave.cancel();
    runValidation.cancel();
  });

  return {
    model,
    crossErrors,
    saveState,
    isVisible,
    fieldErrors,
    setValue,
    markTouched,
    loadData,
    validateAll,
    visibleErrorCount,
    groupErrorCount,
    flushSave,
    runValidation,
  };
}
