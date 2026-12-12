'use strict';
// R4 魔劍武器（2026-12-08）：可以裝備的魔劍。跟 msword.js 的一次性魔劍不同，這把是拿在手上的武器——
// 普攻帶屬性（打弱點 ×1.5、抗性 ×0.5），戰鬥中每隔一段時間自動放一發整片的屬性魔法（每發扣一點耐久）；
// 耐久用完劍身就裂了：還能當普通武器用，但屬性和魔法都沒了，要回工房送修。
// 基本數值是同種武器訂做品的 85%，價錢是訂做品的 1.5 倍（不用素材）。只有裝在主手才有效。
const H = require('./hooks');
const D = require('./data');
const I = require('./items');
const Instant = require('./instant');

const MW_EL = { fire: '炎', thunder: '雷', ice: '冰' };
// lo：中層級（B13）；hi：深層級（B24）；abyss：無圖～星墜深淵級（B35，自帶 2 條詞條且可強化與洗石）
const MW_G = {
  lo:    { n: '魔劍',     maxB: 13, maxC: 800000,   k: 4, dur: 300, cd: 15, fix: 300000 },
  hi:    { n: '上等魔劍', maxB: 24, maxC: 12000000, k: 6, dur: 600, cd: 15, fix: 3000000 },
  abyss: { n: '深淵魔劍', maxB: 35, maxC: 99999999, k: 8, dur: 900, cd: 12, fix: 1500000, lines: 2 },
};
// 送修價：整把修好的價錢（使用者 12-08 定魔劍 ₣300,000），只用掉一部分就照比例
const MW = { statK: .85, costK: 1.5, strongCap: .15 };
const SUBS = ['sword', 'dagger', 'spear', 'heavy', 'bow', 'fist', 'staff'];
const VERB = { fire: '劍身噴出一道火流，整條通道都燒了起來', thunder: '劍尖迸出雷光，在怪物之間來回炸開', ice: '劍身揮出的寒氣把前方的怪物凍成一片' };

// 參照的訂做品
function refOf(sub, g) {
  const L = Object.values(D.GEAR).filter((x) => x.sub === sub && x.src === 'craft' && !x.form && x.b <= MW_G[g].maxB && x.cost <= MW_G[g].maxC).sort((a, b) => b.b - a.b || b.cost - a.cost);
  return L[0] || null;
}
function spec(sub, g) {
  const R = refOf(sub, g); if (!R) return null;
  const fixed = Object.fromEntries(Object.entries(R.fixed).map(([k, v]) => [k, Math.round(v * MW.statK * 1000) / 1000]));
  return { fixed, cost: Math.round(R.cost * MW.costK / 1000) * 1000, b: R.b };
}
const nameOf = (el, g, sub) => `${MW_EL[el]}之${MW_G[g].n}（${(D.WTYPE[sub] || {}).n || '劍'}）`;
// 舊的魔劍（120／200 發時買的）：上限跟著調高，多出來的發數直接補上
function up(it) { const m = it && it.mw, G = m && MW_G[m.g]; if (G && m.max < G.dur) { m.dur += G.dur - m.max; m.max = G.dur; } return it; }
const mwOf = (c) => { const w = c && c.eq && c.eq.weapon; return w && w.mw ? up(w).mw : null; };
const live = (c) => { const m = mwOf(c); return m && m.dur > 0 ? m : null; };
const strong = (m) => !!(m.rare || m.elite || m.boss || m.ext || m.lord || m.k === 'mino' || m.k === 'xenos');
const weak = (m) => m.weak || (D.MON[m.k] || {}).weak || [];
const resist = (m) => m.resist || (D.MON[m.k] || {}).resist || [];

function make(el, g, sub) {
  const S = spec(sub, g); if (!S) return null;
  const F = I.formsOf(sub)[0], G = MW_G[g];
  const lines = G.lines ? I.rollLines(H.api.rnd || Math.random, 'weapon', S.b, G.lines) : [];
  return { id: I.newId(), slot: 'weapon', sub, band: S.b, q: G.lines ? 'rare' : 'plain', f: 0, n: nameOf(el, g, sub), fixed: S.fixed, lines, tries: 0, plus: 0, enh: {},
    cost: S.cost, shop: true, isNew: true, ...(F ? { form: F.k } : {}),
    mw: { el, g, dur: G.dur, max: G.dur },
    d: `赫菲斯托斯眷族打的魔劍（可強化與打磨）。普攻帶${MW_EL[el]}屬性；戰鬥中會自己放出整片的${MW_EL[el]}魔法（${G.dur} 發後劍身會裂，要送修）。` };
}

// 普攻的屬性（engine.basicAttack 問）
H.on('weaponEl', (c) => { const m = live(c); return m ? m.el : undefined; });

