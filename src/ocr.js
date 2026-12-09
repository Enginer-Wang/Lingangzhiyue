'use strict';
// ---------- 笔迹识别引擎（可插拔真实 OCR 接口） ----------
// 本地无 OCR/视觉模型时，以「确定性模拟」实现识别与判分链路：
//   recognizeSheet() 返回每题识别出的笔迹答案 + 置信度，接口与真实 OCR 对齐，
//   后续接入 paddleocr/tesseract 只需替换本模块实现，业务层无需改动。

// 简易字符串哈希 → [0,1)
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

// 从选项里挑一个错误项（模拟笔迹误识别）
function wrongOption(options, answer) {
  const opts = Array.isArray(options) ? options : [];
  const letterOf = (o) => String(o).trim().charAt(0);
  const wrong = opts.filter((o) => letterOf(o) !== String(answer).trim().charAt(0));
  if (wrong.length) return wrong[0];
  return opts.length ? opts[0] : answer;
}

// 识别整张答题卡：返回每题 {question_id, answer, confidence}
function recognizeSheet(questions, studentId, ability = 0.8) {
  const results = [];
  for (const q of questions) {
    const seed = hash01(studentId + ':' + q.id);
    const correct = seed < ability;
    const confidence = correct ? 0.92 + hash01('c' + studentId + q.id) * 0.07 : 0.45 + hash01('w' + studentId + q.id) * 0.35;
    let answer = q.answer || '';
    if (!correct) {
      // 模拟常见错误笔迹
      if (q.type === 'choice' && q.options) {
        answer = wrongOption(JSON.parse(q.options), q.answer);
      } else if (q.type === 'judge') {
        answer = (String(q.answer).includes('正确') || String(q.answer).includes('对')) ? '错误' : '正确';
      } else if (q.type === 'fill') {
        answer = '（误写）' + q.answer;
      } else {
        answer = '（解答不完整）';
      }
    }
    results.push({ question_id: q.id, answer: String(answer), confidence: Math.round(confidence * 100) / 100 });
  }
  return results;
}

module.exports = { recognizeSheet, hash01 };
