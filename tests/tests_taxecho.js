'use strict';
// 週稅：地城裡錯過的人回地面一句餘韻（只敘事；稅已扣過）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-taxecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const U = WM._up, A = WM._api();
const c = E.newChar('tx', 'tx', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.lv = 2; // 過 F 級家人門檻
const s = A.famState('hestia'), day = 7; // 神會日
s.pts = 800; s.fund = 100000; // F 級才收稅
c.wd.inbox = []; c.taxEcho = null; c.money = 0;
const fund0 = s.fund;
U.taxTake('hestia', day);
t('稅已扣', s.fund < fund0 && s.taxLast && s.taxLast.v > 0, [s.fund, fund0, s.taxLast]);
t('週稅 inbox', (c.wd.inbox || []).some((m) => /這週的稅/.test(m.s)));
t('地城寫入 taxEcho', c.taxEcho && c.taxEcho.tax === s.taxLast.v && c.taxEcho.fam, c.taxEcho);
const tax0 = s.taxLast.v, fund1 = s.fund;

c.loc = { town: true }; c.log = [];
U.taxEcho(c);
t('回地面餘韻', !c.taxEcho && c.log.some((l) => /【公會稅】/.test(l.s) && /櫃檯/.test(l.s) && /這週的稅/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不再扣稅不加錢', s.fund === fund1 && c.money === 0 && s.taxLast.v === tax0);
const n0 = c.log.filter((l) => /【公會稅】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【公會稅】/.test(l.s)).length === n0);

{ const o = E.newChar('ty', 'ty', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.taxEcho = null;
  s.fund = 100000;
  U.taxTake('hestia', day);
  t('地面當下不寫 taxEcho', !o.taxEcho, o.taxEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /這週的稅/.test(m.s)));
}

const today = WM.clock().day;
c.taxEcho = { day: today - 2, fam: '測試', tax: 10, rk: 'F' }; c.loc = { town: true }; c.log = [];
U.taxEcho(c);
t('過期清掉不唸', !c.taxEcho && !c.log.some((l) => /【公會稅】/.test(l.s)));

c.taxEcho = { day: today, fam: '測試', tax: 10, rk: 'F' }; c.loc = { f: 2, zone: 'main' }; c.log = [];
U.taxEcho(c);
t('地城內不唸', !!c.taxEcho && !c.log.some((l) => /【公會稅】/.test(l.s)));

s.fund = 100000; s.pts = 100; // H 級免
c.taxEcho = null; c.wd.inbox = [];
U.taxTake('hestia', day);
t('低階免稅不寫 echo', s.taxLast && s.taxLast.v === 0 && !c.taxEcho, s.taxLast);

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
