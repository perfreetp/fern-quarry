<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { TASK_STATUS_META, DOC_STATUS_META, AUDIT_ACTION_META, fmtTime } from '@/utils/status.js';

const auth = useAuthStore();
const data = ref(null);

onMounted(async () => {
  data.value = await api.get('/dashboard');
});

const docCards = [
  { key: 'total', label: '文献登记单总数', color: 'var(--fg)' },
  { key: 'pendingAnnotation', label: '待标注', color: 'var(--warning)' },
  { key: 'pendingReview', label: '待核对', color: 'var(--primary)' },
  { key: 'returned', label: '已退回', color: 'var(--danger)' },
  { key: 'reviewed', label: '已完成', color: 'var(--success)' },
];
const taskCards = [
  { key: 'total', label: '标注任务单总数', color: 'var(--fg)' },
  { key: 'mine', label: '指派给我', color: 'var(--purple)' },
  { key: 'pendingAnnotation', label: '待标注', color: 'var(--warning)' },
  { key: 'pendingReview', label: '待核对', color: 'var(--primary)' },
  { key: 'approved', label: '已通过', color: 'var(--success)' },
  { key: 'returned', label: '已退回', color: 'var(--danger)' },
];

const entityLabel = { document: '文献登记单', task: '标注任务单' };
</script>

<template>
  <div v-if="data">
    <div class="page-head">
      <h2>工作台</h2>
      <p class="sub">你好,{{ auth.user?.display_name }}。这里汇总三种单据的流转情况与最近操作。</p>
    </div>

    <h3 class="mb-16">文献登记单</h3>
    <div class="stat-grid mb-16">
      <div v-for="c in docCards" :key="c.key" class="card stat-card">
        <div class="stat-label">{{ c.label }}</div>
        <div class="stat-value" :style="{ color: c.color }">{{ data.stats.documents[c.key] }}</div>
      </div>
    </div>

    <h3 class="mb-16 mt-24">标注任务单</h3>
    <div class="stat-grid mb-16">
      <div v-for="c in taskCards" :key="c.key" class="card stat-card">
        <div class="stat-label">{{ c.label }}</div>
        <div class="stat-value" :style="{ color: c.color }">{{ data.stats.tasks[c.key] }}</div>
      </div>
    </div>

    <div class="card mt-24">
      <div class="card-pad" style="border-bottom: 1px solid var(--border)">
        <h3>最近操作动态</h3>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>时间</th><th>单据</th><th>动作</th><th>状态变化</th><th>操作人</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in data.recentLogs" :key="log.id">
              <td class="mono">{{ fmtTime(log.created_at) }}</td>
              <td>{{ entityLabel[log.entity_type] }} #{{ log.entity_id }}</td>
              <td>{{ AUDIT_ACTION_META[log.action] || log.action }}</td>
              <td>
                <span v-if="log.to_status" class="tag" :class="(TASK_STATUS_META[log.to_status] || DOC_STATUS_META[log.to_status] || {}).cls">
                  {{ (TASK_STATUS_META[log.to_status] || DOC_STATUS_META[log.to_status] || {}).label || log.to_status }}
                </span>
                <span v-else class="muted">—</span>
              </td>
              <td>{{ log.operator_name }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
