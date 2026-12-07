/** 组件共享上下文:store 单例 + 引擎引用(region-canvas 创建后填入)。 */
import type { Engine } from './core/engine';
import { store } from './model/store';

export const ctx = {
  store,
  engine: null as Engine | null,
};
