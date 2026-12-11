'use strict';
// 學區開船：有眷族的人補 inbox；地面當場／地城錯過回地面再走 schLeaveEcho（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-schleavenotify-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const SC = require('../src/school');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const sc = SC.S();
sc.st = 'idle'; sc.yr = 3; sc.echo = 3; sc.echoDay = day; sc.fest = false; sc.stu = [];

const c = E.newChar('sl', 'sl', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 7, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 210;
c.wd.inbox = []; c.schEchoYr = 0; c.wd.schYr = 0; c.wd.schHostN = 0;
const money0 = c.money;

SC.schLeaveNotify(sc);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【學區】/.test(m.s) && /起錨|送行/.test(m.s)));
t('地城不當場餘韻', c.schEchoYr !== sc.echo && !c.log.some((l) => /紙屑|纜繩還散/.test(l.s)));
t('開船不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
SC.schLeaveEcho(c);
t('回地面餘韻', c.schEchoYr === sc.echo && c.log.some((l) => /【學區】/.test(l.s) && /紙屑|纜繩還散/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /紙屑|纜繩還散/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /紙屑|纜繩還散/.test(l.s)).length === n0);

{ const o = E.newChar('sm', 'sm', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schEchoYr = 0; o.log = []; o.money = 70;
  o.wd.schYr = 4; o.wd.schHostN = 2;
  const sc2 = SC.S(); sc2.st = 'idle'; sc2.echo = 4; sc2.echoDay = day; sc2.yr = 4;
  SC.schLeaveNotify(sc2);
  SC.schLeaveEcho(o);
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /起錨|送行/.test(m.s)));
  t('地面當場餘韻（接待過）', o.schEchoYr === sc2.echo && o.log.some((l) => /紙屑|揮手/.test(l.s)), o.log.map((l) => l.s));
  t('地面不加錢', o.money === 70);
}

{ const o = E.newChar('sn', 'sn', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.schEchoYr = 0;
  SC.schLeaveNotify(sc);
  t('無眷族不通知', !(o.wd.inbox || []).length);
}

// leave() 整合（空船：無學生應徵副作用）
{ const o = E.newChar('so', 'so', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schEchoYr = 0; o.money = 45; o.log = [];
  const sc3 = SC.S(); sc3.st = 'dock'; sc3.yr = 5; sc3.end = day; sc3.fest = true; sc3.stu = []; sc3.ret = [];
  SC.leave(sc3, day);
  t('leave 變 idle', sc3.st === 'idle' && !!sc3.echo);
  t('leave 地城 inbox', (o.wd.inbox || []).some((m) => /【學區】/.test(m.s) && /起錨/.test(m.s)));
  t('leave 不加錢', o.money === 45);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
