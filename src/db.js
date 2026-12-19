'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const { hashPassword, uid, todayStr } = require('./util');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'smartviso.db');

let db = null;

function initDB() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  createSchema();
  ensureExtras();
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (cnt === 0) seed();
  else if (db.prepare('SELECT COUNT(*) AS c FROM ai_scans').get().c === 0) seedAiFixture();
  ensureSystemAdmin();
  return db;
}

// 系统管理员账号：system / 123456（已有库也会自动补建）
function ensureSystemAdmin() {
  try {
    const exist = db.prepare("SELECT id FROM users WHERE username = 'system' OR role = 'sysadmin'").get();
    if (!exist) {
      db.prepare(`INSERT INTO users (uid, username, password_hash, name, role, phone, school_id, avatar_hue, created_at)
        VALUES (?, 'system', ?, '系统管理员', 'sysadmin', '13800000000', 1, 210, ?)`)
        .run('Y' + uid(''), hashPassword('123456'), todayStr());
    }
  } catch (e) { console.error('[ensureSystemAdmin]', e.message); }
}

// 增量表默认数据（banners / card_templates）—— 已有数据库也会执行
function ensureExtras() {
  try {
    if (db.prepare('SELECT COUNT(*) c FROM banners').get().c === 0) {
      const ins = db.prepare('INSERT INTO banners (title, image, sort, created_at) VALUES (?, ?, ?, ?)');
      ['教学节宣传', 'AI 批改推广', '家校共育'].forEach((t, i) => ins.run(t, '', i + 1, todayStr()));
    }
    if (db.prepare('SELECT COUNT(*) c FROM card_templates').get().c === 0) {
      const ins = db.prepare('INSERT INTO card_templates (name, description, size, color, icon) VALUES (?, ?, ?, ?, ?)');
      [
        ['语文答题卡', '作文格 + 默写 + 阅读理解', 'A4', '#f59e0b', 'fa-book-open'],
        ['数学答题卡', '选择 + 填空 + 解答题', 'A4', '#667eea', 'fa-square-root-variable'],
        ['英语答题卡', '听力 + 单选 + 完形 + 作文', 'A4', '#10b981', 'fa-language'],
        ['物理答题卡', '选择 + 作图 + 计算', 'A4', '#8b5cf6', 'fa-atom'],
        ['化学答题卡', '选择 + 填空 + 推断', 'A4', '#06b6d4', 'fa-flask'],
        ['通用答题卡', '可自定义题号与分值', 'A3', '#64748b', 'fa-table-cells'],
      ].forEach((c) => ins.run(c[0], c[1], c[2], c[3], c[4]));
    }
  } catch (e) { console.error('[ensureExtras]', e.message); }
}

