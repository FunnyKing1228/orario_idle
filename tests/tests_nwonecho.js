'use strict';
// 外國開戰／切磋開打：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-nwonecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const N = WM._nw, W = WM.W, WD = require('../src/worlddata');
const natN = WD.NATIONS.rakia.n;
const c = E.newChar('no', 'no', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 8, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 600;
c.wd.inbox = []; c.nwOnEcho = null;
const money0 = c.money;
N.nwStart('rakia', 'war');
t('預告 inbox', (c.wd.inbox || []).some((m) => /【開戰】/.test(m.s) && m.s.includes(natN)));
t('預告不寫 nwOnEcho', !c.nwOnEcho, c.nwOnEcho);
c.wd.inbox = [];
W.nw.at = W.sec - 1;
N.nwHour();
t('開打進 on', W.nw && W.nw.st === 'on', W.nw && W.nw.st);
t('開打 inbox', (c.wd.inbox || []).some((m) => /【開戰】/.test(m.s) && /出陣/.test(m.s) && m.s.includes(natN)));
t('地城寫入 nwOnEcho', c.nwOnEcho && c.nwOnEcho.war && c.nwOnEcho.nat === natN, c.nwOnEcho);
t('開打不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
N.nwOnEcho(c);
t('回地面餘韻', !c.nwOnEcho && c.log.some((l) => /【城外戰場】/.test(l.s) && /城門/.test(l.s) && l.s.includes(natN)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【城外戰場】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【城外戰場】/.test(l.s)).length === n0);

{ const o = E.newChar('np', 'np', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.nwOnEcho = null; o.money = 100;
  N.nwStart('rakia', 'cup');
  W.nw.at = W.sec - 1; o.wd.inbox = [];
  N.nwHour();
  t('切磋地面不寫 echo', !o.nwOnEcho, o.nwOnEcho);
  t('切磋地面有 inbox', (o.wd.inbox || []).some((m) => /【切磋大會】/.test(m.s) && /上場/.test(m.s)));
  t('切磋不加錢', o.money === 100);
}

{ const o = E.newChar('nq', 'nq', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.nwOnEcho = null;
  N.nwStart('altena', 'cup');
  W.nw.at = W.sec - 1; o.wd.inbox = [];
  N.nwHour();
  t('切磋地城寫 echo', o.nwOnEcho && !o.nwOnEcho.war && o.nwOnEcho.nat === WD.NATIONS.altena.n, o.nwOnEcho);
  o.loc = { town: true }; o.log = [];
  N.nwOnEcho(o);
  t('切磋回地面餘韻', !o.nwOnEcho && o.log.some((l) => /【切磋大會】/.test(l.s) && /比武場/.test(l.s)), o.log.map((l) => l.s));
}

{ const o = E.newChar('nr', 'nr', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.nwOnEcho = null;
  N.nwOnNotify({ id: 9, k: 'rakia', kind: 'war' });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.nwOnEcho);
}

c.nwOnEcho = { day: WM.clock().day - 2, id: 1, nat: '甲', war: true }; c.log = [];
N.nwOnEcho(c);
t('過期清掉不唸', !c.nwOnEcho && !c.log.some((l) => /【城外戰場】/.test(l.s)));

c.nwOnEcho = { day: WM.clock().day, id: 1, nat: '甲', war: true }; c.loc = { f: 2, zone: 'main' }; c.log = [];
N.nwOnEcho(c);
t('地城內不唸', !!c.nwOnEcho && !c.log.some((l) => /【城外戰場】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
