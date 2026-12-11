'use strict';
const { SPELLS } = require('./artsdata');
// 自動模式共用的咒文挑選：強化／護盾／附魔／範圍／流派附魔維持。
// 玩家裝了什麼就顧什麼，不必手排戰術。

const aoeMin = (S) => (S && S.k < .85 ? 3 : 2);
function hasBuff(c, k) { return c.arts.st?.[k]?.t > 0; }
function hasNode(c, k) { return !!(c.arts.sn && c.arts.sn[k]); }
function needInfuse(c) {
  return (hasNode(c, 's_infuse') || hasNode(c, 's_arc'))
    && !hasBuff(c, 'infuse')
    && (c.mons || []).some(m => m.hp > 0);
}
// 粗估傷害／時間（含詠唱威力補償 spChantK 與 c_ultra 瞬發）；弱點加成。只在可放的咒裡比較。
function spellScore(k, p, n, tg, c) {
  const S = SPELLS[k]; if (!S || !(S.k > 0)) return 0;
  const base = (p.matk || 0) + 8;
  const chRaw = S.ch || 0;
  const ck = 1 + Math.min(4, Math.max(0, chRaw)) * .35; // 對齊 arts.spChantK
  let mult = S.k * ck * (S.t === 'aoe' ? Math.max(1, n) : 1);
  if (S.el && tg) {
    if ((tg.weak || []).includes(S.el)) mult *= 1.5;
    else if ((tg.resist || []).includes(S.el)) mult *= .5;
  }
  const chEff = c && hasNode(c, 'c_ultra') && chRaw <= 2 ? 0 : chRaw;
  const time = Math.max(chEff, chEff === 0 ? .55 : 1);
  return (base * mult) / time;
}
function pickSpell(c, p, tg, usable, n, wt = 'staff') {
  let best = null, bestS = 0;
  const power = wt === 'staff' ? (p.matk || 0) : (p.atk || 0);
  const basic = power / Math.max(.8, p.gap || 1.1);
  // 物理武器門檻較高：有武技時別一直丟弱攻擊咒
  const bar = wt === 'staff' ? 1.05 : 1.4;
  for (const k of c.arts.spells || []) {
    const S = SPELLS[k];
    if (!S || !['hit', 'aoe'].includes(S.t)) continue;
    if (S.t === 'aoe' && n < aoeMin(S)) continue;
    if (!usable('spell:' + k, tg)) continue;
    const s = spellScore(k, p, n, tg, c);
    if (s > bestS) { bestS = s; best = k; }
  }
  return bestS > basic * bar ? best : null;
}
function pickFast(spells, types, usable, tg) {
  let best = null, bestCh = 99;
  for (const k of spells) {
    const S = SPELLS[k];
    if (!S || !types.includes(S.t)) continue;
    if (!usable('spell:' + k, tg)) continue;
    const ch = S.ch || 0;
    if (ch < bestCh || (ch === bestCh && (S.k || 0) > (SPELLS[best]?.k || 0))) {
      bestCh = ch; best = k;
    }
  }
  return best;
}
// 護盾／強化／回復／附魔／召喚／減益：usable 已擋「效果還在」
function pickSupport(c, p, tg, usable, { hp, lasting, pressure }) {
  const spells = c.arts.spells || [];
  const tryTypes = (types, when) => when ? pickFast(spells, types, usable, tg) : null;
  let k = tryTypes(['heal'], hp < .55);
  if (k) return k;
  k = tryTypes(['shield'], hp < .7);
  if (k) return k;
  k = tryTypes(['buff'], lasting || pressure || hp < .85);
  if (k) return k;
  k = tryTypes(['regen'], hp < .85);
  if (k) return k;
  k = tryTypes(['ench'], !hasBuff(c, 'infuse') && (lasting || needInfuse(c)));
  if (k) return k;
  k = tryTypes(['summon'], lasting && (pressure || hp < .9));
  if (k) return k;
  k = tryTypes(['debuff'], lasting);
  if (k) return k;
  return null;
}
// 流派附魔斷了：先附魔咒，再挑屬性攻擊／範圍（偏弱點、偏瞬發）
function pickInfuseSpell(c, p, tg, usable, n) {
  const spells = c.arts.spells || [];
  const ench = pickFast(spells, ['ench'], usable, tg);
  if (ench) return ench;
  let best = null, bestS = -1;
  for (const k of spells) {
    const S = SPELLS[k];
    if (!S || !S.el || !['hit', 'aoe'].includes(S.t)) continue;
    if (S.t === 'aoe' && n < aoeMin(S)) continue;
    if (!usable('spell:' + k, tg)) continue;
    let s = spellScore(k, p, n, tg);
    if (!(S.ch > 0)) s *= 1.25; // 瞬發優先把附魔補上
    if (s > bestS) { bestS = s; best = k; }
  }
  return best;
}
module.exports = { aoeMin, spellScore, pickSpell, pickSupport, pickInfuseSpell, needInfuse, hasBuff, hasNode };
