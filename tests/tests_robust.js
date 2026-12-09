'use strict';
// 伺服器不會被壞掉的訊息弄掛：幾種狀態的角色（新人在地面、Lv3 老手在地面、Lv3 在 B20 打怪）
// 各自亂送所有指令＋奇怪參數，伺服器要活著、旁人照收畫面、而且一次都不出錯（出錯代表某個指令沒檢查參數）
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WS = require(ROOT + '/node_modules/ws');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-robust-')), PORT = Number(process.env.ORARIO_ROBUST_TEST_PORT || 8798);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

// 事先寫好兩個老手的存檔
const ids = {};
{
  process.env.DATA_DIR = DIR;
  const E = require(ROOT + '/src/engine'), I = require(ROOT + '/src/items');
  for (const [k, w, deep] of [['rbvet', 'dagger', false], ['rbdeep', 'spear', true]]) {
    const c = E.newChar('tok_' + k, k.toUpperCase(), w);
    c.lv = 3; c.maxFloor = 25; c.money = 1e7; c.potions = 30; for (const s of E.STAT_KEYS) c.st[s] = 900;
    for (const sl of ['weapon', 'armor', 'head', 'neck', 'ring']) c.eq[sl] = I.makeItem(Math.random, { slot: sl, band: I.bandOf(20), q: 'rare', f: 20, wt: w });
    for (let i = 0; i < 6; i++) c.inv.push(I.makeItem(Math.random, { slot: ['weapon', 'armor', 'feet'][i % 3], band: I.bandOf(15), q: ['plain', 'fine', 'rare'][i % 3], f: 15, wt: w }));
    c.mats = { 哥布林的牙: 30 }; c.ws = { enh: 5 };
    if (deep) { c.loc = { f: 20, zone: require(ROOT + '/src/data').areaOf(20).k }; c.state = 'hunt'; c.hunt = true; }
    c.hp = E.stats(c).maxhp; ids[k] = c.inv.map((x) => x.id);
    fs.writeFileSync(path.join(DIR, 'tok_' + k + '.json'), JSON.stringify({ ...c, online: false }));
  }
}
const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
let exited = null, errs = ''; srv.on('exit', (c) => { exited = c; }); srv.stderr.on('data', (d) => { errs += d; });
function client(tok, name) {
  const o = { n: 0 };
  o.ready = new Promise((res) => {
    const ws = o.ws = new WS(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token: tok })));
    ws.on('error', () => {});
    ws.on('message', (b) => { const m = JSON.parse(b); if (m.t === 'create') ws.send(JSON.stringify({ t: 'create', name, weapon: 'sword' })); else if (m.t === 's') { o.n++; res(); } });
  });
  return o;
}
(async () => {
  try {
    for (let i = 0; i < 40; i++) { await sleep(250); try { await new Promise((res, rej) => { const w = new WS(`ws://127.0.0.1:${PORT}/ws`); w.on('open', () => { w.close(); res(); }); w.on('error', rej); }); break; } catch (_) {} }
    const P = [['robustA01', '新人', []], ['rbvet', '老手', ids.rbvet], ['rbdeep', '深層', ids.rbdeep]].map(([tok, n, it]) => ({ c: client(tok, n), n, it }));
    const B = client('robustB01', '旁觀的');
    await Promise.all([B.ready, ...P.map((p) => p.c.ready)]);
    const src = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const acts = [...new Set([...src.matchAll(/(?:case|m\.a ===) '([a-z_0-9]+)'/g)].map((x) => x[1]))];
    let sent = 0;
    for (const p of P) {
      p.c.ws.send(JSON.stringify({ t: 'cmd', a: 'w_pick', fam: 'hestia' })); await sleep(100);
      const junk = [{}, { id: null, f: null, k: null, q: null, name: null }, { id: {}, f: {}, k: {}, q: {}, name: {}, price: {} }, { id: [], f: [], k: [], ids: 'x', list: 5, off: 'x' },
        { id: 'x'.repeat(500), f: -1e9, k: '__proto__', q: 1e18, price: NaN }, { id: p.it[0], f: 3, k: 'x', q: -5, price: -1 }, { id: p.it[1], f: 999, q: 2.5, n: -3, v: 'y' }, { id: String(p.it[2]), off: true, to: 'zzz', wid: 'n1' }];
      for (const a of acts) for (const j of junk) { if (exited !== null) break; p.c.ws.send(JSON.stringify({ t: 'cmd', a, ...j })); sent++; if (sent % 40 === 0) await sleep(60); }
    }
    P[0].c.ws.send('{not json'); P[0].c.ws.send(JSON.stringify({ t: 'say', s: { x: 1 } })); P[0].c.ws.send(JSON.stringify({ t: 'cmd' })); P[0].c.ws.send(JSON.stringify(null));
    // 網頁：格式錯的網址、想跳出 public/ 的路徑
    const http = require('http');
    const get = (u) => new Promise((res) => { const r = http.get({ host: '127.0.0.1', port: PORT, path: u }, (x) => { x.resume(); x.on('end', () => res(x.statusCode)); }); r.on('error', (e) => res('ERR ' + e.code)); });
    t('格式錯的網址回 400、伺服器不會掛', (await get('/%E0%A4%A')) === 400 && (await get('/%')) === 400 && exited === null);
    for (const u of ['/../server.js', '/%2e%2e/server.js', '/..%2fserver.js', '/..%2f..%2fetc%2fpasswd', '/../public2/x', `/..%2f${path.basename(DIR)}%2ftok_rbvet.json`]) t(`跳不出 public/：${u}`, (await get(u)) === 404);
    t('正常的網頁照樣拿得到', (await get('/')) === 200 && (await get('/app.js')) === 200);
    await sleep(3000);
    t(`三種角色亂送 ${sent} 個指令（${acts.length} 種）後伺服器還活著`, exited === null, 'exit ' + exited + '\n' + errs.slice(-800));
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
