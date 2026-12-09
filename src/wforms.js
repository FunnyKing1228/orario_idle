'use strict';
// R2（2026-12-08）：武器的「型」的訂做款。
// 每種武器的非基本型（細劍、彎刀、雙刀、刺刀、戰斧、戰鎚、戟、長矛、短杖、長杖）各補兩把訂做：
// 照同一種武器的中層款（裝備階最接近 5）和深層款（最接近 18）改型——素材、工錢一樣，攻擊照型打折、加上型的特色。
// 只加新裝備，不動既有的數值（紅線）；模擬器不會訂做，不影響成長。
const D = require('./data');
const I = require('./items');

const STRIP = /(練習用|新手)?(短劍|大劍|短刀|長槍|短弓|長弓|拳套|指虎|爪刃|戰斧|戰鎚|骨鎚|大刀|法杖|纏手布|劍|槍|弓|杖|刀|鎚|斧|刃|拳)$/;
const near = (L, b) => L.slice().sort((x, y) => Math.abs(x.b - b) - Math.abs(y.b - b) || x.b - y.b)[0];
const ADDED = [];
for (const [sub, forms] of Object.entries(I.WFORM)) {
  const crafts = Object.values(D.GEAR).filter((g) => g.slot === 'weapon' && g.sub === sub && g.src === 'craft' && I.formByName(sub, g.n) === forms[0].k);
  if (!crafts.length) continue;
  const srcs = [...new Set([near(crafts, 5), near(crafts, 18)])];
  for (const F of forms.slice(1)) for (const g of srcs) {
    const k = `${g.k}_${F.k}`; if (D.GEAR[k]) continue;
    const fixed = { ...g.fixed, atk: Math.max(1, Math.round(g.fixed.atk * F.atkK)) };
    for (const [s, v] of Object.entries(F.fx)) fixed[s] = Math.round(((fixed[s] || 0) + (s === 'dex' ? v * g.b : v)) * 1000) / 1000;
    const n = g.n.replace(STRIP, '') + F.n;
    D.GEAR[k] = { k, slot: 'weapon', sub, n, fixed, cost: g.cost, src: 'craft', need: { ...g.need }, b: g.b, form: F.k };
    ADDED.push(k);
  }
}
module.exports = { ADDED };
