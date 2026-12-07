<script setup>
/**
 * 文献登记单新建/编辑。登记单字段较少,采用"手动保存草稿 + 提交时强校验"模式;
 * 标注任务单才需要高频自动保存。
 */
import { onMounted, ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DynamicForm from '@/components/form/DynamicForm.vue';
import { useTemplateStore } from '@/stores/templates';
import { useDocumentStore } from '@/stores/documents';
import { useToastStore } from '@/stores/toast';
import { ApiError } from '@/api/client';

const route = useRoute();
const router = useRouter();
const tplStore = useTemplateStore();
const docStore = useDocumentStore();
const toast = useToastStore();

const docId = route.params.id ? Number(route.params.id) : null;
const isEdit = computed(() => !!docId);
const template = ref(null);
const initialData = ref({});
const formRef = ref(null);
const saving = ref(false);

onMounted(async () => {
  const cached = await tplStore.load('doc-registration');
  template.value = cached.template;
  if (isEdit.value) {
    const detail = await docStore.fetchDetail(docId);
    initialData.value = detail.document.formData || {};
  }
});

async function getPayload() {
  const payload = await formRef.value.handleSubmit();
  return payload;
}

async function saveDraft() {
  const data = formRef.value.getData();
  saving.value = true;
  try {
    if (isEdit.value) {
      await docStore.update(docId, data);
    } else {
      const doc = await docStore.create(data);
      toast.success('草稿已保存');
      router.replace(`/documents/${doc.id}/edit`);
      return;
    }
    toast.success('草稿已保存');
  } catch (e) {
    toast.error(e.message);
  } finally {
    saving.value = false;
  }
}

async function submit() {
  const payload = await getPayload();
  if (!payload) return; // 校验未通过,字段旁已标原因
  try {
    if (isEdit.value) {
      await docStore.submit(docId, payload);
    } else {
      const doc = await docStore.create(payload);
      await docStore.submit(doc.id, payload);
    }
    toast.success('登记单已提交,进入待标注');
    router.push('/documents');
  } catch (e) {
    if (e instanceof ApiError && e.status === 422) {
      toast.error('服务端复验未通过,请按字段旁提示修正');
    } else {
      toast.error(e.message);
    }
  }
}
</script>

<template>
  <div v-if="template">
    <div class="page-head flex-between">
      <div>
        <h2>{{ isEdit ? '编辑文献登记单' : '登记新文献' }}</h2>
        <p class="sub">字段由登记单模板渲染;提交时前端与服务端会做双重校验</p>
      </div>
      <div class="flex gap-8">
        <button class="btn" :disabled="saving" @click="saveDraft">保存草稿</button>
        <button class="btn btn-primary" @click="submit">提交登记单</button>
      </div>
    </div>
    <DynamicForm
      ref="formRef"
      :template="template"
      :initial-data="initialData"
      :show-save-bar="false"
      :show-submit-button="false"
      submit-label="提交登记单"
    />
  </div>
  <div v-else class="empty-state">模板加载中…</div>
</template>
