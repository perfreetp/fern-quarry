<template>
  <div>
    <canvas ref="cv" class="spectrum" data-testid="spectrum-canvas"
      @wheel.prevent="onWheel" @mousedown="onDown" @mousemove="onMove" @mouseup="onUp"
      @mouseleave="onLeave" @click="onClick"></canvas>
    <div class="readout" data-testid="cursor-readout">
      <template v-if="cursor">
        m/z <b>{{ cursor.mz.toFixed(4) }}</b>
        <span v-for="(v, i) in cursor.values" :key="i" style="margin-left:14px">
          <span class="legend-dot" :style="{ background: spectra[i] && spectra[i].color }"></span>
          {{ spectra[i] && spectra[i].label }}: {{ Math.round(v) }}
        </span>
      </template>
      <span v-else class="muted">移动鼠标查看游标读数;滚轮缩放,拖拽平移,点击峰标记选中峰</span>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  spectra: { type: Array, default: () => [] },   // [{label,color,points:[[mz,int]...]}]
  peaks: { type: Array, default: () => [] },      // [{id,mz,abundance,suspicious:[...]}]
  selectedId: { type: [Number, null], default: null },
  normalize: { type: Boolean, default: false },   // 多谱归一化对齐
})
const emit = defineEmits(['select', 'view-change'])

const cv = ref(null)
const cursor = ref(null)
const view = ref({ x0: 50, x1: 1400 })
let drag = null
let ro = null

function scales() {
  // 每套谱的纵向缩放(归一化对齐时各自按全局最大值归一)
  return props.spectra.map((s) => {
    if (!props.normalize) return 1
    let mx = 1
    for (const [, y] of s.points) if (y > mx) mx = y
    return 1 / mx
  })
}

function draw() {
  const c = cv.value
  if (!c) return
  const dpr = window.devicePixelRatio || 1
  const W = c.clientWidth, H = c.clientHeight
  if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr }
  const ctx = c.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  const padL = 60, padR = 12, padT = 10, padB = 26
  const pw = W - padL - padR, ph = H - padT - padB
  const { x0, x1 } = view.value
  const x2px = (mz) => padL + ((mz - x0) / (x1 - x0)) * pw

  // 纵向满刻度:普通模式取可视范围最大强度;归一化对齐时各谱按自身最大值缩放,满刻度为 1
  let yMax = 1
  const sc = scales()
  if (!props.normalize) {
    for (const s of props.spectra) {
      for (const [mz, y] of s.points) {
        if (mz >= x0 && mz <= x1 && y > yMax) yMax = y
      }
    }
  }
  const y2px = (v) => padT + ph - (v / yMax) * ph

  // 坐标轴
  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath(); ctx.moveTo(padL, padT); ctx.lineTo(padL, padT + ph); ctx.lineTo(padL + pw, padT + ph); ctx.stroke()
  ctx.fillStyle = '#64748b'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center'
  const span = x1 - x0
  const step = span > 800 ? 200 : span > 300 ? 100 : span > 120 ? 50 : span > 40 ? 20 : 10
  for (let mz = Math.ceil(x0 / step) * step; mz <= x1; mz += step) {
    ctx.fillText(String(mz), x2px(mz), padT + ph + 16)
    ctx.strokeStyle = '#f1f5f9'
    ctx.beginPath(); ctx.moveTo(x2px(mz), padT); ctx.lineTo(x2px(mz), padT + ph); ctx.stroke()
  }
  ctx.textAlign = 'right'
  ctx.fillText(fmtY(yMax), padL - 6, padT + 10)
  ctx.fillText('0', padL - 6, padT + ph)

  // 谱线
  props.spectra.forEach((s, i) => {
    ctx.strokeStyle = s.color
    ctx.lineWidth = 1
    ctx.beginPath()
    let started = false
    for (const [mz, y] of s.points) {
      if (mz < x0 - 1 || mz > x1 + 1) { started = false; continue }
      const v = props.normalize ? y * sc[i] : y
      const px = x2px(mz), py = y2px(Math.min(v, yMax))
      if (!started) { ctx.moveTo(px, py); started = true } else ctx.lineTo(px, py)
    }
    ctx.stroke()
  })

  // 峰标记
  for (const p of props.peaks) {
    if (p.mz < x0 || p.mz > x1) continue
    const px = x2px(p.mz)
    const py = y2px(Math.min(p.abundance * (props.normalize ? sc[0] : 1), yMax)) - 8
    const sus = p.suspicious && p.suspicious.length
    ctx.fillStyle = p.id === props.selectedId ? '#f59e0b' : sus ? '#dc2626' : '#16a34a'
    ctx.beginPath()
    ctx.moveTo(px, Math.max(py, padT + 4) - 8)
    ctx.lineTo(px - 5, Math.max(py, padT + 4))
    ctx.lineTo(px + 5, Math.max(py, padT + 4))
    ctx.closePath(); ctx.fill()
    if (p.id === props.selectedId) {
      ctx.strokeStyle = '#f59e0b'; ctx.setLineDash([3, 3])
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke()
      ctx.setLineDash([])
    }
  }

  // 游标
  if (cursor.value) {
    const px = x2px(cursor.value.mz)
    ctx.strokeStyle = '#7c3aed'; ctx.setLineDash([4, 3])
    ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke()
    ctx.setLineDash([])
  }
}

