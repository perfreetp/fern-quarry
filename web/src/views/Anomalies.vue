<template>
  <div class="page">
    <div class="panel">
      <h3>异常回溯</h3>
      <div class="toolbar">
        <input v-model="apiFilter" data-testid="filter-api" placeholder="按接口名筛选,如 /api/orders" @input="load" />
        <input v-model="sampleFilter" data-testid="filter-sample" placeholder="按样本号筛选,如 S2026" @input="load" />
        <select v-model="typeFilter" data-testid="filter-type" @change="load">
          <option value="">全部类型</option><option value="error">页面/接口报错</option><option value="slow_api">慢接口</option>
        </select>
        <a :href="`/api/export/errors.csv?token=${token}`" data-testid="export-errors"><button>导出异常清单</button></a>
        <span class="muted">共 {{ errors.length }} 条</span>
      </div>
      <table class="grid" data-testid="error-table">
        <thead>
          <tr><th>时间</th><th>类型</th><th>接口</th><th>样本号</th><th>复核单</th><th>耗时</th><th>信息</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="e in errors" :key="e.id" :data-testid="'error-row-' + e.id">
            <td class="muted">{{ fmt(e.created_at) }}</td>
            <td><span class="badge" :class="e.type === 'slow_api' ? 'slow' : 'err'">{{ e.type === 'slow_api' ? '慢接口' : '报错' }}</span></td>
            <td class="mono">{{ e.api || '-' }}</td>
            <td class="mono">{{ e.sample_no || '-' }}</td>
            <td>
              <a v-if="e.order_id" :href="'/workbench/' + e.order_id" :data-testid="'jump-order-' + e.id"
                @click.prevent="$router.push('/workbench/' + e.order_id)">#{{ e.order_id }} 跳转</a>
              <span v-else>-</span>
            </td>
            <td>{{ e.duration ? e.duration + 'ms' : '-' }}</td>
            <td style="max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{ e.message }}</td>
            <td><button :data-testid="'detail-' + e.id" @click="showDetail(e)">回放</button></td>
          </tr>
          <tr v-if="!errors.length"><td colspan="8" class="muted">无匹配记录</td></tr>
        </tbody>
      </table>
    </div>

    <div class="panel" v-if="detail" data-testid="error-detail">
      <h3>异常详情与操作回放 #{{ detail.id }}</h3>
      <p><span class="badge" :class="detail.type === 'slow_api' ? 'slow' : 'err'">{{ detail.type }}</span>
        <b style="margin-left:8px">{{ detail.message }}</b></p>
      <p class="muted">页面:{{ detail.url }} · 样本号:{{ detail.sample_no || '-' }} · 复核单:{{ detail.order_id || '-' }} · {{ fmt(detail.created_at) }}</p>
      <pre v-if="detail.stack" class="stack">{{ detail.stack }}</pre>
      <h4>出错前操作轨迹(回放)</h4>
      <div v-if="steps.length">
        <div v-for="(s, i) in steps" :key="i" class="trail-step" :data-testid="'trail-step-' + i">
          <span class="k" :class="'k-' + s.kind">{{ kindName(s.kind) }}</span>
          <span class="muted">{{ s.t }}</span> {{ s.detail }}
        </div>
      </div>
      <p v-else class="muted">无操作轨迹</p>
      <button v-if="detail.order_id" class="primary" data-testid="detail-jump"
        @click="$router.push('/workbench/' + detail.order_id)">跳到对应复核单</button>
      <button @click="detail = null">关闭</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { api, getToken } from '../api'

const token = getToken()

const errors = ref([])
const apiFilter = ref('')
const sampleFilter = ref('')
const typeFilter = ref('')
const detail = ref(null)

const fmt = (s) => (s || '').replace('T', ' ').slice(0, 19)
const kindName = (k) => ({ click: '点选', 'peak-edit': '改峰', error: '报错' }[k] || k)
const steps = computed(() => {
  if (!detail.value) return []
  try { return JSON.parse(detail.value.context || '[]') } catch { return [] }
})

async function load() {
  const q = new URLSearchParams()
  if (apiFilter.value) q.set('api', apiFilter.value)
  if (sampleFilter.value) q.set('sample_no', sampleFilter.value)
  if (typeFilter.value) q.set('type', typeFilter.value)
  const { errors: list } = await api('/api/errors?' + q)
  errors.value = list
}
async function showDetail(e) {
  const { error } = await api('/api/errors/' + e.id)
  detail.value = error
}
onMounted(load)
</script>
