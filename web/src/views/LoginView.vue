<script setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const router = useRouter();

onMounted(() => auth.fetchUsers());

const roleLabel = { annotator: '标注员', reviewer: '核对员', admin: '管理员' };
const roleHint = {
  annotator: '登记文献、填写并提交标注任务单',
  reviewer: '核对标注版本、通过或退回并填写意见',
  admin: '全流程管理,兼具标注与核对权限',
};

async function login(id) {
  await auth.switchUser(id);
  router.push('/dashboard');
}
</script>

<template>
  <div class="login-wrap">
    <div class="card login-card">
      <h1>文献筛选与结构化标注协作平台</h1>
      <p class="sub">本地模拟环境,请选择一个身份进入(无需密码)</p>
      <button v-for="u in auth.users" :key="u.id" class="login-option" @click="login(u.id)">
        <span class="avatar">{{ u.display_name.slice(0, 1) }}</span>
        <span class="who">
          <b>{{ u.display_name }}</b>
          <span>{{ roleLabel[u.role] }} · {{ roleHint[u.role] }}</span>
        </span>
        <span class="tag" :class="`badge-role`">{{ u.username }}</span>
      </button>
    </div>
  </div>
</template>
