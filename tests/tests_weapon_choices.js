'use strict';
const assert = require('node:assert/strict');
const AD = require('../src/artsdata');
const W = require('../src/weaponinstinct');
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.error('FAIL', name, e.stack); } };
const weapons = ['sword', 'heavy', 'spear', 'bow', 'fist', 'staff'];
function ctx(wt, fav = null) {
  const arts = { mastery: Object.fromEntries(weapons.map(w => [w, 150000])), spells: wt === 'staff' ? ['spark', 'bolt'] : [],
    mp: 40, st: {}, cd: {}, la: null, li: 0, lc: 0 };
  const c = { arts, tactic: { fleeAt: 30 }, mons: [], hp: 80 };
  const p = { maxhp: 100, atk: 10, matk: 12, maxmp: 50 };
  const tg = { id: 1, n: '目標', hp: 80, maxhp: 100, atb: .2, acted: true, st: {}, ch: null };
  c.mons = [tg]; c.hp = 80;
  const ready = k => AD.ART_ORDER[wt].includes(k) && !c.arts.cd[k];
  const on = (st, k) => st?.[k]?.t > 0;
  const usable = (act) => {
    if (act === 'flee' || act === 'attack' || act.startsWith('art:')) return true;
    if (!act.startsWith('spell:')) return false;
    const S = AD.SPELLS[act.slice(6)]; if (!S) return false;
    if (S.t === 'heal') return c.hp < p.maxhp;
    if (S.t === 'buff') return !on(c.arts.st, S.buff[0]);
    if (S.t === 'shield') return !on(c.arts.st, 'shield');
    if (S.t === 'regen') return !on(c.arts.st, 'regen') && c.hp < p.maxhp;
    if (S.t === 'ench') return !on(c.arts.st, 'infuse') && !!c.mons.length;
    if (S.t === 'summon') return !on(c.arts.st, 'summon') && !!c.mons.length;
    return true;
  };
  const strong = m => !!(m.elite || m.rare || m.boss);
  const tags = m => m.tags || [];
  const opt = (extra = {}) => ({ wt, favorite: fav, breaths: 0, sweepOK: true, ready, usable, strong, tags, tele: () => null, ...extra });
  return { c, p, tg, ready, choose: (extra) => W.choose(c, p, tg, opt(extra)) };
}
const cases = {
  sword: {
    s_iron(c, tg) { tg.tags = ['armored']; tg.hp = 90; },
    s_whirl(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    s_stance(c) { c.hp = 40; },
    s_pommel(c, tg) { tg.hp = 90; tg.atb = .8; },
    s_cross(c, tg) { tg.hp = 90; },
    sw_rush(c, tg) { tg.hp = 90; tg.acted = true; },
    sw_parry(c, tg) { c.hp = 70; c.mons.push({ ...tg, id: 2 }); },
    sw_chain(c, tg) { c.arts.la = { k: 's_iron', t: 3 }; tg.hp = 90; },
    sw_break(c, tg) { c.arts.li = 2; tg.hp = 90; },
    sw_gale(c, tg) { for (let i = 0; i < 2; i++) c.mons.push({ ...tg, id: 2 + i, hp: 50, maxhp: 100 }); tg.hp = 90; },
    sw_moon(c, tg) { tg.hp = 90; },
    sw_guard(c) { c.hp = 40; },
    sw_judge(c, tg) { tg.st.stun = { t: 1 }; },
    sw_dance(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    sw_final(c, tg) { c.arts.la = { k: 'sw_dance', t: 3 }; tg.hp = 90; },
  },
  heavy: {
    h_quake(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    h_charge(c, tg) { tg.hp = 90; },
    h_sunder(c, tg) { tg.tags = ['armored']; tg.hp = 90; },
    h_wall(c) { c.hp = 40; },
    h_crush(c, tg) { tg.st.stun = { t: 1 }; tg.hp = 90; },
    hv_slam(c, tg) { tg.hp = 90; tg.acted = true; },
    hv_spin(c, tg) { for (let i = 0; i < 2; i++) c.mons.push({ ...tg, id: 2 + i, hp: 50, maxhp: 100 }); tg.hp = 90; },
    hv_bone(c, tg) { tg.st.sunder = { t: 2 }; tg.hp = 90; },
    hv_roar(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    hv_cleave(c, tg) { c.arts.la = { k: 'h_charge', t: 3 }; tg.hp = 90; },
    hv_rift(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    hv_still(c) { c.hp = 40; },
    hv_head(c, tg) { tg.hp = 20; },
    hv_meteor(c, tg) { c.arts.la = { k: 'hv_roar', t: 3 }; c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    hv_titan(c, tg) { tg.st.stun = { t: 1 }; },
  },
  spear: {
    p_lunge(c, tg) { tg.hp = 90; tg.acted = true; },
    p_sweep(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    p_brace(c, tg) { c.hp = 70; c.mons.push({ ...tg, id: 2 }); },
    p_impale(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    p_star(c, tg) { tg.hp = 90; },
    sp_triple(c, tg) { tg.hp = 90; tg.acted = true; },
    sp_hook(c, tg) { tg.hp = 90; tg.atb = .8; },
    sp_vault(c, tg) { tg.hp = 90; },
    sp_wheel(c, tg) { for (let i = 0; i < 2; i++) c.mons.push({ ...tg, id: 2 + i, hp: 50, maxhp: 100 }); tg.hp = 90; },
    sp_heart(c, tg) { tg.hp = 90; },
    sp_wall(c) { c.hp = 40; },
    sp_rain(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    sp_dragon(c, tg) { c.arts.la = { k: 'p_lunge', t: 3 }; tg.hp = 90; },
    sp_sky(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    sp_god(c, tg) { c.arts.li = 2; tg.hp = 90; },
  },
  bow: {
    o_shot(c, tg) { tg.hp = 90; tg.acted = true; },
    o_rain(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    o_mark(c, tg) { tg.hp = 90; },
    o_cover(c) { c.hp = 40; },
    o_pierce(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    bw_triple(c, tg) { tg.hp = 90; tg.acted = true; },
    bw_pin(c, tg) { tg.hp = 90; tg.atb = .8; },
    bw_fan(c, tg) { for (let i = 0; i < 2; i++) c.mons.push({ ...tg, id: 2 + i, hp: 50, maxhp: 100 }); tg.hp = 90; },
    bw_snipe(c, tg) { c.arts.la = { k: 'o_mark', t: 3 }; tg.hp = 90; },
    bw_retreat(c, tg) { tg.hp = 90; },
    bw_hawk(c) { c.hp = 40; },
    bw_barrage(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    bw_heart(c, tg) { tg.st.bleed = { t: 2 }; tg.hp = 90; },
    bw_storm(c, tg) { c.arts.la = { k: 'o_rain', t: 3 }; c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    bw_meteor(c, tg) { c.arts.la = { k: 'bw_snipe', t: 3 }; tg.hp = 90; },
  },
  fist: {
    f_jab(c, tg) { tg.hp = 90; tg.acted = true; },
    f_flurry(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    f_guard(c) { c.hp = 40; },
    f_kick(c, tg) { tg.hp = 90; tg.atb = .8; },
    f_burst(c, tg) { tg.st.stun = { t: 1 }; tg.hp = 90; },
    ft_combo(c, tg) { tg.hp = 90; tg.acted = true; },
    ft_break(c, tg) { tg.tags = ['armored']; tg.hp = 90; },
    ft_sweep(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    ft_upper(c, tg) { c.arts.li = 2; tg.hp = 90; },
    ft_counter(c, tg) { c.hp = 70; c.mons.push({ ...tg, id: 2 }); },
    ft_iron(c) { c.hp = 40; },
    ft_storm(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    ft_crush(c, tg) { tg.st.stun = { t: 1 }; tg.hp = 90; },
    ft_rage(c, tg) { c.arts.la = { k: 'f_flurry', t: 3 }; c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    ft_god(c, tg) { c.arts.la = { k: 'f_burst', t: 3 }; tg.hp = 90; },
  },
  staff: {
    t_bolt(c, tg) { tg.hp = 90; tg.acted = true; },
    t_burst(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    t_focus(c) { c.arts.mp = 10; },
    t_ward(c) { c.hp = 40; },
    t_nova(c, tg) { tg.hp = 90; },
    st_flare(c, tg) { tg.hp = 90; },
    st_chain(c, tg) { tg.hp = 90; },
    st_frost(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    st_drain(c, tg) { c.arts.mp = 20; tg.hp = 90; },
    st_barrier(c) { c.hp = 40; },
    st_lance(c, tg) { tg.hp = 90; },
    st_meteor(c, tg) { c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    st_seal(c, tg) { tg.hp = 90; tg.atb = .8; },
    st_storm(c, tg) { c.arts.la = { k: 'st_frost', t: 3 }; c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }); tg.hp = 90; },
    st_cannon(c, tg) { c.arts.la = { k: 't_focus', t: 3 }; tg.hp = 90; },
  },
};
for (const wt of weapons) {
  for (const id of AD.ART_ORDER[wt]) test(`${wt} 在合理戰況能選到 ${AD.ARTS[id].n}`, () => {
    const { c, p, tg, choose } = ctx(wt);
    // 關掉較早的保命／打斷／同優先招，避免測不到後面的招。
    for (const k of AD.ART_ORDER[wt]) if (k !== id) c.arts.cd[k] = 99;
    cases[wt][id](c, tg, p);
    // 保命招本身需要低血；其他招測選招時把血拉回安全線。
    if (!['s_stance', 'sw_guard', 'sw_parry', 'h_wall', 'hv_still', 'p_brace', 'sp_wall', 'o_cover', 'bw_hawk', 'f_guard', 'ft_iron', 'ft_counter', 't_ward', 'st_barrier'].includes(id)) c.hp = 80;
    if (id === 't_focus' || id === 'st_drain') {/* keep low mp */}
    else if (wt === 'staff') c.arts.mp = 40;
    assert.equal(choose().a, 'art:' + id);
  });
}
test('可打斷時優先釘正確的蓄力目標，不先丟高傷', () => {
  for (const [wt, k] of [['sword', 's_pommel'], ['heavy', 'h_quake'], ['spear', 'p_lunge'], ['bow', 'o_shot'], ['fist', 'f_jab'], ['staff', 't_bolt']]) {
    const { c, p, tg, choose } = ctx(wt);
    const stone = { id: 2, n: '硬殼', hp: 50, maxhp: 50, ch: { n: '鐵壁', noInt: true }, st: {} };
    const dog = { id: 3, n: '吠者', hp: 40, maxhp: 40, ch: { n: '蓄力' }, st: {} };
    c.mons = [stone, dog, tg]; tg.hp = 90;
    assert.equal(choose().a, 'art:' + k);
    assert.equal(choose().tg, dog);
  }
});
test('拿手技不蓋過保命；兩招之間會普攻', () => {
  const { c, choose } = ctx('sword', 'sw_final');
  c.hp = 40; assert.equal(choose().a, 'art:sw_guard');
  c.hp = 80; c.arts.byWeapon = undefined;
  assert.equal(choose({ breaths: 2 }).a, 'attack');
});
test('法杖節奏可用已裝備攻擊咒文，不硬塞未裝備的重咒', () => {
  const { c, tg, choose } = ctx('staff');
  tg.hp = 90; tg.acted = true;
  assert.equal(choose({ breaths: 1 }).a, 'spell:spark');
  c.arts.spells = ['heal']; // 沒有攻擊咒文就退回普攻
  assert.equal(choose({ breaths: 1 }).a, 'attack');
});
test('劍士裝了強化／附魔會自動補上，不用手排', () => {
  const { c, p, tg, choose } = ctx('sword');
  c.arts.spells = ['valor', 'flamecoat', 'spark'];
  tg.hp = 90;
  assert.equal(choose().a, 'spell:valor');
  c.arts.st.valor = { t: 20 };
  assert.equal(choose().a, 'spell:flamecoat');
  c.arts.st.infuse = { t: 20, v: 'fire', n: 5 };
  // 附魔還在：有武技就打武技，不硬丟輸出咒
  for (const k of Object.keys(require('../src/artsdata').ARTS)) if (k !== 's_cross') c.arts.cd[k] = 99;
  assert.equal(choose().a, 'art:s_cross');
});
test('流派附魔斷了會先補屬性咒，範圍夠怪才放', () => {
  const { c, tg, choose } = ctx('sword');
  c.arts.sn = { s_infuse: 1 };
  c.arts.spells = ['cutter', 'spark'];
  tg.hp = 90;
  assert.equal(choose().a, 'spell:spark'); // 一隻怪：瞬發屬性攻擊補附魔
  c.arts.st.infuse = { t: 20, v: 'fire', n: 3 };
  c.mons.push({ ...tg, id: 2, hp: 50, maxhp: 100 }, { ...tg, id: 3, hp: 50, maxhp: 100 });
  for (const k of Object.keys(require('../src/artsdata').ARTS)) c.arts.cd[k] = 99;
  assert.equal(choose().a, 'spell:cutter');
});
test('低血會自動放治療／護盾咒', () => {
  const { c, tg, choose } = ctx('heavy');
  c.arts.spells = ['aegis', 'heal'];
  c.hp = 40; tg.hp = 90;
  for (const k of Object.keys(require('../src/artsdata').ARTS)) c.arts.cd[k] = 99;
  assert.equal(choose().a, 'spell:heal');
  c.arts.spells = ['aegis'];
  assert.equal(choose().a, 'spell:aegis');
});
process.exitCode = fail ? 1 : 0;
console.log(`${pass} 通過，${fail} 失敗`);
