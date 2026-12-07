<template>
  <div class="page" v-if="order">
    <div class="panel">
      <div class="row">
        <h3 style="margin:0">复核单 #{{ order.id }} · {{ order.sample_no }} · {{ order.sample_name }}</h3>
        <span class="badge" :class="order.status" data-testid="wb-status">{{ order.status }}</span>
        <span v-if="order.submitted && order.status === '复核中'" class="badge info">结论已提交,待主管审阅</span>
        <span style="flex:1"></span>
        <button v-if="['待复核','退回'].includes(order.status) && canReview" class="primary"
          data-testid="wb-claim" @click="claim">{{ order.status === '退回' ? '重新领取(重审)' : '领取复核单' }}</button>
        <a :href="`/api/export/orders/${order.id}.csv?token=${token}`" data-testid="export-order"><button>导出复核结论</button></a>
        <span v-if="saveMsg" class="msg-ok" data-testid="save-msg">{{ saveMsg }}</span>
        <span v-if="errMsg" class="msg-err" data-testid="err-msg">{{ errMsg }}</span>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <div class="panel">
          <div class="toolbar">
            <b>叠加谱图</b>
            <span v-for="s in spectra" :key="s.label"><span class="legend-dot" :style="{background:s.color}"></span>{{ s.label }}</span>
            <label><input type="checkbox" v-model="normalize" data-testid="normalize-toggle" /> 多谱归一化对齐</label>
            <button data-testid="reset-zoom" @click="canvasRef && canvasRef.reset()">重置缩放</button>
            <span class="muted" data-testid="view-range">m/z {{ viewRange.x0.toFixed(0) }} - {{ viewRange.x1.toFixed(0) }}</span>
          </div>
          <SpectrumCanvas ref="canvasRef" :spectra="spectra" :peaks="peaks" :selected-id="selectedId"
            :normalize="normalize" @select="onCanvasSelect" @view-change="(v) => (viewRange = v)" />
        </div>

        <div class="panel">
          <h3>峰表(当前版本 v{{ currentVersion }}) · 可疑峰 {{ suspiciousCount }} 个</h3>
          <table class="grid" data-testid="peak-table">
            <thead>
              <tr><th>m/z</th><th>丰度</th><th>峰名</th><th>可疑判定原因</th><th>定级</th><th>备注</th><th>退回意见</th><th></th></tr>
            </thead>
            <tbody>
              <tr v-for="p in peaks" :key="p.id" :data-testid="'peak-row-' + p.id"
                :class="{ selected: p.id === selectedId, 'sus-row': p.suspicious.length }"
                @click="selectPeak(p)">
                <td class="mono">{{ p.mz.toFixed(4) }}</td>
                <td>
                  <template v-if="editable">{{ p.abundance }}<br />
                    <input style="width:90px" type="number" v-model.number="edits[p.id].abundance"
                      :data-testid="'ab-input-' + p.id" placeholder="修正丰度" @click.stop />
                  </template>
                  <template v-else>{{ (p.review && p.review.abundance) ?? p.abundance }}</template>
                </td>
                <td>
                  <input v-if="editable" style="width:110px" v-model="edits[p.id].name"
                    :data-testid="'name-input-' + p.id" :placeholder="p.name || '未命名'" @click.stop />
                  <template v-else>{{ (p.review && p.review.name) ?? p.name ?? '-' }}</template>
                </td>
                <td>
                  <span v-for="(r, i) in p.suspicious" :key="i" class="badge sus" :data-testid="'sus-' + p.id">{{ r }}</span>
                  <span v-if="!p.suspicious.length" class="muted">-</span>
                </td>
                <td>
                  <select v-if="editable" v-model="edits[p.id].grade" :data-testid="'grade-' + p.id" @click.stop>
                    <option value="">未定级</option><option>正常</option><option>可疑</option><option>异常</option>
                  </select>
                  <span v-else>{{ (p.review && p.review.grade) || '-' }}</span>
                </td>
                <td>
                  <input v-if="editable" style="width:110px" v-model="edits[p.id].note"
                    :data-testid="'note-' + p.id" placeholder="备注" @click.stop />
                  <span v-else>{{ (p.review && p.review.note) || '-' }}</span>
                </td>
                <td>
                  <div v-for="rc in p.returnComments" :key="rc.id" class="badge err" :data-testid="'rc-' + p.id">
                    {{ rc.created_by }}: {{ rc.comment }}
                  </div>
                  <input v-if="canJudge" style="width:120px;margin-top:2px" v-model="returnEdits[p.id]"
                    :data-testid="'return-input-' + p.id" placeholder="退回意见(挂此峰)" @click.stop />
                </td>
                <td>
                  <button v-if="editable" :data-testid="'save-peak-' + p.id" @click.stop="savePeak(p)">保存</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div class="panel" v-if="editable">
          <h3>提交复核结论</h3>
          <textarea v-model="conclusion" data-testid="conclusion-input" placeholder="填写整体复核结论…"></textarea>
          <button class="primary" data-testid="submit-conclusion" @click="submit">提交复核结论</button>
        </div>

        <div class="panel" v-if="canJudge">
          <h3>主管审阅</h3>
          <textarea v-model="judgeComment" data-testid="judge-comment" placeholder="审阅意见 / 退回原因…"></textarea>
          <div class="row">
            <button class="ok" data-testid="approve-btn" @click="approve">审阅通过</button>
            <button class="danger" data-testid="return-btn" @click="doReturn">退回重审</button>
          </div>
          <p class="muted">退回时,峰表"退回意见"列中填写的内容会挂到对应峰位。</p>
        </div>

        <div class="panel">
          <h3>流转记录</h3>
          <div v-for="e in events" :key="e.id" class="trail-step" :data-testid="'event-' + e.id">
            <b>{{ e.action }}</b>
            <span class="muted"> {{ e.operator }} · {{ fmt(e.created_at) }}</span>
            <div v-if="e.comment" class="muted">{{ e.comment }}</div>
          </div>
        </div>

        <div class="panel">
          <h3>峰表版本对比</h3>
          <div class="row">
            <select v-model="cmpFrom" data-testid="cmp-from">
              <option v-for="v in versions" :key="'f' + v.version" :value="v.version">v{{ v.version }}</option>
            </select>
            <span>→</span>
            <select v-model="cmpTo" data-testid="cmp-to">
              <option v-for="v in versions" :key="'t' + v.version" :value="v.version">v{{ v.version }}</option>
            </select>
            <button data-testid="cmp-run" @click="compare">对比</button>
          </div>
          <div v-if="cmp" data-testid="cmp-result" style="margin-top:8px">
            <div v-for="p in cmp.added" :key="'a' + p.id" class="diff-add">+ 新增峰 m/z {{ p.mz }}(丰度 {{ p.abundance }})</div>
            <div v-for="p in cmp.removed" :key="'r' + p.id" class="diff-del">- 删除峰 m/z {{ p.mz }}(丰度 {{ p.abundance }})</div>
            <div v-for="(c, i) in cmp.changed" :key="'c' + i" class="diff-chg">~ m/z {{ c.mz }}:{{ c.diffs.join(';') }}</div>
            <div v-if="!cmp.added.length && !cmp.removed.length && !cmp.changed.length" class="muted">两版本无差异</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { api, getUser, getToken } from '../api'
