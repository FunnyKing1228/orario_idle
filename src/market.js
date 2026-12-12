// 歐拉麗・文字掛機版（fun 分支）：寄賣所（玩家之間的交易）
//
// 玩家把裝備、倉庫素材、魔石（強化石等）掛上去，自己定價；別的玩家用法利買下。
// 規則：
//   - 上架、購買、取消都要在地面。上架要到過 B3（擋剛開的小號）。每人同時最多 MAX_LIST 件，掛 EXPIRE_D 天沒賣掉退回。
//   - 定價不能低於賣給 NPC 的價格（不能用 ₣1 把好東西轉給小號），上限 MAX_K 倍（防打錯字）。
//   - 成交收 FEE 手續費。賣家的錢、退回的東西先放在「待領」，人在地面、在線上時自動入帳（離線也能成交）。
// 存檔：DATA_DIR/market.json（跟 world.json 一起，每 30 秒存一次）。
// 不影響成長速度：買來的只有裝備、素材、石頭，能力還是靠自己出手和挨打。
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('./hooks');
const E = require('./engine');
const I = require('./items');

const MAX_LIST = 10, EXPIRE_D = 3, FEE = .08, MAX_K = 1000, MIN_FLOOR = 3;
const DAY_MS = 24 * 3600 * 1000;
let M = null;
const fresh = () => ({ seq: 0, ver: 1, list: [], pay: {}, hist: [] });
const ensure = () => M || (M = fresh());
const now = () => Date.now();
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const inTown = (c) => !!(c.loc && c.loc.town && !c.trip);
const itemName = (it) => it.n + (it.plus ? ` +${it.plus}` : '');
const gearFloor = (it) => Math.round((it.cost != null ? Math.floor(it.cost / 2) : I.priceOf(it)) * (1 + .15 * (it.plus || 0)));
const matFloor = (n) => H.api.priceOf ? H.api.priceOf(n) : 1;
const stoneFloor = (k) => Math.floor(((I.STONES[k] || {}).cost || 0) / 2);
const newItemId = () => 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

const SM = () => { try { return require('./smith'); } catch (_) { return null; } };
const mixName = (k) => { const s = SM(); return (s && s.MIX && s.MIX[k] && s.MIX[k].n) || k; };
const mixFloor = (k) => { const s = SM(); return Math.max(100, Math.floor((((s && s.MIX && s.MIX[k]) || {}).cost || 1000) / 3)); };

// 一筆掛單的最低價（總價）
function floorOf(l) {
  if (l.kind === 'gear') return Math.max(1, gearFloor(l.it));
  if (l.kind === 'mat') return Math.max(1, Math.ceil(matFloor(l.name) * l.q));
  if (l.kind === 'mix') return Math.max(1, mixFloor(l.name) * l.q);
  return Math.max(1, stoneFloor(l.name) * l.q);
}
const title = (l) => (l.kind === 'gear' ? `${(I.QUALITY[l.it.q] || {}).n || ''}「${itemName(l.it)}」` : `${l.kind === 'stone' ? (I.STONES[l.name] || {}).n : l.kind === 'mix' ? mixName(l.name) : l.name} ×${l.q}`);
function payOf(id) { const p = ensure().pay; const o = p[id] || (p[id] = { money: 0, items: [], mats: {}, ws: {}, mix: {}, note: [] }); o.mix = o.mix || {}; return o; }
const bump = () => { M.ver++; };

