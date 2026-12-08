'use strict';
const { SPELLS } = require('./artsdata');
// 長劍／重武／長槍／法杖的自動選招。短刀仍走 daggerinstinct。
// 只決定這次行動；冷卻、精神力、行動條、成長由既有戰鬥流程處理。
const INT = {
  sword: ['s_pommel', 'sw_rush', 'sw_break'],
  heavy: ['h_quake', 'hv_slam'],
  spear: ['p_lunge', 'sp_hook', 'sp_sky'],
  staff: ['t_bolt', 'st_lance', 'st_seal'],
};
function hasBuff(c, k) { return c.arts.st?.[k]?.t > 0; }
function after(c, k) { return c.arts.la?.t > 0 && c.arts.la.k === k; }
// 範圍咒：倍率矮要 3 隻才划算，一般 2 隻起
const aoeMin = (S) => (S && S.k < .85 ? 3 : 2);
// 粗估這次施法的「傷害／時間」，並看弱點；只用來在可放的咒文裡挑較好的
function spellScore(k, p, n, tg) {
  const S = SPELLS[k]; if (!S || !(S.k > 0)) return 0;
  const base = (p.matk || 0) + 8; // 白值粗估（等級細節不在這裡算，夠用來比較）
  let mult = S.k * (S.t === 'aoe' ? Math.max(1, n) : 1);
  if (S.el && tg) {
    if ((tg.weak || []).includes(S.el)) mult *= 1.5;
    else if ((tg.resist || []).includes(S.el)) mult *= .5;
  }
  const time = Math.max(S.ch || 0, S.ch === 0 ? .55 : 1);
  return (base * mult) / time;
}
function pickSpell(c, p, tg, usable, n) {
  let best = null, bestS = 0;
  const basic = (p.matk || 0) / Math.max(.8, p.gap || 1.1);
  for (const k of c.arts.spells || []) {
    const S = SPELLS[k];
    if (!S || !['hit', 'aoe'].includes(S.t)) continue;
    if (S.t === 'aoe' && n < aoeMin(S)) continue;
    if (!usable('spell:' + k, tg)) continue;
    const s = spellScore(k, p, n, tg);
    if (s > bestS) { bestS = s; best = k; }
  }
  // 比普攻魔力彈好一點才放，避免為了放而放
  return bestS > basic * 1.05 ? best : null;
}
function choose(c, p, tg, o) {
  const { wt, favorite: fav, ready, usable, strong, tags, breaths, sweepOK } = o;
  if (!tg || !INT[wt]) return null;
  const act = (a, m = tg) => ({ a, tg: m });
  const art = (k, m = tg) => act('art:' + k, m);
  const crowdN = () => (c.mons || []).filter(m => m.hp > 0).length;
  const basic = () => {
    if (wt === 'staff') {
      const spell = pickSpell(c, p, tg, usable, crowdN());
      if (spell) return act('spell:' + spell);
    }
    return act('attack');
  };
  const hp = c.hp / p.maxhp;
  if (hp * 100 < (c.tactic?.fleeAt ?? 30) && usable('flee', tg)) return act('flee');

  const charge = c.mons.find(m => m.hp > 0 && m.ch && !m.ch.noInt);
  if (charge) {
    for (const k of INT[wt]) if (ready(k)) return art(k, charge);
    const spell = c.arts.spells.find(k => {
      const s = SPELLS[k];
      return s?.int && !s.ch && usable('spell:' + k, charge);
    });
    if (spell) return act('spell:' + spell, charge);
  }

  if (wt === 'sword' && hp < .55 && !hasBuff(c, 'wall') && !hasBuff(c, 'stance') && !hasBuff(c, 'shield')) {
    if (ready('sw_guard')) return art('sw_guard');
    if (ready('s_stance')) return art('s_stance');
    if (ready('sw_parry')) return art('sw_parry');
  }
  if (wt === 'heavy' && hp < .55 && !hasBuff(c, 'wall') && !hasBuff(c, 'shield')) {
    if (ready('hv_still')) return art('hv_still');
    if (ready('h_wall')) return art('h_wall');
  }
  if (wt === 'spear' && hp < .55 && !hasBuff(c, 'brace') && !hasBuff(c, 'shield')) {
    if (ready('sp_wall')) return art('sp_wall');
    if (ready('p_brace')) return art('p_brace');
  }
  if (wt === 'staff' && hp < .55 && !hasBuff(c, 'shield')) {
    if (ready('st_barrier')) return art('st_barrier');
    if (ready('t_ward')) return art('t_ward');
  }
  if (wt === 'staff' && c.arts.mp < p.maxmp * .35 && ready('t_focus')) return art('t_focus');
  if (wt === 'staff' && c.arts.mp < p.maxmp * .45 && ready('st_drain')) return art('st_drain');

  if (breaths > 0) return basic();

  const crowd = c.mons.filter(m => m.hp > 0).length;
  const power = wt === 'staff' ? p.matk : p.atk;
  const wounded = tg.hp < tg.maxhp, lasting = tg.hp > power * 3;
  const pressure = crowd > 1 || strong(tg);
  const armored = tags(tg).includes('armored') && !(tg.st?.sunder?.t > 0);
  const stunned = c.mons.find(m => m.hp > 0 && m.st?.stun?.t > 0);
  const sundered = tg.st?.sunder?.t > 0, slowed = tg.st?.slow?.t > 0, burned = tg.st?.burn?.t > 0;
  const choices = [];
  const offer = (k, when, m = tg) => { if (when && ready(k)) choices.push(art(k, m)); };

  if (wt === 'sword') {
    offer('sw_judge', stunned, stunned);
    offer('sw_final', (after(c, 's_cross') || after(c, 'sw_dance')) && wounded && lasting);
    offer('sw_break', c.arts.li > 0 && lasting);
    offer('sw_chain', after(c, 's_iron') && lasting);
    offer('s_iron', armored || lasting);
    offer('sw_gale', crowd >= 3 && sweepOK && (wounded || tg.acted));
    offer('s_whirl', crowd >= 2 && sweepOK && (wounded || pressure));
    offer('sw_dance', crowd >= 2 && wounded && lasting);
    offer('s_cross', lasting && wounded);
    offer('sw_moon', lasting && wounded);
    offer('sw_rush', lasting && (tg.acted || wounded));
    offer('s_pommel', lasting && tg.atb >= .65 && !stunned);
    offer('sw_parry', !hasBuff(c, 'stance') && pressure && hp < .85);
  } else if (wt === 'heavy') {
    offer('hv_titan', stunned, stunned);
    offer('h_crush', (stunned || tg.hp < tg.maxhp * .3) && lasting, stunned || tg);
    offer('hv_head', tg.hp < tg.maxhp * .3 && tg.hp > power);
    offer('hv_cleave', after(c, 'h_charge') && lasting);
    offer('hv_meteor', after(c, 'hv_roar') && crowd >= 2 && sweepOK);
    offer('hv_bone', sundered && lasting);
    offer('h_sunder', armored && lasting);
    offer('h_quake', crowd >= 2 && sweepOK && (pressure || lasting));
    offer('hv_spin', crowd >= 3 && sweepOK && (wounded || tg.acted));
    offer('hv_rift', crowd >= 2 && sweepOK && lasting);
    offer('hv_roar', crowd >= 2 && !stunned && lasting);
    offer('h_charge', lasting && wounded);
    offer('hv_slam', lasting && (wounded || tg.acted));
  } else if (wt === 'spear') {
    offer('sp_god', c.arts.li > 0 && lasting);
    offer('sp_dragon', after(c, 'p_lunge') && lasting);
    offer('sp_heart', lasting && wounded);
    offer('sp_sky', crowd >= 2 && sweepOK && (pressure || lasting));
    offer('p_sweep', crowd >= 2 && sweepOK && (!slowed || pressure));
    offer('sp_wheel', crowd >= 3 && sweepOK && (wounded || tg.acted));
    offer('p_impale', crowd >= 2 && lasting);
    offer('sp_rain', crowd >= 2 && wounded && lasting);
    offer('p_star', lasting && wounded);
    offer('sp_triple', lasting && (wounded || tg.acted));
    offer('sp_vault', lasting && wounded);
    offer('sp_hook', lasting && !slowed && (tg.atb >= .65 || pressure));
    offer('p_lunge', lasting && (wounded || tg.acted));
    offer('p_brace', !hasBuff(c, 'brace') && pressure && hp < .85);
  } else if (wt === 'staff') {
    offer('st_cannon', after(c, 't_focus') && lasting);
    offer('st_storm', after(c, 'st_frost') && crowd >= 2 && sweepOK);
    offer('st_seal', lasting && !stunned && (pressure || tg.atb >= .65));
    offer('st_lance', lasting && wounded);
    offer('st_flare', lasting && !burned);
    offer('st_frost', crowd >= 2 && sweepOK && lasting);
    offer('t_burst', crowd >= 2 && sweepOK && (wounded || pressure));
    offer('st_chain', lasting && wounded);
    offer('st_meteor', crowd >= 2 && wounded && lasting);
    offer('t_nova', lasting && wounded);
    offer('t_bolt', lasting && (wounded || tg.acted));
    offer('st_drain', c.arts.mp < p.maxmp * .7 && lasting);
    // 已裝備咒文：範圍要怪夠多；弱點／圍毆時優先塞進候選
    const sp = pickSpell(c, p, tg, usable, crowd);
    if (sp) {
      const S = SPELLS[sp], hot = (S.el && (tg.weak || []).includes(S.el)) || (S.t === 'aoe' && crowd >= aoeMin(S));
      if (hot) choices.unshift(act('spell:' + sp));
      else choices.push(act('spell:' + sp));
    }
  }

  const preferred = choices.find(x => x.a === 'art:' + fav);
  if (preferred) return preferred;
  if (fav && ready(fav) && wounded && lasting) {
    if (wt === 'sword' && fav === 'sw_final' && ready('sw_dance')) return art('sw_dance');
    if (wt === 'sword' && fav === 'sw_chain' && ready('s_iron')) return art('s_iron');
    if (wt === 'heavy' && fav === 'hv_cleave' && ready('h_charge')) return art('h_charge');
    if (wt === 'heavy' && fav === 'hv_titan' && ready('hv_roar')) return art('hv_roar');
    if (wt === 'spear' && fav === 'sp_dragon' && ready('p_lunge')) return art('p_lunge');
    if (wt === 'staff' && fav === 'st_cannon' && ready('t_focus')) return art('t_focus');
    if (wt === 'staff' && fav === 'st_storm' && ready('st_frost')) return art('st_frost');
  }
  return choices[0] || basic();
}
module.exports = { choose };
