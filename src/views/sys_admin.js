'use strict';
// ---------- 系统管理员端（system）视图 ----------
const { getDB } = require('../db');
const { pageShell, badge, pbar, emptyState, kpiCard } = require('../render');
const { escapeHtml, fmtDate } = require('../util');

const esc = escapeHtml;

function pageHead(title, desc, extra = '') {
  return `<div class="page-head"><div><div class="ph-title">${esc(title)}</div><div class="ph-desc">${esc(desc)}</div></div>${extra}</div>`;
}

// ---------- 系统总览 ----------
function sysDashboard(user) {
  const db = getDB();
  const schools = db.prepare('SELECT * FROM schools ORDER BY id').all();
  const totalUsers = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  const adminCount = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'admin'").get().c;
  const totalBalance = Math.round(schools.reduce((s, x) => s + (x.balance || 0), 0) * 100) / 100;
  const charts = require('./admin_charts');

  const schoolRows = schools.map((s) => {
    const stu = db.prepare("SELECT COUNT(*) c FROM users WHERE school_id = ? AND role = 'student'").get(s.id).c;
    const tch = db.prepare("SELECT COUNT(*) c FROM users WHERE school_id = ? AND role = 'teacher'").get(s.id).c;
    return `<tr>
      <td style="font-weight:600;">${esc(s.name)}</td>
      <td>${esc(s.code || '—')}</td>
      <td>${stu} 人</td><td>${tch} 人</td>
      <td><span style="font-weight:700;color:#2563eb;">¥${Number(s.balance || 0).toFixed(2)}</span></td>
      <td>${s.status === 'suspended' ? badge('已停用', 'gray') : badge('正常', 'green')}</td>
      <td><a class="btn btn-ghost btn-sm" href="/sys_admin/schools"><i class="fas fa-pen"></i>管理学校</a></td>
    </tr>`;
  }).join('') || `<tr><td colspan="7">${emptyState('暂无学校')}</td></tr>`;

  const rolePie = charts.pieChart({ items: [
    { label: '学生', value: db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student'").get().c, color: '#2563eb' },
    { label: '教师', value: db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'teacher'").get().c, color: '#10b981' },
    { label: '家长', value: db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'parent'").get().c, color: '#f59e0b' },
    { label: '学校管理员', value: adminCount, color: '#8b5cf6' },
    { label: '系统管理员', value: db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'sysadmin'").get().c, color: '#0ea5e9' },
  ] });
  const studentBars = charts.bar3D({ items: schools.map((s, i) => ({
    label: s.name.slice(0, 8), value: db.prepare("SELECT COUNT(*) c FROM users WHERE school_id = ? AND role = 'student'").get(s.id).c,
    color: ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6'][i % 4],
  })) });

  const body = pageHead('系统总览', '所有学校、账号、费用余额一览。') + `
  <div class="kpi-grid">
    ${kpiCard({ label: '学校数', value: schools.length, unit: '所', icon: 'fa-school', bg: '#2563eb' })}
    ${kpiCard({ label: '用户总数', value: totalUsers, unit: '人', icon: 'fa-users', bg: '#10b981' })}
    ${kpiCard({ label: '学校管理员', value: adminCount, unit: '人', icon: 'fa-user-shield', bg: '#8b5cf6' })}
    ${kpiCard({ label: '学校余额合计', value: totalBalance, unit: '元', icon: 'fa-wallet', bg: '#f59e0b' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i>系统用户角色分布</div>
      <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;">${rolePie}
        <div style="flex:1;min-width:160px;font-size:0.82rem;color:var(--text-sub);line-height:1.9;">
          学生 ${db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student'").get().c} 人<br>
          教师 ${db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'teacher'").get().c} 人<br>
          家长 ${db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'parent'").get().c} 人<br>
          学校管理员 ${adminCount} 人
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-cubes"></i>各校学生数（3D）</div>
      <div>${studentBars}</div>
    </div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-school"></i>学校列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>学校</th><th>代码</th><th>学生</th><th>教师</th><th>费用余额</th><th>状态</th><th></th></tr></thead>
      <tbody>${schoolRows}</tbody>
    </table></div>
  </div>

  <div class="grid-4" style="margin-top:16px;">
    <a class="card" href="/sys_admin/schools" style="display:block;text-decoration:none;color:inherit;padding:18px;"><i class="fas fa-school" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">学校管理</div><div style="font-size:0.78rem;color:var(--text-sub);">学校信息增删改查</div></a>
    <a class="card" href="/sys_admin/school_admins" style="display:block;text-decoration:none;color:inherit;padding:18px;"><i class="fas fa-user-shield" style="color:#8b5cf6;"></i><div style="font-weight:700;margin-top:6px;">学校管理员</div><div style="font-size:0.78rem;color:var(--text-sub);">增删改查 / 重置密码</div></a>
    <a class="card" href="/sys_admin/finance" style="display:block;text-decoration:none;color:inherit;padding:18px;"><i class="fas fa-wallet" style="color:#f59e0b;"></i><div style="font-weight:700;margin-top:6px;">费用与余额</div><div style="font-size:0.78rem;color:var(--text-sub);">各校余额充值/扣减</div></a>
    <a class="card" href="/sys_admin/ai_settings" style="display:block;text-decoration:none;color:inherit;padding:18px;"><i class="fas fa-robot" style="color:#0ea5e9;"></i><div style="font-weight:700;margin-top:6px;">AI API 设置</div><div style="font-size:0.78rem;color:var(--text-sub);">DeepSeek Token / 余额</div></a>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-shield-halved"></i>系统管理员权限</div>
    <div style="font-size:0.86rem;color:var(--text-sub);line-height:1.9;">
      · 学校信息、费用余额、学校管理员账号的增删改查<br>
      · 拥有学校全部管理页面权限（学生 / 班级 / 教师 / 学科 / 系统设置 / 数据导入 / Banner 等）<br>
      · AI API 设置（DeepSeek Token、连通性测试、余额查询）
    </div>
  </div>`;

  return pageShell({ user, role: 'sysadmin', title: '系统总览', active: 'dashboard', body });
}

// ---------- 学校管理 ----------
function sysSchools(user) {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM schools ORDER BY id').all();
  const data = rows.map((s) => ({ id: s.id, name: s.name, code: s.code || '', contact: s.contact || '', balance: s.balance == null ? 1000 : s.balance, status: s.status || 'active' }));
  const trs = rows.map((s) => {
    const stu = db.prepare("SELECT COUNT(*) c FROM users WHERE school_id = ? AND role = 'student'").get(s.id).c;
    const tch = db.prepare("SELECT COUNT(*) c FROM users WHERE school_id = ? AND role = 'teacher'").get(s.id).c;
    return `<tr>
      <td style="font-weight:600;">${esc(s.name)}</td>
      <td>${esc(s.code || '—')}</td>
      <td>${esc(s.contact || '—')}</td>
      <td>${stu} 人</td><td>${tch} 人</td>
      <td><span style="font-weight:700;color:#2563eb;">¥${Number(s.balance || 0).toFixed(2)}</span></td>
      <td>${s.status === 'suspended' ? badge('已停用', 'gray') : badge('正常', 'green')}</td>
      <td style="white-space:nowrap;">
        <button class="btn btn-ghost btn-sm" onclick="sysSchoolEdit(${s.id})"><i class="fas fa-pen"></i>编辑</button>
        <button class="btn btn-danger btn-sm" onclick="sysSchoolDel(${s.id}, this)"><i class="fas fa-trash"></i>删除</button>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="8">${emptyState('暂无学校，点击右上角新增')}</td></tr>`;

  const body = pageHead('学校管理', '新增 / 编辑 / 删除学校，设置学校代码、联系人、费用余额与启停状态。',
    `<button class="btn btn-primary" onclick="sysSchoolAdd()"><i class="fas fa-plus"></i>新增学校</button>`) + `
  <div class="card">
    <div class="card-title"><i class="fas fa-school"></i>学校列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>学校名称</th><th>代码</th><th>联系人</th><th>学生</th><th>教师</th><th>费用余额</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>
  </div>`;

  const extraJs = `<script>
window.__SCHOOLS = ${JSON.stringify(data).replace(/</g, '\\u003c')};
window.sysSchoolAdd = function(){
  showModal('新增学校', '<div class="field"><label>学校名称</label><input id="ssName" placeholder="如：临港实验中学"></div><div class="field"><label>学校代码</label><input id="ssCode" placeholder="如：LG-0002"></div><div class="field"><label>联系人</label><input id="ssContact" placeholder="联系人 / 电话"></div><div class="field"><label>初始余额（元）</label><input id="ssBalance" type="number" value="1000"></div><div class="field"><label>状态</label><select id="ssStatus"><option value="active">正常</option><option value="suspended">停用</option></select></div><div style="text-align:right;"><button class="btn btn-primary" onclick="sysSchoolSave(0, this)"><i class="fas fa-check"></i>保存</button></div>');
};
window.sysSchoolEdit = function(id){
  var s = (window.__SCHOOLS || []).filter(function(x){ return x.id === id; })[0] || {};
  showModal('编辑学校', '<div class="field"><label>学校名称</label><input id="ssName" value="' + (s.name || '') + '"></div><div class="field"><label>学校代码</label><input id="ssCode" value="' + (s.code || '') + '"></div><div class="field"><label>联系人</label><input id="ssContact" value="' + (s.contact || '') + '"></div><div class="field"><label>余额（元）</label><input id="ssBalance" type="number" value="' + (s.balance != null ? s.balance : 1000) + '"></div><div class="field"><label>状态</label><select id="ssStatus"><option value="active" ' + (s.status === 'active' ? 'selected' : '') + '>正常</option><option value="suspended" ' + (s.status === 'suspended' ? 'selected' : '') + '>停用</option></select></div><div style="text-align:right;"><button class="btn btn-primary" onclick="sysSchoolSave(' + id + ', this)"><i class="fas fa-check"></i>保存</button></div>');
};
window.sysSchoolSave = function(id, btn){
  var name = document.getElementById('ssName').value.trim();
  if (!name) { toast('请填写学校名称'); return; }
  btn.disabled = true;
  fetch('/api/sys/school/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, name:name, code:document.getElementById('ssCode').value.trim(), contact:document.getElementById('ssContact').value.trim(), balance:document.getElementById('ssBalance').value, status:document.getElementById('ssStatus').value }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); btn.disabled = false; } });
};
window.sysSchoolDel = function(id, btn){
  if (!confirm('确定删除该学校？')) return;
  btn.disabled = true;
  fetch('/api/sys/school/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '删除失败'); btn.disabled = false; } });
};
</script>`;
  return pageShell({ user, role: 'sysadmin', title: '学校管理', active: 'schools', body, extraJs });
}

// ---------- 学校管理员 ----------
function sysSchoolAdmins(user) {
  const db = getDB();
  const rows = db.prepare(`SELECT u.*, s.name AS school_name FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.role = 'admin' ORDER BY u.id`).all();
  const schools = db.prepare('SELECT id, name FROM schools ORDER BY id').all();
  const data = rows.map((r) => ({ id: r.id, name: r.name, username: r.username || '', phone: r.phone || '', school_id: r.school_id || 1 }));
  const trs = rows.map((r) => `<tr>
    <td style="font-weight:600;">${esc(r.name)}</td>
    <td>${esc(r.username || '—')}</td>
    <td>${esc(r.phone || '—')}</td>
    <td>${esc(r.school_name || '—')}</td>
    <td style="white-space:nowrap;">
      <button class="btn btn-ghost btn-sm" onclick="sysAdminEdit(${r.id})"><i class="fas fa-pen"></i>编辑</button>
      <button class="btn btn-ghost btn-sm" onclick="sysResetPwd(${r.id})"><i class="fas fa-key"></i>重置密码</button>
      <button class="btn btn-danger btn-sm" onclick="sysAdminDel(${r.id}, this)"><i class="fas fa-trash"></i>删除</button>
    </td>
  </tr>`).join('') || `<tr><td colspan="5">${emptyState('暂无学校管理员，点击右上角新增')}</td></tr>`;

  const body = pageHead('学校管理员', '新增 / 编辑 / 删除学校管理员账号，可重置密码为 123456。',
    `<button class="btn btn-primary" onclick="sysAdminAdd()"><i class="fas fa-plus"></i>新增学校管理员</button>`) + `
  <div class="card">
    <div class="card-title"><i class="fas fa-user-shield"></i>学校管理员列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>姓名</th><th>用户名</th><th>手机号</th><th>所属学校</th><th>操作</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>
  </div>`;

  const schoolOpts = schools.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const extraJs = `<script>
window.__SADMINS = ${JSON.stringify(data).replace(/</g, '\\u003c')};
window.__SCHOOL_OPTS = ${JSON.stringify(schoolOpts)};
window.sysAdminAdd = function(){
  showModal('新增学校管理员', '<div class="field"><label>姓名</label><input id="syName" placeholder="管理员姓名"></div><div class="field"><label>用户名</label><input id="syUser" placeholder="登录用户名（留空自动生成）"></div><div class="field"><label>手机号</label><input id="syPhone" placeholder="手机号"></div><div class="field"><label>所属学校</label><select id="sySchool">' + window.__SCHOOL_OPTS + '</select></div><div class="field"><label>初始密码</label><input id="syPwd" type="password" placeholder="留空默认 123456"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="sysAdminSave(0, this)"><i class="fas fa-check"></i>保存</button></div>');
};
window.sysAdminEdit = function(id){
  var a = (window.__SADMINS || []).filter(function(x){ return x.id === id; })[0] || {};
  showModal('编辑学校管理员', '<div class="field"><label>姓名</label><input id="syName" value="' + (a.name || '') + '"></div><div class="field"><label>用户名</label><input id="syUser" value="' + (a.username || '') + '"></div><div class="field"><label>手机号</label><input id="syPhone" value="' + (a.phone || '') + '"></div><div class="field"><label>所属学校</label><select id="sySchool">' + window.__SCHOOL_OPTS + '</select></div><div class="field"><label>新密码</label><input id="syPwd" type="password" placeholder="留空则不修改"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="sysAdminSave(' + id + ', this)"><i class="fas fa-check"></i>保存</button></div>');
  var sel = document.getElementById('sySchool'); if (sel) sel.value = String(a.school_id);
};
window.sysAdminSave = function(id, btn){
  var name = document.getElementById('syName').value.trim();
  if (!name) { toast('请填写姓名'); return; }
  btn.disabled = true;
  fetch('/api/sys/school_admin/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, name:name, username:document.getElementById('syUser').value.trim(), phone:document.getElementById('syPhone').value.trim(), school_id:document.getElementById('sySchool').value, password:document.getElementById('syPwd').value }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); btn.disabled = false; } });
};
window.sysAdminDel = function(id, btn){
  if (!confirm('确定删除该学校管理员？')) return;
  btn.disabled = true;
  fetch('/api/sys/school_admin/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '删除失败'); btn.disabled = false; } });
};
window.sysResetPwd = function(id){
  if (!confirm('确定将密码重置为 123456？')) return;
  fetch('/api/sys/reset-password', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) toast('密码已重置为 123456'); else toast(d.error || '重置失败'); });
};
</script>`;
  return pageShell({ user, role: 'sysadmin', title: '学校管理员', active: 'school_admins', body, extraJs });
}

// ---------- 费用与余额 ----------
function sysFinance(user) {
  const db = getDB();
  const schools = db.prepare('SELECT * FROM schools ORDER BY id').all();
  const unit = Number((db.prepare("SELECT value FROM settings WHERE key = 'finance_unit'").get() || {}).value || 0.5);
  let totalBalance = 0, totalUsed = 0;

  const rows = schools.map((s) => {
    const graded = db.prepare(`SELECT COUNT(*) c FROM submissions sub JOIN users u ON u.id = sub.student_id
      WHERE u.school_id = ? AND sub.status = 'graded'`).get(s.id).c;
    const used = Math.round(graded * unit * 100) / 100;
    totalBalance += (s.balance || 0); totalUsed += used;
    return `<tr>
      <td style="font-weight:600;">${esc(s.name)}</td>
      <td>${badge(s.status === 'suspended' ? '停用' : '正常', s.status === 'suspended' ? 'gray' : 'green')}</td>
      <td><span style="font-weight:700;color:#2563eb;">¥${Number(s.balance || 0).toFixed(2)}</span></td>
      <td>${graded} 份 · ¥${used.toFixed(2)}</td>
      <td style="white-space:nowrap;">
        <button class="btn btn-primary btn-sm" onclick="sysBalanceModal(${s.id}, 'recharge')"><i class="fas fa-plus"></i>充值</button>
        <button class="btn btn-ghost btn-sm" onclick="sysBalanceModal(${s.id}, 'deduct')"><i class="fas fa-minus"></i>扣减</button>
        <a class="btn btn-ghost btn-sm" href="/sys_admin/schools"><i class="fas fa-pen"></i>编辑</a>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="5">${emptyState('暂无学校')}</td></tr>`;

  const data = schools.map((s) => ({ id: s.id, name: s.name, balance: s.balance || 0 }));

  const body = pageHead('费用与余额', '管理各个学校的费用余额：充值、扣减、查看消耗。') + `
  <div class="kpi-grid">
    ${kpiCard({ label: '学校数', value: schools.length, unit: '所', icon: 'fa-school', bg: '#2563eb' })}
    ${kpiCard({ label: '余额合计', value: Math.round(totalBalance * 100) / 100, unit: '元', icon: 'fa-wallet', bg: '#10b981' })}
    ${kpiCard({ label: '累计消耗(估)', value: Math.round(totalUsed * 100) / 100, unit: '元', icon: 'fa-chart-line', bg: '#f59e0b' })}
    ${kpiCard({ label: '计费单价', value: unit, unit: '元/次', icon: 'fa-tag', bg: '#8b5cf6' })}
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-wallet"></i>各学校费用余额</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>学校</th><th>状态</th><th>当前余额</th><th>已批改 / 估算消耗</th><th>操作</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div style="margin-top:10px;font-size:0.78rem;color:var(--text-mute);">估算消耗 = 该校已批改份数 × 计费单价（¥${unit}/次）。余额由系统管理员在此充值/扣减。</div>
  </div>`;

  const extraJs = `<script>
window.__SCHOOL_BAL = ${JSON.stringify(data).replace(/</g, '\\u003c')};
window.sysBalanceModal = function(id, mode){
  var s = (window.__SCHOOL_BAL || []).filter(function(x){ return x.id === id; })[0] || {};
  var isPlus = mode === 'recharge';
  showModal((isPlus ? '充值' : '扣减') + ' · ' + (s.name || '') + '（当前 ¥' + Number(s.balance || 0).toFixed(2) + '）',
    '<div class="field"><label>' + (isPlus ? '充值金额（元）' : '扣减金额（元，正数）') + '</label><input id="sbAmt" type="number" min="0" step="0.01" placeholder="如 100"></div>' +
    '<div style="text-align:right;"><button class="btn btn-primary" onclick="sysBalanceSubmit(' + id + ',' + (isPlus ? '1' : '-1') + ', this)"><i class="fas fa-check"></i>确认</button></div>');
};
window.sysBalanceSubmit = function(id, sign, btn){
  var amt = parseFloat(document.getElementById('sbAmt').value);
  if (!amt || amt <= 0) { toast('请输入大于 0 的金额'); return; }
  btn.disabled = true;
  fetch('/api/sys/school/balance', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, amount: sign * amt }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('余额已更新为 ¥' + Number(d.balance).toFixed(2)); setTimeout(function(){ location.reload(); }, 600); } else { toast(d.error || '操作失败'); btn.disabled = false; } });
};
</script>`;
  return pageShell({ user, role: 'sysadmin', title: '费用与余额', active: 'finance', body, extraJs });
}

// ---------- 个人中心（简版） ----------
function sysProfile(user) {
  const db = getDB();
  const body = pageHead('个人中心', '系统管理员账号信息。') + `
  <div class="card" style="max-width:560px;">
    <div style="display:flex;align-items:center;gap:16px;">
      <span class="avatar lg" style="background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;display:inline-flex;width:56px;height:56px;align-items:center;justify-content:center;border-radius:16px;font-weight:700;">${esc(user.name.slice(-1))}</span>
      <div>
        <div style="font-weight:800;font-size:1.15rem;">${esc(user.name)}</div>
        <div style="color:var(--text-sub);font-size:0.86rem;">系统管理员 · UID ${esc(user.uid)}</div>
        <div style="color:var(--text-mute);font-size:0.82rem;">账号 ${esc(user.username || '—')} · ${esc(user.phone || '—')}</div>
      </div>
    </div>
    <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap;">
      <a class="btn btn-outline" href="/profile"><i class="fas fa-key"></i>修改密码 / 偏好设置</a>
      <a class="btn btn-outline" href="/logout"><i class="fas fa-right-from-bracket"></i>退出登录</a>
    </div>
  </div>`;
  return pageShell({ user, role: 'sysadmin', title: '个人中心', active: 'profile', body });
}

// ---------- 分发器 ----------
function renderPage(user, pathname) {
  switch (pathname) {
    case '/sys_admin/dashboard': return sysDashboard(user);
    case '/sys_admin/schools': return sysSchools(user);
    case '/sys_admin/school_admins': return sysSchoolAdmins(user);
    case '/sys_admin/finance': return sysFinance(user);
    case '/sys_admin/profile': return sysProfile(user);
    default: return null;
  }
}

module.exports = { sysDashboard, sysSchools, sysSchoolAdmins, sysFinance, sysProfile, renderPage };
