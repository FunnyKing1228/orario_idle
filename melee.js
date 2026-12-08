'use strict';
// Y5 大亂戰（使用者 12-08：「大型戰爭遊戲（多個眷族間的群架）」「讓玩家更有機會找到高等的對手」「不希望總是看到互相秒殺」）
// 每隔十來天，神會在城外的古戰場辦一場三到四個眷族同時上場的大亂戰（squad.js royal）。
// - 預告半天：新聞、參戰眷族的家人收到信。家人（NPC）不夠三個人能上場的眷族不會被找。
// - 開打後六個世界小時內：報了名的人一回到地面就上場。指揮官把你派到最吃緊的那一路，
//   那一路別的眷族衝過來的人（最多 4 個）在鬥技場裡跟你一個個打——帶頭的可能比你高一、兩級（照戰爭遊戲的偉業規則）；
//   對手照鬥技場的規矩變耐打（不會互相秒殺）。贏了就留在陣裡，打倒的人從戰場上拿掉。
// - 時間到：整場照陣型打完，排出名次。第一名眷族點數最多；陣裡打倒高等級的人也算偉業（每人 1，最多 3，同戰爭遊戲的亂戰）。
// - sim 裡不辦（紅線數字照舊）。
const H = require('./hooks');
const X = () => require('./world')._api();
const M = () => require('./world')._ml;
const SQ = () => require('./squad');
const CMD = () => require('./command');

const ML = { every: 10, first: 5, ann: .5, open: 6, sides: 4, p3: .35, minU: 3, near: 6, pts: [150, 70, 30, 0], pay: [3000, 1500, 800, 400], lvUp: 2, waitMax: 3, hurt: [3, 6], guestRep: -5, guestAff: 5 };
const SIM = () => !!process.env.ORARIO_SIM;
const LANES = ['左翼', '中央', '右翼'];
function S() { const w = X().W; if (!w.melee) w.melee = { cur: null, seq: 0, next: null, last: null }; return w.melee; }
const fit = (k) => M().massUnits(k);
// 你站哪一邊：自己的眷族在名單上就是自己家；不然是你去助陣的那一家（客將）
const sideOf = (c, E) => { const g = X().wdOf(c).god; return E.fams.includes(g) ? g : (E.guest || {})[c.id] || null; };
function hostFor(c, E) { const A = X(), d = A.wdOf(c); return E.fams.map((k) => ({ k, r: (d.rep || {})[k] || 0 })).filter((x) => x.r >= ML.guestRep).sort((a, b) => b.r - a.r)[0] || null; }
const avgLv = (U) => U.reduce((a, u) => a + (u.lv || 1), 0) / Math.max(1, U.length);

