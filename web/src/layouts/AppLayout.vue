<script setup>
import { computed, onMounted } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const route = useRoute();

onMounted(() => {
  if (!auth.users.length) auth.fetchUsers();
});

const navItems = [
  { to: '/dashboard', icon: '📊', text: '工作台' },
  { to: '/documents', icon: '📚', text: '文献登记单' },
  { to: '/tasks', icon: '📝', text: '标注任务单' },
  { to: '/audit', icon: '🕓', text: '操作审计' },
];
const pageTitle = computed(() => route.meta.title || '文献标注协作平台');
const roleLabel = { annotator: '标注员', reviewer: '核对员', admin: '管理员' };

async function onChange(e) {
  await auth.switchUser(Number(e.target.value));
}
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        文献筛选与<br />结构化标注平台
        <small>Lit Review Workbench</small>
      </div>
      <nav>
        <RouterLink v-for="item in navItems" :key="item.to" :to="item.to" class="nav-link">
          <span class="nav-icon">{{ item.icon }}</span>
          <span class="nav-text">{{ item.text }}</span>
        </RouterLink>
      </nav>
      <div class="sidebar-foot">
        本地模拟环境<br />数据落 SQLite
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="page-title">{{ pageTitle }}</div>
        <div class="user-box">
          <span class="tag badge-role" v-if="auth.user">{{ roleLabel[auth.user.role] }}</span>
          <select :value="auth.userId ?? ''" @change="onChange">
            <option value="" disabled>选择身份…</option>
            <option v-for="u in auth.users" :key="u.id" :value="u.id">
              {{ u.display_name }}
            </option>
          </select>
        </div>
      </header>
      <main class="page-body">
        <!-- key 随完整路径变化,详情页 id 变化时强制重建,避免组件复用导致的状态残留 -->
        <RouterView :key="$route.fullPath" />
      </main>
    </div>
  </div>
</template>
