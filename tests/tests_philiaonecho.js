'use strict';
// 怪物祭開打（逃出）：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-philiaonecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const PH = WM._philia, W = WM.W;
const day = WM.clock().day;
const c = E.newChar('ph', 'ph', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 11, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 350;
c.wd.inbox = []; c.philiaOnEcho = null;
const money0 = c.money;

W.philia = { day, st: 'open', kills: {}, names: {} };
PH.philiaOnNotify(W.philia);
t('開打 inbox', (c.wd.inbox || []).some((m) => /【怪物祭】/.test(m.s) && /逃/.test(m.s) && /制伏/.test(m.s)));
t('地城寫入 philiaOnEcho', c.philiaOnEcho && c.philiaOnEcho.day === day, c.philiaOnEcho);
t('開打不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
PH.philiaOnEcho(c);
t('回地面餘韻', !c.philiaOnEcho && c.log.some((l) => /【怪物祭】/.test(l.s) && /東大街|籠子|制伏/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【怪物祭】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【怪物祭】/.test(l.s)).length === n0);

{ const o = E.newChar('pi', 'pi', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.philiaOnEcho = null; o.log = []; o.money = 100;
  PH.philiaOnNotify({ day });
  t('地面當下不寫 philiaOnEcho', !o.philiaOnEcho, o.philiaOnEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /逃/.test(m.s)));
  t('地面當下有尖叫日誌', o.log.some((l) => /尖叫|逃出來了/.test(l.s)), o.log.map((l) => l.s));
  t('地面不加錢', o.money === 100);
}

{ const o = E.newChar('pj', 'pj', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.philiaOnEcho = null;
  PH.philiaOnNotify({ day });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.philiaOnEcho);
}

c.philiaOnEcho = { day: day - 2 }; c.log = [];
PH.philiaOnEcho(c);
t('過期清掉不唸', !c.philiaOnEcho && !c.log.some((l) => /【怪物祭】/.test(l.s)));

c.philiaOnEcho = { day }; c.loc = { f: 2, zone: 'main' }; c.log = [];
PH.philiaOnEcho(c);
t('地城內不唸', !!c.philiaOnEcho && !c.log.some((l) => /【怪物祭】/.test(l.s)));

// philiaHour 整合：open → on
{ const o = E.newChar('pk', 'pk', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 5, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.philiaOnEcho = null; o.money = 80;
  // 對齊怪物祭日：day % 20 === 5
  const need = ((day % 20) + 20 - 5) % 20;
  // 直接設狀態並用 notify（hour 依賴 clock day／h，整合測用 notify 路徑）
  W.philia = { day, st: 'open', kills: {}, names: {} };
  PH.philiaOnNotify(W.philia);
  t('整合寫 echo', o.philiaOnEcho && (o.wd.inbox || []).some((m) => /制伏/.test(m.s)));
  t('整合不加錢', o.money === 80);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
