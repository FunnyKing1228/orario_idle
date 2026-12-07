// 歐拉麗・文字掛機版（fun 分支）：鍛冶與調合（DEEP_PLAN K4，EXPERT_SYSTEMS.md §4）
// 發展能力「鍛冶」：訂做時自己打（工錢半價）、指定詞條（熟練度越高能指定越多條）、刻上自己的名字
// 發展能力「調合」：用素材調出地面沒賣的藥（抗火、抗寒、解毒、精神藥），在地城裡需要時自動喝
// 兩個都不加戰鬥屬性：選了就少一個戰鬥用的發展能力
'use strict';
const H = require('./hooks');
const I = require('./items');
const D = require('./data');
const X = H.api;

const TICK = 0.5;
const has = (c, k) => !!(c.dev && c.dev.includes(k));
// 鍛冶：熟練度（打造次數）→ 能指定幾條
const SMITH_STEP = [0, 10, 30]; // 0 次 1 條、10 次 2 條、30 次 3 條
const smithPicks = (c) => (has(c, 'smith') ? SMITH_STEP.filter((n) => (c.smithN || 0) >= n).length : 0);
const SMITH_COST = .5;

// 調合的配方：素材從倉庫拿，在地面調
const MIX = {
  fire: { n: '抗火藥', d: '熔岩的熱氣傷不了你（10 分鐘）。在熔岩層自動喝。', need: { '火蜥蜴的鱗': 2, '地獄犬的火焰袋': 1 }, cost: 2000, out: 3 },
  cold: { n: '抗寒藥', d: '冰原的寒氣凍不住手腳（10 分鐘）。在冰原自動喝。', need: { '水妖鳥的羽毛': 3 }, cost: 2000, out: 3 },
  anti: { n: '解毒藥', d: '中毒或流血時自動喝，當場解掉。', need: { '毒妖蛆的毒囊': 2, '暗黑菌菇的孢子': 1 }, cost: 1200, out: 3 },
  mind: { n: '精神藥', d: '精神力剩兩成以下時自動喝，精神力回滿。', need: { '曼陀羅草的根': 2 }, cost: 1500, out: 3 },
};
const MIX_DUR = 600, MIX_STEP = [15, 40]; // 調過 15 次多一瓶、40 次再多一瓶
const mixOut = (c, R) => R.out + MIX_STEP.filter((n) => (c.mixN || 0) >= n).length;
const mx = (c) => c.mix || (c.mix = { st: {}, t: {} });

function craftCost(c, cost) { return has(c, 'smith') ? Math.round(cost * SMITH_COST) : cost; }
// 自己打：把前幾條換成指定的詞條（階級照常隨機，只是不用賭是哪一條）
function smithLines(c, it, picks) {
  if (!has(c, 'smith') || !Array.isArray(picks) || !it.lines || !it.lines.length) return 0;
  const n = Math.min(smithPicks(c), it.lines.length), want = [];
  for (const s of picks) { const A = I.AFFIX[s]; if (A && A.slots.includes(it.slot) && !want.includes(s)) want.push(s); if (want.length >= n) break; }
  if (!want.length) return 0;
  const rest = it.lines.filter((l) => !want.includes(l.s));
  const out = want.map((s) => I.rollLineOf(X.R, s, it.band));
  for (const l of rest) { if (out.length >= it.lines.length) break; out.push(l); }
  while (out.length < it.lines.length) { const l = I.rollLine(X.R, it.slot, it.band, out.map((x) => x.s)); if (!l) break; out.push(l); }
  it.lines = out;
  return want.length;
}
function smithDone(c, it, q) {
  if (!has(c, 'smith')) return;
  c.smithN = (c.smithN || 0) + 1;
  it.maker = c.name;
  it.d = `${c.name}自己掄錘打出來的${q === 'named' ? '得意之作' : '一件'}。握柄內側刻著「${c.name} 作」。`;
  const p = smithPicks(c);
  if (SMITH_STEP.includes(c.smithN)) X.log(c, 'feat', `打了 ${c.smithN} 件之後，你閉著眼睛也知道火候到了沒。（訂做時能指定 ${p} 條屬性）`);
}

