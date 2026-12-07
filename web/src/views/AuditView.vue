<script setup>
import { onMounted, ref } from 'vue';
import { api } from '@/api/client';
import { AUDIT_ACTION_META, TASK_STATUS_META, DOC_STATUS_META, fmtDateTime } from '@/utils/status.js';

const items = ref([]);
const filter = ref({ entityType: '', action: '' });

const entityOptions = [
  { value: '', label: '全部单据' },
  { value: 'document', label: '文献登记单' },
  { value: 'task', label: '标注任务单' },
];
const actionOptions = ['create', 'update', 'autosave', 'submit', 'review', 'assign', 'delete']
  .map((a) => ({ value: a, label: AUDIT_ACTION_META[a] }));

async function load() {
  const params = new URLSearchParams({ limit: '300' });
  if (filter.value.entityType) params.set('entityType', filter.value.entityType);
  const { items: list } = await api.get(`/audit-logs?${params.toString()}`);
  items.value = filter.value.action ? list.filter((x) => x.action === filter.value.action) : list;
}
onMounted(load);

const entityLabel = { document: '文献登记单', task: '标注任务单' };
const statusMeta = (s) => TASK_STATUS_META[s] || DOC_STATUS_META[s] || { label: s, cls: 'status-draft' };
</script>

<template>
  <div>
    <div class="page-head">
      <h2>操作审计</h2>
      <p class="sub">三种单据的每次状态变动与自动保存都记录操作人和时间,不可篡改</p>
    </div>

    <div class="card filter-bar">
      <select v-model="filter.entityType" class="field-control" @change="load">
        <option v-for="o in entityOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <select v-model="filter.action" class="field-control" @change="load">
        <option value="">全部动作</option>
        <option v-for="o in actionOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
    </div>

    <div class="card table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>时间</th><th>单据</th><th>动作</th><th>状态变化</th><th>操作人</th><th>详情</th></tr>
        </thead>
        <tbody>
          <tr v-for="log in items" :key="log.id">
            <td class="mono small">{{ fmtDateTime(log.created_at) }}</td>
            <td>
              <span class="tag badge-count">{{ entityLabel[log.entity_type] }}</span>
              <span class="mono small" style="margin-left: 6px">#{{ log.entity_id }}</span>
            </td>
            <td>{{ AUDIT_ACTION_META[log.action] || log.action }}</td>
            <td>
              <span v-if="log.from_status || log.to_status" class="small">
                <span class="tag" :class="statusMeta(log.from_status).cls">{{ statusMeta(log.from_status).label }}</span>
                →
                <span class="tag" :class="statusMeta(log.to_status).cls">{{ statusMeta(log.to_status).label }}</span>
              </span>
              <span v-else class="muted">—</span>
            </td>
            <td>{{ log.operator_name }}</td>
            <td class="small muted mono" style="max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ JSON.stringify(log.detail) }}
            </td>
          </tr>
          <tr v-if="items.length === 0">
            <td colspan="6"><div class="empty-state">没有审计记录</div></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
