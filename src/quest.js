// 歐拉麗・文字掛機版：公會任務（一條主線）＋天賦（照 SAO：任務給天賦點，點在天賦上）
'use strict';

// ---------------- 天賦：2026-12-05 起改成「流派樹」（artsdata.js 的 STYLES，邏輯在 arts.js）----------------
// 任務給的天賦點（c.tp）＋每升一級 2 點，拿去點流派樹的節點。舊存檔點過的天賦在 arts.js 的 init 退回。
// TALENT 留著空的，給還在讀它的地方（伺服器的目錄）用。
const TALENT = {};
const TALENT_RESET = 1000; // 每點重置要的法利

// ---------------- 任務：照順序一個接一個 ----------------
// 目標：kill 打倒某種怪 n 隻、killF 在 B f 以下打倒任何怪 n 隻、reach 找到往 B f 的樓梯、collect 交出素材、act 做某件事
// 獎勵：money 法利、pot 藥水、ws 工坊石頭、tp 天賦點
const QUESTS = [
  { n: '冒險者的第一步', d: '公會櫃台的職員要你先去地下城看看。', g: { t: 'kill', k: 'goblin', n: 10 }, r: { money: 300, pot: 3, tp: 1 } },
  { n: '主神的恩惠', d: '回到地面，請主神替你更新恩惠。', g: { t: 'act', a: 'update', n: 1 }, r: { money: 200, tp: 1 } },
  { n: '狗頭人的爪子', d: '鐵匠想要一些狗頭人的爪子試做武器。', g: { t: 'collect', item: '狗頭人的爪子', n: 5 }, r: { money: 600, ws: { enh: 2 } } },
  { n: '往下一層', d: '找到往 B2 的樓梯。', g: { t: 'reach', f: 2 }, r: { money: 500, tp: 1 } },
  { n: '換上新裝備', d: '把撿到或買到的裝備穿上。', g: { t: 'act', a: 'equip', n: 1 }, r: { money: 300, pot: 5 } },
  { n: '苔光岩洞', d: '找到往 B3 的樓梯。', g: { t: 'reach', f: 3 }, r: { money: 800, tp: 1 } },
  { n: '蜥蜴退治', d: '岩洞裡的洞窟蜥蜴越來越多了。', g: { t: 'kill', k: 'lizard', n: 30 }, r: { money: 1200, ws: { enh: 3 }, tp: 1 } },
  { n: '第一次強化', d: '到工坊強化一次裝備（成功失敗都算）。', g: { t: 'act', a: 'enhance', n: 1 }, r: { money: 1000, ws: { reroll: 1 }, tp: 1 } },
  { n: '上層的關口', d: '找到往 B5 的樓梯。', g: { t: 'reach', f: 5 }, r: { money: 2000, tp: 1 } },
  { n: '針兔的角', d: '藥舖想要針兔的角入藥。', g: { t: 'collect', item: '針兔的角', n: 6 }, r: { money: 2500, pot: 10, tp: 1 } },
  { n: '陰影迴廊', d: '找到往 B6 的樓梯。', g: { t: 'reach', f: 6 }, r: { money: 3000, ws: { enh: 5 }, tp: 1 } },
  { n: '戰爭陰影', d: '在 B6 以下打倒 80 隻怪物。', g: { t: 'killF', f: 6, n: 80 }, r: { money: 4000, tp: 1 } },
  { n: '蟻之層', d: '找到往 B7 的樓梯。', g: { t: 'reach', f: 7 }, r: { money: 4000, tp: 1 } },
  { n: '殺人蟻的巢', d: '殺人蟻會呼叫同伴，小心別被包圍。', g: { t: 'kill', k: 'ant', n: 60 }, r: { money: 6000, ws: { add: 1 }, tp: 1 } },
  { n: '硬甲獸', d: '交出硬甲獸的甲片給鐵匠研究。', g: { t: 'collect', item: '硬甲獸的甲片', n: 6 }, r: { money: 8000, ws: { enh: 5 }, tp: 1 } },
  { n: '霧之森的入口', d: '找到往 B10 的樓梯。', g: { t: 'reach', f: 10 }, r: { money: 10000, tp: 2 } },
  { n: '半獸人討伐', d: '霧之森的半獸人成群結隊。', g: { t: 'kill', k: 'orc', n: 80 }, r: { money: 15000, ws: { tier: 1 }, tp: 1 } },
  { n: '銀背猩猩', d: '打倒 20 隻銀背猩猩。', g: { t: 'kill', k: 'silver', n: 20 }, r: { money: 20000, tp: 1 } },
  { n: '上層的盡頭', d: '找到往 B12 的樓梯。', g: { t: 'reach', f: 12 }, r: { money: 30000, tp: 2 } },
  { n: '幼龍', d: '傳說 B12 偶爾會出現幼龍。', g: { t: 'kill', k: 'dragon', n: 1 }, r: { money: 50000, ws: { add: 2 }, tp: 2 } },
  { n: '升級', d: '累積偉業，讓主神替你升到 Lv.2。', g: { t: 'act', a: 'levelup', n: 1 }, r: { money: 30000, tp: 2 } },
  { n: '中層', d: '找到往 B14 的樓梯。', g: { t: 'reach', f: 14 }, r: { money: 40000, ws: { tier: 1 }, tp: 1 } },
  { n: '地獄犬的火焰', d: '小心牠每隔幾下就噴一次火。', g: { t: 'kill', k: 'hound', n: 60 }, r: { money: 50000, tp: 1 } },
  { n: '牛頭人的巢', d: '找到往 B15 的樓梯。', g: { t: 'reach', f: 15 }, r: { money: 60000, ws: { add: 1 }, tp: 2 } },
  { n: '牛頭人討伐', d: '在 B15 打倒 30 隻牛頭人。', g: { t: 'kill', k: 'minotaur', n: 30 }, r: { money: 80000, ws: { tier: 2 }, tp: 2 } },
  // B16–B70 公會深層主線里程碑（只給法利、魔石、祝福石，不膨脹流派點數）
  { n: '嘆息之壁', d: '推進到中層最深處的 B17，見證樓層主所在的嘆息大廳。', g: { t: 'reach', f: 17 }, r: { money: 120000, ws: { enh: 8, bless: 2 } } },
  { n: '迷宮裡的燈火', d: '越過嘆息之壁，抵達安全樓層 B18「里維拉」。', g: { t: 'reach', f: 18 }, r: { money: 180000, ws: { add: 1, bless: 3 } } },
  { n: '大樹迷宮的試煉', d: '踏進下層 B19 以下，在陌生的枝幹間打倒 150 隻魔物。', g: { t: 'killF', f: 19, n: 150 }, r: { money: 250000, ws: { reroll: 2, bless: 3 } } },
  { n: '水之都的大瀑布', d: '順著水聲下行，抵達水都核心 B27。', g: { t: 'reach', f: 27 }, r: { money: 450000, ws: { tier: 2, bless: 5 } } },
  { n: '白宮之門', d: '穿越晶石與熔岩，推抵白宮最深處 B37。', g: { t: 'reach', f: 37 }, r: { money: 900000, ws: { add: 2, bless: 6 } } },
  { n: '深層狩獵者', d: '在 B37 以下的白宮與樹海打倒 300 隻魔物。', g: { t: 'killF', f: 37, n: 300 }, r: { money: 1500000, ws: { tier: 3, bless: 8 } } },
  { n: '穿越極端樓層', d: '征服熔岩、冰原與闇之森，抵達荒野門戶 B48。', g: { t: 'reach', f: 48 }, r: { money: 2500000, ws: { reroll: 4, bless: 10 } } },
  { n: '深層前線營地', d: '越過獨眼巨魔的荒野，抵達 B50 深層營地。', g: { t: 'reach', f: 50 }, r: { money: 4000000, ws: { tier: 4, bless: 12 } } },
  { n: '踏入無圖地帶', d: '在公會未曾繪製的 B51 以下打倒 400 隻深淵魔物。', g: { t: 'killF', f: 51, n: 400 }, r: { money: 6000000, ws: { add: 3, bless: 14 } } },
  { n: '凝視深淵之瞳', d: '抵達無圖地帶盡頭 B60，直面深淵監視者。', g: { t: 'reach', f: 60 }, r: { money: 9000000, ws: { tier: 5, bless: 16 } } },
  { n: '沉鐘古城', d: '踏過無圖地帶，走進被遺忘的沉鐘古城 B65。', g: { t: 'reach', f: 65 }, r: { money: 14000000, ws: { reroll: 6, bless: 18 } } },
  { n: '星墜之坑的盡頭', d: '抵達地下城最深處 B70，在星核前刻下你的名字。', g: { t: 'reach', f: 70 }, r: { money: 25000000, ws: { tier: 8, bless: 25 } } },
];

