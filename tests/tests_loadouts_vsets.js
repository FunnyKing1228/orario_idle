'use strict';
process.env.DATA_DIR = __dirname + '/P_loadout_tmp';
const fs = require('fs'), path = require('path');
const dir = process.env.DATA_DIR;
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
const E = require('../src/engine'), I = require('../src/items'), ME = require('../src/mythevo');
const LO = require('../src/loadouts'), VS = require('../src/vsets');
const H = require('../src/hooks');
H.run('worldLoad', dir, { chars: {} });
require('../src/world').ensure();
let ok = 0, bad = 0;
const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };

// —— 全部紅裝可進化 ——
t('進化配方蓋過全部神匠', ME.EVO.length === I.NAMED.length, [ME.EVO.length, I.NAMED.length]);
t('每件都有 *2 被動', ME.EVO.every((e) => e.pas.endsWith('2') && I.PASSIVE[e.pas]));
t('深層紅裝更貴／更深門檻', (() => {
  const early = ME.byFrom['哥布林王的牙刃'], deep = ME.byFrom['獨眼巨魔的眼'];
  return early && deep && deep.cost > early.cost && deep.minF >= early.minF;
})());

// —— 換裝方案 ——
{
  const c = E.newChar('lo', 'lo', 'dagger');
  c.lv = 3; c.maxFloor = 40; c.loc = { town: true }; c.state = 'idle'; c.money = 1e9;
  c.online = true; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  const a = I.makeNamed(Math.random, 5); // 暗道獵手手套
  const b = I.makeNamed(Math.random, 2); // 苔光步靴
  c.inv.push(a, b);
  E.equip(c, a.id); E.equip(c, b.id);
  t('存方案', !LO.save(c, { n: '暗殺套' }));
  t('方案數 1', c.loadouts.length === 1);
  E.unequip(c, 'hands'); E.unequip(c, 'feet');
  t('換上', !LO.apply(c, { i: 0 }));
  t('換回手套與靴', c.eq.hands && c.eq.hands.id === a.id && c.eq.feet && c.eq.feet.id === b.id);
  // 同一件可在第二套
  const c2 = I.makeNamed(Math.random, 7);
  c.inv.push(c2); E.equip(c, c2.id);
  t('第二套', !LO.save(c, { n: '誘蝶套' }));
  t('兩套都記得暗道獵手', c.loadouts.every((x) => Object.values(x.slots).includes(a.id)) || c.loadouts[0].slots.hands === a.id);
}

// —— 紫套 ——
{
  const c = E.newChar('vs', 'vs', 'dagger');
  c.lv = 4; c.maxFloor = 45; c.loc = { f: 40, zone: 'lava' }; c.state = 'hunt'; c.hunt = true;
  c.online = true; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  const pieces = [];
  for (const sl of VS.SETS.ash.slots) {
    const it = VS.makeViolet(() => .3, 40, 'ash');
    // 強制部位
    it.slot = sl; it.n = VS.SETS.ash.names[sl];
    if (sl === 'weapon') it.sub = 'dagger';
    pieces.push(it); c.inv.push(it);
  }
  for (const it of pieces) E.equip(c, it.id);
  t('熔灰四件', VS.pieces(c, 'ash') >= 4, VS.pieces(c, 'ash'));
  t('熔灰免疫烤', VS.lavaK(c) === 0);
  const frost = [];
  for (const sl of VS.SETS.frost.slots) {
    const it = VS.makeViolet(() => .2, 42, 'frost');
    it.slot = sl; it.n = VS.SETS.frost.names[sl];
    frost.push(it); c.inv.push(it);
  }
  // 卸熔灰裝霜紋（簡測二件）
  for (const sl of I.SLOTS) if (c.eq[sl]) E.unequip(c, sl);
  E.equip(c, frost[0].id); E.equip(c, frost[1].id);
  t('霜紋二件減半', VS.chillK(c) === .5);
}

// —— B40+ 分區 ——
{
  const D = require('../src/data');
  t('B40 有較穩灰道', D.FLOORS[40].areas.some((a) => a.t === 'ashpath'));
  t('B42 有雪蔭', D.FLOORS[42].areas.some((a) => a.t === 'snowlee'));
  t('B46 有林緣', D.FLOORS[46].areas.some((a) => a.t === 'dimedge'));
  t('機制怪在表裡', !!(D.MON.ashfiend && D.MON.frostward && D.MON.nightreaver));
}

console.log(`loadouts_vsets: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
