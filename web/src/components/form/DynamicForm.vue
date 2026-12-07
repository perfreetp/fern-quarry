<script setup>
/**
 * DynamicForm.vue —— 模板驱动的整单渲染器(登记单/标注单共用)。
 * 职责:分组渲染、右侧锚点目录、错误定位滚动、保存状态条、提交拦截。
 * 校验与自动保存逻辑全部来自 useFormRuntime,本组件只负责组织视图。
 */
import { computed, ref, nextTick } from 'vue';
import { useFormRuntime } from '@/composables/useFormRuntime.js';
import FieldShell from './FieldShell.vue';
import { fmtDateTime } from '@/utils/status.js';

const props = defineProps({
  template: { type: Object, required: true },
  initialData: { type: Object, default: () => ({}) },
  disabled: { type: Boolean, default: false },
  // 核对页字段批注 { fieldKey: '意见' }
  reviewComments: { type: Object, default: () => ({}) },
  autosaveHandler: { type: Function, default: null },
  autosaveInterval: { type: Number, default: 3000 },
  submitLabel: { type: String, default: '提交单据' },
  showSaveBar: { type: Boolean, default: true },
  showSubmitButton: { type: Boolean, default: true },
});
const emit = defineEmits(['request-submit', 'data-change']);

const runtime = useFormRuntime(ref(props.template), {
  autosaveHandler: props.autosaveHandler,
  autosaveInterval: props.autosaveInterval,
});
const {
  model, saveState, isVisible, fieldErrors, setValue, markTouched,
  loadData, validateAll, groupErrorCount, flushSave,
} = runtime;

// 初次灌入(草稿恢复 / 版本回显)
loadData(props.initialData || {}, true);

const groups = computed(() => props.template.groups || []);
const fieldsByGroup = computed(() => {
  const map = {};
  for (const g of groups.value) map[g.key] = [];
  for (const field of props.template.fields || []) {
    (map[field.group] ||= []).push(field);
  }
  return map;
});
const visibleGroupCount = computed(() =>
  groups.value.filter((g) => (fieldsByGroup.value[g.key] || []).some((f) => isVisible(f))).length);

function onChange(key, value) {
  setValue(key, value);
  emit('data-change', { key, value, model });
}

/** 校验并返回数据(无效返回 null);只做校验,不触发业务提交,避免与父组件重复提交 */
async function handleSubmit() {
  submitError.value = '';
  const result = validateAll();
  if (!result.valid) {
    submitError.value = `共有 ${result.errorCount} 处问题,已在字段旁标出原因,修正后才能提交`;
    await nextTick();
    scrollToFirstError(result);
    return null;
  }
  return JSON.parse(JSON.stringify(model));
}

/** 内置底部按钮:校验通过后把数据交给父组件处理 */
async function onBuiltinSubmit() {
  const payload = await handleSubmit();
  if (payload) emit('request-submit', payload);
}

function scrollToFirstError(result) {
  const firstKey = Object.keys(result.errors)[0];
  const el = document.querySelector(`[data-field-key="${firstKey}"]`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash-error');
    setTimeout(() => el.classList.remove('flash-error'), 1600);
  }
}

function scrollToGroup(key) {
  document.getElementById(`group-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

defineExpose({
  runtime,
  model,
  validateAll,
  flushSave,
  handleSubmit,
  getData: () => JSON.parse(JSON.stringify(model)),
});
</script>

<template>
  <div>
    <div class="form-layout">
      <div class="form-main">
        <section
          v-for="group in groups"
          :id="`group-${group.key}`"
          :key="group.key"
          class="group-section card card-pad"
          v-show="(fieldsByGroup[group.key] || []).some((f) => isVisible(f))"
        >
          <div class="group-head">
            <h3>{{ group.title }}</h3>
            <span v-if="group.description" class="group-desc">{{ group.description }}</span>
            <span v-if="groupErrorCount(group.key) > 0" class="group-err">
              {{ groupErrorCount(group.key) }} 处待修正
            </span>
          </div>
          <div class="form-grid">
            <div
              v-for="field in fieldsByGroup[group.key]"
              :key="field.key"
              :data-field-key="field.key"
              class="field-wrapper"
            >
              <FieldShell
                :model="model"
                :field="field"
                :errors="fieldErrors(field)"
                :disabled="disabled"
                :review-comment="reviewComments[field.key] || ''"
                @change="onChange"
                @blur="markTouched"
              />
            </div>
          </div>
        </section>

        <div v-if="submitError" class="review-opinion returned mt-16">
          <b>无法提交:</b>{{ submitError }}
        </div>

        <div class="flex-between mt-24" v-if="!disabled && showSubmitButton">
          <span class="muted small">
            当前显示 {{ visibleGroupCount }} 个分组 / {{ template.fields.length }} 个候选字段(随研究类型联动)
          </span>
          <button class="btn btn-primary" @click="onBuiltinSubmit">{{ submitLabel }}</button>
        </div>
      </div>

      <!-- 右侧分组锚点 -->
      <nav class="form-anchor card card-pad">
        <div class="small muted mb-8">分组目录</div>
        <a
          v-for="group in groups"
          :key="group.key"
          href="javascript:void(0)"
          :class="{ 'has-error': groupErrorCount(group.key) > 0 }"
          v-show="(fieldsByGroup[group.key] || []).some((f) => isVisible(f))"
          @click="scrollToGroup(group.key)"
        >
          <span>{{ group.title.replace(/^[一二三四五六七八九十]+、/, '') }}</span>
          <span v-if="groupErrorCount(group.key) > 0" class="anchor-err">
            {{ groupErrorCount(group.key) }}⚠
          </span>
        </a>
      </nav>
    </div>

    <!-- 自动保存状态条 -->
    <div v-if="showSaveBar && autosaveHandler" class="save-bar">
      <span class="save-dot" :class="{ dirty: saveState.dirty, saving: saveState.saving }"></span>
      <span v-if="saveState.saving">正在自动保存草稿…</span>
      <span v-else-if="saveState.error">自动保存失败:{{ saveState.error }}</span>
      <span v-else-if="saveState.dirty">有未保存修改,{{ Math.round(autosaveInterval / 1000) }} 秒内自动保存</span>
      <span v-else>草稿已自动保存{{ saveState.lastSavedAt ? ` · ${fmtDateTime(saveState.lastSavedAt)}` : '' }}</span>
      <button v-if="saveState.dirty && !saveState.saving" class="btn btn-sm" @click="flushSave">立即保存</button>
    </div>
  </div>
</template>

<style scoped>
.field-wrapper { min-width: 0; }
.flash-error {
  animation: flash 1.6s ease;
  border-radius: 8px;
}
@keyframes flash {
  0%, 100% { background: transparent; }
  15% { background: rgba(220, 38, 38, 0.12); }
}
</style>
