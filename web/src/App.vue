<template>
  <div>
    <nav v-if="user" class="topnav">
      <span class="brand">代谢组学峰复核平台</span>
      <router-link to="/orders">复核单列表</router-link>
      <router-link to="/anomalies">异常回溯</router-link>
      <router-link to="/status">测试与上报状态</router-link>
      <span class="who">
        <span data-testid="current-user">{{ user.name }}({{ roleName }})</span>
        <button data-testid="logout" @click="logout">退出</button>
      </span>
    </nav>
    <router-view />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { api, getUser, setToken, setUser } from './api'

const router = useRouter()
const user = ref(getUser())
const roleName = computed(() => ({ tech: '实验员', reviewer: '复核人', supervisor: '主管' }[user.value?.role] || ''))

router.afterEach(() => { user.value = getUser() })

onMounted(async () => {
  if (getUser()) {
    try { const { user: u } = await api('/api/me'); setUser(u); user.value = u } catch { /* token 失效 */ }
  }
})

async function logout() {
  try { await api('/api/logout', { method: 'POST' }) } catch { /* 忽略 */ }
  setToken(''); setUser(null)
  router.push('/login')
}
</script>
