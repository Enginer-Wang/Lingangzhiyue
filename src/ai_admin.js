'use strict';
// ---------- 管理员：AI API 设置 / 连通性测试 / 余额查询 ----------
const ds = require('./deepseek');
const { json } = require('./util');

function state() {
  const cfg = ds.getConfig();
  return {
    configured: Boolean(cfg.apiKey),
    key_masked: ds.maskKey(cfg.apiKey),
    model: cfg.model,
    base_url: cfg.baseUrl,
    models_supported: ['deepseek-flash', 'deepseek-v4-pro'],
  };
}

function handleGet(req, res) {
  json(res, 200, { success: true, ...state() });
}

async function handleSave(req, res, body) {
  // api_key 留空表示不修改原 key
  const key = body.api_key != null ? String(body.api_key).trim() : '';
  if (key && !key.startsWith('sk-')) { json(res, 200, { success: false, error: 'API Token 应以 sk- 开头' }); return; }
  ds.saveConfig({
    api_key: key || undefined,
    model: body.model != null ? String(body.model).trim() : undefined,
    base_url: body.base_url != null ? String(body.base_url).trim() : undefined,
  });
  const test = await ds.testConnection();
  const balance = await ds.getBalance();
  json(res, 200, { success: true, ...state(), test, balance });
}

async function handleTest(req, res) {
  const test = await ds.testConnection();
  const balance = await ds.getBalance();
  json(res, 200, { success: true, test, balance, ...state() });
}

async function handleBalance(req, res) {
  const balance = await ds.getBalance();
  json(res, 200, { success: true, balance });
}

module.exports = { handleGet, handleSave, handleTest, handleBalance, state };
