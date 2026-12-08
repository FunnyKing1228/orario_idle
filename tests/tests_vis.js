'use strict';
// 分頁切到背景：伺服器每 5 秒才推一次畫面；切回來馬上補一次，紀錄不會漏
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WS = require(ROOT + '/node_modules/ws');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-vis-')), PORT = Number(process.env.ORARIO_VIS_TEST_PORT || 8797);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
function client(tok, name) {
  const o = { n: 0, at: [], logs: 0 };
  o.ready = new Promise((res) => {
    const ws = o.ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token: tok })));
    ws.on('message', (b) => {
      const m = JSON.parse(b);
      if (m.t === 'create') ws.send(JSON.stringify({ t: 'create', name, weapon: 'sword' }));
      else if (m.t === 's') { o.n++; o.at.push(Date.now()); o.logs += (m.log || []).length; res(); }
    });
  });
  return o;
}
(async () => {
  try {
    for (let i = 0; i < 40; i++) { await sleep(250); try { await new Promise((res, rej) => { const w = new WS(`ws://127.0.0.1:${PORT}/ws`); w.on('open', () => { w.close(); res(); }); w.on('error', rej); }); break; } catch (_) {} }
    const A = client('visfront01', '前景'), B = client('visback01', '背景');
    await Promise.all([A.ready, B.ready]);
    B.ws.send(JSON.stringify({ t: 'vis', h: true })); await sleep(600);
    const a0 = A.n, b0 = B.n; await sleep(6000);
    const da = A.n - a0, db = B.n - b0;
    t('前景照常每 0.5 秒推一次', da >= 9, da);
    t('背景 6 秒只推一兩次', db >= 1 && db <= 2, db);
    const b1 = B.n, t0 = Date.now(); B.ws.send(JSON.stringify({ t: 'vis', h: false })); await sleep(300);
    t('切回來馬上補一次', B.n > b1 && B.at[B.at.length - 1] - t0 < 300, B.n - b1);
    await sleep(2000); t('切回來之後照常推', B.n - b1 >= 4, B.n - b1);
  } catch (e) { fail++; console.error(e); }
  srv.kill(); await sleep(300); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
