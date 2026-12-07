/**
 * API 客户端:统一拼接地址、注入模拟身份头、归一化错误。
 */
import { useAuthStore } from '@/stores/auth';

const BASE = '/api';

export class ApiError extends Error {
  constructor(status, message, payload) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function request(method, path, body) {
  const auth = useAuthStore();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth.userId ? { 'x-user-id': String(auth.userId) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, json.error || `请求失败(${res.status})`, json);
  }
  return json;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b ?? {}),
  put: (p, b) => request('PUT', p, b ?? {}),
  patch: (p, b) => request('PATCH', p, b ?? {}),
};

/** 页面卸载前尽力把最后一次修改发出去(配合自动保存的兜底) */
export function keepalivedPut(path, body) {
  const auth = useAuthStore();
  return fetch(`${BASE}${path}`, {
    method: 'PUT',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      ...(auth.userId ? { 'x-user-id': String(auth.userId) } : {}),
    },
    body: JSON.stringify(body),
  }).catch(() => {});
}
