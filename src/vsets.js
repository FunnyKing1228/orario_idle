// B40+ 紫裝套裝：成套後才能穩掛對應機制區（熔灰／霜紋／暮影）
'use strict';
const H = require('./hooks');
const I = require('./items');

const SETS = {
  ash: {
    n: '熔灰', d: '灰燼與熔岩的答案。成套後比較不怕被烤。',
    floors: [40, 41],
    slots: ['feet', 'hands', 'armor', 'ring'],
    names: { feet: '灰燼纏足', hands: '熔渣手套', armor: '焦殼甲', ring: '餘燼戒' },
    bonus: {
      2: { n: '熔灰・二件', d: '熔岩持續燒傷減半。' },
      4: { n: '熔灰・四件', d: '不受熔岩持續燒傷；熔岩區傷害 +8%。' },
    },
  },
  frost: {
    n: '霜紋', d: '冰原與凍土的答案。成套後手腳不會那麼僵。',
    floors: [42, 43, 44, 45],
    slots: ['armor', 'head', 'feet', 'neck'],
    names: { armor: '霜裘裡衣', head: '凍冕', feet: '裂冰靴', neck: '霜心墜' },
    bonus: {
      2: { n: '霜紋・二件', d: '冰原減速減半。' },
      4: { n: '霜紋・四件', d: '不受冰原減速；冰原出手速度 +10%。' },
    },
  },
  dusk: {
    n: '暮影', d: '闇之森的答案。成套後比較吃得到暗殺。',
    floors: [46, 47, 48],
    slots: ['head', 'hands', 'weapon', 'ear'],
    names: { head: '夜蛾紗', hands: '暗行手套', weapon: '暮牙短匕', ear: '影耳骨' },
    bonus: {
      2: { n: '暮影・二件', d: '闇之森的怪較不容易一出現就醒。' },
      4: { n: '暮影・四件', d: '闇之森怪不預醒；闇之森暴擊 +8%。' },
    },
  },
};

function themeOf(f) {
  if (f >= 40 && f <= 41) return 'ash';
  if (f >= 42 && f <= 45) return 'frost';
  if (f >= 46 && f <= 48) return 'dusk';
  if (f >= 49) return ['ash', 'frost', 'dusk'][Math.floor(Math.random() * 3)];
  return null;
}

function makeViolet(rnd, f, setK) {
  const k = setK || themeOf(f); if (!k || !SETS[k]) return null;
  const S = SETS[k];
  const slot = S.slots[Math.floor(rnd() * S.slots.length)];
  const sub = slot === 'weapon' ? 'dagger' : undefined;
  const band = I.bandOf(Math.max(f, S.floors[0]));
  const it = I.makeItem(rnd, { slot, sub, band, q: 'violet', f });
  it.vset = k;
  it.n = S.names[slot] || it.n;
  it.d = `${S.n}套・${S.d}`;
  // 紫裝略帶區域向固定屬性
  if (k === 'ash') { it.fixed.hpPct = (it.fixed.hpPct || 0) + .04; it.fixed.dmgTaken = (it.fixed.dmgTaken || 0) + .03; }
  if (k === 'frost') { it.fixed.speedPct = (it.fixed.speedPct || 0) + .03; it.fixed.defPct = (it.fixed.defPct || 0) + .04; }
  if (k === 'dusk') { it.fixed.crit = (it.fixed.crit || 0) + .03; it.fixed.evade = (it.fixed.evade || 0) + .02; }
  return it;
}

function counts(c) {
  const o = {};
  for (const sl of I.SLOTS) {
    const it = c.eq && c.eq[sl];
    if (it && it.vset) o[it.vset] = (o[it.vset] || 0) + 1;
  }
  return o;
}

function pieces(c, k) { return counts(c)[k] || 0; }

function lavaK(c) {
  const n = pieces(c, 'ash');
  if (n >= 4) return 0;
  if (n >= 2) return .5;
  return 1;
}

function chillK(c) {
  const n = pieces(c, 'frost');
  if (n >= 4) return 0;
  if (n >= 2) return .5;
  return 1;
}

function duskAwake(c) {
  // true = 仍然強制預醒；false = 不預醒
  return pieces(c, 'dusk') < 4;
}

function duskMaybeAwake(c, rnd) {
  const n = pieces(c, 'dusk');
  if (n >= 4) return false;
  if (n >= 2) return rnd() < .45; // 二件：約一半不預醒
  return true;
}

function bonuses(c) {
  const out = [], C = counts(c);
  for (const [k, n] of Object.entries(C)) {
    const S = SETS[k]; if (!S) continue;
    for (const need of [2, 4]) if (n >= need && S.bonus[need]) out.push({ k, need, ...S.bonus[need], n });
  }
  return out;
}

// 四件套數值加成（掛在 stats）
H.on('stats', (c, r) => {
  if (c && c.lvGate && c.lvGate.fight) return;
  const az = (() => { try { return require('./engine').areaHere(c); } catch (_) { return {}; } })();
  if (pieces(c, 'ash') >= 4 && az.lava) r.atkPct = (r.atkPct || 0) + .08;
  if (pieces(c, 'frost') >= 4 && az.chill) r.speedPct = (r.speedPct || 0) + .1;
  if (pieces(c, 'dusk') >= 4 && az.dwood) r.crit = (r.crit || 0) + .08;
});

H.on('view', (c) => ({
  vsets: {
    sets: Object.fromEntries(Object.entries(SETS).map(([k, S]) => [k, { n: S.n, d: S.d, slots: S.slots, names: S.names, bonus: S.bonus }])),
    worn: counts(c),
    active: bonuses(c),
  },
}));

module.exports = { SETS, makeViolet, themeOf, counts, pieces, lavaK, chillK, duskAwake, duskMaybeAwake, bonuses };