// ---------------- 指令 ----------------
function list(c, m) {
  if (!inTown(c)) return '要在地面才能寄賣。';
  if ((c.maxFloor || 1) < MIN_FLOOR) return `公會規定至少踏足過 B${MIN_FLOOR}，才能在寄賣所掛單。`;
  ensure();
  if (M.list.filter((l) => l.sid === c.id).length >= MAX_LIST) return `同時最多掛 ${MAX_LIST} 件。`;
  const price = Math.floor(Number(m.price));
  if (!(price > 0)) return '請輸入價格。';
  let l;
  if (m.kind === 'gear') {
    const i = c.inv.findIndex((x) => x.id === m.id);
    if (i < 0) return '背包裡沒有這件（身上的要先卸下）。';
    if (c.inv[i].lock) return '這件鎖住了，先解鎖。';
    l = { kind: 'gear', it: c.inv[i] };
    if (price < floorOf(l)) return `最低要 ₣${fmt(floorOf(l))}（賣給商店的價格）。`;
    if (price > Math.max(floorOf(l) * MAX_K, 1e6)) return '價格太高了（可能打錯字）。';
    c.inv.splice(i, 1); c.invVer++;
  } else if (m.kind === 'mat' || m.kind === 'stone' || m.kind === 'mix') {
    const sm = SM();
    const box = m.kind === 'mat' ? (c.mats || (c.mats = {})) : m.kind === 'mix' ? ((c.mix || (c.mix = { st: {}, t: {} })).st) : (c.ws || (c.ws = {}));
    const name = String(m.name || '');
    if (m.kind === 'stone' && !Object.hasOwn(I.STONES, name)) return '沒有這種石頭。';
    if (m.kind === 'mix' && !(sm && sm.MIX && Object.hasOwn(sm.MIX, name))) return '沒有這種秘藥。';
    const q = Math.floor(Number(m.q) || 0), have = Object.hasOwn(box, name) ? Number(box[name]) || 0 : 0;
    if (q < 1) return '數量至少 1。';
    if (have < q) return `${m.kind === 'mat' ? '倉庫' : '身上'}只有 ${have} 個。`;
    l = { kind: m.kind, name, q };
    if (price < floorOf(l)) return `最低要 ₣${fmt(floorOf(l))}（賣給商店的價格）。`;
    if (price > Math.max(floorOf(l) * MAX_K, 1e6)) return '價格太高了（可能打錯字）。';
    box[name] = have - q; if (!box[name]) delete box[name];
    if (m.kind === 'stone' || m.kind === 'mix') c.invVer++;
  } else return '不知道要賣什麼。';
  Object.assign(l, { id: ++M.seq, sid: c.id, sn: c.name, price, at: now() });
  M.list.push(l); bump();
  E.log(c, 'sys', `【寄賣所】掛上 ${title(l)}，標價 ₣${fmt(price)}（成交收 ${FEE * 100}% 手續費，${EXPIRE_D} 天沒賣掉會退回）。`);
  return null;
}
function buy(c, m) {
  if (!inTown(c)) return '要在地面才能買。';
  ensure();
  const l = M.list.find((x) => x.id === Number(m.id));
  if (!l) return '這件已經被買走或下架了。';
  if (l.sid === c.id) return '不能買自己掛的東西（要收回請按「下架」）。';
  if (c.money < l.price) return `法利不夠（要 ₣${fmt(l.price)}）。`;
  if (l.kind === 'gear' && c.inv.length >= E.INV_MAX) return '背包滿了。';
  c.money -= l.price;
  give(c, l);
  M.list = M.list.filter((x) => x !== l);
  const get = l.price - Math.floor(l.price * FEE);
  const p = payOf(l.sid);
  p.money += get; p.note.push(`${title(l)} 賣給了 ${c.name}：₣${fmt(l.price)}（手續費 ₣${fmt(l.price - get)}），實得 ₣${fmt(get)}。`);
  M.hist.push({ t: now(), k: l.kind, n: l.kind === 'gear' ? itemName(l.it) : l.kind === 'stone' ? (I.STONES[l.name] || {}).n || l.name : l.kind === 'mix' ? mixName(l.name) : l.name, q: l.q || 1, q2: l.kind === 'gear' ? l.it.q : '', price: l.price, b: c.name, s: l.sn });
  if (M.hist.length > 40) M.hist.splice(0, M.hist.length - 40);
  bump();
  E.log(c, 'loot', `【寄賣所】買下 ${l.sn} 的${title(l)}，付了 ₣${fmt(l.price)}。`);
  const S = sellerOnline(l.sid); if (S) deliver(S);
  try { H.run('market', c, 'buy', l); } catch (_) { /* */ }
  return null;
}
function give(c, l) {
  if (l.kind === 'gear') { const it = l.it; I.c1Fix(it); it.id = newItemId(); it.isNew = true; it.lock = false; c.inv.push(it); c.invVer++; }
  else if (l.kind === 'mat') { c.mats = c.mats || {}; c.mats[l.name] = (Object.hasOwn(c.mats, l.name) ? Number(c.mats[l.name]) || 0 : 0) + l.q; }
  else if (l.kind === 'mix') { const st = (c.mix || (c.mix = { st: {}, t: {} })).st; st[l.name] = (Object.hasOwn(st, l.name) ? Number(st[l.name]) || 0 : 0) + l.q; c.invVer++; }
  else { c.ws = c.ws || {}; c.ws[l.name] = (Object.hasOwn(c.ws, l.name) ? Number(c.ws[l.name]) || 0 : 0) + l.q; c.invVer++; }
}
function cancel(c, m) {
  ensure();
  const l = M.list.find((x) => x.id === Number(m.id) && x.sid === c.id);
  if (!l) return '找不到這筆寄賣。';
  M.list = M.list.filter((x) => x !== l);
  back(l, '下架了');
  bump();
  deliver(c);
  return null;
}
// 東西退回待領（下架、過期）
function back(l, why) {
  const p = payOf(l.sid);
  if (l.kind === 'gear') p.items.push(l.it);
  else if (l.kind === 'mat') p.mats[l.name] = (Object.hasOwn(p.mats, l.name) ? Number(p.mats[l.name]) || 0 : 0) + l.q;
  else if (l.kind === 'mix') p.mix[l.name] = (Object.hasOwn(p.mix, l.name) ? Number(p.mix[l.name]) || 0 : 0) + l.q;
  else p.ws[l.name] = (Object.hasOwn(p.ws, l.name) ? Number(p.ws[l.name]) || 0 : 0) + l.q;
  p.note.push(`${title(l)} ${why}，退回給你。`);
}
const sellerOnline = (id) => { try { return require('./party').chars().find((x) => x.id === id && x.online) || null; } catch (_) { return null; } };
// 待領：人在地面才入帳（錢、素材、石頭）；裝備要背包有位子
function deliver(c) {
  const p = M && M.pay[c.id]; if (!p || !inTown(c)) return;
  let ch = false;
  if (p.money) { c.money += p.money; p.money = 0; ch = true; }
  for (const [n, q] of Object.entries(p.mats)) { c.mats = c.mats || {}; c.mats[n] = (Object.hasOwn(c.mats, n) ? Number(c.mats[n]) || 0 : 0) + q; ch = true; }
  for (const [n, q] of Object.entries(p.ws)) { c.ws = c.ws || {}; c.ws[n] = (Object.hasOwn(c.ws, n) ? Number(c.ws[n]) || 0 : 0) + q; ch = true; c.invVer++; }
  for (const [n, q] of Object.entries(p.mix || {})) { const st = (c.mix || (c.mix = { st: {}, t: {} })).st; st[n] = (Object.hasOwn(st, n) ? Number(st[n]) || 0 : 0) + q; ch = true; c.invVer++; }
  p.mats = {}; p.ws = {}; p.mix = {};
  while (p.items.length && c.inv.length < E.INV_MAX) { const it = p.items.shift(); I.c1Fix(it); it.isNew = true; c.inv.push(it); c.invVer++; ch = true; }
  for (const s of p.note) E.log(c, 'loot', `【寄賣所】${s}`);
  if (p.note.length) ch = true;
  p.note = [];
  if (p.items.length) { if (!p.warned) E.log(c, 'danger', `【寄賣所】背包滿了，還有 ${p.items.length} 件裝備放在寄賣所，空出位子後會自動拿回來。`); p.warned = true; }
  else p.warned = false;
  if (!p.money && !p.items.length) delete M.pay[c.id];
  if (ch) bump();
}

