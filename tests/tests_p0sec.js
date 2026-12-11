'use strict';
// P0 資安與資料正確性回歸測試：
// 1) 里維拉預覽不扣全服市價、實際賣出才扣
// 2) 寄賣所與公會賣素材擋原型屬性（toString / valueOf / hasOwnProperty）
// 3) 定時存檔（closing=false）不中斷即時團戰、不清空 PvP 戰報；重載自動清壞掉的大亂戰 live
// 4) 名冊／組隊／團戰對外只送 pubId，絕不外洩登入憑證 c.id，且可用 pubId 踢人／交隊長
// 5) WebSocket upgrade 擋跨站 Origin（防 CSWSH），同源與本機 Node 測試仍可連
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WS = require('ws');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.ORARIO_P0SEC_TEST_PORT || 8794);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-p0sec-'));
let pass = 0, fail = 0;
const t = (name, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', name, info === undefined ? '' : info); } };

const E = require(path.join(ROOT, 'src/engine'));
const H = E.H;
const WM = require(path.join(ROOT, 'src/world'));
const MK = require(path.join(ROOT, 'src/market'));
const PY = require(path.join(ROOT, 'src/party'));
const CO = require(path.join(ROOT, 'src/coop'));

// 準備世界與兩位玩家（id 模擬瀏覽器登入 token）
const c1 = E.newChar('tok_secretAlpha999', '甲冒險者', 'dagger');
const c2 = E.newChar('tok_secretBeta888', '乙冒險者', 'sword');
c1.online = true; c2.online = true;
c1.lv = 3; c2.lv = 3;
c1.maxFloor = 20; c2.maxFloor = 20;
c1.money = 50000; c2.money = 50000;
const world = { chars: { [c1.id]: c1, [c2.id]: c2 }, chat: [], news: [] };
H.run('worldLoad', DIR, world);
c1.wd.god = 'hestia'; c2.wd.god = 'loki';

// --- 1. 里維拉預覽不壓價，真正賣出才壓價 ---
{
  const mat = Object.keys(WM._api().W.mkt)[0];
  WM._api().W.mkt[mat] = 1.0;
  c1.loc = { f: 18, zone: 'rivira' }; c1.trip = null;
  c1.bag = { [mat]: 5 };
  for (let i = 0; i < 20; i++) E.view(c1);
  t('里維拉重複推畫面不壓低全服市價', WM._api().W.mkt[mat] === 1.0, WM._api().W.mkt[mat]);
  const err = E.command(c1, { a: 'rv_sell' });
  t('里維拉實際賣出成功', err === null, err);
  t('里維拉實際賣出才壓低市價', WM._api().W.mkt[mat] < 1.0, WM._api().W.mkt[mat]);
  c1.loc = { town: true };
}

// --- 2. 寄賣所與公會賣素材擋原型屬性 ---
{
  MK._reset();
  const money0 = c1.money;
  for (const bad of ['toString', 'valueOf', 'hasOwnProperty']) {
    const e1 = MK.list(c1, { kind: 'mat', name: bad, q: 10, price: 100 });
    t(`寄賣素材擋 ${bad}`, typeof e1 === 'string', e1);
    const e2 = MK.list(c1, { kind: 'stone', name: bad, q: 1, price: 100 });
    t(`寄賣石頭擋 ${bad}`, typeof e2 === 'string', e2);
    const e3 = E.sellMat(c1, bad);
    t(`公會賣素材擋 ${bad}`, typeof e3 === 'string', e3);
  }
  t('寄賣所沒有被憑空上架', MK.M.list.length === 0, MK.M.list.length);
  t('角色法利未受 NaN 污染', Number.isFinite(c1.money) && c1.money === money0, c1.money);
}

// --- 3. 30 秒定時存檔不中斷團戰、不清空 PvP 戰報；重載清壞 melee.live ---
{
  const W = WM._api().W;
  W.wars = [];
  const pvpErr = E.command(c1, { a: 'w_pvp', k: 'loki' });
  t('PvP 宣戰建立成功', pvpErr === null, pvpErr);
  const wPvp = W.wars.find((w) => w.pvp && w.phase !== 'done');
  wPvp.live = [{ t: 1, s: '雙方入場' }, { t: 2, s: '第一回合交鋒' }];

  // 另建一場進行中的即時團戰
  const wMass = { id: 999, a: 'miach', b: 'dian', phase: 'fight', pc: true, rule: 'mass', ruleN: '大型戰爭', until: W.sec + 1800, p: 0.5, went: [] };
  const dummyBat = { win: null, r: 0, all: [], A: [], B: [] };
  wMass.live = { B: dummyBat, cid: c1.id, meId: 'pc:' + E.pubId(c1), duelIds: [], lane: 1, phase: 'duel', nextAt: Date.now() + 60000, done: false };
  W.wars.push(wMass);

  // 定時存檔（closing = false）
  H.run('worldSave', DIR, world, false);
  t('定時存檔保留 PvP 戰報陣列', Array.isArray(wPvp.live) && wPvp.live.length === 2, wPvp.live);
  t('定時存檔不中斷進行中團戰', wMass.phase === 'fight' && !!wMass.live && !wMass.live.done, wMass.phase);
  const saved = JSON.parse(fs.readFileSync(path.join(DIR, 'world.json'), 'utf8'));
  const savedPvp = saved.wars.find((w) => w.id === wPvp.id);
  const savedMass = saved.wars.find((w) => w.id === wMass.id);
  t('world.json 保留 PvP 戰報', Array.isArray(savedPvp.live) && savedPvp.live.length === 2);
  t('world.json 略過不可序列化的團戰 live', savedMass.live === undefined, savedMass.live);

  // 模擬異常存檔殘留失去 method 的 melee.cur.live，重載應自動清除
  saved.melee = { cur: { id: 99, st: 'on', live: { R: { r: 1 }, done: false } }, seq: 1, next: null, last: null };
  fs.writeFileSync(path.join(DIR, 'world.json'), JSON.stringify(saved));
  H.run('worldLoad', DIR, world);
  t('重載清掉殘留壞掉的大亂戰 live', WM._api().W.melee.cur.live === null, WM._api().W.melee.cur.live);
  WM._api().W.melee.cur = null;
  t('重載保留 PvP 戰報陣列', Array.isArray(WM._api().W.wars.find((w) => w.id === wPvp.id).live));

  // 關機存檔（closing = true）仍不得清掉 PvP 戰報
  H.run('worldSave', DIR, world, true);
  const wPvp2 = WM._api().W.wars.find((w) => w.id === wPvp.id);
  t('關機存檔保留 PvP 戰報陣列', Array.isArray(wPvp2.live) && wPvp2.live.length === 2, wPvp2.live);
}

// --- 4. 對外公開 ID 不外洩登入憑證 c.id，且可用 pubId 操作組隊 ---
{
  CO._reset();
  c1.loc = { town: true }; c2.loc = { town: true };
  t('邀請組隊成功', CO.command(c1, { a: 'c_inv', n: c2.name }) === null);
  const invG = CO.view(c2).coInv[0].g;
  t('接受組隊成功', CO.command(c2, { a: 'c_acc', g: invG }) === null);

  // 強制重送 heavyView 檢查名冊與組隊資料
  const v1 = E.view(c1);
  const hv = WM._pvp.heavyView(c1);
  const raw = JSON.stringify({ v1, hv });
  t('view 與 heavyView 不含自己原始 token', !raw.includes('tok_secretAlpha999'));
  t('view 與 heavyView 不含隊友／其他玩家原始 token', !raw.includes('tok_secretBeta888'));
  const m2 = v1.px.co.mem.find((m) => m.n === c2.name);
  t('組隊成員 id 為 pubId', m2 && m2.id === E.pubId(c2) && m2.id !== c2.id, m2 && m2.id);
  const p2 = hv.roster.find((r) => r.pc && r.n === c2.name);
  t('名冊真人 id 為 pc:pubId', p2 && p2.id === 'pc:' + E.pubId(c2), p2 && p2.id);
  t('可用 pubId 執行踢人', CO.command(c1, { a: 'c_kick', id: E.pubId(c2) }) === null);
  t('踢人後隊伍已解散', !CO.grp(c1) && !CO.grp(c2));
}

// --- 5. WebSocket upgrade Origin 檢查（防 CSWSH） ---
const Wms = (ms) => new Promise((r) => setTimeout(r, ms));
const tryWS = (headers) => new Promise((resolve) => {
  const ws = new WS(`ws://127.0.0.1:${PORT}/ws`, headers ? { headers } : undefined);
  let done = false;
  const fin = (ok, code) => { if (done) return; done = true; try { ws.close(); } catch (_) {} resolve({ ok, code }); };
  ws.on('open', () => fin(true, 101));
  ws.on('unexpected-response', (_req, res) => fin(false, res.statusCode));
  ws.on('error', () => fin(false, 0));
  setTimeout(() => fin(false, -1), 3000);
});

(async () => {
  const srvDir = path.join(DIR, 'srv'); fs.mkdirSync(srvDir, { recursive: true });
  const srv = spawn('node', ['server.js', String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: srvDir, HOST: '127.0.0.1', ERR_LOG: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    for (let i = 0; i < 50 && !/http:\/\//.test(out); i++) await Wms(100);
    const rEvil = await tryWS({ Origin: 'https://evil.example' });
    t('跨站 Origin 被拒（403）', !rEvil.ok && rEvil.code === 403, JSON.stringify(rEvil));
    const rNull = await tryWS({ Origin: 'null' });
    t('null Origin 被拒（403）', !rNull.ok && rNull.code === 403, JSON.stringify(rNull));
    const rSame = await tryWS({ Origin: `http://127.0.0.1:${PORT}` });
    t('同源 Origin 放行', rSame.ok, JSON.stringify(rSame));
    const rNoOrig = await tryWS(null);
    t('本機 Node 測試無 Origin 仍放行', rNoOrig.ok, JSON.stringify(rNoOrig));
  } finally {
    srv.kill();
    await Wms(200);
    fs.rmSync(DIR, { recursive: true, force: true });
  }
  console.log(`p0sec: ${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.log('FAIL', e);
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(1);
});
