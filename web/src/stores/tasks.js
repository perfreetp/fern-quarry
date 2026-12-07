import { defineStore } from 'pinia';
import { api } from '@/api/client';

export const useTaskStore = defineStore('task', {
  state: () => ({
    list: [],
    filters: { status: '', documentId: '', mine: '' },
    detail: null, // { task, draft, versions, reviews }
  }),
  actions: {
    async fetchList() {
      const params = new URLSearchParams();
      if (this.filters.status) params.set('status', this.filters.status);
      if (this.filters.documentId) params.set('documentId', this.filters.documentId);
      if (this.filters.mine) params.set('mine', this.filters.mine);
      const res = await api.get(`/tasks?${params.toString()}`);
      this.list = res.items;
      return res.items;
    },
    async fetchDetail(id) {
      this.detail = await api.get(`/tasks/${id}`);
      return this.detail;
    },
    async saveDraft(id, formData) {
      return api.put(`/tasks/${id}/draft`, { formData });
    },
    async submit(id, formData) {
      return api.post(`/tasks/${id}/submit`, formData ? { formData } : {});
    },
    async review(id, payload) {
      return api.post(`/tasks/${id}/reviews`, payload);
    },
    async assign(id, assigneeId) {
      return api.patch(`/tasks/${id}/assign`, { assigneeId });
    },
    async fetchVersion(taskId, versionId) {
      return api.get(`/tasks/${taskId}/versions/${versionId}`);
    },
    async fetchAudit(entityType, entityId) {
      const { items } = await api.get(
        `/audit-logs?entityType=${entityType}&entityId=${entityId}&limit=200`,
      );
      return items;
    },
  },
});
