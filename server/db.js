// 数据库层:使用 Node 内置 node:sqlite,零外部依赖
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const IS_TEST = process.env.TEST === '1';
const DB_FILE = path.join(__dirname, IS_TEST ? 'data-test.db' : 'data.db');

let db;

const now = () => new Date().toISOString();
const daysAgo = (n, h = 10) => {
  const d = new Date(Date.now() - n * 86400000);
  d.setHours(h, 12, 0, 0);
  return d.toISOString();
};

// ---------- 可疑峰判定规则 ----------
const RULES = {
  MZ_MIN: 60,
  MZ_MAX: 1200,
  NOISE: 500,
  SATURATION: 900000,
  PAIR_TOL: 0.3,
  CONTAM_TOL: 0.5,
};
const CONTAMINANTS = [
  { mz: 149.0233, name: '邻苯二甲酸酐' },
  { mz: 391.2843, name: '塑化剂DEHP' },
  { mz: 445.12, name: '硅氧烷' },
];

function evaluatePeak(peak, all) {
  const reasons = [];
  if (peak.mz < RULES.MZ_MIN || peak.mz > RULES.MZ_MAX) {
    reasons.push(`质荷比 ${peak.mz} 超出常规代谢物范围(${RULES.MZ_MIN}-${RULES.MZ_MAX})`);
  }
  if (peak.abundance < RULES.NOISE) {
    reasons.push(`丰度 ${peak.abundance} 低于噪声阈值(${RULES.NOISE}),疑似噪声峰`);
  }
  if (peak.abundance >= RULES.SATURATION) {
    reasons.push(`丰度 ${peak.abundance} 达到饱和阈值(${RULES.SATURATION}),可能超量程`);
  }
  for (const c of CONTAMINANTS) {
    if (Math.abs(peak.mz - c.mz) < RULES.CONTAM_TOL) {
      reasons.push(`与常见污染物${c.name}(m/z ${c.mz})接近,疑似污染`);
    }
  }
  if (all.some((p) => p.id !== peak.id && Math.abs(p.mz - peak.mz) < RULES.PAIR_TOL)) {
    reasons.push(`与另一峰 m/z 差小于 ${RULES.PAIR_TOL},疑似同位素/加合物峰`);
  }
  return reasons;
}

