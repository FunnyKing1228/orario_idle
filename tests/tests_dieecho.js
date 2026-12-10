'use strict';
// 訃聞：地城裡錯過的人回地面一句餘韻（只敘事；葬禮另算）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-dieecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, FU = WM._funer;
const c = E.newChar('de', 'de', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 9, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const kin = W.npcs.find((n) => n.st !== 'dead' && n.fam !== 'thanatos') || W.npcs[0];
kin.fam = 'hestia'; kin.st = 'dun';
t('有家人可測', !!kin, kin && kin.n);
c.wd.inbox = []; c.dieEcho = null;
const money0 = c.money, deaths0 = W.stat.deaths;
FU.die(kin, 14, '測試');
t('訃聞 inbox', (c.wd.inbox || []).some((m) => /【訃聞】/.test(m.s) && m.s.includes(kin.n)));
t('地城寫入 dieEcho', c.dieEcho && c.dieEcho.mine && c.dieEcho.n === kin.n && c.dieEcho.f === 14, c.dieEcho);
t('只加死亡計數不加錢', W.stat.deaths === deaths0 + 1 && c.money === money0);

c.loc = { town: true }; c.log = [];
FU.dieEcho(c);
t('回地面餘韻', !c.dieEcho && c.log.some((l) => /【訃聞】/.test(l.s) && /黑板|家人/.test(l.s) && l.s.includes(kin.n)), c.log.map((l) => l.s));
const n0 = c.log.filter((l) => /【訃聞】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【訃聞】/.test(l.s)).length === n0);

{ const o = E.newChar('do', 'do', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.dieEcho = null; o.log = [];
  const kin2 = W.npcs.find((n) => n !== kin && n.st !== 'dead' && n.fam !== 'thanatos');
  kin2.fam = 'hestia'; kin2.st = 'dun';
  FU.die(kin2, 10, '測試2');
  t('地面當下不寫 dieEcho', !o.dieEcho, o.dieEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /【訃聞】/.test(m.s)));
}

{ const o = E.newChar('df', 'df', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 5, zone: 'main' }; o.wd.god = 'hestia'; o.wd.aff = {};
  const friend = W.npcs.find((n) => n.fam !== 'hestia' && n.fam !== 'thanatos' && n.st !== 'dead');
  o.wd.aff[friend.id] = 40; o.dieEcho = null; o.wd.inbox = [];
  FU.die(friend, 7, '測試3');
  t('熟人寫入 dieEcho', o.dieEcho && !o.dieEcho.mine && o.dieEcho.n === friend.n, o.dieEcho);
  o.loc = { town: true }; o.log = [];
  FU.dieEcho(o);
  t('熟人回地面餘韻', !o.dieEcho && o.log.some((l) => /【訃聞】/.test(l.s) && /黑板/.test(l.s) && l.s.includes(friend.n)), o.log.map((l) => l.s));
}

c.dieEcho = { day: WM.clock().day - 2, n: '測', f: 1, mine: true }; c.log = [];
FU.dieEcho(c);
t('過期清掉不唸', !c.dieEcho && !c.log.some((l) => /【訃聞】/.test(l.s)));

c.dieEcho = { day: WM.clock().day, n: '測', f: 1, mine: true }; c.loc = { f: 2, zone: 'main' }; c.log = [];
FU.dieEcho(c);
t('地城內不唸', !!c.dieEcho && !c.log.some((l) => /【訃聞】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
