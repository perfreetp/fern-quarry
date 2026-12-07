import { createRouter, createWebHashHistory } from 'vue-router';

const routes = [
  { path: '/', redirect: '/dashboard' },
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      { path: 'dashboard', name: 'dashboard', component: () => import('@/views/DashboardView.vue'), meta: { title: '工作台' } },
      { path: 'documents', name: 'documents', component: () => import('@/views/documents/DocumentListView.vue'), meta: { title: '文献登记单' } },
      { path: 'documents/new', name: 'document-new', component: () => import('@/views/documents/DocumentEditView.vue'), meta: { title: '登记文献' } },
      { path: 'documents/:id', name: 'document-detail', component: () => import('@/views/documents/DocumentDetailView.vue'), meta: { title: '登记单详情' } },
      { path: 'documents/:id/edit', name: 'document-edit', component: () => import('@/views/documents/DocumentEditView.vue'), meta: { title: '编辑登记单' } },
      { path: 'tasks', name: 'tasks', component: () => import('@/views/tasks/TaskListView.vue'), meta: { title: '标注任务单' } },
      { path: 'tasks/:id', name: 'task-detail', component: () => import('@/views/tasks/TaskEditView.vue'), meta: { title: '标注作业' } },
      { path: 'tasks/:id/review', name: 'task-review', component: () => import('@/views/tasks/TaskReviewView.vue'), meta: { title: '核对作业' } },
      { path: 'audit', name: 'audit', component: () => import('@/views/AuditView.vue'), meta: { title: '操作审计' } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

router.beforeEach((to) => {
  if (to.meta.public) return true;
  const userId = Number(localStorage.getItem('lrp.userId')) || null;
  if (!userId) return { name: 'login' };
  return true;
});

export default router;
