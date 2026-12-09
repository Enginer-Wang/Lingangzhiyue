'use strict';
const { escapeHtml } = require('../util');

function loginPage({ error = '', roleHint = '教师 / 管理员' }) {
  const errHtml = error ? `<div class="error-alert"><i class="fas fa-circle-exclamation" style="margin-right:8px;"></i>${escapeHtml(error)}</div>` : '';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=yes">
  <title>登录 - 临港慧批</title>
  <link rel="icon" type="image/png" href="/images/logoP.png">
  <link href="/assets/libs/bootstrap.min.css" rel="stylesheet">
  <link href="/assets/icons/fontawesome/css/all.min.css" rel="stylesheet">
  <link href="/assets/css/login.css?v=2" rel="stylesheet">
  <link href="/assets/css/theme.css?v=7" rel="stylesheet">
</head>
<body class="login-page-body">
  <div class="deco deco-1"></div>
  <div class="deco deco-2"></div>
  <div class="deco deco-3"></div>

  <div class="login-page-wrap">
    <div class="brand-side">
      <div class="brand-logo">
        <img src="/images/logoP.png" alt="临港慧批 Logo">
        <div class="brand-title">临港慧批 <span>智慧批改</span></div>
      </div>
      <p class="brand-slogan">为学校打造的智慧管理平台，让教学与管理更高效。</p>
      <div class="brand-features">
        <div class="bf-item">
          <i class="fas fa-shield-alt"></i>
          <div class="bf-text"><b>安全可靠</b><small>多种身份验证方式，账号数据全面保护</small></div>
        </div>
        <div class="bf-item">
          <i class="fas fa-bolt"></i>
          <div class="bf-text"><b>高效便捷</b><small>密码、短信、扫码，任选方式快速登录</small></div>
        </div>
        <div class="bf-item">
          <i class="fas fa-graduation-cap"></i>
          <div class="bf-text"><b>智慧校园</b><small>服务教师与校园管理者的统一工作台</small></div>
        </div>
      </div>
    </div>

    <div class="login-card">
      <div class="login-head">
        <h2>欢迎回来<span>，请登录</span></h2>
        <p>登录你的 ${escapeHtml(roleHint)} 账号</p>
      </div>

      ${errHtml}

      <ul class="nav nav-tabs" id="loginTabs" role="tablist">
        <li class="nav-item" role="presentation">
          <button class="nav-link active" id="pwd-tab" data-bs-toggle="tab" data-bs-target="#pwdLogin" type="button" aria-selected="true" role="tab"><i class="fas fa-key"></i>密码登录</button>
        </li>
        <li class="nav-item" role="presentation">
          <button class="nav-link" id="sms-tab" data-bs-toggle="tab" data-bs-target="#smsLogin" type="button" aria-selected="false" tabindex="-1" role="tab"><i class="fas fa-mobile-alt"></i>短信登录</button>
        </li>
        <li class="nav-item" role="presentation">
          <button class="nav-link" id="qr-tab" data-bs-toggle="tab" data-bs-target="#qrLogin" type="button" aria-selected="false" tabindex="-1" role="tab"><i class="fas fa-qrcode"></i>扫码</button>
        </li>
      </ul>

      <div class="tab-content">
        <div class="tab-pane fade show active" id="pwdLogin" role="tabpanel" aria-labelledby="pwd-tab">
          <form method="post" action="/login" onsubmit="return checkSliderCaptcha(this)">
            <div class="form-group">
              <div class="input-group-custom">
                <span class="input-icon"><i class="fas fa-user"></i></span>
                <input type="text" name="username" placeholder="用户名 / 手机号 / UID" required autocomplete="username">
              </div>
            </div>
            <div class="form-group">
              <div class="input-group-custom">
                <span class="input-icon"><i class="fas fa-lock"></i></span>
                <input type="password" name="password" placeholder="请输入密码" required autocomplete="current-password">
              </div>
            </div>
            <div class="form-actions">
              <label class="checkbox-remember"><input type="checkbox" name="remember" value="1"> 30天内自动登录</label>
              <a class="forgot-link" href="/forgot_password"><i class="fas fa-question-circle"></i> 忘记密码</a>
            </div>
            <div class="sc-captcha" data-captcha=""></div>
            <button type="submit" class="btn-login"><i class="fas fa-sign-in-alt"></i>登 录</button>
          </form>
          <div class="divider"><span>其他方式</span></div>
        </div>

        <div class="tab-pane fade" id="smsLogin" role="tabpanel" aria-labelledby="sms-tab">
          <form method="post" action="/login" id="smsLoginForm" onsubmit="return checkSliderCaptcha(this) && validateSmsForm()">
            <input type="hidden" name="login_type" value="sms">
            <div class="form-group">
              <div class="input-group-custom">
                <span class="input-icon"><i class="fas fa-mobile-alt"></i></span>
                <input type="tel" name="phone" id="smsPhone" placeholder="请输入手机号" required maxlength="11" autocomplete="tel" inputmode="numeric">
              </div>
            </div>
            <div class="form-group">
              <div class="input-group-custom">
                <span class="input-icon"><i class="fas fa-shield-alt"></i></span>
                <input type="text" name="sms_code" id="smsCode" placeholder="短信验证码" required maxlength="6" inputmode="numeric" style="padding-right:118px;">
                <button type="button" class="btn-sms-send" id="sendLoginCodeBtn">获取验证码</button>
              </div>
            </div>
            <div class="sms-tip" id="smsTip"></div>
            <p style="font-size:12px;line-height:1.5;color:#94a3b8;margin:-2px 0 12px;"><i class="fas fa-circle-info"></i> 同一手机号绑定多个身份时，默认登录教师账号，登录后可在右上角「修改身份」切换。</p>
            <div class="sc-captcha" data-captcha=""></div>
            <button type="submit" class="btn-login"><i class="fas fa-mobile-alt"></i>手机号登录</button>
          </form>
          <div class="divider"><span>其他方式</span></div>
        </div>

        <div class="tab-pane fade" id="qrLogin" role="tabpanel" aria-labelledby="qr-tab">
          <div class="qr-wrap">
            <div class="qr-box" id="qrPlaceholder">
              <div style="text-align:center;color:#94a3b8;">
                <i class="fas fa-qrcode"></i>
                <span class="qr-hint" style="display:block;font-size:13px;">点击加载二维码</span>
              </div>
            </div>
            <p style="color:#64748b;font-size:13px;margin-top:18px;" id="qrStatusText"><i class="fas fa-info-circle"></i> 请使用手机浏览器扫描上方二维码</p>
            <button class="btn-login" style="border-radius:14px;padding:11px;font-size:0.92rem;" onclick="loadQRCode()"><i class="fas fa-sync-alt"></i> 刷新二维码</button>
          </div>
          <div class="divider"><span>其他方式</span></div>
        </div>
      </div>

      <div class="register-link">还没有账号？<a href="/register">立即注册</a></div>
    </div>
  </div>

  <script src="/assets/libs/jquery-3.6.0.min.js"></script>
  <script src="/assets/libs/bootstrap.bundle.min.js"></script>
  <script src="/assets/libs/qrcode.min.js"></script>
  <script src="/assets/js/login.js"></script>
</body>
</html>`;
}

module.exports = { loginPage };
