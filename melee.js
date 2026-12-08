'use strict';
// Y5 大亂戰（使用者 12-08：「大型戰爭遊戲（多個眷族間的群架）」「讓玩家更有機會找到高等的對手」「不希望總是看到互相秒殺」）
// 每隔十來天，神會在城外的古戰場辦一場三到四個眷族同時上場的大亂戰（squad.js royal）。
// - 預告半天：新聞、參戰眷族的家人收到信。家人（NPC）不夠三個人能上場的眷族不會被找。
// - 預告結束後是集合時間（ML.gather 個世界小時）：報了名的人要在這段時間內回到地面報到。
//   人到齊了（或集合時間到）才由指揮官帶隊出發；沒趕上的就不能上場（使用者 12-08：「時間內要回到地面，人集齊了才由指揮官帶隊去打」）。
// - 出發後：指揮官把你派到最吃緊的那一路，
//   那一路別的眷族衝過來的人（最多 4 個）在鬥技場裡跟你一個個打——帶頭的可能比你高一、兩級（照戰爭遊戲的偉業規則）；
//   對手照鬥技場的規矩變耐打（不會互相秒殺）。贏了就留在陣裡，打倒的人從戰場上拿掉。
// - 時間到：整場照陣型打完，排出名次。第一名眷族點數最多；陣裡打倒高等級的人也算偉業（每人 1，最多 3，同戰爭遊戲的亂戰）。
// - sim 裡不辦（紅線數字照舊）。
const H = require('./hooks');
const X = () => require('./world')._api();
const M = () => require('./world')._ml;
const SQ = () => require('./squad');
const CMD = () => require('./command');

