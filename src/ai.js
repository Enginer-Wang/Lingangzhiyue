'use strict';
// ---------- 模拟 AI 批改引擎 ----------
// 本地还原版中，客观题按标准答案判分；主观题/作文用确定性规则生成参考评分与评语，
// 以在无外部 AI 服务的情况下保证「一比一」的批改流程完整可运行。

function gradeObjective(question, userAnswer) {
  const ans = String(question.answer || '').trim();
  const ua = String(userAnswer || '').trim();
  if (!ua) return { correct: 0, score: 0 };
  // 选择题：比较字母或内容
  if (question.type === 'choice') {
    const normalized = ua.replace(/^[A-D][.\、\s]*/, '').trim();
    const ansNorm = ans.replace(/^[A-D][.\、\s]*/, '').trim();
    if (ua.toUpperCase() === ans.toUpperCase() || normalized === ansNorm) {
      return { correct: 1, score: question.score };
    }
    return { correct: 0, score: 0 };
  }
  // 判断题
  if (question.type === 'judge') {
    const t = ua === '正确' || ua === '对' || ua.toUpperCase() === 'T' || ua === '√' || ua === '1';
    const at = ans === '正确' || ans === '对' || ans.toUpperCase() === 'T' || ans === '√' || ans === '1';
    return t === at ? { correct: 1, score: question.score } : { correct: 0, score: 0 };
  }
  // 填空/简答：完全一致判对，否则按关键词命中给部分分
  if (ua === ans) return { correct: 1, score: question.score };
  const keywords = ans.split(/[、，,\s]+/).filter((k) => k.length >= 2);
  const hit = keywords.filter((k) => ua.includes(k)).length;
  const ratio = keywords.length ? hit / keywords.length : 0;
  if (ratio >= 0.6) return { correct: 1, score: Math.round(question.score * ratio) };
  return { correct: 0, score: 0 };
}

function gradeShort(question, userAnswer) {
  const ua = String(userAnswer || '').trim();
  if (!ua) return { correct: 0, score: 0, comment: '未作答' };
  const ans = String(question.answer || '').trim();
  if (ua === ans) return { correct: 1, score: question.score, comment: '回答正确' };
  if (ua.length < 5) return { correct: 0, score: Math.round(question.score * 0.2), comment: '回答过于简略，需补充要点' };
  const keywords = ans.split(/[、，,\s]+/).filter((k) => k.length >= 2);
  const hit = keywords.filter((k) => ua.includes(k)).length;
  const ratio = keywords.length ? hit / keywords.length : 0.5;
  const score = Math.max(1, Math.round(question.score * ratio));
  return { correct: ratio >= 0.6 ? 1 : 0, score, comment: ratio >= 0.6 ? '要点基本齐全' : '部分要点缺失' };
}

// 作文评分：按字数、结构关键词给出确定性分数与评语
function gradeEssay(content) {
  const text = String(content || '').trim();
  const len = text.length;
  if (!text) return { score: 0, comment: '未提交作文内容', highlights: [] };
  let score = 0;
  if (len < 50) score = 40 + Math.round(len / 2);
  else if (len < 150) score = 55 + Math.round((len - 50) / 6);
  else if (len < 300) score = 70 + Math.round((len - 150) / 8);
  else score = 82 + Math.round(Math.min(14, (len - 300) / 40));

  const structureHits = ['首先', '其次', '然后', '最后', '此外', '而且', '因为', '所以', '记得', '老师', '同学', '我们', '我', '帮助', '成长', '感谢'];
  const hitCount = structureHits.filter((k) => text.includes(k)).length;
  score += Math.min(4, hitCount);
  score = Math.max(0, Math.min(98, score));

  const parts = [];
  parts.push('立意' + (text.length >= 100 ? '明确' : '尚可'));
  parts.push('情感' + (text.includes('老师') || text.includes('感谢') || text.includes('爱') ? '真挚' : '真实'));
  parts.push('结构' + (hitCount >= 3 ? '清晰完整' : '可进一步完善'));
  const comment =
    `${parts.join('，')}。` +
    (len < 150 ? '文章篇幅较短，建议增加具体事例与细节描写，使内容更充实。' :
      '内容充实，细节描写较为生动，建议在结尾处进一步升华主题。');
  return { score, comment, highlights: [] };
}

module.exports = { gradeObjective, gradeShort, gradeEssay };
