// 智鉴琢 Smarviso 应用外壳交互脚本
(function () {
  document.addEventListener('click', function (e) {
    // 用户下拉菜单
    var dd = document.getElementById('userMenu');
    if (dd) {
      var toggle = dd.querySelector('.um-trigger');
      if (toggle && toggle.contains(e.target)) {
        dd.classList.toggle('open');
      } else if (!dd.contains(e.target)) {
        dd.classList.remove('open');
      }
    }
    // chips 筛选
    var chip = e.target.closest('[data-chip]');
    if (chip) {
      var box = chip.closest('.chips');
      if (box) {
        box.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
        chip.classList.add('active');
      }
    }
  });
})();

// 轻量 Toast 通知（替代阻塞式 alert）
function toast(msg) {
  var el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:9999;' +
    'background:rgba(15,23,42,0.92);color:#fff;padding:11px 20px;border-radius:12px;' +
    'font-size:0.88rem;box-shadow:0 10px 30px -8px rgba(0,0,0,0.4);' +
    'transition:opacity .3s;opacity:0;';
  document.body.appendChild(el);
  requestAnimationFrame(function () { el.style.opacity = '1'; });
  setTimeout(function () {
    el.style.opacity = '0';
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
  }, 2200);
}

// 通用模态框
function showModal(title, html) {
  var ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);z-index:9998;display:flex;align-items:center;justify-content:center;padding:20px;';
  var box = document.createElement('div');
  box.style.cssText = 'background:#fff;border-radius:16px;max-width:520px;width:100%;max-height:80vh;overflow:auto;box-shadow:0 24px 60px -20px rgba(0,0,0,0.4);';
  box.innerHTML = '<div style="padding:16px 20px;border-bottom:1px solid #eef1f6;display:flex;justify-content:space-between;align-items:center;">' +
    '<div style="font-weight:700;font-size:1rem;">' + (title || '') + '</div>' +
    '<button type="button" style="border:none;background:none;font-size:1.3rem;cursor:pointer;color:#94a3b8;line-height:1;" onclick="this.closest(\'div\').parentNode.parentNode.remove()">&times;</button></div>' +
    '<div style="padding:18px 20px;">' + html + '</div>';
  ov.appendChild(box);
  ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
}

// 侧栏折叠 + 移动端抽屉
(function () {
  function setup() {
    var sb = document.querySelector('.sidebar');
    if (!sb) return;

    // 主题切换
    var themeBtn = document.getElementById('themeToggle');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-sxz-theme') === 'dark';
      document.documentElement.setAttribute('data-sxz-theme', dark ? 'light' : 'dark');
      themeBtn.innerHTML = dark ? '<i class="fas fa-moon"></i>' : '<i class="fas fa-sun"></i>';
      try { localStorage.setItem('sxz_theme', dark ? 'light' : 'dark'); } catch (e) {}
    });
    // 全屏
    var fsBtn = document.getElementById('fullscreenBtn');
    if (fsBtn) fsBtn.addEventListener('click', function () {
      if (document.fullscreenElement) { document.exitFullscreen(); }
      else { document.documentElement.requestFullscreen(); }
    });

    // 顶栏用户菜单（个人中心 / 登出）
    var tbUser = document.getElementById('tbUser');
    var tbUserBtn = document.getElementById('tbUserBtn');
    if (tbUser && tbUserBtn) {
      tbUserBtn.addEventListener('click', function (e) { e.stopPropagation(); tbUser.classList.toggle('open'); });
      document.addEventListener('click', function (e) { if (!tbUser.contains(e.target)) tbUser.classList.remove('open'); });
    }

    // 折叠按钮
    var collapseBtn = document.getElementById('sidebarCollapseBtn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        var collapsed = !sb.classList.contains('nav-collapsed');
        sb.classList.toggle('nav-collapsed', collapsed);
        document.body.classList.toggle('nav-sidebar-collapsed', collapsed);
        try { localStorage.setItem('sidebar_collapsed', collapsed ? '1' : '0'); } catch (e) {}
      });
    }

    // 移动端抽屉
    var toggle = document.getElementById('mobileNavToggle');
    var mask = document.querySelector('.sx-nav-mask');
    if (!mask) {
      mask = document.createElement('div');
      mask.className = 'sx-nav-mask';
      document.body.appendChild(mask);
    }
    function close() {
      sb.classList.remove('mobile-open');
      document.body.classList.remove('nav-drawer-open');
      mask.classList.remove('show');
    }
    function open() {
      sb.classList.add('mobile-open');
      document.body.classList.add('nav-drawer-open');
      mask.classList.add('show');
    }
    if (toggle) toggle.addEventListener('click', open);
    mask.addEventListener('click', close);
    sb.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
