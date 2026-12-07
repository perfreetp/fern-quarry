// 代谢组学质谱峰复核平台 - 模拟接口服务(零依赖:node:http + node:sqlite)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dbm = require('./db');
const { genSpectra } = require('./spectrum');

const PORT = Number(process.env.PORT || 8300);
const IS_TEST = process.env.TEST === '1';
const DIST = path.join(__dirname, '..', 'web', 'dist');
const db = dbm.open();

const sessions = new Map(); // token -> user

// ---------- 小工具 ----------
const routes = [];
function route(method, pattern, handler, opts = {}) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:[^/.]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, rx, keys, handler, opts });
}
function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function fail(res, code, msg) { json(res, code, { error: msg }); }
function readBody(req) {
  return new Promise((resolve) => {
    let buf = '';
    req.on('data', (c) => (buf += c));
    req.on('end', () => { try { resolve(buf ? JSON.parse(buf) : {}); } catch { resolve({}); } });
  });
}
function addEvent(orderId, action, operator, from, to, comment) {
  db.prepare('INSERT INTO order_events(order_id,action,operator,from_status,to_status,comment,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(orderId, action, operator, from, to, comment || '', dbm.now());
  db.prepare('UPDATE review_orders SET updated_at=? WHERE id=?').run(dbm.now(), orderId);
}
function getUser(req, query) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer (.+)$/);
  if (m && sessions.get(m[1])) return sessions.get(m[1]);
  // 导出链接(<a href>)无法带请求头,允许 query token
  if (query && query.token && sessions.get(query.token)) return sessions.get(query.token);
  return null;
}
function toCsv(rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

// ---------- 鉴权 ----------
route('POST', '/api/login', async (req, res) => {
  const { username, password } = req.body;
  const u = db.prepare('SELECT id,username,role,name FROM users WHERE username=? AND password=?')
    .get(username, password);
  if (!u) return fail(res, 401, '用户名或密码错误');
  const token = crypto.randomBytes(16).toString('hex');
  sessions.set(token, u);
  json(res, 200, { token, user: u });
});
route('POST', '/api/logout', async (req, res) => {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer (.+)$/);
  if (m) sessions.delete(m[1]);
  json(res, 200, { ok: true });
});
route('GET', '/api/me', async (req, res, _, user) => json(res, 200, { user }));

// ---------- 复核单 ----------
route('GET', '/api/orders', async (req, res, params, user, query) => {
  let sql = `SELECT o.*, s.sample_no, s.name AS sample_name FROM review_orders o
             JOIN samples s ON s.id=o.sample_id`;
  const cond = [], args = [];
  if (query.status) { cond.push('o.status=?'); args.push(query.status); }
  if (cond.length) sql += ' WHERE ' + cond.join(' AND ');
  sql += ' ORDER BY o.updated_at DESC';
  json(res, 200, { orders: db.prepare(sql).all(...args) });
});

route('GET', '/api/orders/:id', async (req, res, { id }) => {
  const order = db.prepare(`SELECT o.*, s.sample_no, s.name AS sample_name, s.seed
    FROM review_orders o JOIN samples s ON s.id=o.sample_id WHERE o.id=?`).get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  const peaks = db.prepare('SELECT * FROM peaks WHERE peak_table_id=? ORDER BY mz').all(order.peak_table_id);
  const reviews = db.prepare('SELECT * FROM peak_reviews WHERE order_id=?').all(id);
  const rcs = db.prepare('SELECT * FROM return_comments WHERE order_id=? ORDER BY created_at').all(id);
  const reviewMap = Object.fromEntries(reviews.map((r) => [r.peak_id, r]));
  const rcMap = {};
  for (const rc of rcs) (rcMap[rc.peak_id] = rcMap[rc.peak_id] || []).push(rc);
  const peakList = peaks.map((p) => ({
    ...p,
    suspicious: dbm.evaluatePeak(p, peaks),
    review: reviewMap[p.id] || null,
    returnComments: rcMap[p.id] || [],
  }));
  const events = db.prepare('SELECT * FROM order_events WHERE order_id=? ORDER BY created_at,id').all(id);
  const versions = db.prepare('SELECT id,version,created_by,created_at FROM peak_tables WHERE sample_id=? ORDER BY version').all(order.sample_id);
  json(res, 200, { order, peaks: peakList, events, versions });
});

