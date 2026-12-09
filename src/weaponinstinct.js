'use strict';
const { SPELLS } = require('./artsdata');
const Sp = require('./spellinstinct');
// 長劍／重武／長槍／弓／法杖的自動選招。短刀仍走 daggerinstinct。
// 只決定這次行動；冷卻、精神力、行動條、成長由既有戰鬥流程處理。
const INT = {
  sword: ['s_pommel', 'sw_rush', 'sw_break'],
  heavy: ['h_quake', 'hv_slam'],
  spear: ['p_lunge', 'sp_hook', 'sp_sky'],
  bow: ['o_shot', 'bw_pin'],
  fist: ['f_jab', 'f_kick', 'ft_upper'],
  staff: ['t_bolt', 'st_lance', 'st_seal'],
};
function hasBuff(c, k) { return Sp.hasBuff(c, k); }
function after(c, k) { return c.arts.la?.t > 0 && c.arts.la.k === k; }
const aoeMin = Sp.aoeMin;
function choose(c, p, tg, o) {
  const { wt, favorite: fav, ready, usable, strong, tags, breaths, sweepOK } = o;
  if (!tg || !INT[wt]) return null;
  const act = (a, m = tg) => ({ a, tg: m });
  const art = (k, m = tg) => act('art:' + k, m);
  const crowdN = () => (c.mons || []).filter(m => m.hp > 0).length;
  const basic = () => {
    const spell = Sp.pickSpell(c, p, tg, usable, crowdN(), wt);
    if (spell) return act('spell:' + spell);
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
  if (wt === 'bow' && hp < .55 && !hasBuff(c, 'blur') && !hasBuff(c, 'shield')) {
    if (ready('bw_hawk')) return art('bw_hawk');
    if (ready('o_cover')) return art('o_cover');
  }
  if (wt === 'fist' && hp < .55 && !hasBuff(c, 'wall') && !hasBuff(c, 'shield')) {
    if (ready('ft_iron')) return art('ft_iron');
    if (ready('f_guard')) return art('f_guard');
    if (ready('ft_counter')) return art('ft_counter');
  }
  if (wt === 'staff' && hp < .55 && !hasBuff(c, 'shield')) {
    if (ready('st_barrier')) return art('st_barrier');
    if (ready('t_ward')) return art('t_ward');
  }
  if (wt === 'staff' && c.arts.mp < p.maxmp * .35 && ready('t_focus')) return art('t_focus');
  if (wt === 'staff' && c.arts.mp < p.maxmp * .45 && ready('st_drain')) return art('st_drain');

  const crowd = crowdN();
  const power = wt === 'staff' ? p.matk : p.atk;
  const lasting = tg.hp > power * 3;
  const pressure = crowd > 1 || strong(tg);

  // 已裝備的強化／護盾／附魔／治療：先顧好，玩家不用自己排
  const support = Sp.pickSupport(c, p, tg, usable, { hp, lasting, pressure });
  if (support) return act('spell:' + support);
  if (Sp.needInfuse(c)) {
    const inf = Sp.pickInfuseSpell(c, p, tg, usable, crowd);
    if (inf) return act('spell:' + inf);
  }

  if (breaths > 0) return basic();

  const wounded = tg.hp < tg.maxhp;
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
  } else if (wt === 'bow') {
    const marked = tg.st?.marked?.t > 0, bled = tg.st?.bleed?.t > 0;
    offer('bw_meteor', (after(c, 'bw_snipe') || after(c, 'bw_heart')) && lasting);
    offer('bw_snipe', (after(c, 'o_mark') || marked) && lasting && wounded);
    offer('bw_heart', bled && lasting);
    offer('bw_storm', after(c, 'o_rain') && crowd >= 2 && sweepOK);
    offer('o_pierce', crowd >= 2 && lasting);
    offer('o_rain', crowd >= 2 && sweepOK && (wounded || pressure));
    offer('bw_fan', crowd >= 3 && sweepOK && (wounded || tg.acted));
    offer('bw_barrage', crowd >= 2 && wounded && lasting);
    offer('bw_triple', lasting && (wounded || tg.acted));
    offer('o_mark', lasting && !marked && wounded);
    offer('bw_retreat', lasting && wounded);
    offer('bw_pin', lasting && !slowed && (tg.atb >= .65 || pressure));
    offer('o_shot', lasting && (wounded || tg.acted));
    offer('o_cover', !hasBuff(c, 'blur') && pressure && hp < .85);
  } else if (wt === 'fist') {
    offer('ft_god', (after(c, 'f_burst') || after(c, 'ft_crush')) && lasting);
    offer('ft_crush', stunned && lasting, stunned || tg);
    offer('f_burst', (stunned || lasting) && wounded, stunned || tg);
    offer('ft_rage', after(c, 'f_flurry') && crowd >= 2 && sweepOK);
    offer('ft_upper', c.arts.li > 0 && lasting);
    offer('ft_break', (sundered || armored) && lasting);
    offer('f_flurry', crowd >= 2 && sweepOK && (wounded || pressure));
    offer('ft_sweep', crowd >= 2 && sweepOK && lasting);
    offer('ft_storm', crowd >= 2 && wounded && lasting);
    offer('ft_combo', lasting && (wounded || tg.acted));
    offer('f_kick', lasting && !stunned && (tg.atb >= .65 || pressure));
    offer('f_jab', lasting && (wounded || tg.acted));
    offer('ft_counter', !hasBuff(c, 'wall') && pressure && hp < .85);
    offer('f_guard', !hasBuff(c, 'wall') && pressure && hp < .85);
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
  }

  // 已裝備攻擊／範圍咒：弱點或怪夠多時往前塞；物理武器也適用
  const sp = Sp.pickSpell(c, p, tg, usable, crowd, wt);
  if (sp) {
    const S = SPELLS[sp];
    const hot = (S.el && (tg.weak || []).includes(S.el)) || (S.t === 'aoe' && crowd >= aoeMin(S));
    if (hot) choices.unshift(act('spell:' + sp));
    else choices.push(act('spell:' + sp));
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
    if (wt === 'bow' && fav === 'bw_meteor' && ready('bw_snipe')) return art('bw_snipe');
    if (wt === 'bow' && fav === 'bw_snipe' && ready('o_mark')) return art('o_mark');
    if (wt === 'bow' && fav === 'bw_storm' && ready('o_rain')) return art('o_rain');
    if (wt === 'fist' && fav === 'ft_god' && ready('f_burst')) return art('f_burst');
    if (wt === 'fist' && fav === 'ft_rage' && ready('f_flurry')) return art('f_flurry');
  }
  return choices[0] || basic();
}
module.exports = { choose };
