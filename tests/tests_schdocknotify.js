'use strict';
// 學區靠岸：有眷族的人補 inbox；地面當場氣氛；地城錯過回地面再走 schDockMood（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-schdocknotify-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const SC = require('../src/school');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const sc = SC.S();
sc.st = 'dock'; sc.yr = (sc.yr || 0) + 1; sc.end = day + SC.SCH.stay; sc.fest = false; sc.stu = [];

const c = E.newChar('sd', 'sd', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 5, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 190;
c.wd.inbox = []; c.schDockYr = 0;
const money0 = c.money;

SC.schDockNotify(sc);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【學區】/.test(m.s) && /靠岸|參訪/.test(m.s)));
t('地城不當場氣氛', c.schDockYr !== sc.yr && !c.log.some((l) => /纜繩|巴別塔/.test(l.s)));
t('靠岸不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
SC.schDockMood(c);
t('回地面氣氛', c.schDockYr === sc.yr && c.log.some((l) => /【學區】/.test(l.s) && /纜繩|巴別塔/.test(l.s)), c.log.map((l) => l.s));
t('氣氛不加錢', c.money === money0);
const n0 = c.log.filter((l) => /纜繩|巴別塔/.test(l.s)).length;
H.run('town', c, false);
t('氣氛不重複', c.log.filter((l) => /纜繩|巴別塔/.test(l.s)).length === n0);

{ const o = E.newChar('se', 'se', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schDockYr = 0; o.log = []; o.money = 55;
  const sc2 = SC.S(); sc2.st = 'dock'; sc2.fest = false; sc2.yr = (sc.yr || 0) + 1;
  SC.schDockNotify(sc2);
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /靠岸|參訪/.test(m.s)));
  t('地面當場氣氛', o.schDockYr === sc2.yr && o.log.some((l) => /纜繩|巴別塔/.test(l.s)));
  t('地面不加錢', o.money === 55);
}

{ const o = E.newChar('sf', 'sf', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.schDockYr = 0;
  const before = o.schDockYr;
  SC.schDockNotify(sc);
  t('無眷族不通知', !(o.wd.inbox || []).length && o.schDockYr === before);
}

// dock() 整合（避開 visitDay 塞參訪信：stu 空）
{ const o = E.newChar('sg', 'sg', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schDockYr = 0; o.money = 40; o.log = [];
  const sc3 = SC.S(); sc3.st = 'ann'; sc3.at = day; sc3.stu = []; sc3.ret = []; sc3.fest = false;
  SC.dock(sc3, day);
  t('dock 開學區停靠', sc3.st === 'dock');
  t('dock 地城 inbox', (o.wd.inbox || []).some((m) => /【學區】/.test(m.s) && /靠岸/.test(m.s)));
  t('dock 不加錢', o.money === 40);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
