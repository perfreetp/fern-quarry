import { defineStore } from 'pinia';
import { api } from '@/api/client';
import { indexFields } from '@shared/engine.js';

/** 模板由后端统一下发(与服务端校验同源),前端缓存后驱动渲染 */
export const useTemplateStore = defineStore('template', {
  state: () => ({
    cache: {}, // tplKey -> { version, template, fieldIndex }
  }),
  getters: {
    getTemplate: (s) => (key) => s.cache[key]?.template || null,
    getFieldIndex: (s) => (key) => s.cache[key]?.fieldIndex || {},
  },
  actions: {
    async load(key, force = false) {
      if (this.cache[key] && !force) return this.cache[key];
      const res = await api.get(`/templates/${key}`);
      this.cache[key] = {
        version: res.version,
        template: res.template,
        fieldIndex: indexFields(res.template),
      };
      return this.cache[key];
    },
  },
});
