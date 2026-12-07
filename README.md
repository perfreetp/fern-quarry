# 代谢组学质谱峰复核与异常回溯平台

Vue3 + Node(零依赖,`node:http` + `node:sqlite`)+ SQLite + Playwright。

## 快速开始

```bash
npm run setup     # 安装根目录与 web 依赖
npm run build     # 构建前端到 web/dist
npm start         # 启动服务 http://localhost:8300(数据存 server/data.db)
npm test          # 构建前端 + 启动测试服务 + 运行全部 Playwright 用例
```

演示账号(密码均为 `123456`):`tech01` 实验员 / `reviewer01` 复核人 / `boss01` 主管。

开发模式:`npm run dev:server`(API :8300)+ `npm run dev:web`(Vite :5173,已配代理)。

## 四个页面

| 页面 | 路径 | 功能 |
|---|---|---|
| 复核单列表 | `/orders` | 状态筛选(待复核/复核中/退回/通过)、领取/重新领取、进入工作台 |
| 峰审工作台 | `/workbench/:id` | 双谱叠加(滚轮缩放/拖拽平移)、多谱归一化对齐、游标联动读数、谱图点选取峰联动峰表、可疑峰自动标注及判定原因、逐峰定级与峰名/丰度标注、提交复核结论、主管通过/退回(意见挂到具体峰位)、峰表版本对比、流转记录、导出复核结论 CSV |
| 异常回溯 | `/anomalies` | 前端报错/慢接口自动上报列表,按接口名与样本号筛选,操作轨迹回放(出错前几步点选、改了哪个峰),跳转对应复核单,导出异常清单 CSV |
| 测试与上报状态 | `/status` | Playwright 最近一轮结果(通过/失败/失败用例)、上报统计、上报链路自检按钮(触发页面报错/慢接口/接口500) |

## 关键设计

- **状态机**:待复核 →(领取)→ 复核中 →(提交结论)→ 主管审阅 → 通过 / 退回 →(重新领取)→ 复核中;每次流转写入 `order_events`(操作人+时间),退回意见写入 `return_comments` 并挂到具体峰位。
- **可疑峰规则**(`server/db.js` `evaluatePeak`):m/z 超出 60–1200、丰度低于噪声阈值 500、丰度达到饱和阈值 900000、接近常见污染物(邻苯二甲酸酐/DEHP/硅氧烷)、与相邻峰 m/z 差 <0.3(同位素/加合物),每条都在峰表行内给出文字原因。
- **前端监控**(`web/src/monitor.js` + `api.js`):`window.onerror`/`unhandledrejection` 捕获页面报错;fetch 封装测时,>500ms 报慢接口、5xx 报接口错误;点击与改峰操作进入 30 步环形轨迹,随上报提交,异常回溯页可回放。
- **谱图**:由样本种子确定性生成(样本谱图/对照谱图两套,高斯峰形),Canvas 渲染,归一化对齐按各自最大值缩放。
- **峰表版本**:每样本预置 v1/v2 两版,对比输出新增/删除/修改(m/z 容差 0.05,丰度变化 >5%)。

## 测试

`e2e/tests` 下 5 个 spec、14 个用例,覆盖:登录(三角色/错误密码/未登录跳转)、列表筛选、领取→缩放取峰→标注→定级→提交→主管通过全流程、退回重审(峰位意见)、未定级拦截、多谱对齐与游标联动、版本对比、双导出、异常上报与回放跳转、状态页自检。每个用例前通过 `POST /api/test/reset` 重置测试库(`TEST=1` 时使用独立 `data-test.db`)。

## 目录

```
server/    node:http + node:sqlite 模拟接口与静态托管(index.js 路由,db.js 模式/种子/可疑规则,spectrum.js 谱图生成)
web/       Vue3 + Vite 前端(src/views 四页面,src/components/SpectrumCanvas.vue 叠加谱图)
e2e/       Playwright 配置与用例,test-results/results.json 供状态页读取
```
