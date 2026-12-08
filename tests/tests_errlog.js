'use strict';
// 伺服器把錯誤（含瀏覽器回報的畫面錯誤）也寫進記錄檔：終端機捲走或關掉後還查得到（使用者 12-09 眷族頁空白，錯誤只在終端）
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const WS = require('ws');
const ROOT = path.join(__dirname, '..'), PORT = Number(process.env.ORARIO_ERRLOG_TEST_PORT || 8793);
const DIR = path.join(__dirname, 'P_errlog_tmp'); fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const LOG = path.join(DIR, 'errors.log');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1', ERR_LOG: LOG }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; srv.stdout.on('data', (d) => { out += d; }); srv.stderr.on('data', (d) => { out += d; });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 50 && !/http:\/\//.test(out); i++) await W(100);
  const ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', token: 'errlogtest00000000001' }));
  await W(300);
  ws.send(JSON.stringify({ t: 'cerr', s: 'fam:exp: ReferenceError: 測試用的錯\n    at pexpHtml (world_ui.js:449:13)' }));
  ws.send(JSON.stringify({ t: 'cerr', s: 'fam:exp: ReferenceError: 測試用的錯\n    at pexpHtml (world_ui.js:449:13)' })); // 一分鐘內同一個錯只記一次
  for (let i = 0; i < 30 && !fs.existsSync(LOG); i++) await W(100);
  const s = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
  t('瀏覽器的錯有寫進記錄檔', /瀏覽器.*測試用的錯/.test(s), s.slice(0, 200));
  t('有時間戳', /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \[出錯\]/.test(s), s.slice(0, 40));
  t('有出錯的位置', /pexpHtml/.test(s));
  t('同一個錯一分鐘內只記一次', (s.match(/測試用的錯/g) || []).length === 1, (s.match(/測試用的錯/g) || []).length);
  t('沒指定 ERR_LOG 時預設寫到 logs/（不進 git）', /^logs\/$/m.test(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')));
  ws.close(); srv.kill();
  console.log(`errlog: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL', e); srv.kill(); process.exit(1); });
