// 歐拉麗・文字掛機版：公會任務（一條主線）＋天賦（照 SAO：任務給天賦點，點在天賦上）
'use strict';

// ---------------- 天賦：每點 1 天賦點；s 是加到哪個屬性、v 每級加多少、max 最多幾級 ----------------
const TALENT = {
  might:  { n: '鍛鍊', d: '攻擊', s: 'atkPct', v: .02, max: 5 },
  tough:  { n: '強韌', d: '最大 HP', s: 'hpPct', v: .03, max: 5 },
  guard:  { n: '架式', d: '防禦', s: 'defPct', v: .03, max: 5 },
  nimble: { n: '身手', d: '迴避', s: 'evade', v: .01, max: 5 },
  eye:    { n: '眼力', d: '暴擊率', s: 'crit', v: .01, max: 5 },
  herb:   { n: '藥師', d: '藥水回復量', s: 'potionHeal', v: .06, max: 5 },
  walk:   { n: '行腳', d: '移動速度', s: 'travel', v: .05, max: 4 },
  trade:  { n: '商才', d: '魔石和素材賣價', s: 'val', v: .03, max: 5 },
  luck:   { n: '鑑定眼', d: '裝備掉落率', s: 'dropK', v: .1, max: 5 },
};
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
];

function cur(c) { c.q = c.q || { i: 0, p: 0 }; return QUESTS[c.q.i] || null; }
// 進度：collect 看倉庫＋背包的素材；reach 看最深樓層；其他用計數
function progress(c) {
  const Q = cur(c); if (!Q) return null;
  const g = Q.g;
  if (g.t === 'reach') return { have: Math.min(1, c.maxFloor >= g.f ? 1 : 0), need: 1 };
  if (g.t === 'collect') return { have: Math.min(g.n, ((c.mats || {})[g.item] || 0) + ((c.bag || {})[g.item] || 0)), need: g.n };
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
  for (const [k, n] of Object.entries(r.ws || {})) p.push(`${STONES[k].n} ×${n}`);
  if (r.tp) p.push(`天賦點 ×${r.tp}`);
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

// 天賦加到裝備屬性加總裡
function talentStats(c, o) {
  for (const [k, lv] of Object.entries(c.tal || {})) { const T = TALENT[k]; if (T && lv) o[T.s] = (o[T.s] || 0) + T.v * lv; }
  return o;
}
const tpUsed = (c) => Object.values(c.tal || {}).reduce((a, b) => a + b, 0);

module.exports = { TALENT, TALENT_RESET, QUESTS, cur, progress, done, onKill, onAct, rewardText, goalText, talentStats, tpUsed };
