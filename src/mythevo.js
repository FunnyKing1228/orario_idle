// 神匠深層進化：每件紅裝都能進化（難度依來源樓層；早期六件保留專用被動敘事）
'use strict';
const H = require('./hooks');
const I = require('./items');
const X = H.api;

// 早期六件：專用深層被動（對熔岩／冰／闇／競技場）
const SPECIAL = [
  {
    from: '暗道獵手', pas: 'ambush2', n: '深層・夜襲手套',
    d: '暗道獵手浸過闇之森的蛾鱗。就算獵物已經醒了，也能從死角補一刀。',
    need: { '金核': 8, '蒼晶': 24, '晶狼的牙': 4, '硬甲獸的甲片': 6 },
    cost: 800000, minF: 28, band: 14,
  },
  {
    from: '苔光步靴', pas: 'first2', n: '深層・破霜踏靴',
    d: '靴底嵌了永不融化的碎晶。冰原上也能踩出第一道光。',
    need: { '金核': 6, '蒼晶': 20, '火蜥蜴的鱗': 3, '藍蝶的翅膀': 2 },
    cost: 600000, minF: 25, band: 12,
  },
  {
    from: '藍蝶的耳墜', pas: 'lure2', n: '深層・選蝶耳墜',
    d: '鱗粉被煉過，只引得動稀奇的、吃過魔石的。熔岩裡也不再因為多引怪而被多烤。',
    need: { '金核': 8, '蒼晶': 22, '藍蝶的翅膀': 4, '地獄犬的火焰袋': 2 },
    cost: 750000, minF: 28, band: 13,
  },
  {
    from: '硬甲獸的背殼', pas: 'shell2', n: '深層・玄甲背殼',
    d: '背殼補了熔岩魔像的核粉，競技場的潮湧也能多擋幾下。',
    need: { '金核': 10, '蒼晶': 28, '硬甲獸的甲片': 10, '熔岩魔像的核': 2 },
    cost: 1000000, minF: 37, band: 16,
  },
  {
    from: '大廳之王的戒指', pas: 'king2', n: '深層・不退深戒',
    d: '戒面嵌進白宮的耳骨碎片。殺意疊得更深，被打斷也不那麼容易散。',
    need: { '金核': 8, '蒼晶': 24, '幼龍的鱗片': 3, '地獄犬的牙': 3 },
    cost: 850000, minF: 36, band: 15,
  },
  {
    from: '蜥蜴之心', pas: 'tail2', n: '深層・再生心墜',
    d: '墜飾裡的魔石重新搏動。撐過致命傷時，血能回到一半。',
    need: { '金核': 6, '蒼晶': 18, '火蜥蜴的鱗': 4, '藍蝶的翅膀': 2 },
    cost: 550000, minF: 25, band: 12,
  },
];

// 被動 → 進化版（沒有專用敘事的，一律有對應 *2）
const PAS_EVO = {
  exec: 'exec2', first: 'first2', tail: 'tail2', guard: 'guard2', ambush: 'ambush2',
  shadow: 'shadow2', lure: 'lure2', shell: 'shell2', king: 'king2', quake: 'quake2',
  rage: 'rage2', swarm: 'swarm2', tide: 'tide2', mirror: 'mirror2', reap: 'reap2',
  ember: 'ember2', giant: 'giant2', scale: 'scale2',
};

// 依來源樓層挑素材包（越深越貴、越難凑）
function matPack(f) {
  if (f <= 12) return { '硬甲獸的甲片': 6 + Math.floor(f / 3), '幼龍的鱗片': 2 };
  if (f <= 27) return { '火蜥蜴的鱗': 3 + Math.floor((f - 19) / 3), '藍蝶的翅膀': 2 };
  if (f <= 37) return { '晶狼的牙': 3, '硬甲獸的甲片': 4, '地獄犬的牙': 2 };
  if (f <= 45) return { '熔岩魔像的核': 1, '地獄犬的火焰袋': 2, '霜狼的毛皮': 3 };
  return { '熔岩魔像的核': 2, '霜狼的毛皮': 4, '藍蝶的翅膀': 3 };
}

function autoEvo(N) {
  const f = N.f, deep = f >= 19;
  const gold = deep ? 10 + Math.floor((f - 19) / 3) : 5 + Math.floor(f / 3);
  const blue = deep ? 28 + (f - 19) * 2 : 16 + f;
  const cost = deep ? 900000 + (f - 19) * 80000 : 400000 + f * 40000;
  const minF = deep ? Math.min(50, f + 2) : Math.min(40, 22 + Math.floor(f / 2));
  const band = Math.min(25, I.bandOf(f) + (deep ? 3 : 4));
  const pas2 = PAS_EVO[N.pas];
  if (!pas2 || !I.PASSIVE[pas2]) return null;
  const P = I.PASSIVE[pas2];
  return {
    from: N.n, pas: pas2, n: '深層・' + N.n,
    d: `${N.n} 在深層重新鍛過。被動變成【${P.n}】。`,
    need: { 金核: gold, 蒼晶: blue, ...matPack(f) },
    cost, minF, band,
  };
}

