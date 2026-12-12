'use strict';
// R5 飾品效果（2026-12-08）：items.js 的新詞條（只出現在 B19 起的飾品）接到戰鬥上。
// 吸血 leech：打出的傷害回一部分 HP；反擊 counter：被打時機率回敬一下；魔力回復 mpRegen：戰鬥中每秒回精神力；
// 強敵傷害 vsStrong；狀態抗性 stRes：中毒、流血、灼燒、暈眩、緩速的時間變短。掉落率 dropK、探索 stairs 在 engine.js。
// 沒有這些詞條的人（含模擬器）不會多動到亂數。
const H = require('./hooks');
const E = () => require('./engine');
const AR = () => require('./arts');
const CAP = { leech: .1, counter: .35, mpRegen: .02, vsStrong: .4, stRes: .6 };
const KEYS = Object.keys(CAP);
// 身上這幾個屬性的總和：從 gearFx(c) 統一讀取（包含裝備固定屬性、隨機詞條、紫套、發展能力、覺醒技能、奇遇 Buff）
function acc(c) {
  if (!c || !c.eq) return null;
  const cb = c.curioBuff && c.curioBuff.until > Date.now() ? c.curioBuff.k : '';
  const key = (c.invVer || 0) + '|' + (c.lv || 1) + '|' + (c.dev || []).length + '|' + (c.skills || []).length + '|' + cb + '|' + Object.values(c.eq).map((it) => (it ? it.id + ':' + (it.plus || 0) + ':' + (it.lines ? it.lines.length : 0) : '')).join(',');
  if (c._accK === key) return c._acc;
  const g = E().gearFx(c) || {};
  let o = null;
  for (const k of KEYS) if (g[k] > 0) { o = o || {}; o[k] = Math.min(CAP[k], g[k]); }
  Object.defineProperty(c, '_acc', { value: o, writable: true, configurable: true, enumerable: false });
  Object.defineProperty(c, '_accK', { value: key, writable: true, configurable: true, enumerable: false });
  return o;
}
const strong = (m) => !!(m && (m.rare || m.elite || m.boss || m.ext || m.lord || m.k === 'mino' || m.k === 'xenos'));

H.on('dealK', (c, m) => { const A = acc(c); return A && A.vsStrong && strong(m) ? 1 + A.vsStrong : undefined; });
H.on('dealt', (c, m, d, o) => {
  if (c.lvGate && c.lvGate.fight) return;
  const A = acc(c); if (!A || !A.leech || !(d > 0)) return;
  const mx = (o && o.p && o.p.maxhp) || E().stats(c).maxhp;
  c.hp = Math.min(mx, c.hp + d * A.leech);
});
H.on('taken', (c, m, d, o) => {
  const A = acc(c); if (!A || !A.counter || !m || !(m.hp > 0) || !c.mons.includes(m) || c.hp <= 0) return;
  if (H.api.rnd() >= A.counter) return;
  AR().strike(c, (o && o.p) || E().stats(c), m, .6, '順勢反擊', false, { noAct: 1, br: 1, gk: .2 });
});
H.on('combatTick', (c, p) => {
  const A = acc(c); if (!A || !A.mpRegen || !c.arts || c.arts.mp == null) return;
  c.arts.mp = Math.min(p.maxmp, c.arts.mp + p.maxmp * A.mpRegen * .5);
});
H.on('pStatusK', (c) => { const A = acc(c); return A && A.stRes ? 1 - A.stRes : undefined; });
module.exports = { acc, CAP };