// 找參戰的眷族：玩家的眷族（家人夠的話）先，剩下的找實力相近的
function pickFams() {
  const A = X(), WD = require('./worlddata');
  const pcN = (k) => A.chars().filter((c) => A.wdOf(c).god === k).length; // 眷族裡的冒險者也算人數
  const pcF = [...new Set(A.chars().map((c) => A.wdOf(c).god).filter(Boolean))].filter((k) => k !== 'thanatos' && fit(k).length + pcN(k) >= ML.minU);
  const n = A.rnd() < ML.p3 ? 3 : ML.sides;
  const SH = (L_) => require('./squad').shuf(L_, A.rnd); // 均勻洗牌（sort 亂數比較會偏向原本排前面的）
  const L = SH(pcF).slice(0, n);
  const ref = L.length ? L.reduce((a, k) => a + avgLv(fit(k)), 0) / L.length : 1 + A.rnd() * 2;
  const cand = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && !L.includes(k) && fit(k).length >= ML.minU + 1)
    .map((k) => ({ k, d: Math.abs(avgLv(fit(k)) - ref) })).sort((a, b) => a.d - b.d).slice(0, ML.near); SH(cand);
  while (L.length < n && cand.length) L.push(cand.shift().k);
  return L.length >= 3 ? L : null;
}
function announce() {
  const A = X(), s = S(), fams = pickFams(); if (!fams) return null;
  const E = { id: ++s.seq, fams, st: 'ann', at: A.W.sec + A.DAY * ML.ann, sign: {}, pcs: {}, beat: [], wait: 0 };
  s.cur = E;
  const names = fams.map((k) => A.famN(k)).join('、');
  A.addNews(`【大亂戰】神會決定：${names}，${fams.length} 個眷族半天後在城外的古戰場同時開戰。沒有盟友，最後還站著的眷族贏。`, 'war', true);
  for (const c of A.chars()) if (fams.includes(A.wdOf(c).god)) A.inbox(c, `【大亂戰】${A.famN(A.wdOf(c).god)}也在名單上（${names}）。半天後開打，開打後六個小時內回到地面就能上場——要上的話，在地面的公告（或世界頁的大亂戰）報名。`, 'danger ev');
  return E;
}
// 開打：照當下的人排好陣（之後上場的玩家照這個站位）
function open(E) {
  const A = X(); E.st = 'on'; E.at = A.W.sec + A.HOUR * ML.open;
  const sides = E.fams.map((k) => { const cm = CMD().commander(k); return { k, units: fit(k), cmd: cm ? CMD().cmdOf(cm) : 0 }; });
  const P = SQ().royalPlan(sides, A.rnd);
  E.plan = Object.fromEntries(E.fams.map((k) => [k, { strat: P[k].strat, lanes: P[k].lanes, units: sides.find((x) => x.k === k).units, cmd: sides.find((x) => x.k === k).cmd }]));
  A.addNews(`【大亂戰】古戰場上，${E.fams.map((k) => A.famN(k)).join('、')}的陣線排開了。看台上的神明們在下注。`, 'war');
  A.W.ver++;
  for (const c of A.chars()) auto(c);
}
// 你被派到哪一路：自己人對上別人最吃緊的那一路
function myLane(E, k) {
  const cnt = (kk, i) => Object.values(E.plan[kk].lanes).filter((l) => l === i).length;
  let best = 1, worst = 1e9;
  for (let i = 0; i < 3; i++) { const mine = cnt(k, i), foe = E.fams.filter((x) => x !== k).reduce((a, x) => a + cnt(x, i), 0), r = (mine + 1) / (foe + 1); if (r < worst - 1e-9) { worst = r; best = i; } }
  return best;
}
// 衝著你來的人：同一路別的眷族的人；帶頭的最多比你高兩級，其他的最多高一級
function foesFor(E, c, lane) {
  const A = X(), k = sideOf(c, E), lv = c.lv || 1, beat = new Set(E.beat);
  const L = [];
  for (const kk of E.fams) if (kk !== k) for (const u of E.plan[kk].units) if (E.plan[kk].lanes[u.id] === lane && !beat.has(u.id)) L.push({ ...u, fam: kk, P: SQ().pw(u.lv, u.tier) });
  if (!L.length) for (const kk of E.fams) if (kk !== k) for (const u of E.plan[kk].units) if (!beat.has(u.id)) L.push({ ...u, fam: kk, P: SQ().pw(u.lv, u.tier) });
  if (!L.length) return [];
  L.sort((a, b) => b.P - a.P);
  const head = L.find((u) => (u.lv || 1) <= lv + ML.lvUp) || L[L.length - 1];
  const rest = L.filter((u) => u !== head && (u.lv || 1) <= lv + 1).slice(0, 3).reverse();
  return [...rest, head].map((u, i, a) => ({ n: `${u.n}（${A.famN(u.fam)}）`, lv: u.lv || 1, tier: u.tier || 0, mult: 1, id: u.id, fam: u.fam, cap: i === a.length - 1 }));
}
function go(c) {
  const A = X(), E = S().cur;
  if (!E || E.st !== 'on') return '現在沒有在打的大亂戰。';
  const k = sideOf(c, E); if (!k) return '你的眷族不在這場大亂戰的名單上。';
  if (E.pcs[c.id]) return '你這一場已經上過場了。';
  const lane = myLane(E, k), list = foesFor(E, c, lane);
  if (!list.length) return '戰場上已經沒有對手了。';
  const head = list[list.length - 1];
  const e = M().arenaStart(c, 'war', { ml: E.id, fam: head.fam, list, laneN: LANES[lane] }); if (e) return e;
  E.pcs[c.id] = { n: c.name, k, lane, st: 'in', beat: 0, guest: k !== A.wdOf(c).god ? 1 : 0 }; delete E.sign[c.id];
  const cm = CMD().commander(k);
  H.api.log(c, 'ev', `${cm ? cm.n : A.godN(k)}：「${LANES[lane]}快撐不住了——你去。」`);
  H.api.log(c, 'danger ev', `衝著你來的有 ${list.length} 個人，帶頭的是 ${head.n}（Lv.${head.lv}）。`);
  return null;
}
function auto(c) {
  const E = S().cur; if (!E || E.st !== 'on' || !E.sign[c.id] || E.pcs[c.id]) return;
  if (!c.loc || !c.loc.town || c.trip || M().wx(c).arena) return;
  const e = go(c); if (e) H.api.log(c, 'sys', e);
}
H.on('meleeArena', (c, won, n, a) => {
  const E = S().cur; if (!E || E.id !== a.ml || !E.pcs[c.id]) return;
  const P = E.pcs[c.id]; P.st = won ? 'won' : 'down'; P.beat = n;
  E.beat.push(...a.list.slice(0, n).map((e) => e.id));
  H.api.log(c, won ? 'feat' : 'danger', won ? `你守住了${LANES[P.lane]}，打倒了衝過來的 ${n} 個人。剩下的，交給整個戰場。` : n ? `你在${LANES[P.lane]}打倒了 ${n} 個人，最後還是倒下了。` : `你在${LANES[P.lane]}一照面就倒下了。`);
});
// 整場打完
function resolve(E) {
  const A = X(), beat = new Set(E.beat);
  const sides = E.fams.map((k) => {
    const pl = E.plan[k], units = pl.units.filter((u) => !beat.has(u.id)), lanes = { ...pl.lanes };
    for (const [id, P] of Object.entries(E.pcs)) if (P.k === k && P.st === 'won') { const o = A.chars().find((x) => x.id === id); if (o) { const u = M().pcUnit(o); units.push(u); lanes[u.id] = P.lane; } }
    const cm = CMD().commander(k);
    return { k, n: A.famN(k), units, cmd: pl.cmd, lead: cm && units.some((u) => u.id === cm.id) ? cm.n : null, strat: pl.strat, lanes };
  });
  const pre = Object.values(E.pcs).map((P) => `${P.n}（${A.famN(P.k)}）在${LANES[P.lane]}打倒了 ${P.beat} 個人${P.st === 'won' ? '，守住了那一路' : '，然後倒下了'}。`);
  const r = SQ().royal({ sides, rnd: A.rnd, pre });
  E.st = 'done'; E.res = r;
  const place = (k) => r.rank.indexOf(k);
  for (const k of E.fams) { const p = place(k); if (ML.pts[p]) M().famPts(k, ML.pts[p]); }
  // 倒下的家人躺幾個小時
  for (const u of r.units) if (u.down && !u.pc) { const n = M().npcById(u.id); if (n && n.st !== 'dead' && n.st !== 'exp' && n.st !== 'party') { n.st = 'hurt'; n.rest = ML.hurt[0] + Math.floor(A.rnd() * ML.hurt[1]); } }
  // 上過場的人：名次的報酬；陣裡打倒高等級的人＝偉業（每人 1，最多 3）
  for (const [id, P] of Object.entries(E.pcs)) {
    const o = A.chars().find((x) => x.id === id); if (!o) continue;
    const p = place(P.k), pay = Math.round(ML.pay[p] * (o.lv || 1));
    o.money = (o.money || 0) + pay;
    const up = r.hl.filter((h) => h.k === 'up' && h.u === 'pc:' + id).length;
    if (up) H.api.addExc(o, Math.min(3, up), '在大亂戰的陣裡打倒了高等級的對手');
    if (P.guest && A.addRep) A.addRep(o, P.k, ML.guestAff);
    H.api.log(o, p === 0 ? 'feat' : 'loot', `【大亂戰】${P.guest ? `你助陣的${A.famN(P.k)}` : A.famN(P.k)}第 ${p + 1} 名。神會發下的賞金：₣${A.fmt(pay)}。${P.guest ? `${A.godN(P.k)}：「謝啦，客將。」` : ''}`);
  }
  const un = (id) => r.units.find((u) => u.id === id) || {};
  const H1 = r.hl.find((h) => h.k === 'up' && h.gap >= 2) || r.hl.find((h) => h.k === '1vN') || r.hl.find((h) => h.k === 'cmdDown');
  A.addNews(`【大亂戰】${r.rank.map((k, i) => `${i + 1}. ${A.famN(k)}`).join('　')}${r.mvp ? `。最亮眼的是${r.mvp.n}（打倒 ${r.mvp.kills} 人）` : ''}。`, 'war', true);
  if (H1) A.addNews(H1.k === 'up' ? `【大亂戰】Lv.${un(H1.u).lv} 的${un(H1.u).n}打倒了 Lv.${un(H1.t).lv} 的${un(H1.t).n}！` : H1.k === '1vN' ? `【大亂戰】${un(H1.u).n}一個人擋住了 ${H1.n} 個人。` : `【大亂戰】${un(H1.u).n}殺進敵陣，打倒了指揮官${un(H1.t).n}。`, 'war');
  const hot = r.log.filter((l) => l.c === 'hot' || l.c === 'cmd').slice(0, 12).map((l) => l.s);
  for (const c of A.chars()) { const k = sideOf(c, E); if (k) A.inbox(c, `【大亂戰・${A.famN(k)}第 ${place(k) + 1} 名】\n${hot.join('\n')}`, 'ev'); }
  S().last = { id: E.id, day: A.clock().day, rank: r.rank, hot, mvp: r.mvp, pcs: E.pcs, scene: r.scene, names: Object.fromEntries(E.fams.map((k) => [k, A.famN(k)])) };
  S().cur = null; S().next = A.clock().day + ML.every; A.W.ver++;
  return r;
}
H.on('worldDay', (day) => {
  if (SIM()) return; const s = S();
  if (s.next == null) s.next = Math.max(day, ML.first);
  if (!s.cur && day >= s.next) { if (!announce()) s.next = day + 2; }
});
H.on('worldHour', () => {
  if (SIM()) return; const A = X(), E = S().cur; if (!E) return;
  if (E.st === 'ann' && A.W.sec >= E.at) open(E);
  else if (E.st === 'on' && A.W.sec >= E.at) {
    const busy = Object.entries(E.pcs).some(([, P]) => P.st === 'in');
    if (busy && E.wait < ML.waitMax) { E.wait++; return; }
    for (const P of Object.values(E.pcs)) if (P.st === 'in') P.st = 'down';
    resolve(E);
  }
});
H.on('town', (c) => auto(c));
function sign(c) {
  const A = X(), E = S().cur, g = A.wdOf(c).god;
  if (!E || E.st === 'done') return '現在沒有大亂戰。';
  if (!g) return '要先加入眷族。';
  if (E.pcs[c.id]) return '你這一場已經上過場了。';
  if (E.sign[c.id]) { delete E.sign[c.id]; if (E.guest) delete E.guest[c.id]; H.api.log(c, 'sys', '你取消了大亂戰的報名。'); A.wdOf(c).ver++; return null; }
  let k = g;
  if (!E.fams.includes(g)) { // 客將：替交情最好的參戰眷族助陣
    const h = hostFor(c, E); if (!h) return '參戰的眷族裡，沒有跟你有交情、願意讓你助陣的。';
    k = h.k; E.guest = E.guest || {}; E.guest[c.id] = k;
  }
  E.sign[c.id] = true;
  H.api.log(c, 'sys', k === g ? `你跟${A.godN(k)}說了：「大亂戰，我上。」${E.st === 'on' ? '' : '開打後一回到地面，就會走上古戰場。'}` : `你去找了${A.famN(k)}：「這一場，讓我以客將的身分幫你們。」${A.godN(k)}笑著點頭。${E.st === 'on' ? '' : '開打後一回到地面，就會走上古戰場。'}`);
  auto(c);
  A.wdOf(c).ver++; return null;
}
H.on('command', (c, m) => (m.a === 'ml_sign' ? sign(c) : undefined));
// 地面的公告用（輕量）：有大亂戰的時候才有
function light(c) {
  const E = S().cur; if (!E || E.st === 'done') return null;
  const A = X(), own = A.wdOf(c).god, inL = E.fams.includes(own), g = (E.guest || {})[c.id], h = !inL && !g ? hostFor(c, E) : null;
  const P = E.pcs[c.id];
  return { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), sign: !!E.sign[c.id], went: P ? P.st : null, can: inL || !!g || !!h, host: g ? A.famN(g) : h ? A.famN(h.k) : null, n: E.fams.length };
}
const sideOfLast = (c, L) => { const P = (L.pcs || {})[c.id]; if (P) return P.k; const g = X().wdOf(c).god; return L.rank.includes(g) ? g : null; };
function view(c) {
  const A = X(), s = S(), E = s.cur;
  const k = E ? sideOf(c, E) || A.wdOf(c).god : A.wdOf(c).god, own = A.wdOf(c).god;
  const o = {};
  if (E) {
    o.cur = { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), in: E.fams.includes(k), host: !E.fams.includes(own) ? (E.guest && E.guest[c.id] ? A.famN(E.guest[c.id]) : (hostFor(c, E) ? A.famN(hostFor(c, E).k) : null)) : null, sign: !!E.sign[c.id], me: E.pcs[c.id] ? { st: E.pcs[c.id].st, beat: E.pcs[c.id].beat, lane: LANES[E.pcs[c.id].lane] } : null,
      fams: E.fams.map((kk) => { const U = E.plan ? E.plan[kk].units : fit(kk); return { n: A.famN(kk), cnt: U.length, avg: Math.round(avgLv(U) * 10) / 10, top: Math.max(1, ...U.map((u) => u.lv || 1)), me: kk === k }; }),
      ppl: Object.values(E.pcs).map((P) => ({ n: P.n, st: P.st, beat: P.beat })) };
  } else if (s.next != null) o.next = Math.max(0, s.next - A.clock().day);
  if (s.last) o.last = { id: s.last.id, scene: s.last.scene || null, names: s.last.names || {}, mine: sideOfLast(c, s.last), day: s.last.day, rank: s.last.rank.map((kk) => ({ n: A.famN(kk), me: kk === k })), mvp: s.last.mvp && s.last.mvp.n, hot: s.last.hot.slice(-5) };
  return o;
}
H.on('worldView', (c) => ({ melee: view(c) }));

module.exports = { light, ML, S, pickFams, announce, open, go, sign, resolve, view, myLane, foesFor };
