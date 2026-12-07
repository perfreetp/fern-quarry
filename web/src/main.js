import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import { installMonitor } from './monitor'
import { api } from './api'
import './style.css'

installMonitor()
// 测试钩子:E2E 用例通过 window.__api 触发受监控的接口调用
window.__api = api
createApp(App).use(router).mount('#app')
