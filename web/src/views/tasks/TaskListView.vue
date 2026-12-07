<script setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useTaskStore } from '@/stores/tasks';
import { useAuthStore } from '@/stores/auth';
import { TASK_STATUS_META, fmtTime } from '@/utils/status.js';

const store = useTaskStore();
const auth = useAuthStore();
const router = useRouter();

const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'pending_annotation', label: '待标注' },
  { value: 'pending_review', label: '待核对' },
  { value: 'approved', label: '已通过' },
  { value: 'returned', label: '已退回' },
];

onMounted(() => store.fetchList());

function openTask(t) {
  if (t.status === 'pending_review' && auth.isReviewer) {
    router.push(`/tasks/${t.id}/review`);
  } else {
    router.push(`/tasks/${t.id}`);
  }
}
</script>

<template>
  <div>
    <div class="page-head">
      <h2>标注任务单</h2>
      <p class="sub">从文献登记单创建;提交后进入待核对,退回后可修改并产生新版本</p>
    </div>

    <div class="card filter-bar">
      <select v-model="store.filters.status" class="field-control" @change="store.fetchList()">
        <option v-for="o in statusOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <label class="radio-option small">
        <input type="checkbox" :checked="store.filters.mine === '1'"
          @change="store.filters.mine = $event.target.checked ? '1' : ''; store.fetchList()" />
        只看指派给我的
      </label>
      <button class="btn btn-sm" @click="store.filters = { status: '', documentId: '', mine: '' }; store.fetchList()">
        重置
      </button>
    </div>

    <div class="card table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>任务编号</th><th>所属文献</th><th>状态</th><th>版本</th><th>指派人</th><th>更新时间</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in store.list" :key="t.id" style="cursor: pointer" @click="openTask(t)">
            <td class="mono">{{ t.task_no }}</td>
            <td style="max-width: 300px">
              <div class="cell-main">{{ t.docTitle }}</div>
              <div class="cell-sub mono">{{ t.docNo }}</div>
            </td>
            <td><span class="tag" :class="TASK_STATUS_META[t.status]?.cls">{{ TASK_STATUS_META[t.status]?.label }}</span></td>
            <td>v{{ t.currentVersionNo || '—' }}</td>
            <td>{{ t.assigneeName || '—' }}</td>
            <td class="mono small">{{ fmtTime(t.updatedAt) }}</td>
            <td @click.stop>
              <button class="btn btn-sm" @click="openTask(t)">
                {{ t.status === 'pending_review' && auth.isReviewer ? '核对' : '打开' }}
              </button>
            </td>
          </tr>
          <tr v-if="store.list.length === 0">
            <td colspan="7"><div class="empty-state">没有符合条件的标注任务单</div></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
