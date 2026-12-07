'use strict';
// R3（2026-12-08）：掉落裝備的名字變成一池子——照那一層的怪和素材取名，屬性照舊。
// 名字用裝備 id 的雜湊挑（不吃亂數：B1–18 的掉落順序、屬性一點都不變）。
// 約 4 成照舊（「鋼長槍」），3 成帶那一層怪物的素材（「針兔角鋼長槍」），3 成帶做工或來歷（「刻紋鋼長槍」）。
const D = require('./data');
const hashS = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
// 拿得來做裝備的部位（牙、角、鱗……）；耳朵、舌頭、粉之類的不用
const PART = /(牙|爪|角|鱗片?|甲殼|甲片|骨|皮|毛皮|尾巴|殼|刃|羽毛?|棘|針|觸角|外殼|骨頭|指刃|獠牙|鬃毛)$/;
const PART_SHORT = (s) => s.replace(/的/g, '').replace(/鱗片$/, '鱗').replace(/毛皮$/, '毛').replace(/骨頭$/, '骨').replace(/尾巴$/, '尾');
const CRAFT = {
  weapon: ['刻紋', '鍛紋', '舊式', '無名', '獵人', '冒險者', '磨亮的', '纏柄', '雕花', '老兵的', '斷銘', '霧面'],
  armor: ['補丁', '舊式', '獵人', '冒險者', '鉚釘', '雕花', '老兵的', '輕裝', '厚實的', '霧面'],
  acc: ['舊', '刻字的', '雕花', '褪色的', '小巧的', '無名', '雙股', '細鍊', '旅人的'],
};
const cache = new Map();
function partsAt(f) {
  if (cache.has(f)) return cache.get(f);
  const F = D.FLOORS[f], out = [];
  if (F) for (const A of F.areas || []) for (const k of A.mons || []) for (const [n] of D.DROPS[k] || []) { const s = PART_SHORT(n); if (PART.test(n) && s.length <= 6 && !out.includes(s)) out.push(s); }
  cache.set(f, out);
  return out;
}
const ACC = new Set(['neck', 'ear', 'ring']);
function flavor(it) {
  if (!it || !(it.f > 0) || it.q === 'myth' || it.q === 'named') return it && it.n;
  const h = hashS(it.id + ':nm'), r = h % 10;
  if (r < 4) return it.n;
  if (r < 7) { const P = partsAt(it.f); if (P.length) return P[(h >>> 4) % P.length] + it.n; }
  const L = it.slot === 'weapon' ? CRAFT.weapon : ACC.has(it.slot) ? CRAFT.acc : CRAFT.armor;
  return L[(h >>> 8) % L.length] + it.n;
}
module.exports = { flavor, partsAt, PART };
