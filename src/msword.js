'use strict';
// 魔劍（2026-12-08 使用者決定收緊經濟：新的花錢處）
// 赫菲斯托斯眷族的工房賣的一次性魔劍：揮一下放出一整片屬性魔法，打完就碎。不用自己的魔力，也不會讓能力成長。
// 自動使用：場上有強敵（稀有怪、強化種、樓層主、歌利亞、牛頭人、異端兒），或同時 4 隻以上的怪。
// 對強敵最多只削掉牠最大 HP 的 30%——剩下的要自己打，偉業不能用錢買。
const H = require('./hooks');
const D = require('./data');
const Instant = require('./instant');

const MSW_EL = { fire: '炎', thunder: '雷', ice: '冰' };
const MSW_G = {
  lo: { n: '魔劍', dmg: 2000, mult: 4.5, cost: 20000 },
  hi: { n: '上等魔劍', dmg: 8000, mult: 8.5, cost: 90000 },
};
const MSW_MAX = 3, MSW_CD = 10, STRONG_CAP = .3;
const VERB = { fire: '烈焰吞沒了整條通道', thunder: '雷光在岩壁間來回炸開', ice: '寒氣一口氣凍住了前方' };

const nameOf = (s) => `${MSW_EL[s.el]}之${MSW_G[s.g].n}`;
const strong = (m) => !!(m.rare || m.elite || m.boss || m.ext || m.lord || m.k === 'mino' || m.k === 'xenos');
const weak = (m) => m.weak || (D.MON[m.k] || {}).weak || [];
const resist = (m) => m.resist || (D.MON[m.k] || {}).resist || [];
const list = (c) => (c.msw = Array.isArray(c.msw) ? c.msw : []);

// 挑哪一把：有強敵時先用上等的；屬性挑打得到最多弱點、最少抗性的
function pick(c) {
  const L = list(c); if (!L.length) return -1;
  const big = c.mons.some(strong);
  let best = -1, bs = -Infinity;
  L.forEach((s, i) => {
    let v = 0; for (const m of c.mons) v += (weak(m).includes(s.el) ? 1.5 : resist(m).includes(s.el) ? .5 : 1) * (strong(m) ? 3 : 1);
    v += (s.g === 'hi') === big ? .5 : 0;
    if (v > bs) { bs = v; best = i; }
  });
  return best;
}

function swing(c, i) {
  const L = list(c), s = L.splice(i, 1)[0], G = MSW_G[s.g];
  const A = H.api, PA = require('./party'), p = A.stats ? A.stats(c) : null;
  const scaled = p ? Math.max(G.dmg, Math.round(Math.max(p.matk || 0, p.atk || 0) * (G.mult || 4))) : G.dmg;
  let hit = 0, total = 0, weakN = 0;
  for (const m of [...c.mons]) {
    if (!(m.hp > 0)) continue;
    const k = weak(m).includes(s.el) ? 1.5 : resist(m).includes(s.el) ? .5 : 1; if (k > 1) weakN++;
    let d = Math.round(scaled * k * (.9 + A.rnd() * .2));
    if (strong(m)) d = Math.min(d, Math.round(m.maxhp * STRONG_CAP));
    d = Math.min(Instant.single(m.maxhp, d), m.hp);
    m.hp -= d; hit++; total += d; m.lastEl = s.el;
    c.sess && (c.sess.dealt += d);
    try { PA.onPlayerHit(c, m, d); } catch (_) { /* 沒有隊伍模組時略過 */ }
  }
  A.log(c, 'me spell', `你拔出${nameOf(s)}一揮——${VERB[s.el]}！${hit} 隻受到共 ${total.toLocaleString()} 點傷害${weakN ? '（弱點！）' : ''}。劍身碎成了閃著光的碎片。${L.length ? `（還剩 ${L.length} 把）` : ''}`);
  for (const m of [...c.mons]) if (m.hp <= 0) {
    if (m.ext) { try { require('./boss').defeat(c, null); } catch (_) { /* */ } } else A.kill(c, m);
  }
}

H.on('combatTick', (c) => {
  if (!list(c).length || !c.mons.length) return;
  c._mswCd = Math.max(0, (c._mswCd || 0) - .5); // 引擎一次推進 0.5 秒
  if (c._mswCd > 0) return;
  const want = c.mons.some((m) => strong(m) && m.hp > m.maxhp * .4) || c.mons.filter((m) => m.hp > 0).length >= 4;
  if (!want) return;
  const i = pick(c); if (i < 0) return;
  c._mswCd = MSW_CD;
  swing(c, i);
});

H.on('command', (c, m) => {
  if (m.a !== 'msw_buy') return undefined;
  if (!c.loc.town) return '要在地面才能買。';
  const g = MSW_G[m.g] ? m.g : null, el = MSW_EL[m.el] ? m.el : null;
  if (!g || !el) return '沒有這種魔劍。';
  if (list(c).length >= MSW_MAX) return `魔劍最多帶 ${MSW_MAX} 把。`;
  if (c.money < MSW_G[g].cost) return '法利不夠。';
  c.money -= MSW_G[g].cost; list(c).push({ el, g });
  H.api.log(c, 'loot', `赫菲斯托斯眷族的工房：買了一把${nameOf({ el, g })}（₣${MSW_G[g].cost.toLocaleString()}）。「別在室內揮。」`);
  return null;
});

// 城市「店家」用的資料
const shopView = (c) => ({ have: list(c).map(nameOf), max: MSW_MAX, el: MSW_EL,
  g: Object.fromEntries(Object.entries(MSW_G).map(([k, G]) => [k, { n: G.n, dmg: G.dmg, cost: G.cost }])) });

module.exports = { MSW_EL, MSW_G, MSW_MAX, MSW_CD, STRONG_CAP, shopView, strong, _swing: swing, _pick: pick };