function cur(c) { c.q = c.q || { i: 0, p: 0 }; return QUESTS[c.q.i] || null; }
// 進度：collect 看倉庫＋背包的素材；reach 看最深樓層；其他用計數
function progress(c) {
  const Q = cur(c); if (!Q) return null;
  const g = Q.g;
  if (g.t === 'reach') return { have: Math.min(1, c.maxFloor >= g.f ? 1 : 0), need: 1 };
  if (g.t === 'collect') return { have: Math.min(g.n, ((c.mats || {})[g.item] || 0) + ((c.bag || {})[g.item] || 0)), need: g.n };
  if (g.t === 'act' && g.a === 'levelup') return { have: (c.lv || 1) >= 2 ? 1 : Math.min(1, c.q.p), need: 1 }; // 接任務前就升到 Lv.2 的也算
  if (g.t === 'act' && g.a === 'update' && c.falnaSeen) return { have: 1, need: 1 };
  return { have: Math.min(g.n, c.q.p), need: g.n };
}
const done = (c) => { const p = progress(c); return !!p && p.have >= p.need; };
function onKill(c, k, f) {
  const Q = cur(c); if (!Q) return false;
  if ((Q.g.t === 'kill' && Q.g.k === k) || (Q.g.t === 'killF' && f >= Q.g.f)) { const was = done(c); c.q.p++; return !was && done(c); }
  return false;
}
function onAct(c, a) {
  const Q = cur(c); if (!Q || Q.g.t !== 'act' || Q.g.a !== a) return false;
  const was = done(c); c.q.p++; return !was && done(c);
}
function rewardText(r, STONES) {
  const p = [];
  if (r.money) p.push(`₣${r.money.toLocaleString('en-US')}`);
  if (r.pot) p.push(`藥水 ×${r.pot}`);
  for (const [k, n] of Object.entries(r.ws || {})) if (STONES[k]) p.push(`${STONES[k].n} ×${n}`);
  if (r.tp) p.push(`流派點數 ×${r.tp}`);
  return p.join('、');
}
function goalText(g, MON) {
  switch (g.t) {
    case 'kill': return `打倒 ${MON[g.k].n} ${g.n} 隻`;
    case 'killF': return `在 B${g.f} 以下打倒 ${g.n} 隻怪物`;
    case 'reach': return `找到往 B${g.f} 的樓梯`;
    case 'collect': return `交出 ${g.item} ${g.n} 個`;
    case 'act': return { update: '更新恩惠', equip: '換一件裝備', enhance: '強化一次裝備', levelup: '升到下一級' }[g.a] + (g.n > 1 ? ` ${g.n} 次` : '');
  }
  return '';
}

// 舊的天賦不再加屬性（流派節點的屬性由 arts.js 的 stats 鉤子加）
function talentStats(c, o) { return o; }
// 已經用掉的點數：流派樹的節點數
const tpUsed = (c) => Object.keys((c.arts && c.arts.sn) || {}).length;
// 全部的點數：任務給的＋每升一級 2 點＋殊勳銘刻（最多 +5，見 feattp.js）
const tpAll = (c) => (c.tp || 0) + 2 * ((c.lv || 1) - 1) + Math.max(0, Math.min(5, Number(c.tpFeat) || 0));

module.exports = { TALENT, TALENT_RESET, QUESTS, cur, progress, done, onKill, onAct, rewardText, goalText, talentStats, tpUsed, tpAll };
