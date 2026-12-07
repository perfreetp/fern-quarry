<template>
  <div class="page">
    <div class="panel">
      <h3>复核单列表</h3>
      <div class="tabs">
        <button v-for="t in tabs" :key="t" :class="{ on: status === t }" :data-testid="'tab-' + (t || 'all')"
          @click="status = t; load()">{{ t || '全部' }}</button>
      </div>
      <table class="grid" data-testid="order-table">
        <thead>
          <tr>
            <th>单号</th><th>样本号</th><th>样本名称</th><th>状态</th><th>复核进度</th>
            <th>提交人</th><th>处理人</th><th>更新时间</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="o in orders" :key="o.id" :data-testid="'order-row-' + o.id">
            <td class="mono">#{{ o.id }}</td>
            <td class="mono">{{ o.sample_no }}</td>
            <td>{{ o.sample_name }}</td>
            <td><span class="badge" :class="o.status" :data-testid="'order-status-' + o.id">{{ o.status }}</span>
              <span v-if="o.submitted && o.status === '复核中'" class="badge info">结论已提交</span></td>
            <td>{{ o.submitted ? '已提交结论' : '未提交' }}</td>
            <td>{{ o.created_by }}</td>
            <td>{{ o.assigned_to || '-' }}</td>
            <td class="muted">{{ fmt(o.updated_at) }}</td>
            <td>
              <button v-if="['待复核', '退回'].includes(o.status) && canReview"
                :data-testid="'claim-' + o.id" class="primary" @click="claim(o)">
                {{ o.status === '退回' ? '重新领取' : '领取' }}
              </button>
              <button :data-testid="'open-' + o.id" @click="$router.push('/workbench/' + o.id)">打开</button>
            </td>
          </tr>
          <tr v-if="!orders.length"><td colspan="9" class="muted">暂无复核单</td></tr>
        </tbody>
      </table>
      <div v-if="msg" class="msg-err">{{ msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { api, getUser } from '../api'

const router = useRouter()
const tabs = ['', '待复核', '复核中', '退回', '通过']
const status = ref('')
const orders = ref([])
const msg = ref('')
const canReview = computed(() => ['reviewer', 'supervisor'].includes(getUser()?.role))

const fmt = (s) => (s || '').replace('T', ' ').slice(0, 19)

async function load() {
  const q = status.value ? `?status=${encodeURIComponent(status.value)}` : ''
  const { orders: list } = await api('/api/orders' + q)
  orders.value = list
}
async function claim(o) {
  msg.value = ''
  try {
    await api(`/api/orders/${o.id}/claim`, { method: 'POST' })
    router.push('/workbench/' + o.id)
  } catch (e) { msg.value = e.message; load() }
}
onMounted(load)
</script>
