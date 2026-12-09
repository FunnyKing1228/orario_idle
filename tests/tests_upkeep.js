'use strict';
// V2 設施維護費、公會週稅的顯示（使用者 12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_upkeep_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), U = WM._up;
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('up', 'up', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 2; world.chars.up = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const A = WM._api(), s = A.famState('hestia'), { day } = A.clock();
t('越高級越貴', U.upOf('hall', 3) > U.upOf('hall', 2) && U.upOf('hall', 2) > U.upOf('hall', 1) && U.upOf('hall', 0) === 0);
t('＝累計建造費的 1%', U.upOf('hall', 2) === Math.round((25000 + 80000) * .01), U.upOf('hall', 2));
s.home = { hall: 2, pharmacy: 1, forge: 1 }; s.fund = 100000; s.due = 0;
const tot = U.upkeepOf(s).reduce((a, x) => a + x.v, 0);
U.payUpkeep('hestia', day); t('從資金扣', s.fund === 100000 - tot && !s.due && s.upLast.paid === tot, [s.fund, tot]);
s.fund = 100; U.payUpkeep('hestia', day + 1); t('不夠就欠著', s.fund === 0 && s.due === tot - 100, s.due);
t('寄信說欠款', c.wd.inbox.some((x) => x.s.includes('付不出設施的維護費')));
c.wd.dc = 0; const p0 = c.potions, e0 = (c.ws && c.ws.enh) || 0; WM._pvp && H.run; require(ROOT + '/src/world');
// dailyClaim 是在 daily 裡叫的；這裡直接跑一天
const due0 = s.due; s.fund = 0; WM.W.sec += 0; c.wd.dc = 0;
const v = WM._pvp.heavyView(c); t('畫面：維護費清單、欠款、稅', v.my && v.my.upkeep && v.my.upkeep.tot === tot && v.my.upkeep.due === due0 && v.my.tax && v.my.tax.next > day, v.my && [v.my.upkeep, v.my.tax]);
t('設施列：現在和下一級的維護費', v.my.home.find((x) => x.k === 'hall').up === U.upOf('hall', 2) && v.my.home.find((x) => x.k === 'hall').upN === U.upOf('hall', 3));
s.fund = 1e6; U.payUpkeep('hestia', day + 2); t('資金夠了先補欠款', !s.due && s.fund === 1e6 - tot - due0, [s.fund, s.due]);
// 欠款時配給停
s.due = 5000; s.fund = 0; c.wd.dc = 0; c.log = []; const pot0 = c.potions;
for (let i = 0; i < 24; i++) { WM.W.sec += WM.HOUR; WM._hourly(); }
t('欠款期間藥房不給藥水', c.potions === pot0 && s.due > 5000 && c.log.some((l) => l.s.includes('爐子是冷的')), [c.potions, pot0, s.due]);
s.fund = 1e7; c.wd.dc = 0; for (let i = 0; i < 24; i++) { WM.W.sec += WM.HOUR; WM._hourly(); } t('付清後配給恢復', !s.due && c.potions > pot0, [s.due, c.potions]);
t('大眷族不用付', (() => { const L = A.famState('loki'); return !L.upLast; })());
console.log(`upkeep: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
