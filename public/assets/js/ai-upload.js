/* AIUpload：AI 作业分析共用的前端工具 —— 图片自压缩 / 安全解析 JSON 响应 / 友好错误提示 */
(function () {
  'use strict';

  function fmtSize(n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1) + 'MB';
    return Math.max(1, Math.round(n / 1024)) + 'KB';
  }

  function dataUrlBytes(dataUrl) {
    var i = dataUrl.indexOf(',');
    return Math.floor((dataUrl.length - i - 1) * 3 / 4);
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('图片无法解码（格式不支持或文件已损坏）')); };
      img.src = url;
    });
  }

  /**
   * 把图片自压缩成适合 AI 解析的 JPEG dataURL：
   *  - 最长边 ≤ maxDim（默认 1800px）
   *  - 体积 ≤ maxBytes（默认 900KB，远低于 1MB 的传输极限）
   *  - 透明 PNG 先铺白底；逐步降质量 / 缩尺寸直到达标
   * 返回 Promise<{dataUrl, bytes, originalBytes, width, height}>
   */
  async function compressToDataUrl(file, opts) {
    opts = opts || {};
    var maxDim = opts.maxDim || 2200;
    var maxBytes = opts.maxBytes || 950 * 1024;
    if (!file) throw new Error('请选择图片');
    if (file.type && file.type.indexOf('image/') !== 0) throw new Error('请选择图片文件（jpg / png / webp）');
    var img = await loadImage(file);
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!w || !h) throw new Error('图片尺寸无效');

    var scale = Math.min(1, maxDim / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前浏览器不支持图片压缩');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);

    var quality = 0.86;
    var dataUrl = canvas.toDataURL('image/jpeg', quality);
    var guard = 0;
    while (dataUrlBytes(dataUrl) > maxBytes && guard < 12) {
      guard++;
      if (quality > 0.6) {
        quality = Math.max(0.5, quality - 0.1);
      } else {
        cw = Math.max(320, Math.round(cw * 0.82));
        ch = Math.max(320, Math.round(ch * 0.82));
        canvas.width = cw; canvas.height = ch;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        quality = 0.8;
      }
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (dataUrlBytes(dataUrl) > maxBytes) {
      throw new Error('图片过大，压缩后仍超过限制，请裁剪后重试');
    }
    return {
      dataUrl: dataUrl, width: cw, height: ch,
      bytes: dataUrlBytes(dataUrl), originalBytes: file.size || 0, compressed: true,
    };
  }

  /**
   * 安全读取 JSON 响应：服务器返回 HTML（网关错误页 / 登录页）时给出清楚的错误，
   * 而不是把 "Unexpected token '<'" 抛给用户。
   */
  async function readJsonResponse(resp) {
    var text = '';
    try { text = await resp.text(); }
    catch (e) { var er = new Error('读取服务器响应失败，请检查网络后重试'); er.retryable = true; throw er; }
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (data && typeof data === 'object') return data;
    var isHtml = /^\s*<(!doctype|html)/i.test(text);
    var err;
    if (isHtml) {
      err = new Error('服务器返回了 HTML 页面而不是 JSON（HTTP ' + resp.status + '）：可能是服务异常或登录已过期，请刷新页面后重试');
      err.isHtml = true;
    } else {
      err = new Error('服务器响应无法解析（HTTP ' + resp.status + '）：' + String(text || '空响应').slice(0, 80));
    }
    err.httpStatus = resp.status;
    err.retryable = resp.status >= 500 || isHtml;
    throw err;
  }

  /** 把底层异常翻译成用户能看懂的提示 */
  function describeError(err) {
    var m = (err && err.message) || String(err || '未知错误');
    var hs = err && err.httpStatus;
    if (hs === 401) return '登录状态已失效，请重新登录后再试';
    if (hs === 413) return '图片/请求体过大，请压缩后重试';
    if (hs === 429) return '请求太频繁或 AI 服务限流，请稍等片刻再试';
    if (hs && hs >= 500) return '服务器暂时出错（HTTP ' + hs + '），请稍后重试';
    if (/fetch failed|NetworkError|Failed to fetch|Load failed|网络/i.test(m)) return '网络连接失败，请检查网络后重试';
    if (/timeout|aborted|超时/i.test(m)) return 'AI 分析超时，请稍后重试（图片过大或题目太多时更容易超时）';
    if (/Unexpected token|is not valid JSON|非 JSON|JSON/i.test(m)) return m;
    return m;
  }

  window.AIUpload = {
    fmtSize: fmtSize,
    dataUrlBytes: dataUrlBytes,
    compressToDataUrl: compressToDataUrl,
    readJsonResponse: readJsonResponse,
    describeError: describeError,
  };
})();
