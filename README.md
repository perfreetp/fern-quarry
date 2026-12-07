# 纹样单元系统(造像 / 幡帐 / 法器)

可复用贴图与纹样单元系统:从造像衣纹、法器装饰上圈取纹样存为单元,铺排到幡帐、背光、莲座等区域,自动裁切、接缝对齐、颜色联动,最后导出整套 SVG 贴图与单元清单。

技术栈:原生 TypeScript + Web Components,矢量排版 Paper.js,字形轮廓 opentype.js(内置马善政楷书,OFL 许可),Vite 构建。

## 运行

```bash
npm install
npm run dev        # 开发
npm run build      # 类型检查 + 构建到 dist/
npm test           # 平铺/接缝几何单元测试(vitest)
npm run smoke      # 端到端冒烟(Playwright,覆盖九个功能点主链路)
```

## 九个功能点对照

| # | 功能 | 实现 |
|---|------|------|
| 1 | 圈取纹样存单元 | 载入示例底稿或导入 SVG,切「圈样」模式框选;选框内容按边界裁切、归一原点后入库(`core/engine.ts#captureRect`) |
| 2 | 拖到区域自动裁切排布 | 单元卡片拖到画布区域,按边界 clip 铺排(`core/render.ts#renderRegion`) |
| 3 | 疏密滑块 | 检查面板「疏密」拖动,间距与单元大小联动(`core/tiling.ts`,纯函数可单测) |
| 4 | 接缝对齐 + 手动校正 | 相邻区域自动算相位校正;拖蓝色接缝线手动微调(`core/seams.ts` + `core/render.ts#computeSeamOffsets`) |
| 5 | 文字转纹样单元 | 底部面板输入文字,opentype.js 取轮廓;字距、笔画粗细(描边加粗)可调;每字一单元 + 整行一单元(`text/glyphs.ts`) |
| 6 | 旋转/镜像 + 转角补样 | 排布旋转、隔行/隔列镜像;边界凸角按角平分线自动补转角单元(`core/tiling.ts#convexCorners`) |
| 7 | 颜色联动 | 单元颜色角色全局改一处、所有引用区域联动;区域可单独覆盖(`model/store.ts#setUnitColor` + 检查面板) |
| 8 | 分类单元库 | 造像/幡帐/法器/文字/自定义五类,缩略图卡片,拖拽复用(`components/unit-library.ts`) |
| 9 | 导出 | 每区域一张 SVG 贴图 + manifest.json(单元清单、排布参数、接缝错位/校正/残余),store 模式 zip 下载(`export/`) |

## 结构

```
src/
  model/types.ts     数据模型:PatternUnit / Region / Seam / Project
  model/store.ts     单一数据源 + 事件
  core/tiling.ts     平铺几何(纯函数):疏密->间距/大小、网格点、镜像、凸角提取
  core/seams.ts      接缝对齐(纯函数):相位、错位、校正
  core/render.ts     Paper.js 渲染:裁切铺排、颜色替换、转角补样、接缝偏移计算
  core/engine.ts     主画布引擎:底稿、圈样、命中测试、缩略图、区域导出
  core/presets.ts    幡帐(主幅+左右缘,含接缝)/ 背光 / 莲座预设
  text/glyphs.ts     opentype.js 字形 -> 单元
  components/        unit-library / region-canvas / inspector-panel / text-panel / export-panel
  export/            manifest 生成 + store 模式 zip
tests/               tiling、seams 单元测试
scripts/smoke.mjs    端到端冒烟(构建后跑)
```

## 已知边界(v1 规则化实现)

- 笔画粗细只支持加粗(描边实现),不减细
- 接缝校正按每条接缝独立计算,多接缝交汇区域不联立求解
- 转角补样按凸角角平分线放置旋转单元,不做专门的转角单元设计
- 区域边界目前为预设 + 手绘多边形,暂不支持边界锚点编辑
