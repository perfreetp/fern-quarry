<script setup>
/**
 * FieldShell.vue —— 字段外壳:可见性判断、标签、必填星号、错误标注。
 * visible 是组件内 computed,联动条件变化时仅本字段 v-if 切换,
 * 不触发表单级重渲染。
 */
import { computed } from 'vue';
import { evalVisibleWhen } from '@shared/engine.js';
import DynamicField from './DynamicField.vue';

const props = defineProps({
  model: { type: Object, required: true },
  field: { type: Object, required: true },
  errors: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
  reviewComment: { type: String, default: '' },
});
const emit = defineEmits(['change', 'blur']);

const visible = computed(() => evalVisibleWhen(props.field.visibleWhen, props.model));
const hasError = computed(() => props.errors.length > 0);
const spanClass = computed(() => (props.field.span === 2 ? 'span-2' : ''));

// select / radio 也走统一 change 出口
function onInput(key, v) { emit('change', key, v); }
</script>

<template>
  <div v-if="visible" class="field-item" :class="spanClass">
    <label class="field-label">
      <span class="req" v-if="field.required">*</span>
      <span>{{ field.label }}</span>
    </label>

    <!-- 下拉选择 -->
    <select
      v-if="field.type === 'select'"
      :value="model[field.key] ?? ''"
      class="field-control"
      :class="{ 'control-error': hasError, 'control-readonly': disabled }"
      :disabled="disabled"
      @change="onInput(field.key, $event.target.value)"
      @blur="emit('blur', field.key)"
    >
      <option value="" disabled>请选择</option>
      <option v-for="opt in field.options" :key="opt" :value="opt">{{ opt }}</option>
    </select>

    <!-- 单选组 -->
    <div v-else-if="field.type === 'radio'" class="radio-row" :class="{ 'control-error': hasError }">
      <label v-for="opt in field.options" :key="opt" class="radio-option">
        <input
          type="radio"
          :name="field.key"
          :value="opt"
          :checked="model[field.key] === opt"
          :disabled="disabled"
          @change="onInput(field.key, opt)"
          @blur="emit('blur', field.key)"
        />
        <span>{{ opt }}</span>
      </label>
    </div>

    <!-- 其余文本/数字/多行类型 -->
    <DynamicField
      v-else
      :model="model"
      :field="field"
      :disabled="disabled"
      :has-error="hasError"
      @change="onInput"
      @blur="(k) => emit('blur', k)"
    />

    <!-- 核对员在该字段上的批注 -->
    <div v-if="reviewComment" class="field-comment-flag">📝 核对批注:{{ reviewComment }}</div>

    <!-- 字段旁的错误原因(可多条,如必填 + 区间) -->
    <div v-for="(msg, i) in errors" :key="i" class="field-error">
      <span>⚠</span><span>{{ msg }}</span>
    </div>
  </div>
</template>