route('GET', '/api/orders/:id/spectra', async (req, res, { id }) => {
  const order = db.prepare(`SELECT o.*, s.seed FROM review_orders o JOIN samples s ON s.id=o.sample_id WHERE o.id=?`).get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  const peaks = db.prepare('SELECT * FROM peaks WHERE peak_table_id=?').all(order.peak_table_id);
  json(res, 200, { spectra: genSpectra(order.seed, peaks) });
});

route('POST', '/api/orders/:id/claim', async (req, res, { id }, user) => {
  const order = db.prepare('SELECT * FROM review_orders WHERE id=?').get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  if (!['待复核', '退回'].includes(order.status)) return fail(res, 400, `当前状态(${order.status})不可领取`);
  const action = order.status === '退回' ? '重新领取(重审)' : '领取复核单';
  db.prepare("UPDATE review_orders SET status='复核中', assigned_to=?, updated_at=? WHERE id=?")
    .run(user.username, dbm.now(), id);
  addEvent(id, action, user.username, order.status, '复核中', '');
  json(res, 200, { ok: true });
});

route('PUT', '/api/orders/:id/peaks/:peakId', async (req, res, { id, peakId }, user) => {
  const order = db.prepare('SELECT * FROM review_orders WHERE id=?').get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  if (order.status !== '复核中') return fail(res, 400, '仅复核中状态可标注');
  const { grade, note, name, abundance } = req.body;
  db.prepare(`INSERT INTO peak_reviews(order_id,peak_id,grade,note,name,abundance,reviewer,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(order_id,peak_id) DO UPDATE SET grade=excluded.grade, note=excluded.note,
      name=excluded.name, abundance=excluded.abundance, reviewer=excluded.reviewer, updated_at=excluded.updated_at`)
    .run(id, peakId, grade || '', note || '', name ?? null, abundance ?? null, user.username, dbm.now());
  json(res, 200, { ok: true });
});

route('POST', '/api/orders/:id/submit', async (req, res, { id }, user) => {
  const order = db.prepare('SELECT * FROM review_orders WHERE id=?').get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  if (order.status !== '复核中') return fail(res, 400, '仅复核中状态可提交结论');
  const graded = db.prepare("SELECT COUNT(*) c FROM peak_reviews WHERE order_id=? AND grade!=''").get(id).c;
  const total = db.prepare('SELECT COUNT(*) c FROM peaks WHERE peak_table_id=?').get(order.peak_table_id).c;
  if (graded < total) return fail(res, 400, `还有 ${total - graded} 个峰未定级,不能提交`);
  db.prepare('UPDATE review_orders SET submitted=1, conclusion=?, updated_at=? WHERE id=?')
    .run(req.body.conclusion || '', dbm.now(), id);
  addEvent(id, '提交复核结论', user.username, '复核中', '复核中', req.body.conclusion || '');
  json(res, 200, { ok: true });
});

route('POST', '/api/orders/:id/approve', async (req, res, { id }, user) => {
  if (user.role !== 'supervisor') return fail(res, 403, '仅主管可审阅通过');
  const order = db.prepare('SELECT * FROM review_orders WHERE id=?').get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  if (!(order.status === '复核中' && order.submitted)) return fail(res, 400, '复核结论尚未提交');
  db.prepare("UPDATE review_orders SET status='通过', updated_at=? WHERE id=?").run(dbm.now(), id);
  addEvent(id, '审阅通过', user.username, '复核中', '通过', req.body.comment || '');
  json(res, 200, { ok: true });
});

route('POST', '/api/orders/:id/return', async (req, res, { id }, user) => {
  if (user.role !== 'supervisor') return fail(res, 403, '仅主管可退回');
  const order = db.prepare('SELECT * FROM review_orders WHERE id=?').get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  if (!(order.status === '复核中' && order.submitted)) return fail(res, 400, '复核结论尚未提交');
  const { comment, peakComments = [] } = req.body;
  db.prepare("UPDATE review_orders SET status='退回', submitted=0, updated_at=? WHERE id=?").run(dbm.now(), id);
  addEvent(id, '退回重审', user.username, '复核中', '退回', comment || '');
  const ins = db.prepare('INSERT INTO return_comments(order_id,peak_id,comment,created_by,created_at) VALUES(?,?,?,?,?)');
  for (const pc of peakComments) {
    if (pc.comment && pc.comment.trim()) ins.run(id, pc.peak_id, pc.comment.trim(), user.username, dbm.now());
  }
  json(res, 200, { ok: true });
});

