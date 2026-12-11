'use strict';
// Y5 大亂戰 → 紅藍陣營：全城眷族同場；只有報名者上場（玩家自願＋各家 NPC 代表自動報名）；高階（含 Lv.6）進池。
// - 預告半天 → 集合 → 指揮官帶隊出發；現場三路仍用 squad.royal（帶 team）。
// - sim 裡不辦（紅線數字照舊）。
const H = require('./hooks');
const X = () => require('./world')._api();
const M = () => require('./world')._ml;
const SQ = () => require('./squad');
const CMD = () => require('./command');

const ML = {
  every: 10, first: 5, ann: .5, open: 6, gather: 4, fight: 2,
  pMin: 4, // 至少四家才開得起來；受邀＝全部夠格的眷族（不再抽 4～6）
  minU: 1, // 有人能上場就算受邀（盛大：小家也能派代表）
  ptsWin: 120, payWin: 2000, payLose: 400,
  blessWin: 5,
  lvUp: 3, // 帶頭最多高三級 → Lv.3 起就能跟 Lv.6 過招
  waitMax: 3, hurt: [3, 6], guestRep: -5, guestAff: 5,
  // 報名制：NPC 代表自動報名（不是全員硬上）
  perFam: 6, // 每家最多幾個 NPC 代表
  hiKeep: 2, // 每家優先留下最高階的幾個（保證 Loki／Freya 的 Lv.6 進池）
  minRep: 2, // 人夠的話至少派幾個
  npcRate: .45, // 其餘自願報名機率
  fieldMax: 72, // 全場同時上場上限（感覺盛大、又不卡）
  hiLv: 6, // 「高階」門檻（顯示／偏重）
};
const SIM = () => !!process.env.ORARIO_SIM;
const LANES = ['左翼', '中央', '右翼'];
const TEAM_N = { red: '紅方', blue: '藍方' };
function S() { const w = X().W; if (!w.melee) w.melee = { cur: null, seq: 0, next: null, last: null }; return w.melee; }
const fit = (k) => M().massUnits(k);
// 你站哪一個眷族：自己家在名單上就是自己；不然是助陣那一家（客將）
const famOf = (c, E) => { const g = X().wdOf(c).god; return E.fams.includes(g) ? g : (E.guest || {})[c.id] || null; };
const sideOf = famOf; // 相容舊呼叫
const teamOfFam = (k, E) => ((E.red || []).includes(k) ? 'red' : (E.blue || []).includes(k) ? 'blue' : null);
const teamOf = (c, E) => { const k = famOf(c, E); return k ? teamOfFam(k, E) : null; };
function hostFor(c, E) { const A = X(), d = A.wdOf(c); return E.fams.map((k) => ({ k, r: (d.rep || {})[k] || 0 })).filter((x) => x.r >= ML.guestRep).sort((a, b) => b.r - a.r)[0] || null; }
const avgLv = (U) => U.reduce((a, u) => a + (u.lv || 1), 0) / Math.max(1, U.length);
const foeFams = (E, k) => { const t = teamOfFam(k, E); return E.fams.filter((x) => teamOfFam(x, E) && teamOfFam(x, E) !== t); };
const rosterOf = (E, k) => (E.roster && E.roster[k]) || [];
const npcSigned = (E) => E.fams.reduce((a, k) => a + rosterOf(E, k).length, 0);
const pcSigned = (E) => Object.keys(E.sign || {}).length;
const allSigned = (E) => npcSigned(E) + pcSigned(E);
const topOf = (U) => Math.max(1, ...U.map((u) => u.lv || 1), 1);
const hiCount = (U) => U.filter((u) => (u.lv || 1) >= ML.hiLv).length;

// 隨機拆紅藍：人數盡量接近（ceil/floor）
function splitTeams(fams, rnd) {
  const L = SQ().shuf(fams.slice(), rnd || Math.random);
  const n = Math.ceil(L.length / 2);
  return { red: L.slice(0, n), blue: L.slice(n) };
}

