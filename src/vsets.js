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
    n: '暮影', d: '闇之森的答案。全職業皆可湊齊，成套後比較吃得到暗殺。',
    floors: [46, 47, 48],
    slots: ['head', 'hands', 'ear', 'ring'],
    names: { head: '夜蛾紗', hands: '暗行手套', ear: '影耳骨', ring: '暮影紋戒' },
    bonus: {
      2: { n: '暮影・二件', d: '闇之森的怪較不容易一出現就醒；暴擊 +4%。' },
      4: { n: '暮影・四件', d: '闇之森怪不預醒；闇之森暴擊 +8%、暴傷 +15%。' },
    },
  },
  crystal: {
    n: '紫晶秘紋', d: '無圖地帶（B51–60）的答案。化解晶石區的魔力反噬，強化魔導輸出。',
    floors: [51, 52, 53, 54, 55, 56, 57, 58, 59, 60],
    slots: ['armor', 'head', 'ear', 'neck'],
    names: { armor: '紫晶織鎧', head: '秘紋晶冠', ear: '共鳴耳晶', neck: '深淵晶墜' },
    bonus: {
      2: { n: '紫晶秘紋・二件', d: '晶石區反傷與衰減減半；魔威 +8%、精神力上限 +8%。' },
      4: { n: '紫晶秘紋・四件', d: '完全免疫晶石區反傷與衰減；魔威 +16%、精神力上限 +16%。' },
    },
  },
  bell: {
    n: '沉鐘鎮魂', d: '沉鐘古城（B61–65）的答案。厚重守禦與節拍壓縮，適合硬扛深淵。',
    floors: [61, 62, 63, 64, 65],
    slots: ['armor', 'hands', 'feet', 'ring'],
    names: { armor: '古鐘板甲', hands: '鎮魂護手', feet: '沉城戰靴', ring: '鐘鳴指環' },
    bonus: {
      2: { n: '沉鐘鎮魂・二件', d: '減傷 +6%、HP +8%、狀態抗性 +15%。' },
      4: { n: '沉鐘鎮魂・四件', d: '減傷 +12%、HP +16%、狀態抗性 +25%；每次擊殺縮短所有武技冷卻 1 秒。' },
    },
  },
  star: {
    n: '墜星聖遺', d: '墜星之淵（B66–70）的終極套裝。凝聚星核餘輝，全職業通用。',
    floors: [66, 67, 68, 69, 70],
    slots: ['head', 'hands', 'feet', 'neck'],
    names: { head: '星冠遺鐵', hands: '隕星手甲', feet: '踏星長靴', neck: '星核吊墜' },
    bonus: {
      2: { n: '墜星聖遺・二件', d: '攻擊／魔威 +8%、HP +8%、暴擊 +3%。' },
      4: { n: '墜星聖遺・四件', d: '攻擊／魔威 +16%、HP +16%、暴傷 +28%、強敵傷害 +12%。' },
    },
  },
};

function themeOf(f) {
  if (f >= 40 && f <= 41) return 'ash';
  if (f >= 42 && f <= 45) return 'frost';
  if (f >= 46 && f <= 48) return 'dusk';
  if (f >= 49 && f <= 50) return ['ash', 'frost', 'dusk'][Math.floor(Math.random() * 3)];
  if (f >= 51 && f <= 60) return 'crystal';
  if (f >= 61 && f <= 65) return 'bell';
  if (f >= 66) return 'star';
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
  if (k === 'crystal') { it.fixed.magPct = (it.fixed.magPct || 0) + .05; it.fixed.mpPct = (it.fixed.mpPct || 0) + .05; }
  if (k === 'bell') { it.fixed.hpPct = (it.fixed.hpPct || 0) + .05; it.fixed.dmgTaken = (it.fixed.dmgTaken || 0) + .03; }
  if (k === 'star') { it.fixed.atkPct = (it.fixed.atkPct || 0) + .05; it.fixed.magPct = (it.fixed.magPct || 0) + .05; it.fixed.critDmg = (it.fixed.critDmg || 0) + .08; }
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

function crystalK(c) {
  const n = pieces(c, 'crystal');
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
    for (const need of [2, 4]) if (n >= need && S.bonus[need]) out.push({ k, need, ...S.bonus[need], cnt: n });
  }
  return out;
}

// 套裝數值加成（掛在 stats）
H.on('stats', (c, r) => {
  if (c && c.lvGate && c.lvGate.fight) return;
  const az = (() => { try { return require('./engine').areaHere(c); } catch (_) { return {}; } })();
  if (pieces(c, 'ash') >= 4 && az.lava) r.atkPct = (r.atkPct || 0) + .08;
  if (pieces(c, 'frost') >= 4 && az.chill) r.speedPct = (r.speedPct || 0) + .1;
  if (pieces(c, 'dusk') >= 2) r.crit = (r.crit || 0) + .04;
  if (pieces(c, 'dusk') >= 4 && az.dwood) { r.crit = (r.crit || 0) + .04; r.critDmg = (r.critDmg || 0) + .15; }
  const cn = pieces(c, 'crystal');
  if (cn >= 2) { const v = cn >= 4 ? .16 : .08; r.magPct = (r.magPct || 0) + v; r.mpPct = (r.mpPct || 0) + v; }
  const bn = pieces(c, 'bell');
  if (bn >= 2) { r.dmgTaken = (r.dmgTaken || 0) + (bn >= 4 ? .12 : .06); r.hpPct = (r.hpPct || 0) + (bn >= 4 ? .16 : .08); r.stRes = (r.stRes || 0) + (bn >= 4 ? .25 : .15); }
  const sn = pieces(c, 'star');
  if (sn >= 2) {
    const v = sn >= 4 ? .16 : .08;
    r.atkPct = (r.atkPct || 0) + v; r.magPct = (r.magPct || 0) + v; r.hpPct = (r.hpPct || 0) + v; r.crit = (r.crit || 0) + .03;
    if (sn >= 4) { r.critDmg = (r.critDmg || 0) + .28; r.vsStrong = (r.vsStrong || 0) + .12; }
  }
});
H.on('kill', (c) => {
  if (!c || !c.arts || (c.lvGate && c.lvGate.fight)) return;
  if (pieces(c, 'bell') >= 4) {
    for (const ck of Object.keys(c.arts.cd || {})) if (!ck.startsWith('_')) { c.arts.cd[ck] -= 1; if (c.arts.cd[ck] <= 0) delete c.arts.cd[ck]; }
  }
});

H.on('view', (c) => ({
  vsets: {
    sets: Object.fromEntries(Object.entries(SETS).map(([k, S]) => [k, { n: S.n, d: S.d, floors: S.floors, slots: S.slots, names: S.names, bonus: S.bonus }])),
    worn: counts(c),
    active: bonuses(c),
  },
}));

module.exports = { SETS, makeViolet, themeOf, counts, pieces, lavaK, chillK, crystalK, duskAwake, duskMaybeAwake, bonuses };