function mix(c, k) {
  if (!has(c, 'mix')) return '你的恩惠上沒有「調合」。';
  if (!c.loc.town) return '要在地面才能調藥（工具和爐子都在家裡）。';
  const R = MIX[k]; if (!R) return '沒有這個配方。';
  for (const [n, q] of Object.entries(R.need)) if (((c.mats || {})[n] || 0) < q) return `素材不夠：${n} 要 ${q} 個。`;
  if (c.money < R.cost) return `還要 ₣${X.fmt(R.cost)} 買瓶子和藥草。`;
  for (const [n, q] of Object.entries(R.need)) { c.mats[n] -= q; if (!c.mats[n]) delete c.mats[n]; }
  c.money -= R.cost;
  const o = mixOut(c, R), M = mx(c);
  M.st[k] = (M.st[k] || 0) + o; c.mixN = (c.mixN || 0) + 1;
  X.log(c, 'loot', `你在爐子前守了一整個下午，調出${R.n} ×${o}。（現在有 ${M.st[k]} 瓶）`);
  if (MIX_STEP.includes(c.mixN)) X.log(c, 'feat', '手越來越穩了。同樣的素材，現在能多調出一瓶。');
  c.invVer = (c.invVer || 0) + 1;
  return null;
}
const mixOn = (c, k) => !!(c.mix && c.mix.t[k] > 0);
function drink(c, k, s) { const M = mx(c); M.st[k]--; if (!M.st[k]) delete M.st[k]; X.log(c, 'me', s); }
// 地城裡自動喝
function mixTick(c, p) {
  const M = c.mix; if (!M) return;
  for (const k of Object.keys(M.t)) { M.t[k] -= TICK; if (M.t[k] <= 0) delete M.t[k]; }
  if (!c.mons.length) return;
  const az = X.area(c), st = (c.arts && c.arts.st) || {};
  if (az.lava && !mixOn(c, 'fire') && M.st.fire) { M.t.fire = MIX_DUR; drink(c, 'fire', `你灌下一瓶抗火藥。皮膚上浮起一層涼涼的膜，熱浪擋在外面了。（剩 ${M.st.fire - 1}）`); }
  if (az.chill && !mixOn(c, 'cold') && M.st.cold) { M.t.cold = MIX_DUR; drink(c, 'cold', `你喝下抗寒藥，從肚子裡暖起來，指尖又聽使喚了。（剩 ${M.st.cold - 1}）`); }
  if (M.st.anti && !(M.t.antiCd > 0) && ((st.poison && st.poison.t > 0) || (st.bleed && st.bleed.t > 0))) { delete st.poison; delete st.bleed; M.t.antiCd = 20; drink(c, 'anti', `你咬開解毒藥的瓶塞。傷口的灼熱感退了下去。（剩 ${M.st.anti - 1}）`); }
  if (M.st.mind && !(M.t.mindCd > 0) && c.arts && p.maxmp > 0 && c.arts.mp < p.maxmp * .2) { c.arts.mp = p.maxmp; c.arts.md = 0; M.t.mindCd = 60; drink(c, 'mind', `你喝下精神藥，腦袋一下子清楚了。（剩 ${M.st.mind - 1}）`); }
}

H.on('dungeonTick', (c, p) => mixTick(c, p));
H.on('view', (c) => {
  const o = {};
  if (has(c, 'smith')) o.smith = { n: c.smithN || 0, picks: smithPicks(c), next: SMITH_STEP.find((n) => n > (c.smithN || 0)) || null };
  if (has(c, 'mix') || (c.mix && Object.keys(c.mix.st).length)) o.mixv = { on: has(c, 'mix'), n: c.mixN || 0, st: (c.mix && c.mix.st) || {}, list: Object.entries(MIX).map(([k, R]) => ({ k, n: R.n, d: R.d, need: R.need, cost: R.cost, out: mixOut(c, R) })) };
  return o;
});
H.on('command', (c, m) => { if (m.a === 'mix') return mix(c, String(m.k)); return undefined; });

module.exports = { MIX, mix, mixTick, mixOn, smithLines, smithDone, smithPicks, craftCost, has };
