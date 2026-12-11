'use strict';
// 里維拉遇襲落幕：開打有 inbox 的人（maxFloor≥13）補落幕信；參戰者已有謝禮信則略過（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-rvend-'));
const E = require('../src/engine'), WM = require('../src/world');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const W = WM.W, RV = WM._rv;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('re', 're', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 10, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 300;
c.maxFloor = 18; c.wd.inbox = [];
const money0 = c.money;

// 確保 rv 狀態
RV.rvW();
W.rv.raid = { st: 'on', until: W.sec - 1, kills: {}, names: {}, npc: 50 };
RV.rvEnd();
t('守住落幕', W.rv.echo === 'held' && !W.rv.raid);
t('旁觀有 inbox', (c.wd.inbox || []).some((m) => /【里維拉】/.test(m.s) && /守住了|嘆息之壁/.test(m.s)));
t('旁觀不加錢', c.money === money0);

{ const f = E.newChar('rf', 'rf', 'dagger'); world.chars[f.id] = f; f.online = true;
  f.loc = { f: 17, zone: 'main' }; f.wd.god = 'hestia'; f.maxFloor = 18; f.wd.inbox = []; f.money = 100; f.log = [];
  const o = E.newChar('rg', 'rg', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.maxFloor = 15; o.wd.inbox = []; o.money = 80;
  W.rv.raid = { st: 'on', until: W.sec - 1, kills: { [f.id]: 25 }, names: { [f.id]: f.name }, npc: 40 };
  const mF = f.money, mO = o.money;
  RV.rvEnd();
  t('參戰有謝禮信', (f.wd.inbox || []).some((m) => /擋下|謝禮|₣/.test(m.s)));
  t('參戰略過旁觀信', !(f.wd.inbox || []).some((m) => /怪物退回嘆息之壁了，里維拉守住了。/.test(m.s) || /里維拉被怪物踏平了。老闆們/.test(m.s)));
  t('參戰加錢', f.money > mF);
  t('旁觀有落幕信', (o.wd.inbox || []).some((m) => /守住了|嘆息之壁/.test(m.s)));
  t('旁觀不加錢', o.money === mO);
}

{ const o = E.newChar('rh', 'rh', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 5, zone: 'main' }; o.maxFloor = 8; o.wd.god = 'hestia'; o.wd.inbox = []; o.money = 40;
  W.rv.raid = { st: 'on', until: W.sec - 1, kills: {}, names: {}, npc: 0 };
  RV.rvEnd();
  t('低樓層不通知', !(o.wd.inbox || []).length);
  t('沒守住旗', W.rv.echo === 'lost');
}

{ const o = E.newChar('ri', 'ri', 'axe'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 12, zone: 'main' }; o.maxFloor = 16; o.wd.god = 'hestia'; o.wd.inbox = []; o.money = 50;
  W.rv.raid = { st: 'on', until: W.sec - 1, kills: {}, names: {}, npc: 0 };
  RV.rvEnd();
  t('沒守住有 inbox', (o.wd.inbox || []).some((m) => /踏平|重建|搬木頭/.test(m.s)));
  t('沒守住不加錢', o.money === 50);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
