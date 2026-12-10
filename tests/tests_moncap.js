'use strict';
// 戰術：同時最多 N 隻怪（不用關自動狩獵變相卡隻數）
process.env.DATA_DIR = __dirname + '/P_moncap_tmp';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);

const E = require('../src/engine'), H = require('../src/hooks'), WM = require('../src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('mc', '限隻', 'sword');
c.loc = { f: 5, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.online = true;
c.mons = []; c.spawnIn = 0; c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
c.hp = E.stats(c).maxhp; c.potions = 99;
H.run('worldLoad', process.env.DATA_DIR, { chars: { mc: c } }); WM.ensure();
E.setRandom(() => .5);

t('預設 monCap 0', (c.tactic.monCap | 0) === 0);
const open = E.monCapOf(c);
t('不限時 ≥ 樓層 cap', open >= 3, open);

E.setTactic(c, { monCap: 1 });
t('設成 1', c.tactic.monCap === 1);
t('monCapOf 卡在 1', E.monCapOf(c) === 1, E.monCapOf(c));

// 連續 tick：場上不該超過 1（怪可能被打死，但同時不該 >1）
let over = false;
for (let i = 0; i < 80; i++) {
  c.spawnIn = 0; c.hp = E.stats(c).maxhp;
  E.tickChar(c, Date.now());
  if (c.mons.length > 1) { over = true; break; }
}
t('自動狩獵中場上 ≤1', !over && c.mons.length <= 1, c.mons.length);

E.setTactic(c, { monCap: 2 });
c.mons = []; c.spawnIn = 0;
for (let i = 0; i < 100; i++) {
  c.spawnIn = 0; c.hp = E.stats(c).maxhp;
  E.tickChar(c, Date.now());
  if (c.mons.length >= 2) break;
}
t('monCap 2 能到 2', c.mons.length === 2, c.mons.length);
let over2 = false;
for (let i = 0; i < 40; i++) {
  c.spawnIn = 0; c.hp = E.stats(c).maxhp;
  // 把怪血灌滿、關掉玩家輸出干擾：只測出怪
  for (const m of c.mons) { m.hp = m.maxhp; m.atb = 0; }
  E.tickChar(c, Date.now());
  if (c.mons.length > 2) { over2 = true; break; }
}
t('monCap 2 不超過 2', !over2 && c.mons.length <= 2, c.mons.length);

E.setTactic(c, { monCap: 1 });
const lim1 = E.monCapOf(c);
c.ev = c.ev || {}; c.ev.cur = { k: 'party', t: 30, kills: 0 };
const feast = E.monCapOf(c);
t('宴會中不理 monCap', feast > lim1, [lim1, feast]);
t('宴會 cap 含 +3', feast >= lim1 + 3, feast);
c.ev.cur = null;
t('宴會結束又卡回 1', E.monCapOf(c) === 1, E.monCapOf(c));

E.setTactic(c, { monCap: 0 });
t('改回不限', E.monCapOf(c) >= 3, E.monCapOf(c));

// 舊存檔沒 monCap：migrate 補 0
const old = E.newChar('old', '舊檔', 'sword');
delete old.tactic.monCap;
E.migrate(old);
t('migrate 補 monCap', (old.tactic.monCap | 0) === 0);

console.log(`moncap: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
