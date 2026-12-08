'use strict';
// 伺服器不會被壞掉的訊息弄掛：亂送各種格式錯的指令，伺服器還活著、另一個人照常收到畫面
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WS = require(ROOT + '/node_modules/ws');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-robust-')), PORT = Number(process.env.ORARIO_ROBUST_TEST_PORT || 8798);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
let exited = null, errs = ''; srv.on('exit', (c) => { exited = c; }); srv.stderr.on('data', (d) => { errs += d; });
function client(tok, name) {
  const o = { n: 0, errs: 0 };
  o.ready = new Promise((res) => {
    const ws = o.ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token: tok })));
    ws.on('error', () => {});
    ws.on('message', (b) => { const m = JSON.parse(b); if (m.t === 'create') ws.send(JSON.stringify({ t: 'create', name, weapon: 'sword' })); else if (m.t === 's') { o.n++; res(); } else if (m.t === 'err') o.errs++; });
  });
  return o;
}
(async () => {
  try {
    for (let i = 0; i < 40; i++) { await sleep(250); try { await new Promise((res, rej) => { const w = new WS(`ws://127.0.0.1:${PORT}/ws`); w.on('open', () => { w.close(); res(); }); w.on('error', rej); }); break; } catch (_) {} }
    const A = client('robustA01', '亂按的'), B = client('robustB01', '旁觀的');
    await Promise.all([A.ready, B.ready]);
    // 從伺服器和各模組收集所有指令名稱，每個都用奇怪的參數送幾次
    const src = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const acts = [...new Set([...src.matchAll(/(?:case|m\.a ===) '([a-z_0-9]+)'/g)].map((x) => x[1]))];
    const junk = [{}, { id: null, f: null, k: null, q: null, name: null }, { id: {}, f: {}, k: {}, q: {}, name: {}, price: {} }, { id: [], f: [], k: [], ids: 'x', list: 5, off: 'x' }, { id: 'x'.repeat(500), f: -1e9, k: '__proto__', q: 1e18, price: NaN }];
    let sent = 0;
    for (const a of acts) for (const j of junk) { if (exited !== null) break; A.ws.send(JSON.stringify({ t: 'cmd', a, ...j })); sent++; if (sent % 40 === 0) await sleep(50); }
    A.ws.send('{not json'); A.ws.send(JSON.stringify({ t: 'say', s: { x: 1 } })); A.ws.send(JSON.stringify({ t: 'cmd' })); A.ws.send(JSON.stringify(null));
    await sleep(1500);
    t(`亂送 ${sent} 個指令（${acts.length} 種）後伺服器還活著`, exited === null, 'exit ' + exited + '\n' + errs.slice(-800));
    const b0 = B.n; await sleep(2000);
    t('另一個人照常收到畫面', B.n - b0 >= 3, B.n - b0);
    const caught = (errs.match(/\[出錯\]/g) || []).length;
    if (process.env.SHOW) console.log(errs);
    t('沒有任何指令讓伺服器出錯（有的話代表某個指令沒檢查參數）', caught === 0, errs.split('\n').filter((l) => /\[出錯\]|^\s+at /.test(l)).slice(0, 8).join('\n'));
  } catch (e) { fail++; console.error(e); }
  srv.kill(); await sleep(300); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
