<template>
  <div class="page">
    <div class="grid-2">
      <div class="panel">
        <h3>端到端测试状态(Playwright)</h3>
        <template v-if="tests && tests.stats">
          <p>
            <span class="badge info">通过 {{ tests.stats.expected }}</span>
            <span class="badge err" style="margin-left:6px">失败 {{ tests.stats.unexpected }}</span>
            <span class="badge slow" style="margin-left:6px">跳过 {{ tests.stats.skipped }}</span>
            <span class="muted" style="margin-left:10px">耗时 {{ Math.round((tests.stats.duration || 0) / 1000) }}s · 报告时间 {{ fmt(tests.finishedAt) }}</span>
          </p>
          <div v-if="tests.failures && tests.failures.length" data-testid="test-failures">
            <h4>失败用例</h4>
            <div v-for="(f, i) in tests.failures" :key="i" class="msg-err">{{ f }}</div>
          </div>
          <p v-else class="msg-ok" data-testid="tests-all-pass">全部用例通过</p>
        </template>
        <p v-else class="muted" data-testid="tests-none">
          暂无测试报告。运行 <code>npm test</code> 后,结果会显示在这里。
        </p>
      </div>

      <div class="panel">
        <h3>上报统计</h3>
        <p>
          <span v-for="s in errStats" :key="s.type" style="margin-right:14px">
            <span class="badge" :class="s.type === 'slow_api' ? 'slow' : 'err'">{{ s.type === 'slow_api' ? '慢接口' : '报错' }}</span>
            × {{ s.c }}
          </span>
          <span v-if="!errStats.length" class="muted">暂无上报</span>
        </p>
        <h4>上报链路自检</h4>
        <div class="row">
          <button data-testid="trigger-error" @click="triggerError">触发页面报错</button>
          <button data-testid="trigger-slow" @click="triggerSlow">触发慢接口</button>
          <button data-testid="trigger-500" @click="trigger500">触发接口500</button>
        </div>
        <p v-if="selfMsg" class="msg-ok" data-testid="self-msg">{{ selfMsg }}</p>
        <p class="muted">触发后可到「异常回溯」页查看自动上报记录及操作轨迹回放。</p>
      </div>
    </div>

    <div class="panel">
      <h3>最近上报</h3>
      <table class="grid" data-testid="recent-table">
        <thead><tr><th>时间</th><th>类型</th><th>接口</th><th>耗时</th><th>信息</th></tr></thead>
        <tbody>
          <tr v-for="r in recent" :key="r.id">
            <td class="muted">{{ fmt(r.created_at) }}</td>
            <td><span class="badge" :class="r.type === 'slow_api' ? 'slow' : 'err'">{{ r.type }}</span></td>
            <td class="mono">{{ r.api || '-' }}</td>
            <td>{{ r.duration ? r.duration + 'ms' : '-' }}</td>
            <td>{{ r.message }}</td>
          </tr>
          <tr v-if="!recent.length"><td colspan="5" class="muted">暂无</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../api'

const tests = ref(null)
const errStats = ref([])
const recent = ref([])
const selfMsg = ref('')

const fmt = (s) => (s || '').replace('T', ' ').slice(0, 19)

async function load() {
  const d = await api('/api/test-status')
  tests.value = d.tests
  errStats.value = d.errStats
  recent.value = d.recent
}
function triggerError() {
  selfMsg.value = '已触发页面报错,正在上报…'
  setTimeout(() => { throw new Error('模拟页面报错:手动触发的运行时异常') }, 50)
}
async function triggerSlow() {
  selfMsg.value = '正在调用慢接口(900ms)…'
  await api('/api/slow?ms=900')
  selfMsg.value = '慢接口已触发并自动上报'
  load()
}
async function trigger500() {
  selfMsg.value = '正在调用异常接口…'
  try { await api('/api/boom') } catch { /* 预期失败 */ }
  selfMsg.value = '接口500已触发并自动上报'
  load()
}
onMounted(load)
</script>
