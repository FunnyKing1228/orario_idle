// 神匠深層進化：B40 起開放；工錢千萬級；每件紅裝都能進化
'use strict';
const H = require('./hooks');
const I = require('./items');
const X = H.api;

const UNLOCK_F = 40; // 到過 B40 才開神匠進化

// 早期六件：專用深層被動（對熔岩／冰／闇／競技場）——工錢皆 ≥1000 萬
const SPECIAL = [
  {
    from: '暗道獵手', pas: 'ambush2', n: '深層・夜襲手套',
    d: '暗道獵手浸過闇之森的蛾鱗。就算獵物已經醒了，也能從死角補一刀。',
    need: { '金核': 14, '蒼晶': 48, '晶狼的牙': 6, '硬甲獸的甲片': 8 },
    cost: 12000000, minF: 40, band: 14,
  },
  {
    from: '苔光步靴', pas: 'first2', n: '深層・破霜踏靴',
    d: '靴底嵌了永不融化的碎晶。冰原上也能踩出第一道光。',
    need: { '金核': 12, '蒼晶': 40, '霜狼的毛皮': 5, '冰晶蛇的鱗': 4 },
    cost: 10000000, minF: 40, band: 12,
  },
  {
    // 唯一下層材料：原件就是藍蝶——重鍛時用原鱗粉當「種子」，再加深層焰材
    from: '藍蝶的耳墜', pas: 'lure2', n: '深層・選蝶耳墜',
    d: '鱗粉被煉過，只引得動稀奇的、吃過魔石的。熔岩裡也不再因為多引怪而被多烤。',
    need: { '金核': 14, '蒼晶': 44, '藍蝶的翅膀': 6, '地獄犬的火焰袋': 3 },
    cost: 11000000, minF: 40, band: 13,
  },
  {
    from: '硬甲獸的背殼', pas: 'shell2', n: '深層・玄甲背殼',
    d: '背殼補了熔岩魔像的核粉，競技場的潮湧也能多擋幾下。',
    need: { '金核': 18, '蒼晶': 56, '硬甲獸的甲片': 12, '熔岩魔像的核': 3 },
    cost: 15000000, minF: 40, band: 16,
  },
  {
    from: '大廳之王的戒指', pas: 'king2', n: '深層・不退深戒',
    d: '戒面嵌進白宮的耳骨碎片。殺意疊得更深，被打斷也不那麼容易散。',
    need: { '金核': 16, '蒼晶': 50, '幼龍的鱗片': 5, '地獄犬的牙': 4 },
    cost: 13000000, minF: 40, band: 15,
  },
  {
    from: '蜥蜴之心', pas: 'tail2', n: '深層・再生心墜',
    d: '墜飾裡的魔石重新搏動。撐過致命傷時，血能回到一半。',
    need: { '金核': 12, '蒼晶': 36, '火蜥蜴的鱗': 6, '熔岩蛞蝓的黏液': 4 },
    cost: 10000000, minF: 40, band: 12,
  },
];

// 被動 → 進化版（沒有專用敘事的，一律有對應 *2）
const PAS_EVO = {
  exec: 'exec2', first: 'first2', tail: 'tail2', guard: 'guard2', ambush: 'ambush2',
  shadow: 'shadow2', lure: 'lure2', shell: 'shell2', king: 'king2', quake: 'quake2',
  rage: 'rage2', swarm: 'swarm2', tide: 'tide2', mirror: 'mirror2', reap: 'reap2',
  ember: 'ember2', giant: 'giant2', scale: 'scale2',
  echo: 'echo2', mana: 'mana2', pierce: 'pierce2', combo: 'combo2',
  chrono: 'chrono2', frost: 'frost2', blood: 'blood2', warden: 'warden2',
};

// 舊版神匠去重改表前曾持有的被動對照（僅供啟動時修補被誤覆蓋的已進化舊件）
const LEGACY_PAS = {
  '雙頭水蛇的鱗劍': 'tide',
  '晶石荒野的指環': 'mirror',
  '晶石峽谷的踏靴': 'first',
  '白宮前庭的耳骨': 'king',
  '灰燼平原的行靴': 'first',
  '冰原的霜裘': 'shell',
  '冰河的霜巨劍': 'ember',
  '冰之迴廊的凍戒': 'mirror',
  '荒野入口的骨盾': 'guard',
  '空洞兵的護手': 'shell',
  '迷宮底的殘響刃': 'shadow',
  '裂縫邊的紫晶墜': 'tide',
  '虛空側廊的無聲弓': 'ambush',
  '深淵之瞳的凝視': 'giant',
  '溺城衛兵的盔': 'shell',
  '市集秤手的手套': 'exec',
  '鐘樓的小鈴': 'first',
  '星砂沙漏': 'tide',
  '觀星者的指環': 'mirror',
};

// 依裝備「實際持有的被動」決定進化結果，避免改表前的舊神匠在進化時被強行換成別系被動
function evoPasFor(it, e) {
  const fromItem = it && it.pas && PAS_EVO[it.pas];
  if (fromItem && I.PASSIVE[fromItem]) return fromItem;
  return e.pas;
}

