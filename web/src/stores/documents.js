import { defineStore } from 'pinia';
import { api } from '@/api/client';

export const useDocumentStore = defineStore('document', {
  state: () => ({
    list: [],
    total: 0,
    page: 1,
    pageSize: 10,
    filters: { status: '', keyword: '' },
    loading: false,
    detail: null, // { document, tasks }
  }),
  actions: {
    async fetchList() {
      this.loading = true;
      try {
        const params = new URLSearchParams();
        if (this.filters.status) params.set('status', this.filters.status);
        if (this.filters.keyword) params.set('keyword', this.filters.keyword);
        params.set('page', String(this.page));
        params.set('pageSize', String(this.pageSize));
        const res = await api.get(`/documents?${params.toString()}`);
        this.list = res.items;
        this.total = res.total;
      } finally {
        this.loading = false;
      }
    },
    async fetchDetail(id) {
      this.detail = await api.get(`/documents/${id}`);
      return this.detail;
    },
    async create(formData = {}) {
      const res = await api.post('/documents', { formData });
      return res.document;
    },
    async update(id, formData) {
      const res = await api.patch(`/documents/${id}`, { formData });
      return res.document;
    },
    async submit(id, formData) {
      return api.post(`/documents/${id}/submit`, { formData });
    },
    async remove(id) {
      return api.post(`/documents/${id}/delete`, {});
    },
    async createTask(documentId, payload) {
      return api.post(`/documents/${documentId}/tasks`, payload);
    },
  },
});
