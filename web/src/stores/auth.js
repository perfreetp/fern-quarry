/**
 * 模拟身份:本地无密码,用户在顶栏切换身份,id 持久化到 localStorage。
 */
import { defineStore } from 'pinia';
import { api } from '@/api/client';

const STORAGE_KEY = 'lrp.userId';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    userId: Number(localStorage.getItem(STORAGE_KEY)) || null,
    user: null,
    users: [],
  }),
  getters: {
    isLoggedIn: (s) => !!s.user,
    isReviewer: (s) => s.user?.role === 'reviewer' || s.user?.role === 'admin',
    isAnnotator: (s) => s.user?.role === 'annotator' || s.user?.role === 'admin',
  },
  actions: {
    async fetchUsers() {
      const { items } = await api.get('/users');
      this.users = items;
    },
    async restore() {
      if (!this.userId) return;
      try {
        const { user } = await api.get('/me');
        this.user = user;
      } catch {
        this.logout();
      }
    },
    async switchUser(id) {
      this.userId = id;
      localStorage.setItem(STORAGE_KEY, String(id));
      const { user } = await api.get('/me');
      this.user = user;
    },
    logout() {
      this.userId = null;
      this.user = null;
      localStorage.removeItem(STORAGE_KEY);
    },
  },
});
