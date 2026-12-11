'use strict';
// 攻速軟頂：超過每 tick 一手的速度，轉薄攻擊／魔攻；出手間隔不低於 0.5s
const path = require('path').join(__dirname, '..', 'src') + '/';
const E = require(path + 'engine');
let ok = 0, bad = 0;
const t = (n, c, info) => { if (c) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

t('劍軟頂 200', E.spdSoftOf(1) === 200);
t('短刀軟頂 156', Math.abs(E.spdSoftOf(.78) - 156) < 0.01, E.spdSoftOf(.78));
t('未過軟頂無補償', E.spdOverK(200, 1) === 0);
t('剛好過一點有補償', E.spdOverK(250, 1) > 0 && E.spdOverK(250, 1) < .05, E.spdOverK(250, 1));
t('1284 約兩成補償、不超 25%', (() => {
  const k = E.spdOverK(1284, 1);
  return k > .15 && k <= .25;
})(), E.spdOverK(1284, 1));
t('極端堆速仍封頂 25%', E.spdOverK(99999, 1) === .25);

{
  const c = E.newChar('so', '速', 'sword');
  c.st = { str: 500, end: 200, dex: 200, agi: 50, mag: 50 };
  const lo = E.stats(c);
  c.st.agi = 9000;
  const hi = E.stats(c);
  t('高敏速度上去', hi.spd > lo.spd * 5, [lo.spd, hi.spd]);
  t('高敏攻擊因溢出變高', hi.atk > lo.atk * 1.05, [lo.atk, hi.atk, hi.spdOver]);
  t('高敏魔攻也轉', hi.matk > lo.matk * 1.05, [lo.matk, hi.matk]);
  t('軟頂欄位', hi.spdSoft === 200 && hi.spdOver > 0);
}

console.log(`spdover: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