function schema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT, name TEXT);
    CREATE TABLE IF NOT EXISTS samples(
      id INTEGER PRIMARY KEY, sample_no TEXT UNIQUE, name TEXT, seed INTEGER,
      submitted_by TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS peak_tables(
      id INTEGER PRIMARY KEY, sample_id INTEGER, version INTEGER, created_by TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS peaks(
      id INTEGER PRIMARY KEY, peak_table_id INTEGER, mz REAL, abundance REAL, name TEXT);
    CREATE TABLE IF NOT EXISTS review_orders(
      id INTEGER PRIMARY KEY, sample_id INTEGER, peak_table_id INTEGER,
      status TEXT, submitted INTEGER DEFAULT 0, conclusion TEXT,
      created_by TEXT, assigned_to TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS order_events(
      id INTEGER PRIMARY KEY, order_id INTEGER, action TEXT, operator TEXT,
      from_status TEXT, to_status TEXT, comment TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS peak_reviews(
      id INTEGER PRIMARY KEY, order_id INTEGER, peak_id INTEGER,
      grade TEXT, note TEXT, name TEXT, abundance REAL, reviewer TEXT, updated_at TEXT,
      UNIQUE(order_id, peak_id));
    CREATE TABLE IF NOT EXISTS return_comments(
      id INTEGER PRIMARY KEY, order_id INTEGER, peak_id INTEGER,
      comment TEXT, created_by TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS error_reports(
      id INTEGER PRIMARY KEY, type TEXT, message TEXT, stack TEXT, api TEXT,
      duration INTEGER, sample_no TEXT, order_id INTEGER, url TEXT,
      context TEXT, created_at TEXT);
  `);
}

function seed() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return;

  const insUser = db.prepare('INSERT INTO users(username,password,role,name) VALUES(?,?,?,?)');
  insUser.run('tech01', '123456', 'tech', '王实验');
  insUser.run('reviewer01', '123456', 'reviewer', '李复核');
  insUser.run('boss01', '123456', 'supervisor', '赵主管');

  const insSample = db.prepare(
    'INSERT INTO samples(sample_no,name,seed,submitted_by,created_at) VALUES(?,?,?,?,?)');
  const insTable = db.prepare(
    'INSERT INTO peak_tables(sample_id,version,created_by,created_at) VALUES(?,?,?,?)');
  const insPeak = db.prepare(
    'INSERT INTO peaks(peak_table_id,mz,abundance,name) VALUES(?,?,?,?)');
  const insOrder = db.prepare(
    `INSERT INTO review_orders(sample_id,peak_table_id,status,submitted,conclusion,created_by,assigned_to,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?)`);
  const insEvent = db.prepare(
    `INSERT INTO order_events(order_id,action,operator,from_status,to_status,comment,created_at)
     VALUES(?,?,?,?,?,?,?)`);
  const insRC = db.prepare(
    'INSERT INTO return_comments(order_id,peak_id,comment,created_by,created_at) VALUES(?,?,?,?,?)');

  const samples = [
    ['S20261201-001', '血浆样本A', 101],
    ['S20261201-002', '尿液样本B', 102],
    ['S20261202-003', '肝组织样本C', 103],
    ['S20261202-004', '血浆样本D', 104],
  ];
  // 每个样本两个峰表版本:v1(上一版) 与 v2(当前版),差异用于版本对比演示
  const peakSets = {
    1: {
      v2: [
        [166.0628, 452000, '苯丙氨酸'], [195.0877, 128000, '咖啡因'],
        [391.2843, 68000, ''], [760.585, 965000, 'PC(34:1)'],
        [55.318, 8200, ''], [204.0855, 34000, '乙酰肉碱'],
        [204.322, 15000, ''], [118.0865, 420, ''],
        [180.0634, 210000, '葡萄糖'], [1305.552, 45000, ''],
      ],
      v1: [
        [166.0628, 448000, 'Phe'], [195.0877, 126500, '咖啡因'],
        [391.2843, 52000, ''], [760.585, 958000, 'PC(34:1)'],
        [55.318, 7900, ''], [204.0855, 33500, '乙酰肉碱'],
        [204.322, 14800, ''], [118.0865, 430, ''],
        [500.121, 9000, ''], [1305.552, 44000, ''],
      ],
    },
    2: {
      v2: [
        [132.1019, 88000, '亮氨酸'], [149.0233, 33000, ''],
        [175.1195, 56000, '精氨酸'], [445.12, 27000, ''],
        [90.055, 310, ''], [612.3, 120000, ''],
      ],
      v1: [
        [132.1019, 86000, '亮氨酸'], [149.0233, 21000, ''],
        [175.1195, 55000, '精氨酸'], [445.12, 26000, ''],
        [90.055, 320, ''],
      ],
    },
    3: {
      v2: [
        [203.0526, 74000, ''], [524.3711, 945000, 'LPC(18:0)'],
        [308.0911, 61000, '谷胱甘肽'], [1250.8, 15000, ''],
        [348.0704, 25000, ''],
      ],
      v1: [
        [203.0526, 72000, ''], [524.3711, 930000, 'LPC(18:0)'],
        [308.0911, 60000, '谷胱甘肽'], [1250.8, 14500, ''],
      ],
    },
    4: {
      v2: [
        [166.0628, 310000, '苯丙氨酸'], [391.2843, 45000, ''],
        [800.6, 920000, ''], [70.2, 5000, ''],
      ],
      v1: [
        [166.0628, 305000, '苯丙氨酸'], [391.2843, 40000, ''],
        [800.6, 910000, ''], [70.2, 4800, ''], [233.15, 7000, ''],
      ],
    },
  };

  const sampleIds = [];
  for (const [no, name, seedV] of samples) {
    const r = insSample.run(no, name, seedV, 'tech01', daysAgo(3));
    sampleIds.push(Number(r.lastInsertRowid));
  }
  const tableIds = {}; // sampleId -> {v1, v2}
  sampleIds.forEach((sid, i) => {
    const t1 = Number(insTable.run(sid, 1, 'tech01', daysAgo(2)).lastInsertRowid);
    const t2 = Number(insTable.run(sid, 2, 'tech01', daysAgo(1)).lastInsertRowid);
    tableIds[sid] = { v1: t1, v2: t2 };
    for (const [mz, ab, nm] of peakSets[i + 1].v1) insPeak.run(t1, mz, ab, nm);
    for (const [mz, ab, nm] of peakSets[i + 1].v2) insPeak.run(t2, mz, ab, nm);
  });

  // 复核单:覆盖 待复核 / 复核中 / 退回 三种初始状态
  const o1 = Number(insOrder.run(sampleIds[0], tableIds[sampleIds[0]].v2, '待复核', 0, null, 'tech01', null, daysAgo(1), daysAgo(1)).lastInsertRowid);
  insEvent.run(o1, '创建复核单', 'tech01', null, '待复核', '实验员提交样本谱图与峰表', daysAgo(1));
  const o2 = Number(insOrder.run(sampleIds[1], tableIds[sampleIds[1]].v2, '待复核', 0, null, 'tech01', null, daysAgo(1), daysAgo(1)).lastInsertRowid);
  insEvent.run(o2, '创建复核单', 'tech01', null, '待复核', '实验员提交样本谱图与峰表', daysAgo(1));
  const o3 = Number(insOrder.run(sampleIds[2], tableIds[sampleIds[2]].v2, '复核中', 0, null, 'tech01', 'reviewer01', daysAgo(2), daysAgo(1, 15)).lastInsertRowid);
  insEvent.run(o3, '创建复核单', 'tech01', null, '待复核', '实验员提交样本谱图与峰表', daysAgo(2));
  insEvent.run(o3, '领取复核单', 'reviewer01', '待复核', '复核中', '', daysAgo(1, 15));
  const o4 = Number(insOrder.run(sampleIds[3], tableIds[sampleIds[3]].v2, '退回', 0, null, 'tech01', 'reviewer01', daysAgo(3), daysAgo(1, 16)).lastInsertRowid);
  insEvent.run(o4, '创建复核单', 'tech01', null, '待复核', '实验员提交样本谱图与峰表', daysAgo(3));
  insEvent.run(o4, '领取复核单', 'reviewer01', '待复核', '复核中', '', daysAgo(2, 14));
  insEvent.run(o4, '提交复核结论', 'reviewer01', '复核中', '复核中', '初步结论:存在污染峰', daysAgo(2, 16));
  insEvent.run(o4, '退回重审', 'boss01', '复核中', '退回', '污染峰判定依据不足,请复核', daysAgo(1, 16));
  const peak391 = db.prepare(
    `SELECT p.id FROM peaks p JOIN peak_tables t ON p.peak_table_id=t.id
     WHERE t.id=? AND p.mz=391.2843`).get(tableIds[sampleIds[3]].v2);
  insRC.run(o4, peak391.id, '该峰与DEHP接近,请补充定性依据再定级', 'boss01', daysAgo(1, 16));

  // 预置两条异常上报,便于异常回溯页演示
  const insErr = db.prepare(
    `INSERT INTO error_reports(type,message,stack,api,duration,sample_no,order_id,url,context,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`);
  insErr.run('slow_api', '慢接口 /api/orders/3/spectra 耗时1240ms', null,
    '/api/orders/3/spectra', 1240, 'S20261202-003', o3, '/workbench/3',
    JSON.stringify([{ t: '10:01:02', kind: 'click', detail: '打开复核单' }]), daysAgo(1, 11));
  insErr.run('error', "Cannot read properties of undefined (reading 'mz')",
    'TypeError: ...at SpectrumCanvas.render', null, null, 'S20261201-001', o1, '/workbench/1',
    JSON.stringify([
      { t: '09:32:10', kind: 'click', detail: '领取复核单' },
      { t: '09:32:15', kind: 'peak-edit', detail: '修改峰 m/z 391.2843 的峰名' },
    ]), daysAgo(1, 9));
}

function open() {
  if (IS_TEST && fs.existsSync(DB_FILE)) fs.unlinkSync(DB_FILE);
  db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode=WAL;');
  schema();
  seed();
  return db;
}

function reset() {
  db.exec(`DELETE FROM error_reports; DELETE FROM return_comments; DELETE FROM peak_reviews;
           DELETE FROM order_events; DELETE FROM review_orders; DELETE FROM peaks;
           DELETE FROM peak_tables; DELETE FROM samples; DELETE FROM users;`);
  seed();
}

module.exports = { open, reset, get: () => db, evaluatePeak, RULES, now };