// 戰鬥中冷卻好了就自動放一發
function release(c, m) {
  const G = MW_G[m.g], A = H.api, PA = require('./party'), p = require('./engine').stats(c), base = Math.max(p.atk, p.matk) * G.k * (1 + (p.skillDmg || 0));
  let hit = 0, total = 0, wk = 0;
  for (const x of [...c.mons]) {
    if (!(x.hp > 0)) continue;
    const k = weak(x).includes(m.el) ? 1.5 : resist(x).includes(m.el) ? .5 : 1; if (k > 1) wk++;
    let d = Math.round(base * k * (.9 + A.rnd() * .2) * (A.rnd() < p.crit ? 1.65 + p.critDmg * .75 : 1));
    if (strong(x)) d = Math.min(d, Math.round(x.maxhp * MW.strongCap));
    d = Math.min(Instant.single(x.maxhp, d), x.hp); x.hp -= d; x.lastEl = m.el; hit++; total += d;
    c.sess && (c.sess.dealt += d);
    try { PA.onPlayerHit(c, x, d); } catch (_) { /* */ }
  }
  m.dur--; m.n = (m.n || 0) + 1;
  A.log(c, 'me spell', `${c.eq.weapon.n}——${VERB[m.el]}！${hit} 隻受到共 ${total.toLocaleString()} 點傷害${wk ? '（弱點！）' : ''}。${m.dur > 0 ? (m.dur <= 5 ? `劍身上的紋路暗了下去（還能放 ${m.dur} 發）。` : '') : '劍身發出清脆的一聲，裂開了。'}`);
  for (const x of [...c.mons]) if (x.hp <= 0) { if (x.ext) { try { require('./boss').defeat(c, null); } catch (_) { /* */ } } else A.kill(c, x); }
}
H.on('combatTick', (c) => {
  const m = live(c); if (!m || !c.mons || !c.mons.length) return;
  c._mwCd = Math.max(0, (c._mwCd || 0) - .5);
  if (c._mwCd > 0) return;
  c._mwCd = MW_G[m.g].cd;
  release(c, m);
});

const fixCost = (it) => Math.round(((MW_G[it.mw.g] || MW_G.lo).fix) * (1 - it.mw.dur / it.mw.max) / 100) * 100;
function findMw(c, id) { const E = require('./engine'); const r = E.findItem(c, String(id)); return r && r.it.mw ? up(r.it) : null; }

H.on('command', (c, m) => {
  if (m.a === 'mw_buy') {
    if (!c.loc.town) return '要在地面才能買。';
    const g = MW_G[m.g] ? m.g : null, el = MW_EL[m.el] ? m.el : null, sub = SUBS.includes(m.sub) ? m.sub : null;
    if (!g || !el || !sub) return '沒有這種魔劍。';
    const it = make(el, g, sub); if (!it) return '沒有這種魔劍。';
    if (c.inv.length >= require('./engine').INV_MAX) return '背包滿了。';
    if (c.money < it.cost) return '法利不夠。';
    c.money -= it.cost; c.inv.push(it); c.invVer = (c.invVer || 0) + 1;
    H.api.log(c, 'loot', `赫菲斯托斯眷族的工房：買了一把${it.n}（₣${it.cost.toLocaleString()}）。「別讓它裂得太快。」`);
    return null;
  }
  if (m.a === 'mw_fix') {
    if (!c.loc.town) return '要在地面才能送修。';
    const it = findMw(c, m.id); if (!it) return '這不是魔劍。';
    if (it.mw.dur >= it.mw.max) return '這把不用修。';
    const v = fixCost(it); if (c.money < v) return '法利不夠。';
    c.money -= v; it.mw.dur = it.mw.max; c.invVer = (c.invVer || 0) + 1;
    H.api.log(c, 'loot', `工房的鍛冶師把${it.n}的紋路重新刻過一遍（₣${v.toLocaleString()}）。`);
    return null;
  }
  return undefined;
});

// 裝備卡片用
const view = (it) => (it && it.mw && up(it) ? { el: MW_EL[it.mw.el], dur: it.mw.dur, max: it.mw.max, k: MW_G[it.mw.g].k, cd: MW_G[it.mw.g].cd, fix: fixCost(it) } : null);
// 工房的架子
const shopView = () => ({ el: MW_EL, subs: SUBS.map((s) => ({ k: s, n: D.WTYPE[s].n })),
  g: Object.fromEntries(Object.entries(MW_G).map(([g, G]) => [g, { n: G.n, k: G.k, dur: G.dur, cd: G.cd, fix: G.fix, cost: Object.fromEntries(SUBS.map((s) => [s, (spec(s, g) || {}).cost || 0])),
    st: Object.fromEntries(SUBS.map((s) => [s, Object.entries((spec(s, g) || {}).fixed || {}).map(([k, v]) => I.fmtStat(k, v)).join('、')])) }])) });

module.exports = { up, MW, MW_G, MW_EL, SUBS, make, spec, refOf, view, shopView, fixCost, _release: release, live };
