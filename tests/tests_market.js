// 寄賣所（market.js）
'use strict';
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_mk_tmp';
const E = require(ROOT + '/src/engine'), MK = require(ROOT + '/src/market'), I = require(ROOT + '/src/items'), H = require(ROOT + '/src/hooks'), P = require(ROOT + '/src/party');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || info === undefined ? '' : '  ' + info}`); };
require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const world = { chars: {} };
P.setWorld ? P.setWorld(world) : 0;
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
const A = mk('sa'), B = mk('sb'), N = mk('newbie');
H.run('worldLoad', process.env.DATA_DIR, world);
MK._reset();
A.maxFloor = 5; B.maxFloor = 5; A.money = 0; B.money = 100000;
const it = I.rollDrop(() => Math.random(), 4, true, 1) || I.rollDrop(() => .5, 4, true, 1);
A.inv.push(it);
const fl = MK.floorOf({ kind: 'gear', it });
t('小號擋住：沒到 B3 不能上架', /B3/.test(E.command(N, { a: 'mk_list', kind: 'gear', id: N.inv[0] && N.inv[0].id, price: 100 }) || ''));
t('低於商店價不能上架', /最低/.test(E.command(A, { a: 'mk_list', kind: 'gear', id: it.id, price: Math.max(1, fl - 1) }) || '') || fl <= 1);
t('上架', E.command(A, { a: 'mk_list', kind: 'gear', id: it.id, price: fl * 3 }) === null && !A.inv.includes(it));
t('上架日誌帶【寄賣所】', A.log.some((l) => /【寄賣所】/.test(l.s) && /掛上/.test(l.s)), A.log.map((l) => l.s).slice(-3));
const L = MK.M.list[0];
t('不能買自己的', /自己/.test(E.command(A, { a: 'mk_buy', id: L.id }) || ''));
A.loc = { f: 3, zone: 'main' }; A.state = 'hunt';
B.log = [];
t('B 買下', E.command(B, { a: 'mk_buy', id: L.id }) === null && B.inv.some((x) => x.n === it.n) && B.money === 100000 - fl * 3);
t('購買日誌帶【寄賣所】', B.log.some((l) => /【寄賣所】/.test(l.s) && /買下/.test(l.s)), B.log.map((l) => l.s));
t('賣家不在地面：錢先放待領', A.money === 0 && MK.M.pay.sa && MK.M.pay.sa.money === fl * 3 - Math.floor(fl * 3 * MK.FEE));
A.loc = { town: true }; A.state = 'town'; A.log = [];
H.merge('view', A);
t('回到地面：入帳', A.money === fl * 3 - Math.floor(fl * 3 * MK.FEE) && !MK.M.pay.sa, A.money);
t('入帳日誌帶【寄賣所】', A.log.some((l) => /【寄賣所】/.test(l.s) && /賣給了/.test(l.s)), A.log.map((l) => l.s));
// 素材、石頭
A.mats = { '': 10 }; A.ws = { enh: 3 };
t('素材上架（部分數量）', E.command(A, { a: 'mk_list', kind: 'mat', name: '', q: 4, price: 9999 }) === null && A.mats[''] === 6);
t('石頭上架', E.command(A, { a: 'mk_list', kind: 'stone', name: 'enh', q: 2, price: 1000 }) === null && A.ws.enh === 1);
t('超過持有不能上架', /只有/.test(E.command(A, { a: 'mk_list', kind: 'stone', name: 'enh', q: 5, price: 99999 }) || ''));
const st = MK.M.list.find((l) => l.kind === 'stone');
t('買石頭', E.command(B, { a: 'mk_buy', id: st.id }) === null && B.ws.enh === 2);
const mt = MK.M.list.find((l) => l.kind === 'mat');
t('下架：退回倉庫', E.command(A, { a: 'mk_cancel', id: mt.id }) === null && A.mats[''] === 10);
t('地城裡不能買', (B.loc = { f: 1, zone: 'main' }, /地面/.test(E.command(B, { a: 'mk_buy', id: 1 }) || '')));
B.loc = { town: true };
// 過期
const it2 = I.rollDrop(() => .3, 3, true, 1); A.inv.push(it2);
E.command(A, { a: 'mk_list', kind: 'gear', id: it2.id, price: MK.floorOf({ kind: 'gear', it: it2 }) });
MK.M.list[MK.M.list.length - 1].at -= 4 * 24 * 3600 * 1000;
H.run('worldTick', world);
H.merge('view', A);
t('過期：退回背包', A.inv.includes(it2) && !MK.M.list.length, JSON.stringify(MK.M.list.length));
// 存讀檔
E.command(A, { a: 'mk_list', kind: 'stone', name: 'enh', q: 1, price: 500 });
H.run('worldSave', process.env.DATA_DIR, world);
const ver = MK.M.list.length; MK._reset(); H.run('worldLoad', process.env.DATA_DIR, world);
t('存檔後讀回來', MK.M.list.length === ver && ver === 1);
// 畫面
E.command(B, { a: 'mk_open' });
const v = H.merge('view', B);
t('畫面有完整清單', v.mk && v.mk.full && v.mk.full.list.length === 1 && !v.mk.full.list[0].mine);
// 介面的最低總價（market_ui.js minOf）＝伺服器 floorOf：照預填的價格、任何數量都上得了架
{
  const C = mk('sc'); C.maxFloor = 5; C.loc = { town: true }; C.state = 'town';
  const mn = Object.keys(require(ROOT + '/src/data').DROPS).flatMap((k) => require(ROOT + '/src/data').DROPS[k].map((x) => x[0]))[0];
  C.mats = { [mn]: 7 }; C.ws = { enh: 5 }; C._mkV = null;
  E.command(C, { a: 'mk_open' }); const sv = H.merge('view', C), S = sv.mk && sv.mk.full && sv.mk.full.sell;
  t('上架選單有素材和石頭', !!(S && S.mat.length && S.stone.length));
  const minOf = (k, o, q) => (k === 'gear' ? Math.max(1, o.p) : k === 'mat' ? Math.max(1, Math.ceil(o.p * q)) : Math.max(1, o.p * q));
  if (S) for (const k of ['mat', 'stone']) for (const q of [1, 3]) {
    const o = S[k][0], lo = minOf(k, o, q);
    t(`${k} ×${q}：最低價和伺服器一致`, lo === MK.floorOf({ kind: k, name: o.name, q }), lo + ' vs ' + MK.floorOf({ kind: k, name: o.name, q }));
    t(`${k} ×${q}：低一塊被擋`, lo <= 1 || /最低/.test(E.command(C, { a: 'mk_list', kind: k, name: o.name, q, price: lo - 1 }) || ''));
  }
}
console.log(`\n${pass} 通過，${fail} 失敗`);
require('fs').rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