const ML = { every: 10, first: 5, ann: .5, open: 6, gather: 4, fight: 2, sides: 4, p3: .35, minU: 3, near: 6, pts: [150, 70, 30, 0], pay: [3000, 1500, 800, 400], lvUp: 2, waitMax: 3, hurt: [3, 6], guestRep: -5, guestAff: 5 };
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
  A.addNews(`【大亂戰】神會決定：${names}，${fams.length} 個眷族半天後在城外的古戰場同時開戰。沒有盟友，最後還站著的眷族贏。公會在巴別塔廣場貼出了報名告示（「世界」頁也看得到）。`, 'war', true);
  for (const c of A.chars()) if (fams.includes(A.wdOf(c).god)) A.inbox(c, `【大亂戰】${A.famN(A.wdOf(c).god)}也在名單上（${names}）。半天後在古戰場外集合——要上的話，先在地面的公告（或世界頁的大亂戰）報名，集合時間內回到地面報到，人到齊了由指揮官帶隊出發。`, 'danger ev');
  return E;
}
// 開打：照當下的人排好陣（之後上場的玩家照這個站位）
function open(E) {
  const A = X(); E.st = 'gather'; E.at = A.W.sec + A.HOUR * ML.gather; E.ready = {};
  const sides = E.fams.map((k) => { const cm = CMD().commander(k); return { k, units: fit(k), cmd: cm ? CMD().cmdOf(cm) : 0 }; });
  const P = SQ().royalPlan(sides, A.rnd);
  E.plan = Object.fromEntries(E.fams.map((k) => [k, { strat: P[k].strat, lanes: P[k].lanes, units: sides.find((x) => x.k === k).units, cmd: sides.find((x) => x.k === k).cmd }]));
  A.addNews(`【大亂戰】${E.fams.map((k) => A.famN(k)).join('、')}的人開始在古戰場外集合。看台上的神明們在下注。`, 'war');
  A.W.ver++;
  for (const c of A.chars()) if (E.sign[c.id] && !(c.loc && c.loc.town)) H.api.log(c, 'danger ev', `【大亂戰】集合了！${A.famN(sideOf(c, E))}的人在古戰場外等你——約 ${Math.round(ML.gather * A.HOUR / 60)} 分鐘內回到地面報到，沒趕上的不能上場。`);
  for (const c of A.chars()) arrive(c);
  checkGo(E);
}
// 集合：報了名的人回到地面就算報到
function arrive(c) {
  const A = X(), E = S().cur; if (!E || E.st !== 'gather' || !E.sign[c.id] || E.ready[c.id]) return;
  if (!c.loc || !c.loc.town || c.trip || M().wx(c).arena) return;
  E.ready[c.id] = 1; A.W.ver++;
  const k = sideOf(c, E), cm = CMD().commander(k), wait = Object.keys(E.sign).filter((id) => !E.ready[id]).length;
  H.api.log(c, 'ev', `你趕到了古戰場外的集合地點。${cm ? cm.n : A.godN(k)}：「${wait ? `來了就好。還在等 ${wait} 個人。` : '人到齊了。'}」`);
  checkGo(E);
}
function checkGo(E) { if (E.st === 'gather' && Object.keys(E.sign).every((id) => E.ready[id])) march(E); }
const LIVE_MS = { duel: 1400, field: 900 };
// 出發時開現場局（含所有上場冒險者），一進場就能看到三路小隊交戰
function openLive(E, pcs) {
  const A = X();
  const sides = E.fams.map((k) => {
    const pl = E.plan[k], units = pl.units.map((u) => ({ ...u })), lanes = { ...pl.lanes };
    for (const c of pcs) {
      if (sideOf(c, E) !== k) continue;
      const lane = myLane(E, k), u = M().pcUnit(c);
      units.push(u); lanes[u.id] = lane;
    }
    const cm = CMD().commander(k);
    return { k, n: A.famN(k), units, cmd: pl.cmd, lead: cm && units.some((u) => u.id === cm.id) ? cm.n : (cm && cm.n), strat: pl.strat, lanes };
  });
  const R = SQ().openRoyal({ sides, rnd: A.rnd, pre: ['號角響起——古戰場上三路同時殺開。你這邊的小隊會跟對面咬住；衝著你來的人要你親手解決。'] });
  E.live = { R, phase: 'duel', nextAt: Date.now() + 500, duels: {}, done: false };
  return E.live;
}
function tickLive(now) {
  now = now || Date.now();
  const E = S().cur; if (!E || !E.live || E.live.done || !E.live.R) return;
  const L = E.live;
  if (L.R.done) { finishLive(E); return; }
  const step = LIVE_MS[L.phase] || LIVE_MS.field;
  let n = 0;
  while (L.nextAt <= now && !L.R.done && n < 3) { SQ().tickRoyal(L.R); L.nextAt += step; n++; }
  if (L.R.done) finishLive(E);
}
function finishLive(E) {
  const L = E.live; if (!L || L.done) return null;
  if (!L.R.done) { while (!L.R.done) SQ().tickRoyal(L.R); }
  const r = SQ().closeRoyal(L.R);
  L.done = true; E.live = null;
  for (const o of X().chars()) { const x = M().wx(o); if (x.mlWatch === E.id) x.mlWatch = null; }
  return applyResult(E, r);
}
// 出發：指揮官帶著到齊的人一起上古戰場；沒趕上的人這一場就沒份了
function march(E) {
  const A = X(); E.st = 'on'; E.at = A.W.sec + A.HOUR * ML.fight; A.W.ver++;
  const here = (o) => o && o.loc && o.loc.town && !o.trip && !M().wx(o).arena;
  for (const id of Object.keys(E.ready)) { const o = A.chars().find((x) => x.id === id); if (!here(o)) { delete E.ready[id]; if (o) H.api.log(o, 'danger ev', '【大亂戰】隊伍出發的時候你不在集合地點。'); } }
  const go_ = Object.keys(E.ready).map((id) => A.chars().find((o) => o.id === id)).filter(Boolean);
  for (const id of Object.keys(E.sign)) if (!E.ready[id]) { const o = A.chars().find((x) => x.id === id); if (o) H.api.log(o, 'danger ev', `【大亂戰】你沒趕上集合，${A.famN(sideOf(o, E))}的隊伍已經出發了。`); delete E.sign[id]; }
  A.addNews(`【大亂戰】號角響起，${E.fams.map((k) => A.famN(k)).join('、')}的隊伍走進了古戰場。`, 'war');
  openLive(E, go_);
  for (const c of go_) {
    const k = sideOf(c, E), cm = CMD().commander(k);
    H.api.log(c, 'ev', `${cm ? cm.n : A.godN(k)}：「人齊了——跟我走！」`);
    const e = go(c); if (e) H.api.log(c, 'sys', e);
  }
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
  if (!E.live) openLive(E, [c]);
  const head = list[list.length - 1];
  const meId = 'pc:' + c.id;
  const holdIds = [meId, ...list.map((e) => e.id)];
  SQ().setHold(E.live.R, holdIds, true);
  E.live.duels[c.id] = { meId, ids: list.map((e) => e.id), lane };
  E.live.phase = 'duel';
  const e = M().arenaStart(c, 'war', { ml: E.id, fam: head.fam, list, laneN: LANES[lane] }); if (e) return e;
  E.pcs[c.id] = { n: c.name, k, lane, st: 'in', beat: 0, guest: k !== A.wdOf(c).god ? 1 : 0 }; delete E.sign[c.id];
  const cm = CMD().commander(k);
  H.api.log(c, 'ev', `${cm ? cm.n : A.godN(k)}：「${LANES[lane]}快撐不住了——你去。」`);
  H.api.log(c, 'danger ev', `衝著你來的有 ${list.length} 個人，帶頭的是 ${head.n}（Lv.${head.lv}）。三路的小隊戰況會一直跳。`);
  return null;
}
H.on('meleeArena', (c, won, n, a) => {
  const E = S().cur; if (!E || E.id !== a.ml || !E.pcs[c.id]) return;
  const P = E.pcs[c.id]; P.st = won ? 'won' : 'down'; P.beat = n;
  const ids = a.list.slice(0, n).map((e) => e.id);
  E.beat.push(...ids);
  const L = E.live, D = L && L.duels[c.id];
  if (L && L.R && D) {
    L.R.say(L.R.r || 1, won
      ? `${c.name}在${LANES[P.lane]}打倒了衝過來的 ${n} 個人，守住了這一路。`
      : n ? `${c.name}在${LANES[P.lane]}打倒了 ${n} 個人，最後還是倒下了。` : `${c.name}在${LANES[P.lane]}一照面就倒下了。`, 'hot');
    for (const id of ids) SQ().dropUnit(L.R, id, c.name);
    const left = (D.ids || []).filter((id) => !ids.includes(id));
    SQ().setHold(L.R, left, false);
    if (won) { const me = SQ().findUnit(L.R, D.meId); if (me) me.hold = false; }
    else SQ().dropUnit(L.R, D.meId, null);
    delete L.duels[c.id];
    L.phase = Object.keys(L.duels).length ? 'duel' : 'field';
    L.nextAt = Date.now() + 400;
    const x = M().wx(c); x.arena = null; x.mlWatch = E.id;
    if (c.loc) { c.loc.f = 0; c.loc.zone = 'arena'; c.loc.town = false; }
    if (L.R.done || L.R.r >= SQ().MAX_R) finishLive(E);
  }
  H.api.log(c, won ? 'feat' : 'danger', won ? `你守住了${LANES[P.lane]}，打倒了衝過來的 ${n} 個人。戰場上的廝殺還在繼續——看著各路小隊的血條。` : n ? `你在${LANES[P.lane]}打倒了 ${n} 個人，最後還是倒下了。` : `你在${LANES[P.lane]}一照面就倒下了。`);
});
// 把現場／一次結算的結果寫進名次、賞金、新聞
function applyResult(E, r) {
  const A = X();
  E.st = 'done'; E.res = r;
  const place = (k) => r.rank.indexOf(k);
  for (const k of E.fams) { const p = place(k); if (ML.pts[p]) M().famPts(k, ML.pts[p]); }
  for (const u of r.units) if (u.down && !u.pc) { const n = M().npcById(u.id); if (n && n.st !== 'dead' && n.st !== 'exp' && n.st !== 'party') { n.st = 'hurt'; n.rest = ML.hurt[0] + Math.floor(A.rnd() * ML.hurt[1]); } }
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
// 整場打完（沒有現場局時一次算；有現場則收束現場）
function resolve(E) {
  if (E.live && E.live.R && !E.live.done) return finishLive(E);
  const A = X(), beat = new Set(E.beat);
  const sides = E.fams.map((k) => {
    const pl = E.plan[k], units = pl.units.filter((u) => !beat.has(u.id)), lanes = { ...pl.lanes };
    for (const [id, P] of Object.entries(E.pcs)) if (P.k === k && P.st === 'won') { const o = A.chars().find((x) => x.id === id); if (o) { const u = M().pcUnit(o); units.push(u); lanes[u.id] = P.lane; } }
    const cm = CMD().commander(k);
    return { k, n: A.famN(k), units, cmd: pl.cmd, lead: cm && units.some((u) => u.id === cm.id) ? cm.n : null, strat: pl.strat, lanes };
  });
  const pre = Object.values(E.pcs).map((P) => `${P.n}（${A.famN(P.k)}）在${LANES[P.lane]}打倒了 ${P.beat} 個人${P.st === 'won' ? '，守住了那一路' : '，然後倒下了'}。`);
  return applyResult(E, SQ().royal({ sides, rnd: A.rnd, pre }));
}
H.on('worldDay', (day) => {
  if (SIM()) return; const s = S();
  if (s.next == null) s.next = Math.max(day, ML.first);
  if (!s.cur && day >= s.next) { if (!announce()) s.next = day + 2; }
});
H.on('worldHour', () => {
  if (SIM()) return; const A = X(), E = S().cur; if (!E) return;
  if (E.st === 'ann' && A.W.sec >= E.at) open(E);
  else if (E.st === 'gather' && A.W.sec >= E.at) march(E);
  else if (E.st === 'on' && A.W.sec >= E.at) {
    const busy = Object.entries(E.pcs).some(([, P]) => P.st === 'in');
    if (busy && E.wait < ML.waitMax) { E.wait++; return; }
    for (const P of Object.values(E.pcs)) if (P.st === 'in') P.st = 'down';
    resolve(E);
  }
});
H.on('town', (c) => arrive(c));
function sign(c) {
  const A = X(), E = S().cur, g = A.wdOf(c).god;
  if (!E || E.st === 'done') return '現在沒有大亂戰。';
  if (!g) return '要先加入眷族。';
  if (E.pcs[c.id]) return '你這一場已經上過場了。';
  if (E.st === 'on') return '隊伍已經出發了，這一場趕不上了。';
  if (E.sign[c.id] && E.ready && E.ready[c.id]) return '你已經在集合地點了。';
  if (E.sign[c.id]) { delete E.sign[c.id]; if (E.guest) delete E.guest[c.id]; H.api.log(c, 'sys', '你取消了大亂戰的報名。'); A.wdOf(c).ver++; return null; }
  let k = g;
  if (!E.fams.includes(g)) { // 客將：替交情最好的參戰眷族助陣
    const h = hostFor(c, E); if (!h) return '參戰的眷族裡，沒有跟你有交情、願意讓你助陣的。';
    k = h.k; E.guest = E.guest || {}; E.guest[c.id] = k;
  }
  E.sign[c.id] = true;
  H.api.log(c, 'sys', k === g ? `你跟${A.godN(k)}說了：「大亂戰，我上。」集合時間內要回到地面報到，人到齊了就一起出發。` : `你去找了${A.famN(k)}：「這一場，讓我以客將的身分幫你們。」${A.godN(k)}笑著點頭。集合時間內要回到地面報到。`);
  arrive(c);
  A.wdOf(c).ver++; return null;
}
H.on('command', (c, m) => (m.a === 'ml_sign' ? sign(c) : undefined));
// 地面的公告用（輕量）：有大亂戰的時候才有
function light(c) {
  const E = S().cur; if (!E || E.st === 'done') return null;
  const A = X(), own = A.wdOf(c).god, inL = E.fams.includes(own), g = (E.guest || {})[c.id], h = !inL && !g ? hostFor(c, E) : null;
  const P = E.pcs[c.id];
  const rd = E.ready || {};
  const live = !!(E.live && E.live.R && !E.live.done);
  return { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), sign: !!E.sign[c.id], ready: !!rd[c.id], readyN: Object.keys(rd).length, signN: Object.keys(E.sign).length, went: P ? P.st : null, can: inL || !!g || !!h, host: g ? A.famN(g) : h ? A.famN(h.k) : null, n: E.fams.length, live };
}
const sideOfLast = (c, L) => { const P = (L.pcs || {})[c.id]; if (P) return P.k; const g = X().wdOf(c).god; return L.rank.includes(g) ? g : null; };
function view(c) {
  const A = X(), s = S(), E = s.cur;
  const k = E ? sideOf(c, E) || A.wdOf(c).god : A.wdOf(c).god, own = A.wdOf(c).god;
  const o = {};
  if (E) {
    o.cur = { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), in: E.fams.includes(k), host: !E.fams.includes(own) ? (E.guest && E.guest[c.id] ? A.famN(E.guest[c.id]) : (hostFor(c, E) ? A.famN(hostFor(c, E).k) : null)) : null, sign: !!E.sign[c.id], ready: !!(E.ready || {})[c.id], readyN: Object.keys(E.ready || {}).length, signN: Object.keys(E.sign).length, me: E.pcs[c.id] ? { st: E.pcs[c.id].st, beat: E.pcs[c.id].beat, lane: LANES[E.pcs[c.id].lane] } : null,
      live: !!(E.live && E.live.R && !E.live.done),
      fams: E.fams.map((kk) => { const U = E.plan ? E.plan[kk].units : fit(kk); return { n: A.famN(kk), cnt: U.length, avg: Math.round(avgLv(U) * 10) / 10, top: Math.max(1, ...U.map((u) => u.lv || 1)), me: kk === k }; }),
      ppl: Object.values(E.pcs).map((P) => ({ n: P.n, st: P.st, beat: P.beat })) };
  } else if (s.next != null) o.next = Math.max(0, s.next - A.clock().day);
  if (s.last) o.last = { id: s.last.id, scene: s.last.scene || null, names: s.last.names || {}, mine: sideOfLast(c, s.last), day: s.last.day, rank: s.last.rank.map((kk) => ({ n: A.famN(kk), me: kk === k })), mvp: s.last.mvp && s.last.mvp.n, hot: s.last.hot.slice(-5) };
  return o;
}
H.on('worldView', (c) => ({ melee: view(c) }));

function liveFrame(c) {
  const E = S().cur; if (!E || !E.live || !E.live.R || E.live.done) return null;
  tickLive();
  if (!E.live || E.live.done) return null;
  const mine = sideOf(c, E) || X().wdOf(c).god;
  const meId = (E.live.duels[c.id] && E.live.duels[c.id].meId) || (E.pcs[c.id] ? 'pc:' + c.id : null);
  const F = SQ().liveRoyalFrame(E.live.R, meId, mine);
  if (F) { F.phase = E.live.phase; F.ruleN = '大亂戰'; }
  return F;
}
module.exports = { light, ML, S, pickFams, announce, open, march, arrive, go, sign, resolve, view, myLane, foesFor, tickLive, liveFrame, openLive, finishLive };
