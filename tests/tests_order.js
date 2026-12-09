'use strict';
// 委託單（K4 二）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_od_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), D = require(ROOT + '/src/data'), SM = require(ROOT + '/src/smith'), F = require(ROOT + '/src/fun'), MK = require(ROOT + '/src/market'), PY = require(ROOT + '/src/party');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.loc = { town: true }; world.chars[id] = c; return c; };
H.run('worldLoad', process.env.DATA_DIR, world);
MK._reset();
const S = mk('smith1'), B = mk('buyer1');
S.devPick = true; F.pickDev(S, 'smith');
const gk = Object.keys(D.GEAR).find((k) => D.GEAR[k].src === 'craft' && D.GEAR[k].slot === 'weapon');
const need = E.craftNeed(D.GEAR[gk], 'fine'), min = Math.round(need.cost * .5);
B.mats = {}; for (const [n, q] of Object.entries(need.need)) B.mats[n] = q; B.money = 1e6;
const cmd = (c, m) => H.first('command', c, m);
t('工錢太少會補到最低', cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: 1, p: ['crit'] }) === null && MK.M.orders[0].pay === min);
t('貼單有【委託】日誌', B.log.some((l) => /【委託】/.test(l.s || '') && /貼了一張委託/.test(l.s || '')), B.log.map((l) => l.s));
t('素材和工錢押著', Object.keys(B.mats).length === 0 && B.money === 1e6 - min);
t('不能貼正品', typeof cmd(B, { a: 'od_post', k: gk, q: 'plain' }) === 'string');
t('素材不夠不能貼', typeof cmd(B, { a: 'od_post', k: gk, q: 'fine' }) === 'string');
const o = MK.M.orders[0];
const N = mk('nosmith'); t('沒鍛冶不能接', typeof cmd(N, { a: 'od_take', id: o.id }) === 'string');
S.loc = { f: 3, zone: 'main' }; t('地城裡不能接', typeof cmd(S, { a: 'od_take', id: o.id }) === 'string'); S.loc = { town: true };
const sm0 = S.money, sn0 = S.smithN || 0;
t('接單', cmd(S, { a: 'od_take', id: o.id }) === null && S.money - sm0 === min && S.smithN === sn0 + 1);
t('接單有【委託】日誌', S.log.some((l) => /【委託】/.test(l.s || '') && /接下|打好了/.test(l.s || '')), S.log.map((l) => l.s));
t('交單餘韻', S.log.some((l) => /委託/.test(l.s) && /轉交|轉給委託人|下回也貼|學徒|工錢袋/.test(l.s)), S.log.map((l) => l.s));
t('委託消失', MK.M.orders.length === 0);
t('買家拿到（在線、在地面）', B.inv.some((it) => it.maker === S.name && it.lines[0].s === 'crit'), JSON.stringify(B.inv.map((i) => [i.maker, i.lines && i.lines.map((l) => l.s)])));
t('接單計次', S.wd.odN === 1);
// 撤下：退回
for (const [n, q] of Object.entries(need.need)) B.mats[n] = q;
const bm = B.money; cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: min });
{ const n0 = B.log.length;
  t('撤下退回', cmd(B, { a: 'od_cancel', id: MK.M.orders[0].id }) === null && B.money === bm && Object.entries(need.need).every(([n, q]) => B.mats[n] === q));
  t('撤下有【委託】日誌', B.log.slice(n0).some((l) => /【委託】/.test(l.s || '') && /撤下/.test(l.s || '')), B.log.slice(n0).map((l) => l.s)); }
// 過期退回（離線：待領）
cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: min }); B.online = false;
MK.M.orders[0].at -= 3 * 24 * 3600 * 1000; SM._odReset(); SM.odTick();
t('過期退回待領', MK.M.orders.filter((x) => !x.npc).length === 0 && MK.M.pay[B.id] && MK.M.pay[B.id].money === min);
B.online = true; MK.deliver(B); t('上線領回', B.money === bm && !MK.M.pay[B.id]);
// NPC 委託
MK.M.orders = []; SM._odReset(); MK.M.onpc = 0; SM.odTick();
const np = MK.M.orders.filter((x) => x.npc);
t('有鍛冶的人時 NPC 下單', np.length === 1, JSON.stringify(MK.M.orders));
if (np[0]) { const m0 = S.money; S.log = []; t('接 NPC 單', cmd(S, { a: 'od_take', id: np[0].id }) === null && S.money > m0);
  t('NPC 交單餘韻', S.log.some((l) => /委託/.test(l.s) && /工錢袋|學徒|那種單子/.test(l.s)), S.log.map((l) => l.s)); }
SM._odReset(); SM.odTick(); t('NPC 單有間隔（30 分鐘一張）', MK.M.orders.filter((x) => x.npc).length === 0);
// 存檔：orders 跟著 market.json
H.run('worldSave', process.env.DATA_DIR); const j = JSON.parse(fs.readFileSync(process.env.DATA_DIR + '/market.json')); t('存檔有 orders', Array.isArray(j.orders));
// view
const v = H.merge('view', S); t('view od', v.od && v.od.can === true);
// 接單累積稱號
{ S.wd.odN = 2; S.wd.odT = []; S.log = [];
  for (const [n, q] of Object.entries(need.need)) B.mats[n] = (B.mats[n] || 0) + q;
  cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: min });
  t('第 3 張委託稱號', cmd(S, { a: 'od_take', id: MK.M.orders[0].id }) === null && S.wd.odN === 3 && (S.wd.odT || []).includes('接過委託的鍛冶') && S.log.some((l) => /接過委託的鍛冶/.test(l.s)));
  S.wd.odN = 9; S.log = [];
  for (const [n, q] of Object.entries(need.need)) B.mats[n] = (B.mats[n] || 0) + q;
  cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: min });
  t('第 10 張委託稱號', cmd(S, { a: 'od_take', id: MK.M.orders[0].id }) === null && S.wd.odN === 10 && (S.wd.odT || []).includes('公會指名的鍛冶'));
  const nTitle = S.log.filter((l) => /公會指名的鍛冶/.test(l.s)).length;
  S.wd.odN = 9;
  for (const [n, q] of Object.entries(need.need)) B.mats[n] = (B.mats[n] || 0) + q;
  cmd(B, { a: 'od_post', k: gk, q: 'fine', pay: min });
  cmd(S, { a: 'od_take', id: MK.M.orders[0].id });
  t('委託稱號不重複', S.wd.odT.filter((x) => x === '公會指名的鍛冶').length === 1 && S.log.filter((l) => /公會指名的鍛冶/.test(l.s)).length === nTitle);
  const ov = SM.odView(S); t('odView 稱號', (ov.titles || []).includes('公會指名的鍛冶') && ov.odN >= 10);
}
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
