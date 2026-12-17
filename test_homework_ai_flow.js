'use strict';
// 端到端验证：老师上传试卷照片 → AI 解析 → 发布图片作业 → 家长拍照提交 → 双端查看
const fs = require('node:fs');
const BASE = 'http://127.0.0.1:8787';
const SRC_DIR = 'D:/Code/smart guide/data/二年级口算小测/二年级口算小测';

async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const post = (cookie, path, body) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) }).then((r) => r.json());
const getText = (cookie, path) => fetch(BASE + path, { headers: { Cookie: cookie } }).then((r) => r.text());

(async () => {
  const tc = await login('teacher');
  console.log('teacher login ok:', !!tc);

  // 1) 教师上传试卷照片 → AI 解析
  const examImg = fs.readFileSync(SRC_DIR + '/1tmk3n51gy9r1aekzz1hl2ml4_0.jpg').toString('base64');
  console.log('\n=== 1. /api/homework/ai-parse ===');
  const parsed = await post(tc, '/api/homework/ai-parse', { dataUrl: 'data:image/jpeg;base64,' + examImg });
  if (!parsed.success) { console.log('PARSE FAIL:', parsed.error); process.exit(1); }
  const dr = parsed.draft;
  console.log('title:', dr.title, '| subject:', dr.subject, '| grade:', dr.grade, '| type:', dr.homework_type);
  console.log('total_score:', dr.total_score, '| questions:', dr.questions.length, '| image:', parsed.image_path);
  console.log('Q1:', JSON.stringify(dr.questions[0]).slice(0, 300));

  // 2) 老师检查后发布（图片作业）
  console.log('\n=== 2. /api/homework/create (photo) ===');
  const created = await post(tc, '/api/homework/create', {
    title: dr.title || '二年级口算小测（图片作业）',
    subject_id: dr.subject_id || 2,
    class_id: 3,
    deadline: '2026-12-31T23:00:00',
    total_score: dr.total_score || 100,
    mode: 'photo',
    paper_image: parsed.image_path || '',
    questions: dr.questions.map((q) => ({ type: q.type, content: q.content, answer: q.answer, score: q.score, options: q.options, analysis: q.analysis })),
  });
  console.log('created:', JSON.stringify(created));

  // 3) 家长端查看作业：是否出现「拍照上传」
  const pc = await login('parent');
  const hwPage = await getText(pc, '/parent/homework');
  console.log('\n=== 3. /parent/homework ===');
  console.log('has 拍照上传:', hwPage.includes('拍照上传'), '| has new hw title:', hwPage.includes(dr.title || '二年级口算小测'));
  console.log('has hw-photo-input:', hwPage.includes('hw-photo-input'));

  // 4) 家长拍照上传（用另一个学生的作业照片模拟）
  console.log('\n=== 4. /api/homework/photo-submit ===');
  const stuImg = fs.readFileSync(SRC_DIR + '/299ykst50ifyhsc9fka96e5tl_0.jpg').toString('base64');
  const sub = await post(pc, '/api/homework/photo-submit', { homework_id: created.id, dataUrl: 'data:image/jpeg;base64,' + stuImg });
  console.log('photo-submit success:', sub.success, sub.success ? `score=${sub.score}/${sub.total} img=${sub.image_path} results=${sub.results.length}` : sub.error);
  if (sub.success) console.log('results sample:', JSON.stringify(sub.results.slice(0, 2)));

  // 5) 双端查看
  console.log('\n=== 5. 双端查看 ===');
  const tDetail = await getText(tc, '/teacher/homework/detail?id=' + created.id);
  console.log('teacher detail: 已提交数字出现:', tDetail.includes('已提交'), '| 原卷图:', tDetail.includes(parsed.image_path || '___'), '| 查看原卷:', tDetail.includes('查看原卷'), '| 进度轮询:', tDetail.includes('homework/progress'));
  const pDetail = await getText(pc, '/parent/homework/detail?id=' + created.id);
  console.log('parent detail len:', pDetail.length, '| 上传的作业照片:', pDetail.includes('上传的作业照片'), '| image:', pDetail.includes(sub.image_path || '___'));
  const scanDetail = await getText(tc, '/teacher/scan/student?id=' + (sub.submission_id || 0));
  console.log('teacher submission detail len:', scanDetail.length, '| 含原图:', scanDetail.includes(sub.image_path || '___'));

  const prog = await post(tc, '/api/homework/progress', { homework_id: created.id });
  console.log('progress:', JSON.stringify({ total: prog.total, submitted: prog.submitted, pending: prog.pending_count, avg: prog.avg_score }));

  fs.writeFileSync('_hw_flow_result.json', JSON.stringify({ homework_id: created.id, submission_id: sub.submission_id, image_path: sub.image_path, parsed_title: dr.title }, null, 2));
  console.log('\nDONE. homework_id=', created.id, 'submission_id=', sub.submission_id);
})().catch((e) => { console.error(e); process.exit(1); });
