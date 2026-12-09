// 歐拉麗・文字掛機版（fun 分支）：巴別塔二手攤（花錢的地方，PLAYTEST B3／B4）
// 每位玩家自己的一櫃貨，照「最深到過的樓層」進貨：一把你現在用的武器類型、一件防具、一件飾品（上品）、一件極品。
// 跟路上撿的一樣可以強化；價格是賣價的十幾倍，所以是中後期把錢換成裝備的地方，不碰能力成長。
'use strict';
const H = require('./hooks');
const I = require('./items');

const RESTOCK_MS = 6 * 3600e3; // 每 6 小時（真實時間）自動換一批
const MUL = { fine: 12, rare: 15 }; // 售價 = 賣給商店的價格 × MUL
const REROLL_K = .1; // 花錢叫店員馬上換一批：極品價格的 10%
const E = () => require('./engine');
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pick = (L) => L[Math.floor(H.api.rnd() * L.length)];

function stock(c) {
  const f = Math.max(1, c.maxFloor || 1), band = I.bandOf(f), wt = E().gw(c).t;
  const mk = (o) => { const it = I.makeItem(H.api.rnd, { band, f, ...o }); it.isNew = false; return { it, price: Math.round(I.priceOf(it) * MUL[it.q]) }; };
  return [
    mk({ slot: 'weapon', sub: wt, q: 'fine' }),
    mk({ slot: pick(['shield', 'armor', 'head', 'hands', 'feet']), q: 'fine' }),
    mk({ slot: pick(['neck', 'ear', 'ring']), q: 'fine' }),
    mk({ q: 'rare' }),
  ];
}
function ensure(c, force) {
  const B = c.btq;
  if (force || !B || Date.now() - B.at > RESTOCK_MS || B.mf !== (c.maxFloor || 1)) c.btq = { at: Date.now(), mf: c.maxFloor || 1, L: stock(c) };
  return c.btq;
}
const rerollCost = (B) => Math.round(Math.max(...B.L.map((x) => x.price), 1000) * REROLL_K);

H.on('command', (c, m) => {
  if (m.a !== 'bt_buy' && m.a !== 'bt_reroll') return undefined;
  if (!(c.loc && c.loc.town)) return '要在地面才能逛二手攤。';
  const B = ensure(c);
  if (m.a === 'bt_reroll') {
    const v = rerollCost(B); if (c.money < v) return `換一批要 ₣${fmt(v)}。`;
    c.money -= v; ensure(c, true); H.api.log(c, 'sys', `【二手攤】你塞給店員 ₣${fmt(v)}，請他從倉庫搬一批新貨出來。`); return null;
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
  const B = ensure(c), key = B.at + ':' + B.L.length + ':' + c.money;
  c._btN = (c._btN || 0) + 1;
  if (c._btK === key && c._btN % 6 !== 1) return {};
  c._btK = key;
  return { bt: { L: B.L.map((x) => ({ id: x.it.id, price: x.price, v: E().itemView(x.it, false) })), next: B.at + RESTOCK_MS, reroll: rerollCost(B) } };
});
H.on('command', (c, m) => { if (m.a === 'bt_open') { c._bt = Date.now(); c._btK = null; return null; } /* 清掉「送過了」：重新整理後要馬上送 */ return undefined; });

module.exports = { stock, MUL };