import { setCtx, track } from '../monitor'
import SpectrumCanvas from '../components/SpectrumCanvas.vue'

const route = useRoute()
const orderId = route.params.id
const order = ref(null)
const peaks = ref([])
const events = ref([])
const versions = ref([])
const spectra = ref([])
const selectedId = ref(null)
const normalize = ref(false)
const viewRange = ref({ x0: 50, x1: 1400 })
const edits = ref({})
const returnEdits = ref({})
const conclusion = ref('')
const judgeComment = ref('')
const saveMsg = ref('')
const errMsg = ref('')
const cmpFrom = ref(1)
const cmpTo = ref(2)
const cmp = ref(null)
const canvasRef = ref(null)

const user = getUser()
const token = getToken()
const canReview = computed(() => ['reviewer', 'supervisor'].includes(user?.role))
const editable = computed(() => order.value && order.value.status === '复核中' && canReview.value)
const canJudge = computed(() =>
  order.value && order.value.status === '复核中' && order.value.submitted && user?.role === 'supervisor')
const currentVersion = computed(() => {
  const v = versions.value
  return v.length ? v[v.length - 1].version : 1
})
const suspiciousCount = computed(() => peaks.value.filter((p) => p.suspicious.length).length)

const fmt = (s) => (s || '').replace('T', ' ').slice(0, 19)

