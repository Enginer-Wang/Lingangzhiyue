// 智鉴琢 Smarviso 登录页交互（本地还原版）
$(document).ready(function () {
  // 手机号输入只允许数字
  $('#smsPhone').on('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 11); });
  $('#smsCode').on('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); });

  // 发送短信验证码
  $('#sendLoginCodeBtn').click(function () {
    let phone = $('#smsPhone').val().trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) { showSmsTip('请输入正确的手机号码', 'err'); return; }
    let btn = $(this);
    btn.prop('disabled', true).text('发送中...');
    showSmsTip('', '');
    $.post('/api/send_sms.php', { phone: phone }, function (res) {
      if (res.success) {
        showSmsTip('验证码已发送，请查收短信（5分钟内有效）', 'ok');
        let countdown = 60;
        btn.text(countdown + '秒后重发');
        let timer = setInterval(function () {
          countdown--;
          if (countdown <= 0) { clearInterval(timer); btn.prop('disabled', false).text('获取验证码'); }
          else { btn.text(countdown + '秒后重发'); }
        }, 1000);
      } else {
        showSmsTip(res.error || '发送失败', 'err');
        btn.prop('disabled', false).text('获取验证码');
      }
    }, 'json').fail(function () { showSmsTip('网络错误，请稍后重试', 'err'); btn.prop('disabled', false).text('获取验证码'); });
  });
});

function validateSmsForm() {
  let phone = document.getElementById('smsPhone').value.trim();
  let code = document.getElementById('smsCode').value.trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) { showSmsTip('请输入正确的手机号码', 'err'); return false; }
  if (!/^\d{6}$/.test(code)) { showSmsTip('请输入6位数字验证码', 'err'); return false; }
  return true;
}

function showSmsTip(msg, type) {
  let tip = document.getElementById('smsTip');
  if (!tip) return;
  tip.className = 'sms-tip';
  if (!msg) { tip.textContent = ''; return; }
  tip.className = 'sms-tip show ' + type;
  tip.textContent = msg;
}

