/**
 * test/ssr-check.js —— 通过 Vite SSR 在 Node 中挂载真实 SFC,
 * 验证动态表单的联动渲染、错误标注、校验拦截与连续输入性能。
 * 必须由 run-ssr.js 经 vite.ssrLoadModule 加载(含 .vue 转换与别名)。
 */
import { h, defineComponent, ref } from 'vue';
import { renderToString } from '@vue/server-renderer';
import DynamicForm from '../src/components/form/DynamicForm.vue';
import FieldShell from '../src/components/form/FieldShell.vue';
import { useFormRuntime } from '../src/composables/useFormRuntime.js';
import { annotationTemplate } from '@shared/templates/annotation.js';
import { computeVisibility } from '@shared/engine.js';

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed += 1; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
  else { failed += 1; failures.push(name); console.log(`  \x1b[31m✗ ${name}\x1b[0m ${extra ?? ''}`); }
}

async function render(props) {
  const wrap = defineComponent({
    setup: () => () => h(DynamicForm, props),
  });
  return renderToString(h(wrap));
}

console.log('\n— 1. 研究类型联动渲染(SSR 真实组件) —');
{
  const rctHtml = await render({
    template: annotationTemplate,
    initialData: { study_type: 'RCT(随机对照试验)' },
    showSaveBar: false,
  });
  check('RCT:干预方式分组被渲染', rctHtml.includes('干预名称'));
  check('RCT:定性研究专项不渲染', !rctHtml.includes('定性方法学'));
  check('RCT:Meta 专项不渲染', !rctHtml.includes('纳入研究数量'));

  const qualHtml = await render({
    template: annotationTemplate,
    initialData: { study_type: '定性研究' },
    showSaveBar: false,
  });
  check('定性研究:定性专项渲染', qualHtml.includes('定性方法学'));
  check('定性研究:干预方式分组不渲染', !qualHtml.includes('干预名称'));

  // 渲染字段数与引擎可见性计算一致
  const vis = computeVisibility(annotationTemplate, { study_type: 'RCT(随机对照试验)' });
  const expected = Object.values(vis).filter(Boolean).length;
  const rendered = (rctHtml.match(/class="field-item[^"]*"/g) || []).length;
  check(`渲染字段数(${rendered})与引擎可见字段数(${expected})一致`, rendered === expected);
}

console.log('\n— 2. 字段错误标注 —');
{
  const field = annotationTemplate.fields.find((f) => f.key === 'primary_ci_lower');
  const html = await renderToString(
    h(FieldShell, {
      model: { primary_ci_lower: 1.5, primary_ci_upper: 0.8 },
      field,
      errors: ['主要结局 95%CI 下限必须小于上限,当前区间不成立'],
    }),
  );
  check('错误原因渲染在字段旁', html.includes('下限必须小于上限'));
  check('出错控件带 control-error 样式类', html.includes('control-error'));
}

console.log('\n— 3. 运行时校验拦截 —');
{
  let rt;
  const Harness = defineComponent({
    setup() {
      rt = useFormRuntime(ref(annotationTemplate), {});
      return () => h('div');
    },
  });
  await renderToString(h(Harness));

  rt.loadData({
    study_type: 'RCT(随机对照试验)',
    sample_total: 240,
    primary_ci_lower: 1.5, primary_ci_upper: 0.8, // 区间不成立
  });
  const bad = rt.validateAll();
  check('CI 不成立时 validateAll 判定无效', bad.valid === false);
  check('错误定位到 primary_ci_lower', bad.errors.primary_ci_lower?.some((m) => m.includes('下限必须小于上限')));
  check('必填缺失也被收集', !!bad.errors.annotator_name);

  rt.model.primary_ci_lower = 0.8;
  rt.model.primary_ci_upper = 1.5;
  const stillBad = rt.validateAll();
  check('区间修正后跨字段错误消失', !stillBad.errors.primary_ci_lower);
}

console.log('\n— 4. 连续输入性能(110 字段表单 ×500 次写入) —');
{
  let rt;
  const Harness = defineComponent({
    setup() {
      rt = useFormRuntime(ref(annotationTemplate), {});
      return () => h('div');
    },
  });
  await renderToString(h(Harness));
  rt.loadData({ study_type: 'RCT(随机对照试验)', sample_total: 240 });

  const start = performance.now();
  for (let i = 0; i < 500; i += 1) {
    // 模拟在数值字段上连续键入
    rt.setValue('sample_age_mean', 50 + (i % 30));
  }
  await new Promise((resolve) => setTimeout(resolve, 450)); // 等待 300ms 防抖校验落盘
  const elapsed = performance.now() - start;
  console.log(`    500 次写入 + 防抖全量校验总耗时:${elapsed.toFixed(1)} ms(均值 ${(elapsed / 500).toFixed(3)} ms/次)`);
  check('每次写入平均耗时 < 5ms,无明显卡顿', elapsed / 500 < 5);
  check('最终值正确', rt.model.sample_age_mean === 50 + (499 % 30));
}

console.log(`\n结果:${passed} 通过 / ${failed} 失败`);
if (failed) {
  console.log('失败项:', failures.join('; '));
  process.exit(1);
}
console.log('全部通过 ✅');
