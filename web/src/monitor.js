// 前端监控:捕获页面报错、慢接口,并记录操作轨迹(供异常回放)
const trail = []
let ctx = {} // 当前上下文(样本号、复核单号),由工作台设置

export function setCtx(c) { ctx = c || {} }
export function track(kind, detail) {
  trail.push({ t: new Date().toLocaleTimeString('zh-CN', { hour12: false }), kind, detail })
  if (trail.length > 30) trail.shift()
}
export function getTrail() { return [...trail] }

function token() { return localStorage.getItem('token') || '' }

// 上报(用原生 fetch,避免与 api.js 互相递归)
export async function reportEvent(payload) {
  try {
    await fetch('/api/errors', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token() ? { Authorization: 'Bearer ' + token() } : {}),
      },
      body: JSON.stringify({
        ...payload,
        url: location.pathname + location.hash,
        context: getTrail(),
        ...ctx,
      }),
    })
  } catch { /* 上报失败静默 */ }
}

export function installMonitor() {
  window.addEventListener('error', (e) => {
    reportEvent({ type: 'error', message: e.message, stack: e.error && e.error.stack })
  })
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason || {}
    reportEvent({ type: 'error', message: String(r.message || r), stack: r.stack })
  })
  // 记录用户点选轨迹
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('button, a, select, [data-track]')
    if (el) {
      const label = (el.innerText || el.value || el.tagName || '').trim().replace(/\s+/g, ' ').slice(0, 60)
      if (label) track('click', label)
    }
  }, true)
}