const fmtY = (v) => (v >= 10000 ? (v / 10000).toFixed(1) + 'w' : String(Math.round(v)))

function mzAt(evt) {
  const rect = cv.value.getBoundingClientRect()
  const padL = 60, padR = 12
  const pw = rect.width - padL - padR
  const frac = (evt.clientX - rect.left - padL) / pw
  return view.value.x0 + frac * (view.value.x1 - view.value.x0)
}

function onWheel(evt) {
  const mz = mzAt(evt)
  const { x0, x1 } = view.value
  const k = evt.deltaY > 0 ? 1.25 : 0.8
  let n0 = mz - (mz - x0) * k, n1 = mz + (x1 - mz) * k
  if (n1 - n0 < 5) return
  view.value = { x0: Math.max(40, n0), x1: Math.min(1410, n1) }
  emit('view-change', view.value)
  draw()
}
function onDown(evt) { drag = { x: evt.clientX, moved: false } }
function onMove(evt) {
  if (drag) {
    const rect = cv.value.getBoundingClientRect()
    const pw = rect.width - 72
    const dMz = ((drag.x - evt.clientX) / pw) * (view.value.x1 - view.value.x0)
    if (Math.abs(drag.x - evt.clientX) > 3) drag.moved = true
    if (drag.moved) {
      let n0 = view.value.x0 + dMz, n1 = view.value.x1 + dMz
      if (n0 >= 40 && n1 <= 1410) view.value = { x0: n0, x1: n1 }
      drag.x = evt.clientX
      emit('view-change', view.value)
    }
  }
  const mz = mzAt(evt)
  const values = props.spectra.map((s) => nearestY(s.points, mz))
  cursor.value = { mz, values }
  draw()
}
function onUp() { drag = null }
function onLeave() { cursor.value = null; drag = null; draw() }
function onClick(evt) {
  if (drag && drag.moved) return
  const mz = mzAt(evt)
  let best = null, bestD = Infinity
  for (const p of props.peaks) {
    const d = Math.abs(p.mz - mz)
    if (d < bestD) { bestD = d; best = p }
  }
  const tol = (view.value.x1 - view.value.x0) * 0.02
  if (best && bestD <= Math.max(tol, 1)) emit('select', best)
}
function nearestY(points, mz) {
  let lo = 0, hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid][0] < mz) lo = mid + 1; else hi = mid
  }
  return points[lo] ? points[lo][1] : 0
}
function reset() { view.value = { x0: 50, x1: 1400 }; emit('view-change', view.value); draw() }
function zoomTo(mz) {
  const half = Math.max((view.value.x1 - view.value.x0) / 2, 15)
  view.value = { x0: Math.max(40, mz - half), x1: Math.min(1410, mz + half) }
  emit('view-change', view.value); draw()
}

defineExpose({ reset, zoomTo })
watch(() => [props.spectra, props.peaks, props.selectedId, props.normalize], draw, { deep: true })
onMounted(() => {
  ro = new ResizeObserver(draw)
  ro.observe(cv.value)
  draw()
})
onBeforeUnmount(() => ro && ro.disconnect())
</script>