// ---------- 峰表版本对比 ----------
route('GET', '/api/samples/:id/compare', async (req, res, { id }, user, query) => {
  const tables = db.prepare('SELECT * FROM peak_tables WHERE sample_id=? ORDER BY version').all(id);
  if (tables.length < 2) return fail(res, 400, '该样本只有一个峰表版本');
  const from = tables.find((t) => t.version === Number(query.from)) || tables[tables.length - 2];
  const to = tables.find((t) => t.version === Number(query.to)) || tables[tables.length - 1];
  const A = db.prepare('SELECT * FROM peaks WHERE peak_table_id=?').all(from.id);
  const B = db.prepare('SELECT * FROM peaks WHERE peak_table_id=?').all(to.id);
  const TOL = 0.05;
  const used = new Set();
  const added = [], changed = [], removed = [];
  for (const b of B) {
    const a = A.find((x) => !used.has(x.id) && Math.abs(x.mz - b.mz) < TOL);
    if (!a) { added.push(b); continue; }
    used.add(a.id);
    const diffs = [];
    if (Math.abs(a.abundance - b.abundance) / Math.max(a.abundance, 1) > 0.05)
      diffs.push(`丰度 ${a.abundance} → ${b.abundance}`);
    if ((a.name || '') !== (b.name || '')) diffs.push(`峰名 "${a.name || '(空)'}" → "${b.name || '(空)'}"`);
    if (diffs.length) changed.push({ mz: b.mz, diffs });
  }
  for (const a of A) if (!used.has(a.id)) removed.push(a);
  json(res, 200, { from: from.version, to: to.version, added, removed, changed });
});

// ---------- 异常上报 ----------
route('POST', '/api/errors', async (req, res) => {
  const b = req.body;
  const r = db.prepare(`INSERT INTO error_reports(type,message,stack,api,duration,sample_no,order_id,url,context,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(b.type || 'error', b.message || '', b.stack || null, b.api || null, b.duration || null,
      b.sample_no || null, b.order_id || null, b.url || null,
      typeof b.context === 'string' ? b.context : JSON.stringify(b.context || []), dbm.now());
  json(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
});

route('GET', '/api/errors', async (req, res, _p, _u, query) => {
  let sql = 'SELECT * FROM error_reports WHERE 1=1';
  const args = [];
  if (query.api) { sql += ' AND api LIKE ?'; args.push('%' + query.api + '%'); }
  if (query.sample_no) { sql += ' AND sample_no LIKE ?'; args.push('%' + query.sample_no + '%'); }
  if (query.type) { sql += ' AND type=?'; args.push(query.type); }
  sql += ' ORDER BY created_at DESC, id DESC LIMIT 200';
  json(res, 200, { errors: db.prepare(sql).all(...args) });
});

route('GET', '/api/errors/:id', async (req, res, { id }) => {
  const e = db.prepare('SELECT * FROM error_reports WHERE id=?').get(id);
  if (!e) return fail(res, 404, '记录不存在');
  json(res, 200, { error: e });
});

// ---------- 导出 ----------
route('GET', '/api/export/orders/:id.csv', async (req, res, { id }) => {
  const order = db.prepare(`SELECT o.*, s.sample_no, s.name AS sample_name FROM review_orders o
    JOIN samples s ON s.id=o.sample_id WHERE o.id=?`).get(id);
  if (!order) return fail(res, 404, '复核单不存在');
  const peaks = db.prepare('SELECT * FROM peaks WHERE peak_table_id=? ORDER BY mz').all(order.peak_table_id);
  const reviews = Object.fromEntries(db.prepare('SELECT * FROM peak_reviews WHERE order_id=?').all(id).map((r) => [r.peak_id, r]));
  const events = db.prepare('SELECT * FROM order_events WHERE order_id=? ORDER BY created_at,id').all(id);
  const rows = [
    ['复核单号', order.id, '样本号', order.sample_no, '样本名称', order.sample_name],
    ['状态', order.status, '复核结论', order.conclusion || ''],
    [],
    ['m/z', '丰度', '峰名(标注)', '定级', '备注', '可疑原因', '复核人'],
    ...peaks.map((p) => {
      const rv = reviews[p.id] || {};
      return [p.mz, rv.abundance ?? p.abundance, rv.name ?? p.name, rv.grade || '', rv.note || '',
        dbm.evaluatePeak(p, peaks).join(';'), rv.reviewer || ''];
    }),
    [],
    ['流转记录', '操作人', '时间', '说明'],
    ...events.map((e) => [`${e.action}(${e.from_status || '-'}→${e.to_status})`, e.operator, e.created_at, e.comment]),
  ];
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="review-order-${id}.csv"`,
  });
  res.end(toCsv(rows));
});

