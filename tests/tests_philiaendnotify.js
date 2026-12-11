'use strict';
// 怪物祭落幕：有眷族的人補 inbox（冠軍略過）；地面當場／地城錯過回地面再走 philiaEcho（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-philiaend-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const W = WM.W, PH = WM._philia;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const c = E.newChar('pe', 'pe', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 9, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 200;
c.wd.inbox = []; c.phEchoDay = 0;
const money0 = c.money;

W.philia = { day, st: 'on', kills: {}, names: {}, echo: 0 };
PH.philiaEnd();
t('落幕', W.philia.st === 'done' && W.philia.echo === 1);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【怪物祭】/.test(m.s) && /落幕|帳子|斷繩/.test(m.s)));
t('地城不當場餘韻', c.phEchoDay !== day && !c.log.some((l) => /帳子收了|來年再來/.test(l.s)));
t('落幕不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面餘韻', c.phEchoDay === day && c.log.some((l) => /【怪物祭】/.test(l.s) && /帳子|斷繩/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);

{ const champ = E.newChar('pf', 'pf', 'dagger'); world.chars[champ.id] = champ; champ.online = true;
  champ.loc = { f: 3, zone: 'main' }; champ.wd.god = 'hestia'; champ.wd.inbox = []; champ.money = 80; champ.log = [];
  const o = E.newChar('pg', 'pg', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.phEchoDay = 0; o.log = []; o.money = 70;
  W.philia = { day: day + 1, st: 'on', kills: { [champ.id]: 5 }, names: { [champ.id]: champ.name }, echo: 0 };
  const mChamp = champ.money, mO = o.money;
  PH.philiaEnd();
  t('冠軍有獎金信', (champ.wd.inbox || []).some((m) => /制伏最多|獎金/.test(m.s)));
  t('冠軍略過落幕信', !(champ.wd.inbox || []).some((m) => /帳子在收|斷繩/.test(m.s)));
  t('冠軍加錢', champ.money > mChamp);
  t('路人有落幕 inbox', (o.wd.inbox || []).some((m) => /落幕|帳子|斷繩/.test(m.s)));
  t('路人當場餘韻', o.phEchoDay === day + 1 && o.log.some((l) => /帳子|斷繩/.test(l.s)));
  t('路人不加錢', o.money === mO);
}

{ const o = E.newChar('ph', 'ph', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = [];
  W.philia = { day: day + 2, st: 'on', kills: {}, names: {}, echo: 0 };
  PH.philiaEnd();
  t('無眷族不通知', !(o.wd.inbox || []).length);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
