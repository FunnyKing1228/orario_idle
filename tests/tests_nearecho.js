'use strict';
// 快升級風聲：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-nearecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const G = WM._grow, NEED = WM._need, W = WM.W;
const c = E.newChar('ne', 'ne', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 5, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const n = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'thanatos') || W.npcs[0];
n.fam = 'hestia'; n.st = 'town'; n.lv = 2; n.nearLv = null;
n.exc = Math.ceil(NEED[2] * .9);
c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 40; c.wd.inbox = []; c.nearEcho = null;
const money0 = c.money, lv0 = n.lv;
G.npcNear(n);
t('風聲 inbox', (c.wd.inbox || []).some((m) => m.s.includes(n.n) && /快要升級|只差一步|恩惠大概快要亮/.test(m.s)), c.wd.inbox);
t('地城寫入 nearEcho', c.nearEcho && c.nearEcho.mine && c.nearEcho.n === n.n && c.nearEcho.next === 3, c.nearEcho);
t('不升級不加錢', n.lv === lv0 && c.money === money0);

c.loc = { town: true }; c.log = [];
G.nearEcho(c);
t('回地面餘韻', !c.nearEcho && c.log.some((l) => /【酒館】/.test(l.s) && /臨門一腳|只差一步/.test(l.s) && l.s.includes(n.n) && /Lv\.3/.test(l.s)), c.log.map((l) => l.s));
const n0 = c.log.filter((l) => /【酒館】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【酒館】/.test(l.s)).length === n0);

// 同一級不再發
c.loc = { f: 4, zone: 'main' }; c.wd.inbox = []; c.nearEcho = null;
G.npcNear(n);
t('同級不再發', !(c.wd.inbox || []).length && !c.nearEcho);

{ const o = E.newChar('nw', 'nw', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.aff = {}; o.wd.aff[n.id] = 50; o.wd.inbox = []; o.nearEcho = null;
  n.lv = 3; n.nearLv = null; n.exc = Math.ceil(NEED[3] * .9);
  G.npcNear(n);
  t('地面當下不寫 nearEcho', !o.nearEcho, o.nearEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => m.s.includes(n.n)));
}

{ const o = E.newChar('nf', 'nf', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.wd.aff = {};
  const friend = W.npcs.find((x) => x !== n && x.st !== 'dead' && x.fam !== 'thanatos');
  friend.fam = 'apollo'; friend.lv = 2; friend.nearLv = null; friend.exc = Math.ceil(NEED[2] * .9);
  o.wd.aff[friend.id] = 35; o.nearEcho = null; o.wd.inbox = [];
  G.npcNear(friend);
  t('熟人寫入 nearEcho', o.nearEcho && !o.nearEcho.mine && o.nearEcho.n === friend.n, o.nearEcho);
  o.loc = { town: true }; o.log = [];
  G.nearEcho(o);
  t('熟人回地面餘韻', !o.nearEcho && o.log.some((l) => /【酒館】/.test(l.s) && l.s.includes(friend.n) && /快升上|快升到/.test(l.s)), o.log.map((l) => l.s));
}

c.nearEcho = { day: WM.clock().day - 2, n: '測', next: 3, mine: true }; c.loc = { town: true }; c.log = [];
G.nearEcho(c);
t('過期清掉不唸', !c.nearEcho && !c.log.some((l) => /【酒館】/.test(l.s)));

c.nearEcho = { day: WM.clock().day, n: '測', next: 3, mine: true }; c.loc = { f: 2, zone: 'main' }; c.log = [];
G.nearEcho(c);
t('地城內不唸', !!c.nearEcho && !c.log.some((l) => /【酒館】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
