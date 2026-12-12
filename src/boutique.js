// 歐拉麗・文字掛機版（fun 分支）：巴別塔二手攤（中後期銷金庫）
// 依「最深到過的樓層」進貨：淺層維持 4 件；B20+ 出名匠貨、B35+ 加開 VIP 名匠／深層紫套櫃；
// 另設高階秘石特賣（祝福石／天石／磨石／換石）與每日限量 3 次的「黑市神秘包裹」。
'use strict';
const H = require('./hooks');
const I = require('./items');

const RESTOCK_MS = 6 * 3600e3; // 每 6 小時（真實時間）自動換一批
const MUL = { fine: 12, rare: 15, violet: 28, named: 24 }; // 售價 = 賣給商店的價格 × MUL
const REROLL_K = .1; // 花錢叫店員馬上換一批：最高單價的 10%
const BOX_MAX = 3; // 黑市神秘包裹每日限量
const STONE_DEALS = [
  { k: 'bless', price: 250000, max: 3, tag: '工坊非賣品' },
  { k: 'star',  price: 480000, max: 1, tag: '工坊非賣品' },
  { k: 'lift',  price: 50000,  max: 3, tag: '熟客折扣' },
  { k: 'swap',  price: 24000,  max: 3, tag: '熟客折扣' },
];
const BOSS_MATS = [
  { minF: 17, n: '歌利亞的魔石碎片', q: 3 },
  { minF: 27, n: '雙頭水蛇的鱗', q: 3 },
  { minF: 37, n: '黑骸骨巨人的骨', q: 3 },
  { minF: 49, n: '獨眼巨魔的角', q: 3 },
  { minF: 60, n: '深淵之瞳的外殼', q: 3 },
  { minF: 70, n: '墜星龍的逆鱗', q: 2 },
];
const E = () => require('./engine');
const VS = () => { try { return require('./vsets'); } catch (_) { return null; } };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pick = (L) => L[Math.floor(H.api.rnd() * L.length)];
const dayKey = () => new Date().toISOString().slice(0, 10);
const boxPrice = (c) => Math.max(30000, Math.round(Math.pow(Math.max(5, c.maxFloor || 1), 1.85) * 2600 / 1000) * 1000);

function stock(c) {
  const f = Math.max(1, c.maxFloor || 1), band = I.bandOf(f), wt = E().gw(c).t;
  const qBase = f >= 30 ? 'rare' : 'fine';
  const mk = (o) => {
    const it = I.makeItem(H.api.rnd, { band, f, ...o });
    it.isNew = false;
    return { it, price: Math.round(I.priceOf(it) * (MUL[it.q] || 15)) };
  };
  const slot4Q = f >= 20 && H.api.rnd() < .45 ? 'named' : 'rare';
  const L = [
    mk({ slot: 'weapon', sub: wt, q: qBase }),
    mk({ slot: pick(['shield', 'armor', 'head', 'hands', 'feet']), q: qBase }),
    mk({ slot: pick(['neck', 'ear', 'ring']), q: qBase }),
    mk({ q: slot4Q }),
  ];
  if (f >= 35) {
    const vs = VS();
    let vip = null;
    if (f >= 40 && vs && H.api.rnd() < .5) {
      const it = vs.makeViolet(H.api.rnd, f);
      if (it) { it.isNew = false; vip = { it, price: Math.round(I.priceOf(it) * MUL.violet), vip: true }; }
    }
    if (!vip) vip = { ...mk({ q: 'named' }), vip: true };
    L.push(vip);
  }
  return L;
}
const stockStones = () => Object.fromEntries(STONE_DEALS.map((s) => [s.k, s.max]));
function ensureBox(c) {
  const d = dayKey();
  if (!c.btqBox || c.btqBox.day !== d) c.btqBox = { day: d, n: 0 };
  return c.btqBox;
}
function ensure(c, force) {
  const B = c.btq;
  if (force || !B || Date.now() - B.at > RESTOCK_MS || B.mf !== (c.maxFloor || 1)) {
    c.btq = { at: Date.now(), mf: c.maxFloor || 1, L: stock(c), st: stockStones() };
  } else if (!B.st) B.st = stockStones();
  return c.btq;
}
const rerollCost = (B) => Math.round(Math.max(...B.L.map((x) => x.price), 1000) * REROLL_K);

function openBox(c) {
  const f = Math.max(1, c.maxFloor || 1), band = I.bandOf(f), r = H.api.rnd();
  const vs = VS();
  c.stonesBag = c.stonesBag || {};
  c.mats = c.mats || {};
  if (r < .30 || (r < .55 && (f < 40 || !vs))) {
    const it = I.makeItem(H.api.rnd, { band, f, q: 'named' });
    it.isNew = true; c.inv.push(it); c.invVer++;
    return `名匠裝備【${it.n}】`;
  }
  if (r < .55 && f >= 40 && vs) {
    const it = vs.makeViolet(H.api.rnd, f);
    if (it) { it.isNew = true; c.inv.push(it); c.invVer++; return `深層紫套【${it.n}】`; }
  }
  if (r < .80) {
    const extra = pick(['lift', 'swap', 'star']);
    const eq = extra === 'star' ? 1 : 2;
    c.stonesBag.bless = (c.stonesBag.bless || 0) + 3;
    c.stonesBag[extra] = (c.stonesBag[extra] || 0) + eq;
    c.invVer++;
    return `工坊秘石福袋（祝福石 ×3、${I.STONES[extra].n} ×${eq}）`;
  }
  const pool = BOSS_MATS.filter((m) => f >= m.minF);
  if (pool.length) {
    const m = pick(pool.slice(-3));
    c.mats[m.n] = (c.mats[m.n] || 0) + m.q;
    c.invVer++;
    return `樓層主靈魂素材包（${m.n} ×${m.q}，已入倉庫）`;
  }
  c.stonesBag.bless = (c.stonesBag.bless || 0) + 2;
  c.stonesBag.reroll = (c.stonesBag.reroll || 0) + 3;
  c.invVer++;
  return '秘石小袋（祝福石 ×2、賭石 ×3）';
}

