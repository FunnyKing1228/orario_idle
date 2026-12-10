'use strict';
// V4 其他開銷：治療院、宴會（使用者 12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_expn_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('ex', 'ex', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 2; c.money = 0; world.chars.ex = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), S = A.famState('hestia'), X = WM._expn, cmd = (m) => H.first('command', c, m);
// 給赫斯緹雅幾個家人
const npcs = A.W.npcs.filter((n) => n.fam !== 'hestia' && !n.dead).slice(0, 3); for (const n of npcs) { n.fam = 'hestia'; n.st = 'town'; }
const mem = A.npcMembers('hestia'); t('有家人', mem.length >= 3, mem.length);
// 治療院
const h = mem[0]; h.st = 'hurt'; h.rest = 10; h.lv = 2; const v = X.healCost(h);
t('價錢照等級和天數', v === 400 * 2 * 10, v);
S.fund = 0; t('錢不夠', /不夠/.test(cmd({ a: 'w_heal', id: h.id })));
S.fund = v + 500; t('送治療院', cmd({ a: 'w_heal', id: h.id }) === null && h.st === 'town' && S.fund === 500);
t('沒人受傷', /沒有受傷/.test(cmd({ a: 'w_heal' })));
mem[1].st = 'hurt'; mem[1].rest = 3; mem[2].st = 'hurt'; mem[2].rest = 5; S.fund = 0; c.money = 1e6;
const tot = X.healCost(mem[1]) + X.healCost(mem[2]); t('全部一起、資金不夠從自己', cmd({ a: 'w_heal' }) === null && mem[1].st === 'town' && mem[2].st === 'town' && c.money === 1e6 - tot);
// 宴會
const fc = X.feastCost('hestia'); t('宴會價錢：至少 1 萬', fc >= 10000 && fc === Math.max(10000, 3000 * mem.length));
const aff0 = mem.map((n) => (c.wd.aff || {})[n.id] || 0); S.fund = 1e6;
t('辦宴會', cmd({ a: 'w_feast' }) === null && S.fund === 1e6 - fc);
t('全家好感 +6', mem.every((n, i) => (c.wd.aff[n.id] || 0) >= aff0[i] + 6), mem.map((n) => c.wd.aff[n.id]));
t('7 天一次', /再等/.test(cmd({ a: 'w_feast' })));
const v2 = WM._pvp.heavyView(c).my.expn; t('畫面資料', v2 && v2.feastIn === 7 && v2.spent.length === 3 && v2.spent[0].k === '宴會', v2);
c.loc = { f: 3 }; t('要在地面', /地面/.test(cmd({ a: 'w_feast' }))); c.loc = { town: true };
// 隔天宿醉餘韻：只敘事、不再加好感
{ c.wd.god = 'hestia'; S.feastD = WM.clock().day - 1; delete c.feastEchoSaw; c.log = [];
  const aff1 = mem.map((n) => (c.wd.aff || {})[n.id] || 0);
  H.run('town', c, false);
  t('宴會隔日餘韻', c.feastEchoSaw === S.feastD && c.log.some((l) => /宴會/.test(l.s) && /酒氣|夠吵/.test(l.s)), c.log.map((l) => l.s).slice(-3));
  t('餘韻不加好感', mem.every((n, i) => (c.wd.aff[n.id] || 0) === aff1[i]), mem.map((n) => c.wd.aff[n.id]));
  const n0 = c.log.length; H.run('town', c, false);
  t('餘韻不重複', !c.log.slice(n0).some((l) => /宴會/.test(l.s))); // 城裡隨機閒話不算
  S.feastD = WM.clock().day; delete c.feastEchoSaw; c.log = [];
  WM._expn.feastEcho(c);
  t('當天不唸宿醉', !c.feastEchoSaw && !c.log.some((l) => /酒氣|夠吵/.test(l.s))); }
c.wd.god = 'loki'; t('大眷族不能', /團長/.test(cmd({ a: 'w_feast' })));
console.log(`expn: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