route('GET', '/api/export/errors.csv', async (req, res) => {
  const errs = db.prepare('SELECT * FROM error_reports ORDER BY created_at DESC LIMIT 500').all();
  const rows = [
    ['时间', '类型', '接口', '样本号', '复核单', '耗时(ms)', '信息'],
    ...errs.map((e) => [e.created_at, e.type, e.api || '', e.sample_no || '', e.order_id || '', e.duration || '', e.message]),
  ];
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="error-reports.csv"',
  });
  res.end(toCsv(rows));
});

// ---------- 测试与上报状态 ----------
route('GET', '/api/test-status', async (req, res) => {
  const reportPath = path.join(__dirname, '..', 'e2e', 'test-results', 'results.json');
  let tests = null;
  if (fs.existsSync(reportPath)) {
    try {
      const r = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      const failures = [];
      const walk = (suites, prefix) => {
        for (const s of suites || []) {
          for (const spec of s.specs || []) {
            if (!spec.ok) failures.push(`${prefix}${s.title} > ${spec.title}`);
          }
          walk(s.suites, `${prefix}${s.title} > `);
        }
      };
      walk(r.suites, '');
      tests = {
        stats: r.stats,
        failures,
        finishedAt: fs.statSync(reportPath).mtime.toISOString(),
      };
    } catch { tests = { error: '报告解析失败' }; }
  }
  const errStats = db.prepare('SELECT type, COUNT(*) c FROM error_reports GROUP BY type').all();
  const recent = db.prepare('SELECT id,type,api,message,duration,created_at FROM error_reports ORDER BY id DESC LIMIT 10').all();
  json(res, 200, { tests, errStats, recent });
});

// ---------- 演示/测试辅助 ----------
route('GET', '/api/slow', async (req, res, _p, _u, query) => {
  const ms = Math.min(Number(query.ms) || 800, 5000);
  setTimeout(() => json(res, 200, { ok: true, ms }), ms);
});
route('GET', '/api/boom', async (req, res) => fail(res, 500, '模拟接口内部错误'));
if (IS_TEST) {
  route('POST', '/api/test/reset', async (req, res) => { dbm.reset(); json(res, 200, { ok: true }); });
}
route('GET', '/api/health', async (req, res) => json(res, 200, { ok: true }));

// ---------- 静态资源 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
function serveStatic(req, res, urlPath) {
  let fp = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (!fp.startsWith(DIST)) return fail(res, 403, 'forbidden');
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
  if (!fs.existsSync(fp)) return fail(res, 404, '前端未构建,请先运行 npm run build');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const urlPath = decodeURIComponent(u.pathname);
  if (!urlPath.startsWith('/api/')) return serveStatic(req, res, urlPath);
  const query = Object.fromEntries(u.searchParams);
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = urlPath.match(r.rx);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    req.body = await readBody(req);
    // 登录/健康/测试钩子外,其余接口要求登录
    const open = ['/api/login', '/api/health', '/api/test/reset'];
    const user = getUser(req, query);
    if (!open.includes(urlPath) && !user) return fail(res, 401, '未登录');
    try {
      return await r.handler(req, res, params, user, query);
    } catch (e) {
      return fail(res, 500, '服务器错误: ' + e.message);
    }
  }
  fail(res, 404, '接口不存在: ' + urlPath);
});

server.listen(PORT, () => {
  console.log(`[server] 代谢组学峰复核平台 API 已启动: http://localhost:${PORT} (TEST=${IS_TEST})`);
});