H.on('command', (c, m) => {
  if (m.a !== 'bt_buy' && m.a !== 'bt_reroll' && m.a !== 'bt_stone' && m.a !== 'bt_box') return undefined;
  if (!(c.loc && c.loc.town)) return '要在地面才能逛二手攤。';
  const B = ensure(c);
  if (m.a === 'bt_reroll') {
    const v = rerollCost(B); if (c.money < v) return `換一批要 ₣${fmt(v)}。`;
    c.money -= v; ensure(c, true); H.api.log(c, 'sys', `【二手攤】你塞給店員 ₣${fmt(v)}，請店員從倉庫搬一批新貨出來。`); return null;
  }
  if (m.a === 'bt_stone') {
    const deal = STONE_DEALS.find((s) => s.k === m.k);
    if (!deal || !I.STONES[deal.k]) return '櫃檯沒有這種魔石。';
    const left = (B.st && B.st[deal.k]) || 0;
    if (left <= 0) return '這批已經賣完了，等補貨或換一批再來。';
    if (c.money < deal.price) return `法利不夠（要 ₣${fmt(deal.price)}）。`;
    c.money -= deal.price; B.st[deal.k] = left - 1;
    c.stonesBag = c.stonesBag || {}; c.stonesBag[deal.k] = (c.stonesBag[deal.k] || 0) + 1; c.invVer++;
    H.api.log(c, 'loot', `【二手攤】在秘石櫃買了 ${I.STONES[deal.k].n} ×1（₣${fmt(deal.price)}）。`);
    return null;
  }
  if (m.a === 'bt_box') {
    const bx = ensureBox(c), cost = boxPrice(c);
    if (bx.n >= BOX_MAX) return `今天的黑市神秘包裹已經買滿 ${BOX_MAX} 個了，明天再來。`;
    if (c.money < cost) return `神秘包裹要 ₣${fmt(cost)}，法利不夠。`;
    if (c.inv.length >= 100) return '背包滿了，先清出一格再拆包裹。';
    c.money -= cost; bx.n++;
    const got = openBox(c);
    H.api.log(c, 'loot', `【黑市包裹】拆開 ₣${fmt(cost)} 的未鑑定貨箱，拿到 ${got}！`);
    return null;
  }
  const i = B.L.findIndex((x) => x.it.id === m.id); if (i < 0) return '這件已經賣掉了。';
  const x = B.L[i];
  if (c.money < x.price) return '法利不夠。';
  if (c.inv.length >= 100) return '背包滿了。';
  c.money -= x.price; B.L.splice(i, 1); x.it.isNew = true; c.inv.push(x.it); c.invVer++;
  H.api.log(c, 'loot', `【二手攤】買了 ${x.it.n}（₣${fmt(x.price)}），放進背包了。`);
  return null;
});

H.on('view', (c) => {
  if (!c._bt || Date.now() - c._bt > 5 * 60000) return {}; // 打開二手攤分頁後幾分鐘才送
  const B = ensure(c), bx = ensureBox(c);
  const stSig = STONE_DEALS.map((s) => B.st[s.k] || 0).join(',');
  const key = B.at + ':' + B.L.length + ':' + stSig + ':' + bx.n + ':' + c.money;
  c._btN = (c._btN || 0) + 1;
  if (c._btK === key && c._btN % 6 !== 1) return {};
  c._btK = key;
  return {
    bt: {
      L: B.L.map((x) => ({ id: x.it.id, price: x.price, vip: !!x.vip, v: E().itemView(x.it, false) })),
      next: B.at + RESTOCK_MS,
      reroll: rerollCost(B),
      stones: STONE_DEALS.map((s) => ({
        k: s.k, n: I.STONES[s.k].n, d: I.STONES[s.k].d, tag: s.tag,
        price: s.price, left: B.st[s.k] || 0, max: s.max, have: (c.stonesBag && c.stonesBag[s.k]) || 0,
      })),
      box: { price: boxPrice(c), left: Math.max(0, BOX_MAX - bx.n), max: BOX_MAX, f: Math.max(1, c.maxFloor || 1) },
    },
  };
});
H.on('command', (c, m) => { if (m.a === 'bt_open') { c._bt = Date.now(); c._btK = null; return null; } /* 清掉「送過了」：重新整理後要馬上送 */ return undefined; });

module.exports = { stock, MUL, STONE_DEALS, boxPrice, BOX_MAX };