// 依來源樓層挑素材包（越深越貴、越難凑）。不下層藍蝶——那是 B6–7 稀有，只留給「藍蝶的耳墜」主題件。
function matPack(f) {
  if (f <= 12) return { '硬甲獸的甲片': 8 + Math.floor(f / 3), '幼龍的鱗片': 3 };
  if (f <= 18) return { '地獄犬的爪': 4, '熊獸的毛皮': 3, '戰鬥野豬的獠牙': 3 };
  if (f <= 27) return { '火蜥蜴的鱗': 4 + Math.floor((f - 19) / 3), '晶狼的牙': 4, '魔像的晶核': 2 };
  if (f <= 37) return { '晶狼的牙': 4, '地獄犬的牙': 3, '白宮巨人的角': 2 };
  if (f <= 45) return { '熔岩魔像的核': 2, '地獄犬的火焰袋': 3, '霜狼的毛皮': 4 };
  if (f <= 55) return { '灰燼惡魔的角': 3, '霜狼的毛皮': 4, '夜蛾的鱗粉': 4 };
  return { '荒野飛龍的翼膜': 3, '弗摩爾的角': 3, '熔岩魔像的核': 3 };
}

function autoEvo(N) {
  const f = N.f, deep = f >= 19;
  const gold = deep ? 16 + Math.floor((f - 19) / 2) : 10 + Math.floor(f / 2);
  const blue = deep ? 48 + (f - 19) * 3 : 32 + f * 2;
  // 工錢：早期紅裝約 1000–1400 萬；深層來源再往上爬到兩千萬級
  const cost = deep ? 14000000 + (f - 19) * 500000 : 10000000 + f * 300000;
  // 一律 B40 才開；更深來源的件仍可要求再深一點（但不低於 40）
  const minF = Math.max(UNLOCK_F, deep ? Math.min(55, f + 2) : UNLOCK_F);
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

// 第一次達到 B40：簡短解鎖劇情（只講一次）
function openStory(c) {
  if (!c || (c.maxFloor || 1) < UNLOCK_F || c.mythevoOpen) return false;
  c.mythevoOpen = 1;
  X.log(c, 'sys feat', '工房爐火旁，滿手灼傷的匠人抬起頭：「……你到過 B40 了？那下面的神匠，跟上面不是同一回事。」');
  X.log(c, 'sys', '「拿金核、蒼晶，再加一點深層的材——我可以幫你『再鍛』一回。先備好一千萬。」');
  X.log(c, 'loot q-myth', '✦ 工房捎話：紅裝可以重鍛了。');
  try {
    const W = require('./world');
    if (W && typeof W._api === 'function') {
      const api = W._api();
      if (api && api.inbox) api.inbox(c, '【工房】匠人捎來口信：「到 B40 了？帶深層素材來，紅裝我能重鍛。先備好一千萬。」', 'loot ev');
    }
  } catch (_) { /* */ }
  try { require('./hooks').run('charDirty', c); } catch (_) { /* */ }
  return true;
}

function unlocked(c) {
  if ((c.maxFloor || 1) < UNLOCK_F) return false;
  openStory(c); // 已達門檻但還沒聽過劇情的（含舊存檔）補講一次
  return true;
}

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
  if (!unlocked(c)) return { e, why: `要先到過 B${UNLOCK_F}，工房才肯動神匠的深層重鍛。` };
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
  if (!unlocked(c)) return `要先到過 B${UNLOCK_F}，工房才肯動神匠的深層重鍛。`;
  const r = findIt(c, id); if (!r) return '找不到這件裝備。';
  const chk = canEvo(c, r.it); if (!chk || !chk.e) return '這件神匠不能進化（或已經進化過了）。';
  if (chk.why) return chk.why;
  const { e, cost } = chk, it = r.it;
  const pas2 = evoPasFor(it, e);
  for (const [n, q] of Object.entries(e.need)) takeMat(c, n, q);
  c.money -= cost;
  it.evoFrom = it.n;
  it.n = e.n;
  it.d = pas2 === e.pas ? e.d : `${it.evoFrom} 在深層重新鍛過。被動變成【${I.PASSIVE[pas2].n}】。`;
  it.pas = pas2;
  const oldBand = it.band || 1;
  it.band = Math.max(oldBand, e.band);
  it.evo = 1;
  it.f = Math.max(it.f || 1, e.minF);
  // 戰鬥 2.0：進化神匠時取「新檔位底材×1.12」與「原固定屬性×檔位落差倍率」較高者，確保老件與深層件底材皆不吃虧
  const bandBoost = Math.min(3.2, Math.max(1.12, Math.pow(1.06, Math.max(0, it.band - oldBand))));
  const N = I.NAMED.find((x) => x.n === it.evoFrom);
  const sub = it.sub ?? (N ? N.sub ?? '' : '');
  const baseOld = I.baseStats(it.slot, sub, oldBand) || {};
  const baseNew = I.baseStats(it.slot, sub, it.band) || {};
  const keys = new Set([...Object.keys(it.fixed || {}), ...Object.keys(baseNew)]);
  it.fixed = it.fixed || {};
  for (const k of keys) {
    const cur = typeof it.fixed[k] === 'number' ? it.fixed[k] : 0;
    const extra = Math.max(0, cur - (baseOld[k] || 0));
    const byBase = Math.round(((baseNew[k] || 0) + extra) * 1.12 * 1000) / 1000;
    const byBoost = Math.round(cur * bandBoost * 1000) / 1000;
    const next = Math.max(byBase, byBoost);
    if (next > 0) it.fixed[k] = next;
  }
  c.invVer = (c.invVer || 0) + 1;
  const smith = hasSmith(c) ? '你自己守著爐火，把神匠重新鍛了一遍。' : '工房的匠人把神匠重新鍛了一遍。';
  X.log(c, 'feat loot q-myth', `✦ ${smith}「${it.evoFrom}」→「${it.n}」。被動變成【${I.PASSIVE[pas2].n}】。（−₣${X.fmt(cost)}）`);
  try { require('./hooks').run('charDirty', c); } catch (_) { /* */ }
  return null;
}

