'use strict';
// 異端兒東區開打：有眷族的人補 inbox；地城錯過回地面一句（只敘事；藏匿／圍捕／信任照舊）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-xenraidon-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const X = WM._xen;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('xr', 'xr', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 20, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 220;
c.wd.inbox = []; c.xenRaidOnEcho = null;
const money0 = c.money;

// 清掉既有 raid 再開
{ const XW = X.xenW(); XW.raid = null; }
X.xenosRaidStart();
const R = X.xenW().raid;
t('開打狀態', R && R.st === 'on');
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【異端兒】/.test(m.s) && /東區|選邊/.test(m.s)));
t('地城設 echo 旗', !!c.xenRaidOnEcho);
t('開打不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面開打餘韻', !c.xenRaidOnEcho && c.log.some((l) => /【異端兒】/.test(l.s) && /東區|鐵籠|甘尼許/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /鐵籠|圍過去/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /鐵籠|圍過去/.test(l.s)).length === n0);

{ const o = E.newChar('xs', 'xs', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.xenRaidOnEcho = null; o.log = []; o.money = 60;
  X.xenRaidOnNotify(R);
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /異端兒|東區/.test(m.s)));
  t('地面不設 echo', !o.xenRaidOnEcho);
  t('地面不加錢', o.money === 60);
}

{ const o = E.newChar('xt', 'xt', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.xenRaidOnEcho = null;
  X.xenRaidOnNotify(R);
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.xenRaidOnEcho);
}

// 結束後不唸開打餘韻
{ const o = E.newChar('xu', 'xu', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 5, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.xenRaidOnEcho = { day: WM.clock().day }; o.money = 40; o.log = [];
  X.xenW().raid = { st: 'done', echo: 1, echoDay: WM.clock().day, help: {}, hunt: {}, seen: {}, outcome: 'empty' };
  o.loc = { town: true };
  H.run('town', o, false);
  t('結束後清開打旗', !o.xenRaidOnEcho);
  t('結束後不唸開打餘韻', !o.log.some((l) => /鐵籠碰撞|圍過去/.test(l.s)));
  t('結束不加錢', o.money === 40);
}

// 重複 start 不重開
{ const before = X.xenW().raid; X.xenosRaidStart(); t('已開打不重開', X.xenW().raid === before); }

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