// 受邀：全部夠格的眷族（玩家家優先保證在內）；不再抽 4～6
function pickFams() {
  const A = X(), WD = require('./worlddata');
  const pcN = (k) => A.chars().filter((c) => A.wdOf(c).god === k).length;
  const ok = (k) => k !== 'thanatos' && fit(k).length + pcN(k) >= ML.minU;
  const pcF = [...new Set(A.chars().map((c) => A.wdOf(c).god).filter(Boolean))].filter(ok);
  const rest = Object.keys(WD.FAMS).filter((k) => ok(k) && !pcF.includes(k));
  const L = [...pcF, ...rest];
  return L.length >= ML.pMin ? L : (L.length >= 3 ? L : null);
}

// 各家 NPC 代表自動報名：高階優先、有上限；不是全家硬上
function pickNpcReps(k, rnd) {
  rnd = rnd || Math.random;
  const pool = fit(k);
  if (!pool.length) return [];
  const pick = new Map();
  const byLv = pool.slice().sort((a, b) => (b.lv || 1) - (a.lv || 1) || ((b.cmd ? 1 : 0) - (a.cmd ? 1 : 0)));
  for (let i = 0; i < Math.min(ML.hiKeep, byLv.length); i++) pick.set(byLv[i].id, byLv[i]);
  const cm = pool.find((u) => u.cmd);
  if (cm) pick.set(cm.id, cm);
  const rest = SQ().shuf(pool.filter((u) => !pick.has(u.id)), rnd);
  const want = Math.min(ML.perFam, pool.length);
  const floor = Math.min(ML.minRep, want);
  for (const u of rest) {
    if (pick.size >= want) break;
    if (pick.size < floor || rnd() < ML.npcRate) pick.set(u.id, u);
  }
  return [...pick.values()];
}

// 預告時就抽好各家報名代表；超過 fieldMax 時從最大家開始削（高階先留）
function rollRoster(E, rnd) {
  rnd = rnd || X().rnd;
  E.roster = {};
  for (const k of E.fams) E.roster[k] = pickNpcReps(k, rnd);
  let tot = npcSigned(E);
  if (tot <= ML.fieldMax) return E.roster;
  const order = E.fams.slice().sort((a, b) => rosterOf(E, b).length - rosterOf(E, a).length);
  while (tot > ML.fieldMax) {
    let cut = false;
    for (const k of order) {
      const U = E.roster[k];
      if (U.length <= ML.minRep) continue;
      // 削掉等級最低的（高階留下）
      U.sort((a, b) => (a.lv || 1) - (b.lv || 1) || ((a.cmd ? 1 : 0) - (b.cmd ? 1 : 0)));
      const drop = U.find((u) => !u.cmd) || U[0];
      E.roster[k] = U.filter((u) => u.id !== drop.id);
      tot--; cut = true;
      if (tot <= ML.fieldMax) break;
    }
    if (!cut) break;
  }
  return E.roster;
}

