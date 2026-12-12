'use strict';
// 熟人升級：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-lvecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, G = WM._grow, NEED = WM._need;
const c = E.newChar('lv', 'lv', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 5, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const n = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'thanatos' && x.lv === 1) || W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'thanatos');
n.fam = 'hestia'; n.st = 'town'; n.lv = 1; n.exc = NEED[1];
c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 40; c.wd.inbox = []; c.lvEcho = null;
const lv0 = n.lv, money0 = c.money;
G.npcLevel(n);
t('升級成功', n.lv === lv0 + 1, [lv0, n.lv]);
t('升級 inbox', (c.wd.inbox || []).some((m) => m.s.includes(n.n) && /升到了 Lv/.test(m.s)));
t('地城寫入 lvEcho', c.lvEcho && c.lvEcho.mine && c.lvEcho.n === n.n && c.lvEcho.lv === n.lv, c.lvEcho);

c.loc = { town: true }; c.log = [];
G.lvEcho(c);
t('回地面餘韻', !c.lvEcho && c.log.some((l) => /【升級】/.test(l.s) && /醉鹿亭|酒館/.test(l.s) && l.s.includes(n.n)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【升級】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【升級】/.test(l.s)).length === n0);

{ const o = E.newChar('lw', 'lw', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.aff = {}; o.wd.aff[n.id] = 50; o.wd.inbox = []; o.lvEcho = null;
  n.exc = NEED[n.lv] || 99999;
  G.npcLevel(n);
  t('地面當下不寫 lvEcho', !o.lvEcho, o.lvEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /升到了 Lv/.test(m.s)));
}

{ const o = E.newChar('lf', 'lf', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = 'hestia'; o.wd.aff = {};
  const friend = W.npcs.find((x) => x !== n && x.st !== 'dead' && x.fam !== 'thanatos');
  friend.fam = 'apollo'; friend.lv = 2; friend.exc = NEED[2] || 99999;
  o.wd.aff[friend.id] = 35; o.lvEcho = null; o.wd.inbox = [];
  G.npcLevel(friend);
  t('熟人寫入 lvEcho', o.lvEcho && !o.lvEcho.mine && o.lvEcho.n === friend.n, o.lvEcho);
  o.loc = { town: true }; o.log = [];
  G.lvEcho(o);
  t('熟人回地面餘韻', !o.lvEcho && o.log.some((l) => /【升級】/.test(l.s) && /你認識的/.test(l.s) && l.s.includes(friend.n)), o.log.map((l) => l.s));
}

c.lvEcho = { day: WM.clock().day - 2, n: '測', lv: 2, mine: true }; c.log = [];
G.lvEcho(c);
t('過期清掉不唸', !c.lvEcho && !c.log.some((l) => /【升級】/.test(l.s)));

c.lvEcho = { day: WM.clock().day, n: '測', lv: 2, mine: true }; c.loc = { f: 2, zone: 'main' }; c.log = [];
G.lvEcho(c);
t('地城內不唸', !!c.lvEcho && !c.log.some((l) => /【升級】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
