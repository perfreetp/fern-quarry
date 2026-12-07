// API 封装:鉴权、慢接口检测(>500ms 自动上报)、5xx 自动上报
import { reportEvent } from './monitor'

const SLOW_MS = 500

export function getToken() { return localStorage.getItem('token') || '' }
export function setToken(t) {
  if (t) localStorage.setItem('token', t)
  else localStorage.removeItem('token')
}
export function getUser() {
  try { return JSON.parse(localStorage.getItem('user') || 'null') } catch { return null }
}
export function setUser(u) {
  if (u) localStorage.setItem('user', JSON.stringify(u))
  else localStorage.removeItem('user')
}

export async function api(path, opts = {}) {
  const started = performance.now()
  let res
  try {
    res = await fetch(path, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}),
        ...(opts.headers || {}),
      },
    })
  } catch (e) {
    reportEvent({ type: 'error', api: path, message: `接口 ${path} 网络异常: ${e.message}` })
    throw e
  }
  const dur = Math.round(performance.now() - started)
  if (dur > SLOW_MS) {
    reportEvent({ type: 'slow_api', api: path, duration: dur, message: `慢接口 ${path} 耗时${dur}ms` })
  }
  if (res.status >= 500) {
    reportEvent({ type: 'error', api: path, message: `接口 ${path} 返回 ${res.status}` })
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `请求失败 ${res.status}`)
  }
  return res.json()
}
