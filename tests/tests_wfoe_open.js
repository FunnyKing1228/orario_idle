'use strict';
// 鬥技場／決鬥 w_foe：灌血前不被開場技秒掉
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_wfoe_open_tmp';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const WM = require(ROOT + '/src/world');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();

t('spawn w_foe 先 defer', (() => {
  const c = E.newChar('wf', 'wf', 'sword');
  c.online = true; c.log = []; c.mons = []; c.nextId = 1; c.loc = { f: 0, zone: 'arena' }; c.state = 'hunt'; c.hp = 99999;
  c.arts = c.arts || {}; c.arts.pass = { b_charge: 1 };
  world.chars[c.id] = c;
  const m = H.api.spawnK(c, 'w_foe');
  return !!m && m.needScale === 1 && !m.opened && m.hp > 1e9 && c.mons.includes(m);
})());

t('灌血後 openSpawn 仍在場', (() => {
  const c = E.newChar('wf2', 'wf2', 'dagger');
  c.online = true; c.log = []; c.mons = []; c.nextId = 1; c.maxFloor = 40; c.lv = 4; c.loc = { f: 0, zone: 'arena' }; c.hp = 99999; c.state = 'hunt';
  c.st = { str: 400, end: 200, dex: 300, agi: 400, mag: 100 };
  c.arts = c.arts || {}; c.arts.pass = { b_charge: 1 };
  world.chars[c.id] = c;
  const m = H.api.spawnK(c, 'w_foe');
  const beforeOpen = m.needScale === 1;
  WM._foe.scaleFoe(c, m, { n: '測試對手', lv: 4, mult: 1, adv: true });
  WM._foe.pvpBuff(m);
  const hp = m.maxhp;
  H.api.openSpawn(c, m);
  return beforeOpen && c.mons.includes(m) && m.hp > 0 && m.hp === hp && m.opened === 1 && !m.needScale && hp > 1000;
})());

console.log(`wfoe_open: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
