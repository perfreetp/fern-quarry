<script setup>
import { onMounted, ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDocumentStore } from '@/stores/documents';
import { useTemplateStore } from '@/stores/templates';
import { useTaskStore } from '@/stores/tasks';
import { useAuthStore } from '@/stores/auth';
import { useToastStore } from '@/stores/toast';
import { TASK_STATUS_META, DOC_STATUS_META, fmtTime } from '@/utils/status.js';

const route = useRoute();
const router = useRouter();
const docStore = useDocumentStore();
const taskStore = useTaskStore();
const tplStore = useTemplateStore();
const auth = useAuthStore();
const toast = useToastStore();

const docId = Number(route.params.id);
const fieldIndex = ref({});

const detail = computed(() => docStore.detail);
const document = computed(() => detail.value?.document);
const tasks = computed(() => detail.value?.tasks || []);

onMounted(async () => {
  const cached = await tplStore.load('doc-registration');
  fieldIndex.value = cached.fieldIndex;
  await docStore.fetchDetail(docId);
  if (!auth.users.length) await auth.fetchUsers();
});

function displayValue(key) {
  const v = document.value?.formData?.[key];
  if (v === undefined || v === null || v === '') return '—';
  return v;
}
const groups = computed(() => tplStore.getTemplate('doc-registration')?.groups || []);
const fieldsOf = (gKey) => (tplStore.getTemplate('doc-registration')?.fields || []).filter((f) => f.group === gKey);

async function createTask() {
  try {
    const res = await docStore.createTask(docId, { assigneeId: auth.userId });
    toast.success(`标注任务单 ${res.task.taskNo} 已创建`);
    await docStore.fetchDetail(docId);
    router.push(`/tasks/${res.task.id}`);
  } catch (e) {
    toast.error(e.message);
  }
}
</script>

<template>
  <div v-if="document">
    <div class="page-head flex-between">
      <div>
        <h2>{{ document.doc_no }} <span class="tag" :class="DOC_STATUS_META[document.status]?.cls" style="margin-left: 8px">
          {{ DOC_STATUS_META[document.status]?.label }}
        </span></h2>
        <p class="sub">{{ document.title }} · 登记人 {{ document.creatorName || '—' }} · {{ fmtTime(document.createdAt) }}</p>
      </div>
      <div class="flex gap-8">
        <button class="btn" @click="router.push('/documents')">返回列表</button>
        <button
          v-if="['draft', 'returned'].includes(document.status)"
          class="btn"
          @click="router.push(`/documents/${document.id}/edit`)"
        >编辑登记单</button>
        <button class="btn btn-primary" @click="createTask">+ 新建标注任务单</button>
      </div>
    </div>

    <!-- 登记内容只读回显 -->
    <section v-for="g in groups" :key="g.key" class="card card-pad mb-16">
      <h3 class="mb-16">{{ g.title }}</h3>
      <div class="form-grid">
        <div v-for="fld in fieldsOf(g.key)" :key="fld.key" :class="{ 'span-2': fld.span === 2 }" class="field-item">
          <label class="field-label" style="color: var(--fg-muted)">{{ fld.label }}</label>
          <div class="small" style="line-height: 1.6">{{ displayValue(fld.key) }}</div>
        </div>
      </div>
    </section>

    <!-- 名下标注任务单(一对多) -->
    <section class="card">
      <div class="card-pad flex-between" style="border-bottom: 1px solid var(--border)">
        <h3>名下标注任务单({{ tasks.length }})</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>任务编号</th><th>标题</th><th>状态</th><th>当前版本</th><th>指派人</th><th>更新时间</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="t in tasks" :key="t.id">
              <td class="mono">{{ t.task_no }}</td>
              <td style="max-width: 300px">{{ t.title }}</td>
              <td><span class="tag" :class="TASK_STATUS_META[t.status]?.cls">{{ TASK_STATUS_META[t.status]?.label }}</span></td>
              <td>v{{ t.current_version_no || '—' }}</td>
              <td>{{ t.assigneeName || '—' }}</td>
              <td class="mono small">{{ fmtTime(t.updated_at) }}</td>
              <td>
                <button
                  class="btn btn-sm"
                  @click="router.push(t.status === 'pending_review' && auth.isReviewer ? `/tasks/${t.id}/review` : `/tasks/${t.id}`)"
                >
                  {{ t.status === 'pending_review' && auth.isReviewer ? '去核对' : '打开' }}
                </button>
              </td>
            </tr>
            <tr v-if="tasks.length === 0">
              <td colspan="7"><div class="empty-state">还没有标注任务单,点击右上角「新建标注任务单」</div></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
