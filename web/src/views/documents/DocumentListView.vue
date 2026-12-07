<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useDocumentStore } from '@/stores/documents';
import { useToastStore } from '@/stores/toast';
import { DOC_STATUS_META, fmtTime } from '@/utils/status.js';

const store = useDocumentStore();
const toast = useToastStore();
const router = useRouter();

const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'draft', label: '草稿' },
  { value: 'pending_annotation', label: '待标注' },
  { value: 'pending_review', label: '待核对' },
  { value: 'returned', label: '已退回' },
  { value: 'reviewed', label: '已完成' },
];

onMounted(() => store.fetchList());

function search() {
  store.page = 1;
  store.fetchList();
}
function changePage(p) {
  store.page = p;
  store.fetchList();
}
async function remove(doc) {
  if (!window.confirm(`确认删除登记单「${doc.doc_no}」?该操作不可恢复。`)) return;
  try {
    await store.remove(doc.id);
    toast.success('登记单已删除');
    store.fetchList();
  } catch (e) {
    toast.error(e.message);
  }
}
</script>

<template>
  <div>
    <div class="page-head flex-between">
      <div>
        <h2>文献登记单</h2>
        <p class="sub">流程入口单据,每张登记单可挂多张标注任务单</p>
      </div>
      <RouterLink class="btn btn-primary" to="/documents/new">+ 登记新文献</RouterLink>
    </div>

    <div class="card filter-bar">
      <select v-model="store.filters.status" class="field-control" @change="search">
        <option v-for="o in statusOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <input
        v-model="store.filters.keyword"
        class="field-control"
        placeholder="按题名 / 编号搜索"
        style="min-width: 240px"
        @keyup.enter="search"
      />
      <button class="btn btn-primary btn-sm" @click="search">查询</button>
      <button class="btn btn-sm" @click="store.filters = { status: '', keyword: '' }; search()">重置</button>
    </div>

    <div class="card table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>编号</th><th>题名</th><th>状态</th><th>标注任务</th><th>登记人</th><th>更新时间</th><th style="width: 150px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="doc in store.list" :key="doc.id">
            <td class="mono">{{ doc.doc_no }}</td>
            <td style="max-width: 320px">
              <div class="cell-main">{{ doc.title }}</div>
              <div class="cell-sub">{{ doc.formData?.reg_journal }} · {{ doc.formData?.reg_year }}</div>
            </td>
            <td>
              <span class="tag" :class="DOC_STATUS_META[doc.status]?.cls">
                {{ DOC_STATUS_META[doc.status]?.label || doc.status }}
              </span>
            </td>
            <td><span class="tag badge-count">{{ doc.taskCount }} 张</span></td>
            <td>{{ doc.creatorName }}</td>
            <td class="mono small">{{ fmtTime(doc.updatedAt) }}</td>
            <td>
              <div class="flex gap-8">
                <button class="btn btn-sm" @click="router.push(`/documents/${doc.id}`)">查看</button>
                <button
                  v-if="['draft', 'returned'].includes(doc.status)"
                  class="btn btn-sm"
                  @click="router.push(`/documents/${doc.id}/edit`)"
                >编辑</button>
                <button v-if="doc.taskCount === 0" class="btn btn-sm btn-danger" @click="remove(doc)">删除</button>
              </div>
            </td>
          </tr>
          <tr v-if="!store.loading && store.list.length === 0">
            <td colspan="7"><div class="empty-state">没有符合条件的登记单</div></td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="flex-between mt-16">
      <span class="muted small">共 {{ store.total }} 条</span>
      <div class="flex gap-8">
        <button class="btn btn-sm" :disabled="store.page <= 1" @click="changePage(store.page - 1)">上一页</button>
        <span class="small" style="padding: 6px 0">第 {{ store.page }} 页</span>
        <button
          class="btn btn-sm"
          :disabled="store.page * store.pageSize >= store.total"
          @click="changePage(store.page + 1)"
        >下一页</button>
      </div>
    </div>
  </div>
</template>
