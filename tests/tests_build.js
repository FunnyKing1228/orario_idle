'use strict';
// 前端更新時已連線的瀏覽器自動重新整理：伺服器在 hello 回版本，public/ 的檔案變了（穩定兩次輪詢）就廣播新版本
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), TMP = path.join(__dirname, 'P_build_tmp'), PUB = path.join(TMP, 'pub'), DATA = path.join(TMP, 'data'), PORT = Number(process.env.ORARIO_BUILD_TEST_PORT || 8791);
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), PUB, { recursive: true });
const WS = require(path.join(ROOT, 'node_modules', 'ws'));
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 等到條件成立（機器忙的時候輪詢會慢，固定等待容易誤判）
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await sleep(50); };
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DATA, PUB_DIR: PUB, BUILD_POLL_MS: '150', BUILD_SETTLE_MS: '400', HOST: '127.0.0.1' } });
const log = []; srv.stdout.on('data', (d) => log.push(String(d))); srv.stderr.on('data', (d) => log.push('ERR ' + d));
(async () => {
  await until(() => log.join('').includes(String(PORT)), 15000);
  const builds = [];
  const ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
  ws.on('message', (b) => { const m = JSON.parse(String(b)); if (m.t === 'build') builds.push(m.v); });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', token: 'buildtest' }));
  await until(() => builds.length >= 1); await sleep(600);
  t('hello 之後收到版本', builds.length === 1 && /^[0-9a-f]{10}$/.test(builds[0]), builds);
  t('檔案沒變：不會再送', builds.length === 1);
  const html = path.join(PUB, 'index.html'); fs.appendFileSync(html, '\n');
  await until(() => builds.length >= 2);
  t('改了檔案：送新版本', builds.length === 2 && builds[1] !== builds[0], builds);
  await sleep(600);
  t('之後穩定：只送一次', builds.length === 2, builds);
  // 新連線拿到的是新版本
  const ws2 = new WS(`ws://127.0.0.1:${PORT}/ws`); const b2 = [];
  ws2.on('message', (b) => { const m = JSON.parse(String(b)); if (m.t === 'build') b2.push(m.v); });
  await new Promise((r) => ws2.on('open', r)); ws2.send(JSON.stringify({ t: 'hello', token: 'buildtest2' })); await until(() => b2.length >= 1);
  t('新連線拿到新版本', b2[0] === builds[1], b2);
  // 用戶端：版本變了才重整
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  t('用戶端處理 build 訊息', /m\.t === 'build'/.test(app) && /location\.reload\(\)/.test(app));
  t('伺服器沒有錯誤', !log.some((l) => l.startsWith('ERR')), log.filter((l) => l.startsWith('ERR')).join('').slice(0, 300));
  ws.close(); ws2.close(); srv.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`build: ${pass} 通過，${fail} 失敗`); process.exit(fail ? 1 : 0);
})();
