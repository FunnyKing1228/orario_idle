'use strict';
// 學術交流祭預告：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-acannecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const AC = require('../src/academy');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const WD = require('../src/worlddata');
const host = WD.NATIONS.altena.n;
const c = E.newChar('aa', 'aa', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 7, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 410;
c.wd.inbox = []; c.acAnnEcho = null;
const money0 = c.money;
const day = WM.clock().day;
const sc = AC.S(); sc.st = 'idle'; sc.yr = 2;

AC.acAnnNotify(sc, day);
t('預告 inbox', (c.wd.inbox || []).some((m) => /【學術交流祭】/.test(m.s) && m.s.includes(host) && /天就到/.test(m.s)));
t('地城寫入 acAnnEcho', c.acAnnEcho && c.acAnnEcho.day === day, c.acAnnEcho);
t('預告不加錢', c.money === money0);

sc.st = 'ann';
c.loc = { town: true }; c.log = [];
AC.acAnnEcho(c);
t('回地面餘韻', !c.acAnnEcho && c.log.some((l) => /【學術交流祭】/.test(l.s) && /告示|帳篷|學者團/.test(l.s) && l.s.includes(host)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【學術交流祭】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【學術交流祭】/.test(l.s)).length === n0);

{ const o = E.newChar('ab', 'ab', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.acAnnEcho = null; o.money = 70;
  AC.acAnnNotify(sc, day);
  t('地面當下不寫 acAnnEcho', !o.acAnnEcho, o.acAnnEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /學者團/.test(m.s)));
  t('地面不加錢', o.money === 70);
}

{ const o = E.newChar('ac', 'ac', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.acAnnEcho = null;
  AC.acAnnNotify(sc, day);
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.acAnnEcho);
}

c.acAnnEcho = { day: day - 2, yr: 1 }; c.log = []; sc.st = 'ann';
AC.acAnnEcho(c);
t('過期清掉不唸', !c.acAnnEcho && !c.log.some((l) => /【學術交流祭】/.test(l.s)));

c.acAnnEcho = { day, yr: 1 }; c.loc = { f: 2, zone: 'main' }; c.log = [];
AC.acAnnEcho(c);
t('地城內不唸', !!c.acAnnEcho && !c.log.some((l) => /【學術交流祭】/.test(l.s)));

{ const o = E.newChar('ad', 'ad', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.log = []; o.acAnnEcho = { day, yr: 3 }; o.acFestYr = 0;
  sc.st = 'on'; sc.yr = 3;
  AC.acAnnEcho(o);
  t('已開幕清掉不唸預告', !o.acAnnEcho && !o.log.some((l) => /告示|快到了/.test(l.s)));
}

// onDay 整合
{ const o = E.newChar('ae', 'ae', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.acAnnEcho = null; o.money = 55;
  const sc2 = AC.S(); sc2.st = 'idle'; sc2.at = day + AC.AC.ann; sc2.yr = 5;
  try { require('./world')._nat.natW().altena.rel = 0; } catch (e) {}
  AC.onDay(day);
  t('onDay 進 ann', sc2.st === 'ann', sc2.st);
  t('onDay 寫 echo', o.acAnnEcho && (o.wd.inbox || []).some((m) => /學術交流祭/.test(m.s)), o.acAnnEcho);
  t('onDay 不加錢', o.money === 55);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
