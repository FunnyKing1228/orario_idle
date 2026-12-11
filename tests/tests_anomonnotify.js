'use strict';
// 地城現象開打：有眷族的人補 inbox；地城錯過回地面一句（只敘事；掉率／怪量照舊）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-anomon-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const W = WM.W, AN = WM._anom;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('ao', 'ao', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 180;
c.wd.inbox = []; c.anomOnEcho = null;
const money0 = c.money;
const S = { k: 'papilio', n: '藍蝶大量出沒', d: 'B6–7 的藍蝶出現率 ×3' };
W.anom = { k: 'papilio', st: 'on', until: W.sec + 1000 };

AN.anomOnNotify(W.anom, S);
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【地城現象】/.test(m.s) && /藍蝶/.test(m.s)));
t('地城設 echo 旗', c.anomOnEcho && c.anomOnEcho.k === 'papilio');
t('開打不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面開打餘韻', !c.anomOnEcho && c.log.some((l) => /【地城現象】/.test(l.s) && /告示板|異常/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /告示板/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /告示板/.test(l.s)).length === n0);

{ const o = E.newChar('ap', 'ap', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.anomOnEcho = null; o.log = []; o.money = 50;
  AN.anomOnNotify(W.anom, S);
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /地城現象|藍蝶/.test(m.s)));
  t('地面不設 echo', !o.anomOnEcho);
  t('地面不加錢', o.money === 50);
}

{ const o = E.newChar('aq', 'aq', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.anomOnEcho = null;
  AN.anomOnNotify(W.anom, S);
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.anomOnEcho);
}

// anomHour 整合：soon → on
{ const o = E.newChar('ar', 'ar', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 8, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.anomOnEcho = null; o.money = 40; o.log = [];
  W.anom = { k: 'dragon', st: 'soon', at: W.sec - 1 };
  AN.anomHour();
  t('hour 開打', W.anom && W.anom.st === 'on' && W.anom.k === 'dragon');
  t('hour 地城 inbox', (o.wd.inbox || []).some((m) => /【地城現象】/.test(m.s) && /幼龍/.test(m.s)));
  t('hour 設 echo', o.anomOnEcho && o.anomOnEcho.k === 'dragon');
  t('hour 不加錢', o.money === 40);
  // 平息後 echo 旗清掉、不唸開打餘韻
  W.anom.until = W.sec - 1; o.loc = { town: true }; o.log = [];
  AN.anomHour();
  H.run('town', o, false);
  t('平息後不唸開打餘韻', !o.anomOnEcho && !o.log.some((l) => /告示板/.test(l.s)));
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