// ---------------- 掛鉤 ----------------
H.on('command', (c, m) => {
  switch (m.a) {
    case 'mk_list': return list(c, m);
    case 'mk_buy': return buy(c, m);
    case 'mk_cancel': return cancel(c, m);
    case 'mk_open': c._mk = now(); c._mkV = null; return null; // 打開寄賣所分頁：之後幾分鐘送完整清單
  }
  return undefined;
});
let lastExp = 0;
H.on('worldTick', () => {
  ensure();
  const t = now();
  if (t - lastExp > 60000) {
    lastExp = t;
    const old = M.list.filter((l) => t - l.at > EXPIRE_D * DAY_MS);
    if (old.length) { M.list = M.list.filter((l) => !old.includes(l)); for (const l of old) back(l, `掛了 ${EXPIRE_D} 天沒人買`); bump(); }
  }
});
// 每個角色：在地面、在線上時領待領
H.on('town', (c) => { if (M && c.online) deliver(c); }); // 離線的角色在地面不會存檔，等他上線再給
H.on('worldLoad', (dir) => {
  const file = path.join(dir, 'market.json');
  if (fs.existsSync(file) || fs.existsSync(file + '.bak')) { const v = require('./safeio').readJSON(file, 'market.json', (x) => { if (!x || typeof x !== 'object' || !Array.isArray(x.list)) throw new Error('內容不完整'); }); M = v ? Object.assign(fresh(), v) : null; } // 主檔壞了用 .bak；沒有存檔就沿用現在的
  ensure();
  // 蒼晶、金核不再分級：舊的掛單和待領的素材換成顆數
  const D = require('./data');
  for (const l of M.list) { const o = l.kind === 'mat' && D.rmatOld(l.name); if (o) { l.name = o[0]; l.q *= o[1]; } }
  for (const p of Object.values(M.pay)) D.rmatFix(p.mats);
});
H.on('worldSave', (dir) => {
  if (!M) return;
  const file = path.join(dir, 'market.json');
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.writeFileSync(file + '.tmp', JSON.stringify(M));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('寄賣所存檔失敗', e.message); }
});

