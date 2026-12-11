'use strict';
// 異端兒東區落幕：有眷族的人補 inbox；地面當場／地城錯過回地面再走 xenRaidEcho（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-xenraidend-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const X = WM._xen;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const c = E.newChar('xe', 'xe', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 22, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 240;
c.wd.inbox = []; c.xenEchoAt = 0;
const money0 = c.money;
const trust0 = X.xenW().trust || 0, betray0 = X.xenW().betray || 0;

X.xenW().raid = { st: 'on', until: WM.W.sec - 1, help: {}, hunt: {}, seen: {}, names: {} };
X.xenosRaidEnd();
const R = X.xenW().raid;
t('落幕狀態', R && R.st === 'done' && R.echo === 1);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【異端兒】/.test(m.s) && /一夜結束|東區/.test(m.s)));
t('地城不當場餘韻', c.xenEchoAt !== R.echoDay && !c.log.some((l) => /腳步聲遠了|鐵籠拖過|人潮散了|籠子是空的/.test(l.s)));
t('落幕不加錢', c.money === money0);
t('無人插手信任不變', (X.xenW().trust || 0) === trust0 && (X.xenW().betray || 0) === betray0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面餘韻', c.xenEchoAt === R.echoDay && c.log.some((l) => /【異端兒】/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);

{ const o = E.newChar('xf', 'xf', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.xenEchoAt = 0; o.log = []; o.money = 55;
  X.xenW().raid = { st: 'on', until: WM.W.sec - 1, help: { [o.id]: 1 }, hunt: {}, seen: {}, names: { [o.id]: o.name } };
  const t0 = X.xenW().trust || 0;
  X.xenosRaidEnd();
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /一夜結束|藏匿|甘尼許/.test(m.s)));
  t('地面當場餘韻（藏匿）', o.xenEchoAt === X.xenW().raid.echoDay && o.log.some((l) => /紙條|還在/.test(l.s)), o.log.map((l) => l.s));
  t('地面不加錢', o.money === 55);
  t('藏匿加信任', (X.xenW().trust || 0) === t0 + 5);
}

{ const o = E.newChar('xg', 'xg', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = [];
  X.xenRaidEndNotify(X.xenW().raid, '測試');
  t('無眷族不通知', !(o.wd.inbox || []).length);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