// 把真实 DeepSeek 视觉分析结果（src/ai-seed-data.json）写入 AI 作业分析种子
function seedAiFixture() {
  try {
    const p = path.join(__dirname, 'ai-seed-data.json');
    if (!fs.existsSync(p)) return;
    const fx = JSON.parse(fs.readFileSync(p, 'utf8'));
    const teacher = db.prepare("SELECT id FROM users WHERE role='teacher' ORDER BY id LIMIT 1").get();
    const subj = db.prepare('SELECT id FROM subjects WHERE name = ?').get(fx.subject_name || '数学');
    const tid = teacher ? teacher.id : 1;
    const now = fx.created_at || todayStr();
    const scanId = db.prepare('INSERT INTO ai_scans (teacher_id, title, subject_id, class_id, status, image_count, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(tid, fx.title || 'AI 作业分析', subj ? subj.id : 2, 3, 'done', fx.items.length, fx.model || 'deepseek-flash', now).lastInsertRowid;
    const insItem = db.prepare(`INSERT INTO ai_scan_items
      (scan_id, teacher_id, image_path, student_name, score, total, correct_count, wrong_count, summary, model, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insQ = db.prepare(`INSERT INTO ai_scan_questions
      (item_id, scan_id, no, expression, student_answer, correct_answer, is_correct, analysis)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const it of fx.items) {
      const itemId = insItem.run(scanId, tid, it.image_path, it.student_name, it.score, it.total, it.correct_count, it.wrong_count,
        it.summary || '', it.model || 'deepseek-flash', JSON.stringify(it), now).lastInsertRowid;
      for (const q of it.problems) {
        insQ.run(itemId, scanId, q.no, q.expression, q.student_answer, q.correct_answer, q.is_correct ? 1 : 0, q.analysis || '');
      }
    }
    return scanId;
  } catch (e) {
    console.error('[seedAiFixture]', e.message);
    return null;
  }
}

function createSchema() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS schools (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT
  );
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    grade TEXT
  );
  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#667eea'
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    phone TEXT,
    subject_id INTEGER,
    class_id INTEGER,
    school_id INTEGER,
    student_no TEXT,
    avatar_hue INTEGER DEFAULT 220,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS parent_children (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS homework (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    class_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    deadline TEXT,
    total_score REAL DEFAULT 100,
    type TEXT DEFAULT 'online',
    status TEXT DEFAULT 'published',
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    idx INTEGER NOT NULL,
    type TEXT NOT NULL,
    content TEXT NOT NULL,
    options TEXT,
    answer TEXT,
    score REAL DEFAULT 5,
    analysis TEXT,
    solution TEXT
  );
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    score REAL DEFAULT 0,
    submitted_at TEXT,
    source TEXT DEFAULT 'online',
    image_path TEXT
  );
  CREATE TABLE IF NOT EXISTS submission_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    answer TEXT,
    correct INTEGER DEFAULT 0,
    score REAL DEFAULT 0,
    recognized_answer TEXT
  );
  CREATE TABLE IF NOT EXISTS scan_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    subject_id INTEGER,
    class_id INTEGER,
    homework_id INTEGER,
    status TEXT DEFAULT 'grading',
    image_count INTEGER DEFAULT 0,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS wrong_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    subject_id INTEGER,
    source TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    subject_id INTEGER,
    class_id INTEGER,
    type TEXT DEFAULT 'ai',
    status TEXT DEFAULT 'pending',
    total INTEGER DEFAULT 0,
    graded INTEGER DEFAULT 0,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS exam_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    exam_name TEXT,
    score REAL DEFAULT 0,
    total REAL DEFAULT 100,
    exam_date TEXT
  );
  CREATE TABLE IF NOT EXISTS essays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    class_id INTEGER,
    subject_id INTEGER,
    status TEXT DEFAULT 'pending',
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS essay_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    essay_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    content TEXT,
    score REAL DEFAULT 0,
    total REAL DEFAULT 100,
    comment TEXT,
    status TEXT DEFAULT 'graded'
  );
  CREATE TABLE IF NOT EXISTS video_courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id INTEGER,
    title TEXT NOT NULL,
    cover TEXT,
    duration TEXT,
    plays INTEGER DEFAULT 0,
    hot INTEGER DEFAULT 0,
    teacher TEXT
  );
  CREATE TABLE IF NOT EXISTS reading_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    date TEXT,
    words INTEGER DEFAULT 0,
    minutes INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    expires_at TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  -- AI 真实作业分析（DeepSeek 视觉模型）：一次上传 = 一个 scan，一张照片 = 一个 item
  CREATE TABLE IF NOT EXISTS ai_scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    title TEXT,
    subject_id INTEGER,
    class_id INTEGER,
    status TEXT DEFAULT 'done',
    image_count INTEGER DEFAULT 0,
    model TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS ai_scan_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL,
    teacher_id INTEGER,
    image_path TEXT,
    student_name TEXT,
    score REAL DEFAULT 0,
    total REAL DEFAULT 100,
    correct_count INTEGER DEFAULT 0,
    wrong_count INTEGER DEFAULT 0,
    summary TEXT,
    model TEXT,
    raw_json TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS ai_scan_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    scan_id INTEGER NOT NULL,
    no INTEGER,
    expression TEXT,
    student_answer TEXT,
    correct_answer TEXT,
    is_correct INTEGER DEFAULT 0,
    analysis TEXT
  );
  -- 教师 AI 作业分析后台队列：上传的图片逐张排队，由服务端后台任务串行分析（切换页面不会中断）
  CREATE TABLE IF NOT EXISTS ai_scan_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id INTEGER NOT NULL,
    teacher_id INTEGER NOT NULL,
    filename TEXT,
    image_path TEXT,
    status TEXT DEFAULT 'pending',
    error TEXT,
    item_id INTEGER,
    created_at TEXT,
    updated_at TEXT
  );
  -- 家长端自主作业分析（无需老师布置）：每次上传一份作业照片的分析记录
  CREATE TABLE IF NOT EXISTS parent_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NOT NULL,
    student_id INTEGER,
    title TEXT,
    image_path TEXT,
    student_name TEXT,
    subject TEXT,
    score REAL DEFAULT 0,
    total REAL DEFAULT 100,
    correct_count INTEGER DEFAULT 0,
    wrong_count INTEGER DEFAULT 0,
    summary TEXT,
    knowledge_points TEXT,
    model TEXT,
    raw_json TEXT,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS parent_analysis_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    analysis_id INTEGER NOT NULL,
    no INTEGER,
    content TEXT,
    student_answer TEXT,
    correct_answer TEXT,
    is_correct INTEGER DEFAULT 0,
    analysis TEXT
  );
  -- 教师日程（工作台日历）
  CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    time TEXT,
    title TEXT NOT NULL,
    note TEXT,
    created_at TEXT
  );
  -- AI 助手对话
  CREATE TABLE IF NOT EXISTS ai_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    title TEXT,
    created_at TEXT,
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS ai_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT,
    created_at TEXT
  );
  -- 管理端 Banner / 教师答题卡模板 / 协作群成员
  CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    image TEXT,
    sort INTEGER DEFAULT 0,
    created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS card_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    description TEXT,
    size TEXT,
    color TEXT,
    icon TEXT
  );
  CREATE TABLE IF NOT EXISTS group_members (
    teacher_id INTEGER NOT NULL,
    group_key TEXT NOT NULL,
    joined_at TEXT,
    PRIMARY KEY (teacher_id, group_key)
  );
  -- 家长端 AI 助手对话
  CREATE TABLE IF NOT EXISTS parent_ai_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER NOT NULL,
    title TEXT,
    created_at TEXT,
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS parent_ai_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT,
    created_at TEXT
  );
  `);

  // 轻量迁移：给已存在的旧库补列（不改动历史数据）
  const ensureCol = (table, col, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  ensureCol('homework', 'paper_image', 'TEXT'); // 教师上传的试卷/练习题原图（图片作业）
  ensureCol('homework', 'kind', 'TEXT'); // 作业类型（日常作业 / 口算练习 / 单元测试 ...）
  ensureCol('homework', 'answer_image', 'TEXT'); // 教师上传的标准答案原图
  ensureCol('schools', 'balance', 'REAL DEFAULT 1000'); // 学校费用余额（系统管理员管理）
  ensureCol('schools', 'status', "TEXT DEFAULT 'active'"); // active / suspended
  ensureCol('schools', 'contact', 'TEXT'); // 联系人 / 联系方式
  ensureCol('ai_scans', 'total_files', 'INTEGER DEFAULT 0'); // 本次分析上传的图片总数（进度）
  ensureCol('ai_scans', 'processed_count', 'INTEGER DEFAULT 0'); // 已分析完成的图片数
  ensureCol('ai_scans', 'updated_at', 'TEXT'); // 最近一次进度更新时间
  ensureCol('ai_scan_questions', 'question_type', 'TEXT'); // 题型（填空/选择/默写/阅读/简答/计算 …）
  ensureCol('ai_scan_questions', 'steps', 'TEXT'); // 解题步骤（JSON 数组）
  ensureCol('ai_scan_questions', 'diagram', 'TEXT'); // AI 生成的图形 / 辅助线 SVG
  ensureCol('parent_analysis_questions', 'question_type', 'TEXT');
  ensureCol('parent_analysis_questions', 'steps', 'TEXT');
  ensureCol('parent_analysis_questions', 'diagram', 'TEXT');
}

function seed() {
  const now = todayStr();
  const insSchool = db.prepare('INSERT INTO schools (name, code) VALUES (?, ?)');
  insSchool.run('临港慧批示范中学', 'SV-SCH-0001');
  const schoolId = 1;

  const insClass = db.prepare('INSERT INTO classes (school_id, name, grade) VALUES (?, ?, ?)');
  insClass.run(schoolId, '七年级(1)班', '七年级');
  insClass.run(schoolId, '七年级(2)班', '七年级');
  insClass.run(schoolId, '七年级(3)班', '七年级');
  insClass.run(schoolId, '八年级(1)班', '八年级');

  const subj = [
    ['语文', '#f59e0b'], ['数学', '#667eea'], ['英语', '#10b981'],
    ['物理', '#8b5cf6'], ['化学', '#06b6d4'],
  ];
  const insSubj = db.prepare('INSERT INTO subjects (name, color) VALUES (?, ?)');
  for (const s of subj) insSubj.run(s[0], s[1]);

  const insUser = db.prepare(`INSERT INTO users
    (uid, username, password_hash, name, role, phone, subject_id, class_id, school_id, student_no, avatar_hue, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const add = (u) => insUser.run(u.uid, u.username, hashPassword(u.pw || '123456'), u.name, u.role,
    u.phone || null, u.subject_id || null, u.class_id || null, u.school_id || schoolId,
    u.student_no || null, u.avatar_hue || 220, now);

  // ---- 教师 ----
  add({ uid: 'T' + uid(''), username: 'teacher', name: '李建国', role: 'teacher', phone: '13800000001', subject_id: 2, avatar_hue: 222 });
  add({ uid: 'T' + uid(''), username: 'wangfang', name: '王芳', role: 'teacher', phone: '13800000002', subject_id: 1, avatar_hue: 340 });
  add({ uid: 'T' + uid(''), username: 'zhangwei', name: '张伟', role: 'teacher', phone: '13800000003', subject_id: 3, avatar_hue: 160 });
  add({ uid: 'T' + uid(''), username: 'liuyang', name: '刘洋', role: 'teacher', phone: '13800000004', subject_id: 4, avatar_hue: 260 });

  // ---- 管理员 ----
  add({ uid: 'A' + uid(''), username: 'admin', name: '系统管理员', role: 'admin', phone: '13800000000', avatar_hue: 210 });

  // ---- 学生 ----
  const studentDefs = [
    ['陈小明', '20260101', 1], ['林小雨', '20260102', 1], ['黄梓涵', '20260103', 1],
    ['吴思远', '20260104', 1], ['郑一诺', '20260105', 1],
    ['孙悦', '20260106', 2], ['周杰', '20260107', 2], ['马天宇', '20260108', 2], ['徐子轩', '20260109', 2],
    ['张伟杰', '20260110', 3], ['李思远', '20260111', 3], ['王紫萱', '20260112', 3],
    ['赵子墨', '20260113', 3], ['钱多多', '20260114', 3], ['冯思语', '20260115', 3],
    ['蒋梦瑶', '20260116', 4], ['沈俊熙', '20260117', 4], ['韩雪儿', '20260118', 4], ['杨帆', '20260119', 4],
  ];
  const studentIds = {};
  studentDefs.forEach((d, i) => {
    const uname = i === 9 ? 'student' : ('s' + (i + 1));
    const info = add({ uid: 'S' + uid(''), username: uname, name: d[0], role: 'student',
      phone: '139' + String(10000000 + i * 137), class_id: d[2], student_no: d[1],
      avatar_hue: (i * 37) % 360 });
    studentIds[d[0]] = Number(info.lastInsertRowid);
  });

  // ---- 家长 ----
  add({ uid: 'P' + uid(''), username: 'parent', name: '张建国', role: 'parent', phone: '13700000001', avatar_hue: 40 });
  const parentRow = db.prepare('SELECT id FROM users WHERE username = ?').get('parent');
  const insPC = db.prepare('INSERT INTO parent_children (parent_id, student_id) VALUES (?, ?)');
  insPC.run(parentRow.id, studentIds['张伟杰']);

  // ---- 作业 + 题目 ----
  const insHw = db.prepare(`INSERT INTO homework (teacher_id, subject_id, class_id, title, deadline, total_score, type, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insQ = db.prepare(`INSERT INTO questions (homework_id, idx, type, content, options, answer, score, analysis, solution)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const teacherMath = db.prepare('SELECT id FROM users WHERE username = ?').get('teacher').id;
  const teacherChn = db.prepare('SELECT id FROM users WHERE username = ?').get('wangfang').id;
  const teacherEng = db.prepare('SELECT id FROM users WHERE username = ?').get('zhangwei').id;

  const hw1 = insHw.run(teacherMath, 2, 3, '有理数运算练习', now + 'T20:00:00', 30, 'online', 'published', now).lastInsertRowid;
  const qs1 = [
    ['choice', '计算：-3 + 5 = ？', JSON.stringify(['A. -8', 'B. -2', 'C. 2', 'D. 8']), 'C', 5, '异号两数相加，取绝对值较大数的符号，并用较大绝对值减去较小绝对值。', '步骤1：|-3|=3，|5|=5；步骤2：异号相加，取较大绝对值（5）的符号为正；步骤3：5-3=2。故答案 C. 2。'],
    ['choice', '计算：(-2) × 3 的结果是？', JSON.stringify(['A. 6', 'B. -6', 'C. -5', 'D. 5']), 'B', 5, '异号两数相乘，积为负数。', '步骤1：先算绝对值 2×3=6；步骤2：两数异号，积为负；步骤3：结果为 -6。故答案 B。'],
    ['fill', '|-5| 的相反数是 ____', null, '-5', 5, '|-5| = 5，5 的相反数是 -5。', '步骤1：|-5|=5；步骤2：5 的相反数是 -5。故填 -5。'],
    ['judge', '判断：互为相反数的两个数之和为 0。', JSON.stringify(['正确', '错误']), '正确', 5, '相反数定义为和为 0 的两个数。', '互为相反数的两数 a 与 -a，a+(-a)=0，命题正确。'],
    ['short', '计算：(-12) + 7 - (-5)', null, '0', 10, '(-12)+7=-5，-5-(-5)=-5+5=0。', '步骤1：(-12)+7=-5；步骤2：-5-(-5)=-5+5=0。故答案为 0。'],
  ];
  qs1.forEach((q, i) => insQ.run(hw1, i + 1, q[0], q[1], q[2], q[3], q[4], q[5], q[6]));

  const hw2 = insHw.run(teacherChn, 1, 3, '古诗词默写《观沧海》', now + 'T21:00:00', 35, 'online', 'published', now).lastInsertRowid;
  const qs2 = [
    ['fill', '"东临碣石，以观沧海。水何澹澹，____。"', null, '山岛竦峙', 10, '曹操《观沧海》', '此句写沧海之景，水波荡漾，山岛耸立。'],
    ['fill', '"日月之行，若出其中；____，若出其里。"', null, '星汉灿烂', 10, '曹操《观沧海》', '用日月星辰之运行，衬托大海的浩瀚。'],
    ['short', '请简要赏析"水何澹澹，山岛竦峙"一句的妙处。', null, '示例：动静结合', 15, '从炼字与画面角度分析。', '步骤1：点明手法（动静结合/视听结合）；步骤2：分析"澹澹"写水波动态，"竦峙"写山岛静态；步骤3：写出画面感与情感。'],
  ];
  qs2.forEach((q, i) => insQ.run(hw2, i + 1, q[0], q[1], q[2], q[3], q[4], q[5], q[6]));

  const hw3 = insHw.run(teacherEng, 3, 3, 'Unit 3 词汇巩固练习', now + 'T22:00:00', 15, 'online', 'published', now).lastInsertRowid;
  const qs3 = [
    ['choice', '— What\'s this? — It\'s ____ orange.', JSON.stringify(['A. a', 'B. an', 'C. the', 'D. /']), 'B', 5, 'orange 以元音音素开头，用 an。', 'orange 以元音音素 /ɒ/ 开头，不定冠词用 an。'],
    ['fill', '"I ____ a student." (be 动词)', null, 'am', 5, '主语 I 用 am。', 'be 动词随主语变化：I 用 am。'],
    ['short', '用英语写出：早上好。', null, 'Good morning', 5, '问候语。', '英语问候语：Good morning。'],
  ];
  qs3.forEach((q, i) => insQ.run(hw3, i + 1, q[0], q[1], q[2], q[3], q[4], q[5], q[6]));

  // 新增待完成作业（演示学生张伟杰未提交，用于体验「开始作答 + AI 批改」闭环）
  const hw4 = insHw.run(teacherMath, 2, 3, '一元一次方程练习', now + 'T23:00:00', 25, 'online', 'published', now).lastInsertRowid;
  const qs4 = [
    ['choice', '解方程 2x + 3 = 7，x 的值为？', JSON.stringify(['A. 1', 'B. 2', 'C. 3', 'D. 4']), 'B', 5, '2x = 4，故 x = 2。', '步骤1：两边同时减 3，得 2x=4；步骤2：两边同时除以 2，得 x=2。故答案 B。'],
    ['judge', '判断：方程 3x = 12 的解是 x = 4。', JSON.stringify(['正确', '错误']), '正确', 5, '两边同除以 3，得 x = 4。', '3x=12，两边同除以 3，得 x=4，命题正确。'],
    ['fill', '方程 x - 5 = 0 的解是 x = ____', null, '5', 5, '移项得 x = 5。', 'x-5=0，移项得 x=5。'],
    ['short', '解方程：5x - 2 = 3x + 6', null, 'x=4', 10, '移项合并同类项：2x = 8，x = 4。', '步骤1：移项 5x-3x=6+2；步骤2：合并同类项 2x=8；步骤3：两边同除以 2，得 x=4。'],
  ];
  qs4.forEach((q, i) => insQ.run(hw4, i + 1, q[0], q[1], q[2], q[3], q[4], q[5], q[6]));

  // ---- 批改任务 ----
  const insTask = db.prepare(`INSERT INTO tasks (teacher_id, title, subject_id, class_id, type, status, total, graded, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insTask.run(teacherMath, '第三单元数学测验', 2, 3, 'ai', 'done', 45, 45, '2026-05-18');
  insTask.run(teacherMath, '期中数学模拟考试', 2, 3, 'ai', 'done', 45, 45, '2026-05-10');
  insTask.run(teacherChn, '语文单元作文', 1, 3, 'essay', 'done', 45, 45, '2026-05-12');
  insTask.run(teacherEng, '英语随堂小测', 3, 3, 'ai', 'pending', 45, 0, '2026-06-02');
  insTask.run(teacherMath, '物理实验报告', 2, 3, 'ai', 'grading', 45, 18, '2026-06-01');
  insTask.run(teacherMath, '七年级(1)班周测', 2, 1, 'ai', 'done', 41, 41, '2026-05-25');
  insTask.run(teacherMath, '七年级(2)班周测', 2, 2, 'ai', 'done', 42, 42, '2026-05-26');

  // ---- 作业提交 + 逐题作答（教师端/学生端各页有数据，且逐题答案一致）----
  const insSub = db.prepare(`INSERT INTO submissions (homework_id, student_id, status, score, submitted_at)
    VALUES (?, ?, ?, ?, ?)`);
  const insSA = db.prepare(`INSERT INTO submission_answers (submission_id, question_id, answer, correct, score)
    VALUES (?, ?, ?, ?, ?)`);
  const insWrong = db.prepare(`INSERT INTO wrong_questions (student_id, question_id, subject_id, source, created_at)
    VALUES (?, ?, ?, ?, ?)`);
  const hw1qs = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw1);
  const hw2qs = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw2);
  const hw3qs = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw3);

  function seedGradedSubmission(hwId, hwQuestions, subjectId, source, studentName, wrongIdx, submittedAt) {
    const sid = studentIds[studentName];
    let score = 0;
    const subId = insSub.run(hwId, sid, 'graded', 0, submittedAt).lastInsertRowid;
    hwQuestions.forEach((q, i) => {
      const wrong = wrongIdx.includes(i);
      const ans = wrong ? '（错误作答）' : q.answer;
      const got = wrong ? 0 : q.score;
      score += got;
      insSA.run(subId, q.id, ans, wrong ? 0 : 1, got);
      if (wrong) insWrong.run(sid, q.id, subjectId, source, submittedAt.slice(0, 10));
    });
    db.prepare('UPDATE submissions SET score = ? WHERE id = ?').run(score, subId);
    return subId;
  }

  const class3 = ['张伟杰', '李思远', '王紫萱', '赵子墨', '钱多多', '冯思语'];
  const hw1Wrong = { '张伟杰': [1], '李思远': [4], '王紫萱': [], '赵子墨': [0], '钱多多': [2, 3], '冯思语': [1] };
  class3.forEach((n, i) => {
    const submittedAt = `2026-06-0${9 - i} ${18 - i}:0${i}:00`;
    if (i < 4) seedGradedSubmission(hw1, hw1qs, 2, '有理数运算练习', n, hw1Wrong[n] || [], submittedAt);
    else insSub.run(hw1, studentIds[n], 'pending', 0, submittedAt);
  });
  seedGradedSubmission(hw2, hw2qs, 1, '古诗词默写《观沧海》', '张伟杰', [2], '2026-06-08 19:20:00');
  insSub.run(hw2, studentIds['李思远'], 'pending', 0, '2026-06-08 20:05:00');
  seedGradedSubmission(hw3, hw3qs, 3, 'Unit 3 词汇巩固练习', '张伟杰', [0], '2026-06-07 18:30:00');

  // ---- 扫描批改（拍照识别自动批改：含原卷图片 + 逐题识别结果 + 智能判分）----
  const { recognizeSheet } = require('./ocr');
  const { gradeObjective, gradeShort } = require('./ai');
  const scanInsTask = db.prepare('INSERT INTO scan_tasks (teacher_id, title, subject_id, class_id, homework_id, status, image_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const scanTaskId = scanInsTask.run(teacherMath, '第三单元数学测验（扫描批改）', 2, 3, hw1, 'done', 6, '2026-05-18').lastInsertRowid;
  const scanSub = db.prepare('INSERT INTO submissions (homework_id, student_id, status, score, submitted_at, source, image_path) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const scanAns = db.prepare('INSERT INTO submission_answers (submission_id, question_id, answer, correct, score, recognized_answer) VALUES (?, ?, ?, ?, ?, ?)');
  const scanStudents = db.prepare("SELECT * FROM users WHERE role = 'student' AND class_id = 3 ORDER BY student_no").all();
  for (const s of scanStudents) {
    const ability = 0.55 + (s.id % 5) * 0.07; // 0.55 ~ 0.83，模拟不同学生水平
    const recognized = recognizeSheet(hw1qs, s.id, ability);
    const img = `/images/scan/${s.student_no || s.id}.png`;
    const subId = scanSub.run(hw1, s.id, 'graded', 0, '2026-05-18 15:30:00', 'scan', img).lastInsertRowid;
    let total = 0;
    for (const q of hw1qs) {
      const rec = recognized.find((r) => r.question_id === q.id);
      const ua = rec ? rec.answer : '';
      const g = q.type === 'short' ? gradeShort(q, ua) : gradeObjective(q, ua);
      total += g.score;
      scanAns.run(subId, q.id, ua, g.correct, g.score, ua);
    }
    db.prepare('UPDATE submissions SET score = ? WHERE id = ?').run(total, subId);
  }

  // ---- 成绩记录（张伟杰为主，覆盖多个科目与日期）----
  const insExam = db.prepare(`INSERT INTO exam_records (student_id, subject_id, exam_name, score, total, exam_date)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const zhangId = studentIds['张伟杰'];
  const mathTrend = [[72, '2026-03-15'], [78, '2026-04-02'], [81, '2026-04-20'], [85, '2026-05-06'], [87, '2026-05-18']];
  mathTrend.forEach((r, i) => insExam.run(zhangId, 2, '数学单元测验', r[0], 100, r[1]));
  insExam.run(zhangId, 1, '语文期中考试', 82, 100, '2026-05-08');
  insExam.run(zhangId, 3, '英语单元测验', 91, 100, '2026-05-12');
  insExam.run(zhangId, 4, '物理随堂检测', 78, 100, '2026-05-15');
  insExam.run(zhangId, 2, '期中数学模拟考试', 89, 100, '2026-05-10');
  // 其他学生少量成绩
  const otherStudents = Object.values(studentIds).filter((id) => id !== zhangId);
  otherStudents.slice(0, 8).forEach((sid, i) => {
    insExam.run(sid, 2, '数学单元测验', 60 + ((i * 13) % 38), 100, '2026-05-18');
    insExam.run(sid, 1, '语文期中考试', 65 + ((i * 11) % 30), 100, '2026-05-08');
  });

  // ---- 作文 ----
  const insEssay = db.prepare(`INSERT INTO essays (teacher_id, title, class_id, subject_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const e1 = insEssay.run(teacherChn, '我的老师', 3, 1, 'done', '2026-05-12').lastInsertRowid;
  const insEssaySub = db.prepare(`INSERT INTO essay_submissions (essay_id, student_id, content, score, total, comment, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  insEssaySub.run(e1, zhangId,
    '我的数学老师李老师是一位认真负责的好老师。他上课总是把复杂的题目讲得浅显易懂，课后还会耐心地给我们答疑。记得有一次我有一道题不会做，李老师利用午休时间给我讲解，直到我完全弄懂为止。我非常感激李老师，他不仅是我的老师，更是我成长路上的引路人。',
    88, 100, '立意明确，情感真挚，细节描写生动。建议在结尾处进一步升华主题，可结合具体事例多写一两句内心感受。', 'graded');
  insEssaySub.run(e1, studentIds['李思远'],
    '我的语文老师王老师温柔又有耐心，她教会了我们很多做人的道理。',
    78, 100, '感情真实，但内容较为单薄，建议增加具体事例与细节描写。', 'graded');

  // ---- 视频课程 ----
  const insVideo = db.prepare(`INSERT INTO video_courses (subject_id, title, cover, duration, plays, hot, teacher)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const vids = [
    [2, '有理数运算精讲', '/images/features/1.jpg', '28:15', 2381, 1, '李建国'],
    [2, '一元一次方程入门', '/images/features/1.jpg', '32:40', 1892, 1, '李建国'],
    [1, '古诗词鉴赏方法', '/images/features/2.jpg', '25:10', 1650, 1, '王芳'],
    [1, '记叙文写作技巧', '/images/features/2.jpg', '30:22', 1204, 0, '王芳'],
    [3, '英语音标速成', '/images/features/3.jpg', '27:05', 2109, 1, '张伟'],
    [3, '英语语法：一般现在时', '/images/features/3.jpg', '24:48', 980, 0, '张伟'],
    [4, '力学基础：力的概念', '/images/features/7.jpg', '29:30', 1567, 1, '刘洋'],
    [5, '化学入门：物质的变化', '/images/features/7.jpg', '26:18', 845, 0, '刘洋'],
  ];
  for (const v of vids) insVideo.run(v[0], v[1], v[2], v[3], v[4], v[5], v[6]);

  // ---- 晨读记录 ----
  const insRead = db.prepare(`INSERT INTO reading_records (student_id, date, words, minutes) VALUES (?, ?, ?, ?)`);
  insRead.run(zhangId, '2026-06-07', 32, 18);
  insRead.run(zhangId, '2026-06-08', 28, 15);
  insRead.run(zhangId, '2026-06-09', 40, 22);
  insRead.run(zhangId, now, 35, 20);

  // ---- 组织邀请码 ----
  const insInvite = db.prepare('INSERT INTO invites (school_id, code, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?)');
  insInvite.run(schoolId, 'SV-2026-8K3F', 'active', '2026-12-31', '2026-09-01');
  insInvite.run(schoolId, 'SV-2026-Q9MD', 'used', '2026-11-30', '2026-09-05');
  insInvite.run(schoolId, 'SV-2026-T7XA', 'active', '2026-12-31', '2026-10-01');
  insInvite.run(schoolId, 'SV-2026-B2NW', 'disabled', '2026-10-15', '2026-08-20');
  insInvite.run(schoolId, 'SV-2026-H6ZC', 'active', '2027-01-31', '2026-11-01');

  // ---- 系统设置 ----
  const insSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
  insSetting.run('term', '2026 学年第二学期');
  insSetting.run('allow_register', '1');
  insSetting.run('notice', '欢迎使用临港慧批智慧批改系统');

  // ---- AI 作业分析演示数据（真实 DeepSeek 视觉分析结果固化的 fixture）----
  seedAiFixture();
}

function getDB() { return db; }

module.exports = { initDB, getDB, DB_PATH };
