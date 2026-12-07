<script setup>
/**
 * DynamicField.vue —— 单个字段的控件渲染。
 * 只接收稳定 props(model/field),内部直接读写 model[key],
 * 输入时父组件与其他字段组件不重渲染(Vue 细粒度响应式)。
 */
import { computed } from 'vue';

const props = defineProps({
  model: { type: Object, required: true },
  field: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  hasError: { type: Boolean, default: false },
});
const emit = defineEmits(['change', 'blur']);

const value = computed({
  get: () => props.model[props.field.key] ?? '',
  set: (v) => {
    props.model[props.field.key] = v === '' ? '' : v;
    emit('change', props.field.key, v);
  },
});

const inputClass = computed(() => [
  'field-control',
  { 'control-readonly': props.disabled, 'control-error': props.hasError },
]);
</script>

<template>
  <!-- 文本 / 数字 / 多行文本 -->
  <textarea
    v-if="field.type === 'textarea'"
    v-model="value"
    :class="inputClass"
    :placeholder="`请输入${field.label}`"
    :disabled="disabled"
    :maxlength="field.maxLength || undefined"
    @blur="emit('blur', field.key)"
  />
  <input
    v-else-if="field.type === 'number'"
    v-model="value"
    type="number"
    :class="inputClass"
    :min="field.min"
    :max="field.max"
    :step="field.step ?? 'any'"
    :placeholder="field.placeholder ?? '数值'"
    :disabled="disabled"
    inputmode="decimal"
    @blur="emit('blur', field.key)"
  />
  <input
    v-else
    v-model="value"
    type="text"
    :class="inputClass"
    :placeholder="`请输入${field.label}`"
    :disabled="disabled"
    :maxlength="field.maxLength || undefined"
    @blur="emit('blur', field.key)"
  />
</template>
