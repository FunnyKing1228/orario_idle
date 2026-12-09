'use strict';
// 深層詞條池變大；B1–18 既有槽位池不變（紅線）
const ROOT = require('path').join(__dirname, '..');
const I = require(ROOT + '/src/items');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const pool = (slot, b) => Object.keys(I.AFFIX).filter((k) => I.affOk(k, slot, b));
t('B1–18 武器池仍是 8', pool('weapon', 8).length === 8, pool('weapon', 8));
t('B19 武器池變大', pool('weapon', 12).length >= 12, pool('weapon', 12));
t('深層有魔法威力／熟練', pool('neck', 12).includes('magPct') && pool('ring', 12).includes('masteryK'));
t('耳環深層可出暴傷', pool('ear', 12).includes('critDmg2'));
t('別名併進戰鬥屬性', I.affAs('critDmg2') === 'critDmg' && I.affAs('armorPen2') === 'armorPen');
{ const it = { q: 'rare', band: 12, slot: 'ear', fixed: {}, lines: [{ s: 'critDmg2', tier: 1, v: .4 }], enh: {}, plus: 0 };
  t('critDmg2 進 itemStats.critDmg', Math.abs((I.itemStats(it).critDmg || 0) - .4) < 1e-9, I.itemStats(it)); }
console.log(`affixpool: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
