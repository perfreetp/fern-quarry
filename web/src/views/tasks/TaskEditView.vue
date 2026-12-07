<script setup>
/**
 * TaskEditView.vue —— 标注作业页(110 字段)。
 * 关键能力:
 *  - 进入时优先恢复服务端草稿;无草稿则以最新版本/空单为起点(关掉页面回来可续填);
 *  - 每 3 秒自动保存草稿,切后台/关页面前兜底再存一次;
 *  - 提交走前端全量校验 + 服务端复验,任一不过都禁止提交并在字段旁标原因;
 *  - 右侧版本时间线,可查看每个冻结版本及挂在该版本上的核对意见。
 */
import { onMounted, onBeforeUnmount, ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DynamicForm from '@/components/form/DynamicForm.vue';
import { useTemplateStore } from '@/stores/templates';
import { useTaskStore } from '@/stores/tasks';
import { useToastStore } from '@/stores/toast';
import { keepalivedPut, ApiError } from '@/api/client';
import { TASK_STATUS_META, AUDIT_ACTION_META, fmtDateTime, fmtTime } from '@/utils/status.js';

const route = useRoute();
const router = useRouter();
const tplStore = useTemplateStore();
const taskStore = useTaskStore();
const toast = useToastStore();

const taskId = Number(route.params.id);
const template = ref(null);
const initialData = ref({});
const formRef = ref(null);
const auditLogs = ref([]);
const selectedVersion = ref(null);
const selectedVersionData = ref(null);
const restoring = ref(true);

const detail = computed(() => taskStore.detail);
const task = computed(() => detail.value?.task);
const reviews = computed(() => detail.value?.reviews || []);
const versions = computed(() => detail.value?.versions || []);
const readonly = computed(() => ['pending_review', 'approved'].includes(task.value?.status));
const returnedReview = computed(() =>
  reviews.value.find((r) => r.decision === 'returned' && task.value?.status === 'returned') || null);

// 最新一次退回意见里的字段批注,直接标在对应字段旁
const reviewComments = computed(() => returnedReview.value?.fieldComments || {});

onMounted(async () => {
  const cached = await tplStore.load('doc-annotation');
  template.value = cached.template;
  const d = await taskStore.fetchDetail(taskId);

  // 草稿优先;其次最新提交版本(退回后续改的起点);最后空单
  if (d.draft?.formData && Object.keys(d.draft.formData).length) {
    initialData.value = d.draft.formData;
    toast.push(`已恢复 ${fmtDateTime(d.draft.updatedAt)} 自动保存的草稿,可继续填写`, 'info', 5000);
  } else if (d.versions.length) {
    initialData.value = d.versions[0].formData;
  }
  restoring.value = false;
  auditLogs.value = await taskStore.fetchAudit('task', taskId);
  window.addEventListener('beforeunload', onBeforeUnload);
});

const autosaveHandler = async (snapshot) => {
  const res = await taskStore.saveDraft(taskId, snapshot);
  return res;
};

async function onSubmit(payload) {
  try {
    const res = await taskStore.submit(taskId, payload);
    toast.success(`已提交 v${res.versionNo},单据进入待核对`);
    await taskStore.fetchDetail(taskId);
    auditLogs.value = await taskStore.fetchAudit('task', taskId);
    router.push('/tasks');
  } catch (e) {
    if (e instanceof ApiError && e.status === 422) {
      // 服务端复验失败:把服务端结果合并进本地展示
      toast.error('服务端复验未通过,请按字段旁提示修正后再提交');
      const v = e.payload.validation;
      if (v?.errors && formRef.value) {
        const rt = formRef.value.runtime;
        for (const key of Object.keys(rt.crossErrors)) delete rt.crossErrors[key];
        for (const [key, msgs] of Object.entries(v.errors)) {
          const nonReq = msgs.filter((m) => !m.includes('必填'));
          if (nonReq.length) rt.crossErrors[key] = nonReq;
        }
      }
    } else {
      toast.error(e.message);
    }
  }
}

async function submitForm() {
  const payload = await formRef.value.handleSubmit();
  if (!payload) {
    toast.error('校验未通过,已定位到第一处问题');
    return;
  }
  // 提交前把最后一次改动落库,避免草稿与提交版本不一致
  await formRef.value.flushSave();
  await onSubmit(payload);
}

function onBeforeUnload() {
  const rt = formRef.value?.runtime;
  if (rt?.saveState.dirty) {
    keepalivedPut(`/tasks/${taskId}/draft`, { formData: rt.model });
  }
}

async function viewVersion(versionId) {
  selectedVersion.value = versionId;
  const res = await taskStore.fetchVersion(taskId, versionId);
  selectedVersionData.value = res;
}
function closeVersion() {
  selectedVersion.value = null;
  selectedVersionData.value = null;
}

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload);
  onBeforeUnload();
});
</script>

