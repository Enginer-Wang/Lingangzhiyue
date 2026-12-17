'use strict';
// ---------- 家长端 AI 助手视图 ----------
const { getDB } = require('../db');
const { pageShell } = require('../render');
const { escapeHtml } = require('../util');

const esc = escapeHtml;

const PROMPTS = [
  '孩子最近作业完成情况怎么样？',
  '孩子哪门学科比较薄弱？',
  '孩子最近错题集中在哪？怎么帮他复习？',
  '孩子最近学习压力大吗？怎样帮他放松和调整心态？',
  '帮我给孩子制定一份本周复习计划',
  '怎样和孩子沟通学习成绩这件事？',
];
const KEYWORDS = ['作业完成情况', '劣势学科', '身心健康', '错题分析', '复习计划', '亲子沟通', '学习压力', '作息专注力'];

function parentAi(user, opts = {}) {
  const db = getDB();
  const convs = db.prepare('SELECT id, title, updated_at FROM parent_ai_conversations WHERE parent_id = ? ORDER BY updated_at DESC LIMIT 30').all(user.id);
  let activeId = 0;
  if (opts.c && convs.some((c) => c.id === Number(opts.c))) activeId = Number(opts.c);
  else if (!opts.fresh && convs.length) activeId = convs[0].id;
  const activeConv = activeId ? db.prepare('SELECT * FROM parent_ai_conversations WHERE id = ?').get(activeId) : null;
  const msgs = activeId ? db.prepare('SELECT role, content FROM parent_ai_messages WHERE conversation_id = ? ORDER BY id').all(activeId) : [];

  const chatList = convs.length ? convs.map((c) => `<a class="pai-conv${c.id === activeId ? ' active' : ''}" href="/parent/ai?c=${c.id}"><i class="fas fa-comment-dots"></i><span class="pai-conv-t">${esc(c.title || '未命名对话')}</span><span class="pai-conv-time">${esc(String(c.updated_at || '').slice(5, 16))}</span></a>`).join('')
    : '<div style="padding:10px 12px;color:#94a3b8;font-size:0.82rem;">还没有对话，问一个关于孩子的问题开始吧</div>';

  const msgHtml = msgs.length ? msgs.map((m) => m.role === 'user'
    ? `<div class="pai-msg user"><div class="pai-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`
    : `<div class="pai-msg ai"><span class="pai-avatar"><i class="fas fa-heart"></i></span><div class="pai-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`).join('')
    : `<div class="pai-msg ai"><span class="pai-avatar"><i class="fas fa-heart"></i></span><div class="pai-bubble">${esc(user.name)}家长，你好！我是你的 AI 家庭教育助手 🤍<br>我可以帮你了解孩子的作业完成情况、薄弱学科、错题复习，聊聊孩子的学习压力与身心健康、亲子沟通。<br>试试点击下面的问题开始吧～</div></div>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">AI 家长助手</div>
      <div class="ph-desc">从家长的视角出发：看孩子学情、聊学习方法、关心身心健康。回答基于孩子的真实学习数据。</div>
    </div>
  </div>

  <div class="pai-wrap">
    <aside class="pai-side">
      <div class="pai-side-head"><a class="btn btn-primary" href="/parent/ai?new=1" style="width:100%;justify-content:center;text-decoration:none;"><i class="fas fa-plus"></i>新对话</a></div>
      <div class="pai-side-label">最近对话</div>
      <div class="pai-side-list">${chatList}</div>
    </aside>
    <div class="pai-main">
      <div class="pai-main-head"><i class="fas fa-comments" style="color:#2563eb;"></i> ${esc(activeConv ? activeConv.title : '新对话')}</div>
      <div class="pai-chat" id="paiChat">${msgHtml}</div>
      <div class="pai-input-bar">
        <div class="pai-keywords">${KEYWORDS.map((k) => `<span class="pai-kw">#${esc(k)}</span>`).join('')}</div>
        <div class="pai-prompts">${PROMPTS.map((p) => `<button type="button" class="chip" data-q="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        <div class="pai-input-row"><textarea id="paiInput" rows="1" placeholder="问问我关于孩子的问题…（Enter 发送，Shift+Enter 换行）"></textarea><button class="btn btn-primary" id="paiSend" title="发送"><i class="fas fa-arrow-up"></i></button></div>
      </div>
    </div>
  </div>`;

  const extraCss = `<style>
  .pai-wrap { display:flex; height:calc(100vh - 132px); border-radius:18px; overflow:hidden; box-shadow:0 18px 40px -14px rgba(30,58,138,0.28); border:1px solid rgba(30,58,138,0.08); background:#fff; }
  .pai-side { width:230px; background:#f8faff; border-right:1px solid rgba(30,58,138,0.08); display:flex; flex-direction:column; flex-shrink:0; }
  .pai-side-head { padding:16px; border-bottom:1px solid rgba(30,58,138,0.06); }
  .pai-side-label { font-size:0.72rem; color:#94a3b8; padding:14px 16px 6px; letter-spacing:0.5px; }
  .pai-side-list { flex:1; overflow-y:auto; padding:0 10px 14px; display:flex; flex-direction:column; gap:4px; }
  .pai-conv { display:flex; flex-direction:column; align-items:flex-start; gap:3px; padding:11px 12px; border-radius:12px; transition:all .2s; text-decoration:none; color:inherit; }
  .pai-conv:hover { background:rgba(37,99,235,0.06); }
  .pai-conv.active { background:#e8f0fe; }
  .pai-conv i { font-size:0.8rem; color:#2563eb; }
  .pai-conv-t { font-size:0.86rem; font-weight:600; color:#1f2937; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%; }
  .pai-conv-time { font-size:0.72rem; color:#94a3b8; }
  .pai-main { flex:1; display:flex; flex-direction:column; min-width:0; }
  .pai-main-head { padding:14px 20px; border-bottom:1px solid rgba(30,58,138,0.08); font-weight:700; font-size:0.95rem; color:#1f2937; }
  .pai-chat { flex:1; overflow-y:auto; padding:20px; display:flex; flex-direction:column; gap:16px; }
  .pai-msg { display:flex; gap:10px; align-items:flex-start; }
  .pai-msg.user { justify-content:flex-end; }
  .pai-avatar { width:30px; height:30px; border-radius:10px; background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff; display:flex; align-items:center; justify-content:center; font-size:0.8rem; flex-shrink:0; }
  .pai-bubble { background:#f1f5ff; border-radius:14px 14px 14px 4px; padding:12px 16px; max-width:78%; font-size:0.9rem; line-height:1.7; color:#1f2937; white-space:normal; word-break:break-word; }
  .pai-msg.user .pai-bubble { background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff; border-radius:14px 14px 4px 14px; box-shadow:0 10px 24px -10px rgba(37,99,235,0.5); }
  .pai-input-bar { padding:12px 20px 16px; border-top:1px solid rgba(30,58,138,0.08); }
  .pai-keywords { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px; }
  .pai-kw { font-size:0.74rem; color:#2563eb; background:#eef4ff; border-radius:999px; padding:2px 10px; }
  .pai-prompts { display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap; }
  .pai-input-row { display:flex; gap:8px; align-items:flex-end; }
  .pai-input-row textarea { flex:1; border:1.5px solid #e2e8f0; border-radius:14px; padding:12px 16px; font-size:0.9rem; font-family:inherit; outline:none; resize:none; min-height:46px; max-height:120px; background:#fff; }
  .pai-input-row textarea:focus { border-color:#2563eb; box-shadow:0 0 0 4px rgba(37,99,235,0.12); }
  .pai-input-row .btn { padding:12px 18px; }
  .pai-typing { color:#64748b; }
  @media (max-width:768px) { .pai-side { display:none; } }
  </style>`;

  const extraJs = `<script>
  (function(){
    var box = document.getElementById('paiChat'), input = document.getElementById('paiInput');
    var CURRENT = ${Number(activeId) || 0};
    var busy = false;
    function add(text, me){
      var row = document.createElement('div');
      row.className = 'pai-msg' + (me ? ' user' : ' ai');
      if(!me){ var av = document.createElement('span'); av.className='pai-avatar'; av.innerHTML='<i class="fas fa-heart"></i>'; row.appendChild(av); }
      var b = document.createElement('div'); b.className='pai-bubble'; b.textContent = text; row.appendChild(b);
      box.appendChild(row); box.scrollTop = box.scrollHeight;
      return row;
    }
    function ask(q){
      q = (q || '').trim();
      if(!q || busy) return;
      busy = true; input.value=''; input.style.height='auto';
      var sendBtn = document.getElementById('paiSend'); if(sendBtn) sendBtn.disabled = true;
      add(q, true);
      var wait = add('AI 正在思考…', false);
      wait.querySelector('.pai-bubble').classList.add('pai-typing');
      fetch('/api/parent/ai-chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ conversation_id: CURRENT, message: q }) })
        .then(function(r){ return r.json(); })
        .then(function(d){
          if (wait && wait.parentNode) wait.remove();
          busy = false; if(sendBtn) sendBtn.disabled = false;
          if (d.success) {
            CURRENT = d.conversation_id;
            add(d.reply, false);
            setTimeout(function(){ location.href = '/parent/ai?c=' + d.conversation_id; }, 600);
          } else add('⚠ ' + (d.error || 'AI 调用失败，请重试'), false);
        })
        .catch(function(){
          if (wait && wait.parentNode) wait.remove();
          busy = false; if(sendBtn) sendBtn.disabled = false;
          add('网络错误，请稍后重试', false);
        });
    }
    document.getElementById('paiSend').addEventListener('click', function(){ ask(input.value); });
    input.addEventListener('keydown', function(e){ if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); ask(input.value); } });
    input.addEventListener('input', function(){ this.style.height='auto'; this.style.height=Math.min(this.scrollHeight,120)+'px'; });
    document.querySelectorAll('[data-q]').forEach(function(c){ c.addEventListener('click', function(){ ask(c.getAttribute('data-q')); }); });
    box.scrollTop = box.scrollHeight;
  })();
  </script>`;

  return pageShell({ user, role: 'parent', title: 'AI 家长助手', active: 'ai', body, extraCss, extraJs });
}

module.exports = { parentAi, PROMPTS, KEYWORDS };
