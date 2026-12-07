<template>
  <div class="login-wrap">
    <div class="panel">
      <h2>代谢组学质谱峰复核平台</h2>
      <form @submit.prevent="doLogin">
        <input v-model="username" data-testid="login-username" placeholder="用户名" autocomplete="username" />
        <input v-model="password" type="password" data-testid="login-password" placeholder="密码" autocomplete="current-password" />
        <button class="primary" type="submit" data-testid="login-submit">登录</button>
        <div v-if="err" class="msg-err" data-testid="login-error">{{ err }}</div>
      </form>
      <div class="quick">
        <button data-testid="quick-tech" @click="quick('tech01')">实验员</button>
        <button data-testid="quick-reviewer" @click="quick('reviewer01')">复核人</button>
        <button data-testid="quick-boss" @click="quick('boss01')">主管</button>
      </div>
      <p class="muted">演示账号:tech01 / reviewer01 / boss01,密码均为 123456</p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, setToken, setUser } from '../api'

const router = useRouter()
const username = ref('')
const password = ref('')
const err = ref('')

async function doLogin() {
  err.value = ''
  try {
    const { token, user } = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username: username.value, password: password.value }),
    })
    setToken(token); setUser(user)
    router.push('/orders')
  } catch (e) { err.value = e.message }
}
function quick(u) { username.value = u; password.value = '123456'; doLogin() }
</script>
