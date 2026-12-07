<script setup>
/**
 * TaskReviewView.vue —— 核对员作业页。
 * 展示最新冻结版本(只读动态表单),核对意见单挂在该版本上:
 * 可写整体意见,并对任意字段加批注;退回必须填意见,通过可选填。
 */
import { onMounted, ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DynamicForm from '@/components/form/DynamicForm.vue';
import { useTemplateStore } from '@/stores/templates';
import { useTaskStore } from '@/stores/tasks';
import { useToastStore } from '@/stores/toast';
import { ApiError } from '@/api/client';
import { TASK_STATUS_META, fmtDateTime, fmtTime } from '@/utils/status.js';

const route = useRoute();
const router = useRouter();
const tplStore = useTemplateStore();
const taskStore = useTaskStore();
const toast = useToastStore();

const taskId = Number(route.params.id);
const template = ref(null);
const formRef = ref(null);
const opinion = ref('');
const fieldComments = ref({});
const commentFieldKey = ref('');
const commentText = ref('');
const submitting = ref(false);

const detail = computed(() => taskStore.detail);
const task = computed(() => detail.value?.task);
const latestVersion = computed(() => detail.value?.versions?.[0] || null);
const reviews = computed(() => detail.value?.reviews || []);

onMounted(async () => {
  const cached = await tplStore.load('doc-annotation');
  template.value = cached.template;
  await taskStore.fetchDetail(taskId);
});

const templateFields = computed(() => template.value?.fields || []);
const commentableFields = computed(() =>
  templateFields.value
    .filter((f) => latestVersion.value?.formData?.[f.key] !== undefined)
    .map((f) => ({ key: f.key, label: f.label })));

function addFieldComment() {
  if (!commentFieldKey.value || !commentText.value.trim()) {
    toast.error('请选择字段并填写批注内容');
    return;
  }
  fieldComments.value[commentFieldKey.value] = commentText.value.trim();
  commentFieldKey.value = '';
  commentText.value = '';
  toast.success('字段批注已添加');
}
function removeComment(key) {
  delete fieldComments.value[key];
}

async function decide(decision) {
  if (decision === 'returned' && !opinion.value.trim()) {
    toast.error('退回时必须填写核对意见');
    return;
  }
  submitting.value = true;
  try {
    const res = await taskStore.review(taskId, {
      decision,
      opinion: opinion.value.trim(),
      fieldComments: fieldComments.value,
    });
    toast.success(decision === 'approved' ? `核对通过(${res.reviewNo})` : `已退回(${res.reviewNo})`);
    router.push('/tasks');
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) toast.error('当前身份无权核对,请切换核对员/管理员身份');
    else toast.error(e.message);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div v-if="task && template && latestVersion">
    <div class="page-head flex-between">
      <div>
        <h2>
          核对 · {{ task.taskNo }}
          <span class="tag" :class="TASK_STATUS_META[task.status]?.cls" style="margin-left: 8px">
            {{ TASK_STATUS_META[task.status]?.label }}
          </span>
        </h2>
        <p class="sub">
          当前核对版本 v{{ latestVersion.versionNo }} · 提交人 {{ latestVersion.submitterName }}
          · {{ fmtDateTime(latestVersion.submittedAt) }}
        </p>
      </div>
      <div class="flex gap-8">
        <button class="btn" @click="router.push('/tasks')">返回</button>
        <button class="btn btn-danger" :disabled="submitting || task.status !== 'pending_review'" @click="decide('returned')">退回修改</button>
        <button class="btn btn-primary" :disabled="submitting || task.status !== 'pending_review'" @click="decide('approved')">核对通过</button>
      </div>
    </div>

    <div v-if="task.status !== 'pending_review'" class="review-opinion returned mb-16">
      该任务当前状态为「{{ TASK_STATUS_META[task.status]?.label }}」,不可再核对,以下为版本只读内容。
    </div>

    <!-- 历史核对意见 -->
    <div v-for="r in reviews" :key="r.id" class="review-opinion mb-16" :class="r.decision">
      <b>{{ r.decision === 'approved' ? '核对通过' : '核对退回' }} · {{ r.reviewNo }}</b>
      <span class="muted small" style="margin-left: 8px">{{ r.reviewerName }} · {{ fmtTime(r.createdAt) }} · 挂在 v{{ latestVersion.versionNo }}</span>
      <p class="mt-8">{{ r.opinion || '（无文字意见）' }}</p>
      <div v-if="Object.keys(r.fieldComments || {}).length" class="mt-8">
        <span v-for="(txt, key) in r.fieldComments" :key="key" class="field-comment-flag" style="margin-right: 8px">
          {{ templateFields.find((f) => f.key === key)?.label || key }}:{{ txt }}
        </span>
      </div>
    </div>

    <div class="form-layout" style="grid-template-columns: minmax(0,1fr) 320px">
      <DynamicForm
        ref="formRef"
        :template="template"
        :initial-data="latestVersion.formData"
        :disabled="true"
        :review-comments="fieldComments"
        :show-save-bar="false"
      />

      <!-- 核对意见单编辑面板 -->
      <aside class="flex" style="flex-direction: column; gap: 16px">
        <div class="card card-pad">
          <h3 class="mb-16">核对意见单</h3>
          <label class="field-label mb-8">整体意见<span class="req" style="margin-left: 2px">*</span></label>
          <textarea
            v-model="opinion"
            class="field-control"
            rows="5"
            placeholder="退回时必填;通过时可简要说明"
          ></textarea>

          <label class="field-label mt-16 mb-8">字段级批注(可选)</label>
          <select v-model="commentFieldKey" class="field-control mb-8">
            <option value="" disabled>选择要批注的字段…</option>
            <option v-for="f in commentableFields" :key="f.key" :value="f.key">{{ f.label }}</option>
          </select>
          <textarea v-model="commentText" class="field-control" rows="2" placeholder="该字段存在的问题…"></textarea>
          <button class="btn btn-sm mt-8" @click="addFieldComment">+ 添加批注</button>

          <div v-if="Object.keys(fieldComments).length" class="mt-16">
            <div v-for="(txt, key) in fieldComments" :key="key" class="review-opinion returned mb-8" style="padding: 10px 12px">
              <div class="flex-between">
                <b class="small">{{ templateFields.find((f) => f.key === key)?.label || key }}</b>
                <button class="btn btn-ghost btn-sm btn-danger" @click="removeComment(key)">移除</button>
              </div>
              <p class="small mt-8">{{ txt }}</p>
            </div>
          </div>
        </div>

        <div class="card card-pad small muted">
          <p class="mb-8">📌 核对规则</p>
          <p>· 核对意见单绑定当前版本 v{{ latestVersion.versionNo }},提交后版本内容冻结不可改;</p>
          <p>· 退回后标注员修改再提交会生成新版本,原意见保留可追溯;</p>
          <p>· 每次通过/退回都会记录操作人与时间。</p>
        </div>
      </aside>
    </div>
  </div>
  <div v-else class="empty-state">版本数据加载中…</div>
</template>
