'use strict';
// 怪物祭開幕：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-philiaopenecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const PH = WM._philia;
const day = WM.clock().day;
const c = E.newChar('po', 'po', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 9, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 320;
c.wd.inbox = []; c.philiaOpenEcho = null;
const money0 = c.money;

PH.philiaOpenNotify({ day });
t('開幕 inbox', (c.wd.inbox || []).some((m) => /【怪物祭】/.test(m.s) && /開幕/.test(m.s) && /東大街/.test(m.s)));
t('地城寫入 philiaOpenEcho', c.philiaOpenEcho && c.philiaOpenEcho.day === day, c.philiaOpenEcho);
t('開幕不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
PH.philiaOpenEcho(c);
t('回地面餘韻', !c.philiaOpenEcho && c.log.some((l) => /【怪物祭】/.test(l.s) && /烤肉|開了|逛/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【怪物祭】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【怪物祭】/.test(l.s)).length === n0);

{ const o = E.newChar('pp', 'pp', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.philiaOpenEcho = null; o.money = 90;
  PH.philiaOpenNotify({ day });
  t('地面當下不寫 openEcho', !o.philiaOpenEcho, o.philiaOpenEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /開幕/.test(m.s)));
  t('地面不加錢', o.money === 90);
}

{ const o = E.newChar('pq', 'pq', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.philiaOpenEcho = null;
  PH.philiaOpenNotify({ day });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.philiaOpenEcho);
}

c.philiaOpenEcho = { day: day - 2 }; c.log = [];
PH.philiaOpenEcho(c);
t('過期清掉不唸', !c.philiaOpenEcho && !c.log.some((l) => /【怪物祭】/.test(l.s)));

c.philiaOpenEcho = { day }; c.loc = { f: 2, zone: 'main' }; c.log = [];
PH.philiaOpenEcho(c);
t('地城內不唸', !!c.philiaOpenEcho && !c.log.some((l) => /【怪物祭】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
