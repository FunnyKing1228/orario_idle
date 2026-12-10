'use strict';
// 維護欠費：地城裡錯過的人回地面一句餘韻（只敘事；欠款／停配給不變）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-dueecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const U = WM._up, A = WM._api();
const c = E.newChar('du', 'du', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 7, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const s = A.famState('hestia'), { day } = A.clock();
s.home = { hall: 2, pharmacy: 1, forge: 1 }; s.fund = 50; s.due = 0;
c.wd.inbox = []; c.dueEcho = null;
const dueNeed = U.upkeepOf(s).reduce((a, x) => a + x.v, 0);
U.payUpkeep('hestia', day);
t('欠款成立', s.due > 0 && s.fund === 0, s.due);
t('欠費 inbox', (c.wd.inbox || []).some((m) => /付不出設施的維護費/.test(m.s)));
t('地城寫入 dueEcho', c.dueEcho && c.dueEcho.due === s.due && c.dueEcho.fam, c.dueEcho);
const due0 = s.due, money0 = c.money;

c.loc = { town: true }; c.log = [];
U.dueEcho(c);
t('回地面餘韻', !c.dueEcho && c.log.some((l) => /本部門口|維護費欠了|鍛冶爐/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不改欠款不加錢', s.due === due0 && c.money === money0, [s.due, due0, c.money, money0]);
const n0 = c.log.filter((l) => /維護費欠了|鍛冶爐/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /維護費欠了|鍛冶爐/.test(l.s)).length === n0);

{ const o = E.newChar('dv', 'dv', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.dueEcho = null;
  s.due = 0; s.fund = 50;
  U.payUpkeep('hestia', day + 1);
  t('地面當下不寫 dueEcho', !o.dueEcho, o.dueEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /付不出設施的維護費/.test(m.s)));
}

c.dueEcho = { day: day - 2, fam: '測試眷族', due: 100 }; c.log = [];
U.dueEcho(c);
t('過期清掉不唸', !c.dueEcho && !c.log.some((l) => /維護費欠了|鍛冶爐/.test(l.s)));

c.dueEcho = { day, fam: '測試眷族', due: 100 }; c.loc = { f: 3, zone: 'main' }; c.log = [];
U.dueEcho(c);
t('地城內不唸', !!c.dueEcho && !c.log.some((l) => /維護費欠了|鍛冶爐/.test(l.s)));

t('upkeep 基線仍在', dueNeed > 0);

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
