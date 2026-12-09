/* 教师端外观运行时：夜间模式自动切换 + 页面背景/磨砂玻璃即时预览 */
(function () {
    var root = document.documentElement;
    var cfg = window.SXZNightConfig || { mode: 'off', auto_by: 'sun' };
    var timer = null;

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function localMinutes() {
        var d = new Date(Date.now() + (Number(cfg.tz_offset) || 0) * 1000 + new Date().getTimezoneOffset() * 60000);
        return d.getUTCHours() * 60 + d.getUTCMinutes();
    }

    function parseHHMM(v, fallback) {
        var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v || ''));
        return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
    }

    function isNightNow() {
        if (cfg.mode === 'on') return true;
        if (cfg.mode !== 'auto') return false;
        if (cfg.auto_by === 'time') {
            var start = parseHHMM(cfg.start, 19 * 60), end = parseHHMM(cfg.end, 7 * 60);
            var now = localMinutes();
            return start <= end ? (now >= start && now < end) : (now >= start || now < end);
        }
        var nowSec = Date.now() / 1000;
        if (cfg.sunrise && cfg.sunset) {
            return nowSec < cfg.sunrise || nowSec >= cfg.sunset;
        }
        var s = parseHHMM(cfg.start, 19 * 60), e = parseHHMM(cfg.end, 7 * 60), n = localMinutes();
        return s <= e ? (n >= s && n < e) : (n >= s || n < e);
    }

    function applyNight(active) {
        root.setAttribute('data-sxz-theme', active ? 'dark' : 'light');
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            var primary = getComputedStyle(root).getPropertyValue('--primary').trim() || '#4f7cf7';
            meta.setAttribute('content', active ? '#12151f' : primary);
        }
    }

    function tick() {
        if (cfg.mode !== 'auto') return;
        applyNight(isNightNow());
    }

    function schedule() {
        if (cfg.mode !== 'auto') return;
        if (timer) clearInterval(timer);
        timer = setInterval(tick, 60 * 1000);
    }

    function hexToRgb(hex) {
        hex = String(hex || '').replace('#', '');
        if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        if (hex.length !== 6) return '244,246,251';
        return parseInt(hex.substring(0, 2), 16) + ',' + parseInt(hex.substring(2, 4), 16) + ',' + parseInt(hex.substring(4, 6), 16);
    }

    function parseColor(value) {
        var m = /rgba?\(([^)]+)\)/.exec(String(value || ''));
        if (!m) return null;
        var p = m[1].split(',').map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }

    function luminance(c) {
        var f = function (v) {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }

    function contrast(a, b) {
        var l1 = luminance(a), l2 = luminance(b);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function canvasColor() {
        if (!cfg.bg_type || cfg.bg_type === 'default' || cfg.bg_type === 'image') return null;
        if (cfg.bg_type === 'gradient' && cfg.bg_gradient_css) {
            var stops = [], re = /#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)/g, m;
            while ((m = re.exec(cfg.bg_gradient_css))) {
                var c = parseColor(m[0]);
                if (m[0][0] === '#') {
                    var h = m[0].slice(1);
                    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
                    c = { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
                }
                if (c) stops.push(c);
            }
            if (stops.length) {
                var sum = stops.reduce(function (t, c) { return { r: t.r + c.r, g: t.g + c.g, b: t.b + c.b }; }, { r: 0, g: 0, b: 0 });
                return { r: sum.r / stops.length, g: sum.g / stops.length, b: sum.b / stops.length, a: 1 };
            }
        }
        return parseColor('rgb(' + hexToRgb(cfg.bg_color || '#eef2fb') + ')');
    }

    function onCanvas(el) {
        var e = el.parentElement;
        while (e && e !== document.body && e !== root) {
            var s = getComputedStyle(e);
            if (s.backgroundImage !== 'none') return false;
            var bg = parseColor(s.backgroundColor);
            if (bg && bg.a >= 0.6) return false;
            e = e.parentElement;
        }
        return true;
    }

    /** 自定义背景上的文字自动取浅色/深色，卡片内部不参与 */
    function applyCanvasContrast() {
        var bg = canvasColor();
        var className = 'sxz-canvas-text';
        root.querySelectorAll('.' + className).forEach(function (el) { el.classList.remove(className); });
        if (!bg) {
            root.removeAttribute('data-sxz-canvas');
            return;
        }
        var mode = luminance(bg) < 0.42 ? 'dark' : 'light';
        root.setAttribute('data-sxz-canvas', mode);
        var text = mode === 'dark' ? { r: 232, g: 237, b: 247, a: 1 } : { r: 31, g: 41, b: 55, a: 1 };
        var nodes = document.querySelectorAll('body *');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var tag = el.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META') continue;
            var hasText = false;
            for (var n = el.firstChild; n; n = n.nextSibling) {
                if (n.nodeType === 3 && n.textContent.trim().length > 1) { hasText = true; break; }
            }
            if (!hasText) continue;
            var cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.1) continue;
            var rect = el.getBoundingClientRect();
            if (!rect.width || !rect.height) continue;
            var fg = parseColor(cs.color);
            if (!fg) continue;
            if (fg.a < 1) {
                fg = {
                    r: fg.r * fg.a + bg.r * (1 - fg.a),
                    g: fg.g * fg.a + bg.g * (1 - fg.a),
                    b: fg.b * fg.a + bg.b * (1 - fg.a),
                    a: 1
                };
            }
            if (contrast(fg, bg) < 3 && onCanvas(el)) el.classList.add(className);
        }
    }

    /**
     * 应用页面背景与磨砂玻璃。
     * opts: {type, color, gradientCss, image, glass, blur, opacity}
     */
    function applyBackground(opts) {
        opts = opts || {};
        var type = opts.type || 'default';
        var color = opts.color || '#eef2fb';
        var bg = 'none';
        if (type === 'gradient' && opts.gradientCss) bg = opts.gradientCss;
        if (type === 'image' && opts.image) {
            bg = 'url("' + String(opts.image).replace(/"/g, '\\"') + '")';
            color = opts.color || '#10131c';
        }
        if (type === 'color') color = opts.color || color;
        root.style.setProperty('--sxz-page-bg', bg);
        root.style.setProperty('--sxz-page-color', color);
        root.setAttribute('data-sxz-bg', type === 'default' ? '0' : '1');

        cfg.bg_type = type;
        cfg.bg_color = color;
        cfg.bg_gradient_css = type === 'gradient' ? (opts.gradientCss || '') : '';

        var glass = !!opts.glass;
        root.setAttribute('data-sxz-glass', glass ? '1' : '0');
        if (opts.blur !== undefined) root.style.setProperty('--sxz-glass-blur', Math.max(0, Math.min(30, Number(opts.blur) || 0)) + 'px');
        if (opts.opacity !== undefined) root.style.setProperty('--sxz-glass-alpha', String(Math.max(20, Math.min(95, Number(opts.opacity) || 62)) / 100));
        applyCanvasContrast();
    }

    window.SXZAppearance = {
        applyNight: applyNight,
        isNightNow: isNightNow,
        applyBackground: applyBackground,
        applyCanvasContrast: applyCanvasContrast,
        config: cfg
    };

    // 首帧已由 appearance.php 内联脚本设置属性，这里只负责自动模式的持续判定
    schedule();

    var canvasTimer = null;
    function scheduleCanvas() {
        if (canvasTimer) clearTimeout(canvasTimer);
        canvasTimer = setTimeout(applyCanvasContrast, 200);
        if (!window.MutationObserver) return;
        var mo = new MutationObserver(function () {
            if (canvasTimer) clearTimeout(canvasTimer);
            canvasTimer = setTimeout(applyCanvasContrast, 200);
        });
        mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scheduleCanvas);
    } else {
        scheduleCanvas();
    }
})();
