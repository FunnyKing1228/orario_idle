'use strict';
// 瞬發的整次出手合計最多拿走目標九成最大 HP；受傷的目標仍可補刀。
// 只在同步結算期間存在：連鎖、追擊和處刑共用額度，不進存檔，不以 tick 區分兩次獨立的出手。
const casts = new WeakMap();
const REACTION_SECONDS = 1; // 兩個引擎 tick；沒有這段可打斷時間的攻擊咒文仍照瞬發算
const budget = maxhp => Math.floor(maxhp * .9);
function run(caster, action) {
  if (casts.has(caster)) return action();
  casts.set(caster, new Map());
  try { return action(); } finally { casts.delete(caster); }
}
function limit(caster, target, damage) {
  const floors = casts.get(caster);
  if (!floors) return damage;
  if (!floors.has(target)) floors.set(target, Math.max(0, target.hp - budget(target.maxhp)));
  return Math.min(damage, Math.max(0, target.hp - floors.get(target)));
}
// 單段、沒有連鎖的瞬發；玩家和隊友的最大 HP 由戰鬥數值傳入。
const single = (maxhp, damage) => Math.min(budget(maxhp), damage);
module.exports = { run, limit, single, REACTION_SECONDS };
