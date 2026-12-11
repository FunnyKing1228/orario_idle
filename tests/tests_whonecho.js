'use strict';
// 野外大討伐開打：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-whonecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const WH = WM._wh, W = WM.W;
const c = E.newChar('wo', 'wo', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 10, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 400;
c.wd.inbox = []; c.whOnEcho = null;
const money0 = c.money;

const E_ = WH.whW();
E_.st = 'ann'; E_.at = W.sec - 1; E_.lax = 1; E_.id = 3;
WH.whHour();
t('開打進 on', E_.st === 'on', E_.st);
t('開打 inbox', (c.wd.inbox || []).some((m) => /【野外大討伐】/.test(m.s) && /開始了/.test(m.s) && /戰果/.test(m.s)));
t('地城寫入 whOnEcho', c.whOnEcho && c.whOnEcho.id === E_.id, c.whOnEcho);
t('開打不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
WH.whOnEcho(c);
t('回地面餘韻', !c.whOnEcho && c.log.some((l) => /【野外大討伐】/.test(l.s) && /公會門口|開打了/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【野外大討伐】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【野外大討伐】/.test(l.s)).length === n0);

{ const o = E.newChar('wp', 'wp', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.whOnEcho = null; o.money = 200;
  E_.st = 'ann'; E_.at = W.sec - 1; E_.id = 4;
  WH.whHour();
  t('地面當下不寫 whOnEcho', !o.whOnEcho, o.whOnEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /開始了/.test(m.s)));
  t('地面不加錢', o.money === 200);
}

{ const o = E.newChar('wq', 'wq', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.whOnEcho = null;
  WH.whOnNotify({ id: 9 });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.whOnEcho);
}

c.whOnEcho = { day: WM.clock().day - 2, id: 1 }; c.log = [];
WH.whOnEcho(c);
t('過期清掉不唸', !c.whOnEcho && !c.log.some((l) => /【野外大討伐】/.test(l.s)));

c.whOnEcho = { day: WM.clock().day, id: 1 }; c.loc = { f: 2, zone: 'main' }; c.log = [];
WH.whOnEcho(c);
t('地城內不唸', !!c.whOnEcho && !c.log.some((l) => /【野外大討伐】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