async function load() {
  const d = await api(`/api/orders/${orderId}`)
  order.value = d.order
  peaks.value = d.peaks
  events.value = d.events
  versions.value = d.versions
  conclusion.value = d.order.conclusion || ''
  const e = {}
  for (const p of d.peaks) {
    e[p.id] = {
      name: p.review?.name ?? p.name ?? '',
      abundance: p.review?.abundance ?? p.abundance,
      grade: p.review?.grade || '',
      note: p.review?.note || '',
    }
  }
  edits.value = e
  setCtx({ sample_no: d.order.sample_no, order_id: d.order.id })
  const s = await api(`/api/orders/${orderId}/spectra`)
  spectra.value = s.spectra
}

function selectPeak(p) {
  selectedId.value = p.id
  track('click', `选中峰 m/z ${p.mz}`)
}
function onCanvasSelect(p) {
  selectedId.value = p.id
  track('click', `谱图取峰 m/z ${p.mz}`)
  const el = document.querySelector(`[data-testid="peak-row-${p.id}"]`)
  el && el.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

async function claim() {
  errMsg.value = ''
  try {
    await api(`/api/orders/${orderId}/claim`, { method: 'POST' })
    track('click', '领取复核单')
    await load()
  } catch (e) { errMsg.value = e.message }
}

async function savePeak(p) {
  errMsg.value = ''; saveMsg.value = ''
  const ed = edits.value[p.id]
  try {
    await api(`/api/orders/${orderId}/peaks/${p.id}`, { method: 'PUT', body: JSON.stringify(ed) })
    track('peak-edit', `修改峰 m/z ${p.mz}:峰名="${ed.name}" 丰度=${ed.abundance} 定级=${ed.grade || '未定'}`)
    saveMsg.value = `峰 ${p.mz} 已保存`
    const d = await api(`/api/orders/${orderId}`)
    peaks.value = d.peaks
  } catch (e) { errMsg.value = e.message }
}

async function submit() {
  errMsg.value = ''
  try {
    await api(`/api/orders/${orderId}/submit`, { method: 'POST', body: JSON.stringify({ conclusion: conclusion.value }) })
    track('click', '提交复核结论')
    await load()
  } catch (e) { errMsg.value = e.message }
}

async function approve() {
  errMsg.value = ''
  try {
    await api(`/api/orders/${orderId}/approve`, { method: 'POST', body: JSON.stringify({ comment: judgeComment.value }) })
    await load()
  } catch (e) { errMsg.value = e.message }
}

async function doReturn() {
  errMsg.value = ''
  const peakComments = Object.entries(returnEdits.value)
    .filter(([, c]) => c && c.trim())
    .map(([pid, c]) => ({ peak_id: Number(pid), comment: c }))
  try {
    await api(`/api/orders/${orderId}/return`, {
      method: 'POST',
      body: JSON.stringify({ comment: judgeComment.value, peakComments }),
    })
    returnEdits.value = {}
    await load()
  } catch (e) { errMsg.value = e.message }
}

async function compare() {
  const d = await api(`/api/samples/${order.value.sample_id}/compare?from=${cmpFrom.value}&to=${cmpTo.value}`)
  cmp.value = d
}

onMounted(load)
onBeforeUnmount(() => setCtx({}))
</script>