function repairLegacyEvo(c) {
  if (!c) return 0;
  let fixed = 0;
  const all = [...Object.values(c.eq || {}), ...(c.inv || [])];
  for (const it of all) {
    if (!it || it.q !== 'myth' || !it.evo || !it.evoFrom) continue;
    const N = I.NAMED.find((x) => x.n === it.evoFrom);
    if (!N) continue;
    const e = byFrom[it.evoFrom];
    const oldPas = LEGACY_PAS[it.evoFrom];
    const oldPas2 = oldPas && PAS_EVO[oldPas];
    if (e && oldPas2 && it.pas === e.pas && oldPas2 !== it.pas && I.PASSIVE[oldPas2]) {
      const band = it.band || I.bandOf(it.f || N.f);
      const actual = (it.lines || []).map((l) => l.s).join(',');
      const oldKeys = I.makeMythLines({ ...N, pas: oldPas }, band).map((l) => l.s).join(',');
      const newKeys = I.makeMythLines(N, band).map((l) => l.s).join(',');
      if (actual && actual === oldKeys && actual !== newKeys) {
        it.pas = oldPas2;
        it.d = `${it.evoFrom} 在深層重新鍛過。被動變成【${I.PASSIVE[oldPas2].n}】。`;
        fixed++;
      }
    }
    // 補齊先前進化時底材未隨新檔位補升的落差
    const sub = it.sub ?? (N.sub ?? '');
    const baseMin = I.baseStats(it.slot, sub, it.band || I.bandOf(it.f || N.f)) || {};
    it.fixed = it.fixed || {};
    for (const [k, bv] of Object.entries(baseMin)) {
      const floor = Math.round(bv * 1.12 * 1000) / 1000;
      if (typeof it.fixed[k] === 'number' && it.fixed[k] < floor) {
        it.fixed[k] = floor;
        fixed++;
      }
    }
  }
  if (fixed > 0) {
    c.invVer = (c.invVer || 0) + 1;
    try { require('./hooks').run('charDirty', c); } catch (_) { /* */ }
  }
  return fixed;
}

function listFor(c) {
  const out = [];
  if (!unlocked(c)) return out;
  const push = (it, worn) => {
    const chk = canEvo(c, it);
    if (!chk || !chk.e) {
      if (it && it.evo && it.pas && I.PASSIVE[it.pas]) {
        const P = I.PASSIVE[it.pas];
        out.push({ id: it.id, n: it.n, from: it.evoFrom || '', pas: P, up: P.up || P.d, done: true, worn: !!worn });
      }
      return;
    }
    const e = chk.e, cost = evoCost(c, e), pas2 = evoPasFor(it, e), P = I.PASSIVE[pas2], P0 = I.PASSIVE[it.pas];
    out.push({
      id: it.id, n: it.n, to: e.n, pas0: P0, pas: P, up: (P && P.up) || (P && P.d) || '',
      need: e.need, cost, minF: e.minF, why: chk.why, ok: !chk.why, worn: !!worn, smith: hasSmith(c),
    });
  };
  for (const sl of I.SLOTS) if (c.eq && c.eq[sl]) push(c.eq[sl], true);
  for (const it of c.inv || []) push(it, false);
  return out;
}

H.on('worldLoad', (_dir, world) => {
  if (!world || !world.chars) return;
  for (const c of Object.values(world.chars)) repairLegacyEvo(c);
});
H.on('enterFloor', (c, f) => {
  if ((c.maxFloor || 1) >= UNLOCK_F || f >= UNLOCK_F) openStory(c);
});
H.on('view', (c) => {
  const open = unlocked(c);
  return { mythevo: { list: open ? listFor(c) : [], smith: hasSmith(c), n: EVO.length, open, gate: UNLOCK_F } };
});
H.on('command', (c, m) => (m.a === 'mythevo' ? evolve(c, m.id) : undefined));

module.exports = { EVO, SPECIAL, PAS_EVO, LEGACY_PAS, UNLOCK_F, evoPasFor, repairLegacyEvo, evolve, canEvo, listFor, evoCost, byFrom, unlocked, openStory };