const byFrom = {};
for (const e of SPECIAL) byFrom[e.from] = e;
for (const N of I.NAMED) {
  if (byFrom[N.n]) continue;
  const e = autoEvo(N);
  if (e) byFrom[N.n] = e;
}
const EVO = Object.values(byFrom);

const hasSmith = (c) => !!(c.dev && c.dev.includes('smith'));
const evoCost = (c, e) => (hasSmith(c) ? Math.round(e.cost * .5) : e.cost);

function findIt(c, id) {
  id = String(id);
  for (const sl of I.SLOTS) {
    const it = c.eq && c.eq[sl];
    if (it && it.id === id) return { it, where: 'eq', slot: sl };
  }
  const i = (c.inv || []).findIndex((x) => x && x.id === id);
  if (i >= 0) return { it: c.inv[i], where: 'inv', i };
  return null;
}

function canEvo(c, it) {
  if (!it || it.q !== 'myth' || it.evo) return null;
  const e = byFrom[it.n]; if (!e) return null;
  if ((c.maxFloor || 1) < e.minF) return { e, why: `要先到過 B${e.minF}。` };
  for (const [n, q] of Object.entries(e.need)) {
    const have = ((c.mats || {})[n] || 0) + ((c.bag || {})[n] || 0);
    if (have < q) return { e, why: `素材不夠：${n} 要 ${q}（現有 ${have}）。` };
  }
  const cost = evoCost(c, e);
  if (c.money < cost) return { e, why: `法利不夠（要 ₣${X.fmt(cost)}）。` };
  return { e, why: null, cost };
}

function takeMat(c, n, q) {
  c.mats = c.mats || {}; c.bag = c.bag || {};
  const fromMats = Math.min(c.mats[n] || 0, q);
  if (fromMats) { c.mats[n] -= fromMats; if (!c.mats[n]) delete c.mats[n]; q -= fromMats; }
  if (q > 0) { c.bag[n] = (c.bag[n] || 0) - q; if (!c.bag[n]) delete c.bag[n]; }
}

function evolve(c, id) {
  if (!c.loc || !c.loc.town || c.trip) return '要在地面的工房才能進化神匠。';
  if (c.mons && c.mons.length) return '戰鬥中不能進化。';
  const r = findIt(c, id); if (!r) return '找不到這件裝備。';
  const chk = canEvo(c, r.it); if (!chk || !chk.e) return '這件神匠不能進化（或已經進化過了）。';
  if (chk.why) return chk.why;
  const { e, cost } = chk, it = r.it;
  for (const [n, q] of Object.entries(e.need)) takeMat(c, n, q);
  c.money -= cost;
  it.evoFrom = it.n;
  it.n = e.n;
  it.d = e.d;
  it.pas = e.pas;
  it.band = Math.max(it.band || 1, e.band);
  it.evo = 1;
  it.f = Math.max(it.f || 1, e.minF);
  for (const k of Object.keys(it.fixed || {})) {
    if (typeof it.fixed[k] === 'number') it.fixed[k] = Math.round(it.fixed[k] * 1.12 * 1000) / 1000;
  }
  c.invVer = (c.invVer || 0) + 1;
  const smith = hasSmith(c) ? '你自己守著爐火，把神匠重新鍛了一遍。' : '工房的匠人把神匠重新鍛了一遍。';
  X.log(c, 'feat loot q-myth', `✦ ${smith}「${it.evoFrom}」→「${it.n}」。被動變成【${I.PASSIVE[e.pas].n}】。（−₣${X.fmt(cost)}）`);
  try { require('./hooks').run('charDirty', c); } catch (_) { /* */ }
  return null;
}

function listFor(c) {
  const out = [];
  const push = (it, worn) => {
    const chk = canEvo(c, it);
    if (!chk || !chk.e) {
      if (it && it.evo && it.pas && I.PASSIVE[it.pas]) {
        out.push({ id: it.id, n: it.n, from: it.evoFrom || '', pas: I.PASSIVE[it.pas], done: true, worn: !!worn });
      }
      return;
    }
    const e = chk.e, cost = evoCost(c, e);
    out.push({
      id: it.id, n: it.n, to: e.n, pas0: I.PASSIVE[it.pas], pas: I.PASSIVE[e.pas],
      need: e.need, cost, minF: e.minF, why: chk.why, ok: !chk.why, worn: !!worn, smith: hasSmith(c),
    });
  };
  for (const sl of I.SLOTS) if (c.eq && c.eq[sl]) push(c.eq[sl], true);
  for (const it of c.inv || []) push(it, false);
  return out;
}

H.on('view', (c) => ({ mythevo: { list: listFor(c), smith: hasSmith(c), n: EVO.length } }));
H.on('command', (c, m) => (m.a === 'mythevo' ? evolve(c, m.id) : undefined));

module.exports = { EVO, SPECIAL, PAS_EVO, evolve, canEvo, listFor, evoCost, byFrom };