// ---------- 拖拽滑块验证（本地 canvas 拼图实现） ----------
function initSliderCaptcha(rootEl) {
  rootEl.innerHTML = '' +
    '<input type="hidden" class="sc-token" value="">' +
    '<div class="sc-panel">' +
      '<canvas class="sc-canvas" width="300" height="120"></canvas>' +
      '<img class="sc-piece" alt="" draggable="false">' +
      '<button type="button" class="sc-refresh" data-refresh title="换一张">\u21bb</button>' +
      '<span class="sc-hint">拖动滑块，使拼块对齐缺口</span>' +
    '</div>' +
    '<div class="sc-slider">' +
      '<span class="sc-slider-text">按住滑块向右拖动完成验证</span>' +
      '<span class="sc-slider-thumb" data-thumb>\u25b6</span>' +
    '</div>' +
    '<div class="sc-msg"></div>';
  let root = $(rootEl);
  let $canvas = root.find('.sc-canvas');
  let $piece = root.find('.sc-piece');
  let $thumb = root.find('.sc-slider-thumb');
  let $msg = root.find('.sc-msg');
  let $token = root.find('.sc-token');
  let $track = root.find('.sc-slider');
  let canvasW = 300, pieceW = 46, thumbW = 46;
  let maxLeft = canvasW - thumbW;
  let verified = false, px = 0, sessionToken = '', correctX = 0;
  let dragging = false, startX = 0;
  let resetTimer = null;
  let bgImg = null;

  function render() { $thumb.css('left', px); $piece.css('left', px); }
  function resetState() {
    px = 0; verified = false; render();
    delete rootEl.dataset.scVerified;
    root.removeClass('done');
    $msg.removeClass('err ok').text('');
    $track.find('.sc-slider-text').text('按住滑块向右拖动完成验证');
    $thumb.html('▶');
  }
  function setMsg(text, type) { $msg.removeClass('err ok'); if (type) $msg.addClass(type); $msg.text(text); }

  function drawPuzzle() {
    const ctx = $canvas[0].getContext('2d');
    const W = canvasW, H = 120;
    ctx.clearRect(0, 0, W, H);
    if (!bgImg) {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#818cf8'); g.addColorStop(1, '#06b6d4');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.08 + i * 0.02) + ')';
        ctx.beginPath();
        ctx.arc((i * 57 + 20) % W, (i * 31 + 40) % H, 14 + i * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.drawImage(bgImg, 0, 0, W, H);
    }
    // 缺口
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.fillRect(correctX, 0, pieceW, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(correctX + 1, 1, pieceW - 2, H - 2);
    ctx.setLineDash([]);
    // 拼块
    const pc = document.createElement('canvas');
    pc.width = pieceW; pc.height = H;
    const pctx = pc.getContext('2d');
    if (!bgImg) {
      const g2 = pctx.createLinearGradient(0, 0, pieceW, H);
      g2.addColorStop(0, '#818cf8'); g2.addColorStop(1, '#06b6d4');
      pctx.fillStyle = g2; pctx.fillRect(0, 0, pieceW, H);
    } else {
      pctx.drawImage(bgImg, correctX, 0, pieceW, H, 0, 0, pieceW, H);
    }
    pctx.strokeStyle = '#fff'; pctx.lineWidth = 2;
    pctx.strokeRect(1, 1, pieceW - 2, H - 2);
    $piece.attr('src', pc.toDataURL());
  }

  function load() {
    resetState();
    sessionToken = ''; correctX = 0; $token.val('');
    setMsg('', '');
    fetch('/api/slider_captcha.php?action=get', { credentials: 'same-origin' })
      .then(r => r.json())
      .then(d => {
        if (!d.success) { setMsg(d.error || '验证加载失败，请刷新', 'err'); return; }
        sessionToken = d.token; $token.val(d.token);
        correctX = d.correct_x || 0;
        pieceW = d.piece_w || 46;
        canvasW = d.canvas_w || 300;
        maxLeft = canvasW - thumbW;
        $canvas.attr({ width: canvasW, height: d.canvas_h || 120 });
        $piece.css({ width: pieceW, height: d.canvas_h || 120 });
        if (d.bg) {
          const img = new Image();
          img.onload = function () { bgImg = img; drawPuzzle(); };
          img.src = d.bg;
        } else {
          drawPuzzle();
        }
      })
      .catch(function () { setMsg('验证加载失败，请刷新', 'err'); });
  }

  function startDrag(e) { if (verified) return; dragging = true; clearTimeout(resetTimer); startX = getX(e); }
  function moveDrag(e) {
    if (!dragging || verified) return;
    let dx = getX(e) - startX;
    px = Math.max(0, Math.min(maxLeft, px + dx));
    startX = getX(e);
    render();
  }
  function endDrag() { if (!dragging || verified) return; dragging = false; verify(); }
  function getX(e) { return (e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX); }

  function verify() {
    if (sessionToken === '') { load(); return; }
    setMsg('', '');
    fetch('/api/slider_captcha.php?action=verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'token=' + encodeURIComponent(sessionToken) + '&x=' + px,
      credentials: 'same-origin'
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          verified = true;
          rootEl.dataset.scVerified = '1';
          root.addClass('done');
          $track.find('.sc-slider-text').text('验证通过');
          $thumb.html('✓');
          setMsg('', '');
        } else {
          setMsg(d.error || '滑块位置未对齐，请重试', 'err');
          clearTimeout(resetTimer);
          resetTimer = setTimeout(load, 1000);
        }
      })
      .catch(function () { setMsg('网络异常，请重试', 'err'); load(); });
  }

  root.find('[data-refresh]').on('click', function () { load(); });
  $thumb.on('mousedown touchstart', startDrag);
  $(document).on('mousemove touchmove.sc', function (e) { moveDrag(e); });
  $(document).on('mouseup touchend.sc', function (e) { endDrag(); });

  load();
  return rootEl;
}

function checkSliderCaptcha(form) {
  let box = form.querySelector('[data-captcha]');
  if (!box || box.dataset.scVerified === '1') return true;
  let msg = box.querySelector('.sc-msg');
  if (msg) { msg.className = 'sc-msg err'; msg.textContent = '请先完成滑块验证'; }
  box.classList.remove('done');
  return false;
}

$(function () { $('.sc-captcha[data-captcha]').each(function () { initSliderCaptcha(this); }); });

// ---------- 扫码登录 ----------
$(document).ready(function () {
  $('#qr-tab').on('shown.bs.tab', function () { loadQRCode(); });
  $('#qr-tab').on('hidden.bs.tab', function () { isQRActive = false; clearQRTimers(); });
});
let qrPollTimer = null, qrExpireTimer = null, currentQrcodeId = '', isQRActive = false;
function clearQRTimers() { clearInterval(qrPollTimer); clearTimeout(qrExpireTimer); qrPollTimer = null; qrExpireTimer = null; }

