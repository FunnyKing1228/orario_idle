'use strict';
const { SPELLS } = require('./artsdata');
const Sp = require('./spellinstinct');
// 刃風每多打一個目標，既有武技就多一份成長。自動選招依包圍人數拉開節奏；
// 初始可應對三隻，之後每個額外目標要先周旋八次普攻。手動使用沒有這個限制。
const sweepCost = n => 8 * (n - 1);
const sweepBeats = a => a.daggerSweepBeats ?? sweepCost(3);
// 短刀試行：只選本次行動，不改目標、冷卻、行動條或成長。排不到適合的招就普攻。
function choose(c, p, tg, pin, { ready, usable, tele, strong, favorite: fav }) {
  const a = c.arts;
  const act = (k, m = tg) => ({ a: k, tg: m });
  const art = (k, m = tg) => act('art:' + k, m);
  const basic = () => {
    const spell = Sp.pickSpell(c, p, tg, usable, (c.mons || []).filter(m => m.hp > 0).length, 'dagger');
    if (spell) return act('spell:' + spell);
    return act('attack');
  };
  if (!tg) return null;
  const hp = c.hp / p.maxhp;
  if (hp * 100 < (c.tactic?.fleeAt ?? 30) && usable('flee', tg)) return act('flee');
  const charge = c.mons.find(m => m.hp > 0 && m.ch && !m.ch.noInt);
  if (charge) {
    if (ready('d_pin')) return art('d_pin', charge);
    const spell = a.spells.find(k => {
      const s = SPELLS[k];
      return s?.int && !s.ch && usable('spell:' + k, charge);
    });
    if (spell) return act('spell:' + spell, charge);
  }
  const blur = a.st.blur?.t > 0, crowd = c.mons.length;
  if (hp < .55 && !blur && c.mons.some(m => m.hp > 0 && !(m.st?.stun?.t > 0))) {
    if (ready('d_mirage')) return art('d_mirage');
    if (ready('d_blur')) return art('d_blur');
  }
  // 影縫與背刺各用一次行動；真打斷的接招優先於個人偏好。純造機會的影縫也可接影襲。
  if (pin) {
    if (!pin.interrupted && fav === 'd_shadow' && ready('d_shadow')) return art('d_shadow', pin.tg);
    if (ready('d_back')) return art('d_back', pin.tg);
    if (ready('d_shadow')) return art('d_shadow', pin.tg);
  }
  const lasting0 = tg.hp > p.atk * 3, pressure0 = crowd > 1 || strong(tg);
  const support = Sp.pickSupport(c, p, tg, usable, { hp, lasting: lasting0, pressure: pressure0 });
  if (support) return act('spell:' + support);
  if (Sp.needInfuse(c)) {
    const inf = Sp.pickInfuseSpell(c, p, tg, usable, crowd);
    if (inf) return act('spell:' + inf);
  }
  // 通常的兩招之間實際普攻兩次；換怪、技能冷卻完或更換偏好都不會補發武技。
  if (a.daggerBreaths > 0) return basic();
  const wounded = tg.hp < tg.maxhp, lasting = lasting0;
  const pressure = pressure0, bleed = tg.st?.bleed?.t > 0;
  const stunned = c.mons.find(m => m.hp > 0 && m.st?.stun?.t > 0);
  const after = k => a.la?.t > 0 && a.la.k === k;
  const choices = [];
  const offer = (k, when, m = tg) => { if (when && ready(k)) choices.push(art(k, m)); };
  // 明確的破綻才選對應武技。高倍率與多段收尾不拿來起手掃掉滿血小怪。
  offer('d_back', stunned, stunned);
  offer('d_shadow', stunned, stunned);
  offer('d_throat', wounded && tg.hp < tg.maxhp * .3 && tg.hp > p.atk);
  offer('d_assassin', blur && wounded && lasting);
  offer('d_finale', after('d_flurry') && wounded && lasting);
  offer('d_storm', crowd >= 3 && sweepBeats(a) >= sweepCost(crowd) && (wounded || tg.acted));
  offer('d_cross', a.lc > 0 && wounded && lasting);
  offer('d_venom', bleed && lasting);
  offer('d_mirage', !blur && crowd >= 3);
  offer('d_blur', !blur && pressure && hp < .8);
  offer('d_flurry', crowd >= 2 && wounded && lasting);
  offer('d_rend', !bleed && wounded && lasting && (pressure || tg.hp > p.atk * 5));
  offer('d_feint', lasting && tg.atb >= .65 && !stunned);
  offer('d_twin', (wounded || tg.acted) && tg.hp > p.atk);
  const sp = Sp.pickSpell(c, p, tg, usable, crowd, 'dagger');
  if (sp) {
    const S = SPELLS[sp];
    const hot = (S.el && (tg.weak || []).includes(S.el)) || (S.t === 'aoe' && crowd >= Sp.aoeMin(S));
    if (hot) choices.unshift(act('spell:' + sp));
    else choices.push(act('spell:' + sp));
  }
  const preferred = choices.find(x => x.a === 'art:' + fav);
  if (preferred) return preferred;
  // 有時間才替偏好鋪路，對有蓄力機制的敵人保留影縫；不透支冷卻中的收尾招。
  if (fav && ready(fav) && wounded && lasting) {
    if ((fav === 'd_back' || fav === 'd_shadow' || fav === 'd_pin') &&
        !c.mons.some(m => m.ch || m.ext || tele(m)) && !stunned && !(tg.sti > 0) && ready('d_pin')) return art('d_pin');
    if (fav === 'd_venom' && !bleed && ready('d_rend')) return art('d_rend');
    if (fav === 'd_assassin' && !blur && ready('d_blur')) return art('d_blur');
    if (fav === 'd_finale' && ready('d_flurry')) return art('d_flurry');
  }
  return choices[0] || basic();
}
module.exports = { choose, sweepBeats };