function announce() {
  const A = X(), s = S(), fams = pickFams(); if (!fams) return null;
  const { red, blue } = splitTeams(fams, A.rnd);
  const E = { id: ++s.seq, fams, red, blue, st: 'ann', at: A.W.sec + A.DAY * ML.ann, sign: {}, pcs: {}, beat: [], wait: 0, roster: {} };
  rollRoster(E, A.rnd);
  s.cur = E;
  const rn = red.map((k) => A.famN(k)).join('、'), bn = blue.map((k) => A.famN(k)).join('、');
  const hi = E.fams.reduce((a, k) => a + hiCount(rosterOf(E, k)), 0);
  A.addNews(`【大亂戰】全城 ${fams.length} 個眷族受邀：紅方（${rn}）對藍方（${bn}）。只有報名的人上場（各家派代表）；已有 ${npcSigned(E)} 位家人報名${hi ? `，其中 Lv.${ML.hiLv} 以上 ${hi} 人` : ''}。半天後古戰場集合。贏的一方每人祝福石 ${ML.blessWin} 顆。`, 'war', true);
  for (const c of A.chars()) if (fams.includes(A.wdOf(c).god)) {
    const t = teamOfFam(A.wdOf(c).god, E);
    A.inbox(c, `【大亂戰】全城眷族同場：${A.famN(A.wdOf(c).god)}編進${TEAM_N[t]}，對手${t === 'red' ? bn : rn}。這不是全員強制——想打的人自己報名；各家也派了代表（含高階）。報名告示在巴別塔廣場。贏了每人祝福石 ${ML.blessWin} 顆。`, 'danger ev');
  }
  return E;
}
function open(E) {
  const A = X(); E.st = 'gather'; E.at = A.W.sec + A.HOUR * ML.gather; E.ready = {};
  if (!E.roster) rollRoster(E, A.rnd);
  const sides = E.fams.map((k) => { const cm = CMD().commander(k); return { k, units: rosterOf(E, k).slice(), cmd: cm ? CMD().cmdOf(cm) : 0, team: teamOfFam(k, E) }; });
  const P = SQ().royalPlan(sides, A.rnd);
  E.plan = Object.fromEntries(E.fams.map((k) => [k, { strat: P[k].strat, lanes: P[k].lanes, units: sides.find((x) => x.k === k).units, cmd: sides.find((x) => x.k === k).cmd, team: teamOfFam(k, E) }]));
  A.addNews(`【大亂戰】紅方（${E.red.map((k) => A.famN(k)).join('、')}）與藍方（${E.blue.map((k) => A.famN(k)).join('、')}）開始在古戰場外集合——報名 ${allSigned(E)} 人（家人代表 ${npcSigned(E)}＋冒險者 ${pcSigned(E)}）。`, 'war');
  A.W.ver++;
  mlGatherNotify(E);
  for (const c of A.chars()) arrive(c);
  checkGo(E);
}
// 集合開始：已報名在地城仍立刻日誌催回；未報名的受邀／客將補 inbox，地城錯過回地面再結一句（只敘事）
function mlGatherNotify(E) {
  const A = X(), mins = Math.round(ML.gather * A.HOUR / 60);
  for (const c of A.chars()) {
    const k = famOf(c, E); if (!k) continue;
    const t = teamOfFam(k, E), signed = !!E.sign[c.id], town = !!(c.loc && c.loc.town);
    if (!town && signed) {
      H.api.log(c, 'danger ev', `【大亂戰】集合了！${TEAM_N[t]}・${A.famN(k)}在古戰場外等你——約 ${mins} 分鐘內回到地面報到，沒趕上的不能上場。`);
      continue;
    }
    if (!signed) {
      A.inbox(c, `【大亂戰】集合開始了！${TEAM_N[t]}・${A.famN(k)}在古戰場外。還沒報名的到巴別塔廣場看告示。`, 'danger ev');
      if (!town) c.mlGatherEcho = { day: A.clock().day, id: E.id, team: TEAM_N[t], fam: A.famN(k) };
    }
  }
}
function mlGatherEcho(c) {
  const e = c.mlGatherEcho; if (!e || !c.loc || !c.loc.town) return;
  const A = X();
  if (A.clock().day > (e.day || 0) + 1) { c.mlGatherEcho = null; return; }
  const E = S().cur;
  if (E && E.id === e.id && (E.st === 'on' || E.st === 'done')) { c.mlGatherEcho = null; return; }
  c.mlGatherEcho = null;
  H.api.log(c, 'sys', `【大亂戰】巴別塔廣場還貼著報名告示。「${e.team}・${e.fam}已經在古戰場外集合了。」`);
}
function arrive(c) {
  const A = X(), E = S().cur; if (!E || E.st !== 'gather' || !E.sign[c.id] || E.ready[c.id]) return;
  if (!c.loc || !c.loc.town || c.trip || M().wx(c).arena) return;
  E.ready[c.id] = 1; A.W.ver++;
  const k = famOf(c, E), cm = CMD().commander(k), wait = Object.keys(E.sign).filter((id) => !E.ready[id]).length;
  H.api.log(c, 'ev', `你趕到了古戰場外的集合地點（${TEAM_N[teamOfFam(k, E)]}）。${cm ? cm.n : A.godN(k)}：「${wait ? `來了就好。還在等 ${wait} 個人。` : '人到齊了。'}」`);
  checkGo(E);
}
function checkGo(E) { if (E.st === 'gather' && Object.keys(E.sign).every((id) => E.ready[id])) march(E); }
const LIVE_MS = { duel: 1400, field: 900 };
function openLive(E, pcs) {
  const A = X();
  const sides = E.fams.map((k) => {
    const pl = E.plan[k], units = pl.units.map((u) => ({ ...u })), lanes = { ...pl.lanes };
    for (const c of pcs) {
      if (famOf(c, E) !== k) continue;
      const lane = myLane(E, k), u = M().pcUnit(c);
      units.push(u); lanes[u.id] = lane;
    }
    const cm = CMD().commander(k);
    return { k, n: A.famN(k), team: teamOfFam(k, E), units, cmd: pl.cmd, lead: cm && units.some((u) => u.id === cm.id) ? cm.n : (cm && cm.n), strat: pl.strat, lanes };
  });
  const R = SQ().openRoyal({ sides, rnd: A.rnd, pre: ['號角響起——全城眷族的報名者在古戰場分成紅藍兩軍交鋒。同色是隊友；衝著你來的人要你親手解決。'] });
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
function march(E) {
  const A = X(); E.st = 'on'; E.at = A.W.sec + A.HOUR * ML.fight; A.W.ver++;
  const here = (o) => o && o.loc && o.loc.town && !o.trip && !M().wx(o).arena;
  for (const id of Object.keys(E.ready)) { const o = A.chars().find((x) => x.id === id); if (!here(o)) { delete E.ready[id]; if (o) H.api.log(o, 'danger ev', '【大亂戰】隊伍出發的時候你不在集合地點。'); } }
  const go_ = Object.keys(E.ready).map((id) => A.chars().find((o) => o.id === id)).filter(Boolean);
  for (const id of Object.keys(E.sign)) if (!E.ready[id]) { const o = A.chars().find((x) => x.id === id); if (o) H.api.log(o, 'danger ev', `【大亂戰】你沒趕上集合，${A.famN(famOf(o, E))}的隊伍已經出發了。`); delete E.sign[id]; }
  A.addNews(`【大亂戰】號角響起，紅方與藍方走進了古戰場（報名 ${npcSigned(E) + go_.length} 人上場）。`, 'war');
  openLive(E, go_);
  for (const c of go_) {
    const k = famOf(c, E), cm = CMD().commander(k);
    H.api.log(c, 'ev', `${cm ? cm.n : A.godN(k)}：「人齊了——跟我走！」（${TEAM_N[teamOfFam(k, E)]}）`);
    const e = go(c); if (e) H.api.log(c, 'sys', e);
  }
}
// 派到自己人對上對面最吃緊的那一路
function myLane(E, k) {
  const cnt = (kk, i) => Object.values(E.plan[kk].lanes).filter((l) => l === i).length;
  const foes = foeFams(E, k);
  let best = 1, worst = 1e9;
  for (let i = 0; i < 3; i++) { const mine = cnt(k, i), foe = foes.reduce((a, x) => a + cnt(x, i), 0), r = (mine + 1) / (foe + 1); if (r < worst - 1e-9) { worst = r; best = i; } }
  return best;
}
function foesFor(E, c, lane) {
  const A = X(), k = famOf(c, E), lv = c.lv || 1, beat = new Set(E.beat);
  const L = [];
  for (const kk of foeFams(E, k)) for (const u of E.plan[kk].units) if (E.plan[kk].lanes[u.id] === lane && !beat.has(u.id)) L.push({ ...u, fam: kk, P: SQ().pw(u.lv, u.tier) });
  if (!L.length) for (const kk of foeFams(E, k)) for (const u of E.plan[kk].units) if (!beat.has(u.id)) L.push({ ...u, fam: kk, P: SQ().pw(u.lv, u.tier) });
  if (!L.length) return [];
  L.sort((a, b) => b.P - a.P);
  // 帶頭：優先挑「夠刺激但還打得過」的高階（含 Lv.6）；其餘最多高一級
  const head = L.find((u) => (u.lv || 1) <= lv + ML.lvUp) || L[L.length - 1];
  const rest = L.filter((u) => u !== head && (u.lv || 1) <= lv + 1).slice(0, 3).reverse();
  return [...rest, head].map((u, i, a) => ({ n: `${u.n}（${A.famN(u.fam)}）`, lv: u.lv || 1, tier: u.tier || 0, mult: 1, id: u.id, fam: u.fam, cap: i === a.length - 1 }));
}
function go(c) {
  const A = X(), E = S().cur;
  if (!E || E.st !== 'on') return '現在沒有在打的大亂戰。';
  const k = famOf(c, E); if (!k) return '你的眷族不在這場大亂戰的名單上。';
  if (E.pcs[c.id]) return '你這一場已經上過場了。';
  const lane = myLane(E, k), list = foesFor(E, c, lane);
  if (!list.length) return '戰場上已經沒有對手了。';
  if (!E.live) openLive(E, [c]);
  const head = list[list.length - 1];
  const meId = 'pc:' + H.api.pubId(c);
  const holdIds = [meId, ...list.map((e) => e.id)];
  SQ().setHold(E.live.R, holdIds, true);
  E.live.duels[c.id] = { meId, ids: list.map((e) => e.id), lane };
  E.live.phase = 'duel';
  const e = M().arenaStart(c, 'war', { ml: E.id, fam: head.fam, list, laneN: LANES[lane] }); if (e) return e;
  E.pcs[c.id] = { n: c.name, k, team: teamOfFam(k, E), lane, st: 'in', beat: 0, guest: k !== A.wdOf(c).god ? 1 : 0 }; delete E.sign[c.id];
  const cm = CMD().commander(k);
  H.api.log(c, 'ev', `${cm ? cm.n : A.godN(k)}：「${LANES[lane]}快撐不住了——你去。」`);
  H.api.log(c, 'danger ev', `衝著你來的有 ${list.length} 個人（對面${TEAM_N[teamOfFam(k, E) === 'red' ? 'blue' : 'red']}），帶頭的是 ${head.n}（Lv.${head.lv}）。`);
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
  H.api.log(c, won ? 'feat' : 'danger', won ? `你守住了${LANES[P.lane]}，打倒了衝過來的 ${n} 個人。戰場上的廝殺還在繼續。` : n ? `你在${LANES[P.lane]}打倒了 ${n} 個人，最後還是倒下了。` : `你在${LANES[P.lane]}一照面就倒下了。`);
});
function applyResult(E, r) {
  const A = X();
  E.st = 'done'; E.res = r;
  const winTeam = r.winTeam || (r.rank[0] && teamOfFam(r.rank[0], E));
  for (const k of E.fams) if (teamOfFam(k, E) === winTeam) M().famPts(k, ML.ptsWin);
  for (const u of r.units) if (u.down && !u.pc) { const n = M().npcById(u.id); if (n && n.st !== 'dead' && n.st !== 'exp' && n.st !== 'party') { n.st = 'hurt'; n.rest = ML.hurt[0] + Math.floor(A.rnd() * ML.hurt[1]); } }
  for (const [id, P] of Object.entries(E.pcs)) {
    const o = A.chars().find((x) => x.id === id); if (!o) continue;
    const won = teamOfFam(P.k, E) === winTeam;
    const pay = Math.round((won ? ML.payWin : ML.payLose) * (o.lv || 1));
    o.money = (o.money || 0) + pay;
    if (won) { o.ws = o.ws || {}; o.ws.bless = (o.ws.bless || 0) + ML.blessWin; o.invVer = (o.invVer || 0) + 1; }
    const up = r.hl.filter((h) => h.k === 'up' && h.u === 'pc:' + H.api.pubId(id)).length;
    if (up) H.api.addExc(o, Math.min(3, up), '在大亂戰的陣裡打倒了高等級的對手');
    if (P.guest && A.addRep) A.addRep(o, P.k, ML.guestAff);
    const tn = TEAM_N[teamOfFam(P.k, E)] || '';
    H.api.log(o, won ? 'feat' : 'loot', `【大亂戰】${tn}${P.guest ? `（助陣${A.famN(P.k)}）` : `・${A.famN(P.k)}`}${won ? '獲勝' : '敗北'}。賞金 ₣${A.fmt(pay)}${won ? `、祝福石 ${ML.blessWin} 顆` : ''}。${P.guest ? `${A.godN(P.k)}：「謝啦，客將。」` : ''}`);
  }
  const un = (id) => r.units.find((u) => u.id === id) || {};
  const H1 = r.hl.find((h) => h.k === 'up' && h.gap >= 2) || r.hl.find((h) => h.k === '1vN') || r.hl.find((h) => h.k === 'cmdDown');
  const wn = TEAM_N[winTeam] || winTeam || '？';
  A.addNews(`【大亂戰】${wn}獲勝（${(winTeam === 'red' ? E.red : E.blue).map((k) => A.famN(k)).join('、')}）。${r.mvp ? `最亮眼的是${r.mvp.n}（打倒 ${r.mvp.kills} 人）。` : ''}上場的勝者各得祝福石 ${ML.blessWin} 顆。`, 'war', true);
  if (H1) A.addNews(H1.k === 'up' ? `【大亂戰】Lv.${un(H1.u).lv} 的${un(H1.u).n}打倒了 Lv.${un(H1.t).lv} 的${un(H1.t).n}！` : H1.k === '1vN' ? `【大亂戰】${un(H1.u).n}一個人擋住了 ${H1.n} 個人。` : `【大亂戰】${un(H1.u).n}殺進敵陣，打倒了指揮官${un(H1.t).n}。`, 'war');
  const hot = r.log.filter((l) => l.c === 'hot' || l.c === 'cmd').slice(0, 12).map((l) => l.s);
  for (const c of A.chars()) {
    const k = famOf(c, E); if (!k) continue;
    const won = teamOfFam(k, E) === winTeam;
    A.inbox(c, `【大亂戰・${TEAM_N[teamOfFam(k, E)]}${won ? '勝' : '負'}】\n${hot.join('\n')}`, 'ev');
  }
  S().last = { id: E.id, day: A.clock().day, echo: 1, rank: r.rank, winTeam, red: E.red.slice(), blue: E.blue.slice(), hot, mvp: r.mvp, pcs: E.pcs, scene: r.scene, names: Object.fromEntries(E.fams.map((k) => [k, A.famN(k)])) };
  S().cur = null; S().next = A.clock().day + ML.every; A.W.ver++;
  for (const c of A.chars()) if (c.loc && c.loc.town) mlEcho(c);
  return r;
}
// 落幕後第一次回地面：古戰場／廣場一句（上場過／路過；贏輸不同）
function mlEcho(c) {
  const L = S().last; if (!L || !L.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (X().clock().day - (L.day || 0) > 1) return;
  if (c.mlEchoId === L.id) return;
  c.mlEchoId = L.id;
  const P = L.pcs && L.pcs[c.id], did = !!P, won = did && P.team === L.winTeam;
  const wn = TEAM_N[L.winTeam] || '';
  H.api.log(c, 'sys', did
    ? (won ? `【大亂戰】古戰場的煙散了。有人朝你喊：「${wn}贏了！你那一路，守得漂亮。」` : `【大亂戰】古戰場收兵了。同陣營的人拍拍你的肩：「下次再來。」`)
    : `【大亂戰】城外還飄著煙。廣場上有人在傳：${wn}贏了。`);
}
function resolve(E) {
  if (E.live && E.live.R && !E.live.done) return finishLive(E);
  const A = X(), beat = new Set(E.beat);
  const sides = E.fams.map((k) => {
    const pl = E.plan[k], units = pl.units.filter((u) => !beat.has(u.id)), lanes = { ...pl.lanes };
    for (const [id, P] of Object.entries(E.pcs)) if (P.k === k && P.st === 'won') { const o = A.chars().find((x) => x.id === id); if (o) { const u = M().pcUnit(o); units.push(u); lanes[u.id] = P.lane; } }
    const cm = CMD().commander(k);
    return { k, n: A.famN(k), team: teamOfFam(k, E), units, cmd: pl.cmd, lead: cm && units.some((u) => u.id === cm.id) ? cm.n : null, strat: pl.strat, lanes };
  });
  const pre = Object.values(E.pcs).map((P) => `${P.n}（${TEAM_N[P.team] || ''}・${A.famN(P.k)}）在${LANES[P.lane]}打倒了 ${P.beat} 個人${P.st === 'won' ? '，守住了那一路' : '，然後倒下了'}。`);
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
H.on('town', (c) => { mlGatherEcho(c); arrive(c); mlEcho(c); });
function sign(c) {
  const A = X(), E = S().cur, g = A.wdOf(c).god;
  if (!E || E.st === 'done') return '現在沒有大亂戰。';
  if (!g) return '要先加入眷族。';
  if (E.pcs[c.id]) return '你這一場已經上過場了。';
  if (E.st === 'on') return '隊伍已經出發了，這一場趕不上了。';
  if (E.sign[c.id] && E.ready && E.ready[c.id]) return '你已經在集合地點了。';
  if (E.sign[c.id]) { delete E.sign[c.id]; if (E.guest) delete E.guest[c.id]; H.api.log(c, 'sys', '你取消了大亂戰的報名。'); A.wdOf(c).ver++; return null; }
  let k = g;
  if (!E.fams.includes(g)) {
    const h = hostFor(c, E); if (!h) return '參戰的眷族裡，沒有跟你有交情、願意讓你助陣的。';
    k = h.k; E.guest = E.guest || {}; E.guest[c.id] = k;
  }
  E.sign[c.id] = true;
  const tn = TEAM_N[teamOfFam(k, E)];
  H.api.log(c, 'sys', k === g ? `你跟${A.godN(k)}說了：「大亂戰，我上。」（${tn}）集合時間內要回到地面報到。` : `你去找了${A.famN(k)}：「這一場，讓我以客將的身分幫你們。」（${tn}）${A.godN(k)}笑著點頭。`);
  arrive(c);
  A.wdOf(c).ver++; return null;
}
H.on('command', (c, m) => (m.a === 'ml_sign' ? sign(c) : undefined));
function light(c) {
  const E = S().cur; if (!E || E.st === 'done') return null;
  const A = X(), own = A.wdOf(c).god, inL = E.fams.includes(own), g = (E.guest || {})[c.id], h = !inL && !g ? hostFor(c, E) : null;
  const P = E.pcs[c.id];
  const rd = E.ready || {};
  const live = !!(E.live && E.live.R && !E.live.done);
  const k = famOf(c, E) || (h && h.k);
  const npcN = npcSigned(E), hi = E.fams.reduce((a, kk) => a + hiCount(rosterOf(E, kk)), 0);
  return { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), sign: !!E.sign[c.id], ready: !!rd[c.id], readyN: Object.keys(rd).length, signN: Object.keys(E.sign).length, npcN, allN: npcN + Object.keys(E.sign).length, hi, went: P ? P.st : null, can: inL || !!g || !!h, host: g ? A.famN(g) : h ? A.famN(h.k) : null, n: E.fams.length, live, team: k ? TEAM_N[teamOfFam(k, E)] : null, redN: (E.red || []).length, blueN: (E.blue || []).length };
}
const sideOfLast = (c, L) => { const P = (L.pcs || {})[c.id]; if (P) return P.k; const g = X().wdOf(c).god; return (L.rank || []).includes(g) ? g : null; };
function view(c) {
  const A = X(), s = S(), E = s.cur;
  const k = E ? famOf(c, E) || A.wdOf(c).god : A.wdOf(c).god, own = A.wdOf(c).god;
  const o = {};
  if (E) {
    const npcN = npcSigned(E), hi = E.fams.reduce((a, kk) => a + hiCount(rosterOf(E, kk)), 0);
    o.cur = { st: E.st, left: Math.max(0, Math.round((E.at - A.W.sec) / 60)), in: E.fams.includes(own) || !!famOf(c, E), host: !E.fams.includes(own) ? (E.guest && E.guest[c.id] ? A.famN(E.guest[c.id]) : (hostFor(c, E) ? A.famN(hostFor(c, E).k) : null)) : null, sign: !!E.sign[c.id], ready: !!(E.ready || {})[c.id], readyN: Object.keys(E.ready || {}).length, signN: Object.keys(E.sign).length, npcN, allN: npcN + Object.keys(E.sign).length, hi,
      me: E.pcs[c.id] ? { st: E.pcs[c.id].st, beat: E.pcs[c.id].beat, lane: LANES[E.pcs[c.id].lane], team: TEAM_N[E.pcs[c.id].team] } : null,
      live: !!(E.live && E.live.R && !E.live.done),
      team: famOf(c, E) ? TEAM_N[teamOf(c, E)] : null,
      red: E.red.map((kk) => A.famN(kk)), blue: E.blue.map((kk) => A.famN(kk)),
      fams: E.fams.map((kk) => {
        const U = E.plan ? E.plan[kk].units : rosterOf(E, kk);
        const pool = fit(kk).length;
        return { n: A.famN(kk), cnt: U.length, pool, avg: Math.round(avgLv(U) * 10) / 10, top: topOf(U), hi: hiCount(U), me: kk === k, team: TEAM_N[teamOfFam(kk, E)] };
      }),
      ppl: Object.values(E.pcs).map((P) => ({ n: P.n, st: P.st, beat: P.beat, team: TEAM_N[P.team] })) };
  } else if (s.next != null) o.next = Math.max(0, s.next - A.clock().day);
  if (s.last) {
    const win = s.last.winTeam;
    o.last = { id: s.last.id, scene: s.last.scene || null, names: s.last.names || {}, mine: sideOfLast(c, s.last), day: s.last.day,
      winTeam: win ? TEAM_N[win] : null, red: (s.last.red || []).map((kk) => A.famN(kk)), blue: (s.last.blue || []).map((kk) => A.famN(kk)),
      rank: s.last.rank.map((kk) => ({ n: A.famN(kk), me: kk === k, team: TEAM_N[teamOfFam(kk, { red: s.last.red || [], blue: s.last.blue || [] })] })),
      mvp: s.last.mvp && s.last.mvp.n, hot: s.last.hot.slice(-5) };
  }
  return o;
}
H.on('worldView', (c) => ({ melee: view(c) }));

function liveFrame(c) {
  const E = S().cur; if (!E || !E.live || !E.live.R || E.live.done) return null;
  tickLive();
  if (!E.live || E.live.done) return null;
  const mine = famOf(c, E) || X().wdOf(c).god;
  const meId = (E.live.duels[c.id] && E.live.duels[c.id].meId) || (E.pcs[c.id] ? 'pc:' + H.api.pubId(c) : null);
  const F = SQ().liveRoyalFrame(E.live.R, meId, mine);
  if (F) { F.phase = E.live.phase; F.ruleN = '大亂戰・紅藍'; F.teamN = TEAM_N; }
  return F;
}
module.exports = { light, ML, S, pickFams, splitTeams, teamOfFam, announce, open, march, arrive, go, sign, resolve, view, myLane, foesFor, tickLive, liveFrame, openLive, finishLive, sideOf, famOf, mlEcho, applyResult, pickNpcReps, rollRoster, rosterOf, npcSigned, allSigned, mlGatherNotify, mlGatherEcho };
