import './components/unit-library';
import './components/region-canvas';
import './components/inspector-panel';
import './components/text-panel';
import './components/export-panel';
import { loadBuiltinFont } from './text/glyphs';
import { ctx } from './context';

// 调试/自动化测试句柄
(window as unknown as Record<string, unknown>).__motif = ctx;

// 内置字体加载(失败时文字面板会提示手动选择字体)
loadBuiltinFont('fonts/MaShanZheng-Regular.ttf').finally(() => {
  window.dispatchEvent(new Event('font-status'));
});