function loadQRCode() {
  clearQRTimers(); isQRActive = true; currentQrcodeId = '';
  const container = document.getElementById('qrPlaceholder');
  const statusText = document.getElementById('qrStatusText');
  container.innerHTML = '<div style="width:40px;height:40px;border:3px solid #e2e8f0;border-top-color:#667eea;border-radius:50%;animation:spin 1s linear infinite;"></div>';
  container.style.border = '2px dashed #cbd5e1';
  container.style.background = '#f8fafc';
  if (statusText) statusText.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 正在生成二维码...';

  fetch('/api/qrcode/generate', { method: 'POST', credentials: 'same-origin' })
    .then(r => r.json())
    .then(data => {
      if (!data.success) { container.innerHTML = '<div style="text-align:center;color:#e53e3e;"><i class="fas fa-exclamation-circle" style="font-size:34px;"></i><p style="margin-top:10px;font-size:13px;">生成失败：' + (data.error || '未知错误') + '</p></div>'; return; }
      currentQrcodeId = data.qrcode_id;
      container.innerHTML = '';
      container.style.border = 'none';
      container.style.background = 'white';
      new QRCode(container, { text: data.qrcode_url, width: 180, height: 180, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.H });
      if (statusText) statusText.innerHTML = '<i class="fas fa-info-circle"></i> 请使用手机浏览器扫描上方二维码';
      startQRPoll(data.qrcode_id);
      qrExpireTimer = setTimeout(function () { if (isQRActive && currentQrcodeId === data.qrcode_id) handleQRExpired(); }, (data.expire_in || 300) * 1000);
    })
    .catch(function () {
      if (!isQRActive) return;
      container.innerHTML = '<div style="text-align:center;color:#e53e3e;"><i class="fas fa-exclamation-circle" style="font-size:34px;"></i><p style="margin-top:10px;font-size:13px;">网络错误</p></div>';
    });
}

function startQRPoll(qrcodeId) {
  qrPollTimer = setInterval(function () {
    if (!isQRActive || !currentQrcodeId) return;
    fetch('/api/qrcode/status?qrcode_id=' + encodeURIComponent(qrcodeId), { credentials: 'same-origin' })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !isQRActive) return;
        if (data.status === 'scanned') handleQRScanned();
        else if (data.status === 'confirmed') { clearQRTimers(); if (data.login_token) doQRLogin(data.login_token); }
        else if (data.status === 'expired') handleQRExpired();
      }).catch(function () {});
  }, 3000);
}

function handleQRScanned() {
  const container = document.getElementById('qrPlaceholder');
  const statusText = document.getElementById('qrStatusText');
  if (statusText) statusText.innerHTML = '<span style="display:inline-block;width:8px;height:8px;background:#667eea;border-radius:50%;margin-right:6px;"></span>已扫码，请在手机上确认';
  if (container && !container.querySelector('.qr-scanned-mask')) {
    const mask = document.createElement('div');
    mask.className = 'qr-scanned-mask';
    mask.innerHTML = '<div class="pulse-icon-wrap"><div class="pulse-ring"></div><div class="pulse-dot"></div></div><p style="color:#667eea;font-weight:600;font-size:14px;margin:0;">已扫码</p><p style="color:#64748b;font-size:12px;margin-top:4px;">请在手机上确认</p>';
    container.appendChild(mask);
  }
}

function handleQRExpired() {
  clearQRTimers();
  const container = document.getElementById('qrPlaceholder');
  if (container) {
    container.innerHTML = '<div style="text-align:center;color:#e53e3e;"><i class="fas fa-clock" style="font-size:34px;"></i><p style="margin-top:10px;font-size:13px;">二维码已过期</p><button onclick="loadQRCode()" style="margin-top:10px;padding:8px 18px;background:#667eea;color:white;border:none;border-radius:14px;font-size:12px;cursor:pointer;"><i class="fas fa-sync-alt"></i> 刷新二维码</button></div>';
    container.style.border = '2px dashed #cbd5e1';
    container.style.background = '#f8fafc';
  }
  currentQrcodeId = '';
}

function doQRLogin(token) {
  fetch('/api/qrcode/do_login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: token }),
    credentials: 'same-origin'
  })
    .then(r => r.json())
    .then(data => {
      if (data.success) window.location.href = data.redirect || '/teacher/dashboard';
      else { alert('登录失败：' + (data.error || '请重试')); loadQRCode(); }
    });
}
