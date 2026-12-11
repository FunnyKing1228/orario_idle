'use strict';
// 學區祭開幕：有眷族的人補 inbox；地面當場氣氛；地城錯過回地面再走 schFestMood（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-schfestnotify-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const SC = require('../src/school');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const sc = SC.S();
SC.dock(sc, day);
sc.end = day + 1; sc.fest = true; // notify 假設已經 fest

const c = E.newChar('sf', 'sf', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 280;
c.wd.inbox = []; c.schFestYr = 0;
const money0 = c.money;

SC.schFestNotify(sc);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【學區祭】/.test(m.s) && /港口|攤販|發表/.test(m.s)));
t('地城不當場氣氛', c.schFestYr !== sc.yr && !c.log.some((l) => /船舷|烤串攤/.test(l.s)));
t('開幕不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
SC.schFestMood(c);
t('回地面氣氛', c.schFestYr === sc.yr && c.log.some((l) => /【學區祭】/.test(l.s) && /船舷|烤串攤/.test(l.s)), c.log.map((l) => l.s));
t('氣氛不加錢', c.money === money0);
const n0 = c.log.filter((l) => /船舷|烤串攤/.test(l.s)).length;
H.run('town', c, false);
t('氣氛不重複', c.log.filter((l) => /船舷|烤串攤/.test(l.s)).length === n0);

{ const o = E.newChar('sg', 'sg', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schFestYr = 0; o.log = []; o.money = 60;
  const sc2 = SC.S(); sc2.st = 'dock'; sc2.fest = true; sc2.yr = (sc.yr || 0) + 1;
  SC.schFestNotify(sc2);
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /學區祭/.test(m.s)));
  t('地面當場氣氛', o.schFestYr === sc2.yr && o.log.some((l) => /船舷|烤串攤/.test(l.s)));
  t('地面不加錢', o.money === 60);
}

{ const o = E.newChar('sh', 'sh', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.schFestYr = 0;
  const before = o.schFestYr;
  SC.schFestNotify(sc);
  t('無眷族不通知', !(o.wd.inbox || []).length && o.schFestYr === before);
}

// onDay 整合
{ const o = E.newChar('si', 'si', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.schFestYr = 0; o.money = 40;
  const sc3 = SC.S(); SC.dock(sc3, day); sc3.end = day + 1; sc3.fest = false;
  SC.onDay(sc3.end - 1);
  t('onDay 開學區祭', !!sc3.fest);
  t('onDay 地城 inbox', (o.wd.inbox || []).some((m) => /【學區祭】/.test(m.s)));
  t('onDay 不加錢', o.money === 40);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