<template>
  <div v-if="task && template && !restoring">
    <div class="page-head flex-between">
      <div>
        <h2>
          {{ task.taskNo }}
          <span class="tag" :class="TASK_STATUS_META[task.status]?.cls" style="margin-left: 8px">
            {{ TASK_STATUS_META[task.status]?.label }}
          </span>
          <span class="tag badge-count" style="margin-left: 6px">当前 v{{ task.currentVersionNo || '草稿' }}</span>
        </h2>
        <p class="sub">{{ task.docTitle }}({{ task.docNo }}) · 指派人 {{ task.assigneeName || '—' }}</p>
      </div>
      <div class="flex gap-8">
        <button class="btn" @click="router.push('/tasks')">返回列表</button>
        <button v-if="readonly" class="btn" @click="router.push(`/tasks/${taskId}/review`)">查看版本/核对</button>
        <button v-else class="btn btn-primary" @click="submitForm">提交标注(进入待核对)</button>
      </div>
    </div>

    <!-- 退回提示:核对意见单挂在上一版本上 -->
    <div v-if="returnedReview" class="review-opinion returned mb-16">
      <div class="flex-between">
        <b>核对退回({{ returnedReview.reviewNo }} · {{ returnedReview.reviewerName }} · {{ fmtTime(returnedReview.createdAt) }})</b>
      </div>
      <p class="mt-8">{{ returnedReview.opinion }}</p>
      <p v-if="Object.keys(reviewComments).length" class="small muted mt-8">
        字段级批注已用红色标记标在对应字段旁,修改后重新提交将生成 v{{ task.currentVersionNo + 1 }}。
      </p>
    </div>

    <div class="form-layout" style="grid-template-columns: minmax(0,1fr) 300px">
      <DynamicForm
        ref="formRef"
        :template="template"
        :initial-data="initialData"
        :disabled="readonly"
        :review-comments="reviewComments"
        :autosave-handler="readonly ? null : autosaveHandler"
        :autosave-interval="3000"
        :show-save-bar="!readonly"
        :show-submit-button="false"
        submit-label="提交标注(进入待核对)"
        @request-submit="onSubmit"
      />

      <!-- 右侧:版本时间线 + 审计 -->
      <aside class="flex" style="flex-direction: column; gap: 16px; align-items: stretch">
        <div class="card card-pad">
          <h3 class="mb-16">标注版本</h3>
          <div class="timeline">
            <div v-for="v in versions" :key="v.id" class="timeline-item" :class="{ 't-returned': reviews.some((r) => r.versionId === v.id && r.decision === 'returned'), 't-approved': reviews.some((r) => r.versionId === v.id && r.decision === 'approved') }">
              <div class="t-head">
                v{{ v.versionNo }}
                <span class="tag badge-count" style="margin-left: 6px">{{ v.submitterName }}</span>
              </div>
              <div class="t-meta">{{ fmtDateTime(v.submittedAt) }}</div>
              <div v-for="r in reviews.filter((x) => x.versionId === v.id)" :key="r.id" class="mt-8">
                <span class="tag" :class="r.decision === 'approved' ? 'status-approved' : 'status-returned'">
                  {{ r.decision === 'approved' ? '核对通过' : '核对退回' }}
                </span>
                <button class="btn btn-sm" style="margin-left: 6px" @click="viewVersion(v.id)">查看该版</button>
              </div>
            </div>
            <div v-if="versions.length === 0" class="muted small">尚未提交过版本,草稿自动保存中</div>
          </div>
        </div>

        <div class="card card-pad">
          <h3 class="mb-16">操作记录</h3>
          <div class="timeline">
            <div v-for="log in auditLogs.slice(0, 8)" :key="log.id" class="timeline-item" :class="`t-${log.action}`">
              <div class="t-head small">{{ AUDIT_ACTION_META[log.action] || log.action }}</div>
              <div class="t-meta">{{ log.operator_name }} · {{ fmtTime(log.created_at) }}</div>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- 版本只读弹窗 -->
    <div v-if="selectedVersionData" class="modal-mask" @click.self="closeVersion">
      <div class="modal-box" style="max-width: 820px">
        <div class="modal-head flex-between">
          <span>v{{ selectedVersionData.version.versionNo }} 冻结内容(只读)</span>
          <button class="btn btn-ghost btn-sm" @click="closeVersion">关闭</button>
        </div>
        <div class="modal-body">
          <div class="small muted mb-16">
            提交人 {{ selectedVersionData.version.submitterName }} · {{ fmtDateTime(selectedVersionData.version.submittedAt) }}
          </div>
          <div class="form-grid">
            <div
              v-for="fld in template.fields.filter((f) => selectedVersionData.version.formData[f.key] !== undefined && selectedVersionData.version.formData[f.key] !== '')"
              :key="fld.key"
              :class="{ 'span-2': fld.span === 2 }"
              class="field-item"
            >
              <label class="field-label" style="color: var(--fg-muted)">{{ fld.label }}</label>
              <div class="small">{{ selectedVersionData.version.formData[fld.key] }}</div>
            </div>
          </div>
          <div v-for="r in selectedVersionData.reviews" :key="r.id" class="review-opinion mt-16" :class="r.decision">
            <b>{{ r.decision === 'approved' ? '核对通过' : '核对退回' }}</b>
            <span class="muted small" style="margin-left: 8px">{{ r.reviewer_name }} · {{ fmtTime(r.created_at) }}</span>
            <p class="mt-8">{{ r.opinion }}</p>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div v-else class="empty-state">正在恢复草稿与模板…</div>
</template>