// ---------------- 畫面 ----------------
function lView(l, c) {
  const o = { id: l.id, kind: l.kind, price: l.price, sn: l.sn, mine: l.sid === c.id, left: Math.max(0, Math.round((l.at + EXPIRE_D * DAY_MS - now()) / 3600000)) };
  if (l.kind === 'gear') { o.it = E.itemView ? E.itemView(l.it, false) : null; o.n = itemName(l.it); o.q = l.it.q; o.slot = l.it.slot; o.f = l.it.f; }
  else { o.n = l.kind === 'stone' ? (I.STONES[l.name] || {}).n : l.kind === 'mix' ? mixName(l.name) : l.name; o.name = l.name; o.qn = l.q; o.unit = Math.round(l.price / l.q); }
  return o;
}
H.on('view', (c) => {
  if (!M) return {};
  if (inTown(c) && c.online && M.pay[c.id]) deliver(c);
  const p = M.pay[c.id];
  const out = { mk: { mine: M.list.filter((l) => l.sid === c.id).length, max: MAX_LIST, wait: p ? p.items.length + (p.money ? 1 : 0) : 0 } };
  // 完整清單只在打開寄賣所分頁後幾分鐘內送，而且有變化或每 6 次送一次
  if (c._mk && now() - c._mk < 5 * 60000) {
    c._mkN = (c._mkN || 0) + 1;
    if (c._mkV !== M.ver + ':' + c.invVer || c._mkN % 6 === 1) {
      c._mkV = M.ver + ':' + c.invVer;
      out.mk.full = { ver: M.ver, list: M.list.slice().reverse().map((l) => lView(l, c)), hist: M.hist.slice(-12).reverse(), fee: FEE, minF: MIN_FLOOR, can: (c.maxFloor || 1) >= MIN_FLOOR, days: EXPIRE_D,
        // 可以上架的東西：裝備（沒鎖、在背包）、倉庫素材、石頭；p = 每件／每個的最低價（素材可能帶小數；總價最低＝max(1, ceil(p×數量))，跟 floorOf 同一條算式）
        sell: { gear: (c.inv || []).filter((it) => !it.lock).map((it) => ({ id: it.id, n: itemName(it), q: it.q, slot: it.slot, p: Math.max(1, gearFloor(it)) })),
          mat: Object.entries(c.mats || {}).filter(([, q]) => q > 0).map(([n, q]) => ({ name: n, n, have: q, p: matFloor(n) })),
          stone: Object.entries(c.ws || {}).filter(([k, q]) => q > 0 && I.STONES[k]).map(([k, q]) => ({ name: k, n: I.STONES[k].n, have: q, p: stoneFloor(k) })),
          mix: Object.entries((c.mix && c.mix.st) || {}).filter(([, q]) => q > 0).map(([k, q]) => ({ name: k, n: mixName(k), have: q, p: mixFloor(k) })) } };
    }
  }
  return out;
});

module.exports = { payOf, bump: () => { ensure(); M.ver++; }, _reset: () => { M = fresh(); }, get M() { return ensure(); }, list, buy, cancel, deliver, floorOf, FEE, MAX_LIST };
