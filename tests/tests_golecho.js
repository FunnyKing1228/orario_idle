'use strict';
// 歌利亞困人／放人：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-golecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, G = WM._gol;
const c = E.newChar('ge', 'ge', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 10, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const fam = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos').slice(0, 3);
for (const n of fam) { n.fam = 'hestia'; n.st = 'dun'; n.f = 20; n.trap = false; c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 50; }

W.gol = false;
G.trapBelow(true);
t('地城困人寫入 golEcho', c.golEcho && c.golEcho.k === 'trap' && c.golEcho.n === fam.length, c.golEcho);
c.loc = { town: true }; c.log = [];
G.golEcho(c);
t('回地面困人餘韻', !c.golEcho && c.log.some((l) => /【歌利亞】/.test(l.s) && /困|B18/.test(l.s)), c.log.map((l) => l.s));
const n0 = c.log.filter((l) => /【歌利亞】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【歌利亞】/.test(l.s)).length === n0);

// 地面當下：inbox 已唸，不寫 echo
{ const o = E.newChar('go', 'go', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.aff = {};
  for (const n of fam) { n.st = 'dun'; n.f = 20; n.trap = false; o.wd.aff[n.id] = 50; }
  W.gol = false; G.trapBelow(true);
  t('地面當下不寫 golEcho', !o.golEcho, o.golEcho);
}

// 放人
for (const n of fam) { n.trap = true; n.st = 'dun'; n.f = 20; }
c.loc = { f: 12, zone: 'main' }; c.golEcho = null; c.log = [];
W.gol = true; require('../src/boss')._state().alive = false;
G.golHour();
t('地城放人寫入 golEcho', c.golEcho && c.golEcho.k === 'free', c.golEcho);
c.loc = { town: true }; c.log = [];
G.golEcho(c);
t('回地面放人餘韻', !c.golEcho && c.log.some((l) => /【歌利亞】/.test(l.s) && /天空|通了|上來/.test(l.s)), c.log.map((l) => l.s));

c.golEcho = { day: WM.clock().day - 2, k: 'trap', who: '測', n: 1 }; c.log = [];
G.golEcho(c);
t('過期清掉不唸', !c.golEcho && !c.log.some((l) => /【歌利亞】/.test(l.s)));

c.golEcho = { day: WM.clock().day, k: 'trap', who: '測', n: 1 }; c.loc = { f: 5, zone: 'main' }; c.log = [];
G.golEcho(c);
t('地城內不唸', !!c.golEcho && !c.log.some((l) => /【歌利亞】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
