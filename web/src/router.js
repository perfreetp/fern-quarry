import { createRouter, createWebHistory } from 'vue-router'
import { getToken } from './api'
import Login from './views/Login.vue'
import Orders from './views/Orders.vue'
import Workbench from './views/Workbench.vue'
import Anomalies from './views/Anomalies.vue'
import Status from './views/Status.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: Login },
    { path: '/', redirect: '/orders' },
    { path: '/orders', component: Orders },
    { path: '/workbench/:id', component: Workbench },
    { path: '/anomalies', component: Anomalies },
    { path: '/status', component: Status },
  ],
})

router.beforeEach((to) => {
  if (to.path !== '/login' && !getToken()) return '/login'
})
