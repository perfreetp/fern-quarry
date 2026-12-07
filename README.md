# 文献筛选与结构化标注协作平台

面向科研团队的文献筛选与结构化标注协作系统。围绕**文献登记单、标注任务单、核对意见单**三种单据流转,字段完全由模板配置驱动渲染,支持研究类型联动显隐、跨字段校验、百级字段流畅输入、草稿自动保存与全流程操作审计。

## 技术栈

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 前端 | Vue 3 + Pinia + Vue Router + Vite | 组合式 API,细粒度响应式保证大表单性能 |
| 后端 | Node.js 内置 `http` + 内置 `node:sqlite` | **零第三方运行时依赖**,无需编译原生模块 |
| 数据库 | SQLite(文件位于 `server/data/app.db`) | WAL 模式,含 9 张业务表 |
| 共享层 | `shared/` | 模板与校验引擎前后端同一份代码,服务端复验为最终权威 |

## 快速开始

```bash
# 1. 安装前端依赖(后端零依赖)
npm --prefix web install

# 2. 初始化 SQLite 并写入演示数据(可随时重跑)
npm run seed:reset

# 3. 一条命令同时启动 API(4173)与前端(5173)
npm run dev
```

浏览器打开 <http://localhost:5173>,在登录页选择身份(本地模拟、无密码):

- **李明(标注员)**:登记文献、填写并提交标注任务单
- **王芳(核对员)**:核对版本、通过或退回并填写核对意见
- **赵磊(管理员)**:兼具标注与核对权限

## 测试

```bash
npm run test:engine   # 共享规则引擎单元测试(联动/必填/区间/跨字段),26 项
node --no-warnings scripts/smoke-test.js   # API 端到端冒烟测试,44 项(需先启动服务)
npm --prefix web run test:ssr              # 真实 SFC 的 SSR 渲染与性能测试,14 项
npm run build         # 前端生产构建
```

## 三种单据与状态机

```
文献登记单  draft ──提交(校验通过)──▶ pending_annotation
                       │  状态由名下标注任务单汇总推导
                       └──────────────────▶ pending_review / returned / reviewed

标注任务单  pending_annotation ──提交生成新版本──▶ pending_review
                   ▲                                    │
                   │                            ┌───────┴────────┐
                   └────────退回(returned)──────┤                ├─通过(approved)
                                                └────────────────┘
核对意见单  挂在具体 annotation_versions 上(通过/退回 + 整体意见 + 字段级批注)
```

- 标注任务单每次提交生成**不可变版本**(`annotation_versions`),退回后修改再提交产生 v2、v3…,历史版本与核对意见全程可追溯。
- 任何创建、修改、自动保存、提交、核对、指派动作都写入 `audit_logs`,记录**操作人与时间**。

## 模板驱动与字段联动

模板是纯 JS 对象(`shared/templates/*.js`),字段定义示例:

```js
{ group: 'g_intervention', key: 'intervention_name', label: '干预名称',
  type: 'text', required: true,
  visibleWhen: { all: [{ field: 'study_type', op: 'eq', value: ['RCT(随机对照试验)', '非随机对照研究'] }] } }
```

- 标注模板共 **110 个字段、12 个分组**,选择不同「研究类型」时干预/观察性/定性/Meta 等分组联动显隐,并支持二级联动(如依从性=有 → 依从率字段出现)。
- 跨字段规则(`crossRules`)覆盖:置信区间下限 < 上限、效应量须落在 CI 内、小样本强制报 CI、各组样本量之和等于总量等。
- 校验失败时错误原因直接标在字段旁,提交按钮被拦截;前端与服务端跑同一个引擎,前端被绕过也无法落库。

## 大表单性能设计

110+ 字段连续输入实测约 **0.9ms/次**(SSR 测试 500 次写入),关键设计:

1. 表单数据是单个 `reactive` 对象,输入只做一次属性写入,不复制整表;
2. 可见性在字段组件内部用 `computed` 独立计算,联动变化只重渲染相关字段;
3. 全量校验 300ms 防抖,打字过程不做同步重算;
4. 必填错误仅在字段触碰/提交后展示,避免输入初期满屏报错;
5. 草稿每 3 秒自动保存(连续输入超 6 秒强制落库),关闭页面前 `keepalive` 兜底再存一次,重新打开自动恢复。

## 目录结构

```
shared/                 前后端共享:校验引擎 + 两套模板
  engine.js               可见性联动 / 必填 / 类型 / 跨字段校验(纯函数)
  templates/              registration.js(21 字段) annotation.js(110 字段)
server/
  src/db.js               SQLite 连接、建表、审计写入、状态推导
  src/http.js             零依赖路由框架(JSON、路径参数、错误处理)
  src/routes/             common / documents / tasks / auth
  src/seed.js             演示数据(5 登记单、4 任务、版本、核对意见、审计)
  data/app.db             SQLite 数据文件(git 忽略)
web/src/
  components/form/        DynamicForm / FieldShell / DynamicField 动态表单三件套
  composables/            useFormRuntime(校验防抖、自动保存、字段级错误)
  stores/                 Pinia:auth / templates / documents / tasks / toast
  views/                  工作台、三类单据页面、核对页、审计页
scripts/
  dev.js                  并行启动器  smoke-test.js 端到端测试  test-engine.js 引擎测试
```

## 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/templates/:key` | 下发模板(渲染与校验同源) |
| GET/POST | `/api/documents` | 登记单列表 / 新建 |
| PATCH | `/api/documents/:id` | 修改登记单 |
| POST | `/api/documents/:id/submit` | 提交登记单(服务端复验,422 返回字段级错误) |
| POST | `/api/documents/:id/tasks` | 在登记单下创建标注任务单 |
| PUT | `/api/tasks/:id/draft` | 草稿自动保存(upsert) |
| POST | `/api/tasks/:id/submit` | 提交生成新版本(服务端复验) |
| POST | `/api/tasks/:id/reviews` | 核对通过/退回,意见绑定版本 |
| GET | `/api/tasks/:id` | 任务详情:草稿 + 全部版本 + 核对意见 |
| GET | `/api/audit-logs` | 审计查询(按单据类型/ id 过滤) |

所有写接口通过请求头 `x-user-id` 携带模拟身份;无身份返回 401,越权操作返回 403。
