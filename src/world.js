// 歐拉麗・文字掛機版（fun 分支）：系統 A「活的世界」
// 眾神與眷族、NPC 冒險者的世界模擬、世界日曆（神會、怪物祭、遠征、戰爭遊戲、公會懸賞）、聲望、市場、玩家眷族的本部
// 全部透過 hooks.js 接進引擎（見 ARCH.md 第 3、6 節）。模擬器（sim.js）沒有 worldLoad/worldTick，會在記憶體裡懶惰地建一個世界。
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('./hooks');
const D = require('./data');
const I = require('./items');
const WD = require('./worlddata');
const Instant = require('./instant');
const A = H.api;

// ---------------- 常數 ----------------
const DAY = 1800, HOUR = 75;      // 1 世界日 = 現實 30 分鐘；1 世界小時 = 75 秒
const TICK = 0.5;
const NPC_MIN = 46;               // 活著的 NPC 少於這個數，公會就會登錄新人
// 2026-12-07：跟玩家一樣放慢（原本 200/420/800/1500/3000）；12-08 W1：Lv2 以後再除以玩家的等級倍率（Lv2 ÷0.8、Lv3 ÷0.7……）
// 2026-12-09 使用者：中高級的 NPC 幾乎看不出在長（Lv3→4 現實約 5 天、Lv4→5 約 18 天、Lv5→6 約 45 天）→ 改成約 2.5／6／12 天。只動 NPC 世界，不動玩家
// 2026-12-11：開 Lv6→7（NEED0[6]=7200→實際 18000）；Lv5／6 偉業 soft-cap＝need−100，卡滿約 7 世界日後「突破」再升（對齊玩家預留 100）
const NPC_NEED0 = { 1: 400, 2: 840, 3: 1200, 4: 2600, 5: 4300, 6: 7200 };
const NPC_NEED_OLD0 = { 3: 3200, 4: 9000, 5: 18000 }; // 舊存檔的 NPC 偉業照比例換算（不然一換門檻，全城一起升級）
const NPC_NEED = Object.fromEntries(Object.entries(NPC_NEED0).map(([lv, v]) => [lv, +lv <= 1 ? v : Math.round(v / Math.max(.1, 1 - .1 * lv))]));
const NPC_SOFT_GAP = 100;
const NPC_SOFT_LV = new Set([5, 6]); // 升到 6／7 前預留最後 100
const NPC_GATE_DAYS = 7;
const npcTier = (n) => require('./fun').tierOf(Math.min(1, (n.exc || 0) / (NPC_NEED[n.lv] || 3000)));
const npcNeedOf = (n) => NPC_NEED[n.lv] || Infinity;
const npcGateOk = (n) => !!(n.gateOk && n.gateOk[n.lv]);
function npcExcCap(n) {
  const need = npcNeedOf(n);
  if (!(need < Infinity)) return Infinity;
  if (NPC_SOFT_LV.has(n.lv || 1) && !npcGateOk(n)) return Math.max(0, need - NPC_SOFT_GAP);
  return need;
}
function clampNpcExc(n) {
  const cap = npcExcCap(n);
  if (cap < Infinity && (n.exc || 0) > cap) n.exc = Math.round(cap * 100) / 100;
  return n.exc || 0;
}
// 卡在 soft-cap：世界日數夠了就視為通過隱藏關，補滿偉業讓 npcLevel 升上去
function npcGateTick(n) {
  if (!NPC_SOFT_LV.has(n.lv || 1) || npcGateOk(n)) return false;
  const need = npcNeedOf(n); if (!(need < Infinity)) return false;
  const soft = need - NPC_SOFT_GAP;
  if ((n.exc || 0) < soft) { n.gateDay = 0; return false; }
  clampNpcExc(n);
  if (!n.gateDay) n.gateDay = clock().day + NPC_GATE_DAYS;
  if (clock().day < n.gateDay) return false;
  n.gateOk = n.gateOk || {}; n.gateOk[n.lv] = 1; n.exc = need; n.gateDay = 0;
  return true;
}
const NPC_RANGE = { 1: [1, 7], 2: [5, 15], 3: [12, 25], 4: [20, 38], 5: [30, 50], 6: [40, 58], 7: [50, 65] };
const BIG = new Set(Object.keys(WD.FAMS).filter((k) => WD.FAMS[k].big));
const FACIL = ['storage', 'pharmacy', 'forge', 'training', 'guest', 'kitchen'];
// 迪安凱特的高等回復藥（2026-12-08 使用者決定收緊經濟：誰都買得到，但很貴）：成員 ₣1200、熟客（聲望 40）₣2400、其他人 ₣6000
const HIPOT_P = { m: 1200, f: 2400, o: 6000 };
const hipotPrice = (c) => wdOf(c).god === 'dian' ? HIPOT_P.m : repOf(c, 'dian') >= 40 ? HIPOT_P.f : HIPOT_P.o;
// 本部＋設施的總等級、達到的里程碑（WD.HOME_MS）
const homeTotal = (s) => Object.keys(WD.HOME).reduce((a, k) => a + ((s && s.home && s.home[k]) || 0), 0);
const homeMs = (s) => WD.HOME_MS.filter((m) => homeTotal(s) >= m.at);
const hasMs = (s, at) => homeTotal(s) >= at;
// V2 設施維護費（使用者 12-08）：每個世界日，每項設施收「蓋到現在花的錢」的 1%——越高級越貴。從眷族資金扣，
// 不夠就記成欠款（s.due）；欠著的時候藥房、鍛冶場的每日配給停下來（設施不降級）。只有真人在的小眷族要付（大眷族的帳團長管）。
const UPKEEP = { k: .01 };
const TAX_R = { I: 0, H: 0, G: 0, F: .03, E: .03, D: .05, C: .05, B: .08, A: .08, S: .08, SS: .08 };
const upOf = (k, lv) => Math.round(WD.HOME[k].cost.slice(0, lv).reduce((a, b) => a + b, 0) * UPKEEP.k);
const upkeepOf = (s) => Object.keys(WD.HOME).map((k) => ({ k, n: WD.HOME[k].n, lv: (s.home && s.home[k]) || 0, v: upOf(k, (s.home && s.home[k]) || 0) })).filter((x) => x.lv);
function payUpkeep(k, day) {
  const s = famState(k), L = upkeepOf(s), v = L.reduce((a, x) => a + x.v, 0) + (s.due || 0);
  if (!v) { s.upLast = { d: day, v: 0, paid: 0, due: 0 }; return; }
  const paid = Math.min(s.fund, v); s.fund -= paid; const was = s.due || 0; s.due = v - paid;
  s.upLast = { d: day, v: v - was, paid, due: s.due };
  if (s.due > 0 && !was) {
    for (const c of pcMembers(k)) {
      inbox(c, `【${famN(k)}】眷族資金付不出設施的維護費，欠了 ₣${fmt(s.due)}。藥房和鍛冶場的人說，錢沒到之前先不做配給了。`, 'danger ev');
      // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
      if (!(c.loc && c.loc.town)) c.dueEcho = { day: clock().day, fam: famN(k), due: s.due };
    }
  } else if (!s.due && was) for (const c of pcMembers(k)) A.log(c, 'sys', `【${famN(k)}】欠的維護費付清了，藥房和鍛冶場又開工了。`);
}
// 維護欠費：第一次回地面本部／公會一句（只敘事；inbox 已發過；欠款／停配給不變）
function dueEcho(c) {
  const e = c.dueEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.dueEcho = null; return; }
  c.dueEcho = null;
  A.log(c, 'sys', `【${e.fam}】本部門口的藥草乾了、鍛冶爐也冷著。有人低聲說：「維護費欠了 ₣${fmt(e.due)}……錢到之前先停工。」`);
}
// 神會日公會收週稅（只動眷族資金；inbox；地城錯過的人回地面再結一句）
function taxTake(k, day) {
  if (BIG.has(k)) return;
  const s = famState(k), pcs = pcMembers(k); if (!s || !pcs.length) return;
  const rk = rankOf(s.pts, k), r = TAX_R[rk] * (hasMs(s, 20) ? .5 : 1), tax = Math.floor(s.fund * r);
  s.taxLast = { d: day, v: Math.max(0, tax), r };
  if (!(tax > 0)) return;
  s.fund -= tax;
  for (const c of pcs) {
    inbox(c, `公會向${famN(k)}收了這週的稅 ₣${fmt(tax)}（眷族等級 ${rk}）。`);
    if (!(c.loc && c.loc.town)) c.taxEcho = { day, fam: famN(k), tax, rk };
  }
}
// 週稅：第一次回地面公會櫃檯一句（只敘事；稅已從眷族資金扣過）
function taxEcho(c) {
  const e = c.taxEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.taxEcho = null; return; }
  c.taxEcho = null;
  A.log(c, 'sys', `【公會稅】公會櫃檯有人翻著帳本：「${e.fam}這週的稅 ₣${fmt(e.tax)}……${e.rk} 級眷族，照章收了。」`);
}
const donateCap = (k) => { const s = famState(k), e = (s.ledger || []).slice(-1)[0]; return WD.DONATE.base + Math.round(WD.DONATE.k * (e ? (e.dun || 0) + (e.work || 0) : 0)); };
const donateLeft = (k) => { const s = famState(k), used = s.don && s.don.d === clock().day ? s.don.v : 0; return Math.max(0, donateCap(k) - used); };
// 家人交回眷族的錢（打工、狩獵）×3：眷族的錢主要靠家人一起賺（2026-12-07 使用者）
const FAM_INC = 3;
const msIncK = (s) => 1 + (hasMs(s, 5) ? .05 : 0) + (hasMs(s, 15) ? .05 : 0);
const TITHE = .5;                 // 自由狩獵的家人把收入的一半交給眷族
const GOL_F = 17;                 // 歌利亞（樓層主）在 B17；活著的時候 B18 以下過不去
// 跟其他模組的約定（ARCH2.md 第 1 節）：P 提供 inParty 和 boss，可能還沒載入，一律先檢查
const inParty = (id) => { try { return typeof A.inParty === 'function' && !!A.inParty(id); } catch (e) { return false; } };
const bossApi = () => (A.boss && typeof A.boss.alive === 'function' ? A.boss : null);
const golAlive = () => { const b = bossApi(); try { return !!(b && b.alive(GOL_F)); } catch (e) { return false; } };
// 用 id 做出固定的亂數（不吃 rnd()，同一個 NPC 每次算出來都一樣）
const hashK = (str) => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
const HARD = /甲|鱗|牙|角|爪|殼|皮/;

const rnd = () => A.rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));
const r1 = (x) => Math.round(x * 10) / 10;
const CONV_DAYS = 30; // 改宗之後要等的世界日（12-09 使用者：原本 3 天 → 30 天，眷族的通用規則）
const famN = (k) => (WD.FAMS[k] ? WD.FAMS[k].n : '無所屬');
const godN = (k) => (WD.FAMS[k] ? WD.FAMS[k].god : '');

// ---------------- 執行時加進資料：地面的特殊區域（怪物祭會場、鬥技場）、敵對冒險者 ----------------
// 這些怪物都是 fixed（不吃樓層倍率），出現後由 world.js 依玩家的程度重新調整數值
Object.assign(D.MON, {
  // 占位血：外面會 scaleFoe；主解是 defer 開場，這裡只當雙重保險
  w_foe: { n: '冒險者', lv: 1, hp: 1e12, atk: 9, def: 2, spd: 50, dex: 60, val: 0, fixed: 1 },
  w_ph1: { n: '逃走的銀背猩猩', lv: 1, hp: 1e12, atk: 6.5, def: 1, spd: 40, dex: 50, val: 0, fixed: 1 },
  w_ph2: { n: '逃走的洞窟蜥蜴', lv: 1, hp: 1e12, atk: 6.5, def: 1, spd: 40, dex: 50, val: 0, fixed: 1 },
  w_ph3: { n: '暴走的一角兔', lv: 1, hp: 1e12, atk: 6.5, def: 1, spd: 70, dex: 50, val: 0, fixed: 1 },
  w_ph4: { n: '迷路的狗頭人', lv: 1, hp: 1e12, atk: 6.5, def: 1, spd: 50, dex: 50, val: 0, fixed: 1 },
});
const PH_MUL = { w_ph1: [2, 1.2], w_ph2: [1.2, 1], w_ph3: [.9, 1], w_ph4: [.8, .8] };
D.FLOORS[0] = { n: '地面', areas: [
  { k: 'philia', n: '東大街（怪物祭）', d: '甘尼許眷族馴養的怪物逃到了街上', mons: ['w_ph1', 'w_ph2', 'w_ph3', 'w_ph4'], cap: 3 },
  { k: 'arena', n: '城外的鬥技場', d: '眾神在看台上看著', mons: ['w_foe'], cap: 1 },
] };
// 稀有怪的原始出現率（地城現象會暫時改它）
const BASE_RARE = {};
for (const [f, F] of Object.entries(D.FLOORS)) F.areas.forEach((a, i) => { if (a.rare) BASE_RARE[f + ':' + i] = a.rare[1]; });
// 素材 → 出現的樓層；樓層 → 素材
const MAT_F = {}, F_MATS = {}, MAT_BASE = {};
for (let f = 1; f <= D.MAX_FLOOR; f++) {
  const ks = new Set(); for (const a of D.FLOORS[f].areas) a.mons.forEach((k) => ks.add(k));
  F_MATS[f] = [];
  for (const k of ks) for (const [n, v] of D.DROPS[k] || []) { if (!(n in MAT_F)) MAT_F[n] = f; F_MATS[f].push(n); MAT_BASE[n] = Math.max(1, Math.round(v * D.VAL_K)); }
}
for (const k of ['papilio', 'dragon', 'mino']) for (const [n, v] of D.DROPS[k] || []) { MAT_BASE[n] = Math.max(1, Math.round(v * D.VAL_K)); if (!(n in MAT_F)) MAT_F[n] = 0; }

// ---------------- 世界狀態 ----------------
let W = null;          // 世界（world.json）
let LIVE = false;      // 伺服器有呼叫 worldLoad
let WORLD = null;      // 伺服器的 world（角色清單）
const XS = new WeakMap(); // 角色的暫存狀態（不存檔）：相遇、決鬥、鬥技場…
const wx = (c) => { let x = XS.get(c); if (!x) { x = { enc: 90 + rnd() * 150, ticks: 0, mast: {}, push: 0 }; XS.set(c, x); } return x; };
const ensure = () => W || (W = freshWorld());
const chars = () => (WORLD ? Object.values(WORLD.chars) : []);

function clock() {
  const s = ensure().sec, day = Math.floor(s / DAY) + 1, h = Math.floor((s % DAY) / HOUR);
  return { day, h, part: h >= 5 && h < 11 ? '晨' : h >= 11 && h < 17 ? '午' : h >= 17 && h < 22 ? '暮' : '夜' };
}
const nextDay = (mod, rem, h) => { const { day, h: hh } = clock(); let d = day; while (d % mod !== rem || (d === day && hh >= h)) d++; return d; };
const realMin = (days) => Math.round(days * DAY / 60);

function freshWorld() {
  const w = { v: 1, sec: 6 * HOUR, seq: 0, ver: 1, npcs: [], news: [], mkt: {}, fam: {}, wars: [], tension: {}, bounties: [], denQ: [], philia: null, anom: null, exp: {}, warSeq: 0, stat: { deaths: 0, rookies: 0, lvups: 0 } };
  W = w;
  normalize(w);
  for (const r of WD.NPCS) w.npcs.push(mkNpc(r));
  for (const n of w.npcs) if (n.fam !== 'thanatos' && rnd() < .45) { n.st = 'dun'; n.f = chooseFloor(n); n.left = 2 + Math.floor(rnd() * 6); }
  for (const m of Object.keys(MAT_BASE)) w.mkt[m] = r1(.9 + rnd() * .2) || 1;
  addNews('迷宮都市歐拉麗的一天開始了。巴別塔的影子落在廣場上，冒險者們一如往常地走進地下城。', 'sys');
  return w;
}
// 舊的或不完整的 world.json：補齊欄位
function normalize(w) {
  for (const k of w.newFams || []) if (WD.NEWFAMS[k] && !WD.FAMS[k]) WD.FAMS[k] = WD.NEWFAMS[k]; // N4：後來成立／移入的眷族
  w.fam = w.fam || {}; w.mkt = w.mkt || {}; w.wars = w.wars || []; w.tension = w.tension || {}; w.bounties = w.bounties || []; for (const b of w.bounties) if (!b.done && !b.v2) bountyRew(b); w.denQ = w.denQ || [];
  // 舊偉業換算到現行 NPC_NEED。早期 needV2 誤用 NPC_NEED0（未乘加速係數），相對進度被壓低，
  // 剛升 Lv.4 的玩家會排到同級最前、前面一名直接變成 Lv.5——needV3 把那次誤差補回來。
  if (!w.needV2) {
    for (const n of w.npcs || []) {
      const o = NPC_NEED_OLD0[n.lv];
      if (o && n.exc > 0) n.exc = Math.floor(n.exc * (NPC_NEED[n.lv] || NPC_NEED0[n.lv]) / o);
    }
    w.needV2 = 1; w.needV3 = 1;
  } else if (!w.needV3) {
    for (const n of w.npcs || []) {
      const lv = n.lv, base = NPC_NEED0[lv], need = NPC_NEED[lv];
      if (base && need && need > base && n.exc > 0) n.exc = Math.floor(n.exc * need / base);
    }
    w.needV3 = 1;
  }
  // needV4：開 Lv6→7 門檻＋Lv5／6 soft-cap；舊 Lv6 可能堆了無限偉業，壓回 soft，避免一載入全城升 7
  if (!w.needV4) {
    for (const n of w.npcs || []) {
      if (!NPC_SOFT_LV.has(n.lv || 1)) continue;
      const soft = npcExcCap(n);
      if (soft < Infinity && (n.exc || 0) > soft) n.exc = soft;
    }
    w.needV4 = 1;
  }
  w.news = w.news || []; w.npcs = w.npcs || []; w.exp = w.exp || {}; w.stat = w.stat || { deaths: 0, rookies: 0, lvups: 0 }; w.warSeq = w.warSeq || 0;
  for (const [k, f] of Object.entries(WD.FAMS)) {
    const s = w.fam[k] = w.fam[k] || {};
    s.fund = s.fund || 0; s.pts = s.pts ?? f.pts;
    s.home = Object.assign({ hall: 0, storage: 0, pharmacy: 0, forge: 0, training: 0, guest: 0, kitchen: 0 }, f.home, s.home || {});
    if (f.big) s.home.hall = Math.max(s.home.hall, f.home.hall || 0); // 大眷族的本部跟著資料長大
    s.warCd = s.warCd || 0;
    // 第二輪：家人的工作、眷族倉庫、家計簿、招募
    s.store = s.store && typeof s.store === 'object' ? s.store : {};
    s.ledger = Array.isArray(s.ledger) ? s.ledger : [];
    s.apps = Array.isArray(s.apps) ? s.apps : [];
    if (s.rec === undefined) s.rec = null;
    s.today = s.today && typeof s.today === 'object' ? s.today : newToday();
  }
  for (const n of w.npcs) {
    if (!n.role || !WD.ROLEN[n.role]) n.role = roleOf(n);
    if (!WD.JOBS[n.job]) n.job = 'dun';
    if (n.trap && n.st !== 'dun') n.trap = false;
  }
  // 舊存檔：補裝備品級；挖角家人若偉業被歸零，給一段本級進度（能力公式本身也已抬高）
  if (!w.npcTrainV) {
    for (const n of w.npcs || []) {
      if (!(n.gq > 0)) n.gq = rollNpcGearQ(n.lv || 1, n.scout ? 'broker' : 'world', n.id);
      if (n.scout && !(n.exc > 0)) {
        const need = NPC_NEED[n.lv];
        if (need < Infinity) n.exc = Math.floor(need * (.4 + hashK(n.id + 'exc') * .3));
      }
    }
    for (const s of Object.values(w.fam || {})) {
      for (const a of s.apps || []) {
        if (!(a.gq > 0)) a.gq = rollNpcGearQ(a.lv || 1, a.scout ? (a.scoutCh || 'broker') : 'recruit', a.id);
        if (!(a.exc > 0)) a.exc = rollNpcExc(a.lv || 1, a.scout ? (a.scoutCh || 'broker') : 'recruit');
      }
    }
    w.npcTrainV = 1;
  }
  if (w.gol === undefined) w.gol = null;
  for (const m of Object.keys(MAT_BASE)) if (!w.mkt[m]) w.mkt[m] = 1;
}

// ---------------- 新聞 ----------------
function addNews(s, k = 'w', loud = false) {
  const { day, h } = clock();
  W.news.push({ i: ++W.seq, d: day, h, s, k });
  if (W.news.length > 80) W.news.splice(0, W.news.length - 80);
  W.ver++;
  if (loud && LIVE) A.emit(s, k === 'den' ? 'den' : 'w'); // 聊天室的分類：神會另外一類，其他都算世界和城市
}
function inbox(c, s, cls = 'sys ev') {
  const d = wdOf(c), { day } = clock();
  d.inbox.push({ d: day, s }); if (d.inbox.length > 20) d.inbox.shift();
  d.ver++;
  A.log(c, cls, s);
}

// ---------------- NPC ----------------
function mkNpc(r) {
  const [id, n, fam, lv, wt, pers, style, intro, alias, ruby] = r;
  const o = { id, n, fam, lv, wt, pers, style, intro, alias: alias || '', ruby: ruby || '', st: 'town', f: 0, left: 0, rest: 0,
    exc: Math.floor(rnd() * Math.min(NPC_NEED[lv], 1000) * .85), money: 300 * lv * lv, best: NPC_RANGE[lv][0], born: 1, job: 'dun' };
  o.role = roleOf(o);
  o.gq = rollNpcGearQ(lv, 'world', id);
  return o;
}
// 職責：原本的 51 人照 worlddata 的表；公會新人看武器和個性（治療只有杖，而且要溫柔、膽小或懶散的人才會想站在後面補血）
function roleOf(n) {
  if (WD.ROLE[n.id]) return WD.ROLE[n.id];
  const p = n.pers, w = n.wt;
  if (w === 'staff') return ['gentle', 'timid', 'lazy', 'serious'].includes(p) && hashK(n.id + 'r') < .6 ? 'heal' : 'back';
  if (w === 'bow') return 'back';
  if (w === 'heavy' || w === 'fist') return 'front';
  if (w === 'dagger') return ['hot', 'proud'].includes(p) ? 'front' : 'back';
  if (w === 'spear') return ['timid', 'gentle', 'cold'].includes(p) ? 'back' : 'front';
  return ['cunning', 'lazy', 'timid'].includes(p) ? 'back' : 'front';
}
// ---------------- NPC 的戰鬥數值（給組隊用，跟玩家同一個尺度）----------------
// 能力總和預算：對齊「真實玩家中段」恩惠總量（scripts/npc_parity_sim.js）。
// 隊友戰鬥走 engine.stats，與玩家同規、無 ALLY_K／職責暗修；這裡只決定面板能力預算。
// NPC_SUM＝該級實戰基線（prog≈0）；NPC_SPAN＝本級偉業進度再加的量（prog 0→1）。
// Lv5＋對齊「有裝有練的實戰者」而非白板中段——深層怪血／攻曲線要吃得動
const NPC_SUM = { 1: 1050, 2: 2620, 3: 4100, 4: 6800, 5: 11200, 6: 16800, 7: 22000 };
const NPC_SPAN = { 1: 320, 2: 480, 3: 750, 4: 1100, 5: 1900, 6: 2800, 7: 3500 };
// 各武器的能力分配（參考 sim.js 機器人升級時的樣子）
const ST_W = {
  dagger: { str: .26, end: .12, dex: .3, agi: .3, mag: .02 }, sword: { str: .48, end: .22, dex: .22, agi: .06, mag: .02 },
  heavy: { str: .52, end: .3, dex: .12, agi: .04, mag: .02 }, spear: { str: .38, end: .15, dex: .33, agi: .12, mag: .02 },
  bow: { str: .16, end: .1, dex: .46, agi: .26, mag: .02 }, staff: { str: .06, end: .16, dex: .22, agi: .08, mag: .48 },
  fist: { str: .46, end: .18, dex: .12, agi: .22, mag: .02 },
};
// 個性偏重別太狠：serious 以前 end×1.2 會把劍士攻擊壓到玩家中段 9 折以下
const ST_P = { hot: { str: 1.15 }, proud: { str: 1.1, dex: 1.05 }, timid: { agi: 1.3, end: .9 }, serious: { end: 1.1 }, cold: { dex: 1.15 },
  cunning: { agi: 1.15, dex: 1.05 }, gentle: { mag: 1.4, end: 1.1 }, friendly: { end: 1.08 }, greedy: { dex: 1.05 }, lazy: {} };
const WT_PARTY = { dagger: 'dagger', sword: 'sword', heavy: 'heavy', spear: 'spear', staff: 'mage', bow: 'spear', fist: 'dagger' };
// 裝備品級倍率：1.0≈同級良品；≥1.25 稀有；≥1.5 極品。找人門路越高、等級越高 → 越好裝
const GEAR_LVQ = { 1: 1.0, 2: 1.1, 3: 1.25, 4: 1.4, 5: 1.65, 6: 1.9, 7: 2.1 };
const GEAR_CHQ = { recruit: .92, tavern: 1.0, broker: 1.12, hermes: 1.28, world: 1.15 };
function rollNpcGearQ(lv, ch, id) {
  const L = clamp(lv || 1, 1, 7), base = (GEAR_LVQ[L] || 1) * (GEAR_CHQ[ch] || 1);
  const spread = .9 + (id ? hashK(String(id) + 'gq') : rnd()) * .2;
  return Math.round(base * spread * 100) / 100;
}
function npcGearQ(n) {
  if (n && n.gq > 0) return n.gq;
  return rollNpcGearQ((n && n.lv) || 1, n && n.scout ? 'broker' : 'world', n && n.id);
}
// NPC 裝備自我成長：隨升級、深層探險或與玩家並肩討伐強敵慢慢換裝提升品質（不再永遠卡在 Lv.1 剛進團的破裝）
function npcGearCap(lv) {
  const base = GEAR_LVQ[clamp(lv || 1, 1, 7)] || 1;
  return Math.round(base * 1.28 * 100) / 100;
}
function npcGearGrow(n, delta, c) {
  if (!n || n.st === 'dead' || !(delta > 0)) return false;
  const cur = npcGearQ(n), cap = npcGearCap(n.lv);
  if (cur >= cap) return false;
  const next = Math.min(cap, Math.round((cur + delta) * 100) / 100);
  if (next <= cur) return false;
  n.gq = next;
  const prevLog = n._gqLog || Math.floor(cur * 10) / 10;
  if (next - prevLog >= 0.14) {
    n._gqLog = next;
    if (c && c.log) A.log(c, 'loot', `【隊友換裝】${n.n} 用存下的魔石與素材換上了更趁手的新裝備（裝備品質 ${next.toFixed(2)}）！`);
  }
  return true;
}
// 新人／挖角進來時給一段本級偉業進度（不是剛達標的 0），顯示與戰鬥都像練過的人
function rollNpcExc(lv, ch) {
  const need = NPC_NEED[lv];
  const cap = need < Infinity ? need : 3000;
  const mid = ch === 'hermes' ? .55 : ch === 'broker' ? .48 : ch === 'tavern' ? .38 : ch === 'world' ? .4 : .28;
  const bonus = (lv >= 4 ? .12 : lv >= 3 ? .06 : 0) + (ch === 'hermes' && lv >= 4 ? .08 : 0);
  return Math.floor(cap * clamp(mid + bonus + rnd() * .28, .15, .92));
}
function npcStats(n) {
  const lv = clamp(n.lv || 1, 1, 7), prog = clamp((n.exc || 0) / (NPC_NEED[lv] || 3000), 0, 1);
  // 挖角來的人多一截實戰加成；高等級再抬一點，避免 Lv.4＋看起來像門檻雜魚
  const scoutK = n.scout ? 1.06 + .025 * Math.min(lv, 5) : 1;
  const sum = (NPC_SUM[lv] + NPC_SPAN[lv] * prog) * (n.pers === 'lazy' ? .93 : 1) * (.95 + hashK(n.id) * .1) * scoutK;
  const w = { ...(ST_W[n.wt] || ST_W.sword) }, pm = ST_P[n.pers] || {};
  if (n.role === 'heal') { w.mag = Math.max(w.mag, .4); w.end += .04; }
  const rg = require('./race').raceG(require('./race').npcRace(n)); // W2 種族的偏重
  for (const k of Object.keys(w)) w[k] *= (pm[k] || 1) * (.92 + hashK(n.id + k) * .16) * (rg[k] || 1);
  const tot = Object.values(w).reduce((a, b) => a + b, 0), st = {};
  for (const k of Object.keys(w)) st[k] = Math.round(sum * w[k] / tot);
  // 主能力地板：灌在「武器主能力」上（不是灌在個性加成後最高的那圍）
  // 以前 serious 的 end×1.2 會讓地板灌進耐久 → 劍士攻擊莫名偏低
  const primary = (n.wt === 'staff' || n.role === 'heal') ? 'mag' : (n.wt === 'bow' ? 'dex' : 'str');
  // 對齊玩家「本級中段主能力」：Lv 門檻 + 本級進度地板，避免 serious／種族偏重把攻擊吃掉
  const trainTop = 1.22 + .05 * (lv - 1) + (lv >= 5 ? .08 : 0) + (lv >= 6 ? .1 : 0);
  const progFloor = lv < 7 ? Math.max(prog, lv >= 5 ? .5 : .42) : 0;
  const floor = Math.round((LV_D * (lv - 1) + LV_D * .95 * progFloor) * trainTop * (1.0 + hashK(n.id + 'pri') * .12) * (n.scout ? 1.04 : 1));
  if ((st[primary] || 0) < floor) st[primary] = floor;
  return st;
}
const LV_D = 500; // 升級要的能力（fun.js LV_STAT）
const newToday = () => ({ dun: 0, work: 0, mats: 0, pot: 0, hurt: [], lv: [], harass: null, guard: 0 });
function rangeOf(n) {
  const [lo, hi] = NPC_RANGE[n.lv] || NPC_RANGE[7], P = WD.PERS[n.pers];
  return P.risk >= 1.2 ? [lo + 1, hi + 2] : P.risk <= .75 ? [lo, Math.max(lo + 1, hi - 2)] : [lo, hi];
}
// 歌利亞活著的時候（每小時記一次 W.gol）NPC 不能下到 B18 以下
const golBlock = () => !!(W && W.gol === true);
function chooseFloor(n) {
  const [lo, hi] = rangeOf(n), u = Math.pow(rnd(), 1 / WD.PERS[n.pers].risk);
  const f = Math.round(lo + u * (hi - lo));
  return golBlock() ? Math.min(f, GOL_F) : f;
}
// NPC 結伴（使用者 12-09）：越深的樓層越常結伴；同眷族、常一起下去的人（羈絆 W.bond）優先；
// 高傲的人比較少找伴，少數「獨行」的人（看 id 決定、不耗亂數）從不結伴——深層一個人單挑的多半是他們
const PAL = { p0: .08, pf: .028, max: .85, proud: .3, bondMax: 20, bondKeep: 4000 };
const idHash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const isLone = (n) => idHash(n.id) % 100 < (n.pers === 'proud' ? 45 : 4);
const palChance = (n, f) => (isLone(n) ? 0 : Math.min(PAL.max, PAL.p0 + PAL.pf * f) * (n.pers === 'proud' ? PAL.proud : 1));
const bondKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const bondOf = (a, b) => (W.bond && W.bond[bondKey(a.id, b.id)]) || 0;
function palFree(m, n, f) {
  if (m === n || !alive(m) || isLone(m) || m.fam === 'thanatos' || m.trap || inParty(m.id)) return false;
  if (m.st !== 'town' && m.st !== 'tav') return false;
  if (jobOf(m) !== 'dun') return false;
  const [lo, hi] = rangeOf(m); return f >= lo - 1 && f <= hi + (m.fam === n.fam || f >= 25 ? 2 : 1); // 同眷族的前輩會帶程度差一點的家人下去；深層人少，也會找程度稍差的人搭檔
}
function formGroup(n) {
  n.grp = null;
  if (n.fam === 'thanatos' || n.trap || rnd() >= palChance(n, n.f)) return [];
  const want = 1 + (n.f >= 13 ? 1 : 0) + (n.f >= 25 && rnd() < .5 ? 1 : 0);
  const C = W.npcs.filter((m) => palFree(m, n, n.f)), got = [];
  for (let i = 0; i < want && C.length; i++) {
    const wts = C.map((m) => (m.fam === n.fam ? 4 : 1) * (1 + bondOf(n, m) / 2) * (m.pers === 'proud' ? .4 : 1));
    let r = rnd() * wts.reduce((a, b) => a + b, 0), j = 0;
    for (; j < C.length - 1; j++) { r -= wts[j]; if (r <= 0) break; }
    got.push(C.splice(j, 1)[0]);
  }
  if (!got.length) return [];
  n.grp = n.id;
  for (const m of got) { m.st = 'dun'; m.f = n.f; m.left = n.left; m.grp = n.id; }
  W.bond = W.bond || {}; const all = [n, ...got];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const k = bondKey(all[i].id, all[j].id); W.bond[k] = Math.min(PAL.bondMax, (W.bond[k] || 0) + 1); }
  { const ks = Object.keys(W.bond); if (ks.length > PAL.bondKeep) for (const k of ks) if (W.bond[k] <= 1) delete W.bond[k]; }
  return got;
}
// 同伴（同一隊、還在地城裡的人）
const palTag = (n) => { const P = palsOf(n); return P.length ? `・和${P[0].n}${P.length > 1 ? `等 ${P.length} 人` : ''}結伴` : isLone(n) && n.f >= 20 ? '・獨自一人' : ''; };
const palNames = (L) => (L.length <= 2 ? L.map((m) => m.n).join('和') : `${L.slice(0, -1).map((m) => m.n).join('、')}和${L[L.length - 1].n}`);
const palsOf = (n) => (n && n.grp ? W.npcs.filter((m) => m !== n && m.grp === n.grp && m.st === 'dun') : []);
// 每小時收尾：隊員跟著隊長走（同一層、同時收工）；隊長回去了，隊員也跟著收工；剩一個人就散隊
function palSync() {
  const L = new Map(); for (const n of W.npcs) if (n.grp && n.grp === n.id) L.set(n.id, n);
  for (const n of W.npcs) {
    if (!n.grp) continue;
    if (n.st !== 'dun') { n.grp = null; continue; }
    const ld = L.get(n.grp); if (n === ld) continue;
    if (!ld || ld.st !== 'dun') { n.grp = null; n.left = Math.min(n.left, 1); continue; }
    n.f = ld.f; n.left = ld.left;
  }
  const cnt = {}; for (const n of W.npcs) if (n.grp) cnt[n.grp] = (cnt[n.grp] || 0) + 1;
  for (const n of W.npcs) if (n.grp && cnt[n.grp] < 2) n.grp = null;
}
// 採集：在自己程度的最上面幾層
function gatherFloor(n) { const [lo] = rangeOf(n); return clamp(lo + Math.floor(rnd() * 3), 1, Math.min(D.MAX_FLOOR, golBlock() ? GOL_F : 99)); }
const npcById = (id) => ensure().npcs.find((n) => n.id === id);
const alive = (n) => n && n.st !== 'dead';
const inCity = (n) => alive(n) && n.st !== 'abroad'; // 被外國請去的人不在歐拉麗
const npcDesc = (n) => `${n.n}${n.alias ? `「${n.alias}」` : ''}`;
const isMember = (n, k) => n.fam === k && alive(n) && n.st !== 'abroad'; // 被外國挖去的不算在城裡
// 玩家管理的眷族：小眷族、而且有玩家在裡面（家人的工作只在這種眷族生效）
const managed = (k) => !!k && !BIG.has(k) && k !== 'thanatos' && pcMembers(k).length > 0;
const jobOf = (n) => (managed(n.fam) ? n.job || 'dun' : 'dun');

function npcLine(n, k, o = {}) {
  const L = WD.PERS[n.pers].L[k] || WD.PERS.friendly.L[k] || [''];
  return fill(pick(L), { n: n.n, ...o });
}
const WORKK = { lazy: .6, serious: 1.2, friendly: 1.1, greedy: 1.15, hot: 1.05, gentle: 1, timid: .95, cold: 1, cunning: 1.1, proud: .9 };
// 家人放進眷族倉庫的素材
function storeMat(k, f, q = 1) {
  const s = famState(k), ms = F_MATS[clamp(f, 1, D.MAX_FLOOR)] || [];
  if (!ms.length) return 0;
  const cap = WD.STORE_CAP[clamp(s.home.storage || 0, 0, 3)], have = Object.values(s.store).reduce((a, b) => a + b, 0);
  const n = Math.min(q, cap - have); if (n <= 0) { s.today.full = 1; return 0; }
  const m = pick(ms); s.store[m] = (s.store[m] || 0) + n; s.today.mats += n;
  return n;
}
// 工作（打工、駐守、特訓）：一個世界小時
function jobHour(n, job, h, s) {
  const P = WD.PERS[n.pers], day = h >= 7 && h < 21;
  if (job === 'guard') { n.st = 'guard'; if (s.home.training) { n.exc += .06 * s.home.training; npcLevel(n); } return; }
  if (!day) { n.st = rnd() < P.tav * .4 ? 'tav' : 'town'; return; }
  if (job === 'work') {
    n.st = 'work';
    const v = Math.round(FAM_INC * (35 + 15 * n.lv) * (WORKK[n.pers] || 1) * (1 + .05 * (s.home.kitchen || 0)) * msIncK(s) * (.85 + rnd() * .3));
    s.fund += v; s.today.work += v;
    return;
  }
  if (job === 'train') {
    if (!s.home.training) { n.job = 'dun'; n.st = 'town'; return; }
    n.st = 'train';
    n.exc += .25 * (1 + .5 * s.home.training) * (.8 + rnd() * .4);
    npcLevel(n);
  }
}

// 一個世界小時：每個 NPC 決定要做什麼
function npcHour() {
  const { h } = clock();
  golHour();
  const grpN = {}; for (const n of W.npcs) if (n.grp && n.st === 'dun') grpN[n.grp] = (grpN[n.grp] || 0) + 1;
  for (const n of W.npcs) {
    if (n.st === 'sos') { sosHour(n); continue; }
    if (n.st === 'dead' || n.st === 'exp' || n.st === 'abroad') continue;
    // 正跟玩家在地城裡（P 的 inParty）：世界模擬跳過，只讓傷慢慢好
    if (inParty(n.id)) {
      if (n.st === 'hurt') {
        if (--n.rest <= 0) { n.st = 'party'; hurtBackSay(n, true); }
      } else n.st = 'party';
      continue;
    }
    if (n.st === 'party') n.st = 'town';  // 隊伍散了（沒收到 leave 也一樣）
    const P = WD.PERS[n.pers], s = famState(n.fam), job = jobOf(n), mng = managed(n.fam);
    if (n.st === 'hurt') { if (--n.rest <= 0) { n.st = 'town'; hurtBackSay(n, false); } continue; }
    if (s && !n.trap && (job === 'work' || job === 'guard' || job === 'train')) { if (n.st === 'dun') n.st = 'town'; jobHour(n, job, h, s); continue; }
    if (n.st === 'work' || n.st === 'guard' || n.st === 'train') n.st = 'town';
    if (n.st === 'dun') {
      const gath = job === 'gather' && !n.trap;
      const [lo, hi] = rangeOf(n), x = clamp((n.f - lo) / Math.max(1, hi - lo), 0, 1.3);
      const duo = n.grp && grpN[n.grp] >= 2; // 有同伴：互相照應，比較不會出事
      const pDie = gath ? 0 : .000017 * (.4 + 2.2 * x * x) * P.risk * (n.lv >= 4 ? .45 : 1) * (n.fam === 'thanatos' ? 0 : 1) * (duo ? .6 : 1);
      const pHurt = .006 * (.5 + 1.5 * x) * P.risk * (gath ? .3 : 1) * (mng ? 1 - .1 * (s.home.forge || 0) : 1) * (duo ? .8 : 1);
      const r = rnd();
      if (r < pDie) { const why = pick(['怪物群', '強化種', '突然崩落的通道', '來不及逃走的怪物宴會']); if (rnd() < SOS.p) sosStart(n, n.f, why); else die(n, n.f, why); continue; }
      if (r < pDie + pHurt) {
        if (n.trap) { n.left += 2; continue; } // 被困在里維拉：在旅店躺著（里維拉價格）
        n.st = 'hurt'; n.rest = 4 + Math.floor(rnd() * 12);
        if (mng) s.today.hurt.push(n.n);
        // 上新聞的機率看名氣：Lv.3 以上照舊 35%，新人受傷街上不太會傳（以前新聞欄三分之一是受傷消息）；自家眷族的傷者另外寫在眷族日報
        if (rnd() < (n.lv >= 3 ? .35 : n.lv === 2 ? .15 : .05)) addNews(fill(pick(WD.NEWS.hurt), { n: n.n, fam: famN(n.fam), f: n.f }), 'hurt');
        continue;
      }
      n.exc += (.6 + x) * (.8 + rnd() * .4) * (gath ? .3 : 1) * (n.potK || 1); // 學區出身的潛力（school.js）
      if (gath) {
        if (rnd() < .75) storeMat(n.fam, n.f, 1 + (rnd() < .3 ? 1 : 0));
        if (rnd() < .2) s.today.herb = (s.today.herb || 0) + 1;
      } else {
        const v = Math.round(15 * n.f * (.5 + rnd()));
        if (mng) {
          // 玩家管理的眷族：家人把魔石拿去公會換錢，一半交回家（數字比 NPC 自己的帳大：他們也會撿素材、接零星委託）
          const t = Math.round(FAM_INC * (30 + 30 * n.lv * n.lv) * (.7 + rnd() * .6) * (1 + .05 * (s.home.kitchen || 0)) * msIncK(s));
          s.fund += t; s.today.dun += t; n.money += v;
          if (rnd() < .2) storeMat(n.fam, n.f);
        } else if (s && n.fam !== 'thanatos') { const t = Math.round(v * TITHE); s.fund += t; n.money += v - t; } else n.money += v;
        // 神意「幫助」：狩獵中的家人偶爾也會把藥水分給傷者（人數多需求也高，見 whimHelpNeed）
        if (n.fam !== 'thanatos' && rnd() < .14) whimHelpNpc(n);
      }
      if (n.f <= D.MAX_FLOOR) for (const m of F_MATS[n.f] || []) W.mkt[m] = Math.max(.6, (W.mkt[m] || 1) - .004);
      if (n.f > n.best) { n.best = n.f; if (n.lv >= 3 && (!n.grp || n.grp === n.id) && rnd() < .3) { const P = palsOf(n); addNews(P.length ? `【深層】${famN(n.fam)}的 ${palNames([n, ...P])} 結伴推進到了第 ${n.f} 層。` : isLone(n) ? `【深層】${famN(n.fam)}的 ${n.n} 一個人闖到了第 ${n.f} 層。公會的人聽了直搖頭。` : fill(pick(WD.NEWS.deep), { n: n.n, fam: famN(n.fam), f: n.f }), 'deep'); } }
      if (rnd() < .08) npcGearGrow(n, .03);
      if (rnd() < .15) {
        const top = n.trap ? rangeOf(n)[1] + 2 : golBlock() ? Math.min(GOL_F, rangeOf(n)[1] + 2) : rangeOf(n)[1] + 2;
        n.f = clamp(n.f + (rnd() < .5 ? -1 : 1), n.trap ? GOL_F + 1 : 1, Math.max(n.trap ? GOL_F + 1 : 1, top));
        if (gath) n.f = Math.min(n.f, D.MAX_FLOOR);
      }
      if (--n.left <= 0) { if (n.trap) n.left = 2 + Math.floor(rnd() * 4); else n.st = 'town'; }
      npcLevel(n);
      continue;
    }
    // 在地面：下地城、去酒館、休息
    const night = h < 5 || h >= 23, eve = h >= 17;
    if (job === 'gather') {
      if (h >= 6 && h < 19 && rnd() < .6) { n.st = 'dun'; n.f = gatherFloor(n); n.left = 3 + Math.floor(rnd() * 4); continue; }
      n.st = rnd() < (eve ? P.tav * .6 : .05) ? 'tav' : 'town'; continue;
    }
    const goP = night ? .06 : eve ? .14 : .32;
    if (n.fam !== 'thanatos' && rnd() < goP) { n.st = 'dun'; n.f = chooseFloor(n); n.left = 3 + Math.floor(rnd() * 8); formGroup(n); continue; }
    if (n.fam === 'thanatos') {
      n.st = rnd() < .3 ? 'dun' : 'town';
      if (n.st === 'dun') {
        n.f = 4 + Math.floor(rnd() * 12); n.left = 2;
        const prey = W.npcs.filter((y) => y.st === 'dun' && y.f === n.f && y.lv <= 2 && y.fam !== 'thanatos');
        if (prey.length && rnd() < .012) die(pick(prey), n.f, '身上有奇怪的刀傷，疑似闇派閥所為');
      }
      continue;
    }
    n.st = rnd() < (eve ? P.tav : night ? P.tav * .3 : P.tav * .2) ? 'tav' : 'town';
  }
  palSync();
}
// 歌利亞：每小時看一次牠的死活。重生時 B18 以下的 NPC 被困住；被打倒時放出來
function golHour() {
  const b = bossApi();
  if (!b) { W.gol = null; return false; }
  const al = golAlive();
  if (W.gol === null || W.gol === undefined) { W.gol = al; if (al) trapBelow(false); return al; }
  if (al && !W.gol) trapBelow(true);
  else if (!al && W.gol) {
    const tr = W.npcs.filter((n) => n.trap && alive(n));
    for (const n of W.npcs) if (n.trap) { n.trap = false; n.left = Math.min(n.left, 2); }
    if (tr.length) {
      // 廣播／信件只合成一句（使用者：不要每人跳一則）
      addNews(`被困在 B18 以下的 ${tr.length} 名冒險者終於可以回家了。${pick(tr).n}：「${pick(['里維拉的麵包一個要 ₣500……再也不想去了。', '我發誓，下次一定在歌利亞重生前回來。', '能看到天空真好……'])}」`, 'boss', true);
      for (const c of chars()) {
        const mine = tr.filter((n) => wdOf(c).god === n.fam || affOf(c, n) >= 30);
        if (!mine.length) continue;
        const who = mine.slice(0, 3).map((n) => n.n).join('、') + (mine.length > 3 ? ' 等' : '');
        inbox(c, mine.length === 1 ? `${mine[0].n} 從 B18 以下平安回來了！` : `你認識的 ${mine.length} 名冒險者終於可以回家了（${who}）。`, 'loot ev');
        // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
        if (!(c.loc && c.loc.town)) c.golEcho = { day: clock().day, k: 'free', who: mine[0].n, n: mine.length };
      }
    }
  }
  W.gol = al;
  return al;
}
function trapBelow(loud) {
  const below = W.npcs.filter((n) => n.st === 'dun' && n.f > GOL_F && !inParty(n.id));
  for (const n of below) n.trap = true;
  if (!loud) return;
  const names = below.slice(0, 3).map((n) => n.n).join('、') + (below.length > 3 ? ' 等人' : '');
  // 重生的新聞由 boss.js 發；這裡只報被困的人（人數合成一句，不每人一廣播）
  if (below.length) addNews(`【歌利亞】歌利亞重生的時候，還有 ${below.length} 名冒險者被困在 B18 以下（${names}）。他們回不了地面了。`, 'boss', true);
  for (const c of chars()) {
    const mine = below.filter((n) => wdOf(c).god === n.fam || affOf(c, n) >= 30);
    if (!mine.length) continue;
    const who = mine.slice(0, 3).map((n) => n.n).join('、') + (mine.length > 3 ? ' 等' : '');
    inbox(c, mine.length === 1
      ? `【歌利亞】${mine[0].n} 被困在 B18 以下了。只能等有人打倒歌利亞……`
      : `【歌利亞】你認識的 ${mine.length} 名冒險者被困在 B18 以下了（${who}）。只能等有人打倒歌利亞……`, 'danger ev');
    if (!(c.loc && c.loc.town)) c.golEcho = { day: clock().day, k: 'trap', who: mine[0].n, n: mine.length };
  }
}
// 歌利亞困人／放人：第一次回地面公會門口一句（只敘事；inbox 已發過）
function golEcho(c) {
  const e = c.golEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.golEcho = null; return; }
  c.golEcho = null;
  A.log(c, 'sys', e.k === 'trap'
    ? (e.n === 1
      ? `【歌利亞】公會櫃台前鬧成一團，職員正急著抄名單：「${e.who} 還被擋在 B18 下面，歌利亞重生了！」`
      : `【歌利亞】公會布告前圍滿了人，有人指著名單嘆氣：「又有 ${e.n} 個人被困在 B18 下面，連 ${e.who} 也在裡頭。」`)
    : (e.n === 1
      ? `【歌利亞】公會門口有人朝你揮手：是 ${e.who}。「終於看到天空了。」`
      : `【歌利亞】公會門口擠著剛上來的人。有人喊 ${e.who} 的名字——B18 以下的路又通了。`));
}
function npcLevel(n) {
  clampNpcExc(n);
  npcGateTick(n);
  const need = npcNeedOf(n);
  if (!(need < Infinity) || (n.exc || 0) < need) { npcNear(n); return; }
  n.exc = 0; n.lv++; n.gateDay = 0; W.stat.lvups++; n.lvAt = clock().day; n.lvHist = [...(n.lvHist || []), [n.lv, clock().day]].slice(-6);
  // 升級換新裝：把裝備品質至少拉齊到新等級的實戰基準（讓親手帶大的新人能一路追上同級強者）
  { const targetQ = Math.round(rollNpcGearQ(n.lv, n.scout ? 'broker' : 'world', n.id) * 0.95 * 100) / 100; if (npcGearQ(n) < targetQ) { n.gq = targetQ; n._gqLog = targetQ; } }
  if (managed(n.fam)) famState(n.fam).today.lv.push(`${n.n} Lv.${n.lv}`);
  addNews(fill(pick(WD.NEWS.lvup), { n: n.n, fam: famN(n.fam), lv: n.lv }), 'lvup', n.lv >= 3);
  W.denQ.push({ t: 'npc', id: n.id, lv: n.lv });
  famPts(n.fam, 150 * n.lv);
  try { if (n.lv >= 5) require('./npcsig').unlock(n, true); } catch (_) { /* */ }
  for (const c of chars()) {
    if (affOf(c, n) < 30) continue;
    inbox(c, `你認識的 ${n.n} 升到了 Lv.${n.lv}！在酒館大概會聽到這個名字。`, 'loot ev');
    // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
    if (c.loc && c.loc.town) continue;
    const mine = wdOf(c).god === n.fam;
    if (c.lvEcho && c.lvEcho.mine && !mine) continue;
    c.lvEcho = { day: clock().day, n: n.n, lv: n.lv, mine: !!mine };
  }
}
// 熟人升級：第一次回地面酒館門口一句（只敘事；inbox／新聞／家計簿已發過）
function lvEcho(c) {
  const e = c.lvEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.lvEcho = null; return; }
  c.lvEcho = null;
  A.log(c, 'sys', e.mine
    ? `【升級】剛踏進醉鹿亭就有熟客舉杯吆喝：「恭喜啦！你們家的 ${e.n} 剛升上 Lv.${e.lv}！」`
    : `【升級】醉鹿亭那頭敲著酒杯起鬨——你認識的 ${e.n} 昨晚升上 Lv.${e.lv} 了，那桌酒錢今晚算對方請客。`);
}
// 快升級了（偉業 90%）：認識他的人（好感 30+）會在酒館聽到風聲——每一級最多一次
function npcNear(n) {
  const need = npcNeedOf(n); if (!(need < Infinity) || n.lv < 2 || n.nearLv === n.lv || n.exc < need * .9) return;
  n.nearLv = n.lv;
  for (const c of chars()) {
    if (affOf(c, n) < 30) continue;
    inbox(c, pick([`酒館裡有人在說：${n.n} 最近狀況好得不得了，恩惠大概快要亮了。`, `${famN(n.fam)}的人在傳：${n.n} 離 Lv.${n.lv + 1} 只差一步。`, `${n.n} 這陣子下地城回來，臉上的神情不太一樣——聽說快要升級了。`]), 'sys');
    // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
    if (c.loc && c.loc.town) continue;
    const mine = wdOf(c).god === n.fam;
    if (c.nearEcho && c.nearEcho.mine && !mine) continue;
    c.nearEcho = { day: clock().day, n: n.n, next: n.lv + 1, mine: !!mine };
  }
}
// 快升級風聲：第一次回地面酒館門口一句（只敘事；inbox 已發過）
function nearEcho(c) {
  const e = c.nearEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.nearEcho = null; return; }
  c.nearEcho = null;
  A.log(c, 'sys', e.mine
    ? `【酒館】吧台邊的老手朝你抬了抬酒杯：「你們家 ${e.n} 的動作越來越俐落，離 Lv.${e.next} 只差臨門一腳了吧？」`
    : `【酒館】隔壁桌聊得正熱：「最近看到 ${e.n} 下地城的架式，八成快升上 Lv.${e.next} 了。」`);
}
// ---------------- 受困求救（12-08 使用者：NPC 倒下不一定真的死，有時可以救；別的眷族求救時可以跨眷族找人一起去）----------------
// 地城裡出事的 NPC 有 60% 是「受困」：撐 20 個世界小時。玩家在那一層狩獵，平均 90 秒找到人（帶回地面養傷）。
// 沒人救：一半自己爬回來（養傷），一半沒能撐到。受困者的眷族有 2 位願意跟你下去找人（編組裡選得到，跨眷族）。
const SOS = { p: .6, hours: 20, selfBack: .5, help: 2, find: 90 };
function sosStart(n, f, why) {
  n.st = 'sos'; n.sosF = f; n.sosT = SOS.hours; n.sosWhy = why;
  addNews(`【求救】${famN(n.fam)}的 ${n.n}（Lv.${n.lv}）在 B${f} 遇上${why}，沒有回來。公會貼出了求救單。`, 'hurt', true);
  notifyFam(n.fam, `【求救】家人 ${n.n} 在 B${f} 遇上${why}，沒有回來。還活著的話大概撐得了一天——下到 B${f} 就有機會找到。`);
}
function sosHour(n) {
  if (--n.sosT > 0) return;
  const f = n.sosF; n.sosF = null; n.sosT = 0;
  if (rnd() < SOS.selfBack) { n.st = 'hurt'; n.rest = 12 + Math.floor(rnd() * 12); addNews(`${famN(n.fam)}的 ${n.n} 拖著傷自己爬回了地面。`, 'hurt'); }
  else die(n, f, `${n.sosWhy}，沒能等到救援`);
}
const sosList = () => W.npcs.filter((n) => n.st === 'sos');
function sosTick(c, x) {
  const f = c.loc.f; if (!f) return;
  const n = sosList().find((y) => y.sosF === f); if (!n) return;
  if (rnd() >= TICK / SOS.find) return;
  sosFound(c, n);
}
function sosFound(c, n) {
  const f = n.sosF, mine = wdOf(c).god === n.fam;
  n.st = 'hurt'; n.rest = 6 + Math.floor(rnd() * 6); n.sosF = null; n.sosT = 0;
  addAff(c, n, 12); addGuild(c, 3); if (!mine) addRep(c, n.fam, 6);
  const help = (c.party && c.party.mem || []).filter((a) => a.hp > 0 && (npcById(a.id) || {}).fam === n.fam).map((a) => a.n);
  A.log(c, 'feat ev', `你在 B${f} 一條岔路的盡頭找到了 ${n.n}——靠著岩壁，還有呼吸。「${npcLine(n, 'thank')}」${help.length ? `${help.join('、')}衝過去扶起了他。` : ''}你們把他送上了地面。`);
  addNews(`【救援】${c.name} 在 B${f} 找到了受困的 ${n.n}（${famN(n.fam)}），平安送回了地面。`, 'hurt', true);
  if (!mine) notifyFam(n.fam, `【救援】${c.name} 在 B${f} 找到了 ${n.n}，送回了地面。`);
  c.sosEcho = { day: clock().day, n: n.n, f, mine }; // 回地面再結一句（只敘事；好感／聲望已當場加過）
}
// 救援後第一次回地面：公會門口一句（只敘事）
function sosEcho(c) {
  const e = c.sosEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.sosEcho = null; return; }
  c.sosEcho = null;
  A.log(c, 'sys', e.mine
    ? `【求救】公會門口那張單被劃掉了。有人朝你點頭：「家人 ${e.n}……回來了。」`
    : `【求救】公會門口那張單被劃掉了。有人小聲說：「B${e.f} 的 ${e.n}——聽說有人找到了。」`);
}
// 編組：受困者眷族的人（跨眷族）
function sosHelpers(c) {
  const d = wdOf(c), out = [];
  for (const s of sosList()) {
    if (s.fam === d.god || s.fam === 'thanatos' || repOf(c, s.fam) < 0) continue;
    const L = npcMembers(s.fam).filter((n) => n.id !== s.id && !partyWhy(c, n) && n.st !== 'dun').sort((a, b) => affOf(c, b) - affOf(c, a) || b.lv - a.lv).slice(0, SOS.help);
    for (const n of L) out.push({ ...rosterOf(n, 'sos'), line: `「拜託了，跟我一起去 B${s.sosF} 找 ${s.n}！」` });
  }
  return out;
}
const sosView = (c) => sosList().map((n) => ({ n: n.n, fam: famN(n.fam), mine: n.fam === wdOf(c).god, f: n.sosF, h: n.sosT, lv: n.lv, help: n.fam !== wdOf(c).god && n.fam !== 'thanatos' && repOf(c, n.fam) >= 0 }));
// 走進有人求救的那一層：給一句氣氛（同一人同一層不重複；回地面清旗）
function sosFloorMood(c) {
  if (!W || !c || !c.loc || c.loc.town) return; // 測試或剛開服、世界還沒建好
  const f = c.loc.f; if (!f) return;
  const n = sosList().find((y) => y.sosF === f); if (!n) return;
  if (c.sosMoodId === n.id && c.sosMoodF === f) return;
  c.sosMoodId = n.id; c.sosMoodF = f;
  const mine = wdOf(c).god === n.fam;
  A.log(c, 'danger ev', mine
    ? `【求救】這層岩壁上有用血畫的箭頭。公會那張單上寫的是家人 ${n.n}——他還在這層某處。`
    : `【求救】岔路口有人用血畫了箭頭。空氣裡有鐵的味道——公會求救單上那個人，大概就困在這層。`);
}
H.on('enterFloor', (c, f) => { if (f) sosFloorMood(c); });
function die(n, f, why) {
  n.st = 'dead'; n.died = clock().day; n.dieF = f; n.why = why; W.stat.deaths++;
  addNews(fill(pick(WD.NEWS.death), { n: n.n, fam: famN(n.fam), lv: n.lv, f }) + (why ? `（${why}）` : ''), 'death', true);
  (W.funerals = W.funerals || []).push({ id: n.id, d: clock().day + 1 });
  npcRelic(n, f);
  for (const c of chars()) {
    const a = affOf(c, n), mine = wdOf(c).god === n.fam;
    if (!(a >= 30 || mine)) continue;
    inbox(c, mine ? `【訃聞】眷族的家人 ${n.n} 在 B${f} 沒有回來……${godN(n.fam)}整晚都沒有睡。` : `【訃聞】你認識的 ${n.n} 在 B${f} 殉職了。（好感度 ${Math.round(a)}）`, 'danger ev');
    // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過；葬禮餘韻另算）
    if (c.loc && c.loc.town) continue;
    if (c.dieEcho && c.dieEcho.mine && !mine) continue;
    c.dieEcho = { day: clock().day, n: n.n, f, mine: !!mine };
  }
}
// 訃聞：第一次回地面公會門口一句（只敘事；inbox 已發過；隔日葬禮另有餘韻）
function dieEcho(c) {
  const e = c.dieEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.dieEcho = null; return; }
  c.dieEcho = null;
  A.log(c, 'sys', e.mine
    ? `【訃聞】公會門口的黑板多了一個名字——家人 ${e.n}。有人把帽子摘了下來。`
    : `【訃聞】公會門口有人指著黑板：「B${e.f}……${e.n}。」你站了一會兒才進去。`);
}
// 眷族的目標人數：照眷族的規模（pts）。小眷族 3～12；大眷族看 BIG_N
// 2026-12-09：洛基／芙蕾雅（SS）拉到約 200 人，跟得上本部 Lv.9；A 級蓋滿也只到 120
const BIG_N = { loki: 200, freya: 200, ganesha: 55, ishtar: 40, hephaestus: 35 };
const famTarget = (k) => BIG_N[k] || clamp(Math.round(3 + Math.sqrt((WD.FAMS[k] || {}).pts || 0) / 26), 3, 12);
// 大眷族的老成員：世界載入時補到目標人數（SS 九成五、其他八成）；不發新聞
const VET_INTRO = ['在眷族裡待了好幾年的老成員。', '團裡的中堅，負責帶新人下去。', '話不多，但遠征名單上總有這個名字。', '後勤出身，後來自己也拿起了武器。', '團長點名過的有望之人。'];
const VET_STYLE = { dagger: '刀路乾淨，不多一步', sword: '劍架穩，守得住也砍得進', heavy: '一擊就把怪壓進地面', spear: '槍尖始終對著怪的喉嚨', bow: '箭從不浪費', staff: '詠唱又快又穩', fist: '拳腳跟著呼吸走' };
function vetLv(pts) {
  const r = rnd();
  if (pts >= 100000) return r < .08 ? 2 : r < .28 ? 3 : r < .62 ? 4 : r < .88 ? 5 : 6; // SS：中堅以上為主
  if (pts >= 50000) return r < .15 ? 1 : r < .45 ? 2 : r < .75 ? 3 : r < .92 ? 4 : 5; // S
  return r < .35 ? 1 : r < .75 ? 2 : r < .95 ? 3 : 4;
}
// 公會登錄名：全城活人＋應徵者＋玩家不撞名（EAST 池以前只有 8 組，重試 20 次仍會撞）
function usedNpcNames(extra) {
  const s = new Set(extra || []);
  for (const n of W.npcs || []) if (n && n.n && alive(n)) s.add(n.n);
  for (const f of Object.values(W.fam || {})) for (const a of (f.apps || [])) if (a && a.n) s.add(a.n);
  try { for (const c of chars()) if (c && c.name) s.add(c.name); } catch (_) { /* worldLoad 前 */ }
  return s;
}
function rollNpcName(east) {
  if (east) return `${pick(WD.EAST_FAM)} ${pick(WD.EAST_GIVEN)}`;
  return `${pick(WD.GIVEN)}・${pick(WD.FAMILY)}`;
}
function uniqueNpcName(o = {}) {
  const preferEast = !!o.east;
  const used = o.used || usedNpcNames();
  for (let i = 0; i < 80; i++) {
    const east = preferEast && i < 48;
    const name = rollNpcName(east);
    if (!used.has(name)) { used.add(name); return name; }
  }
  let name;
  do { name = `${pick(WD.GIVEN)}・${pick(WD.FAMILY)}・${++W.seq}`; } while (used.has(name));
  used.add(name);
  return name;
}
// 舊存檔／重試耗盡留下的撞名：保留具名表或較早登錄者，其餘改登
function nameDedupMig() {
  const byName = new Map();
  for (const n of W.npcs) {
    if (!alive(n) || !n.n) continue;
    if (!byName.has(n.n)) byName.set(n.n, []);
    byName.get(n.n).push(n);
  }
  const used = usedNpcNames();
  for (const [, list] of byName) {
    if (list.length < 2) continue;
    list.sort((a, b) => {
      const pa = /^[vr]/.test(a.id) ? 1 : 0, pb = /^[vr]/.test(b.id) ? 1 : 0;
      if (pa !== pb) return pa - pb;
      return (a.born || 0) - (b.born || 0) || String(a.id).localeCompare(String(b.id));
    });
    for (let i = 1; i < list.length; i++) {
      const n = list[i], old = n.n;
      const east = /\s/.test(old) && !old.includes('・');
      n.n = uniqueNpcName({ east, used });
      for (const c of pcMembers(n.fam))
        A.log(c, 'sys', `【名冊】公會發現眷族裡有兩個人都叫「${old}」。較晚登錄的那位改登記為「${n.n}」。`);
    }
  }
}
function seedBig() {
  for (const [k, N] of Object.entries(BIG_N)) {
    const pts = WD.FAMS[k].pts, fill = pts >= 100000 ? .95 : .8, have = W.npcs.filter((n) => alive(n) && n.fam === k).length;
    for (let i = have; i < Math.round(N * fill); i++) {
      const lv = vetLv(pts);
      const name = uniqueNpcName({ east: rnd() < .08 });
      const wt = pick(Object.keys(WD.WEAPN));
      const n = mkNpc([`v${++W.seq}`, name, k, lv, wt, pick(Object.keys(WD.PERS)), VET_STYLE[wt] || '動作俐落', pick(VET_INTRO), null, null]);
      if (rnd() < .45) { n.st = 'dun'; n.f = chooseFloor(n); n.left = 2 + Math.floor(rnd() * 6); }
      W.npcs.push(n);
    }
  }
}
// 資料表裡的具名 NPC：補缺、等級往上調（舊存檔的洛基／芙蕾雅要跟得上 SS）
function namedSync() {
  const byId = new Map(W.npcs.map((n) => [n.id, n]));
  for (const r of WD.NPCS) {
    const [id, , , lv] = r; let n = byId.get(id);
    if (!n) { n = mkNpc(r); if (n.fam !== 'thanatos' && rnd() < .45) { n.st = 'dun'; n.f = chooseFloor(n); n.left = 2 + Math.floor(rnd() * 6); } W.npcs.push(n); byId.set(id, n); continue; }
    if ((n.lv || 1) < lv) n.lv = lv;
    if (r[8] && !n.alias) { n.alias = r[8]; n.ruby = r[9] || ''; }
  }
}
// 舊存檔：SS 大眷族裡以前種的弱老成員一次拉到中堅水準（只動 seed 出來的 v*）
function ssPowMig() {
  if (W.ssPowMig) return; W.ssPowMig = 1;
  for (const k of ['loki', 'freya']) {
    for (const n of W.npcs) {
      if (!alive(n) || n.fam !== k || !/^v/.test(n.id) || (n.lv || 1) >= 4) continue;
      const r = hashK(n.id + 'ssp');
      n.lv = r < .2 ? 3 : r < .55 ? 4 : r < .85 ? 5 : 6;
    }
  }
}
function famRecruitDaily() {
  for (const k of Object.keys(WD.FAMS)) {
    if (k === 'hestia' || k === 'thanatos' || (pcMembers(k).length && !BIG.has(k))) continue; // 玩家在的眷族自己招；闇派閥不公開招人
    const have = W.npcs.filter((n) => alive(n) && n.fam === k).length;
    const lack = famTarget(k) - have; if (lack > 0 && rnd() < .5) for (let i = Math.ceil(lack / 12); i > 0; i--) registerRookie(k);
  }
}
function registerRookie(force) {
  const smallW = { hestia: 0, loki: 2, freya: 0, hephaestus: 3, ganesha: 4, miach: 2, dian: 3, takemikazuchi: 3, hermes: 3, demeter: 4, soma: 4, apollo: 3, goibniu: 3, njord: 3, ishtar: 3, thanatos: 0 };
  const ks = Object.keys(smallW); let r = rnd() * ks.reduce((a, k) => a + smallW[k], 0), fam = 'ganesha';
  for (const k of ks) { r -= smallW[k]; if (r <= 0) { fam = k; break; } }
  if (force) fam = force;
  const name = uniqueNpcName({ east: fam === 'takemikazuchi' || rnd() < .08 });
  const wt = pick(Object.keys(WD.WEAPN)), pers = pick(Object.keys(WD.PERS));
  const intro = fill(pick(WD.INTRO_ROOKIE), { n: name });
  const n = mkNpc([`r${++W.seq}`, name, fam, 1, wt, pers, WD.STYLE_ROOKIE[wt], intro, null, null]);
  n.exc = 0; n.born = clock().day;
  W.npcs.push(n); W.stat.rookies++;
  addNews(fill(pick(WD.NEWS.rookie), { n: name, fam: famN(fam), intro }), 'rookie');
}

// ---------------- 角色資料 ----------------
function initChar(c) {
  const d = c.wd = c.wd || {};
  d.v = 1; if (d.god === undefined) d.god = null;
  d.rep = d.rep || {}; d.guild = d.guild || 0; d.aff = d.aff || {}; d.met = d.met || {};
  d.titles = d.titles || []; d.alias = d.alias || ''; d.ruby = d.ruby || ''; if (d.titleNew === undefined) d.titleNew = null;
  d.bets = d.bets || []; if (d.meal === undefined) d.meal = null; d.hipot = d.hipot || 0; if (d.date === undefined) d.date = null;
  d.passed = d.passed || []; d.thanks = d.thanks || []; d.bpay = d.bpay || []; d.inbox = d.inbox || []; d.trial = d.trial || {};
  d.convAt = d.convAt || 0; d.trialCd = d.trialCd || 0; d.dc = d.dc || 0; if (d.exp === undefined) d.exp = null;
  d.cnt = d.cnt || {}; d.treat = d.treat || {}; d.ver = d.ver || 1; d.soma = d.soma || 0; d.phK = d.phK || 0; d.rumor = d.rumor || null;
  // 伺服器重開時還在怪物祭／鬥技場：送回地面
  if (c.loc && c.loc.f === 0) { c.loc = { town: true }; c.state = 'town'; c.mons = []; c.trip = null; }
  return d;
}
const wdOf = (c) => c.wd || initChar(c);
const repOf = (c, k) => wdOf(c).rep[k] || 0;
function addRep(c, k, dv) {
  if (!WD.FAMS[k] || !dv) return;
  const r = wdOf(c).rep;
  r[k] = r1(clamp((r[k] || 0) + dv, -100, 100));
  // 牽連：跟這個眷族要好的跟著上升、敵對的下降
  if (Math.abs(dv) >= 2) for (const [o, rv] of Object.entries(WD.FAMS[k].rel || {})) {
    if (o === k || !WD.FAMS[o]) continue;
    if (rv >= 40) r[o] = r1(clamp((r[o] || 0) + dv * .25, -100, 100));
    else if (rv <= -40) r[o] = r1(clamp((r[o] || 0) - dv * .25, -100, 100));
  }
  wdOf(c).ver++;
}
const addGuild = (c, dv) => { const d = wdOf(c); d.guild = r1(clamp(d.guild + dv, -100, 100)); d.ver++; };
// 主神之間的關係（玩家的主神 → 對方）
const relGod = (c, k) => { const g = wdOf(c).god; return g && WD.FAMS[g] ? (WD.FAMS[g].rel || {})[k] || 0 : 0; };
function affOf(c, n) {
  const d = wdOf(c);
  if (d.aff[n.id] != null) return d.aff[n.id];
  return clamp(Math.round(repOf(c, n.fam) * .4 + relGod(c, n.fam) * .2 + (d.god === 'soma' ? -10 : 0) + (d.god && d.god === n.fam ? 25 : 0)), -100, 100);
}
function addAff(c, n, dv) {
  const d = wdOf(c);
  const k = dv > 0 && d.god === 'ishtar' ? 1.5 : 1;
  d.aff[n.id] = Math.round(clamp(affOf(c, n) + dv * k, -100, 100));
  d.met[n.id] = 1; d.ver++;
}
const meet = (c, n) => { const d = wdOf(c); if (!d.met[n.id]) { d.met[n.id] = 1; d.ver++; return true; } return false; };

// ---------------- 眷族 ----------------
const ptsRank = (pts) => { let r = 'I'; for (const [k, v] of WD.FRANK) if (pts >= v) r = k; return r; };
// 家人的等級（NPC 家人＋玩家）
const famLvs = (k) => [...npcMembers(k).map((n) => n.lv || 1), ...pcMembers(k).map((c) => c.lv || 1)];
const gateOk = (r, L) => { const G = WD.FRANK_GATE[r]; return !G || G.some((set) => set.every(([lv, n]) => L.filter((x) => x >= lv).length >= n)); };
// 眷族等級：點數夠、而且家人夠強（大眷族不受家人門檻限制）。k 沒給就只看點數
const rankOf = (pts, k) => {
  const pr = ptsRank(pts); if (!k || BIG.has(k)) return pr;
  const L = famLvs(k); let r = 'I';
  for (const [rk] of WD.FRANK) { if (WD.FRANK.findIndex(([x]) => x === rk) > WD.FRANK.findIndex(([x]) => x === pr)) break; if (!gateOk(rk, L)) break; r = rk; }
  return r;
};
// 下一階還差的家人（文字）；點數也不夠時回 null
const gateMiss = (k) => {
  const s = famState(k), i = WD.FRANK.findIndex(([r]) => r === rankOf(s.pts, k)), nx = WD.FRANK[i + 1]; if (!nx || BIG.has(k)) return null;
  const G = WD.FRANK_GATE[nx[0]], L = famLvs(k); if (!G || gateOk(nx[0], L)) return null;
  return G.map((set) => set.filter(([lv, n]) => L.filter((x) => x >= lv).length < n).map(([lv, n]) => `${n} 位 Lv.${lv} 以上（現在 ${L.filter((x) => x >= lv).length}）`).join('、')).join('，或 ');
};
const famState = (k) => ensure().fam[k];
function famPts(k, n) { const s = famState(k); if (!s) return; if (n > 0) n *= s.pts >= 50000 ? .4 : s.pts >= 24000 ? .6 : 1; // 越上面越難爬：A 以上的點數打折，S→SS 要很久
  const before = s.rankSeen || rankOf(s.pts, k); s.pts = Math.max(0, Math.round(s.pts + n)); const after = rankOf(s.pts, k); s.rankSeen = after;
  if (after !== before && n > 0) addNews(`公會把${famN(k)}的等級從 ${before} 調升到 ${after}。`, 'fam', true); }
const CMD = () => require('./command'); // W3 指揮
const npcMembers = (k) => ensure().npcs.filter((n) => isMember(n, k));
const pcMembers = (k) => chars().filter((o) => o.wd && o.wd.god === k);
const memberCap = (k) => { const h = famState(k).home; return WD.CAP[clamp(h.hall || 0, 0, WD.CAP.length - 1)] + 2 * (h.guest || 0); };
function famPower(k) {
  let p = Math.sqrt(famState(k).pts) * 2;
  for (const n of npcMembers(k)) p += n.lv * n.lv * 10;
  for (const o of pcMembers(k)) p += (o.lv || 1) * (o.lv || 1) * 12;
  return Math.max(5, p);
}
const homeOf = (c) => { const g = wdOf(c).god; return g ? famState(g).home : null; };
const homeLv = (c, k) => { const h = homeOf(c); return h ? h[k] || 0 : 0; };
H.on('potCapAdd', (c) => 2 * clamp(homeLv(c, 'pharmacy'), 0, 3)); // 眷族藥房：每級腰包 +2

// 加入條件：null 可以；字串是原因
function joinWhy(c, k) {
  const F = WD.FAMS[k], d = wdOf(c); if (!F) return '沒有這個眷族。';
  const J = F.join || {};
  if (J.closed) return '這個眷族不收人。';
  if (d.god === k) return '你已經是成員了。';
  const chk = (j) => {
    if (j.lv && (c.lv || 1) < j.lv) return `要 Lv.${j.lv}`;
    if (j.rep != null && repOf(c, k) < j.rep) return `聲望要 ${j.rep}（現在 ${Math.round(repOf(c, k))}）`;
    if (j.guild != null && d.guild < j.guild) return `公會評價要 ${j.guild}（現在 ${Math.round(d.guild)}）`;
    if (j.skills && (c.skills || []).length < j.skills) return `要覺醒 ${j.skills} 個技能`;
    return null;
  };
  let why = chk({ lv: J.lv, rep: J.rep, guild: J.guild });
  if (why && J.alt && !chk(J.alt)) why = null;
  if (why) return why;
  if (J.trial && !d.trial[k]) return '要先通過入團考驗';
  return null;
}

// ---------------- 家人：家計簿、被找麻煩、招募 ----------------
const rankIdx = (pts, k) => Math.max(0, WD.FRANK.findIndex(([r]) => r === rankOf(pts, k)));
const homeName = (k) => { const s = famState(k); return `${famN(k)}的${WD.HOME.hall.lvN[clamp(s.home.hall || 0, 0, WD.HOME.hall.max)]}`; };
const avail = (n) => alive(n) && n.st !== 'hurt' && n.st !== 'exp' && n.st !== 'party' && !inParty(n.id) && !n.trap;
// 每個世界日 0 時：結算昨天（家計簿）、眷族點數、被找麻煩
function familyDaily(k, day) {
  const s = famState(k), ms = npcMembers(k), t = s.today;
  harassDaily(k, s, ms);
  // 眷族點數：人多、在外面拚的人多，等級就爬得快
  let pts = 0;
  for (const n of ms) pts += jobOf(n) === 'dun' ? n.lv : n.lv / 2; // 2026-12-07 減半
  if ((s.home.hall || 0) >= 2) pts += (s.home.hall - 1) * 10;
  if (hasMs(s, 10)) pts += 10; if (hasMs(s, 25)) pts += 20;
  if (pts) famPts(k, pts);
  const herb = t.herb || 0;
  const e = { d: day - 1, dun: Math.round(t.dun), work: Math.round(t.work), mats: t.mats, herb, hurt: t.hurt.slice(0, 5), lv: t.lv.slice(0, 5), harass: t.harass, pts, n: ms.length, full: !!t.full };
  s.ledger.push(e); if (s.ledger.length > 7) s.ledger.shift();
  s.today = newToday();
  const sum = e.dun + e.work;
  const parts = [];
  if (sum) parts.push(`家人交來 ₣${fmt(sum)}`);
  if (e.mats) parts.push(`倉庫多了 ${e.mats} 個素材`);
  if (e.lv.length) parts.push(`${e.lv.join('、')}！`);
  if (e.hurt.length) parts.push(`${e.hurt.join('、')} 受傷了`);
  if (parts.length) {
    const star = pick(ms.filter((n) => alive(n) && n.st !== 'hurt'));
    const homePool = star && WD.HOME_DAY && (WD.HOME_DAY[star.pers] || WD.HOME_DAY._);
    const homeBit = homePool ? ` ${fill(pick(homePool), { n: star.n })}` : '';
    for (const c of pcMembers(k)) A.log(c, 'sys', `【家計簿・第 ${e.d} 天】${parts.join('，')}。（眷族點數 +${pts}）${homeBit}`);
  }
}
function harassDaily(k, s, ms) {
  const ri = rankIdx(s.pts, k);
  if (ms.length < 3 && ri < 2) return;               // 還沒什麼名氣：沒人理你
  const pcs = pcMembers(k), rel = WD.FAMS[k].rel || {};
  const foes = Object.keys(WD.FAMS).filter((o) => o !== k && o !== 'thanatos' && ((rel[o] || 0) <= -30 || pcs.some((c) => repOf(c, o) <= -20)));
  const guards = ms.filter((n) => jobOf(n) === 'guard' && avail(n));
  let p = .12 + .03 * Math.min(6, ms.length / 3) + .04 * Math.min(4, foes.length) + .02 * ri;
  if (hasMs(s, 15)) p *= .5;
  p *= Math.max(.4, 1 - .15 * guards.length);
  if (rnd() >= p) return;
  const who = foes.length && rnd() < .8 ? pick(foes) : null;
  const whoN = who ? `${famN(who)}的人` : pick(['一群地痞', '幾個喝醉的冒險者', '來路不明的傢伙']);
  const home = homeName(k);
  const gp = guards.reduce((a, n) => a + n.lv * (1 + .25 * (s.home.training || 0)) * (n.role === 'front' ? 1.3 : 1), 0);
  const threat = 1.5 + ri * .4 + (who && BIG.has(who) ? 2 : 0);
  if (guards.length && rnd() < gp / (gp + threat)) {
    const g = pick(guards); g.exc += 6; npcLevel(g);
    const txt = fill(pick(WD.HARASS.repel), { who: whoN, home, n: g.n });
    addNews(txt, 'fam'); s.today.harass = { ok: true, s: txt };
    for (const c of pcs) { addAff(c, g, 2); A.log(c, 'sys npc', `【本部】${txt}`); }
    if (who) { const key = pairKey(k, who); W.tension[key] = r1((W.tension[key] || 0) + 4); }
    return;
  }
  const r = rnd(); let txt;
  const tg = ms.filter((n) => avail(n) && ['work', 'town', 'tav', 'guard'].includes(n.st));
  if (r < .35 && s.fund >= 1000) { const v = Math.round(Math.min(s.fund * (.05 + rnd() * .07), 2000 + 2000 * ri)); s.fund -= v; txt = fill(pick(WD.HARASS.theft), { home, v: fmt(v) }); }
  else if (r < .7 && s.fund >= 300) { const v = Math.round(Math.min(s.fund, 300 + rnd() * 700 + ri * 300)); s.fund -= v; txt = fill(pick(WD.HARASS.vandal), { who: whoN, home, v: fmt(v) }); }
  else if (tg.length && r >= .7) { const n = pick(tg); n.st = 'hurt'; n.rest = 6 + Math.floor(rnd() * 8); n.job = n.job || 'dun'; txt = fill(pick(WD.HARASS.ambush), { who: whoN, n: n.n }); }
  else { txt = fill(pick(WD.HARASS.graffiti), { who: whoN, home }); famPts(k, -10); }
  addNews(txt, 'fam'); s.today.harass = { ok: false, s: txt };
  for (const c of pcs) {
    inbox(c, `【本部】${txt}${guards.length ? '（駐守的家人沒擋下來）' : ''}`, 'danger ev');
    // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
    if (!(c.loc && c.loc.town)) c.harassEcho = { day: clock().day, s: txt };
  }
}
// 本部被鬧：第一次回地面公會門口一句（只敘事；inbox 已發過）
function harassEcho(c) {
  const e = c.harassEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.harassEcho = null; return; }
  c.harassEcho = null;
  A.log(c, 'sys', `【本部】路過北大街時，熟識的商販叫住你遞來口信：「快回你們家看看——」${e.s}`);
}
// 招募告示：花錢在公會貼告示，半天內會有人來應徵
const recruitCost = (k) => 1000 + 300 * npcMembers(k).length;
function makeApplicant(k) {
  const name = uniqueNpcName({ east: k === 'takemikazuchi' || rnd() < .1 });
  const wt = pick(Object.keys(WD.WEAPN)), pers = pick(Object.keys(WD.PERS)), lv = rnd() < .15 ? 2 : 1;
  const a = { id: `r${++W.seq}`, n: name, lv, wt, pers, style: WD.STYLE_ROOKIE[wt], intro: pick(WD.APPLY_LINE), until: W.sec + DAY, exc: rollNpcExc(lv, 'recruit') };
  a.role = roleOf(a);
  a.gq = rollNpcGearQ(lv, 'recruit', a.id);
  a.scoutCh = 'recruit';
  return a;
}
function recruitHour() {
  for (const [k, s] of Object.entries(W.fam)) {
    if (s.apps.length) s.apps = s.apps.filter((a) => a.until > W.sec);
    if (!s.rec || W.sec < s.rec.at) continue;
    const q = s.rec.q; s.rec = null;
    for (let i = 0; i < q; i++) s.apps.push(makeApplicant(k));
    s.apps = s.apps.slice(-12);
    for (const c of pcMembers(k)) {
      inbox(c, `【招募】看到公會告示的 ${q} 個人上門應徵了。`, 'loot ev');
      // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
      if (!(c.loc && c.loc.town)) c.recruitEcho = { day: clock().day, q };
    }
  }
}
// 招募應徵上門：第一次回地面本部門口一句（只敘事；inbox 已發過）
function recruitEcho(c) {
  const e = c.recruitEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.recruitEcho = null; return; }
  c.recruitEcho = null;
  A.log(c, 'sys', e.q === 1
    ? '【招募】本部門口站著一名拿著公會介紹信的冒險者，家人朝你使了個眼色：「告示見效了。」'
    : `【招募】本部門口已經排了 ${e.q} 個人，有人正搓著手打量門牌：「這裡在招人對吧？」`);
}
// 獵頭（2026-12-07 使用者提議）：花錢請人去找正在找眷族的冒險者，當場知道找到誰（越貴越有機會遇到高手）
const SCOUT = {
  tavern: { n: '酒館打聽', d: '請酒館老闆幫忙留意，有沒有人在找新的眷族。', cost: 5000, w: { 1: 85, 2: 15 } },
  broker: { n: '情報屋', d: '付錢給巷子裡的情報屋，打聽身手不錯、正在找家的人。', cost: 50000, w: { 1: 30, 2: 52, 3: 15, 4: 3 } },
  hermes: { n: '赫爾墨斯的門路', d: '透過赫爾墨斯眷族的人脈，找離開原本眷族、正在尋覓新家的高手。人脈廣，多找幾次總會撞上 Lv.4 以上的。', cost: 500000, w: { 2: 35, 3: 45, 4: 17, 5: 3 }, pity: 10 },
};
const SCOUT_LINE = {
  1: ['聽說你們在找人？我什麼都願意學。', '酒館老闆叫我來的。我……還很弱，但不會偷懶。'],
  2: ['之前的眷族解散了。我還想繼續往下走。', '我有一點經驗，不會拖累你們。'],
  3: ['原本的主神回天界了。……我想找個值得託付背後的地方。', '中層我自己走過。讓我看看你們的本事。'],
  4: ['我在深處待了很多年。累了，想換個能好好睡覺的家。', '情報屋說你們出得起價錢。也說你們值得。'],
  5: ['……別誤會，我不是來找人照顧的。我是來找值得照顧的人。', '赫爾墨斯那傢伙說，這裡有有趣的人。'],
};
function makeScouted(k, lv, preferHeal, ch = 'broker') {
  const a = makeApplicant(k);
  a.lv = lv; a.scout = 1; a.scoutCh = ch;
  // 眷族缺治療時，獵頭偏向找治療／法杖（不改價、不加速玩家成長）
  if (preferHeal && rnd() < .7) {
    a.wt = 'staff';
    a.pers = pick(['gentle', 'timid', 'serious', 'lazy']);
  }
  a.style = lv >= 2 ? (VET_STYLE[a.wt] || '動作俐落') : WD.STYLE_ROOKIE[a.wt];
  a.intro = pick(SCOUT_LINE[lv]);
  if (lv >= 2) { const t = npcTitle(a); a.alias = t.title; a.ruby = t.ruby; } // 挖角來的老手早就有二つ名了
  a.until = W.sec + DAY * (lv >= 3 ? 48 : 8); // 現實 24 小時／4 小時（花大錢找來的人，等得比較久）
  a.role = preferHeal && a.wt === 'staff' && rnd() < .75 ? 'heal' : roleOf(a);
  a.exc = rollNpcExc(lv, ch);
  a.gq = rollNpcGearQ(lv, ch, a.id);
  return a;
}
function hire(c, k, a) {
  const n = mkNpc([a.id, a.n, k, a.lv, a.wt, a.pers, a.style, a.intro, a.alias || null, a.ruby || null]);
  const ch = a.scoutCh || (a.scout ? 'broker' : 'recruit');
  // 保留應徵時滾好的偉業／裝備品級（以前強制 exc=0 → 看起來像剛達標的雜魚）
  n.exc = a.exc > 0 ? a.exc : rollNpcExc(a.lv, ch);
  n.gq = a.gq > 0 ? a.gq : rollNpcGearQ(a.lv, ch, a.id);
  if (a.scout) n.scout = 1;
  n.born = clock().day; n.role = a.role; n.job = 'dun';
  if (a.sch) { n.sch = a.sch; n.pot = a.pot; n.potK = a.potK; } // 學區畢業生
  W.npcs.push(n); W.stat.rookies++;
  meet(c, n); addAff(c, n, 10);
  addNews(`${a.n} 看到告示，加入了${famN(k)}。${godN(k)}：「歡迎回家！」`, 'fam');
  return n;
}
// 家人養傷結束：自家冒險者一句（只動敘事；受傷上新聞時回來卻沒感覺）
function hurtBackSay(n, inPt) {
  for (const c of pcMembers(n.fam))
    A.log(c, 'sys npc', inPt
      ? `【家人】${n.n} 在隊伍裡站穩了：「……還能打。」`
      : `【家人】${n.n} 的傷養好了，又出現在本部。「……我回來了。」`);
}
// 約好一起下地城卻過期：回地面才結——只敘事、不扣好感（忙起來很容易錯過）
function dateMiss(c) {
  const d = wdOf(c); if (!d || !d.date || !(d.date.day < clock().day - 1)) return;
  const n = npcById(d.date.id); d.date = null; d.ver++;
  if (!n) return;
  if (!alive(n)) { A.log(c, 'sys npc', `你想起跟 ${n.n} 的約定——可是已經來不及了。`); return; }
  A.log(c, 'sys npc', `${n.n} 在公會附近等過你一陣子，後來自己下去了。「……算了，下次再說。」`);
}
// 宴會隔天回地面：酒館／本部一句宿醉（只敘事；好感已在辦宴時加過，不再動）
function feastEcho(c) {
  const d = wdOf(c); if (!d || !d.god) return;
  const s = famState(d.god); if (s.feastD == null || clock().day !== s.feastD + 1) return;
  if (c.feastEchoSaw === s.feastD) return;
  c.feastEchoSaw = s.feastD;
  A.log(c, 'sys npc', `【宴會】${WD.TAVERN.n}還飄著酒氣。同眷族的人揉著太陽穴：「昨天……真的有夠吵。」`);
}
// 入團考驗結束後第一次回地面：鬥技場外一句（通過／失敗；只敘事）
function trialEcho(c) {
  const d = wdOf(c); if (!d || !d.trialEcho) return;
  const e = d.trialEcho; d.trialEcho = null; d.ver++;
  A.log(c, 'sys', e.how === 'win'
    ? `【入團考驗】鬥技場外的風還帶著汗味。${godN(e.fam)}那扇門，現在真的開著了——想加入的話，去找${famN(e.fam)}就行。`
    : `【入團考驗】鬥技場的門關上了。${godN(e.fam)}那邊，大概還要等一天才能再敲門。`);
}
// 改宗隔天回地面／本部：走廊還陌生一句（只敘事；舊神告別與新神迎新已在當日說過）
function convEcho(c) {
  const d = wdOf(c); if (!d || d.convEcho == null || !d.god) return;
  if (clock().day !== d.convEcho + 1) return;
  if (c.convEchoSaw === d.convEcho) return;
  c.convEchoSaw = d.convEcho;
  A.log(c, 'sys npc', `【改宗】本部的走廊還有點陌生。${godN(d.god)}：「……安頓好了嗎？從今天起，這裡是你的家。」`);
}

// ---------------- 加成（PERK）----------------
function perkStats(c, o) {
  const d = c.wd; if (!d) return;
  const add = (k, v) => { o[k] = (o[k] || 0) + v; };
  const g = d.god, hi = Math.max(0, (c.lv || 1) - 2); // Lv.3+ 眷族特色隨等級成長（保 Lv.1–2 紅線）
  if (g === 'takemikazuchi') { add('masteryK', .25); add('block', .03 + .01 * hi); if (hi) add('skillDmg', .03 * hi); }
  else if (g === 'loki') { add('critDmg', .1 + .04 * hi); if (hi) add('vsStrong', .03 * hi); }
  else if (g === 'freya') { add('dropK', .2); if (hi) { add('crit', .01 * hi); add('atkPct', .02 * hi); add('magPct', .02 * hi); } }
  else if (g === 'miach') { add('potionHeal', .08 + .04 * hi); if (hi) { add('healPow', .06 * hi); add('stRes', .04 * hi); } }
  else if (g === 'dian') { if (hi) { add('healPow', .08 * hi); add('hpPct', .025 * hi); add('stRes', .05 * hi); } }
  else if (g === 'hestia') { if (hi) { add('hpPct', .03 * hi); add('regenPct', .001); } }
  else if (g === 'hermes') { add('travel', .2); if (hi) { add('evade', .01 * hi); add('stairs', .06 * hi); add('val', .03 * hi); } }
  else if (g === 'njord') { add('travel', .15); if (hi) { add('dropK', .04 * hi); add('val', .03 * hi); } }
  else if (g === 'hephaestus' || g === 'goibniu') { if (hi) { add('skillDmg', .025 * hi); add('defPct', .03 * hi); } }
  else if (g === 'demeter') { if (hi) { add('hpPct', .03 * hi); add('val', .04 * hi); } }
  else if (g === 'apollo' && W) { const p = clock().part; if (p === '晨' || p === '午') add('atkPct', .06 + .025 * hi); if (hi) add('critDmg', .03 * hi); }
  { const F = g && WD.FAMS[g]; if (F && F.ps) for (const [k, v] of Object.entries(F.ps)) add(k, v * (1 + .25 * hi)); } // 新眷族加成同樣隨等級成長
  if (g && W) { const t = famState(g).home.training; if (t) add('defPct', .03 * t); }
  if (d.meal && Object.hasOwn(WD.MEALS, d.meal.k)) for (const [k, v] of Object.entries(WD.MEALS[d.meal.k].s)) add(k, v);
}
const keepFrac = (c) => { const d = c.wd; if (!d || !d.god) return 0; return Math.min(.8, (d.god === 'hestia' ? .5 : 0) + .15 * homeLv(c, 'storage')); };

// ---------------- 市場 ----------------
function priceK(c, name, preview) {
  ensure();
  let k = 1;
  if (LIVE && W.mkt[name]) { k *= W.mkt[name]; if (!preview) W.mkt[name] = Math.max(.6, W.mkt[name] - .005); }
  const g = c.wd && c.wd.god;
  if (g === 'soma') k *= 1.12;
  if (g === 'goibniu' && HARD.test(name)) k *= 1.15;
  k *= 1 + clamp((c.wd ? c.wd.guild : 0), -100, 100) / 1000;
  return k;
}
function marketHour() {
  for (const m of Object.keys(W.mkt)) W.mkt[m] = r1x(clamp(W.mkt[m] + (1 - W.mkt[m]) * .05 + (rnd() - .5) * .02, .6, 1.6));
}
const r1x = (x) => Math.round(x * 1000) / 1000;
function marketShock(mats, dv, why, good) {
  for (const m of mats) W.mkt[m] = r1x(clamp((W.mkt[m] || 1) + dv, .6, 1.6));
  if (mats.length) addNews(fill(pick(good ? WD.NEWS.market_rise : WD.NEWS.market_crash), { m: mats.slice(0, 3).join('」「'), why }), 'mkt');
}

// ---------------- 公會懸賞 ----------------
function monVal(k, f) {
  const b = D.MON[k]; if (!b) return 10;
  return b.val * D.floorK(f) * D.VAL_K * D.earlyK(f) + (D.DROPS[k] || []).reduce((a, [, v, p]) => a + Math.max(1, Math.round(v * D.VAL_K)) * p, 0);
}
// 這層打一小時大概能賺多少（每小時約 600 隻 × 平均價值，含掉落）：懸賞照這個開價，才不會被平常的收入淹掉
function floorHourV(f) {
  const ks = [...new Set(D.FLOORS[f].areas.flatMap((a) => a.mons))];
  return 600 * ks.reduce((a, k) => a + monVal(k, f), 0) / ks.length;
}
// 獎金：打怪 25 隻 ≈ 這層 24 分鐘的收入；素材照數量；強化種一隻 ≈ 36 分鐘，另外附強化石
function bountyRew(b) {
  const h = floorHourV(b.f);
  b.rew = Math.round((b.kind === 'kill' ? h * .4 * b.n / 25 : b.kind === 'mat' ? h * (.25 + b.n * .03) + (MAT_BASE[b.m] || 0) * b.n * 4 : h * .6 * b.n) / 10) * 10;
  if (b.kind === 'elite') b.stone = b.n;
  b.v2 = 1;
}
function bountyFloor() {
  const fs_ = chars().map((o) => o.maxFloor || 1);
  if (fs_.length && rnd() < .8) { const m = pick(fs_); return clamp(m - Math.floor(rnd() * 3), 1, D.MAX_FLOOR); }
  return 1 + Math.floor(rnd() * 12);
}
function newBounty() {
  const f = bountyFloor(), r = rnd(), issuers = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && k !== 'hestia');
  const fam = rnd() < .3 ? 'guild' : pick(issuers);
  const who = fam === 'guild' ? '公會' : famN(fam);
  const b = { id: 'b' + (++W.seq), f, fam, n: 0, rew: 0, prog: {}, npc: null, done: null, until: W.sec + DAY * (2 + Math.floor(rnd() * 2)), npcAt: W.sec + DAY * .6 }; // npcAt：貼出來之後 NPC 晚一點才開始搶（PLAYTEST E13）
  if (r < .55) {
    const ks = [...new Set(D.FLOORS[f].areas.flatMap((a) => a.mons))], k = pick(ks);
    b.kind = 'kill'; b.k = k; b.n = 15 + Math.floor(rnd() * 5) * 5;
    
    b.txt = fill(pick(WD.BOUNTY_TXT.kill), { fam: who, m: D.MON[k].n, f });
    b.goal = `在 B${f} 打倒 ${D.MON[k].n} ${b.n} 隻`;
  } else if (r < .88) {
    const m = pick(F_MATS[f]);
    b.kind = 'mat'; b.m = m; b.n = 3 + Math.floor(rnd() * 6);
    
    b.txt = fill(pick(WD.BOUNTY_TXT.mat), { fam: who, m });
    b.goal = `交出「${m}」${b.n} 個`;
  } else {
    b.kind = 'elite'; b.n = 1 + (rnd() < .3 ? 1 : 0);
    
    b.txt = fill(pick(WD.BOUNTY_TXT.elite), { fam: who, f });
    b.goal = `在 B${f} 以下打倒強化種 ${b.n} 隻`;
  }
  b.who = who;
  bountyRew(b);
  W.bounties.push(b);
}
function bountyHour() {
  for (const b of W.bounties) {
    if (b.done) continue;
    if (!b.v2) bountyRew(b); // 舊的懸賞照新的價碼重開
    if (W.sec > b.until) { b.done = { exp: true }; if (b.nat) { addNews(`${WD.NATIONS[b.nat].n}的收購單到期了，沒人交貨——他們的商隊改去別的城市收。`, 'mkt'); bountyBuyExpire(b); } continue; }
    // NPC 也在搶：同一層附近的 NPC 裡有一個「對手」在累積進度
    const here = W.npcs.filter((n) => n.st === 'dun' && Math.abs(n.f - b.f) <= 1 && !(b.kind === 'elite' && n.f < b.f));
    if (!here.length) continue;
    if (!b.npc || (!here.some((n) => n.id === b.npc.id) && rnd() < .25)) b.npc = { id: pick(here).id, p: b.npc ? b.npc.p * .5 : 0 };
    const n = npcById(b.npc.id); if (!here.includes(n)) continue;
    if (b.npcAt && W.sec < b.npcAt) continue;
    b.npc.p += b.kind === 'elite' ? (rnd() < .03 * n.lv ? 1 : 0) : b.kind === 'lord' ? (rnd() < .01 * n.lv ? 1 : 0) : b.n * (.04 + .03 * rnd());
    if (b.npc.p >= b.n) {
      b.done = { npc: n.id }; n.money += b.rew;
      if (b.kind === 'lord' && W.eco && W.eco[b.key]) { W.eco[b.key].p = 0; W.eco[b.key].lord = 0; }
      addNews(`${n.n}（${famN(n.fam)}）搶先完成了懸賞「${b.goal}」，拿走了 ₣${fmt(b.rew)}。`, 'bounty');
      bountyNpcSnatch(b, n);
    }
  }
  // 結束超過半天的拿掉；補到 4 個
  W.bounties = W.bounties.filter((b) => !b.done || (b.doneAt = b.doneAt || W.sec) > W.sec - DAY / 2);
  ecoBounty();
  while (W.bounties.filter((b) => !b.done && b.kind !== 'lord').length < 4) newBounty();
}
// 有在追的人：inbox；地城錯過的回地面再結一句（只敘事）
function bountyNpcSnatch(b, n) {
  for (const c of chars()) {
    const had = (b.prog && (b.prog[c.id] || 0) > 0) || (b.kind === 'mat' && b.m && ((c.mats || {})[b.m] || 0) > 0);
    if (!had) continue;
    inbox(c, `【懸賞】你在追的「${b.goal}」被 ${n.n}（${famN(n.fam)}）搶先完成了。`, 'sys');
    if (!(c.loc && c.loc.town)) c.snatchEcho = { day: clock().day, goal: b.goal, who: n.n, fam: famN(n.fam) };
  }
}
// NPC 搶懸賞：第一次回地面公會懸賞板一句（只敘事；inbox 已發過）
function snatchEcho(c) {
  const e = c.snatchEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.snatchEcho = null; return; }
  c.snatchEcho = null;
  A.log(c, 'sys', `【懸賞】公會懸賞板那張「${e.goal}」被劃掉了。有人嘀咕：「${e.who}（${e.fam}）先到了。」`);
}
// 外國收購到期：有貨／在追的人 inbox；地城錯過的回地面再結一句（只敘事，不退錢、不加聲望）
function bountyBuyExpire(b) {
  const nat = WD.NATIONS[b.nat]; if (!nat) return;
  for (const c of chars()) {
    const had = (b.prog && (b.prog[c.id] || 0) > 0) || (b.m && ((c.mats || {})[b.m] || 0) > 0);
    if (!had) continue;
    inbox(c, `【收購】${nat.n}的收購單「${b.goal}」到期了——商隊改去別的城市收。`, 'sys');
    if (!(c.loc && c.loc.town)) c.buyExpEcho = { day: clock().day, goal: b.goal, nat: nat.n, m: b.m };
  }
}
function buyExpEcho(c) {
  const e = c.buyExpEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.buyExpEcho = null; return; }
  c.buyExpEcho = null;
  A.log(c, 'sys', `【收購】公會懸賞板那張「${e.goal}」被撕下來了。櫃檯嘀咕：「${e.nat}的商隊不等了。」${e.m ? `你袋裡的「${e.m}」只好另找買家。` : ''}`);
}
function bountyDone(c, b) {
  const g = wdOf(c).god, k = g === 'ganesha' ? 1.3 : 1, v = Math.round(b.rew * k);
  b.done = { cid: c.id, name: c.name }; b.doneAt = W.sec;
  addNews(`${c.name} 完成了懸賞「${b.goal}」！`, 'bounty');
  if (b.stone) { c.ws.enh = (c.ws.enh || 0) + b.stone; c.invVer++; A.log(c, 'loot q-named', `委託人另外塞了 ${b.stone} 顆強化石給你。`); }
  if (b.fam !== 'guild') addRep(c, b.fam, 5);
  if (b.nat && natW()[b.nat]) { natW()[b.nat].rel = clamp(natW()[b.nat].rel + 4, -100, 100); A.log(c, 'sys', `${WD.NATIONS[b.nat].n}的商人點了點貨：「好貨。下次還找你。」`); }
  addGuild(c, 3);
  if (g) famPts(g, 30);
  return v;
}

// ---------------- 戰爭遊戲 ----------------
const pairKey = (a, b) => [a, b].sort().join('|');
function hostilePairs() {
  const out = [], ks = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && k !== 'hestia');
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = ks[i], b = ks[j], r = Math.min((WD.FAMS[a].rel || {})[b] ?? 0, (WD.FAMS[b].rel || {})[a] ?? 0);
    if (r <= -30 && npcMembers(a).length && npcMembers(b).length) out.push([a, b, r]);
  }
  return out;
}
const busy = (k) => W.wars.some((w) => w.phase !== 'done' && (w.a === k || w.b === k));
function tensionHour() {
  for (const [a, b, r] of hostilePairs()) {
    const key = pairKey(a, b);
    let t = (W.tension[key] || 0) + (-r / 100) * (.25 + rnd() * .4);
    if (rnd() < .012) { t += 10; addNews(fill(pick(WD.NEWS.fight), { a: famN(a), b: famN(b), f: 3 + Math.floor(rnd() * 15) }), 'fight'); }
    W.tension[key] = r1(t);
    if (t >= 100 && !busy(a) && !busy(b) && !W.wars.some((w) => w.phase !== 'done' && !w.pc)) declareWar(a, b, false);
  }
}
function declareWar(a, b, pc) {
  const pa = Math.pow(famPower(a), 1.3), pb = Math.pow(famPower(b), 1.3), p = pa / (pa + pb);
  const rule = pick(WD.WAR_RULE), cause = pick(WD.WAR_CAUSE);
  const w = { id: 'w' + (++W.warSeq), a, b, pc, rule: rule.k, ruleN: rule.n, ruleD: rule.d, cause, p: r1x(clamp(p, .05, .95)), phase: pc ? 'ask' : 'bet',
    until: W.sec + (pc ? DAY : DAY * 1.5), at: clock().day };
  if (!pc) { w.odds = { a: r1(Math.max(1.05, .92 / w.p)), b: r1(Math.max(1.05, .92 / (1 - w.p))) }; }
  W.tension[pairKey(a, b)] = 0;
  W.wars.push(w);
  addNews(pc ? `【宣戰】${godN(a)}向${famN(b)}提出了戰爭遊戲！理由是「${cause}」。` : `【戰爭遊戲】${famN(a)} 對 ${famN(b)}！${cause}。規則：${rule.n}。全城開放下注！`, 'war', true);
  if (!pc) warDecNotify(w);
  return w;
}
// NPC 戰爭遊戲開盤：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；下注照舊）
function warDecNotify(w) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, `【戰爭遊戲】${famN(w.a)} 對 ${famN(w.b)}！${w.cause}。規則：${w.ruleN}。全城開放下注。`, 'sys ev');
    if (!(c.loc && c.loc.town)) c.warDecEcho = { day: clock().day, a: famN(w.a), b: famN(w.b), rule: w.ruleN, cause: w.cause };
  }
}
function warDecEcho(c) {
  const e = c.warDecEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.warDecEcho = null; return; }
  c.warDecEcho = null;
  A.log(c, 'sys', `【戰爭遊戲】鬥技場外擠滿人在喊賠率。「${e.a}對${e.b}——${e.rule}。」有人跺腳：「${e.cause}！」`);
}
// 神會強行通過：雙方有眷族的人 inbox（宣戰方原本沒信）；地城錯過的回地面再結一句（只敘事）
function warForceNotify(w) {
  for (const c of chars()) {
    const g = wdOf(c).god; if (g !== w.a && g !== w.b) continue;
    inbox(c, g === w.b
      ? `【戰爭遊戲】神會強行通過了${godN(w.a)}的宣戰。半天後開戰。`
      : `【戰爭遊戲】${famN(w.b)}沒有回應，神會強行通過了宣戰。半天後開戰。`, 'danger ev');
    if (!(c.loc && c.loc.town)) c.warForceEcho = { day: clock().day, a: famN(w.a), b: famN(w.b), side: g === w.a ? 'a' : 'b', godA: godN(w.a) };
  }
}
function warForceEcho(c) {
  const e = c.warForceEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.warForceEcho = null; return; }
  c.warForceEcho = null;
  A.log(c, 'sys', e.side === 'b'
    ? `【戰爭遊戲】本部長廊裡腳步匆匆，信差把火漆拆開遞到你面前：「神會剛強行通過了${e.godA}的宣戰，半天後開打。」`
    : `【戰爭遊戲】大街告示欄前擠滿看熱鬧的人：「${e.b}沒回應，神會已經強行通過了，半天後開戰！」`);
}
// 戰爭遊戲開戰：雙方 inbox（非 PvP 時攻方原本沒信）；地城錯過的回地面再結一句（只敘事；出陣／報酬照舊）
function warFightNotify(w) {
  const pvp = !!w.pvp;
  for (const c of chars()) {
    const g = wdOf(c).god; if (g !== w.a && g !== w.b) continue;
    inbox(c, pvp
      ? '【戰爭遊戲】開戰了！一天之內，每人出陣一次。打倒越多越好。'
      : '【戰爭遊戲】開戰了！一天之內上鬥技場。沒人上場就是棄權。', 'danger ev');
    if (!(c.loc && c.loc.town)) c.warFightEcho = { day: clock().day, a: famN(w.a), b: famN(w.b), pvp };
  }
}
function warFightEcho(c) {
  const e = c.warFightEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.warFightEcho = null; return; }
  c.warFightEcho = null;
  A.log(c, 'sys', e.pvp
    ? `【戰爭遊戲】鬥技場門口排起人龍。「${e.a}對${e.b}——開戰了，進去一次就好。」`
    : `【戰爭遊戲】城外鬥技場鼓聲隆隆。「${e.a}對${e.b}開打了。沒人上場就是棄權。」`);
}
// 接受宣戰：雙方 inbox（攻方非 PvP 原本常漏）；地城錯過的回地面再結一句（只敘事；賭注／出陣照舊）
function warAcceptNotify(w, who) {
  for (const c of chars()) {
    const g = wdOf(c).god; if (g !== w.a && g !== w.b) continue;
    inbox(c, g === w.b
      ? `【戰爭遊戲】${who} 代表眷族接受了挑戰。半天後開戰。`
      : `【戰爭遊戲】${famN(w.b)}接受了挑戰！半天後開戰。`, 'danger ev');
    if (!(c.loc && c.loc.town)) c.warAcceptEcho = { day: clock().day, a: famN(w.a), b: famN(w.b), who, side: g === w.a ? 'a' : 'b' };
  }
}
function warAcceptEcho(c) {
  const e = c.warAcceptEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.warAcceptEcho = null; return; }
  c.warAcceptEcho = null;
  A.log(c, 'sys', e.side === 'b'
    ? `【戰爭遊戲】本部門口有人貼告示：「${e.who}接了戰帖。半天後，鬥技場見。」`
    : `【戰爭遊戲】街上有人朝你揮手：「${e.b}接了！${e.a}那邊，半天後開戰。」`);
}
function warHour() {
  for (const w of W.wars) {
    if (w.phase === 'done') continue;
    // 狩獵比賽進行中：每小時累計雙方 NPC 眷族成員的地下城狩獵戰果
    if (w.pc && !w.pvp && w.phase === 'fight' && w.rule === 'hunt') {
      w.hunt = w.hunt || { a: 0, b: 0, by: {} };
      for (const [side, fk] of [['a', w.a], ['b', w.b]]) {
        const ms = npcMembers(fk).filter((n) => alive(n) && n.st !== 'hurt' && n.st !== 'exp');
        for (const n of ms) w.hunt[side] += Math.round((50 + (n.lv || 1) * 130) * (.7 + rnd() * .6));
      }
    }
    if (W.sec < w.until) continue;
    if (!w.pc) { resolveNpcWar(w); continue; }
    if (w.phase === 'ask') { w.phase = 'prep'; w.until = W.sec + DAY / 2; addNews(`${famN(w.b)}沒有回應，神會強行通過了宣戰。戰爭遊戲將在半天後開始。`, 'war', true); warForceNotify(w); }
    else if (w.phase === 'prep' && w.pvp) { w.phase = 'fight'; w.until = W.sec + DAY; w.snap = { a: pvpSnap(w.a), b: pvpSnap(w.b) }; addNews(`【戰爭遊戲】${famN(w.a)} 對 ${famN(w.b)} 開戰了！雙方的冒險者輪流走進鬥技場。`, 'war', true); warFightNotify(w); warAutoAll(); }
    else if (w.phase === 'fight' && w.pvp) pvpEnd(w);
    else if (w.phase === 'prep') {
      w.phase = 'fight'; w.until = W.sec + DAY;
      if (w.rule === 'hunt') w.hunt = { a: 0, b: 0, by: {} };
      addNews(w.rule === 'hunt'
        ? `【戰爭遊戲・狩獵比賽】${famN(w.a)} 對 ${famN(w.b)} 開賽了！雙方在地下城較量一天之內的魔石總收穫。`
        : `【戰爭遊戲】${famN(w.a)} 對 ${famN(w.b)} 開戰了！城外的鬥技場擠滿了人。`, 'war', true);
      warFightNotify(w); warAutoAll();
    }
    else if (w.phase === 'fight') famWar(w);
  }
  W.wars = W.wars.filter((w) => w.phase !== 'done' || w.doneAt > W.sec - DAY * 2);
}
function resolveNpcWar(w) {
  const winA = rnd() < w.p, win = winA ? w.a : w.b, lose = winA ? w.b : w.a;
  w.phase = 'done'; w.win = win; w.doneAt = W.sec;
  famPts(win, famState(lose).pts * .05 + 200); famPts(lose, -famState(lose).pts * .08);
  let extra = '';
  const cand = npcMembers(lose).filter((n) => n.lv <= 3 && n.st !== 'exp' && !inParty(n.id));
  if (cand.length && rnd() < .4) { const n = pick(cand); n.fam = win; n.job = 'dun'; extra = `${n.n} 依照約定改宗到了${famN(win)}。`; }
  const upset = (winA ? w.p : 1 - w.p) < .4;
  addNews(`【戰爭遊戲結果】${famN(win)} 打敗了 ${famN(lose)}！${upset ? '大冷門！' : ''}${extra}`, 'war', true);
  CMD().lead(win, 'war', true, npcMembers(win).length); CMD().lead(lose, 'war', false, npcMembers(lose).length);
  settleBets(w, win);
  warSetEcho(w);
}
// 下注結算：win 是贏的眷族（null＝不分勝負，退回本金）
function settleBets(w, win) {
  for (const c of chars()) {
    const d = wdOf(c), bet = d.bets.find((x) => x.w === w.id); if (!bet) continue;
    d.bets = d.bets.filter((x) => x !== bet); d.ver++;
    let k = 'lose', got = 0;
    if (!win) { got = bet.n; c.money += got; k = 'draw'; inbox(c, `【下注】${famN(w.a)} 對 ${famN(w.b)} 不分勝負，你押的 ₣${fmt(bet.n)} 退回來了。`); }
    else if (w[bet.side] === win) { got = Math.round(bet.n * bet.odds); c.money += got; k = 'win'; inbox(c, `【下注】${famN(win)}贏了！你押中了，拿到 ₣${fmt(got)}。`, 'loot ev'); }
    else inbox(c, `【下注】${famN(win)}贏了……你押的 ₣${fmt(bet.n)} 沒了。`);
    // 地城裡錯過信件的人：回地面再結一句（錢／退本已當場結清）
    if (!(c.loc && c.loc.town)) c.betEcho = { day: clock().day, k, a: famN(w.a), b: famN(w.b), win: win ? famN(win) : null, n: bet.n, got };
  }
}
// 下注結算後第一次回地面鬥技場外一句（只敘事；錢已當場加減）
function betEcho(c) {
  const e = c.betEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.betEcho = null; return; }
  c.betEcho = null;
  A.log(c, 'sys', e.k === 'draw'
    ? `【下注】鬥技場外還有人在收牌子。「${e.a} 對 ${e.b}……不分勝負，本金退了。」`
    : e.k === 'win'
      ? `【下注】鬥技場外有人朝你揮手：「${e.win}贏了！你押中了——₣${fmt(e.got)}。」`
      : `【下注】鬥技場外有人搖頭：「${e.win}贏了……你押的 ₣${fmt(e.n)} 沒了。」`);
}
function notifyFam(k, s) { for (const c of pcMembers(k)) inbox(c, s, 'danger ev'); }
// 玩家眷族的戰爭遊戲：每天檢查有沒有神盯上竄起的新人
function pcWarCheck() {
  const fams = [...new Set(chars().map((o) => o.wd && o.wd.god).filter((k) => k && !BIG.has(k)))];
  for (const k of fams) {
    const s = famState(k); if (busy(k) || s.warCd > clock().day) continue;
    const ms = pcMembers(k); if (!ms.some((o) => o.online)) continue;
    const rising = ms.some((o) => (o.lv || 1) >= 2 || o.wd.guild >= 35) || s.pts >= 700;
    if (!rising) continue;
    const atk = ['apollo', 'ishtar', 'soma'].filter((a) => a !== k && !busy(a) && ms.some((o) => repOf(o, a) < (a === 'apollo' ? 30 : -30)));
    if (!atk.length || rnd() > .3) continue;
    const a = pick(atk); // 不再永遠優先阿波羅
    const w = declareWar(a, k, true);
    w.prize = 8000 + 4000 * Math.max(...ms.map((o) => o.lv || 1));
    s.warCd = clock().day + 12;
    const capN = npcMembers(a).filter((x) => x.st !== 'exp').sort((x, y) => y.lv - x.lv)[0];
    const taunt = pick((WD.WAR_SAY && (WD.WAR_SAY[a] || WD.WAR_SAY._)) || WD.FAMS[a].lines);
    notifyFam(k, `【宣戰】${godN(a)}：「${taunt}」——${famN(a)}向你的眷族提出了戰爭遊戲（${w.ruleN}）。賭注 ₣${fmt(w.prize)}。${capN ? `對方會派出團長 ${capN.n}（Lv.${capN.lv}）。` : ''}一天內決定接受或拒絕。`);
  }
}
// ---------------- 眷族之間的戰爭遊戲（K9，真人對真人）----------------
// 宣戰的一方（a）和被宣戰的一方（b）都有真人。開戰時拍下雙方的快照（真人＋家人）：
// 每個人出陣一次，在鬥技場打「對方的快照」，打倒幾個算幾分；雙方最好的成績比高低（同分看誰先打完）。
// 賭注只有錢和聲望（有上限），快照打架不另外給成長（照原本鬥技場的規則）。
const PVP = { cd: 7, prizeLv: 6000, prizeMax: 60000, n: 5 };
const pvpTargets = (c) => { const g = wdOf(c).god; return g ? [...new Set(chars().map((o) => o.wd && o.wd.god).filter((k) => k && k !== g))] : []; };
function pvpDeclare(c, b) {
  const d = wdOf(c), a = d.god;
  if (!a) return '你沒有主神。';
  if (!c.loc.town) return '要在地面才能宣戰。';
  if ((c.lv || 1) < 2) return 'Lv.2 以後才能代表眷族宣戰。';
  if (!pvpTargets(c).includes(b)) return '那個眷族沒有冒險者可以應戰。';
  if (busy(a) || busy(b)) return '有一方正在戰爭遊戲中。';
  const s = famState(a); if (s && s.pvpCd > clock().day) return `神會規定，下一次宣戰要等到第 ${s.pvpCd} 天。`;
  const w = declareWar(a, b, true);
  w.pvp = true; w.decl = c.id;
  const lvs = [...pcMembers(a), ...pcMembers(b)].map((o) => o.lv || 1);
  w.prize = Math.min(PVP.prizeMax, PVP.prizeLv * Math.max(...lvs));
  w.score = { a: null, b: null }; w.went = []; w.live = [];
  w.odds = { a: r1(Math.max(1.05, .92 / w.p)), b: r1(Math.max(1.05, .92 / (1 - w.p))) };
  if (s) s.pvpCd = clock().day + PVP.cd;
  notifyFam(b, `【宣戰】${c.name} 代表${famN(a)}向你的眷族提出了戰爭遊戲（${w.ruleN}）！賭注 ₣${fmt(w.prize)}。一天內決定接受或拒絕。`);
  for (const o of pcMembers(a)) if (o !== c) inbox(o, `【宣戰】${c.name} 代表眷族向${famN(b)}宣戰了。賭注 ₣${fmt(w.prize)}。`, 'danger ev');
  A.log(c, 'danger ev', `你代表${famN(a)}向${famN(b)}遞出了宣戰書。賭注 ₣${fmt(w.prize)}。`);
  return null;
}
// 一方的快照：真人（照他到過的最深樓層的強度）＋家人，最強的當團長
function pvpSnap(k) {
  const L = [];
  for (const o of pcMembers(k)) L.push({ n: o.name, lv: o.lv || 1, f: clamp((o.maxFloor || 1) - 1, 1, D.MAX_FLOOR), pc: 1, tier: 2 });
  for (const n of npcMembers(k).filter((x) => x.st !== 'exp')) L.push({ n: n.n, lv: n.lv, tier: npcTier(n), id: n.id });
  const pw = (e) => e.f || warFloor(e);
  L.sort((x, y) => pw(x) - pw(y));
  const top = L.slice(-PVP.n);
  while (top.length < PVP.n) top.unshift({ n: `${famN(k)}的雇傭兵`, lv: 1, tier: 1 });
  top[top.length - 1].cap = true;
  return top;
}
function pvpLive(w, s) { (w.live = w.live || []).push({ t: clock().h, s }); if (w.live.length > 30) w.live.shift(); W.ver++; }
function pvpSide(w, c) { const g = wdOf(c).god; return g === w.a ? 'a' : g === w.b ? 'b' : null; }
function pvpScore(w, c, cleared) {
  const side = pvpSide(w, c); if (!side) return;
  const cur = w.score[side];
  if (!cur || cleared > cur.n) w.score[side] = { n: cleared, by: c.name, at: W.sec };
  A.log(c, 'sys', `【戰爭遊戲】你打倒了 ${cleared}/${PVP.n} 個對手。`);
  pvpLive(w, cleared >= PVP.n ? `${c.name}（${famN(wdOf(c).god)}）打穿了整個鬥技場！看台上的眾神全站了起來。` : cleared ? `${c.name}（${famN(wdOf(c).god)}）連贏 ${cleared} 場之後倒下了。` : `${c.name}（${famN(wdOf(c).god)}）在第一場就倒下了。看台一片噓聲。`);
  const all = [...pcMembers(w.a), ...pcMembers(w.b)];
  if (all.every((o) => w.went.includes(o.id) && !(o.loc && o.loc.f === 0 && wx(o).arena))) pvpEnd(w);
}
function pvpEnd(w) {
  if (w.phase === 'done') return;
  const sa = w.score.a, sb = w.score.b;
  let win = null;
  if (!sa && !sb) win = null;
  else if (!sa) win = 'b'; else if (!sb) win = 'a';
  else win = sa.n !== sb.n ? (sa.n > sb.n ? 'a' : 'b') : sa.at <= sb.at ? 'a' : 'b';
  w.phase = 'done'; w.doneAt = W.sec; w.win = win ? w[win] : null;
  settleBets(w, w.win);
  const S = (x) => (x ? `${x.n}/${PVP.n}（${x.by}）` : '沒有人出戰');
  if (!win) { addNews(`【戰爭遊戲】${famN(w.a)} 對 ${famN(w.b)}：雙方都沒有人出戰，神會判定不分勝負。`, 'war', true); warSetEcho(w); return; }
  const W_ = w[win], L_ = w[win === 'a' ? 'b' : 'a'];
  // 賭注：先從輸的眷族資金扣，不夠的由輸方最有錢的人補（上限是賭注）
  let left = w.prize; const sl = famState(L_), sw = famState(W_);
  if (sl) { const t = Math.min(sl.fund, left); sl.fund -= t; left -= t; }
  for (const o of pcMembers(L_).sort((x, y) => y.money - x.money)) { if (left <= 0) break; const t = Math.min(o.money, left); o.money -= t; left -= t; }
  const got = w.prize - left; if (sw) sw.fund += got;
  famPts(W_, 400); famPts(L_, -Math.round(((sl && sl.pts) || 0) * .05));
  try { const CH = require('./chronicle'); CH.recordWorld('war_' + w.id, `戰爭遊戲：${famN(W_)} 擊敗 ${famN(L_)}，奪下全城頭條！`, 'war'); for (const o of pcMembers(W_)) CH.awardTrophy(o, 'war_banner'); } catch (_) { /* */ }
  CMD().lead(W_, 'war', true, npcMembers(W_).length); CMD().lead(L_, 'war', false, npcMembers(L_).length);
  addNews(`【戰爭遊戲結果】${famN(W_)} 打敗了 ${famN(L_)}！（${famN(w.a)} ${S(sa)} 對 ${famN(w.b)} ${S(sb)}）`, 'war', true);
  for (const o of pcMembers(W_)) { addGuild(o, 5); wdOf(o).cnt.war = (wdOf(o).cnt.war || 0) + 1; inbox(o, `【勝利】戰爭遊戲贏了！${famN(L_)}付了 ₣${fmt(got)}，放進了眷族資金。`, 'loot ev'); }
  for (const o of pcMembers(L_)) inbox(o, `【敗北】戰爭遊戲輸給了${famN(W_)}。賠款 ₣${fmt(got)}（先從眷族資金扣）。`, 'danger ev');
  warSetEcho(w);
}

function warFoes(a, n, baseLv, mult, real) { // real：戰爭遊戲，照成員真正的等級（入團考驗才照你的等級壓）
  const ms = npcMembers(a).filter((x) => x.st !== 'exp').sort((x, y) => x.lv - y.lv);
  const list = [];
  for (let i = 0; i < n; i++) {
    const cap = i === n - 1;
    const src = cap ? ms[ms.length - 1] : i < ms.length - 1 ? ms[i] : null;
    if (real) { const mid = ms.length ? ms[Math.floor(ms.length / 2)].lv : 1; list.push({ n: src ? src.n : `${famN(a)}的團員`, lv: src ? src.lv : mid, cap, mult, id: src && src.id, tier: src ? npcTier(src) : 1 }); continue; }
    list.push({ n: src ? src.n : `${famN(a)}的團員`, lv: src ? Math.min(src.lv, baseLv + 1) : baseLv, cap, mult, id: src && src.id, tier: src ? (src.lv > baseLv + 1 ? 4 : npcTier(src)) : 1 });
  }
  return list;
}
function pcWarEnd(w, won, c, why) {
  w.phase = 'done'; w.doneAt = W.sec; w.win = won ? w.b : w.a;
  const k = w.b, s = famState(k), a = w.a;
  CMD().lead(k, 'war', won, npcMembers(k).length); CMD().lead(a, 'war', !won, npcMembers(a).length);
  if (won) {
    const v = w.prize, toFund = Math.round(v * .6);
    s.fund += toFund; famPts(k, 600); famPts(a, -famState(a).pts * .06);
    const extra = ''; // 12-08 使用者：贏了不要自動把對方的人塞進眷族（賭注只收錢）
    addNews(`【戰爭遊戲結果】${famN(k)} 打敗了 ${famN(a)}！${c ? c.name + ' 一個人打穿了整個鬥技場。' : w.by ? `代為出戰的是${w.by}。` : ''}${extra}`, 'war', true);
    for (const o of pcMembers(k)) {
      addRep(o, a, -15); addGuild(o, 8);
      for (const f of Object.keys(WD.FAMS)) if (f !== a && f !== k) addRep(o, f, 1);
      if (o === c) { o.money += v - toFund; wdOf(o).cnt.war = (wdOf(o).cnt.war || 0) + 1; }
      inbox(o, `【勝利】戰爭遊戲贏了！${!c && w.by ? `${w.by}替眷族打贏了。` : ''}眷族資金 +₣${fmt(toFund)}${o === c ? `，你拿到 ₣${fmt(v - toFund)}` : ''}。${extra}`, 'loot ev');
    }
  } else {
    const pay = Math.round(w.prize * (why && (why.includes('拒絕') || why.includes('棄權')) ? .5 : .8));
    let left = pay; const fromFund = Math.min(s.fund, left); s.fund -= fromFund; left -= fromFund;
    const payer = c || pcMembers(k).sort((x, y) => y.money - x.money)[0];
    if (payer && left > 0) { const m = Math.min(payer.money, left); payer.money -= m; left -= m; }
    famPts(k, -s.pts * .1); famPts(a, 300);
    let extra = '';
    const mine = npcMembers(k).filter((n) => n.st !== 'exp' && !inParty(n.id));
    if (mine.length && !(why && why.includes('拒絕'))) { const n = pick(mine); n.fam = a; n.job = 'dun'; extra = `${n.n} 被${famN(a)}帶走了。`; }
    addNews(`【戰爭遊戲結果】${famN(a)} 贏了 ${famN(k)}。${why || ''}${!c && w.by ? `（出戰：${w.by}）` : ''}${extra}`, 'war', true);
    for (const o of pcMembers(k)) { addGuild(o, why && why.includes('拒絕') ? -2 : -3); inbox(o, `【敗北】${why || '戰爭遊戲輸了'}。賠款 ₣${fmt(pay)}（先從眷族資金扣）。${extra}`, 'danger ev'); }
  }
  warSetEcho(w, c && c.id);
}
// 落幕後第一次回地面：鬥技場／廣場一句（出陣／自家／路過；贏輸平手不同）；一場一次、一天內
function warSetEcho(w, fighterId) {
  if (!w) return;
  const went = [...new Set([...(w.went || []), ...(fighterId ? [fighterId] : [])])];
  W.warEcho = { id: w.id, day: clock().day, a: w.a, b: w.b, win: w.win || null, went };
  for (const o of chars()) if (o.loc && o.loc.town) warEcho(o);
}
function warEcho(c) {
  const e = W && W.warEcho; if (!e) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day - (e.day || 0) > 1) return;
  if (c.warEchoId === e.id) return;
  c.warEchoId = e.id;
  const g = wdOf(c).god, side = g === e.a || g === e.b, did = (e.went || []).includes(c.id);
  const won = !!(e.win && g === e.win), draw = !e.win;
  A.log(c, 'sys', did
    ? (draw ? '【戰爭遊戲】鬥技場空著。神會判了平手，廣場上有人搖頭。'
      : won ? '【戰爭遊戲】鬥技場外的旗子收下來了。同眷族的人朝你舉杯：「贏了。」'
        : '【戰爭遊戲】鬥技場的燈滅了。同眷族的人拍拍你的肩：「回去再練。」')
    : side
      ? (draw ? '【戰爭遊戲】鬥技場空著。神會判了平手，廣場上有人搖頭。'
        : won ? '【戰爭遊戲】鬥技場外還擠著人。有人朝你家的方向喊：「贏了！」'
          : '【戰爭遊戲】鬥技場外的人潮散了。有人低聲說：「下次……」')
      : (draw ? '【戰爭遊戲】廣場上有人搖頭：「雙方都沒人上場……神會判了平手。」'
        : `【戰爭遊戲】廣場上還有人在傳剛才的戰爭遊戲：${famN(e.win)}贏了。`));
}

// ---------------- 遠征 ----------------
const EXP = { loki: [52, 60, 3], freya: [44, 54, 4], ganesha: [22, 30, 6], ishtar: [30, 40, 5] };
function expDaily() {
  const { day } = clock();
  for (const [k, [lo, hi]] of Object.entries(EXP)) {
    const e = W.exp[k] = W.exp[k] || { st: 'idle', at: 3 + Math.floor(rnd() * 8) };
    if (e.st === 'idle' && day >= e.at) {
      e.st = 'gather'; e.at = day + 1; e.id = 'e' + (++W.seq); e.target = lo + Math.floor(rnd() * (hi - lo + 1)); e.sup = [];
      addNews(`${famN(k)}宣布明天出發遠征，目標是第 ${e.target} 層。正在募集補給。`, 'exp', true);
      for (const c of pcMembers(k)) {
        inbox(c, `【遠征】${famN(k)}明天出發遠征。Lv.2 以上的成員可以出 10 瓶藥水當後援補給，回來時分戰利品。`, 'sys ev');
        // 地城裡錯過信件的人：回地面再結一句（地面當下 inbox 已唸過）
        if (!(c.loc && c.loc.town)) c.expGoEcho = { day, fam: famN(k), target: e.target };
      }
    } else if (e.st === 'gather' && day >= e.at) {
      e.st = 'away'; e.at = day + 3 + Math.floor(rnd() * 3); e.g17 = false; e.golNews = null; e.lords = {}; e.lordAt = 0; e.lordNews = null; e.passAt = W.sec + HOUR * (3 + Math.floor(rnd() * 5));
      e.who = W.npcs.filter((n) => alive(n) && n.st !== 'hurt' && n.st !== 'abroad' && !n.trap && !inParty(n.id) && n.lv >= 3 && (n.fam === k || (k === 'loki' && n.fam === 'hephaestus' && rnd() < .5))).map((n) => n.id);
      for (const id of e.who) { const n = npcById(id); n.st = 'exp'; }
      addNews(`${famN(k)}的遠征隊（${e.who.length} 人）從巴別塔出發了。街上的人揮手送行。`, 'exp', true);
      for (const c of pcMembers(k)) {
        inbox(c, `【遠征】${famN(k)}的遠征隊（${e.who.length} 人）從巴別塔出發了。街上有人揮手送行。`, 'sys ev');
        // 地城裡錯過的人：回地面再結一句（地面當下 inbox 已唸過）
        if (!(c.loc && c.loc.town)) c.expOutEcho = { day, fam: famN(k), n: e.who.length, target: e.target };
      }
    } else if (e.st === 'away' && day >= e.at) expReturn(k, e);
  }
}
// 遠征隊經過 B17 的嘆息大廳：歌利亞活著就順手打倒（P 的 boss.killByNpc）
function golKill(k, back, e) {
  const b = bossApi(); if (!b || !golAlive() || typeof b.killByNpc !== 'function') return false;
  let ok;
  try { ok = b.killByNpc(GOL_F, famN(k)); } catch (e) { console.error('killByNpc 失敗', e.message); return false; }
  if (ok === false) {
    // 每支遠征同一種情況只上一次新聞（以前每三小時重試都發一則，新聞欄被洗掉）；剛重生的窗口不發
    const why = b.npcNo, seen = e ? (e.golNews = e.golNews || {}) : {};
    if (!back && why && why !== 'grace' && !seen[why]) {
      seen[why] = 1;
      addNews(why === 'busy' ? `${famN(k)}的遠征隊在嘆息大廳前停下來等——裡面有冒險者正在跟歌利亞打。` : `${famN(k)}的遠征隊在嘆息大廳被歌利亞逼退了，在大廳外紮營，打算過幾個小時再闖。`, 'boss');
    }
    return false;
  }
  famPts(k, 300);
  addNews(back ? `【討伐】${famN(k)}的遠征隊在回程又碰上重生的歌利亞——順手把牠打倒了。` : `【討伐】${famN(k)}的遠征隊在 B17 嘆息大廳擊敗了歌利亞！通往里維拉的路暫時通了。`, 'boss', true);
  golHour();
  return true;
}
// 深層的樓層主（全城 raid，B27／37／49／60）：遠征隊路過時也順手打（使用者 12-09）。一層一層來，打不過就在巢外紮營，過幾小時再闖
const DEEP_LORD_F = [27, 37, 49, 60, 70];
const LORD_BOARD_F = [GOL_F, ...DEEP_LORD_F]; // 世界看板「樓層主」列：歌利亞＋深層共用王
function lordsBoard() {
  const b = bossApi(); if (!b || typeof b.info !== 'function') return [];
  const trapN = W.npcs.filter((n) => n.trap && alive(n)).length;
  return LORD_BOARD_F.map((f) => {
    try {
      const i = b.info(f); if (!i) return null;
      const row = { f, n: i.n, alive: !!i.alive, day: i.respawnDay || null, by: i.lastKiller || null };
      if (f === GOL_F && trapN) row.trap = trapN;
      return row;
    } catch (_) { return null; }
  }).filter(Boolean).sort((a, c) => a.f - c.f);
}
function lordKill(k, f, e) {
  const b = bossApi(); if (!b || typeof b.killByNpc !== 'function') return true;
  let alive_ = false, nm = '樓層主';
  try { alive_ = !!b.alive(f); const i = b.info(f); if (i && i.n) nm = i.n; } catch (_) { return false; }
  if (!alive_) return true;
  let ok;
  try { ok = b.killByNpc(f, famN(k)); } catch (err) { console.error('killByNpc 失敗', err.message); return false; } // 出錯就當沒過（不要假裝打倒）
  if (ok === false) {
    const why = b.npcNo, seen = (e.lordNews = e.lordNews || {}), key = f + why;
    if (why && why !== 'grace' && !seen[key]) {
      seen[key] = 1;
      addNews(why === 'busy' ? `${famN(k)}的遠征隊在 B${f} 停下來等——巢裡有冒險者正在跟「${nm}」打。` : `${famN(k)}的遠征隊在 B${f} 被「${nm}」擋了下來，在巢外紮營，打算過幾個小時再闖。`, 'boss');
    }
    return false;
  }
  famPts(k, f >= 70 ? 1500 : f >= 60 ? 1200 : f >= 49 ? 900 : f >= 37 ? 600 : 400);
  addNews(`【討伐】${famN(k)}的遠征隊在 B${f} 擊敗了樓層主「${nm}」！往下的路暫時通了。`, 'boss', true);
  return true;
}
function expHour() {
  // 有玩家正在打的話 killByNpc 會拒絕：過幾個小時再試（最多等到遠征回來）
  for (const [k, e] of Object.entries(W.exp)) if (e.st === 'away' && !e.g17 && W.sec >= (e.passAt || 0)) {
    if (!golAlive() || golKill(k, false, e)) e.g17 = true; else e.passAt = W.sec + HOUR * 3;
  }
  for (const [k, e] of Object.entries(W.exp)) if (e.st === 'away' && e.g17 && W.sec >= (e.lordAt || 0)) {
    e.lords = e.lords || {};
    for (const f of DEEP_LORD_F) {
      if (f > e.target || e.lords[f]) continue;
      if (lordKill(k, f, e)) { e.lords[f] = 1; e.lordAt = W.sec + HOUR * 2; } else e.lordAt = W.sec + HOUR * 3; // 一層打完要走一段路才到下一層
      break;
    }
  }
  // 深層（G-3）：遠征隊經過你正在狩獵的樓層（每支遠征對每個人最多一次）
  for (const [k, e] of Object.entries(W.exp)) {
    if (e.st !== 'away' || !e.g17) continue;
    e.met = e.met || [];
    for (const c of chars()) {
      const f = c.loc && c.loc.f; if (!f || f < 19 || f > e.target || c.loc.town || e.met.includes(c.id) || rnd() > .12) continue;
      e.met.push(c.id); expMeet(c, k, e);
    }
  }
}
function expMeet(c, k, e) {
  const d = wdOf(c), mine = d.god === k, ids = (e.who || []).filter((id) => alive(npcById(id)));
  const lead = ids.map(npcById).sort((x, y) => y.lv - x.lv)[0];
  const who = lead ? `${lead.alias ? `『${lead.alias}』` : ''}${lead.n}` : '帶頭的人';
  const pot = mine ? 5 : 2; A.addPot(c, pot);
  addRep(c, k, mine ? 0 : 2);
  A.log(c, 'sys ev', mine
    ? `通道深處傳來整齊的腳步聲——是自己眷族的遠征隊！${who}拍了拍你的肩：「撐得住吧？這些拿去。」（藥水 +${pot}）他們往第 ${e.target} 層去了。`
    : `通道深處傳來整齊的腳步聲。${famN(k)}的遠征隊（${ids.length} 人）從你身邊經過，${who}瞥了你一眼，丟下兩瓶藥水：「別死在這種地方。」隊伍往第 ${e.target} 層去了。`);
}
function expReturn(k, e) {
  golKill(k, true);
  CMD().lead(k, 'exp', true, (e.who || []).length);
  const reached = e.target - Math.floor(rnd() * 4), dead = [], hurt = [];
  for (const id of e.who || []) {
    const n = npcById(id); if (!n || n.st === 'dead') continue;
    const r = rnd();
    if (r < (n.lv >= 5 ? .002 : .006)) { dead.push(n); n.st = 'dead'; n.died = clock().day; n.dieF = reached; n.why = '遠征'; W.stat.deaths++; continue; }
    if (r < .15) { hurt.push(n); n.st = 'hurt'; n.rest = 10 + Math.floor(rnd() * 20); } else n.st = 'town';
    n.exc += 60 + rnd() * 80; n.best = Math.max(n.best, reached); npcLevel(n);
  }
  famPts(k, 500 + 30 * reached);
  addNews(`${famN(k)}的遠征隊回來了！抵達第 ${reached} 層${reached >= e.target ? '，達成目標' : '，離目標差一點'}。` +
    (hurt.length ? `${hurt.length} 人受傷。` : '') + (dead.length ? `${dead.map((n) => n.n).join('、')} 沒有回來。` : '全員生還！'), 'exp', true);
  for (const n of dead) { (W.funerals = W.funerals || []).push({ id: n.id, d: clock().day + 1 }); for (const c of chars()) if (affOf(c, n) >= 30 || wdOf(c).god === k) inbox(c, `【訃聞】${n.n} 在遠征中殉職了。`, 'danger ev'); }
  // 帶回的戰利品讓中層的素材變便宜
  const mats = [...new Set([10, 11, 12, 13, 14, 15].flatMap((f) => F_MATS[f]))].filter(() => rnd() < .35);
  marketShock(mats, -.25, `${famN(k)}遠征帶回了大量戰利品`);
  // 深層的素材也帶回來一些（抵達的那一段）：B19 以後的素材變便宜（G-3）
  const deep = [...new Set(Array.from({ length: 6 }, (_, i) => Math.min(D.MAX_FLOOR, reached) - i).filter((f) => f >= 19).flatMap((f) => F_MATS[f] || []))].filter(() => rnd() < .5);
  if (deep.length) marketShock(deep, -.2, `${famN(k)}從第 ${reached} 層帶回了深層的素材`);
  // 後援的玩家
  for (const c of chars()) {
    const d = wdOf(c); if (d.exp !== e.id) continue;
    d.exp = null;
    const lv = c.lv || 1;
    const v = Math.round((2500 + 1500 * Math.pow(lv, 2.2)) * (.7 + rnd() * .6) * (reached >= e.target ? 1.3 : 1));
    c.money += v;
    const fPick = Math.min(Math.max(1, reached || 15), Math.max(1, c.maxFloor || 1));
    const poolM = F_MATS[fPick] && F_MATS[fPick].size ? [...F_MATS[fPick]] : [...F_MATS[Math.min(15, Math.max(1, c.maxFloor || 1))]];
    const m = pick(poolM); const q = 2 + Math.floor(rnd() * 4);
    c.mats = c.mats || {}; if (m) c.mats[m] = (c.mats[m] || 0) + q;
    inbox(c, `【遠征分紅】遠征隊回來了！你分到 ₣${fmt(v)}${m ? `和「${m}」×${q}` : ''}。`, 'loot ev');
  }
  e.st = 'idle'; e.at = clock().day + 8 + Math.floor(rnd() * 7); e.who = [];
  e.last = { reached, dead: dead.length, hurt: hurt.length, day: clock().day, echo: 1, ok: reached >= e.target };
  for (const c of chars()) if (c.loc && c.loc.town) expEcho(c);
}
// 遠征出發預告：第一次回地面本部門口一句（只敘事；inbox 已發過；補給規則不變）
function expGoEcho(c) {
  const e = c.expGoEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.expGoEcho = null; return; }
  c.expGoEcho = null;
  A.log(c, 'sys', `【遠征】本部門口堆著繩子和水壺。有人喊：「${e.fam}明天出發——目標 B${e.target}。藥水還收得下。」`);
}
// 遠征隊實際出發：第一次回地面巴別塔廣場一句（只敘事；inbox 已發過）
function expOutEcho(c) {
  const e = c.expOutEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.expOutEcho = null; return; }
  c.expOutEcho = null;
  A.log(c, 'sys', `【遠征】巴別塔廣場還留著靴印和揮手的餘溫。「${e.fam} ${e.n} 人——往 B${e.target} 去了。」`);
}
// 眷族遠征回來：第一次回地面公會門口一句（自家／路過；達成／帶傷不同）；只敘事
function expEcho(c) {
  if (!W || !c || !c.loc || !c.loc.town) return;
  const d = wdOf(c), g = d && d.god; if (!g) return;
  const e = W.exp[g]; if (!e || !e.last || !e.last.echo) return;
  if (clock().day > (e.last.day || 0) + 1) return;
  if (c.expEchoSaw === e.last.day) return;
  c.expEchoSaw = e.last.day;
  const L = e.last;
  A.log(c, 'sys', L.dead
    ? `【遠征】公會門口還堆著卸下來的箱子。有人低著頭走過——有人沒回來。`
    : L.ok
      ? `【遠征】公會門口還堆著遠征隊卸下來的箱子。有人朝你點頭：「B${L.reached}……回來了。」${L.hurt ? '有人還在養傷。' : ''}`
      : `【遠征】公會門口的補給車還在。有人說這次到 B${L.reached} 就折返了。${L.hurt ? '帶傷回來的人不少。' : ''}`);
}

// ---------------- 怪物祭 ----------------
const PHILIA_MOD = 20, PHILIA_REM = 5;
function philiaHour() {
  const { day, h } = clock();
  if (day % PHILIA_MOD !== PHILIA_REM) { if (W.philia && W.philia.st !== 'done') philiaEnd(); return; }
  if (!W.philia || W.philia.day !== day) W.philia = { day, st: 'pre', kills: {}, names: {} };
  const P = W.philia;
  if (h >= 9 && P.st === 'pre') { P.st = 'open'; addNews('【怪物祭】甘尼許眷族主辦的怪物祭開幕了！東大街擠滿了攤販和觀眾。', 'philia', true); philiaOpenNotify(P); }
  if (h >= 12 && h < 20 && P.st === 'open') { P.st = 'on'; addNews('【怪物祭】出事了！馴養的怪物從籠子裡逃出來，衝上了東大街！在地面的冒險者請協助制伏！', 'philia', true);
    philiaOnNotify(P); }
  if (P.st === 'on' && h > 12 && h < 20 && rnd() < .5) {
    const n = pick(W.npcs.filter((x) => inCity(x) && x.st !== 'exp' && x.st !== 'hurt' && x.st !== 'party' && !x.trap && x.fam !== 'thanatos'));
    if (n) addNews(`${n.n}（${famN(n.fam)}）在東大街制伏了${pick(['逃走的銀背猩猩', '暴走的一角兔', '迷路的狗頭人', '逃走的洞窟蜥蜴'])}。`, 'philia');
  }
  if (h >= 20 && P.st === 'on') philiaEnd();
}
function philiaEnd() {
  const P = W.philia; if (!P) return;
  P.st = 'done'; P.echo = 1;
  for (const c of chars()) if (c.loc && c.loc.f === 0 && c.loc.zone === 'philia' && !c.trip) {
    A.log(c, 'sys ev', '怪物都抓回籠子裡了。怪物祭結束。');
    c.phEchoDay = P.day;
    A.toTown(c);
  }
  const top = Object.entries(P.kills).sort((a, b) => b[1] - a[1])[0];
  addNews(`【怪物祭】怪物祭落幕了。${top ? `制伏最多怪物的是 ${P.names[top[0]] || '某位冒險者'}（${top[1]} 隻）！甘尼許大聲把這個名字喊了三次。` : '這次沒有冒險者參戰，甘尼許眷族自己收拾了殘局。'}`, 'philia', true);
  if (top) { const c = chars().find((o) => o.id === top[0]); if (c) { const v = 3000; c.money += v; addRep(c, 'ganesha', 8); addGuild(c, 4); inbox(c, `【怪物祭】你是這次制伏最多怪物的人！甘尼許眷族送來獎金 ₣${fmt(v)}。`, 'loot ev'); } }
  philiaEndNotify(P, top && top[0]);
}
// 怪物祭落幕：有眷族的人 inbox（冠軍已有獎金信就略過）；地面當場／地城錯過回地面再走 philiaEcho（只敘事；獎金／聲望照舊）
function philiaEndNotify(P, topId) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    if (topId && c.id === topId) continue;
    inbox(c, '【怪物祭】怪物祭落幕了。東大街的帳子在收，地上還有斷繩。', 'sys ev');
  }
  for (const c of chars()) if (c.loc && c.loc.town) philiaEcho(c);
}
// 怪物祭開幕：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；尚未逃出、無報酬）
function philiaOpenNotify(P) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, '【怪物祭】甘尼許眷族的怪物祭開幕了。東大街擠滿了攤販和觀眾。', 'sys ev');
    if (!(c.loc && c.loc.town)) c.philiaOpenEcho = { day: P.day };
  }
}
function philiaOpenEcho(c) {
  const e = c.philiaOpenEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.philiaOpenEcho = null; return; }
  c.philiaOpenEcho = null;
  A.log(c, 'sys', '【怪物祭】東大街飄來烤肉味。有人喊：「甘尼許的怪物祭開了——先去逛一圈！」');
}
// 怪物逃出開打：有眷族的人 inbox；地面當下喊一聲；地城錯過的回地面再結一句（只敘事；制伏／獎金照舊）
function philiaOnNotify(P) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, '【怪物祭】出事了！馴養的怪物逃上東大街——在地面的冒險者請協助制伏！', 'danger ev');
    if (c.loc && c.loc.town) A.log(c, 'danger ev', '【怪物祭】東大街傳來尖叫聲——怪物逃出來了！');
    else c.philiaOnEcho = { day: P.day };
  }
}
function philiaOnEcho(c) {
  const e = c.philiaOnEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.philiaOnEcho = null; return; }
  c.philiaOnEcho = null;
  A.log(c, 'sys', '【怪物祭】東大街還在尖叫。有人朝你揮手：「甘尼許的籠子破了——怪物在街上！快去制伏！」');
}
// 落幕後第一次回地面：給一句餘韻（當場被送回的人不重複唸）
function philiaEcho(c) {
  const P = W && W.philia; if (!P || P.st !== 'done' || !P.echo) return;
  if (c.phEchoDay === P.day) return;
  c.phEchoDay = P.day;
  const k = (P.kills && P.kills[c.id]) || 0;
  A.log(c, 'sys', k
    ? `【怪物祭】東大街已經清空了。甘尼許還在那邊收拾籠子——看到你時大聲喊：「剛才制伏了 ${k} 隻的那個！來年再來！」`
    : '【怪物祭】東大街的帳子收了大半。地上還有幾根斷繩——怪物祭剛結束。');
}

// ---------------- 前線營地：里維拉的建設和遇襲（DEEP_PLAN K3）----------------
const RVF = () => require('./partydata').RIVIRA;
function rvW() {
  const R = RVF(), w = W.rv || (W.rv = { fac: {}, raid: null, next: W.sec + DAY * (R.raid.gap[0] + rnd() * (R.raid.gap[1] - R.raid.gap[0])), n: 0, held: 0 });
  for (const F of R.fac) if (!w.fac[F.k]) w.fac[F.k] = { m: 0, mats: {}, done: false, by: {} };
  return w;
}
const rvBuilt = (k) => !!(W && W.rv && W.rv.fac[k] && W.rv.fac[k].done);
function rvPlate(f) { return Object.entries(f.by).sort((a, b) => b[1].v - a[1].v).slice(0, 3).map(([, o]) => o.n); }
function rvCheckDone(F, f, c) {
  if (f.done || f.m < F.m || Object.entries(F.mats).some(([n, q]) => (f.mats[n] || 0) < q)) return;
  f.done = true; W.ver++;
  const who = rvPlate(f);
  addNews(`【里維拉】${F.n}蓋好了！${who.length ? `門口的木牌：「由 ${who.join('、')} 捐建」。` : ''}${F.d}`, 'boss', true);
  // 新聞全城看得到；當下最後一捐的人戰鬥紀錄也要一句，不然像只捐出去、沒看見蓋好
  if (c) A.log(c, 'feat', `【里維拉】${F.n}在你這一捐之後蓋好了！${who.length ? `門口木牌寫著：${who.join('、')}。` : ''}`);
}
// 捐獻：錢（m.n）或素材（倉庫＋背包裡符合的全部捐出）
function rvDonate(c, m) {
  const w = rvW(), R = RVF(), F = R.fac.find((x) => x.k === String(m.k)); if (!F) return '沒有這個設施。';
  if (!c.loc.town && !(c.loc.f === D.SAFE_FLOOR && A.area(c).safe)) return '要在地面（公會代收）或里維拉才能捐。';
  const f = w.fac[F.k]; if (f.done) return `${F.n}已經蓋好了。`;
  if (w.raid && w.raid.st === 'on') return '里維拉正在被怪物攻擊，工人都躲起來了。';
  const by = f.by[c.id] || (f.by[c.id] = { n: c.name, v: 0 }); by.n = c.name;
  if (m.mat) {
    let got = 0; const parts = [];
    for (const [name, need] of Object.entries(F.mats)) {
      let left = need - (f.mats[name] || 0); if (left <= 0) continue;
      let q = 0;
      for (const src of [c.bag, c.mats || {}]) { const t = Math.min(left - q, src[name] || 0); if (t > 0) { src[name] -= t; if (!src[name]) delete src[name]; q += t; } }
      if (q) { f.mats[name] = (f.mats[name] || 0) + q; got += q; by.v += q * (MAT_BASE[name] || 50) * 3; parts.push(`${name}×${q}`); }
    }
    if (!got) return '背包和倉庫裡都沒有這個設施要的素材。';
    c.invVer = (c.invVer || 0) + 1;
    A.log(c, 'loot', `你把${parts.join('、')}交給了里維拉的工頭。「好料！${F.n}有望了。」`);
  } else {
    const need = F.m - f.m, n = Math.min(need, clamp(Math.floor(Number(m.n)) || 0, 0, 1e12)); if (n <= 0) return '錢已經夠了，還差素材。';
    if (c.money < n) return '法利不夠。';
    c.money -= n;
    // Z5 里維拉日：捐款進度多算一成（仍只扣你付的錢）
    const bonus = weekTheme(clock().day).k === 'rv' ? Math.min(need - n, Math.round(n * .1)) : 0;
    f.m += n + bonus; by.v += n + bonus;
    A.log(c, 'loot', `你捐了 ₣${fmt(n)} 給里維拉的${F.n}。工頭在帳本上寫下你的名字。${bonus ? `（里維拉日・進度多算 ₣${fmt(bonus)}）` : ''}`);
  }
  addGuild(c, .5); W.ver++; wdOf(c).ver++;
  rvCheckDone(F, f, c);
  return null;
}
// 遇襲：每隔幾個世界日，怪物從嘆息之壁湧上來。B16–18 的冒險者擋下的怪物算數
const rvNear = (c) => c.loc && !c.loc.town && c.loc.f >= 13 && c.loc.f <= 18;
function rvHour() {
  const w = rvW(), R = RVF().raid, warn = rvBuilt('tower') ? DAY : DAY * .3;
  if (!w.raid && W.sec >= w.next - warn) {
    w.raid = { st: 'soon', at: w.next, kills: {}, names: {}, npc: 0 };
    addNews(`【里維拉】${rvBuilt('tower') ? '瞭望塔的哨兵敲響了鐘：' : ''}嘆息之壁那一頭傳來不對勁的地鳴。里維拉的人在搬東西了——${rvBuilt('tower') ? '大概明天' : '恐怕今天之內'}會有怪物湧上來。`, 'boss', true);
  }
  const r = w.raid; if (!r) return;
  if (r.st === 'soon' && W.sec >= r.at) {
    r.st = 'on'; r.until = W.sec + DAY * R.len;
    addNews(`【里維拉遇襲】怪物從嘆息之壁湧上了安全樓層！B16–18 的冒險者，能打的都來幫忙守住里維拉！`, 'boss', true);
    for (const c of chars()) if ((c.maxFloor || 0) >= 13) inbox(c, '【里維拉遇襲】怪物湧上了 B18。在 B16–18 打倒的怪都算守城。', 'danger ev');
  } else if (r.st === 'on') {
    const near = W.npcs.filter((n) => alive(n) && n.st === 'dun' && n.f >= 16 && n.f <= 18).length, t0 = rvKillsAll(r);
    // 附近的 NPC 冒險者幫忙擋；里維拉的老闆們自己也拿起武器（每 townEvery 小時擋下一隻）——人少的伺服器也守得住，只是要中層有人
    r.npc = Math.min(R.npcMax, r.npc + Math.min(R.npcHr || 3, near));
    r.h = (r.h || 0) + 1; if (r.h % (R.townEvery || 2) === 0) r.town = (r.town || 0) + 1;
    { const t1 = rvKillsAll(r); if (t0 < R.need && t1 >= R.need) addNews(`【里維拉】${near ? '中層的冒險者們' : '里維拉的老闆們'}守住了街口，湧上來的怪物少了一大半，戰線穩住了！（擋下 ${t1} 隻）`, 'boss'); }
    if (W.sec >= r.until) rvEnd();
  }
  W.ver++;
}
const rvKillsAll = (r) => Object.values(r.kills).reduce((a, b) => a + b, 0) + r.npc + (r.town || 0);
// 守城累積稱號（有參與且守住才算；不加成長）
const RV_HOLD_TITLE = [[1, '守過里維拉的人'], [5, '里維拉信得過的人']];
function rvHoldTitle(c, t) {
  const d = wdOf(c); d.rvT = d.rvT || []; if (d.rvT.includes(t)) return false;
  d.rvT.push(t); d.ver++; return true;
}
function rvEnd() {
  const w = rvW(), r = w.raid, R = RVF(); if (!r) return;
  const tot = rvKillsAll(r), held = tot >= R.raid.need, ids = Object.keys(r.kills).sort((a, b) => r.kills[b] - r.kills[a]);
  w.raid = null; w.n++; w.next = W.sec + DAY * (R.raid.gap[0] + rnd() * (R.raid.gap[1] - R.raid.gap[0]));
  w.echo = held ? 'held' : 'lost'; w.echoN = w.n;
  for (const id of ids) {
    const c = chars().find((o) => o.id === id); if (!c) continue;
    const k = Math.min(60, r.kills[id]), v = Math.round(k * R.raid.pay * (held ? 1 : .5));
    c.money += v; addGuild(c, Math.min(5, k * .1));
    inbox(c, held ? `【里維拉】守住了！你擋下 ${r.kills[id]} 隻怪物。里維拉的人湊了 ₣${fmt(v)} 給你：「下次也拜託啦。」` : `【里維拉】沒守住……你擋下的 ${r.kills[id]} 隻還是有人記得。拿到 ₣${fmt(v)}。`, 'loot ev');
    if (held) {
      const d = wdOf(c); d.rvHoldN = (d.rvHoldN || 0) + 1;
      for (const [n, title] of RV_HOLD_TITLE) if (d.rvHoldN === n && rvHoldTitle(c, title)) {
        A.log(c, 'feat', `里維拉的人把你的名字寫在倉庫的木板上：「……你已經守過 ${n} 次了。」——你得到稱號「${title}」。`);
        inbox(c, `【里維拉】你得到稱號「${title}」。`, 'loot ev');
      }
    }
    // 參戰者回地面再結一句（進 B18 餘韻與這句一場共用一次）
    c.rvTownEcho = { echoN: w.echoN, held };
    if (c.loc && c.loc.town) rvRaidTownEcho(c);
  }
  const top = ids.slice(0, 3).map((id) => r.names[id]).filter(Boolean);
  if (held) { w.held++; addNews(`【里維拉】怪物退回嘆息之壁了，里維拉守住了！${top.length ? `守在最前面的是 ${top.join('、')}。` : '附近的冒險者們撐過來了。'}`, 'boss', true); }
  else {
    const built = R.fac.filter((F) => w.fac[F.k].done || w.fac[F.k].m > 0);
    const hit = [];
    for (let i = 0; i < 2 && built.length; i++) { const F = built.splice(Math.floor(rnd() * built.length), 1)[0], f = w.fac[F.k]; f.done = false; f.m = Math.floor(f.m * R.raid.lose); for (const n of Object.keys(f.mats)) f.mats[n] = Math.floor(f.mats[n] * R.raid.lose); hit.push(F.n); }
    addNews(`【里維拉】里維拉被怪物踏平了${hit.length ? `，${hit.join('和')}只剩下骨架` : ''}。老闆們從廢墟裡爬出來，開始搬木頭——這是第 ${300 + w.n} 次重建。`, 'boss', true);
  }
  // 開打有 inbox（maxFloor≥13）；落幕補 inbox（參戰者已有謝禮信則略過）；餘韻照舊（只敘事；謝禮／設施損失照舊）
  rvEndNotify(held, ids);
}
function rvEndNotify(held, fightIds) {
  const fought = new Set(fightIds || []);
  for (const c of chars()) {
    if ((c.maxFloor || 0) < 13) continue;
    if (fought.has(c.id)) continue;
    inbox(c, held
      ? '【里維拉】怪物退回嘆息之壁了，里維拉守住了。'
      : '【里維拉】里維拉被怪物踏平了。老闆們從廢墟裡爬出來，開始搬木頭。', 'sys ev');
  }
}
function rvKill(c) {
  const w = W.rv, r = w && w.raid; if (!r || r.st !== 'on' || !rvNear(c) || c.loc.f < 16) return;
  r.kills[c.id] = (r.kills[c.id] || 0) + 1; r.names[c.id] = c.name;
  const t = rvKillsAll(r), need = RVF().raid.need;
  if (t === need) addNews(`【里維拉】湧上來的怪物少了一大半，戰線穩住了！（擋下 ${t} 隻）`, 'boss');
  if (r.kills[c.id] === 1) A.log(c, 'danger ev', '【里維拉遇襲】往里維拉衝的怪群裡，有一隻撞上了你。守城的人朝你揮手。');
}
// 遇襲時 B16–18 的怪物多一點
function rvTick(c) {
  const r = W.rv && W.rv.raid; if (!r || r.st !== 'on' || !rvNear(c) || c.loc.f < 16) return;
  const a = A.area(c); if (a.safe || a.t === 'boss' || !a.mons.length) return;
  if (c.mons.length < 4 && rnd() < .06) A.spawnK(c);
}
function rvMods() {
  return { potK: rvBuilt('apoth') ? 2 : 0, innK: rvBuilt('inn') ? .5 : 1, buyK: rvBuilt('buy') ? .75 : 0, ship: rvBuilt('store'), tower: rvBuilt('tower'), dealK: rvBuilt('board') ? 3 : 0 };
}
function rvView(c) {
  const w = rvW(), R = RVF(), r = w.raid, have = (n) => (c.bag[n] || 0) + ((c.mats || {})[n] || 0);
  const open = R.fac.filter((F) => w.fac[F.k] && w.fac[F.k].done);
  const d = wdOf(c);
  return { fac: R.fac.map((F) => { const f = w.fac[F.k]; return { k: F.k, n: F.n, d: F.d, mood: F.mood || '', done: f.done, m: f.m, need: F.m, mats: Object.entries(F.mats).map(([n, q]) => ({ n, q, got: f.mats[n] || 0, have: have(n) })), by: rvPlate(f) }; }),
    raid: r ? { st: r.st, left: Math.max(0, Math.round(((r.st === 'on' ? r.until : r.at) - W.sec) / 60)), kills: rvKillsAll(r), need: R.raid.need, me: r.kills[c.id] || 0 } : null,
    n: w.n, held: w.held, titles: (d.rvT || []).slice(), holdN: d.rvHoldN || 0,
    vibe: open.length === R.fac.length ? '藥草屋的燈、倉庫的腳步聲、瞭望塔的旗——里維拉又一次把自己蓋回來了。' : open.length ? `已經立起來的：${open.map((F) => F.n).join('、')}。` : '' };
}
H.api.rvMods = () => (W ? rvMods() : {});
// 走進里維拉時，營業中的設施給一句氣氛（同一趟不重複唸）
function rvCampMood(c) {
  if (!c || !c.loc || c.loc.town || c.loc.f !== 18) return;
  const zone = c.loc.zone; if (zone !== 'rivira' && zone !== 'camp') return;
  if (c.rvMood) return;
  const R = RVF(), open = R.fac.filter((F) => rvBuilt(F.k));
  if (!open.length) return;
  c.rvMood = 1;
  const line = open.length === R.fac.length
    ? '燈火從岩壁上一路亮到湖邊。這座「無法地帶」又一次像個真正的城鎮了。'
    : pick(open.map((F) => F.mood).filter(Boolean));
  if (line) A.log(c, 'sys', `【里維拉】${line}`);
}
// 遇襲中走進 B16–18：給一句守城氣氛（同一趟不重複；回地面清旗）
function rvRaidMood(c) {
  if (!W || !c || !c.loc || c.loc.town) return;
  const f = c.loc.f; if (f < 16 || f > 18) return;
  const r = W.rv && W.rv.raid; if (!r || r.st !== 'on') return;
  if (c.rvRaidMood) return;
  c.rvRaidMood = 1;
  const inRv = f === 18 && (c.loc.zone === 'rivira' || c.loc.zone === 'camp');
  const line = inRv
    ? pick([
      '木箱堵著巷口，藥草屋的燈滅了一半。有人從瞭望那邊喊：「從嘆息之壁來的！別讓它們進湖邊！」',
      '里維拉的人把貨堆成牆。你踩過碎玻璃——這座無法地帶又在守城了。',
    ])
    : pick([
      '往里維拉方向，腳步聲和吼聲混在一起。B16–18 這一段今晚不是過路用的。',
      '岩壁上傳來敲鐵的聲響——有人在喊守城。你握緊了武器。',
    ]);
  A.log(c, 'danger ev', `【里維拉遇襲】${line}`);
}
// 遇襲結束後第一次走進里維拉：給一句餘韻（每人每場一次；與回地面共用）
function rvRaidEcho(c) {
  if (!W || !c || !c.loc || c.loc.town || c.loc.f !== 18) return;
  const zone = c.loc.zone; if (zone !== 'rivira' && zone !== 'camp') return;
  const w = W.rv; if (!w || !w.echo) return;
  if (c.rvEchoN === w.echoN) return;
  c.rvEchoN = w.echoN; c.rvTownEcho = null;
  const line = w.echo === 'held'
    ? pick([
      '巷口的木箱被拆開了，老闆們邊罵邊笑：「還以為這次要重蓋。」空氣還有點焦味。',
      '湖邊有人在清血。有人朝你點頭：「撐過來了。」',
    ])
    : pick([
      '廢墟裡還在冒煙。有人從木頭底下爬出來，朝你揮手：「……又來一次。」',
      '藥草屋只剩半面牆。老闆蹲在地上數碎片，沒抬頭：「你來幫忙重建的？」',
    ]);
  A.log(c, 'sys', `【里維拉】${line}`);
}
// 遇襲參戰者第一次回地面：公會門口一句（進 B18 已唸過就不重複）
function rvRaidTownEcho(c) {
  const e = c.rvTownEcho; if (!e || !c.loc || !c.loc.town) return;
  if (c.rvEchoN === e.echoN) { c.rvTownEcho = null; return; }
  c.rvEchoN = e.echoN; c.rvTownEcho = null;
  A.log(c, 'sys', e.held
    ? '【里維拉】公會門口有人在說：「嘆息之壁那邊……這次撐住了。」你口袋裡還有守城的謝禮。'
    : '【里維拉】公會門口有人搖頭：「里維拉又平了一次。」重建的木頭已經開始往巴別塔下運。');
}
H.on('enterFloor', (c, f, zone) => {
  if (f >= 16 && f <= 18) rvRaidMood(c);
  if (f !== 18) return;
  if (zone === 'rivira' || zone === 'camp' || (c.loc && (c.loc.zone === 'rivira' || c.loc.zone === 'camp'))) {
    rvRaidEcho(c);
    rvCampMood(c);
  }
});
const B50F = () => require('./partydata').DEEPCAMP;
function b50W() {
  const R = B50F(), w = W.b50 || (W.b50 = { fac: {} });
  for (const F of R.fac) if (!w.fac[F.k]) w.fac[F.k] = { m: 0, mats: {}, done: false, by: {} };
  return w;
}
const b50Built = (k) => !!(W && W.b50 && W.b50.fac[k] && W.b50.fac[k].done);
function b50CheckDone(F, f, c) {
  if (f.done || f.m < F.m || Object.entries(F.mats).some(([n, q]) => (f.mats[n] || 0) < q)) return;
  f.done = true; W.ver++;
  const who = rvPlate(f);
  addNews(`【深層營地】${F.n}蓋好了！${who.length ? `帳篷邊的木牌：「由 ${who.join('、')} 捐建」。` : ''}${F.d}`, 'deep', true);
  if (c) A.log(c, 'feat', `【深層營地】${F.n}在你這一捐之後蓋好了！${who.length ? `帳篷邊木牌寫著：${who.join('、')}。` : ''}`);
}
function b50Donate(c, m) {
  const w = b50W(), R = B50F(), F = R.fac.find((x) => x.k === String(m.k)); if (!F) return '沒有這個設施。';
  const atCamp = c.loc && c.loc.f === 50 && A.area(c).safe;
  if (!c.loc.town && !atCamp) return '要在地面（公會代收）或 B50 營地才能捐。';
  const f = w.fac[F.k]; if (f.done) return `${F.n}已經蓋好了。`;
  const by = f.by[c.id] || (f.by[c.id] = { n: c.name, v: 0 }); by.n = c.name;
  if (m.mat) {
    let got = 0; const parts = [];
    for (const [name, need] of Object.entries(F.mats)) {
      let left = need - (f.mats[name] || 0); if (left <= 0) continue;
      let q = 0;
      for (const src of [c.bag, c.mats || {}]) { const t = Math.min(left - q, src[name] || 0); if (t > 0) { src[name] -= t; if (!src[name]) delete src[name]; q += t; } }
      if (q) { f.mats[name] = (f.mats[name] || 0) + q; got += q; by.v += q * (MAT_BASE[name] || 50) * 3; parts.push(`${name}×${q}`); }
    }
    if (!got) return '背包和倉庫裡都沒有這個設施要的素材。';
    c.invVer = (c.invVer || 0) + 1;
    A.log(c, 'loot', `你把${parts.join('、')}交給了深層營地的工頭。「有這些，${F.n}就能立起來了。」`);
  } else {
    const need = F.m - f.m, n = Math.min(need, clamp(Math.floor(Number(m.n)) || 0, 0, 1e12)); if (n <= 0) return '錢已經夠了，還差素材。';
    if (c.money < n) return '法利不夠。';
    c.money -= n; f.m += n; by.v += n;
    A.log(c, 'loot', `你捐了 ₣${fmt(n)} 給深層營地的${F.n}。工頭在凍得發硬的帳本上寫下你的名字。`);
  }
  addGuild(c, .5); W.ver++; wdOf(c).ver++;
  b50CheckDone(F, f, c);
  return null;
}
function b50View(c) {
  const w = b50W(), R = B50F(), d = wdOf(c), have = (n) => (c.bag[n] || 0) + ((c.mats || {})[n] || 0);
  const open = R.fac.filter((F) => w.fac[F.k] && w.fac[F.k].done);
  const inCamp = !!(c.loc && c.loc.f === 50 && A.area(c).safe && !c.trip);
  const bagN = (c.stoneN || 0) + Object.values(c.bag || {}).reduce((a, b) => a + b, 0);
  const mwHurt = [...Object.values(c.eq || {}), ...(c.inv || [])].filter((it) => it && it.mw && it.mw.dur < it.mw.max).length;
  return { fac: R.fac.map((F) => { const f = w.fac[F.k]; return { k: F.k, n: F.n, d: F.d, mood: F.mood || '', done: f.done, m: f.m, need: F.m, mats: Object.entries(F.mats).map(([n, q]) => ({ n, q, got: f.mats[n] || 0, have: have(n) })), by: rvPlate(f) }; }),
    first: w.first ? { n: w.first.n, day: w.first.day, me: w.first.id === c.id } : null, titles: (d.b50T || []).slice(), arrived: !!c.b50Arr,
    inCamp, svc: { ship: b50Built('ship'), kettle: b50Built('kettle'), anvil: b50Built('anvil'), bagN, mwHurt, mealCost: 6000 },
    vibe: open.length === R.fac.length ? '帳篷連成一整排，鐵砧與湯鍋的熱氣在營火邊交織——這裡已經是真正的深層前線基地了。'
      : open.length >= 2 ? `帳篷連成一排，營火旁開始有人聲了——這裡正一步步變成真正的營地（已啟用：${open.map((F) => F.n).join('、')}）。`
      : open.length ? `已經立起來的：${open.map((F) => F.n).join('、')}。` : '' };
}
function b50Service(c, act) {
  if (!(c.loc && c.loc.f === 50 && A.area(c).safe && !c.trip)) return '要在 B50 深層營地才能使用營地設施。';
  if (act === 'w_b50ship') {
    if (!b50Built('ship')) return '深層託運站還沒蓋好。';
    const nb = Object.values(c.bag || {}).reduce((a, b) => a + b, 0), sn = c.stoneN || 0;
    if (!sn && !nb) return '背包是空的。';
    const p = A.stats(c), stV = Math.round((c.stones || 0) * (1 + (p.val || 0))), feeSt = Math.round(stV * .12);
    let feeMat = 0;
    c.mats = c.mats || {};
    for (const [name, q] of Object.entries(c.bag || {})) { c.mats[name] = (c.mats[name] || 0) + q; feeMat += Math.round(A.priceOf(name) * q * .12); }
    c.money = Math.max(0, c.money + stV - feeSt - feeMat);
    c.stones = 0; c.stoneN = 0; c.bag = {}; c.invVer = (c.invVer || 0) + 1; wdOf(c).ver++;
    A.log(c, 'loot', `【深層營地】魔石滑索將背包封箱送回地面：${sn} 顆魔石換成 ₣${fmt(stV)}，${nb} 件深層素材入倉（運費 ₣${fmt(feeSt + feeMat)}）。`);
    return null;
  }
  if (act === 'w_b50meal') {
    if (!b50Built('kettle')) return '營火燉肉鍋還沒蓋好。';
    const cost = 6000;
    if (c.money < cost) return `喝一碗深層熱湯要 ₣${fmt(cost)}，法利不夠。`;
    const p = A.stats(c);
    c.money -= cost; c.hp = p.maxhp;
    if (c.arts) { c.arts.mp = p.maxmp; c.arts.md = 0; c.arts.st = { might: { t: 180 } }; }
    for (const a of (c.party && c.party.mem) || []) if (!a.ko && a.s) { a.hp = a.s.maxhp; a.fx = {}; }
    A.log(c, 'loot', `【深層營地】在營火邊喝下一碗滾燙燉湯（₣${fmt(cost)}），全隊體力與精神力回滿，戰意高昂（3 分鐘）！`);
    return null;
  }
  if (act === 'w_b50fix') {
    if (!b50Built('anvil')) return '野戰打鐵棚還沒蓋好。';
    const MW = require('./mwep');
    const items = [...Object.values(c.eq || {}), ...(c.inv || [])].filter((it) => it && it.mw && it.mw.dur < it.mw.max);
    if (!items.length) return '身上沒有需要修理的魔劍。';
    let fixed = 0, total = 0;
    for (const it of items) {
      const v = MW.view(it); if (!v || c.money < v.fix) continue;
      c.money -= v.fix; total += v.fix; it.mw.dur = it.mw.max; fixed++;
    }
    if (!fixed) return '法利不夠修魔劍。';
    c.invVer = (c.invVer || 0) + 1; wdOf(c).ver++;
    A.log(c, 'loot', `【深層營地】野戰鐵匠替你修好了 ${fixed} 把魔劍（₣${fmt(total)}），刃面重新亮起微光。`);
    return null;
  }
  return undefined;
}
H.api.b50PotK = () => (W && b50Built('apot') ? 2 : 4);
H.api.b50CampRegen = () => (W && b50Built('rest') ? 2 : 1);
// 第一次抵達 B50：故事閉環（稱號＋日誌＋全服第一人新聞）；不加偉業／能力
const B50_TITLE = '深層營地的旅人';
// 稱號存在 c.wd 的各個欄位裡；眷族頁一次列出來（新系統加稱號時，把欄位補進來）
const ALL_T = [['featT', '殊勳'], ['b50T', '深層營地'], ['escT', '護衛'], ['xenT', '異端兒'], ['rivalT', '黑角'], ['whimDT', '神意'], ['whimT', '神意'], ['acT', '學術交流祭'], ['schT', '學區'], ['rvT', '里維拉'], ['pexpT', '遠征'], ['nmT', '特別種'], ['packT', '遺落背包'], ['odT', '鍛冶委託'], ['ecoT', '生態'], ['mixT', '調合'], ['warT', '戰爭']];
// 名牌（「這裡的人」滑過去的提示）：Lv、二つ名、稱號——別人看得到你拿過什麼名字
function plateOf(c) { const d = c.wd || {}; const T = ALL_T.flatMap(([k]) => d[k] || []); return [`Lv.${c.lv || 1}`, d.alias ? `『${d.alias}』` : '', T.length ? `稱號：${T.join('、')}` : ''].filter(Boolean).join('・'); }
H.api.plate = (c) => plateOf(c);
function b50Title(c) {
  const d = wdOf(c); d.b50T = d.b50T || []; if (d.b50T.includes(B50_TITLE)) return false;
  d.b50T.push(B50_TITLE); d.ver++; return true;
}
function b50Arrive(c) {
  if (!c || c.b50Arr || !c.loc || c.loc.town || c.loc.f !== 50) return;
  c.b50Arr = 1;
  try { require('./feattp').onB50(c); } catch (e) { /* */ }
  const w = b50W(), first = !w.first;
  if (first) { w.first = { id: c.id, n: c.name, day: clock().day }; W.ver++; }
  A.log(c, 'sys feat', first
    ? '帳篷邊的營火還亮著。遠征隊留下的木牌寫著「先到的人，記得把火續上」——你把名字刻在下面。這裡是 B50，深層營地。'
    : `帳篷邊的營火旁，木牌上已有別人的名字。你還是把「${c.name}」補在後面：終於走到 B50 了。`);
  if (b50Title(c)) A.log(c, 'feat', `你得到稱號「${B50_TITLE}」。`);
  addGuild(c, 2);
  inbox(c, first
    ? `【深層營地】你是這座城第一個走到 B50 的人。公會在名冊上多寫了一行：「${B50_TITLE}」。`
    : `【深層營地】你抵達了 B50。公會記下了你的名字——稱號「${B50_TITLE}」。`, 'loot ev');
  if (first) addNews(`【深層營地】${c.name} 抵達了 B50。遠征隊留下的帳篷裡，營火又亮了起來。`, 'deep', true);
  else addNews(`【深層營地】${c.name} 也走到了 B50。`, 'deep');
  W.ver++; wdOf(c).ver++;
}
// 走進營地時，營業中的設施給一句氣氛（同一趟不重複唸）
function b50CampMood(c) {
  if (!c || !c.loc || c.loc.town || c.loc.f !== 50) return;
  const zone = c.loc.zone, a = A.area(c); if (zone !== 'camp' && !(a && a.safe)) return;
  if (c.b50Mood) return;
  const R = B50F(), open = R.fac.filter((F) => b50Built(F.k));
  if (!open.length) return;
  c.b50Mood = 1;
  const line = open.length === R.fac.length
    ? '藥商帳篷的燈、休息帳的炊煙、鐵砧敲擊聲和滑索絞盤聲在營火旁交織——這裡已是真正的深層前線基地。'
    : open.length >= 2
      ? '藥商帳篷的燈和休息帳的煙，並排飄在營火上方。這裡已經不是臨時據點了。'
      : pick(open.map((F) => F.mood).filter(Boolean));
  if (line) A.log(c, 'sys', `【深層營地】${line}`);
}
H.on('enterFloor', (c, f, zone) => {
  if (f !== 50) return;
  b50Arrive(c);
  if (zone === 'camp' || (c.loc && c.loc.zone === 'camp')) b50CampMood(c);
});
// 踏出 B50 進入無圖地帶：只講一次
H.on('enterFloor', (c, f) => {
  if (f !== 51 || c.beyond51) return;
  c.beyond51 = 1;
  A.log(c, 'sys feat', '營火的光被拋在身後。公會地圖在這一層畫了一條虛線——再往下，沒有名字。');
});
// 走進沉鐘古城、墜星之淵：各講一次
H.on('enterFloor', (c, f) => {
  if (f === 61 && !c.beyond61) { c.beyond61 = 1; A.log(c, 'sys feat', '腳下的岩石變成了石板路。遠處有鐘聲——這裡曾經有人住過。'); }
  if (f === 66 && !c.beyond66) { c.beyond66 = 1; A.log(c, 'sys feat', '古城的地板塌了一個大洞。往下看，坑底在發光。'); }
});
// 葬禮當天回地面：認識的人／家人給一句餘韻（每人每場一次）
function funeralEcho(c) {
  const e = c.funEcho; if (!e) return;
  c.funEcho = null;
  A.log(c, 'sys', e.mine
    ? `【葬禮】墓園裡只剩風吹過石碑的聲音。${godN(e.fam)}站了許久才低聲開口：「${e.n}，回家了。」`
    : `【葬禮】在巷口遇見別著黑布的熟人，對方只輕聲說了一句：「${e.n} 的葬禮今天辦了。」你在原地停了片刻才繼續往前。`);
}
H.on('town', (c) => { anomEcho(c); c.b50Mood = 0; c.rvMood = 0; c.rvRaidMood = 0; c.sosMoodId = 0; c.sosMoodF = 0; c.anomMood = 0; philiaEcho(c); funeralEcho(c); whEcho(c); nwEcho(c); denEcho(c); warEcho(c); xenRaidEcho(c); });

// ---------------- 護衛委託（DEEP_PLAN K5）：委託人跟著你下地城，他不會打架、會被怪盯上 ----------------
// 學者：到 B{f} 待 10 分鐘讓他記錄（停駐壓力高），再帶回地面。
// 商人：到 B{f} 守攤 N 分鐘幫他趕怪（當場完成，不當電梯送貨）。
// 救援：到 B{f} 找到受傷的冒險者，帶回地面（回程壓力較高）。
const ESC_KIND = {
  scholar: { n: '學者', who: ['公會的怪物學者埃伊娜的老師', '學區的研究生', '迪安凱特眷族的藥師', '寫冒險小說的作家'], d: (e) => `護送委託人到 B${e.f}，讓他在那裡記錄 10 分鐘，再帶回地面`, stay: 600 },
  merchant: { n: '商人', who: ['里維拉的雜貨商', '「水晶亭」的老闆', '背著大包袱的行商'], d: (e) => `護送商人到 B${e.f}，幫他守攤趕怪 ${Math.round((e.stay || 360) / 60)} 分鐘`, stay: 360 },
  rescue: { n: '救援', who: ['受傷的新人', '跟隊伍走散的支援者', '腿斷了的老冒險者'], d: (e) => `到 B${e.f} 找到受傷的冒險者，把他帶回地面` },
};
const ESC_PERS = [['膽小', 1.35], ['冷靜', 1], ['愛說話', 1], ['逞強', .85]]; // 被盯上的機率倍率
const ESC_TG = .2;
const escW = () => W.esc || (W.esc = []);
function escPickF(top) {
  let f = clamp(top - Math.floor(rnd() * 3), 5, Math.min(D.MAX_FLOOR, top));
  if (f === D.SAFE_FLOOR) f = D.SAFE_FLOOR - 1; // 安全層沒怪可趕，守攤／記錄改到相鄰層
  return f;
}
function escNew() {
  const fs_ = chars().map((o) => o.maxFloor || 1).filter((f) => f >= 5); if (!fs_.length) return;
  const top = pick(fs_);
  const kind = rnd() < .28 ? 'merchant' : rnd() < .5 ? 'scholar' : 'rescue', K = ESC_KIND[kind];
  const f = escPickF(top);
  const [pers, tk] = pick(ESC_PERS);
  const e = { id: 'e' + (++W.seq), kind, f, who: pick(K.who), pers, tk, stay: K.stay || 0, until: W.sec + DAY * 2 };
  e.rew = Math.round(floorHourV(f) * (kind === 'merchant' ? .55 : .6) / 10) * 10; e.goal = K.d(e);
  escW().push(e);
}
function escHour() {
  W.esc = escW().filter((e) => !e.taken && W.sec < e.until);
  const escDay = weekTheme(clock().day).k === 'esc', cap = escDay ? 3 : 2; // Z5 護衛日多一張
  const before = W.esc.length;
  while (W.esc.length < cap && chars().some((o) => (o.maxFloor || 1) >= 5)) { const n = W.esc.length; escNew(); if (W.esc.length === n) break; W.ver++; }
  if (escDay && before < 3 && W.esc.length >= 3 && W.escSaid !== clock().day) { W.escSaid = clock().day; addNews('公會的懸賞板今天多貼了一張護衛委託。', 'bounty'); }
}
function escTake(c, id) {
  if (!c.loc.town || c.trip) return '要在地面的公會才能接。';
  const d = wdOf(c); if (d.esc) return '一次只能接一個護衛委託。';
  const e = escW().find((x) => x.id === id && !x.taken); if (!e) return '這個委託已經被接走了。';
  if ((c.maxFloor || 1) < e.f) return `你還沒到過 B${e.f}。`;
  e.taken = c.id; W.ver++;
  const p = A.stats(c), hp = Math.round(p.maxhp * .6);
  const stay = e.stay != null ? e.stay : (ESC_KIND[e.kind].stay || 0);
  d.esc = { ...e, stay, st: e.kind === 'rescue' ? 'find' : 'go', on: e.kind !== 'rescue', hp, max: hp, t: 0, potCd: 0 };
  d.ver++;
  const open = e.kind === 'rescue' ? `你接下了救援委託：${e.goal}。`
    : e.kind === 'merchant' ? `${e.who}（${e.pers}）跟上了你，背著一袋要在地下城賣的貨。「到了那層幫我守攤就行——電梯我自己會搭。」（${e.goal}）`
    : `${e.who}（${e.pers}）跟上了你。「拜託了……我只會拿筆，不會拿劍。」（${e.goal}）`;
  A.log(c, 'ev', open);
  return null;
}
function escFail(c, why) {
  const d = wdOf(c), e = d.esc; if (!e) return;
  d.esc = null; d.ver++; addGuild(c, -3);
  W.escMem = W.escMem || {}; W.escMem[e.who] = (W.escMem[e.who] || 0) + 1;
  A.log(c, 'danger ev', `【護衛失敗】${why}委託沒有完成，公會的評價掉了一點。`);
  // 地城裡失敗：回地面再給公會門口一句（當場失敗日誌已有）
  if (!(c.loc && c.loc.town)) c.escEcho = { ok: 0, who: e.who };
}
// 地面主動「放棄」：扣評價照舊，日誌不要寫成【護衛失敗】（跟確認框「放棄」對齊）
function escQuit(c) {
  const d = wdOf(c), e = d.esc; if (!e) return;
  d.esc = null; d.ver++; addGuild(c, -3);
  W.escMem = W.escMem || {}; W.escMem[e.who] = (W.escMem[e.who] || 0) + 1;
  A.log(c, 'sys', '【護衛】你向公會退掉了這張委託。評價掉了一點。');
}
const ESC_TITLE = [[5, '可靠的護衛'], [15, '公會指名的護衛']];
function escTitle(c, t) {
  const d = wdOf(c); d.escT = d.escT || []; if (d.escT.includes(t)) return false;
  d.escT.push(t); d.ver++; return true;
}
function escDone(c) {
  const d = wdOf(c), e = d.esc; if (!e) return;
  d.esc = null; d.ver++;
  const v = Math.round(e.rew * (d.god === 'ganesha' ? 1.3 : 1));
  c.money += v; addGuild(c, 4);
  const line = { scholar: '「這份記錄能寫成一整本書了！」', merchant: '「攤守住了，貨也賣得差不多——你是我見過最可靠的護衛。」', rescue: '「……謝謝你，我以為我回不來了。」' }[e.kind];
  A.log(c, 'loot q-named', `【護衛完成】${e.who}：${line}拿到 ₣${fmt(v)}。`);
  // 委託人才會給的東西（EXPERT §5）：學者＝怪物筆記、商人＝里維拉熟客折扣、救援＝一瓶高等藥謝禮
  if (e.kind === 'scholar') {
    const F = D.FLOORS[e.f], pool = (F && F.areas || []).flatMap((a) => a.mons || []).filter((k) => D.MON[k] && !D.MON[k].rare && !D.MON[k].lord);
    const mk = pool.length ? pick(pool) : null;
    if (mk) {
      c.book = c.book || {}; c.book[mk] = Math.max(c.book[mk] || 0, 5);
      A.log(c, 'loot rare', `${e.who}撕下一頁筆記塞給你：「${D.MON[mk].n}的弱點，寫在這裡。」（怪物手冊解鎖）`);
    }
  } else if (e.kind === 'merchant') {
    d.rvFav = Math.max(d.rvFav || 0, clock().day + 3);
    A.log(c, 'loot', `${e.who}塞給你一塊木牌：「里維拉認這個。三天內買東西打九折。」`);
  } else if (e.kind === 'rescue') {
    d.hipot = Math.min(10, (d.hipot || 0) + 1); d.ver++;
    A.log(c, 'loot', `${e.who}把身上最後一瓶高等回復藥塞給你：「……拿著。這次換我欠你。」`);
  }
  d.escN = (d.escN || 0) + 1;
  for (const [n, title] of ESC_TITLE) if (d.escN === n && escTitle(c, title)) {
    A.log(c, 'feat', `公會的櫃台小姐翻著名冊，抬頭看了你一眼：「……你已經平安送完 ${n} 趟了。」——你得到稱號「${title}」。`);
    inbox(c, `【護衛】你得到稱號「${title}」。`, 'loot ev');
  }
  addNews(`${c.name} 完成了護衛委託：${e.goal}。`, 'bounty');
  // 商人等在地城當場結算：回地面再給公會門口一句（回地面才結算的不重複唸）
  if (!(c.loc && c.loc.town)) c.escEcho = { ok: 1, who: e.who, kind: e.kind };
}
// 護衛在地城結算後第一次回地面：公會門口一句
function escEcho(c) {
  const e = c.escEcho; if (!e || !c.loc || !c.loc.town) return;
  c.escEcho = null;
  A.log(c, 'sys', e.ok
    ? '【護衛】公會門口還貼著你剛交的那張單。櫃台小姐朝你點了點頭。'
    : '【護衛】公會的懸賞板少了一張單。有人小聲說：「那個委託……沒人送回來。」');
}
// Z7：把護衛交給同層的同行朋友（組隊或同遠征）
function escHand(c, toId) {
  const d = wdOf(c), e = d.esc; if (!e) return '沒有護衛委託。';
  if (c.loc.town || c.trip) return '要在地下城裡才能交接。';
  const o = chars().find((x) => x.id === toId || A.pubId(x) === toId); if (!o || o === c) return '找不到對方。';
  if (!o.loc || o.loc.town || o.trip || o.loc.f !== c.loc.f) return '對方要跟你在同一層。';
  if (wdOf(o).esc) return '對方已經有護衛了。';
  const gCo = require('./coop').grp(c), sameCoop = !!(gCo && gCo === require('./coop').grp(o));
  const sameParty = sameCoop || !!(c.party && (c.party.ids || []).includes(o.id)) || !!(o.party && (o.party.ids || []).includes(c.id));
  const a = pexpOf(c), b = pexpOf(o), samePexp = !!(a && b && a === b);
  if (!sameParty && !samePexp) return '只能交給同行的朋友（組隊或同遠征）。';
  wdOf(o).esc = { ...e, away: 0, awayT: 0 }; d.esc = null; d.ver++; wdOf(o).ver++;
  A.log(c, 'sys', `你把${e.who}交給了${o.name}：「接下來交給你。」`);
  A.log(o, 'ev', `${c.name}把護衛委託交給你：${e.who}跟上了你。（${e.goal}）`);
  return null;
}
// 停駐任務中（守攤／記錄／救援回程）：怪更愛盯委託人、更容易亂跑
function escOnJob(c, e) {
  if (!e || !c.loc || c.loc.town) return false;
  const f = c.loc.f;
  if (e.kind === 'merchant' && e.st === 'go' && f === e.f) return true;
  if (e.kind === 'scholar' && e.st === 'go' && f === e.f) return true;
  if (e.kind === 'rescue' && e.st === 'back') return true;
  return false;
}
// 地城裡：進度、委託人的回復和喝藥
function escTick(c, p) {
  const d = c.wd, e = d && d.esc; if (!e) return;
  const f = c.loc.f, az = A.area(c);
  if (e.st === 'find' && f === e.f && rnd() < .02) { e.st = 'back'; e.on = true; A.log(c, 'ev', `你在岩壁的陰影裡找到了${e.who}。他靠著你的肩膀站起來：「……得救了。」接下來得把他平安帶回地面。`); }
  // 舊委託相容：沒有 stay、目標是 B18 的商人＝送到里維拉
  if (e.st === 'go' && e.kind === 'merchant' && e.f === D.SAFE_FLOOR && !(e.stay > 0) && f === D.SAFE_FLOOR && az && az.safe) { escDone(c); return; }
  // 商人：到目標層守攤；亂跑時進度變慢；時間到當場結算（不必回地面）
  if (e.st === 'go' && e.kind === 'merchant' && f === e.f && (e.stay > 0 || e.f !== D.SAFE_FLOOR)) {
    const need = e.stay || ESC_KIND.merchant.stay;
    e.t += e.away ? TICK * .35 : TICK;
    if (e.t >= need) { A.log(c, 'ev', `${e.who}把攤布收起來，拍了拍你的肩：「夠了！剩下的我自己回里維拉。」`); escDone(c); return; }
  }
  // 學者：目標層記錄；亂跑時進度變慢；記完再帶回地面
  if (e.st === 'go' && e.kind === 'scholar' && f === e.f) {
    const need = e.stay || ESC_KIND.scholar.stay;
    e.t += e.away ? TICK * .4 : TICK;
    if (e.t >= need) { e.st = 'back'; e.t = need; A.log(c, 'ev', `${e.who}啪地闔上筆記本：「記好了！回去吧——這一層的怪好像盯上我了。」`); }
  }
  if (!e.on) return;
  // Z7：委託人偶爾亂跑（停駐／回程時更常鑽走）
  const job = escOnJob(c, e);
  if (e.away) { e.awayT = (e.awayT || 0) + TICK; if (e.awayT >= (job ? 10 : 8)) { e.away = 0; e.awayT = 0; A.log(c, 'sys', `${e.who}又縮回你身後。`); } }
  else if (c.mons.length && rnd() < (job ? .028 : .01)) { e.away = 1; e.awayT = 0; A.log(c, 'sys', job ? `${e.who}被怪一嚇就往岩縫鑽……守不住的話進度會拖。` : `${e.who}一緊張就往旁邊鑽……你得盯緊一點。`); }
  if (!c.mons.length) e.hp = Math.min(e.max, e.hp + e.max * .02 * TICK);
  if (e.potCd > 0) e.potCd -= TICK;
  if (e.cd > 0) e.cd -= TICK;
  if (e.hp < e.max * .35 && !(e.potCd > 0) && c.potions > 0) { c.potions--; e.hp = Math.min(e.max, e.hp + e.max * .5); e.potCd = 10; A.log(c, 'me', `你把一瓶回復藥水塞給${e.who}。（剩 ${c.potions} 瓶）`); }
}
// 怪物出手時：有一定機率改打委託人（挑釁中不會）
function escHit(c, m, rel) {
  const d = c.wd, e = d && d.esc; if (!e || !e.on || m.ext || m.co || !c.loc || c.loc.town || (m.taunt > 0)) return false;
  if ((c.arts && c.arts.st && c.arts.st.guard && c.arts.st.guard.t > 0) && rnd() < .5) return false; // 防禦姿態：守在他前面
  if (e.cd > 0) return false; // 剛挨了一下：你已經擋到他前面
  const job = escOnJob(c, e);
  const pk = ESC_TG * e.tk * (e.away ? 1.6 : 1) * (job ? 1.45 : 1) * (m.eng ? .3 : 1) * ((c.party && c.party.mem || []).some((a) => a.hp > 0) ? .7 : 1); // 停駐／回程更常被盯；纏鬥的怪很少轉頭；有隊友更少
  if (rnd() >= pk) return false;
  let dm = Math.max(1, Math.round(m.atk * (rel ? rel.k : 1) * (.85 + rnd() * .3) * .8));
  if (rel && rel.mag && !rel.warned) dm = Instant.single(e.max, dm);
  // 最後一下：你還站得穩，就撲過去替他擋（每趟一次）
  if (e.hp - dm <= 0 && !e.saved && c.hp > A.stats(c).maxhp * .3) {
    e.saved = 1; e.cd = 6; const take = Math.min(dm, c.hp - 1); c.hp -= take;
    A.log(c, 'danger ev', `${m.n} 朝${e.who}撲過去——你撞開了牠，替他挨下這一下（${fmt(take)}）。${e.who}縮到你身後：「對、對不起……」`);
    return true;
  }
  const h0 = e.hp; e.hp -= dm; e.cd = 4;
  A.log(c, e.hp < e.max * .5 && h0 >= e.max * .5 ? 'danger ev' : 'danger', `${m.n} 繞過你衝向${e.who}！${rel ? `「${rel.n}」` : ''}打中了他（${fmt(dm)}）。${e.hp > 0 ? (e.hp < e.max * .5 && h0 >= e.max * .5 ? `${e.who}踉蹌了一下，臉色發白。` : e.pers === '膽小' ? '「哇啊啊！」' : '') : ''}`);
  if (e.hp <= 0) escFail(c, `${e.who}倒下了，被路過的冒險者抬回地面。`);
  return true;
}
H.api.escHit = (c, m, rel) => escHit(c, m, rel);
// ---------------- 地城現象 ----------------
function applyAnom() {
  for (const [f, F] of Object.entries(D.FLOORS)) F.areas.forEach((a, i) => { const b = BASE_RARE[f + ':' + i]; if (b != null && a.rare) a.rare[1] = b; });
  const an = W.anom; if (!an || an.st !== 'on') return;
  const S = WD.ANOM.find((x) => x.k === an.k); if (!S) return;
  for (const f of S.fl) D.FLOORS[f] && D.FLOORS[f].areas.forEach((a, i) => { if (a.rare && a.rare[0] === S.mon) a.rare[1] = BASE_RARE[f + ':' + i] * S.k2; });
}
function anomHour() {
  const an = W.anom;
  if (an && an.st === 'soon' && W.sec >= an.at) { an.st = 'on'; an.until = W.sec + DAY; applyAnom(); const S = WD.ANOM.find((x) => x.k === an.k); addNews(`【地城現象】${S.n}！（${S.d}，持續一天）`, 'anom', true); anomOnNotify(an, S); }
  else if (an && an.st === 'on' && W.sec >= an.until) {
    const S = WD.ANOM.find((x) => x.k === an.k);
    W.anomEcho = { k: an.k, day: clock().day, n: S ? S.n : '異常現象' };
    W.anom = null; applyAnom(); addNews('地城的異常現象平息了。', 'anom');
    anomEndNotify(S);
    for (const o of chars()) if (o.loc && o.loc.town) anomEcho(o);
  }
}
function anomDaily() {
  if (W.anom || rnd() > .2) return;
  const S = pick(WD.ANOM);
  W.anom = { k: S.k, st: 'soon', at: W.sec + DAY * (.5 + rnd() * .5) };
  for (const c of chars()) if (wdOf(c).god === 'hermes') inbox(c, `【赫爾墨斯的情報】「噓——明天左右，${S.n}。${S.d}。別說是我說的喔。」`, 'rare ev');
}
// 現象進行中走進相關樓層：給一句氣氛（同一趟不重複；回地面清旗）
const ANOM_MOOD = {
  papilio: '藍色的翅膀在通道裡刷刷作響。B6–7 今晚不像平常——藍蝶多到擋路。',
  dragon: '岩壁上傳來幼龍的尖叫。B11–12 的空氣發燙——目擊情報不是謠言。',
};
function anomFloorMood(c) {
  if (!W || !c || !c.loc || c.loc.town) return;
  const an = W.anom; if (!an || an.st !== 'on') return;
  const S = WD.ANOM.find((x) => x.k === an.k); if (!S || !(S.fl || []).includes(c.loc.f)) return;
  if (c.anomMood === an.k) return;
  c.anomMood = an.k; c.anomSaw = an.k;
  A.log(c, 'danger ev', `【地城現象】${ANOM_MOOD[an.k] || `${S.n}——${S.d}。`}`);
}
// 地城現象開打：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；掉率／怪量照舊）
function anomOnNotify(an, S) {
  const n = (S && S.n) || '異常現象', d = (S && S.d) || '地城裡不對勁';
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, `【地城現象】${n}！（${d}，持續一天）`, 'danger ev');
    if (!(c.loc && c.loc.town)) c.anomOnEcho = { day: clock().day, k: an.k, n };
  }
}
function anomOnEcho(c) {
  const e = c.anomOnEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.anomOnEcho = null; return; }
  // 已平息：改由 anomEcho 唸；進行中才補開打餘韻
  if (!W.anom || W.anom.st !== 'on' || W.anom.k !== e.k) { c.anomOnEcho = null; return; }
  c.anomOnEcho = null;
  A.log(c, 'sys', `【地城現象】公會告示板上貼著「${e.n}」——地城裡有異常，會持續一陣子。`);
}
// 地城現象平息：有眷族的人 inbox；地面當場／地城錯過回地面再走 anomEcho（只敘事；掉率／怪量照舊）
function anomEndNotify(S) {
  const n = (S && S.n) || '異常現象';
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, `【地城現象】「${n}」平息了。`, 'sys ev');
  }
}
// 平息後第一次回地面：公會門口／廣場一句（走過相關樓層／路過）；一天內一次
function anomEcho(c) {
  const e = W && W.anomEcho; if (!e) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day - (e.day || 0) > 1) return;
  if (c.anomEchoDay === e.day && c.anomEchoK === e.k) return;
  c.anomEchoDay = e.day; c.anomEchoK = e.k;
  const saw = c.anomMood === e.k || c.anomSaw === e.k;
  A.log(c, 'sys', saw
    ? `【地城現象】公會門口有人在聊：「${e.n}平息了。」你腳上還沾著地城裡的氣息。`
    : `【地城現象】廣場上有人說：地城裡的「${e.n}」平息了。`);
}
H.on('enterFloor', (c, f) => { if (f) anomFloorMood(c); });


// ---------------- 神會（二つ名）----------------
function traitsOf(c) {
  const t = [], cnt = c.cnt || {}, F = require('./fun');
  if (cnt.mino) t.push('mino');
  if ((c.faintN || 0) >= 10) t.push('faint');
  if ((cnt.help || 0) >= 8) t.push('help');
  if ((cnt.elite || 0) >= 20) t.push('elite');
  if ((cnt.party || 0) >= 10) t.push('party');
  if (c.money >= 200000) t.push('rich');
  if (c.wd && c.wd.cnt.war) t.push('war');
  if (c.wd && c.wd.cnt.boss) t.unshift('giant');
  const ks = ['str', 'end', 'dex', 'agi', 'mag'];
  const best = ks.reduce((a, k) => (F.stOf(c, k) > F.stOf(c, a) ? k : a), 'str');
  t.push(best);
  return t;
}
function genTitle(wt, traits, lv) {
  const T = WD.TITLE, nn = pick(T.noun[wt] || T.noun.sword);
  const pool = traits.filter((k) => T.adj[k]);
  const key = pool.length && rnd() < .85 ? pick(pool.slice(0, 2).concat(pool)) : (lv <= 2 ? 'rookie' : pick(Object.keys(T.adj)));
  const aa = pick(T.adj[key]);
  const r = rnd();
  let title, ruby;
  if (r < .2) { const ch = pick(T.chuuni); title = ch[0] + nn[0]; ruby = `${ch[1]} ${nn[1]}`; }
  else if (r < .6) { title = `${aa[0]}之${nn[0]}`; ruby = `${aa[1]} ${nn[1]}`; }
  else { title = aa[0] + nn[0]; ruby = `${aa[1]} ${nn[1]}`; }
  return { title, ruby };
}
// NPC 的二つ名：照個性挑字，盡量不跟別人撞名
const NPC_TR = { hot: ['str'], cold: ['dex', 'dark'], timid: ['agi'], proud: ['str', 'dark'], gentle: ['help'], cunning: ['agi', 'dark'], greedy: ['rich'], serious: ['end'], friendly: ['end'], lazy: ['faint'] };
function npcTitle(n, boss) {
  const tr = (NPC_TR[n.pers] || ['str']).slice(); if (boss) tr.unshift('giant', 'giant');
  const used = new Set(W.npcs.map((o) => o.alias).filter(Boolean));
  for (const c of chars()) if (c.wd && c.wd.alias) used.add(c.wd.alias);
  let t; for (let i = 0; i < 40; i++) { t = genTitle(n.wt, tr, n.lv); if (!used.has(t.title)) break; }
  return t;
}
// Lv.2 以上卻沒有二つ名的人（以前的神會就該取了）：
// 冒險者的眷族裡的人排進下一次神會，讓大家看得到；其他人當作早就有了，直接補上。
function aliasBackfill() {
  const mine = new Set(chars().map((o) => o.wd && o.wd.god).filter(Boolean));
  for (const n of W.npcs) {
    if (n.alias || n.lv < 2 || n.fam === 'thanatos' || !alive(n)) continue;
    if (mine.has(n.fam)) { if (!W.denQ.some((e) => e.t === 'npc' && e.id === n.id)) W.denQ.push({ t: 'npc', id: n.id, lv: n.lv }); }
    else { const t = npcTitle(n); n.alias = t.title; n.ruby = t.ruby; }
  }
}
function denatus() {
  const q = W.denQ.sort((x, y) => (x.boss ? 1 : 0) - (y.boss ? 1 : 0)); W.denQ = [];
  const host = pick(WD.TITLE.host), day = clock().day, named = [];
  if (!q.length) {
    addNews(`【神會】今天的神會沒有新升級的孩子。${host}提議改成喝酒大會，全場通過。`, 'den', true);
    W.denEcho = { day, n: 0, named }; for (const c of chars()) if (c.loc && c.loc.town) denEcho(c); return;
  }
  addNews(`【神會】巴別塔頂樓召開了神會，主持人是${host}。這次有 ${q.length} 位冒險者要命名。`, 'den', true);
  const seen = new Set(), npcT = [], rest = [];
  const mineF = new Set(chars().map((o) => o.wd && o.wd.god).filter(Boolean));
  for (const e of q) {
    const key = e.t + e.id; if (seen.has(key)) continue; seen.add(key);
    if (e.t === 'npc') {
      const n = npcById(e.id); if (!alive(n)) continue;
      if (e.boss && n.alias) continue;
      const t = npcTitle(n, e.boss || n.boss); n.alias = t.title; n.ruby = t.ruby;
      // 有名的（Lv.4 以上、討伐歌利亞、玩家的眷族、玩家認識的）一人一則；其他人最後合成一則（以前一次神會洗掉整個新聞欄）
      const star = e.boss || n.boss || n.lv >= 4 || mineF.has(n.fam) || chars().some((c) => affOf(c, n) >= 30);
      if (star) addNews(`【神會】${e.boss ? '討伐歌利亞的' : ''}${n.n}（${famN(n.fam)}，Lv.${n.lv}）的二つ名：『${t.title}（${t.ruby}）』`, 'den');
      else rest.push(`${n.n}『${t.title}』`);
      npcT.push(`${n.n}『${t.title}』`);
      for (const c of chars()) if (wdOf(c).god === n.fam || affOf(c, n) >= 30) inbox(c, `【神會】${n.n} 拿到了二つ名『${t.title}』！`, 'loot ev');
    } else {
      const c = chars().find((o) => o.id === e.id); if (!c) continue;
      const d = wdOf(c), used = new Set([...W.npcs.map((o) => o.alias), ...chars().map((o) => o.wd && o.wd.alias)].filter(Boolean));
      let t; for (let i = 0; i < 40; i++) { t = genTitle(A.gw(c).t, traitsOf(c), c.lv); if (!used.has(t.title)) break; } // 盡量不跟別人撞名
      const jokes = [];
      while (jokes.length < 2) { const j = fill(pick(WD.TITLE.joke), { w: WD.WEAPN[A.gw(c).t] || '劍', n: c.name.slice(0, 1) }); if (!jokes.includes(j)) jokes.push(j); }
      const g = d.god && WD.FAMS[d.god];
      d.alias = t.title; d.ruby = t.ruby; d.titles.push({ lv: c.lv, t: t.title, r: t.ruby, day });
      d.titleNew = { title: t.title, ruby: t.ruby, lv: c.lv, host, jokes: jokes.map((j) => `${pick(WD.TITLE.host)}：${j}`), react: pick(WD.TITLE.react), god: g ? g.god : '', godLine: g ? g.den : '', hostLine: WD.FAMS[Object.keys(WD.FAMS).find((k) => WD.FAMS[k].god === host)]?.den || '' };
      d.ver++; named.push(c.id);
      addNews(`【神會】${c.name}（${famN(d.god)}，Lv.${c.lv}）的二つ名：『${t.title}（${t.ruby}）』`, 'den', true);
      A.log(c, 'feat', `✦ 神會結束了。你的二つ名是——『${t.title}（${t.ruby}）』`);
      // 同眷族其他人：inbox（跟 NPC 命名一樣）；地城錯過的靠 denEcho 街景補一句
      if (d.god) for (const o of pcMembers(d.god)) if (o !== c) inbox(o, `【神會】${c.name} 拿到了二つ名『${t.title}』！`, 'loot ev');
    }
  }
  if (rest.length) addNews(`【神會】其他命名：${rest.slice(0, 8).join('、')}${rest.length > 8 ? `……等 ${rest.length} 位` : ''}。`, 'den');
  // NPC 的二つ名在聊天室合成一句（一人一句會洗版；完整的在新聞欄）
  if (npcT.length && LIVE) A.emit(`【神會】這次的二つ名：${npcT.slice(0, 6).join('、')}${npcT.length > 6 ? `……等 ${npcT.length} 位` : ''}。`, 'den');
  W.denEcho = { day, n: q.length, named };
  for (const c of chars()) if (c.loc && c.loc.town) denEcho(c);
}
// 神會結束後第一次回地面：街上一句餘韻（自己被命名／同眷族被命名／路過；喝酒大會另句；一天內）
function denEcho(c) {
  const e = W && W.denEcho; if (!e) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day - (e.day || 0) > 1) return;
  if (c.denEchoDay === e.day) return;
  c.denEchoDay = e.day;
  const did = (e.named || []).includes(c.id);
  const g = wdOf(c).god;
  const mate = !did && g && (e.named || []).map((id) => chars().find((o) => o.id === id)).find((o) => o && wdOf(o).god === g);
  const alias = mate && wdOf(mate).alias;
  A.log(c, 'sys', !e.n
    ? '【神會】巴別塔頂樓傳出笑聲——今晚改成喝酒大會了。街上有人搖頭，有人跟著舉杯。'
    : did
      ? '【神會】巴別塔頂樓的燈還亮著。有人在街上念你的二つ名，念得不太順。'
      : mate && alias
        ? `【神會】巴別塔頂樓的燈還亮著。同眷族有人在街上喊：『${alias}』——那是 ${mate.name} 剛拿到的二つ名。`
        : '【神會】巴別塔頂樓的窗還亮著。街上有人在傳今晚剛取的二つ名。');
}

// ---------------- 每小時、每天 ----------------
function hourly() {
  const { h, day } = clock();
  if (h === 0) daily(day);
  for (const c of chars()) { const d = wdOf(c); if (d.god && !d.whim) whimNew(c); } // 剛加入眷族、或神意出現之前的舊存檔
  npcHour();
  pexpHour();
  packHour();
  xenosArc();
  xenosRaidHour();
  expHour();
  whHour();
  nwHour();
  recruitHour();
  marketHour();
  bountyHour();
  tensionHour();
  warHour();
  philiaHour();
  rvHour();
  escHour();
  anomHour();
  H.run('worldHour', h, day); // 外掛的世界活動（school.js 學區）
  if (h === 12 && day % 7 === 0) denatus();
  // 公會補新人
  const n = W.npcs.filter(alive).length;
  if (n < NPC_MIN && rnd() < .25) registerRookie();
  // 死掉很久的從名冊拿掉（留 6 天當紀念）
  W.npcs = W.npcs.filter((x) => x.st !== 'dead' || day - x.died < 6);
  W.ver++;
}
function daily(day) {
  aliasBackfill();
  natDaily();
  nwCheck();
  popDaily();
  // 葬禮
  for (const f of W.funerals || []) if (f.d <= day) {
    const n = npcById(f.id); if (!n) continue;
    addNews(fill(pick(WD.NEWS.funeral), { n: n.n, fam: famN(n.fam), god: godN(n.fam), loc: WD.FAMS[n.fam] ? WD.FAMS[n.fam].loc : '公墓' }), 'death');
    for (const c of chars()) {
      const mine = wdOf(c).god === n.fam, close = affOf(c, n) >= 30;
      if (!mine && !close) continue;
      if (c.funEcho && c.funEcho.mine && !mine) continue;
      c.funEcho = { id: n.id, n: n.n, fam: n.fam, day, mine: !!mine };
    }
  }
  W.funerals = (W.funerals || []).filter((f) => f.d > day);
  famRecruitDaily();
  expDaily();
  anomDaily();
  ecoDaily();
  for (const c of chars()) { const d = wdOf(c); if (d.god && (!d.whim || d.whim.wk !== whimWk())) whimNew(c); } // 新的一週：新的神意
  pcWarCheck();
  H.run('worldDay', day);
  // 市場：某個眷族大量收購
  if (rnd() < .5) {
    const m = pick(Object.keys(W.mkt)), k = pick(Object.keys(WD.FAMS).filter((x) => x !== 'thanatos' && x !== 'hestia'));
    marketShock([m], .25, `${famN(k)}在大量收購`, true);
  }
  // 怪物祭前兩天：皮和翅膀漲價（做服裝和道具）
  if (day % PHILIA_MOD === (PHILIA_REM + PHILIA_MOD - 2) % PHILIA_MOD) marketShock(Object.keys(W.mkt).filter((m) => /皮|翅膀|毛/.test(m)), .2, '怪物祭快到了，攤販在準備服裝和道具', true);
  // 眷族的 NPC 成員把收入的一部分交給眷族；神會那天公會收稅
  for (const k of Object.keys(WD.FAMS)) {
    const s = famState(k);
    if (managed(k)) familyDaily(k, day);
    if (!BIG.has(k) && pcMembers(k).length) payUpkeep(k, day);
    if (day % 7 === 0 && !BIG.has(k)) taxTake(k, day);
  }
  // 在地面的玩家領每日的東西
  for (const c of chars()) if (c.loc && c.loc.town) dailyClaim(c);
  // 緊張度自然消退一點；偶爾和解
  for (const k of Object.keys(W.tension)) { W.tension[k] = r1(W.tension[k] * .97); if (rnd() < .03 && W.tension[k] > 30) { const [a, b] = k.split('|'); W.tension[k] = r1(W.tension[k] * .5); addNews(fill(pick(WD.NEWS.calm), { a: famN(a), b: famN(b), f: 3 + Math.floor(rnd() * 15) }), 'fight'); } }
}
// 食堂：每趟出門帶家裡做的菜（自己買的料理優先）
function homeMeal(c) {
  const d = wdOf(c); if (d.meal || !d.god) return;
  const kl = clamp(homeLv(c, 'kitchen'), 0, 3); if (kl) d.meal = { k: 'home' + kl, used: false };
}
function dailyClaim(c) {
  const d = wdOf(c), { day } = clock();
  if (d.dc >= day || !d.god) return;
  d.dc = day; d.ver++;
  const h = famState(d.god).home, got = [];
  const owe = (famState(d.god).due || 0) > 0;
  const ph = owe ? 0 : h.pharmacy || 0, gath = ph ? npcMembers(d.god).filter((n) => jobOf(n) === 'gather').length : 0;
  const pot = ([0, 3, 6, 10][ph] || 0) + Math.min(ph * 4, gath * ph);
  if (pot) { A.addPot(c, pot); got.push(`回復藥水 ×${pot}${gath ? `（採集的家人帶回藥草，多 ${Math.min(ph * 4, gath * ph)} 瓶）` : ''}`); }
  const st = owe ? 0 : clamp(h.forge || 0, 0, 3); if (st) { c.ws = c.ws || {}; c.ws.enh = (c.ws.enh || 0) + st; c.invVer = (c.invVer || 0) + 1; got.push(`強化石 ×${st}`); }
  if (d.god === 'soma' && day - d.soma >= 3) { d.soma = day; const v = Math.round(300 * Math.pow(3.2, (c.lv || 1) - 1)); c.money += v; got.push(`神酒分紅 ₣${fmt(v)}`); }
  if (got.length) A.log(c, 'loot', `【${famN(d.god)}】今天的配給：${got.join('、')}。`);
  if (owe && (h.pharmacy || h.forge)) A.log(c, 'sys', `【${famN(d.god)}】藥房和鍛冶場的爐子是冷的——維護費還欠著。`);
}

// ---------------- 地下城裡的相遇 ----------------
function candidates(c) {
  const f = c.loc.f;
  if (LIVE) return W.npcs.filter((n) => n.st === 'dun' && Math.abs(n.f - f) <= 1);
  return W.npcs.filter((n) => inCity(n) && n.st !== 'exp' && n.fam !== 'thanatos' && (([lo, hi]) => f >= lo - 1 && f <= hi)(rangeOf(n)));
}
function encGap(c) {
  const g = (240 + rnd() * 240) * (1 - .1 * homeLv(c, 'guest'));
  return wdOf(c).god === 'loki' ? g * .9 : g;
}
function encounter(c, p) {
  if (c.rival && c.rival.on) return; // 黑角一對一：路過的冒險者不來插手
  const d = wdOf(c), x = wx(c);
  let cs = candidates(c);
  // 約好的人優先（且不被下面洛基「常遇前輩」蓋掉——以前約了也會被換成別人）
  let dated = false;
  if (d.date) { const dn = npcById(d.date.id); if (alive(dn) && dn.st !== 'exp' && dn.st !== 'hurt' && dn.st !== 'party' && !dn.trap && !inParty(dn.id)) { dn.st = 'dun'; dn.f = c.loc.f; dn.left = Math.max(dn.left, 3); cs = [dn]; dated = true; } }
  if (!cs.length) { x.enc = 60 + rnd() * 60; return; }
  // 洛基眷族：常常遇到自家前輩（有約會時跳過，免得把約好的人沖掉）
  if (!dated && d.god === 'loki' && rnd() < .3) { const ls = W.npcs.filter((n) => isMember(n, 'loki') && n.st !== 'exp' && n.st !== 'hurt'); if (ls.length) { const n = pick(ls); n.st = 'dun'; n.f = c.loc.f; n.left = Math.max(n.left, 2); cs = [n]; } }
  const n = pick(cs);
  n.f = c.loc.f; const pals = palsOf(n); for (const m of pals) m.f = c.loc.f;
  const first = meet(c, n);
  if (first) A.log(c, 'sys npc', `你遇到了 ${npcDesc(n)}（Lv.${n.lv}・${famN(n.fam)}・${WD.WEAPN[n.wt]}）${pals.length ? `，跟${pals.map((m) => m.n).join('、')}結伴` : ''}。「${n.intro}」`);
  if (d.date && d.date.id === n.id) { d.date = null; d.ver++; A.log(c, 'sys npc', `${n.n} 照約定在 B${c.loc.f} 等你。「來了啊，走吧！」`); cohunt(c, n, 120); return; }
  const a = affOf(c, n), P = WD.PERS[n.pers], g = d.god;
  const hostile = a < -15 || relGod(c, n.fam) <= -30 || n.fam === 'thanatos';
  const zm = ((A.area(c) || {}).mons || []).length > 0; // 樓層主大廳、里維拉、營地沒有怪可引
  const calm = zm && c.mons.length <= 1 && c.hp >= p.maxhp * .5 && !c.ev.cur && !c.ev.ask;
  const w = {
    greet: 8,
    hunt: n.fam === 'thanatos' ? 0 : Math.max(0, 26 + (a > 20 ? 10 : 0) - (hostile ? 20 : 0)),
    rescue: calm && n.fam !== 'thanatos' ? 12 : 0,
    pass: calm ? (P.pass * 14 + (hostile ? 12 : 0) + (repOf(c, n.fam) < -20 ? 8 : 0)) * (g === 'ishtar' ? .5 : 1) : 0,
    trade: c.potions >= 3 && n.fam !== 'thanatos' ? 9 : 0,
    info: n.fam === 'thanatos' ? 0 : 12 + (n.fam === 'hermes' ? 10 : 0),
    duel: c.mons.length === 0 && c.hp > p.maxhp * .7 && !c.ev.cur && !c.ev.ask ? P.duel * 20 + (n.fam === 'freya' && g === 'freya' ? 30 : 0) + (n.fam === 'freya' ? 4 : 0) : 0,
  };
  let r = rnd() * Object.values(w).reduce((s, v) => s + v, 0), k = 'greet';
  for (const [kk, v] of Object.entries(w)) { r -= v; if (r <= 0) { k = kk; break; } }
  ({ greet, hunt: (c2, n2) => cohunt(c2, n2, 50 + rnd() * 40), rescue, pass, trade, info, duel })[k](c, n, p);
  d.cnt[k] = (d.cnt[k] || 0) + 1;
}
function greet(c, n) {
  if (n.fam === 'thanatos') { A.log(c, 'danger npc', `通道的另一頭站著一個披著灰色兜帽的人影。你眨了一下眼——人影不見了。（${n.n}）`); return; }
  const pals = palsOf(n), line = npcLine(n, 'greet');
  if (pals.length) A.log(c, 'sys npc', `${n.n} ${pick(WD.WEAPV[n.wt] || WD.WEAPV.sword)}，${pick(pals).n}從旁補上一擊，打倒了一隻怪物。「${line}」${pick([`${palNames([n, ...pals])}繼續往前。`, `${pick(pals).n}回頭喊了一聲：「走了！」`, '他們擦了擦汗，往更深處走去。'])}`);
  else if (isLone(n) && n.f >= 20) A.log(c, 'sys npc', `${n.n} 一個人站在怪物的殘骸中間。「${line}」${pick(['然後頭也不回地往深處走。', '身上沒有一道新傷。', '你讓開一點路，他擦身而過。'])}`);
  else A.log(c, 'sys npc', `${n.n} ${pick(WD.WEAPV[n.wt] || WD.WEAPV.sword)}，打倒了一隻怪物。「${line}」${pick(['然後繼續往前。', '你們擦身而過。', '他朝你揚了揚下巴。'])}`);
  addAff(c, n, 1);
}
function cohunt(c, n, t) {
  const x = wx(c);
  x.help = { id: n.id, t, st0: c.stones, k: 0 };
  const pals = palsOf(n);
  A.log(c, 'sys npc ev', `【相遇】${n.n}（Lv.${n.lv}）${pals.length ? `和同伴${pals.map((m) => m.n).join('、')}` : ''}：「${npcLine(n, 'hunt')}」——一起狩獵一陣子。`);
}
// 稀有、強化種、牛頭人照舊（前中期的成長是照這個校準的；sim 紅線）
const helpBig = (m) => !!(m && (m.ext || m.boss || m.lord || m.ecoLord || m.named || m.rival));
// 這一層、這一區普通怪的血量（跟 engine.spawn 同一套倍率；組隊倍率不算）
function floorMobHp(c) {
  const f = c.loc.f, z = D.areaOf(f, c.loc.zone) || {}, L = (z.mons || []).map((k) => D.MON[k]).filter((b) => b && !b.fixed && !b.rare);
  if (!L.length) return 1;
  const k = L[0] && Object.keys(D.MON).find((x) => D.MON[x] === L[0]), mk0 = D.monK(f), ag = D.monAge ? D.monAge(k, f) : 1;
  return Math.max(1, Math.round(L.reduce((s, b) => s + b.hp, 0) / L.length * mk0.hp * ag * (z.hpK || 1)));
}
function helpTick(c) {
  const x = wx(c), h = x.help, n = npcById(h.id);
  h.t -= TICK;
  if (!alive(n) || h.t <= 0) {
    x.help = null;
    if (!alive(n)) return;
    const got = c.stones - h.st0;
    let s = `${n.n}：「${npcLine(n, 'end')}」（一起打倒了 ${h.k} 隻）`;
    if ((n.pers === 'greedy' || n.pers === 'cunning') && got > 0) { const take = Math.floor(got * .4); c.stones -= take; s += ` ——他拿走了 ₣${fmt(take)} 份的魔石。`; addAff(c, n, 2); }
    else addAff(c, n, 4);
    addRep(c, n.fam, 1);
    A.log(c, 'sys npc', s);
    return;
  }
  // 黑角的一對一：同行的人退到一旁看，不插手（以前會照怪的最大 HP 比例砍，牠幾秒就倒）
  if (c.rival && c.rival.on) { if (!h.duel) { h.duel = 1; A.log(c, 'sys npc', `${n.n}看了黑角一眼，退到通道邊：「一對一？……那我不插手。」`); } return; }
  h.duel = 0;
  if (!c.mons.length || rnd() > .16 + .03 * n.lv) return;
  const m = pick(c.mons), frac = clamp(.15 + .1 * n.lv - .012 * c.loc.f, .1, .9);
  // 強敵（樓層主、深層王、生態王、特別種、黑角）：照這一層普通怪的血量砍，不照牠的；最後一擊留給你（12-09：以前同行的人幾跳就砍倒歌利亞）
  const big = helpBig(m), base = big ? Math.min(m.maxhp, floorMobHp(c)) : m.maxhp;
  let dmg = Math.max(1, Math.round(base * frac * (.8 + rnd() * .4)));
  if (n.wt === 'staff') dmg = Instant.single(base, dmg);
  if (big) dmg = Math.max(0, Math.min(dmg, m.hp - 1));
  m.hp -= dmg;
  { const who = ((P) => (P.length && rnd() < .5 ? pick(P) : n))(palsOf(n)); // 同伴也會出手（傷害照原本算，只是換人說）
    A.log(c, 'me ally', `${who.n} ${pick(WD.WEAPV[who.wt] || WD.WEAPV.sword)}，${m.n} 受到 ${fmt(Math.min(dmg, dmg + m.hp))} 點傷害。`); }
  if (m.hp <= 0) { m.hp = 0; h.k++; A.kill(c, m); }
}
function rescue(c, n) {
  if (!((A.area(c) || {}).mons || []).length) return;
  const x = wx(c), z = A.area(c), k = 2 + (rnd() < .4 ? 1 : 0), ids = [];
  A.log(c, 'danger ev', `【求救】${n.n}（Lv.${n.lv}）被怪物圍住了！「${npcLine(n, 'plea')}」`);
  for (let i = 0; i < k; i++) { A.spawnK(c, pick(z.mons)); const m = c.mons[c.mons.length - 1]; if (m) ids.push(m.id); }
  x.rescue = { id: n.id, t: 75, ids };
}
function rescueTick(c) {
  const x = wx(c), r = x.rescue, n = npcById(r.id);
  r.t -= TICK;
  if (!c.mons.some((m) => r.ids.includes(m.id))) {
    x.rescue = null; if (!alive(n)) return;
    addAff(c, n, 20); addRep(c, n.fam, 6); addGuild(c, 3);
    const v = Math.round(60 * c.loc.f * n.lv * (n.pers === 'greedy' ? .6 : 1) + 100);
    wdOf(c).thanks.push({ n: n.n, fam: n.fam, v });
    A.log(c, 'loot ev', `${n.n}：「${npcLine(n, 'thank')}」`);
    return;
  }
  if (r.t <= 0) rescueFail(c, '你沒能及時把怪物打完');
}
function rescueFail(c, why) {
  const x = wx(c), r = x.rescue; x.rescue = null; if (!r) return;
  const n = npcById(r.id); if (!alive(n)) return;
  if (rnd() < .2 && n.lv <= 2) { die(n, c.loc.f || n.f, '沒能等到救援'); A.log(c, 'danger ev', `${why}……${n.n} 倒在了血泊裡。`); }
  else { n.st = 'hurt'; n.rest = 8 + Math.floor(rnd() * 10); addAff(c, n, -6); A.log(c, 'danger ev', `${why}。${n.n} 拖著重傷逃走了。`); }
}
function pass(c, n) {
  if (!((A.area(c) || {}).mons || []).length) return;
  const z = A.area(c), k = 2 + (rnd() < .5 ? 1 : 0);
  const line = n.fam === 'thanatos' ? '兜帽下的人看了你一眼，然後消失在黑暗裡。後面跟著一大群怪物——' : `${n.n}：「${npcLine(n, 'pass')}」`;
  A.log(c, 'danger ev', `【怪物轉嫁】${line}（${k} 隻怪物被引到你身上）`);
  for (let i = 0; i < k; i++) A.spawnK(c, pick(z.mons));
  addAff(c, n, -15); addRep(c, n.fam, -4);
  const d = wdOf(c); d.passed.push({ id: n.id, day: clock().day, f: c.loc.f }); if (d.passed.length > 5) d.passed.shift();
  if (n.fam !== 'thanatos') A.log(c, 'sys', `你記住了 ${n.n} 的那張臉。`);
}
function trade(c, n) {
  const x = wx(c), price = Math.round(D.POTION.cost * (2 + rnd() * 2));
  x.offer = { k: 'trade', id: n.id, p: price, t: 20 };
  A.log(c, 'sys npc ev', `【交易】${n.n}：「${npcLine(n, 'trade', { p: price })}」`);
}
function info(c, n) {
  const f = c.loc.f, F = require('./fun');
  addAff(c, n, 2);
  if (f === c.maxFloor && f < D.MAX_FLOOR && !F.stairLocked(c, f) && rnd() < .5) {
    const add = Math.round(D.exploreNeed(f) * .04); c.explore[f] = (c.explore[f] || 0) + add;
    A.log(c, 'sys npc ev', `【情報】${n.n} 在地上畫了一張草圖：「往下的樓梯應該在這附近。」`);
    return;
  }
  A.log(c, 'sys npc ev', `【情報】${n.n}：「${rumorText(c)}」`);
  revealOne(c);
}
function duel(c, n) {
  const x = wx(c);
  x.offer = { k: 'duel', id: n.id, t: 20 };
  A.log(c, 'danger ev', `【挑戰】${n.n}（Lv.${n.lv}）擋在你面前：「${npcLine(n, 'duel')}」（20 秒內決定）`);
}

// ---------------- 異端兒（EXPERT_SYSTEMS §2，2026-12-07）----------------
// B19 以後偶爾遇到會說話的怪物：放過、帶牠離開（護送一分鐘，怪會一直來）、或打倒（偉業 1，一小時一次）。
// 個人的信任（d.xen.t）帶來好處：樓層主戰時幫忙、送禮（祝福石、金核）、告訴你樓梯在哪。伺服器共用 W.xenos：大家的信任和出賣累積成劇情。
// 伊可洛斯眷族會在地面上找見過異端兒的人買情報；賣了錢很好，但信任掉、全伺服器的出賣 +1。
const XENOS = [
  { n: '薇奈', r: '龍女', line: ['……你、你不會傷害我吧？', '人類……的味道。好溫暖。'], help: '薇奈的額頭上的紅石亮了一下，一道光把怪物逼退了。' },
  { n: '雷特', r: '蜥蜴人', line: ['冒險者。收起你的劍——我不是你的敵人。', '你和其他人不一樣。我看得出來。'], help: '雷特的雙刀從側面切進來：「喝啊！」' },
  { n: '格羅斯', r: '石像鬼', line: ['……人類。說吧，你想要什麼。', '我們不想打。走吧。'], help: '格羅斯從天井俯衝下來，石翼撞得樓層主一晃。' },
  { n: '蕾', r: '海妖', line: ['啦～啦～……啊，被聽到了？', '你喜歡歌嗎？我只會唱這一首。'], help: '蕾的歌聲在洞窟裡迴盪，樓層主的動作慢了半拍。' },
  { n: '菲亞', r: '鳥身女妖', line: ['別、別過來！……真的不打我？', '地上的天空，是什麼顏色的？'], help: '菲亞的羽毛像刀一樣射了下來。' },
  { n: '拉烏爾', r: '紅帽哥布林', line: ['嘿嘿，冒險者大哥，有沒有帶好吃的？', '我叫拉烏爾！你呢？'], help: '拉烏爾從背後丟出一把小刀：「看招！」' },
];
const xenD = (c) => { const d = wdOf(c); return d.xen || (d.xen = { t: 0, met: 0, sold: 0, intel: 0, excT: 0 }); };
const xenW = () => W.xenos || (W.xenos = { trust: 0, betray: 0, arc: 0 });
function xenosHideLeft(f) {
  const XW = xenW(), t = XW.hide && XW.hide[f];
  return t && W.sec < t ? t - W.sec : 0;
}
function xenosRoll(c, p, x) {
  if (!(c.loc.f >= 19) || c.mons.length > 2 || x.offer || x.xesc || (c.ev && (c.ev.cur || c.ev.ask))) return false;
  const XW = xenW(), f = c.loc.f;
  let rate = 1.2 / 3600 * (XW.betray > XW.trust + 5 ? .4 : 1); // 一小時大約一次；被出賣太多次，牠們就躲起來
  if (xenosHideLeft(f)) rate *= .12; // 情報賣出去的樓層：幾乎空了
  if (rnd() >= rate * TICK) return false;
  const i = Math.floor(rnd() * XENOS.length), X = XENOS[i], xd = xenD(c);
  xd.met++; xd.intel++; xd.seenF = xd.seenF || {}; xd.seenF[f] = (xd.seenF[f] || 0) + 1; wdOf(c).ver++;
  x.offer = { k: 'xenos', xi: i, t: 30 };
  A.log(c, 'ev npc', `【異端兒】角落裡縮著一隻${X.r}。牠沒有攻擊你——牠開口說話了：「${pick(X.line)}」${xd.t >= 3 ? `（是${X.n}。牠認得你。）` : ''}`);
  return true;
}
function xenosHideNudge(c) {
  const f = c.loc && c.loc.f, left = f && xenosHideLeft(f);
  if (!left || c.loc.town) return;
  const xd = xenD(c); if (xd.hideSaid === f) return;
  xd.hideSaid = f; wdOf(c).ver++;
  A.log(c, 'ev', xd.t > 0 ? `這一層……好安靜。你認得的那些身影都不在了。` : `這一層的角落空得不對勁——像是有人剛把什麼抓走。`);
}
const carryOf = (c) => { const d = wdOf(c); return d.carry || (d.carry = { food: 0, flower: 0, book: 0 }); };
const carryHas = (c, t = 0) => {
  const cr = carryOf(c), G = WD.XENOS_GIFT;
  return Object.keys(G).some((k) => (cr[k] || 0) > 0 && (!(G[k].needT) || t >= G[k].needT));
};
function xenosTradeOk(c) {
  const xd = xenD(c);
  if (xd.t < 3) return false;
  if (xd.tradeAt && W.sec - xd.tradeAt < HOUR * 3) return false;
  return carryHas(c, xd.t);
}
const XEN_TITLE = [[5, '地下的朋友'], [10, '縫隙那邊的人']];
function xenTrustTitle(c) {
  const xd = xenD(c), d = wdOf(c);
  xd.peak = Math.max(xd.peak || 0, xd.t || 0);
  d.xenT = d.xenT || [];
  for (const [n, title] of XEN_TITLE) {
    if (xd.peak < n || d.xenT.includes(title)) continue;
    d.xenT.push(title); d.ver++;
    A.log(c, 'feat', `那些會說話的影子，好像真的把你當自己人了。——你得到稱號「${title}」。`);
    inbox(c, `【異端兒】你得到稱號「${title}」。`, 'loot ev');
  }
}
function xenosTrade(c, X) {
  const xd = xenD(c), XW = xenW(), d = wdOf(c), cr = carryOf(c), G = WD.XENOS_GIFT;
  if (xd.t < 3) return '牠還不太敢靠近你。';
  if (xd.tradeAt && W.sec - xd.tradeAt < HOUR * 3) return '剛才才交換過。牠揮了揮手，鑽回縫裡。';
  const order = Object.entries(G).sort((a, b) => a[1].order - b[1].order).map(([k]) => k);
  let k = null;
  for (const x of order) if ((cr[x] || 0) > 0 && (!(G[x].needT) || xd.t >= G[x].needT)) { k = x; break; }
  if (!k) return '你摸摸口袋——沒帶能給的東西。';
  cr[k]--; xd.tradeAt = W.sec || 1; xd.t += 1; XW.trust += 1; xd.tradeN = (xd.tradeN || 0) + 1; W.ver++; d.ver++;
  const gn = G[k].n;
  if (k === 'food') {
    const q = 1 + (rnd() < .5 ? 1 : 0); c.bag['蒼晶'] = (c.bag['蒼晶'] || 0) + q; c.invVer = (c.invVer || 0) + 1;
    A.log(c, 'loot rare', `你把${gn}遞給${X.n}。牠兩眼發亮，塞進嘴裡，又從縫裡掏出${q}塊蒼晶塞進你手裡：「好吃……這個給你。」`);
  } else if (k === 'flower') {
    c.ws.bless = (c.ws.bless || 0) + 1; c.invVer = (c.invVer || 0) + 1;
    A.log(c, 'loot rare', `${X.n}捧著${gn}，小心翼翼地聞了一下。「……地上的味道。」牠把一顆發著暖光的石頭塞給你（祝福石）。`);
  } else {
    const gold = rnd() < .55; const n = gold ? '金核' : '蒼晶', q = gold ? 1 : 2 + (rnd() < .5 ? 1 : 0);
    c.bag[n] = (c.bag[n] || 0) + q; c.invVer = (c.invVer || 0) + 1;
    A.log(c, 'loot rare', `${X.n}翻開${gn}，一頁一頁看得很認真。「上面的……故事。」臨走留下${q === 1 ? `一顆${n}` : `${q}塊${n}`}。`);
  }
  if (xd.tradeN === 3) A.log(c, 'sys npc', `${X.n}接過東西的時候，手指輕輕碰了碰你的手背：「……又是你。」`);
  if (xd.tradeN === 8) {
    d.xenT = d.xenT || [];
    if (!d.xenT.includes('帶禮物下來的人')) {
      d.xenT.push('帶禮物下來的人'); d.ver++;
      A.log(c, 'feat', `${X.n}把東西收進縫裡，忽然認真地看著你：「你總是帶東西下來。」——你得到稱號「帶禮物下來的人」。`);
      inbox(c, '【異端兒】你得到稱號「帶禮物下來的人」。', 'loot ev');
    }
  }
  xenTrustTitle(c);
  return null;
}
function xenosAnswer(c, o, ch) {
  const X = XENOS[o.xi], xd = xenD(c), XW = xenW(), d = wdOf(c);
  if (ch === 'kill') {
    if (c.loc.town || c.trip) return '你已經不在地下城了。';
    const m = A.spawnK(c, 'xenos'); if (!m) return null;
    m.n = `${X.r}${X.n}`; m.xen = o.xi;
    xd.t = Math.max(-10, xd.t - 5); XW.betray++; W.ver++; d.ver++;
    A.log(c, 'danger', `你舉起了武器。${X.n}的眼睛睜得好大：「……為什麼？」`);
    return null;
  }
  if (ch === 'help') {
    wx(c).xesc = { i: o.xi, t: 60 };
    for (let k = 0; k < 2; k++) A.spawnK(c);
    A.log(c, 'ev', `你擋在${X.n}前面：「走這邊。」——怪物的腳步聲從四面八方圍過來，撐住一分鐘。`);
    return null;
  }
  if (ch === 'trade') return xenosTrade(c, X);
  xd.t += 1; XW.trust++; W.ver++; d.ver++;
  A.log(c, 'sys npc', `你收起武器，往旁邊讓了一步。${X.n}愣了一下，小聲地說了「謝謝」，消失在通道深處。`);
  xenosGift(c, X, .3);
  xenTrustTitle(c);
  return null;
}
// 信任夠：告訴你某個深層區域「後面有縫」（接 G-2 隱藏房間；一次一個提示）
function xenosRoomTip(c, X) {
  const xd = xenD(c); if (xd.room) return false;
  const mf = Math.max(c.maxFloor || 0, (c.loc && !c.loc.town && c.loc.f) || 0);
  if (mf < 19) return false;
  let f = c.loc && !c.loc.town && c.loc.f >= 19 ? c.loc.f : 19 + Math.floor(rnd() * (mf - 18));
  f = Math.min(mf, Math.max(19, f));
  const F = D.FLOORS[f]; if (!F || !F.areas || !F.areas.length) return false;
  const ok = F.areas.filter((a) => !a.lord && !(D.TRAITS[a.t || ''] || {}).noSpawn);
  const pool = ok.length ? ok : F.areas.filter((a) => !a.lord);
  if (!pool.length) return false;
  const a = pick(pool);
  xd.room = { f, zone: a.k, zn: a.n, who: X.n, at: W.sec };
  wdOf(c).ver++;
  A.log(c, 'rare ev', `${X.n}湊近你耳邊，聲音壓得很低：「B${f}……「${a.n}」後面有縫。只有我們知道。」`);
  return true;
}
function xenosRoomNudge(c) {
  const tip = xenD(c).room;
  if (!tip || tip.said || !c.loc || c.loc.town || c.loc.f !== tip.f || c.loc.zone === tip.zone) return;
  tip.said = 1; wdOf(c).ver++;
  A.log(c, 'ev', `這一層……${tip.who}說的縫隙，好像在「${tip.zn}」那邊。`);
}
function xenosGift(c, X, ch) {
  const xd = xenD(c); if (xd.t < 2 || rnd() >= ch) return;
  if (xd.t >= 3 && !xd.room && rnd() < .5 && xenosRoomTip(c, X)) return;
  const r = rnd();
  if (r < .4) { c.ws.bless = (c.ws.bless || 0) + 1; c.invVer++; A.log(c, 'loot rare', `${X.n}追了回來，把一顆發著暖光的石頭塞進你手裡：「這個……給你。」（祝福石）`); }
  else if (r < .7) { c.bag['金核'] = (c.bag['金核'] || 0) + 1; A.log(c, 'loot rare', `${X.n}留下了一顆從深處撿來的金核。`); }
  else { const f = c.loc.f, F = require('./fun'); if (f === c.maxFloor && f < D.MAX_FLOOR && !F.stairLocked(c, f)) { c.explore[f] = (c.explore[f] || 0) + Math.round(D.exploreNeed(f) * .1); A.log(c, 'ev', `${X.n}指了指通道的另一頭：「樓梯在那邊喔。」`); } }
}
function xenosEscTick(c, x) {
  const e = x.xesc; e.t -= TICK;
  if (e.t > 0) return;
  x.xesc = null;
  const X = XENOS[e.i], xd = xenD(c), XW = xenW();
  xd.t += 2; XW.trust += 2; W.ver++; wdOf(c).ver++;
  A.log(c, 'feat', `${X.n}安全地鑽進了只有牠們知道的通道。臨走前回頭看了你一眼：「我會記得你的。」`);
  xenosGift(c, X, .8);
  xenTrustTitle(c);
}
function xenosKilled(c, m) {
  const X = XENOS[m.xen], xd = xenD(c), F = require('./fun');
  if (!xd.excT || W.sec - xd.excT >= HOUR * 48) { xd.excT = W.sec || 1; F.addExc(c, 1, `打倒了會說話的怪物（${X.n}）`); }
  addNews(`有冒險者在 B${c.loc.f} 打倒了一隻「會說話的怪物」。公會沒有發表任何說明。`, 'deep', true);
}
// 樓層主戰：信任夠的話，異端兒會從暗處幫忙
function xenosLord(c) {
  const xd = xenD(c), x = wx(c); if (xd.t < 3) return;
  const L = c.mons.find((m) => m.lord); if (!L) { x.xlord = 0; return; }
  x.xlord = (x.xlord || 0) + TICK; if (x.xlord < 8) return; x.xlord = 0;
  const X = XENOS[Math.floor(rnd() * XENOS.length)], dmg = Math.round(L.maxhp * Math.min(.02, .004 * xd.t));
  L.hp = Math.max(1, L.hp - dmg);
  A.log(c, 'ally', `${X.help}（${fmt(dmg)}）`);
}
// 伊可洛斯眷族：回到地面時找上見過異端兒的人
function ikelosAsk(c) {
  const xd = xenD(c), x = wx(c); if (!xd.intel || x.offer || rnd() >= .5) return;
  const p = Math.round(20000 * xd.intel * (1 + .5 * Math.max(0, -xd.t)));
  x.offer = { k: 'ikelos', p, t: 30 };
  A.log(c, 'ev npc', `【伊可洛斯眷族】一個戴著眼罩的男人在巷口叫住你：「聽說你在下面看到了『會說話的東西』？情報我出 ₣${fmt(p)} 買。」`);
}
function ikelosAnswer(c, o, yes) {
  const xd = xenD(c), XW = xenW();
  if (!yes) { xd.intel = 0; A.log(c, 'sys npc', '「……嘖。不識好歹。」男人咂了咂嘴，消失在人群裡。'); return null; }
  const floors = Object.keys(xd.seenF || {}).map(Number).filter((f) => f >= 19).sort((a, b) => a - b);
  c.money += o.p; xd.sold++; xd.t = Math.max(-10, xd.t - 3); XW.betray += xd.intel || 1; xd.intel = 0; W.ver++;
  XW.hide = XW.hide || {};
  const until = (W.sec || 1) + DAY * 2;
  const hit = floors.length ? floors : [Math.max(19, c.maxFloor || 19)];
  for (const f of hit) XW.hide[f] = Math.max(XW.hide[f] || 0, until);
  xd.seenF = {}; xd.hideSaid = null;
  const where = hit.length <= 3 ? hit.map((f) => `B${f}`).join('、') : `B${hit[0]}–B${hit[hit.length - 1]}`;
  A.log(c, 'loot', `你說出了在地城裡看到的事。男人把一袋錢丟給你：₣${fmt(o.p)}。「合作愉快。——${where}，我們會去『拜訪』。」`);
  addNews(`伊可洛斯眷族的人出現在深層（${where}）。酒館裡有人說，那些「會說話的怪物」一下子都不見了。`, 'deep', true);
  return null;
}
// 伺服器的劇情：信任和出賣的總和跨過門檻時，全城都會聽到消息；之後在地面可觸發可選事件（Z6）
const XENOS_G = [
  { line: '巷子裡有人拉住你的袖子：「深層那些會說話的……你見過吧？今晚要不要跟我們見一面？」', shelter: '你把對方帶到偏僻的倉庫。對方塞給你一塊暖石：「謝謝。我們會記得。」', refuse: '你搖頭走開。對方低聲說：「……也是。」', move: '你答應幫他們換一個藏身處。一整夜沒有人撞見。' },
  { line: '一個戴斗篷的人塞給你紙條：「伊可洛斯在抓牠們。你要幫我們藏一夜，還是假裝沒看到？」', shelter: '你把門閂上。一夜無事，對方臨走留下一小袋法利。', refuse: '你把紙條撕了。對方消失在人群裡。', move: '你帶他們繞過東區倉庫，伊可洛斯的貨車撲了空。' },
  { line: '甘尼許眷族的人在廣場找你：「公會想聽聽你在深層的見聞。你願意作證，還是保持沉默？」', shelter: '你低調說了能說的部分。甘尼許點頭：「夠了。」', refuse: '你拒絕作證。廣場上的人竊竊私語。', move: '你協助安排一場不公開的會面，雙方都鬆了一口氣。' },
  { line: '公會的人把你叫到一旁：「有人檢舉你接觸異常個體。你要配合調查，還是我們當沒這回事？」', shelter: '你交出部分情報換來免責。信任受損，但沒有被通緝。', refuse: '你否認一切。公會記下了你的名字。', move: '你私下通知了對方轉移。調查一無所獲。' },
];
function xenosArc() {
  const XW = xenW();
  const steps = [
    [() => XW.trust >= 15, '深層回來的冒險者說，地城深處傳來某種歌聲——像是有誰在唱給人類聽。'],
    [() => XW.betray >= 10, '伊可洛斯眷族的貨車在夜裡出入東區倉庫。籠子裡傳出的聲音，聽起來不像野獸。'],
    [() => XW.trust >= 40 && XW.trust > XW.betray * 2, '甘尼許眷族發出聲明：地城深處有「可以溝通的存在」。公會沒有否認。'],
    [() => XW.betray >= 30 && XW.betray > XW.trust, '公會發出通告：深層出現「異常個體」的目擊報告激增，嚴禁冒險者私自接觸。'],
  ];
  XW.done = XW.done || {};
  XW.pend = XW.pend || [];
  steps.forEach(([ok, s], i) => {
    if (!XW.done[i] && ok()) {
      XW.done[i] = 1; XW.arc++; addNews(s, 'deep', true); W.ver++;
      if (!XW.pend.includes(i)) XW.pend.push(i);
      if ((i === 2 || i === 3) && !(XW.raid && (XW.raid.st === 'on' || XW.raid.st === 'done'))) xenosRaidStart();
    }
  });
}
// 高潮：被逼上地面——歐拉麗選邊站（藏匿／圍捕／袖手），約 6 世界小時
function xenosRaidStart() {
  const XW = xenW();
  if (XW.raid && (XW.raid.st === 'on' || XW.raid.st === 'done')) return;
  XW.raid = { st: 'on', until: (W.sec || 1) + HOUR * 6, help: {}, hunt: {}, seen: {}, names: {} };
  addNews('【異端兒】東區倉庫外圍出現了會說話的怪物。伊可洛斯在圍捕，甘尼許在勸大家別動手——歐拉麗要選邊站了。', 'deep', true);
  xenRaidOnNotify(XW.raid);
  W.ver++;
}
// 東區一夜開打：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；藏匿／圍捕／信任照舊）
function xenRaidOnNotify(R) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, '【異端兒】東區倉庫外圍出現了會說話的怪物。伊可洛斯在圍捕，甘尼許在勸大家別動手——歐拉麗要選邊站了。', 'danger ev');
    if (!(c.loc && c.loc.town)) c.xenRaidOnEcho = { day: clock().day };
  }
}
function xenRaidOnEcho(c) {
  const e = c.xenRaidOnEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.xenRaidOnEcho = null; return; }
  const R = xenW().raid;
  // 已結束：改由 xenRaidEcho；進行中才補開打餘韻
  if (!R || R.st !== 'on') { c.xenRaidOnEcho = null; return; }
  c.xenRaidOnEcho = null;
  A.log(c, 'sys', '【異端兒】東區那邊傳來說話聲和鐵籠碰撞。有人壓低嗓子：「甘尼許說別動手——伊可洛斯已經圍過去了。」');
}
function xenosRaidHour() {
  const R = xenW().raid; if (!R || R.st !== 'on') return;
  if ((W.sec || 0) < R.until) return;
  xenosRaidEnd();
}
function xenosRaidEnd() {
  const XW = xenW(), R = XW.raid; if (!R || R.st !== 'on') return;
  R.st = 'done';
  const helpN = Object.keys(R.help || {}).length, huntN = Object.keys(R.hunt || {}).length;
  let s;
  if (helpN > huntN) { XW.trust += 5; s = `有 ${helpN} 人出手藏匿。伊可洛斯的貨車空著離開東區。甘尼許鬆了一口氣。`; R.outcome = 'help'; }
  else if (huntN > helpN) { XW.betray += 5; s = `有 ${huntN} 人協助圍捕。籠子被抬上貨車，東區安靜得可怕。`; R.outcome = 'hunt'; }
  else { s = helpN || huntN ? '兩邊的人差不多多——場面僵持到天亮，誰也沒徹底贏。' : '幾乎沒有冒險者插手。天亮時東區已經空了，誰也不知道牠們去了哪。'; R.outcome = helpN || huntN ? 'tie' : 'empty'; }
  R.echo = 1; R.echoDay = clock().day;
  addNews(`【異端兒】東區的一夜結束了。${s}`, 'deep', true);
  xenRaidEndNotify(R, s);
  W.ver++;
  for (const o of chars()) if (o.loc && o.loc.town) xenRaidEcho(o);
}
// 東區一夜落幕：有眷族的人 inbox；地面當場／地城錯過回地面再走 xenRaidEcho（只敘事；信任／出賣照舊）
function xenRaidEndNotify(R, s) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, `【異端兒】東區的一夜結束了。${s}`, 'sys ev');
  }
}
// 東區一夜結束後第一次回地面：街上一句餘韻（藏匿／圍捕／見過／路過）；一場一次、一天內
function xenRaidEcho(c) {
  const R = xenW().raid; if (!R || R.st !== 'done' || !R.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day - (R.echoDay || 0) > 1) return;
  if (c.xenEchoAt === R.echoDay) return;
  c.xenEchoAt = R.echoDay;
  const help = !!(R.help && R.help[c.id]), hunt = !!(R.hunt && R.hunt[c.id]), saw = !!(R.seen && R.seen[c.id]);
  A.log(c, 'sys', help
    ? '【異端兒】東區倉庫外圍的腳步聲遠了。門縫那張紙條還在——「我們還在。」'
    : hunt
      ? '【異端兒】東區倉庫外圍空了。鐵籠拖過石板的痕跡還在。'
      : saw
        ? '【異端兒】東區倉庫外圍散了。有人朝你看一眼，又移開了視線。'
        : R.outcome === 'help'
          ? '【異端兒】東區有人說昨晚的籠子是空的。廣場上有人鬆了口氣。'
          : R.outcome === 'hunt'
            ? '【異端兒】東區安靜得可怕。酒館裡有人說：「籠子抬走了。」'
            : '【異端兒】東區倉庫外圍的人潮散了。誰也不確定昨晚到底發生了什麼。');
}
function xenosRaidTown(c) {
  const XW = xenW(), R = XW.raid, xd = xenD(c), x = wx(c);
  if (!R || R.st !== 'on' || !c.loc || !c.loc.town || x.offer) return;
  if (!(xd.met || xd.t)) return;
  if (R.help[c.id] || R.hunt[c.id] || (R.seen && R.seen[c.id])) return;
  R.seen = R.seen || {}; R.seen[c.id] = 1;
  x.offer = { k: 'xenosRaid', t: 90 };
  A.log(c, 'danger ev', '【異端兒・地上】東區倉庫外圍吵成一團。伊可洛斯的人在拉籠子，甘尼許的人在擋路——縫裡有誰正看著你。');
}
function xenosRaidAnswer(c, ch) {
  const XW = xenW(), R = XW.raid, xd = xenD(c), d = wdOf(c);
  if (!R || R.st !== 'on') return '場面已經散了。';
  if (R.help[c.id] || R.hunt[c.id]) return '你已經選過邊了。';
  if (ch === 'shelter' || ch === 'help') {
    R.help[c.id] = 1; R.names[c.id] = c.name;
    xd.t += 4; XW.trust += 3; d.ver++; W.ver++;
    A.log(c, 'feat', '【異端兒】你把牠們帶進偏巷的地窖，把門閂上。外頭的腳步聲遠了。「……謝謝。」（信任上升）');
    inbox(c, '【異端兒】有人在門縫塞進一張紙條：「我們還在。」', 'rare ev');
    xenTrustTitle(c);
  } else if (ch === 'catch' || ch === 'hunt') {
    R.hunt[c.id] = 1; R.names[c.id] = c.name;
    xd.t = Math.max(-10, xd.t - 5); XW.betray += 3; c.money += 25000;
    XW.hide = XW.hide || {};
    const until = (W.sec || 1) + DAY * 3, mf = Math.max(19, c.maxFloor || 19);
    for (let f = 19; f <= Math.min(D.MAX_FLOOR, mf); f++) if (rnd() < .45) XW.hide[f] = Math.max(XW.hide[f] || 0, until);
    d.ver++; W.ver++;
    A.log(c, 'loot', '【異端兒】你把路線指給伊可洛斯的人。籠子關上的聲音很響。男人丟給你一袋錢：₣25,000。「合作愉快。」');
    addNews(`${c.name} 被看見站在伊可洛斯的貨車旁邊。`, 'deep');
  } else {
    A.log(c, 'sys npc', '你沒有插手。東區的喧鬧聲被你丟在身後。');
  }
  return null;
}
// 回到地面：高潮優先；再來有劇情待回應時，給見過異端兒的人可選事件
function xenosTown(c) {
  const XW = xenW(), xd = xenD(c), x = wx(c);
  if (!c.loc || !c.loc.town || x.offer) return;
  xenosRaidTown(c); if (x.offer) return;
  if (!(XW.pend || []).length) return;
  if (!(xd.met || xd.t)) return; // 沒見過的人不會被找上
  const i = XW.pend[0], G = XENOS_G[i]; if (!G) { XW.pend.shift(); return; }
  xd.gSeen = xd.gSeen || {};
  if (xd.gSeen[i]) { XW.pend.shift(); return; }
  x.offer = { k: 'xenosG', i, t: 60 };
  A.log(c, 'ev npc', `【異端兒】${G.line}`);
}
function xenosGAnswer(c, o, ch) {
  const XW = xenW(), xd = xenD(c), d = wdOf(c), G = XENOS_G[o.i];
  XW.pend = (XW.pend || []).filter((x) => x !== o.i);
  xd.gSeen = xd.gSeen || {}; xd.gSeen[o.i] = 1; d.ver++; W.ver++;
  if (!G) return null;
  if (ch === 'shelter') {
    xd.t += 2; XW.trust += 2; c.money += 800;
    A.log(c, 'feat', `【異端兒】${G.shelter}（信任上升・₣800）`);
    inbox(c, '【異端兒】有人託人帶話：「昨晚謝謝你。」', 'rare ev');
    xenTrustTitle(c);
  } else if (ch === 'move') {
    xd.t += 3; XW.trust += 3;
    A.log(c, 'feat', `【異端兒】${G.move}（信任上升）`);
    inbox(c, '【異端兒】「新地方很安全。欠你一次。」', 'rare ev');
    xenTrustTitle(c);
  } else {
    if (o.i === 3) { xd.t = Math.max(-10, xd.t - 1); XW.betray++; addGuild(c, -1); }
    A.log(c, 'sys npc', `【異端兒】${G.refuse}`);
  }
  return null;
}
function offerTick(c) {
  const x = wx(c), o = x.offer; o.t -= TICK;
  if (o.t > 0) return;
  x.offer = null;
  if (o.k === 'xenos') { A.log(c, 'sys npc', `${XENOS[o.xi].n}等不到你的回答，悄悄地退回了黑暗裡。`); return; }
  if (o.k === 'xenosG') { A.log(c, 'sys npc', '來人等不及，轉身走了。'); xenosGAnswer(c, o, 'refuse'); return; }
  if (o.k === 'xenosRaid') { A.log(c, 'sys npc', '你站太久，東區的人潮把你沖開了。'); xenosRaidAnswer(c, 'refuse'); return; }
  if (o.k === 'ikelos') { xenD(c).intel = 0; A.log(c, 'sys npc', '男人等得不耐煩，走了。'); return; }
  const n = npcById(o.id); if (!alive(n)) return;
  if (o.k === 'duel') { addAff(c, n, -4); A.log(c, 'sys npc', `${n.n}：「哼，膽小鬼。」他轉身走了。`); }
  else A.log(c, 'sys npc', `${n.n} 失望地走開了。`);
}
function answerOffer(c, yes, ch) {
  const x = wx(c), o = x.offer; if (!o) return '現在沒有要回答的事。';
  x.offer = null;
  if (o.k === 'xenos') return xenosAnswer(c, o, ch || (yes ? 'spare' : 'spare'));
  if (o.k === 'xenosG') return xenosGAnswer(c, o, ch || (yes ? 'shelter' : 'refuse'));
  if (o.k === 'xenosRaid') return xenosRaidAnswer(c, ch || (yes ? 'shelter' : 'refuse'));
  if (o.k === 'ikelos') return ikelosAnswer(c, o, yes);
  const n = npcById(o.id); if (!alive(n)) return null;
  if (o.k === 'trade') {
    if (!yes) { A.log(c, 'sys npc', `你搖了搖頭。${n.n} 嘆了口氣走開了。`); return null; }
    if (c.potions < 1) return '你沒有藥水了。';
    c.potions--; c.money += o.p; addAff(c, n, 8); addRep(c, n.fam, 2);
    c.cnt = c.cnt || {}; c.cnt.help = (c.cnt.help || 0) + 1; whimOnHelp(c);
    A.log(c, 'loot', `你賣了一瓶藥水給 ${n.n}，拿到 ₣${fmt(o.p)}。「得救了！」`);
    return null;
  }
  if (o.k === 'duel') {
    if (!yes) { addAff(c, n, -4); A.log(c, 'sys npc', `你拒絕了。${n.n}：「哼，膽小鬼。」`); return null; }
    if (c.loc.town || c.trip) return '你已經不在地下城了。';
    if (c.ev && (c.ev.cur || c.ev.ask)) return '異常事態中，沒空決鬥。';
    A.spawnK(c, 'w_foe');
    const m = c.mons[c.mons.length - 1];
    if (!m || m.k !== 'w_foe') return null;
    scaleFoe(c, m, { n: n.n, lv: n.lv, mult: 1, cap: false, tier: npcTier(n), adv: true }); pvpBuff(m);
    if (A.openSpawn) A.openSpawn(c, m);
    m.duel = n.id; x.duel = { id: n.id, mid: m.id };
    A.log(c, 'danger ev', `你拔出武器。${n.n} 擺好了架式——決鬥開始！`);
  }
  return null;
}
function duelTick(c, p) {
  const x = wx(c), du = x.duel, n = npcById(du.id), m = c.mons.find((y) => y.id === du.mid);
  if (!m) { x.duel = null; return; }
  if (c.hp < p.maxhp * .3) {
    c.mons = c.mons.filter((y) => y !== m); x.duel = null;
    if (alive(n)) { addAff(c, n, 3); A.log(c, 'danger ev', `${n.n} 收起了武器：「${npcLine(n, 'dwin')}」（決鬥輸了）`); }
  }
}
// 戰爭遊戲的對手照「世界的強度」算（2026-12-07 使用者：照你的強度調的話變強就沒意義）：
// 對手是那個眷族真正的成員，強度看他自己的等級和星級（NPC 會隨世界時間升級），換算成他平常狩獵的樓層的怪物強度
const advPen = (lv) => (lv >= 7 ? .58 : lv >= 6 ? .50 : lv >= 5 ? .38 : lv >= 4 ? .25 : lv >= 3 ? .15 : 0);
function warFloor(e) {
  if (e.f) return e.f; // 真人的快照／切磋依玩家最深：照指定樓層
  const lv = clamp(e.lv || 1, 1, 7), [lo, hi] = NPC_RANGE[lv] || [1, 7];
  const base = lv >= 5 ? .50 : .35, step = lv >= 5 ? .12 : .15;
  return clamp(Math.round(lo + (hi - lo) * (base + step * (e.tier || 0))), 1, D.MAX_FLOOR);
}
// 切磋：對手強度跟「來打的人」最深層走，五連遞增；不能卡在國家平均對應的淺層（否則深層玩家秒光五場）
function cupFloor(c, i, n, e) {
  const mf = clamp(c.maxFloor || 1, 1, D.MAX_FLOOR);
  const ramp = n <= 1 ? 1 : i / (n - 1);
  const t = Math.round(mf * (0.88 + 0.14 * ramp)) + (e.cap ? 3 : Math.floor(ramp * 2));
  return clamp(t, 1, D.MAX_FLOOR);
}
function warToughen(c, m, i, n, e) {
  const t = warFloor(e), cap = !!e.cap, b = D.MON[m.k], lv = clamp(e.lv || 1, 1, 7);
  const vetAt = e.cup ? 1 : (lv >= 7 ? 2.05 : lv >= 6 ? 1.75 : lv >= 5 ? 1.45 : lv >= 4 ? 1.2 : 1);
  const hpM = (e.cup ? 2.0 : 1.6) * (cap ? (e.cup ? 2.2 : 1.8) : (e.cup ? 1.35 : 1));
  const atM = (e.cup ? 1.25 : 1.1) * (cap ? (e.cup ? 1.45 : 1.2) : (e.cup ? 1.2 : 1)) * vetAt;
  const hp = Math.round(D.MON_HP(t) * hpM * (e.mult || 1)), atk = D.MON_ATK(t) * atM * (e.mult || 1);
  const kh = hp / m.maxhp, ka = atk / m.atk; // 成長照原本的算（ghk、gak 一起調，打一樣久、長一樣多）
  m.hp = m.maxhp = hp; m.atk = atk; m.ghk *= kh; m.gak *= ka;
  m.def = b.def * D.floorK(t) * (e.cup ? 1.15 : 1); m.dex = b.dex * D.floorK(t) * (cap ? 1.2 : 1) * (e.cup ? 1.1 : 1);
  m.pen = advPen(lv);
  m.lv = t + (cap ? 2 : 0);
}
// 跟冒險者打（決鬥、鬥技場、戰爭遊戲、切磋）：雙方都比較耐打，打得久一點才好看（使用者 12-08：不要一刀就秒）；
// 等級差照指數拉開：高一級的對手血量 ×1.7、攻擊 ×1.35（最多算 4 級），低一級的血量 ×0.7、攻擊 ×0.8。
// 成長照舊：血量變多時 ghk 一起乘，每秒長的一樣多；雙方受到的傷害都 ×dmgK，所以同等級時勝負不變，只是打得久。
const ADV = { hpK: 4, dmgK: .25, upHp: 1.7, upAt: 1.35, dnHp: .7, dnAt: .8, cap: 4 };
function advLv(d) {
  d = clamp(d, -ADV.cap, ADV.cap);
  return d >= 0 ? [ADV.upHp ** d, ADV.upAt ** d] : [ADV.dnHp ** -d, ADV.dnAt ** -d];
}
function pvpBuff(m) { if (m.pvp) return; m.hp = m.maxhp = Math.round(m.maxhp * ADV.hpK); m.ghk = (m.ghk || 1) * ADV.hpK; m.regK = 1 / ADV.hpK; m.pvp = true; }
H.on('takenK', (c, m) => (m && m.pvp ? ADV.dmgK : undefined));
function scaleFoe(c, m, e) {
  const b = D.MON[m.k], t = clamp(c.maxFloor || 1, 1, D.MAX_FLOOR), fk = D.floorK(t), LK = 1 + .1 * ((c.lv || 1) - 1);
  const [lvH, lvA] = e.adv ? advLv((e.lv || 1) - (c.lv || 1)) : Array(2).fill(clamp(1 + .15 * ((e.lv || 1) - (c.lv || 1)), .75, 1.6));
  const lvM = lvH * (e.mult || 1), lvMa = lvA * (e.mult || 1);
  const hpM = e.cap ? 1.8 : 1, atM = e.cap ? 1.2 : 1;
  // 戰鬥強度照新的怪物曲線（冒險者比同層的普通怪耐打一點）；成長照舊的算（ghk、gak；專家評測二 B2）
  const oh = b.hp * fk * LK * lvM * hpM, oa = b.atk * fk * LK * lvMa * atM;
  m.hp = m.maxhp = Math.round(D.MON_HP(t) * 1.6 * LK * lvM * hpM);
  m.atk = D.MON_ATK(t) * 1.1 * LK * lvMa * atM; m.def = b.def * fk * LK; m.dex = b.dex * fk * (e.cap ? 1.2 : 1);
  if (e.adv) m.pen = advPen(e.lv || 1);
  m.ghk = m.maxhp / oh; m.gak = m.atk / oa;
  m.lv = Math.max(1, t + (e.lv || 1) - 1 + (e.cap ? 2 : 0));
  m.n = e.n + (e.cap && !/將領|冠軍/.test(e.n) ? '（團長）' : '');
  m.wsc = true;
  m.alv = e.lv || 1; m.tier = e.tier != null ? e.tier : e.cap ? 4 : clamp(Math.round(((e.mult || 1) - .8) * 5), 0, 4); // 對手是冒險者：顯示冒險者等級＋星級
}

// ---------------- 地面的特殊區域（怪物祭、鬥技場）----------------
function enterSpecial(c, zone) {
  if (!c.loc.town || c.trip) return '要在地面才能去。';
  c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.loc = { f: 0, zone }; c.mons = []; c.atb = 0; c.combo = 0; c.spawnIn = 2; c.state = 'hunt';
  if (!c.hunt) c.hunt = true;
  if (c.ev) { c.ev.cur = null; c.ev.ask = null; c.ev.cd = Math.max(c.ev.cd || 0, 60); }
  wdOf(c).phK = 0;
  return null;
}
function specialTick(c, p, x) {
  if (c.ev) c.ev.cd = Math.max(c.ev.cd || 0, 30);
  const zone = c.loc.zone;
  if (x.arena && x.arena.mass) tickLiveWars();
  if (x.arena && x.arena.ml) require('./melee').tickLive();
  if (x.warWatch) { tickLiveWars(); return; }
  if (x.mlWatch) { require('./melee').tickLive(); return; }
  for (const m of c.mons) {
    if (m.wsc) continue;
    if (m.k === 'w_foe' && x.arena) {
      const e0 = x.arena.list[x.arena.i] || x.arena.list[x.arena.list.length - 1];
      const e = x.arena.cup ? { ...e0, cup: 1, f: cupFloor(c, x.arena.i, x.arena.list.length, e0) } : e0;
      scaleFoe(c, m, { ...e, adv: true });
      if (x.arena.mode === 'war' || x.arena.mode === 'nat') warToughen(c, m, x.arena.i, x.arena.list.length, e);
      pvpBuff(m);
      if (x.arena.cup) { const k = 1.35 + 0.2 * x.arena.i; m.hp = m.maxhp = Math.round(m.maxhp * k); m.ghk = (m.ghk || 1) * k; m.atk *= 1.08 + 0.04 * x.arena.i; }
      if (A.openSpawn) A.openSpawn(c, m);
      const tag = x.arena.cup ? `危險度 ${m.lv}` : `Lv.${e0.lv}`;
      A.log(c, 'danger ev', `【第 ${x.arena.i + 1}/${x.arena.list.length} 戰】${m.n}（${tag}）${x.arena.mode === 'nat' ? (x.arena.cup ? '走上了比武場。' : '衝了上來。') : x.arena.ml ? '從人群裡殺了過來。' : '走進了鬥技場。'}`);
    }
    else if (PH_MUL[m.k]) { const [hk, ak] = PH_MUL[m.k]; scaleFoe(c, m, { n: m.n, lv: 1, mult: 1 }); m.hp = m.maxhp = Math.round(m.maxhp * hk); m.atk *= ak; if (A.openSpawn) A.openSpawn(c, m); }
    else m.wsc = true;
  }
  if (zone === 'arena') {
    if (!x.arena) { A.log(c, 'sys', '鬥技場裡已經沒有人了。'); A.toTown(c); return; }
    if (x.arena.win) arenaEnd(c, true);
  } else if (zone === 'philia') {
    if (!W.philia || W.philia.st !== 'on') { A.log(c, 'sys ev', '怪物都被抓回去了。'); A.toTown(c); }
  }
}
function arenaStart(c, mode, o) {
  const err = enterSpecial(c, 'arena'); if (err) return err;
  wx(c).arena = { mode, ...o, i: 0 };
  A.log(c, 'danger ev', mode === 'nat' ? (o.cup ? `【切磋大會】你走進了${WD.NATIONS[o.fam].n}搭起來的比武場。對面的戰士們在等你。連戰 ${o.list.length} 場。` : `【城外戰場】你衝進了${WD.NATIONS[o.fam].n}軍的陣列。連戰 ${o.list.length} 場，最後是他們的將領。`) : mode === 'war' && o.ml ? `【大亂戰】你衝進了古戰場的${o.laneN || '陣線'}。四面八方都是別的眷族的人——衝著你來的有 ${o.list.length} 個。` : mode === 'war' ? `【戰爭遊戲】你走進了城外的鬥技場。看台上的眾神在歡呼。對手：${famN(o.fam)}，連戰 ${o.list.length} 場。`
    : `【入團考驗】${godN(o.fam)}：「讓咱看看你有幾兩重。」連戰 ${o.list.length} 場。`);
  return null;
}
const WAR_ARENA_TITLE = [[1, '走過鬥技場的人'], [5, '戰爭遊戲的常客']];
function warArenaTitle(c, t) {
  const d = wdOf(c); d.warT = d.warT || []; if (d.warT.includes(t)) return false;
  d.warT.push(t); d.ver++; return true;
}
function arenaEnd(c, won, why) {
  const x = wx(c), a = x.arena; if (!a) return;
  x.arena = null;
  const d = wdOf(c);
  if (a.mode === 'war') {
    const w = W.wars.find((y) => y.id === a.wid);
    if (w && w.phase === 'fight' && w.pvp) pvpScore(w, c, won ? a.list.length : a.i);
    else if (w && w.phase === 'fight' && a.mass) massFinish(w, c, won, won ? a.list.length : a.i);
    else if (w && w.phase === 'fight') pcWarEnd(w, won, c, won ? null : why || '出戰的冒險者倒下了');
    else if (a.ml) H.run('meleeArena', c, won, won ? a.list.length : a.i, a);
  } else if (a.mode === 'nat') nwScore(c, won ? a.list.length : a.i);
  else if (a.mode === 'trial') {
    if (won) { d.trial[a.fam] = true; A.log(c, 'feat', `【入團考驗】通過了！${godN(a.fam)}：「不錯嘛。想來的話，咱家的門是開著的。」從今天起，${famN(a.fam)}的大門也為你敞開了。`); addRep(c, a.fam, 10); }
    else { d.trialCd = W.sec + DAY; A.log(c, 'danger ev', `【入團考驗】失敗了。${why || ''}一天後可以再挑戰。`); }
    d.trialEcho = { how: won ? 'win' : 'lose', fam: a.fam }; // 回地面再結一句（聲望已在上面結完）
  }
  // 戰爭遊戲／外國戰爭／大亂戰：出陣過就算（入團考驗不算；不加成長）
  if (a.mode === 'war' || a.mode === 'nat' || a.ml) {
    d.warN = (d.warN || 0) + 1;
    for (const [n, tn] of WAR_ARENA_TITLE) if (d.warN === n && warArenaTitle(c, tn)) {
      A.log(c, 'feat', `鬥技場的石階上，你的名字被旁邊的人認了出來：「……第 ${n} 次出陣了。」——你得到稱號「${tn}」。`);
      inbox(c, `【戰爭】你得到稱號「${tn}」。`, 'loot ev');
    }
  }
  d.ver++;
  if (won && c.loc.f === 0 && !c.trip && !wx(c).warWatch && !wx(c).mlWatch) A.toTown(c);
}
function leaveSpecial(c, why) {
  const x = wx(c), d = wdOf(c);
  if (x.warWatch) { const w = W.wars.find((y) => y.id === x.warWatch); if (w && w.live && w.live.B) finishLiveWar(w); x.warWatch = null; }
  if (x.mlWatch) {
    const ML = require('./melee'); ML.tickLive();
    const E = ML.S().cur;
    // 只有場上沒有其他玩家還在決鬥時才收掉大亂戰，避免一人退場直接終結全服大亂戰
    if (E && E.live && !Object.entries(E.pcs || {}).some(([id, p]) => id !== c.id && p && p.st === 'in')) ML.finishLive(E);
    x.mlWatch = null;
  }
  if (x.arena) arenaEnd(c, false, why);
  if (d.phK) {
    const tier = clamp(c.maxFloor || 1, 1, D.MAX_FLOOR), k = d.god === 'ganesha' ? 1.5 : 1;
    const v = Math.round(d.phK * 50 * D.floorK(tier) * k);
    c.money += v; addRep(c, 'ganesha', Math.min(15, d.phK * .5)); addGuild(c, Math.min(6, d.phK * .2));
    A.log(c, 'loot', `甘尼許眷族的人跑來道謝：「謝謝你幫忙抓怪物！」制伏 ${d.phK} 隻，獎金 ₣${fmt(v)}。`);
    d.phK = 0;
  }
}

// ---------------- 鉤子 ----------------
H.on('init', (c) => { initChar(c); });
H.on('stats', (c, o) => perkStats(c, o));
H.on('priceK', (c, name, preview) => priceK(c, name, preview));

H.on('dungeonTick', (c, p) => {
  ensure();
  if (!LIVE) W.sec += TICK;   // 模擬器沒有 worldTick：讓世界時間跟著地城的時間走（給 worldTime 用）
  const d = wdOf(c), x = wx(c);
  x.ticks++;
  if (d.meal && !d.meal.used) { d.meal.used = true; d.ver++; }
  // 倒下時保住一部分：先記下背包
  if (keepFrac(c) > 0) x.snap = { s: c.stones, n: c.stoneN, b: { ...c.bag } };
  // 武御雷：熟練度 +25% 改由 stats 鉤子的 masteryK 處理（arts.js 支援）
  // 迪安凱特的高等回復藥：HP 25% 以下自動喝（CD 8→3：挨打當下更快灌）
  if (x.hipCd > 0) x.hipCd -= TICK;
  if (d.hipot > 0 && c.hp > 0 && c.hp < p.maxhp * .25 && !(x.hipCd > 0)) {
    const before = c.hp; c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .6); d.hipot--; x.hipCd = 3; d.ver++;
    A.log(c, 'me', `你咬開高等回復藥的瓶塞一口喝乾（+${Math.round(c.hp - before)} HP，剩 ${d.hipot}）`);
  }
  if (x.warWatch) { tickLiveWars(); if (!W.wars.some((y) => y.id === x.warWatch && y.live && !y.live.done)) { x.warWatch = null; if (!x.arena) A.toTown(c); } return; }
  if (x.mlWatch) { const ML = require('./melee'); ML.tickLive(); const E = ML.S().cur; if (!E || !E.live || E.live.done) { x.mlWatch = null; if (!x.arena) A.toTown(c); } return; }
  if (c.loc.f === 0) { specialTick(c, p, x); return; }
  if (x.arena) arenaEnd(c, false, '離開了鬥技場');
  if (x.help) helpTick(c);
  if (x.rescue) rescueTick(c);
  if (x.offer) offerTick(c);
  if (x.duel) duelTick(c, p);
  if (x.xesc) xenosEscTick(c, x);
  xenosLord(c);
  xenosRoomNudge(c);
  xenosHideNudge(c);
  rvTick(c);
  escTick(c, p);
  sosTick(c, x);
  if (x.help || x.rescue || x.offer || x.duel || x.xesc) return;
  if (xenosRoll(c, p, x)) return;
  if (d.date && x.enc > 15) x.enc = 15;
  x.enc -= TICK;
  if (x.enc > 0) return;
  x.enc = encGap(c);
  encounter(c, p);
});

// ---------------- 神意（K7）：主神每週的無理要求 ----------------
// 一週＝7 個世界日。完成拿神意點，換眷族資金、稱號、飾品（不給偉業、不給能力）。失敗會重來，不懲罰。
const WHIM_KIND = {
  nofaint: { n: 300, pts: 1 }, help: { n: 3, pts: 2 }, elite: { n: 4, pts: 2 }, trip: { n: 250, pts: 1 },
  weapon: { n: 150, pts: 2 }, nopot: { n: 3, pts: 3 }, mat: { n: 6, pts: 1 },
};
// 幫助受傷者：底 3 人；眷族活人越多需求越高（每多 2 人 +1，最多 12）——家人也會在地城幫忙湊進度
const whimHelpNeed = (g) => {
  const n = g ? npcMembers(g).filter((x) => x && x.st !== 'dead').length : 0;
  return Math.min(12, 3 + Math.floor(Math.max(0, n - 1) / 2));
};
const whimWk = () => Math.floor((clock().day - 1) / 7);
function whimNew(c) {
  const d = wdOf(c), g = d.god, L = g && WD.WHIM[g]; if (!L) { d.whim = null; return; }
  const pickL = pick(L), K = WHIM_KIND[pickL.t], mf = Math.max(1, c.maxFloor || 1);
  const w = { t: pickL.t, wk: whimWk(), n: K.n, p: 0, done: 0, k0: (c.cnt || {}).kill || 0, h0: (c.cnt || {}).help || 0, f0: c.faintN || 0, p0: (c.cnt || {}).pot || 0 };
  if (w.t === 'help') w.n = whimHelpNeed(g);
  if (w.t === 'elite') w.f = Math.max(3, mf - 2);
  if (w.t === 'weapon') { const ms = (c.arts && c.arts.mastery) || {}, cur = A.gw(c).t; w.w = Object.keys(D.WEAP).filter((x) => x !== cur).sort((a, b) => (ms[a] || 0) - (ms[b] || 0))[0]; }
  if (w.t === 'mat') { const fs_ = [mf, mf - 1, mf - 2].filter((f) => f >= 1 && F_MATS[f] && F_MATS[f].length); w.m = pick(F_MATS[fs_[0] || 1] || ['魔石']); }
  w.line = fill(pickL.l, { n: w.n, f: w.f || '', m: w.m || '', w: WD.WEAPN[w.w] || '' });
  d.whim = w; d.ver++;
  inbox(c, `【神意】${godN(g)}：「${w.line}」`, 'rare ev');
}
function whimProg(c) {
  const d = wdOf(c), w = d.whim; if (!w) return 0;
  if (w.t === 'nofaint') return ((c.cnt || {}).kill || 0) - w.k0;
  // help：你自己分藥（cnt）＋家人在地城分藥（w.p）
  if (w.t === 'help') return (w.p || 0) + Math.max(0, ((c.cnt || {}).help || 0) - (w.h0 || 0));
  if (w.t === 'mat') return Math.min(w.n, (c.mats || {})[w.m] || 0);
  return w.p;
}
// 玩家分／賣藥水後：若神意是幫助就檢查完成
function whimOnHelp(c) {
  const d = wdOf(c), w = d.whim; if (!w || w.done || w.t !== 'help') return;
  if (whimProg(c) >= w.n) whimDone(c);
}
// 家人在地城順手救人：同眷族有「幫助」神意的冒險者都算進度
function whimHelpNpc(n) {
  if (!n || !n.fam || n.fam === 'thanatos') return;
  for (const c of pcMembers(n.fam)) {
    const d = wdOf(c), w = d.whim; if (!w || w.done || w.t !== 'help') continue;
    w.p = (w.p || 0) + 1; d.ver++;
    if (c.online) A.log(c, 'sys', `【神意】家人${n.n}在地城裡把藥水分給了受傷的冒險者。（${whimProg(c)}／${w.n}）`);
    if (whimProg(c) >= w.n) whimDone(c);
  }
}
H.api.whimOnHelp = (c) => whimOnHelp(c);
const WHIM_DONE_TITLE = [[3, '聽懂神意的人'], [10, '神意的常客']];
function whimDoneTitle(c, t) {
  const d = wdOf(c); d.whimDT = d.whimDT || []; if (d.whimDT.includes(t)) return false;
  d.whimDT.push(t); d.ver++; return true;
}
function whimDone(c) {
  const d = wdOf(c), w = d.whim; if (!w || w.done) return;
  if (w.t === 'mat') { c.mats[w.m] -= w.n; if (c.mats[w.m] <= 0) delete c.mats[w.m]; c.invVer = (c.invVer || 0) + 1; }
  w.done = 1;
  let pts = WHIM_KIND[w.t].pts;
  const bits = [];
  // Z8：同眷族玩家在同一層或同遠征 → 多 1 點
  const mates = chars().filter((o) => o !== c && o.wd && o.wd.god === d.god && o.loc && !o.loc.town && !o.trip
    && ((c.loc && !c.loc.town && o.loc.f === c.loc.f) || (pexpOf(c) && pexpOf(c) === pexpOf(o))));
  if (mates.length) { pts += 1; bits.push('同眷族一起'); }
  if (weekTheme(clock().day).k === 'whim') { pts += 1; bits.push('神意日'); }
  d.whimPts = (d.whimPts || 0) + pts;
  d.whimN = (d.whimN || 0) + 1; d.ver++;
  const doneL = (WD.WHIM_DONE && WD.WHIM_DONE[d.god]) || ['看起來非常滿意。'];
  A.log(c, 'loot q-named', `【神意】${godN(d.god)}：「${pick(doneL)}」（神意點 +${pts}${bits.length ? '・' + bits.join('・') : ''}）`);
  c.whimEcho = { wk: w.wk, god: d.god }; // 回地面再說一句餘韻
  for (const [n, title] of WHIM_DONE_TITLE) if (d.whimN === n && whimDoneTitle(c, title)) {
    const react = (WD.WHIM_TITLE_SAY && WD.WHIM_TITLE_SAY[d.god]) || '……你還挺聽得懂的嘛。';
    A.log(c, 'feat', `${godN(d.god)}看著你：「${react}」——你得到稱號「${title}」。`);
    inbox(c, `【神意】你得到稱號「${title}」。`, 'loot ev');
  }
}
// 失敗：從頭來過（不懲罰）
function whimReset(c, why) {
  const d = wdOf(c), w = d.whim; if (!w || w.done) return;
  w.p = 0; w.k0 = (c.cnt || {}).kill || 0; w.f0 = c.faintN || 0; w.p0 = (c.cnt || {}).pot || 0; d.ver++;
  A.log(c, 'sys', `${why}（${godN(d.god)}的神意要從頭來過。）`);
}
function whimKill(c, m) {
  const d = wdOf(c), w = d.whim; if (!w || w.done) return;
  if (w.t === 'trip') w.p++;
  if (w.t === 'weapon' && A.gw(c).t === w.w) w.p++;
  if (w.t === 'elite' && m.elite && c.loc.f >= w.f) w.p++;
  if (w.t === 'nopot' && m.elite) { if (((c.cnt || {}).pot || 0) > w.p0) whimReset(c, '你喝了藥水。'); else w.p++; }
  if (w.t === 'nofaint' && (c.faintN || 0) > w.f0) whimReset(c, '你倒下了。');
  if (w.t !== 'trip' && w.t !== 'mat' && whimProg(c) >= w.n) whimDone(c);
}
function whimTown(c) {
  const d = wdOf(c); if (!d.god) return;
  if (!d.whim || d.whim.wk !== whimWk()) { whimNew(c); return; }
  const w = d.whim; if (w.done) return;
  if (w.t === 'nofaint' && (c.faintN || 0) > w.f0) whimReset(c, '你倒下了。');
  if (w.t === 'trip') { if (w.p >= w.n) whimDone(c); else if (w.p > 0) { w.p = 0; d.ver++; } }
  if ((w.t === 'mat' || w.t === 'help') && whimProg(c) >= w.n) whimDone(c);
}
// 完成神意後第一次回地面：本部／酒館一句餘韻（跨週仍會唸）
function whimEcho(c) {
  const e = c.whimEcho; if (!e || !e.god) return;
  c.whimEcho = null;
  const pool = (WD.WHIM_ECHO && WD.WHIM_ECHO[e.god]) || [
    `回到地面時，${godN(e.god)}的本部燈火還亮著，看門的家人朝你揚手：「主神說你這趟做得不錯。」`,
    `醉鹿亭裡有人笑著聊起：「${godN(e.god)}剛才心情好得不得了，說是眷族裡總算有人聽懂了。」`,
  ];
  A.log(c, 'sys', `【神意】${fill(pick(pool), { god: godN(e.god) })}`);
}
function whimBuy(c, k) {
  const d = wdOf(c), S = WD.WHIM_SHOP[k]; if (!S) return '沒有這個。';
  if (!d.god) return '你沒有主神。';
  if (!c.loc.town) return '要回到地面才能找主神。';
  if ((d.whimPts || 0) < S.cost) return `要 ${S.cost} 點神意點。`;
  const mf = Math.max(1, c.maxFloor || 1);
  if (k === 'fund') { const s = famState(d.god); if (!s) return '這個眷族沒有資金。'; const v = Math.round(floorHourV(mf) * 3); s.fund += v; A.log(c, 'loot', `${godN(d.god)}把 ₣${fmt(v)} 放進了眷族資金。`); }
  if (k === 'title') { const t = WD.WHIM_TITLE[d.god]; d.whimT = d.whimT || []; if (d.whimT.includes(t)) return '這個稱號已經有了。'; d.whimT.push(t); A.log(c, 'feat', `${godN(d.god)}叫你「${t}」。`); }
  if (k === 'gift') {
    if (c.inv.length >= require('./engine').INV_MAX) return '裝備背包已滿，請先空出一格。神意點沒有扣除。';
    const it = I.makeItem(A.R, { slot: pick(['neck', 'ear', 'ring']), band: I.bandOf(mf), q: 'rare', f: mf });
    it.n = `${godN(d.god)}的${it.n}`; it.d = `${godN(d.god)}親手交給你的。`; A.pickUp(c, it, true);
    A.log(c, 'loot q-rare', `${godN(d.god)}塞給你一件「${it.n}」。`);
  }
  if (k === 'redev') {
    if (!c.dev || !c.dev.length) return '你還沒有發展能力。';
    if (c.devPick) return '先選完現在的發展能力。';
    const F = require('./fun'), old = c.dev.pop(), N = (F.DEV && F.DEV[old]) || { n: old };
    c.devPick = true;
    A.log(c, 'feat', `${godN(d.god)}的指尖抹過你的背：「${N.n}」的文字淡去了。選一個新的發展能力吧。（已做的鍛冶／調合成品不會回收）`);
    inbox(c, `【神意】「${N.n}」已抹去。回地面恩惠選單挑一個新的發展能力。`, 'rare ev');
  }
  d.whimPts -= S.cost; d.ver++; W.ver++;
  // 換完後主神多一句餘韻（不動成長／點數）
  const echo = {
    fund: `${godN(d.god)}拍了拍帳本：「錢要花在刀刃上。」`,
    title: `${godN(d.god)}揮揮手：「去吧。這個名字，只有我會這樣叫你。」`,
    gift: `${godN(d.god)}看著你的手：「別弄丟了。那是我挑的。」`,
    redev: `${godN(d.god)}打了個呵欠：「選好了再來找我。我不催。」`,
  }[k];
  if (echo) A.log(c, 'sys', `【神意】${echo}`);
  return null;
}

// ---------------- 玩家的遠征（K8）----------------
// Lv3 以後才開（B1–18 的成長不受影響）。在地面成立：目標樓層（比最深多 1–5 層）＋補給。
// 遠征中：藥水用完從補給拿；補給每個世界小時照人數消耗；回地面＝在最後到的樓層紮營（B18／B50 以外要花補給），下次從營地出發（也花補給，抵掉省下的路）。
// 抵達目標樓層：成功（法利、眷族聲望、新聞、到達紀錄）。倒下或超過三天：失敗。只在線才推進（離線的人坐在角落，不吃補給）。
const PEXP = { mapK: 2, partK: .5, memMax: 3, minLv: 3, maxAhead: 5, supCost: 120, supMax: 200, eatH: .1, camp: 5, goPer: 5, days: 3, safe: [18, 50] };
const PEXP_TITLE = [[1, '遠征的腳印'], [5, '遠征課認得的人']];
function pexpTitle(c, t) {
  const d = wdOf(c); d.pexpT = d.pexpT || []; if (d.pexpT.includes(t)) return false;
  d.pexpT.push(t); d.ver++; return true;
}
// V3 遠征的選配（使用者 12-08：眷族的錢也該花在遠征上）。效果只作用在遠征本身（續航、安全、期限），不動成長。
// 價錢照目標樓層變貴；先從眷族資金付，不夠再從自己身上（大眷族的帳團長管，從自己付）。
const PEXP_KIT = {
  ration: { n: '乾糧', base: 4000, d: '補給每小時的消耗 −25%' },
  porter: { n: '搬運工', base: 6000, d: '補給上限 +50 份' },
  tent: { n: '帳篷', base: 8000, d: '紮營不花補給' },
  map: { n: '公會的測繪圖', base: 8000, d: '從地面回營地的補給減半' },
  flare: { n: '信號彈', base: 15000, d: '第一次倒下時遠征不算失敗：後援把你拖回地面，營地留著' },
  permit: { n: '延長許可', base: 12000, d: '公會的期限 +1 天（共 4 天）' },
};
const kitCost = (k, to) => Math.round(PEXP_KIT[k].base * (1 + (to || 1) / 15) / 1000) * 1000;
function payFam(c, v) { // 先從眷族資金付，不夠再從自己；回 [從資金, 從自己] 或 null（付不起）
  const d = wdOf(c), s = d.god && !BIG.has(d.god) ? famState(d.god) : null;
  const ff = s ? Math.min(s.fund, v) : 0; if (c.money < v - ff) return null;
  if (s) s.fund -= ff; c.money -= v - ff; return [ff, v - ff];
}
// 朋友一起：隊長的 d.pexp 是本體（mem：隊員 id），隊員的 d.pexp＝{ lead: 隊長 id }，補給、營地共用
function pexpRoot(c) {
  const p = wdOf(c).pexp; if (!p) return null;
  if (!p.lead) return { L: c, x: p };
  const L = charById(p.lead), x = L && wdOf(L).pexp;
  if (!x || x.lead || !(x.mem || []).includes(c.id)) { wdOf(c).pexp = null; return null; } // 隊長那邊已經結束了
  return { L, x };
}
const pexpOf = (c) => { const r = pexpRoot(c); return r ? r.x : null; };
const pexpMembers = (L, x) => [L, ...(x.mem || []).map(charById).filter(Boolean)];
// 遠征的後援隊（12-08 使用者：「遠征為什麼只能拉三人？洛基都 51 人」）
// 前線還是 3 位隊友跟你一起打（戰鬥照舊）；後援隊是另外帶下去的家人：
//   搬補給（每人補給上限 +10、每小時只吃前線的一半）、4 人以上紮營不花補給、前線有人倒下就從後援隊補上（等級不能比你高超過 1）。
//   人數上限照眷族的大小：4 + 家人數 × 0.5，最多 100（上百人的眷族不該卡在 40）。遠征期間他們不在城裡；成功每人好感 +5、經驗；失敗有人帶傷回來。
const CORPS = { base: 4, per: .5, max: 100, sup: 10, eat: .5, camp: 4 };
const corpsCap = (c) => { const d = wdOf(c); return d.god ? Math.min(CORPS.max, Math.floor(CORPS.base + npcMembers(d.god).filter(alive).length * CORPS.per)) : 0; };
const corpsPool = (c) => { const d = wdOf(c); if (!d.god) return []; const ids = new Set(((c.party && c.party.ids) || []).map(String));
  return npcMembers(d.god).filter((n) => alive(n) && !ids.has(String(n.id)) && !['exp', 'hurt', 'sos'].includes(n.st) && !n.trap && !inParty(n.id)).sort((a, b) => b.lv - a.lv || (b.exc || 0) - (a.exc || 0)); };
function corpsOf(x) { return (x.corps || []).map(npcById).filter((n) => n && alive(n)); }
// 帶 N 人後援時的戰力摘要（池已按 lv 排序＝先帶高手）；讓「眷族有多少高手」看得到
function corpsPreview(c, n) {
  const pool = corpsPool(c);
  n = Math.max(0, Math.min(pool.length, Math.floor(Number(n) || 0)));
  if (!n) return { n: 0, top: 0, avg: 0, heal: 0, front: 0, sq: 0, depth: 0, tip: '不帶後援：沒有小隊、沒有先鋒擋傷、B19 以後也不會分頭找路。' };
  const team = pool.slice(0, n);
  const lvs = team.map((x) => x.lv || 1).sort((a, b) => b - a);
  const top6 = lvs.slice(0, 6), avg = Math.round(top6.reduce((a, b) => a + b, 0) / top6.length * 10) / 10;
  const heal = team.filter((x) => x.role === 'heal').length, front = team.filter((x) => x.role === 'front').length;
  const sq = Math.max(1, Math.round(team.length / 4));
  const teamLv = .5 * lvs[0] + .5 * (top6.reduce((a, b) => a + b, 0) / top6.length) + .15 * Math.log2(team.length + 1) + .1 * Math.min(3, heal);
  const realLv = .6 * (c.lv || 1) + .4 * teamLv;
  let depth = 1;
  try { depth = Math.max(1, Math.round(require('./cmdexp').depthOf(realLv))); } catch (_) { depth = Math.max(1, Math.round(8 + realLv * 7)); }
  const mf = expDepth(c);
  let note = '';
  if (heal === 0) note = '・⚠沒治療';
  else if (depth >= mf + 4) note = '・高手夠，往下也撐得住';
  else if (depth <= mf + 1) note = '・戰力偏淺，再多帶／練高等級';
  const tip = `${n} 人・最高 Lv.${lvs[0]}・精銳均 Lv.${avg}・治療 ${heal}・前衛 ${front}・約 ${sq} 小隊・戰力約撐到 B${depth}${note}`;
  return { n, top: lvs[0], avg, heal, front, sq, depth, tip, who: team.slice(0, 4).map((x) => x.n) };
}
function corpsRelease(x, ok) {
  for (const n of corpsOf(x)) {
    if (n.st !== 'exp') continue;
    if (ok) { n.st = 'town'; n.exc = (n.exc || 0) + 3; }
    else if (rnd() < .3) { n.st = 'hurt'; n.rest = 8 + Math.floor(rnd() * 16); } else n.st = 'town';
  }
}
// 前線有人倒下：後援隊補上（party.js 的 down 呼叫）。前線活著的人數已滿就不補（上限 PARTY_MAX）
H.on('corpsSub', (c) => {
  const x = pexpOf(c); if (!x || !(x.corps || []).length) return undefined;
  const live = ((c.party && c.party.mem) || []).filter((a) => a && !a.ko && !a.stu);
  if (live.length >= require('./partydata').PARTY_MAX) return undefined;
  const inP = new Set(((c.party && c.party.mem) || []).map((a) => String(a.id)));
  const n = corpsOf(x).find((y) => y.st === 'exp' && !inP.has(String(y.id)) && !(y.sub > 0) && (y.lv || 1) <= (c.lv || 1) + 1);
  if (!n) return undefined;
  n.sub = 1; x.subs = (x.subs || 0) + 1; return rosterOf(n, 'corps');
});
// 遠征的進度跟單人分開（使用者 12-08「分開＋地圖加速」）：
// 出發時記下你自己的最深層與探索度，遠征期間能下到遠征到過的最深（expMax）；
// 結束時還原單人的進度，遠征找到樓梯的樓層記成地圖（mapFl），自己走時那幾層找樓梯 ×PEXP.mapK。
const expDepth = (c) => Math.max(c.maxFloor || 1, c.expMax || 0);
function soloSave(c) {
  if (c.solo) return;
  const mf = c.maxFloor || 1, ex = {};
  for (const [f, v] of Object.entries(c.explore || {})) if (+f >= mf) ex[f] = v;
  c.solo = { mf, ex }; c.maxFloor = expDepth(c);
}
function soloBack(c) {
  const S = c.solo; if (!S) return; c.solo = null;
  const reached = c.maxFloor || 1; c.expMax = Math.max(c.expMax || 0, reached);
  const L = []; c.mapFl = c.mapFl || {};
  for (let f = S.mf; f < reached; f++) if (!c.mapFl[f]) { c.mapFl[f] = 1; L.push(f); }
  c.maxFloor = S.mf; c.explore = c.explore || {};
  for (const f of Object.keys(c.explore)) if (+f >= S.mf) c.explore[f] = S.ex[f] || 0;
  { const R = wdOf(c).pexpRes; if (R && R.t === W.sec && L.length) R.map = [L[0], L[L.length - 1]]; } // 結算畫面
  if (L.length) A.log(c, 'sys', `【遠征】這趟畫下的地圖：B${L[0]}${L.length > 1 ? `–B${L[L.length - 1]}` : ''}。自己一個人走的時候，這幾層的樓梯好找得多——不過腳程還是得一層一層走下去。`);
  if (!c.loc.town && !c.trip && (c.loc.f || 0) > S.mf) { A.log(c, 'sys', '【遠征】隊伍散了。一個人待在這麼深的地方太危險，你跟著最後一批人往回走。'); require('./engine').toTown(c); }
}
H.on('exploreK', (c, f) => (c.mapFl && c.mapFl[f] && !c.solo ? PEXP.mapK : undefined)); // 照遠征的地圖找樓梯（自己走的時候）
function pexpStart(c, to, sup, corpsN, kit, ids, cx) { // ids：指定後援隊的人（Y2 指揮官挑的）；cx：指揮官帶頭（Lv.3 以下應召集也能去）
  const d = wdOf(c), mf = expDepth(c);
  if (!c.loc.town) return '要在地面成立遠征。';
  if (d.pexp) return '已經有一支遠征了。';
  if (!cx && (c.lv || 1) < PEXP.minLv) return `要 Lv.${PEXP.minLv} 才能帶隊遠征。`;
  to = Math.floor(Number(to)); sup = Math.floor(Number(sup));
  if (!(to > mf && to <= Math.min(D.MAX_FLOOR, mf + PEXP.maxAhead))) return `目標要比${mf > (c.maxFloor || 1) ? '遠征' : '你'}到過最深的 B${mf} 再深 1–${PEXP.maxAhead} 層。`;
  corpsN = Math.max(0, Math.floor(Number(corpsN) || 0));
  const cap = corpsCap(c); if (corpsN > cap) return `後援隊最多 ${cap} 人（照眷族的大小）。`;
  const pool = corpsPool(c); if (corpsN > pool.length) return `現在能下去的家人只有 ${pool.length} 位。`;
  const K = [...new Set((Array.isArray(kit) ? kit : []).map(String))].filter((k) => PEXP_KIT[k]);
  const supMax = PEXP.supMax + corpsN * CORPS.sup + (K.includes('porter') ? 50 : 0);
  if (!(sup >= 10 && sup <= supMax)) return `補給 10–${supMax} 份。`;
  const sc = weekTheme(clock().day).k === 'pexp' ? Math.round(PEXP.supCost * .9) : PEXP.supCost; // 遠征日九折
  const cost = sup * sc + K.reduce((a, k) => a + kitCost(k, to), 0);
  const paid = payFam(c, cost); if (!paid) return `眷族資金加上你身上的錢不夠（要 ₣${fmt(cost)}）。`;
  const corps = ids ? ids.map((id) => pool.find((n) => String(n.id) === String(id))).filter(Boolean).slice(0, corpsN) : pool.slice(0, corpsN); for (const n of corps) { n.st = 'exp'; n.sub = 0; }
  const days = PEXP.days + (K.includes('permit') ? 1 : 0);
  const healN = corps.filter((n) => n.role === 'heal').length;
  d.pexp = { to, from: mf, sup, sup0: sup, until: W.sec + DAY * days, camp: null, at: null, day: clock().day, mem: [], corps: corps.map((n) => n.id), t0: W.sec, kills: 0, pot: 0, subs: 0,
    kit: Object.fromEntries(K.map((k) => [k, 1])), cost, paidF: paid[0] };
  soloSave(c); d.ver++; W.ver++;
  addNews(`${c.name}${d.god ? `（${famN(d.god)}）` : ''}組了一支${corps.length ? ` ${corps.length + 1 + ((c.party && c.party.ids) || []).length} 人的` : ''}遠征，目標 B${to}。`, 'exp', corps.length >= 8);
  A.log(c, 'feat', `【遠征】目標 B${to}。補給 ${sup} 份裝上了推車${K.length ? `，還帶了${K.map((k) => PEXP_KIT[k].n).join('、')}` : ''}（₣${fmt(cost)}${sc < PEXP.supCost ? '・遠征日九折' : ''}${paid[0] ? `，眷族資金出了 ₣${fmt(paid[0])}` : ''}）。${corps.length ? `後援隊 ${corps.length} 人（${corps.slice(0, 4).map((n) => n.n).join('、')}${corps.length > 4 ? '……' : ''}）跟在後面。` : ''}期限 ${days} 個世界日（約現實 ${days * DAY / 60} 分鐘）。離線退到安全處後不耗補給，期限照走。`);
  if (corps.length >= 2 && healN === 0) A.log(c, 'sys', '【遠征】後援沒有治療。深處的傷只能靠換班撐。');
  if (corps.length) {
    const lvs = corps.map((n) => n.lv || 1).sort((a, b) => b - a);
    const avg = Math.round(lvs.slice(0, 6).reduce((a, b) => a + b, 0) / Math.min(6, lvs.length) * 10) / 10;
    const sq = Math.max(1, Math.round(corps.length / 4));
    A.log(c, 'sys', `【遠征】這支後援：最高 Lv.${lvs[0]}・精銳均 Lv.${avg}・治療 ${healN}・約 ${sq} 小隊（眷族高手先排進名單）。`);
  }
  return null;
}
// 加入朋友的遠征（可以順便捐補給）
function pexpJoin(c, id, sup) {
  const d = wdOf(c), sid = String(id), L = charById(sid) || chars().find((o) => A.pubId(o) === sid) || null, x = L && wdOf(L).pexp;
  if (!c.loc.town) return '要在地面才能加入遠征。';
  if (d.pexp) return '你已經在一支遠征裡了。';
  if ((c.lv || 1) < PEXP.minLv) return `要 Lv.${PEXP.minLv} 才能參加遠征。`;
  if (!x || x.lead || L === c) return '這支遠征已經不在了。';
  if ((x.mem || []).length >= PEXP.memMax) return `一支遠征最多 ${PEXP.memMax + 1} 個人。`;
  if (expDepth(c) < x.from - 2) return `你最深只到過 B${expDepth(c)}，跟不上這支遠征（要 B${x.from - 2}）。`;
  sup = Math.max(0, Math.floor(Number(sup) || 0)); const cost = sup * PEXP.supCost;
  if (sup && c.money < cost) return `補給要 ₣${fmt(cost)}。`;
  c.money -= cost; x.sup += sup; x.sup0 += sup;
  x.mem = [...(x.mem || []), c.id]; d.pexp = { lead: L.id }; soloSave(c); d.ver++; wdOf(L).ver++; W.ver++;
  A.log(c, 'feat', `【遠征】加入了 ${L.name} 的遠征（目標 B${x.to}）${sup ? `，帶上 ${sup} 份補給` : ''}。`);
  A.log(L, 'sys', `【遠征】${c.name} 加入了隊伍${sup ? `，還帶了 ${sup} 份補給` : ''}。`);
  return null;
}
// 離隊（隊員自己回地面倒下、或解散）
function pexpLeave(c, why) {
  const r = pexpRoot(c); if (!r || r.L === c) return;
  r.x.mem = (r.x.mem || []).filter((id) => id !== c.id); wdOf(c).pexp = null; soloBack(c); wdOf(c).ver++; wdOf(r.L).ver++; W.ver++;
  A.log(c, 'danger', `【遠征】${why}你離開了 ${r.L.name} 的遠征。`);
  A.log(r.L, 'sys', `【遠征】${c.name} 離開了隊伍。`);
}
function pexpEnd(c, ok, why, by, back) {
  const r = pexpRoot(c); if (!r) return;
  const { L, x } = r, all = pexpMembers(L, x);
  for (const o of all) { wdOf(o).pexp = null; wdOf(o).pexpDay = clock().day; wdOf(o).ver++; H.run('charDirty', o); } // pexpDay：指揮官召集的冷卻
  W.ver++;
  const sqR = (() => { try { return require('./expsquad').settle(x); } catch (e) { return null; } })(); // W5 小隊的戰果
  const cps = corpsOf(x); corpsRelease(x, ok);
  if (cps.length) { const g_ = wdOf(L).god, who = x.sq && x.sq.cmdr ? npcById(x.sq.cmdr) : null; if (g_) CMD().lead(g_, 'pexp', ok, cps.length + all.length, who); }
  if (ok) for (const n of cps) addAff(L, n, 5);
  // 結算畫面（12-08 使用者：「不知道遠征收穫了什麼，沒有結算畫面的感覺」）
  const res = { t: W.sec, ok, why: why || '', to: x.to, from: x.from, at: x.at || x.from, kills: x.kills || 0, hours: Math.max(0, Math.round((W.sec - (x.t0 || W.sec)) / HOUR)), sup0: x.sup0, sup: Math.floor(x.sup), pot: x.pot || 0, subs: x.subs || 0,
    mem: all.map((o) => o.name), corps: { n: cps.length, hurt: cps.filter((n) => n.st === 'hurt').map((n) => n.n) }, sq: sqR && { kills: sqR.kills, swaps: sqR.swaps, downs: sqR.downs, best: typeof sqR.best === 'string' ? sqR.best : (sqR.best && sqR.best.n), mvp: sqR.mvp, hi: sqR.hi }, v: 0, items: [], first: false, fam: 0 };
  if (!ok) {
    // 沒到目標，但活著回來、往下推進過：公會照推進的層數付一半（12-08：「很怕算我放棄」）
    const gain = back ? Math.max(0, (x.at || x.from) - x.from) : 0, span = Math.max(1, x.to - x.from);
    const pv = gain ? Math.round(floorHourV(x.to) * 4 * (x.to - x.from + 1) / 2 * gain / span * PEXP.partK) : 0;
    for (const o of all) {
      A.log(o, 'danger', `【遠征】${why}遠征失敗了。剩下的補給（${Math.floor(x.sup)} 份）拿不回來了。`);
      if (pv) { o.money += pv; A.log(o, 'loot', `【遠征】公會的職員翻著你們的紀錄：「到過 B${x.at}，比出發時深了 ${gain} 層。這些圖對後面的人有用。」——推進的報酬 ₣${fmt(pv)}。`); }
      wdOf(o).pexpRes = { ...res, v: pv, gain };
    }
    for (const o of all) soloBack(o);
    addNews(`${L.name} 的遠征（目標 B${x.to}）失敗了。`, 'exp'); return;
  }
  const who = by || c, v = Math.round(floorHourV(x.to) * 4 * (x.to - x.from + 1) / 2);
  W.deepRec = W.deepRec || {};
  const first = !W.deepRec[x.to];
  if (first) W.deepRec[x.to] = { n: all.length > 1 ? all.map((o) => o.name).join('、') : who.name, fam: wdOf(L).god ? famN(wdOf(L).god) : '', day: clock().day };
  const fams = new Set();
  for (const o of all) {
    const d = wdOf(o); o.money += v;
    const fp = d.god && !fams.has(d.god) ? 120 * (x.to - x.from) : 0;
    if (fp) { fams.add(d.god); famPts(d.god, fp); }
    const items = [];
    for (let i = 0; i < 2; i++) { const it = I.rollDrop(A.R, x.to, true, 1); if (it) items.push({ id: it.id, n: it.n, q: it.q, status: A.giveReward(o, it) }); }
    d.pexpRes = { ...res, v, items, first, fam: fp, by: who.name };
    A.log(o, 'loot q-named', `【遠征】${who === o ? '' : who.name + ' '}抵達 B${x.to}！遠征成功。公會的報酬 ₣${fmt(v)}，眷族的名聲傳開了。${first ? `你們的名字被記在 B${x.to} 的到達紀錄上。` : ''}`);
    // 成功抵達累積稱號（失敗／半途推進不算）
    d.pexpN = (d.pexpN || 0) + 1;
    for (const [n, tn] of PEXP_TITLE) if (d.pexpN === n && pexpTitle(o, tn)) {
      A.log(o, 'feat', `公會的遠征課把你的名字往上移了一格：「抵達 ${n} 次了。」——你得到稱號「${tn}」。`);
      inbox(o, `【遠征】你得到稱號「${tn}」。`, 'loot ev');
    }
    if (x.to === 50) {
      A.log(o, 'sys feat', '遠征走到了盡頭。帳篷的燈火在黑暗裡搖晃——那就是深層營地。');
      if (!o.b50Arr) { const prev = o.loc; o.loc = { f: 50, zone: 'camp' }; b50Arrive(o); o.loc = prev || { town: true }; }
    }
  }
  addNews(`${all.map((o) => o.name).join('、')}的遠征抵達了 B${x.to}！${first ? '——這一層的第一個到達紀錄。' : ''}`, 'exp', true);
  H.run('pexpDone', L, x, all); for (const o of all) soloBack(o); // Y2：指揮官帶的遠征，抵達後帶大家回去
}
function pexpKill(c) {
  const x = pexpOf(c); if (!x || c.loc.town || !c.loc.f) return;
  x.at = Math.max(x.at || 0, c.loc.f); x.kills = (x.kills || 0) + 1;
  if (c.potions <= 1 && x.sup >= 1) { const n = Math.min(Math.floor(x.sup), require('./engine').potCap(c) - c.potions); if (n > 0) { x.sup -= n; c.potions += n; x.pot = (x.pot || 0) + n; A.log(c, 'loot', `從遠征的補給裡拿了 ${n} 瓶藥水（剩 ${Math.floor(x.sup)} 份）。`); } }
  // 必須人到目標層才算成功。不可用 maxFloor：找樓梯時 maxFloor 會先變成「下一層」，人還在上一層就會誤判成功並折返。
  if (x.at >= x.to) pexpEnd(c, true, '', c);
}
function pexpHour() {
  for (const c of chars()) {
    const r = pexpRoot(c); if (!r) continue;
    const { L, x } = r;
    if (L === c && W.sec > x.until) { pexpEnd(c, false, '遠征期限已到；離線休息也不會暫停期限。', null, true); continue; }
    if (c.loc.town || c.trip || c.state === 'away') continue;
    const was = x.sup; x.sup = Math.max(0, x.sup - PEXP.eatH * ((x.kit && x.kit.ration) ? .75 : 1) * (1 + ((c.party && c.party.mem) || []).filter((m) => !m.ko).length + (L === c ? corpsOf(x).filter((n) => n.st === 'exp').length * CORPS.eat : 0)));
    if (was >= 10 && x.sup < 10) for (const o of pexpMembers(L, x)) A.log(o, 'danger', '【遠征】補給快見底了。要撤退，還是硬推？');
    else if (was > 0 && x.sup <= 0) for (const o of pexpMembers(L, x)) A.log(o, 'danger', '【遠征】補給吃完了。接下來只能靠身上的東西。');
  }
}
// 回到地面：倒下＝失敗（隊員倒下只有自己離隊）；自己回來＝在最後到的樓層紮營（安全樓層免費，臨時營地花補給）
function pexpTown(c, fainted) {
  const r = pexpRoot(c); if (!r) return;
  const { L, x } = r;
  if (fainted && L === c && x.kit && x.kit.flare && !x.flared) { x.flared = 1; for (const o of pexpMembers(L, x)) A.log(o, 'danger', `【遠征】${c.name} 倒下的瞬間，信號彈在通道裡炸開——後援把人拖回了地面。遠征還沒結束${x.camp ? `，B${x.camp} 的營地還在` : ''}。`); wdOf(c).ver++; return; }
  if (fainted) { if (L === c) pexpEnd(c, false, `${c.name} 倒下了，隊伍被抬回地面。`); else pexpLeave(c, '你倒下了。'); return; }
  if (!x.at || x.at <= D.SAFE_FLOOR - 1) { if (L === c) x.camp = null; return; }
  if (x.camp === x.at) return; // 營地已經在那裡了（朋友先搭好了）
  const free = PEXP.safe.includes(x.at) || corpsOf(x).length >= CORPS.camp || !!(x.kit && x.kit.tent); // 後援隊 4 人以上：他們搭營，不花補給
  if (!free && x.sup < PEXP.camp) { x.camp = null; A.log(c, 'sys', '【遠征】補給不夠紮營，營地收掉了。下次要從地面走下去。'); return; }
  if (!free) x.sup -= PEXP.camp;
  x.camp = x.at; wdOf(c).ver++; wdOf(L).ver++;
  for (const n of corpsOf(x)) n.sub = 0; // 回到營地：後援隊重新排班
  A.log(c, 'sys', `【遠征】在 B${x.at} ${PEXP.safe.includes(x.at) ? '的安全樓層' : free ? (x.kit && x.kit.tent && corpsOf(x).length < CORPS.camp ? '撐起帳篷搭好了營地' : '由後援隊搭好了營地') : '搭了臨時營地（補給 −' + PEXP.camp + '）'}留下了營地。`);
}
// 從營地出發：直接到營地那一層（花補給，抵掉省下的路）
function pexpGo(c) {
  const x = pexpOf(c); if (!x || !x.camp) return '沒有營地。';
  if (!c.loc.town || c.trip) return '要在地面。';
  const need = Math.ceil(x.camp / PEXP.goPer / ((x.kit && x.kit.map) ? 2 : 1)); if (x.sup < need) return `回營地要 ${need} 份補給。`;
  const f = x.camp, z = D.FLOORS[f].areas[0].k;
  const E = require('./engine'), err = E.goDungeon(c, f, z); if (err) return err;
  x.sup -= need; if (c.trip) { c.trip.left = Math.min(c.trip.left, 10); c.trip.total = Math.max(10, c.trip.total); }
  A.log(c, 'sys', `【遠征】走補給隊打通的近路回到營地（補給 −${need}）。`);
  return null;
}
function pexpView(c) {
  const x = pexpOf(c), mf = expDepth(c), self = c.solo ? c.solo.mf : (c.maxFloor || 1);
  const th = weekTheme(clock().day), sc = th.k === 'pexp' ? Math.round(PEXP.supCost * .9) : PEXP.supCost;
  const capN = corpsCap(c), freeN = corpsPool(c).length, defN = Math.min(capN, freeN);
  const o = { can: (c.lv || 1) >= PEXP.minLv, mf, self, maxTo: Math.min(D.MAX_FLOOR, mf + PEXP.maxAhead), supCost: sc, themePexp: th.k === 'pexp', supMax: PEXP.supMax, minLv: PEXP.minLv,
    days: PEXP.days, dayMinutes: DAY / 60, heldGear: c.guildGear?.length || 0,
    corpsCap: capN, corpsFree: freeN, corpsDef: defN, corpsSup: CORPS.sup, corpsCamp: CORPS.camp,
    corpsTips: (() => { const T = {}; for (let i = 0; i <= defN; i++) T[i] = corpsPreview(c, i); return T; })(),
    corpsPrev: corpsPreview(c, defN),
    kit: Object.entries(PEXP_KIT).map(([k, K]) => ({ k, n: K.n, d: K.d, base: K.base })), fund: (() => { const d = wdOf(c); return d.god && !BIG.has(d.god) ? Math.floor(famState(d.god).fund) : 0; })() };
  const r = pexpRoot(c);
  if (x) {
    const live = corpsOf(x), prev = (() => {
      if (!live.length) return null;
      const lvs = live.map((n) => n.lv || 1).sort((a, b) => b - a);
      const heal = live.filter((n) => n.role === 'heal').length;
      return { n: live.length, top: lvs[0], avg: Math.round(lvs.slice(0, 6).reduce((a, b) => a + b, 0) / Math.min(6, lvs.length) * 10) / 10, heal, sq: Math.max(1, Math.round(live.length / 4)) };
    })();
    o.on = { to: x.to, sup: Math.floor(x.sup), sup0: x.sup0, camp: x.camp, at: x.at, left: Math.max(0, Math.round((x.until - W.sec) / 60)), go: x.camp ? Math.ceil(x.camp / PEXP.goPer / ((x.kit && x.kit.map) ? 2 : 1)) : 0, kit: Object.keys(x.kit || {}).map((k) => PEXP_KIT[k].n), flare: x.kit && x.kit.flare ? (x.flared ? '用掉了' : '還在') : null,
      lead: r.L === c, leadN: r.L.name, mem: pexpMembers(r.L, x).map((m) => m.name),
      corps: live.map((n) => ({ n: n.n, lv: n.lv, st: n.st === 'exp' ? (inParty(n.id) ? '前線' : '後援') : n.st === 'hurt' ? '帶傷撤回' : '' })),
      power: prev };
  }
  else o.open = chars().filter((L) => L !== c && wdOf(L).pexp && !wdOf(L).pexp.lead).map((L) => { const y = wdOf(L).pexp; return { id: A.pubId(L), n: L.name, to: y.to, from: y.from, left: Math.max(0, Math.ceil((y.until - W.sec) / 60)), sup: Math.floor(y.sup), n2: 1 + (y.mem || []).length, ok: (c.maxFloor || 1) >= y.from - 2 && (y.mem || []).length < PEXP.memMax }; });
  o.rec = Object.entries(W.deepRec || {}).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([f, r]) => ({ f: +f, n: r.n, fam: r.fam }));
  const d = wdOf(c); o.titles = (d.pexpT || []).slice(); o.pexpN = d.pexpN || 0;
  return o;
}

// ---------------- 地城的生態（K6）----------------
// 每個區域一個看不見的狩獵壓力（全伺服器共用）：擊殺加上去，時間退掉。壓力高 → 稀有怪、強化種變多；到頂出現區域之主。
const ECO = { perKill: 1 / 60, keep: .65, lordAt: 100, lordP: .08, minF: 3 };
const ecoKey = (c) => c.loc && c.loc.f >= ECO.minF && !c.loc.town ? `${c.loc.f}:${c.loc.zone || 'main'}` : null;
function ecoOf(key) {
  W.eco = W.eco || {};
  const e = W.eco[key] || (W.eco[key] = { p: 0, t: W.sec });
  if (W.sec > e.t) { e.p *= Math.pow(ECO.keep, (W.sec - e.t) / 3600); e.t = W.sec; if (e.p < .001 && !e.lord) e.p = 0; }
  return e;
}
const ecoP = (c) => { const k = ecoKey(c); return k ? Math.min(100, ecoOf(k).p) : 0; };
const ECO_LORD_TITLE = [[1, '趕走過區域之主的人'], [5, '壓力的剋星']];
function ecoLordTitle(c, t) {
  const d = wdOf(c); d.ecoT = d.ecoT || []; if (d.ecoT.includes(t)) return false;
  d.ecoT.push(t); d.ver++; return true;
}
function ecoKill(c, m) {
  const k = ecoKey(c); if (!k) return;
  const e = ecoOf(k);
  if (m.ecoLord) {
    e.p = 0; e.lord = 0;
    m._ecoK = k; // 懸賞先算給打倒的人，其他的討伐懸賞在 kill 鉤子最後關掉
    addNews(`${c.name} 在 B${c.loc.f} 打倒了區域之主「${m.n.replace('區域之主・', '')}」。`, 'rare', true);
    A.log(c, 'loot q-named', `${m.n} 倒下了。這一帶的空氣一下子輕了起來。`);
    for (let i = 0; i < 2; i++) { const it = I.rollDrop(A.R, c.loc.f, true, 1); if (it) A.pickUp(c, it); }
    // 打倒區域之主累積稱號（不加成長）
    const d = wdOf(c); d.ecoN = (d.ecoN || 0) + 1;
    for (const [n, tn] of ECO_LORD_TITLE) if (d.ecoN === n && ecoLordTitle(c, tn)) {
      A.log(c, 'feat', `公會的生態課在名簿上畫了一個圈：「你已經趕跑 ${n} 隻區域之主了。」——你得到稱號「${tn}」。`);
      inbox(c, `【生態】你得到稱號「${tn}」。`, 'loot ev');
    }
    c.ecoEcho = { day: clock().day, zn: ecoZoneN(k) }; // 回地面再結一句（只敘事）
    return;
  }
  if (m.co && m._cok) return;
  const was = e.p; e.p = Math.min(ECO.lordAt + 20, e.p + ECO.perKill);
  if (was < ECO.lordAt && e.p >= ECO.lordAt && !e.lord) { e.lord = 1; A.log(c, 'danger ev', '有什麼大東西在這附近進食。岩壁上全是被啃過的魔石碎片。'); }
  else if (was < 60 && e.p >= 60) A.log(c, 'ev', '地上的魔石好像被什麼吃掉了。強化種的氣息越來越濃。');
  else if (was < 30 && e.p >= 30) A.log(c, 'ev', '這一帶的怪物好像變少了，岩壁上有被啃過的魔石碎片。');
}
function ecoSpawn(c, m) {
  const k = ecoKey(c); if (!k || m.rare || m.ext || m.lord || m.elite) return;
  const e = ecoOf(k); if (e.lord !== 1 || rnd() > ECO.lordP) return;
  if (c.mons.some((x) => x.ecoLord)) return;
  e.lord = 2; // 出現了（打倒才會歸零；逃走的話之後還會再出來）
  m.ecoLord = 1; m.elite = true; m.hp = m.maxhp = Math.round(m.maxhp * 6); m.atk *= 1.6; m.def *= 1.4; m.dex *= 1.2; m.val *= 12; m.lv += 3;
  m.n = '區域之主・' + m.n;
  A.log(c, 'danger ev', `${m.n} 從陰影裡走了出來。吃了太多魔石，身體大得不像話。`);
}
const ecoZoneN = (key) => { const [f, z] = key.split(':'); const a = D.areaOf(+f, z); return `B${f}「${a ? a.n : z}」`; };
// 壓力最高的幾個區域（衰減過的）
const ecoTop = (n = 3, min = 30) => Object.keys(W.eco || {}).map((k) => [k, ecoOf(k)]).filter(([, e]) => e.p >= min || e.lord).sort((a, b) => b[1].p - a[1].p).slice(0, n);
function ecoRumor() {
  const t = ecoTop(1)[0]; if (!t) return null;
  const [k, e] = t, zn = ecoZoneN(k);
  if (e.lord) return `有人在${zn}看到很大的影子在吃魔石。那東西……不是普通的強化種。`;
  if (e.p >= 60) return `${zn}最近不對勁。地上的魔石被啃得乾乾淨淨，強化種一隻接一隻。`;
  return `${zn}那一帶的怪好像變少了。獵得太兇了吧。`;
}
// 赫爾墨斯的情報：每天一次，壓力最高的區域
function ecoDaily() {
  const top = ecoTop(3); if (!top.length) return;
  const s = top.map(([k, e]) => `${ecoZoneN(k)}${e.lord ? '（有大傢伙）' : e.p >= 60 ? '（很濃）' : '（開始變了）'}`).join('、');
  for (const c of chars()) if (wdOf(c).god === 'hermes') inbox(c, `【赫爾墨斯的情報】「最近被獵得最兇的地方：${s}。要去收成，還是避開，自己決定囉。」`, 'rare ev');
}
// 懸賞：區域之主出現時公會會貼討伐懸賞
function ecoBounty() {
  for (const [k, e] of Object.entries(W.eco || {})) {
    if (!e.lord || W.bounties.some((b) => !b.done && b.kind === 'lord' && b.key === k)) continue;
    const f = +k.split(':')[0], zn = ecoZoneN(k);
    const b = { id: 'b' + (++W.seq), f, key: k, fam: 'guild', who: '公會', kind: 'lord', n: 1, prog: {}, npc: null, done: null, until: W.sec + DAY * 2, npcAt: W.sec + DAY * .3, v2: 1 };
    b.rew = Math.round(floorHourV(f) * 1.5 / 10) * 10; b.stone = 2;
    b.txt = `公會告示：${zn}出現了吃太多魔石的怪物，已經有冒險者受傷。請有實力的眷族前往討伐。`;
    b.goal = `討伐${zn}的區域之主`;
    W.bounties.push(b);
    addNews(`【公會】${zn}發現區域之主，懸賞討伐。`, 'bounty');
  }
}
A.ecoP = ecoP; A.ecoRareK = (c) => 1 + ecoP(c) / 100; A.ecoSpawn = ecoSpawn;
// 區域之主逃掉：之後還會再出來
// 打倒區域之主後第一次回地面：公會門口一句（只敘事）
function ecoEcho(c) {
  const e = c.ecoEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.ecoEcho = null; return; }
  c.ecoEcho = null;
  A.log(c, 'sys', `【生態】公會門口還貼著${e.zn}的討伐告示。有人小聲說：「區域之主……聽說有人打下來了。」`);
}
H.on('town', (c) => {
  ecoEcho(c);
  const busy = chars().some((o) => (o.mons || []).some((m) => m.ecoLord)); if (!busy) for (const e of Object.values(W.eco || {})) if (e.lord === 2) e.lord = 1;
});

function partyKillGrow(c, m) {
  if (!c || !m || !c.party || !c.party.mem || !c.party.mem.length) return;
  const f = (c.loc && c.loc.f) || 1;
  const strong = !!(m.elite || m.rare || m.k === 'mino');
  const boss = !!(m.boss || m.ext);
  let major = false;
  for (const a of c.party.mem) {
    if (!a || a.ko || a.stu) continue;
    const n = npcById(String(a.id));
    if (!alive(n)) continue;
    const lv0 = n.lv || 1;
    const rng = NPC_RANGE[clamp(lv0, 1, 7)] || [1, 7];
    const floorK = f > rng[1] ? Math.min(2.4, 1 + (f - rng[1]) * 0.08) : (f < rng[0] ? Math.max(0.25, 1 - (rng[0] - f) * 0.08) : 1);
    const baseExc = boss ? 5 : strong ? 0.5 : 0.06;
    n.exc = (n.exc || 0) + baseExc * floorK;
    if (f > (n.best || 1)) { n.best = f; major = true; }
    npcLevel(n);
    a.lv = n.lv || a.lv;
    a.tier = npcTier(n);
    if ((n.lv || 1) > lv0) major = true;
    affBit(c, n, boss ? 2 : strong ? 0.35 : 0.08, 4);
    if (boss) { if (npcGearGrow(n, 0.06, c)) major = true; }
    else if (strong && rnd() < 0.18) { if (npcGearGrow(n, 0.03, c)) major = true; }
  }
  // 僅在升級、破最深層或換裝時才推進 W.ver，避免每次擊殺都把 700KB 的世界名冊重傳給所有遠端連線
  if (major) W.ver++;
}

H.on('kill', (c, m) => {
  ensure();
  const d = wdOf(c), x = wx(c), f = c.loc.f;
  ecoKill(c, m);
  whKill(c);
  partyKillGrow(c, m);
  // 回到比自己淺很多的樓層：偶爾一句碾壓的描述（只是文字；同一個人每 300 隻最多一次）
  if ((c.lv || 1) >= 2 && f >= 1 && f <= (c.maxFloor || 1) - 10 && !m.ext && !m.boss) { x.crushN = (x.crushN || 0) + 1; if (x.crushN >= 300 && rnd() < .05) { x.crushN = 0; A.log(c, 'sys', fill(pick(WD.CRUSH), { m: m.n })); } }
  whimKill(c, m);
  pexpKill(c);
  packKill(c);
  rvKill(c);
  if (f > 0 && d.god) {
    for (const w of W.wars || []) {
      if (!w.pc || w.pvp || w.phase !== 'fight' || w.rule !== 'hunt') continue;
      const side = w.b === d.god ? 'b' : w.a === d.god ? 'a' : null;
      if (!side) continue;
      w.hunt = w.hunt || { a: 0, b: 0, by: {} };
      const pts = Math.max(15, Math.round((m.val || f * 20) * (m.boss ? 8 : m.rare ? 4 : m.elite ? 3 : 1)));
      w.hunt[side] += pts;
      w.hunt.by[c.id] = (w.hunt.by[c.id] || 0) + pts;
    }
  }
  if (m.xen != null) xenosKilled(c, m);
  // 懸賞進度
  for (const b of W.bounties) {
    if (b.done || b.kind === 'mat') continue;
    const hit = b.kind === 'kill' ? m.k === b.k && f === b.f : b.kind === 'lord' ? !!m.ecoLord && ecoKey(c) === b.key : m.elite && f >= b.f;
    if (!hit) continue;
    b.prog[c.id] = (b.prog[c.id] || 0) + 1;
    if (b.prog[c.id] >= b.n) { const v = bountyDone(c, b); d.bpay.push({ g: b.goal, v }); A.log(c, 'loot q-named', `【懸賞】「${b.goal}」完成了！回到地面領 ₣${fmt(v)}。`); }
  }
  if (m._ecoK) for (const b of W.bounties) if (!b.done && b.kind === 'lord' && b.key === m._ecoK) { b.done = { exp: true }; b.doneAt = W.sec; }
  if (m.elite && d.god) famPts(d.god, 5);
  if (m.k === 'mino' && d.god) famPts(d.god, 60);
  // 決鬥贏了
  if (m.duel) { const n = npcById(m.duel); x.duel = null; if (alive(n)) { addAff(c, n, 10); addRep(c, n.fam, -1); d.cnt.duelWin = (d.cnt.duelWin || 0) + 1; A.log(c, 'loot ev', `${n.n} 單膝跪地：「${npcLine(n, 'dlose')}」（決鬥贏了）`); } }
  if (f === 0) {
    if (c.loc.zone === 'philia') { d.phK++; if (W.philia) { W.philia.kills[c.id] = (W.philia.kills[c.id] || 0) + 1; W.philia.names[c.id] = c.name; } }
    if (x.arena && m.k === 'w_foe') {
      // W4d：戰爭遊戲裡打倒比自己高等級的人＝偉業（高一級 3、高兩級以上 6；同等級的團長 1）
      { const e = x.arena.list[x.arena.i]; if (x.arena.mode === 'war' && e) { const sc = require('./fun').excScale(c), gap = (e.lv || 1) - (c.lv || 1); if (gap > 0) A.addExc(c, (gap >= 2 ? 6 : 3) * sc, `在戰爭遊戲打倒了 Lv.${e.lv} 的${e.n}`); else if (gap === 0 && e.cap) A.addExc(c, 1 * sc, `在戰爭遊戲打倒了${famN(x.arena.fam)}的團長`); } }
      { const pw = x.arena.mode === 'war' && W.wars.find((y) => y.id === x.arena.wid && y.pvp); const e = x.arena.list[x.arena.i]; if (pw && e) pvpLive(pw, `${c.name} 打倒了 ${e.n}${e.cap ? '（團長）' : ''}。`); }
      { const e = x.arena.list[x.arena.i]; const ww = x.arena.mode === 'war' && W.wars.find((y) => y.id === x.arena.wid); if (ww && ww.live && ww.live.B && e && e.id) SQ().dropUnit(ww.live.B, e.id, c.name); }
      { const e = x.arena.list[x.arena.i]; const ml = require('./melee').S().cur; if (x.arena.ml && ml && ml.live && ml.live.R && e && e.id) SQ().dropUnit(ml.live.R, e.id, c.name); }
      x.arena.i++;
      if (x.arena.i >= x.arena.list.length) x.arena.win = true;
      else A.log(c, 'sys ev', `勝利！還剩 ${x.arena.list.length - x.arena.i} 場。`);
    }
  }
});


// ---------------- 遺落的背包（EXPERT_SYSTEMS §1，2026-12-07）----------------
// 倒下時背包留在原地（眷族保住的那一份之外）。自己或別的冒險者在同一個區域打一陣子就找得到，回地面時結算：
// 自己撿回來＝全部拿回；別人撿到＝物主拿 8 成、撿到的人拿 2 成謝禮。太久沒人撿，就被路過的 NPC 撿走（一半送回公會，或者再也找不回來）。
// NPC 殉職也會留下遺品，送回他的眷族可以拿到謝禮。
const PACK_LIFE = DAY * 6, PACK_NEED = 25, PACK_MAX = 3;
const packV = (p) => p.s + Object.entries(p.b).reduce((t, [n, q]) => t + A.priceOf(n) * q, 0);
const charById = (id) => chars().find((o) => o.id === id);
function dropPack(c, L, k) {
  if (!L || !c.loc || !(c.loc.f > 0)) return;
  const s = Math.floor(L.s * (1 - k)), n = Math.floor(L.n * (1 - k)), b = {};
  for (const [nm, q] of Object.entries(L.b)) { const v = q - Math.floor(q * k); if (v > 0) b[nm] = v; }
  if (!s && !Object.keys(b).length) return;
  W.lost = W.lost || [];
  const mine = W.lost.filter((p) => p.owner === c.id && !p.by);
  if (mine.length >= PACK_MAX) W.lost.splice(W.lost.indexOf(mine[0]), 1);
  const z = A.area(c);
  W.lost.push({ id: `p${++W.seq}`, owner: c.id, on: c.name, f: c.loc.f, zone: c.loc.zone, zn: z ? z.n : '', s, n, b, at: W.sec, prog: {}, by: null, hint: {} });
  W.ver++;
}
function npcRelic(n, f) {
  if (!(f > 0) || !D.FLOORS[f]) return;
  W.lost = W.lost || [];
  const a = D.FLOORS[f].areas.find((x) => !D.TRAITS[x.t || ''].noSpawn) || D.FLOORS[f].areas[0];
  W.lost.push({ id: `p${++W.seq}`, npc: n.id, on: n.n, fam: n.fam, f, zone: a.k, zn: a.n, s: Math.round(600 * n.lv * n.lv * D.floorK(f)), n: 0, b: {}, at: W.sec, prog: {}, by: null, hint: {} });
}
function packKill(c) {
  if (!W.lost || !W.lost.length) return;
  const f = c.loc.f;
  for (const p of W.lost) {
    if (p.by || p.f !== f) continue;
    const own = p.owner === c.id;
    if (p.zone !== c.loc.zone) {
      if (!p.hint[c.id]) { p.hint[c.id] = 1; A.log(c, 'ev', own ? `這一層……你的背包應該還丟在「${p.zn}」那邊。` : p.npc ? `聽說 ${p.on} 最後是在這一層的「${p.zn}」被看到的。` : `往「${p.zn}」的路上，有人說看到一個被丟下的背包——像是 ${p.on} 的。`); }
      continue;
    }
    p.prog[c.id] = (p.prog[c.id] || 0) + 1;
    if (p.prog[c.id] < PACK_NEED) continue;
    p.by = c.id; p.coop = 0; W.ver++;
    A.log(c, 'loot q-rare', own ? '找到了！你的背包卡在岩縫裡，東西都還在。回到地面就能好好整理。' : p.npc ? `岩石底下壓著一個舊背包，上面繡著${famN(p.fam)}的徽記——是 ${p.on} 的遺品。回到地面，把它送回去吧。` : `你找到了 ${p.on} 的背包。回到地面，公會會幫忙轉交（約 ₣${fmt(packV(p))}）。`);
  }
}
// K1 補完：真人組隊時，隊友當場把倒下的人的背包背起來（不用再打 25 隻）
function packCoopCarry(c) {
  let CO; try { CO = require('./coop'); } catch (_) { return null; }
  if (!CO.G.size || !c.coop) return null;
  const g = CO.grp(c); if (!g) return null;
  // faint 當下還在地城座標：找還站著、同一層區的隊友
  const mems = (g.mem || []).map((id) => charById(id)).filter((x) => x && x !== c && x.hp > 0 && x.loc && !x.loc.town && !x.trip && x.loc.f === c.loc.f && x.loc.zone === c.loc.zone && x.state !== 'away');
  if (!mems.length) return null;
  const p = (W.lost || []).filter((x) => x.owner === c.id && !x.by).slice(-1)[0];
  if (!p) return null;
  const carrier = mems.find((x) => String(g.lead) === String(x.id)) || mems[0];
  p.by = carrier.id; p.coop = 1; W.ver++;
  A.log(c, 'loot q-rare', `${carrier.name} 當場把你的背包背起來了：「我幫你帶回去。」`);
  A.log(carrier, 'loot q-rare', `【組隊】你把 ${c.name} 的背包背起來了。回地面交給公會，東西會全還給他（隊友不收謝禮）。`);
  return carrier;
}
function packRet(owner, p, k, why) {
  const d = wdOf(owner); d.packRet = d.packRet || [];
  const b = {}; for (const [nm, q] of Object.entries(p.b)) { const v = Math.floor(q * k); if (v) b[nm] = v; }
  d.packRet.push({ s: Math.floor(p.s * k), n: Math.floor(p.n * k), b, why }); d.ver++;
}
// 成功把背包帶回地面的累積稱號（倒下又掉不算；不加成長）
const PACK_TITLE = [[1, '找回背包的人'], [5, '公會認得的拾荒者']];
function packTitle(c, t) {
  const d = wdOf(c); d.packT = d.packT || []; if (d.packT.includes(t)) return false;
  d.packT.push(t); d.ver++; return true;
}
function packTown(c, fainted) {
  const d = wdOf(c);
  let brought = 0, returnedOther = 0;
  for (const p of [...(W.lost || [])]) {
    if (p.by !== c.id) continue;
    if (fainted) { p.by = null; p.prog = {}; p.coop = 0; A.log(c, 'danger', `背著的背包${p.owner === c.id ? '' : `（${p.on} 的）`}又掉在地城裡了。`); continue; }
    W.lost.splice(W.lost.indexOf(p), 1); W.ver++; brought++;
    if (p.owner === c.id) { packRet(c, p, 1, '你自己撿回來的背包。'); }
    else if (p.npc) {
      returnedOther++;
      const v = Math.round(p.s * .3); c.money += v;
      A.log(c, 'loot q-named', `你把 ${p.on} 的遺品送回了${famN(p.fam)}。${godN(p.fam)}抱著背包很久沒有說話，最後塞給你謝禮 ₣${fmt(v)}。`);
      addNews(`${c.name} 把 ${p.on}（${famN(p.fam)}）的遺品從 B${p.f} 帶了回來。`, 'fam');
      for (const n of W.npcs.filter((x) => alive(x) && x.fam === p.fam).slice(0, 6)) addAff(c, n, 4);
    } else if (p.coop) {
      returnedOther++;
      const o = charById(p.owner);
      A.log(c, 'loot q-named', `你把隊友 ${p.on} 的背包交給公會轉還——隊友之間不收謝禮。`);
      addGuild(c, 2);
      if (o) { packRet(o, p, 1, `${c.name} 組隊時把你的背包背了回來。`); inbox(o, `【背包】隊友 ${c.name} 把你倒下時的背包背了回來，東西都在。`, 'loot ev'); }
    } else {
      returnedOther++;
      const o = charById(p.owner);
      const gift = { s: Math.floor(p.s * .2), n: Math.floor(p.n * .2) }; c.stones += gift.s; c.stoneN += gift.n;
      for (const [nm, q] of Object.entries(p.b)) { const v = Math.floor(q * .2); if (v) c.bag[nm] = (c.bag[nm] || 0) + v; }
      A.log(c, 'loot', `你把 ${p.on} 的背包交給公會轉還。照規矩，裡面的兩成算是你的謝禮。`);
      if (o) { packRet(o, p, .8, `${c.name} 在 B${p.f} 撿到你的背包，送了回來。`); inbox(o, `【背包】${c.name} 在 B${p.f} 找到了你遺落的背包，交給了公會。`, 'loot ev'); }
    }
  }
  if (brought) {
    d.packN = (d.packN || 0) + brought;
    for (const [n, tn] of PACK_TITLE) if (d.packN >= n && packTitle(c, tn)) {
      A.log(c, 'feat', `公會失物招領的櫃檯多寫了一行：「……你已經把背包送回來 ${n} 次了。」——你得到稱號「${tn}」。`);
      inbox(c, `【背包】你得到稱號「${tn}」。`, 'loot ev');
    }
    // 送回別人／隊友／遺品後，公會櫃台一句餘韻（自己撿回不算）
    if (returnedOther) A.log(c, 'sys', pick([
      '【失物招領】櫃檯小姐把登記簿合上：「謝謝。這種事——多一次，城裡就少一個空背包。」',
      '【失物招領】旁邊排隊的冒險者朝你點頭。櫃檯的墨水還沒乾。',
    ]));
  }
  if (d.packRet && d.packRet.length) {
    for (const r of d.packRet) { c.stones += r.s; c.stoneN += r.n; for (const [nm, q] of Object.entries(r.b)) c.bag[nm] = (c.bag[nm] || 0) + q; A.log(c, 'loot', r.why === '你自己撿回來的背包。' ? '你把撿回來的背包倒出來整理。東西都還在。' : `公會的櫃檯叫住你：「${r.why}」背包交還給你了。`); }
    d.packRet = []; d.ver++;
  }
}
function packHour() {
  if (!W.lost) return;
  for (const p of [...W.lost]) {
    if (p.by || W.sec - p.at < PACK_LIFE) continue;
    W.lost.splice(W.lost.indexOf(p), 1); W.ver++;
    if (p.npc) continue;
    const o = charById(p.owner); if (!o) continue;
    if (rnd() < .5) { const n = pick(W.npcs.filter((x) => inCity(x) && x.fam !== 'thanatos')); if (n) { packRet(o, p, .5, `${n.n}（${famN(n.fam)}）把你在 B${p.f} 的背包送到了公會。裡面少了一半——路上大概也不好走。`); inbox(o, `【背包】${n.n} 在 B${p.f} 撿到你的背包，送到了公會。`, 'loot ev'); } }
    else inbox(o, `【背包】你丟在 B${p.f}「${p.zn}」的背包不見了。酒館裡有人說，看到塔納托斯眷族的人在那一帶出沒。`, 'danger ev');
  }
}
H.on('faint', (c) => {
  ensure();
  const x = wx(c), k = keepFrac(c), inDun = !!(c.loc && c.loc.f > 0);
  if (inDun) {
    dropPack(c, c._lost, k > 0 && x.snap ? k : 0);
    packCoopCarry(c);
    if (k > 0 && x.snap) {
      c.stones += Math.floor(x.snap.s * k); c.stoneN += Math.floor(x.snap.n * k);
      for (const [n, q] of Object.entries(x.snap.b)) { const v = Math.floor(q * k); if (v) c.bag[n] = (c.bag[n] || 0) + v; }
      const g = wdOf(c).god;
      A.log(c, 'loot', g === 'hestia' ? `赫斯緹雅衝進醫務室：「笨蛋！笨蛋笨蛋！……背包我幫你撿回來 ${Math.round(k * 100)}% 了啦！」` : `眷族倉庫的保險起了作用：背包的 ${Math.round(k * 100)}% 保住了。`);
    }
  }
  x.snap = null;
  if (x.rescue) rescueFail(c, '你倒下了');
  x.help = null; x.offer = null; x.duel = null;
  if (x.warWatch) { const w = W.wars.find((y) => y.id === x.warWatch); if (w && w.live && w.live.B) { const me = SQ().findUnit(w.live.B, w.live.meId); if (me && me.hp > 0) SQ().dropUnit(w.live.B, w.live.meId, null); w.live.phase = 'field'; } }
  if (x.mlWatch) { const ML = require('./melee'), E = ML.S().cur; if (E && E.live && E.live.R) { const D = E.live.duels[c.id]; const me = SQ().findUnit(E.live.R, (D && D.meId) || ('pc:' + A.pubId(c))); if (me && me.hp > 0) SQ().dropUnit(E.live.R, me.id, null); E.live.phase = 'field'; } }
  if (x.arena) arenaEnd(c, false, '在鬥技場倒下了');
  if (c.loc.f === 0 && !x.mlWatch && !x.warWatch) leaveSpecial(c, '倒下了');
});

// 樓層主打倒後第一次回地面：公會門口一句（只敘事；當場戰利品／偉業已發過）
function bossEcho(c) {
  const e = c.bossEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.bossEcho = null; return; }
  c.bossEcho = null;
  A.log(c, 'sys', e.kind === 'gol'
    ? `【討伐】公會大廳的戰況板前擠得水洩不通，有人指著榜首喊道：「嘆息大廳那頭${e.n}真的倒了！」`
    : e.kind === 'raid'
      ? `【討伐】公會剛貼出 B${e.f}「${e.n}」的討伐捷報，櫃台前響起一片歡呼：「往下的路總算通了！」`
      : `【討伐】大街上到處都在傳：B${e.f} 的「${e.n}」已經被人放倒了。`);
}

H.on('town', (c, fainted) => {
  pexpTown(c, fainted);
  if (wdOf(c).god) { whimTown(c); whimEcho(c); }
  ensure();
  const d = wdOf(c), x = wx(c);
  if (d.esc) { if (fainted) escFail(c, '你倒下了，委託人也只好跟著撤回地面。'); else if (d.esc.st === 'back') escDone(c); else if (d.esc.on || d.esc.st === 'find') A.log(c, 'sys', `（護衛委託還沒完成：${d.esc.goal}）`); }
  if (!fainted) { escEcho(c); bossEcho(c); sosEcho(c); poachEcho(c); rvRaidTownEcho(c); golEcho(c); harassEcho(c); recruitEcho(c); dieEcho(c); dueEcho(c); lvEcho(c); taxEcho(c); nearEcho(c); betEcho(c); expGoEcho(c); expOutEcho(c); snatchEcho(c); buyExpEcho(c); warDecEcho(c); nwOnEcho(c); warForceEcho(c); warFightEcho(c); warAcceptEcho(c); whOnEcho(c); philiaOnEcho(c); philiaOpenEcho(c); anomOnEcho(c); xenRaidOnEcho(c); famArriveEcho(c); }
  leaveSpecial(c, fainted ? '倒下了' : '離開了鬥技場');
  if (x.rescue) rescueFail(c, '你回到了地面');
  x.help = null; x.offer = null; x.duel = null;
  if (x.xesc) { A.log(c, 'danger', `你沒能把${XENOS[x.xesc.i].n}送走……`); x.xesc = null; }
  if (!fainted) { fameTown(c); nwAuto(c); warAuto(c); }
  packTown(c, fainted);
  ikelosAsk(c);
  if (!x.offer) xenosTown(c);
  for (const t of d.thanks) { c.money += t.v; A.log(c, 'loot', `${famN(t.fam)}的 ${t.n} 在公會等你：「上次真的謝謝你。」收下了謝禮 ₣${fmt(t.v)}。`); }
  d.thanks = [];
  for (const b of d.bpay) { c.money += b.v; A.log(c, 'loot', `【懸賞】公會付了「${b.g}」的獎金 ₣${fmt(b.v)}。`); }
  d.bpay = [];
  if (d.meal && d.meal.used) d.meal = null;
  if (d.god === 'njord' && !d.meal && rnd() < .35) { d.meal = { k: 'fish', used: false }; A.log(c, 'loot', '尼約爾德扛著一籃魚經過：「拿去！下次下地城前吃！」（烤魚：下一趟 HP +8%、防禦 +4%）'); }
  homeMeal(c);
  dateMiss(c);
  feastEcho(c);
  expEcho(c);
  trialEcho(c);
  convEcho(c);
  dailyClaim(c);
  d.ver++;
});

H.on('update', (c) => {
  const d = wdOf(c), g = d.god && WD.FAMS[d.god];
  if (!g) return;
  if (rnd() < .45) A.log(c, 'sys npc', `${g.god}：「${pick(g.up)}」`);
  if (d.god === 'hestia' && rnd() < .3) { A.addPot(c, 1); A.log(c, 'loot', '赫斯緹雅塞給你一袋炸馬鈴薯球和一瓶藥水：「打工的地方多給的！」'); }
});

H.on('levelUp', (c) => {
  ensure();
  const d = wdOf(c);
  W.denQ.push({ t: 'pc', id: c.id, lv: c.lv });
  addGuild(c, 5);
  if (d.god) { famPts(d.god, 300 * c.lv); addRep(c, d.god, 5); }
  if (d.god === 'apollo') { const v = Math.round(5000 * Math.pow(2.8, Math.max(0, c.lv - 1))); c.money += v; A.log(c, 'loot', `阿波羅送來一大束花和賀禮 ₣${fmt(v)}：「美！太美了！」`); }
  addNews(`${c.name}（${famN(d.god)}）升到了 Lv.${c.lv}！下一次神會（第 ${nextDay(7, 0, 12)} 天）將決定二つ名。`, 'lvup');
  A.log(c, 'sys ev', `下一次神會在第 ${nextDay(7, 0, 12)} 天中午。眾神會替你取二つ名……祈禱不要太羞恥吧。`);
});

H.on('here', (c) => {
  if (!W || !c.loc || c.trip || c.loc.f === 0) return [];
  const d = wdOf(c), out = [];
  const st = (n) => ({ dun: n.trap ? `B${n.f}（被困）` : jobOf(n) === 'gather' ? `B${n.f} 採集中` : `B${n.f} 狩獵中${palTag(n)}`, tav: `在${WD.TAVERN.n}`, town: '在街上', hurt: '養傷中', exp: '遠征中', sos: `B${n.sosF} 受困` })[n.st] || '';
  const L = c.loc.town ? W.npcs.filter((n) => n.st === 'tav' || n.st === 'town') : W.npcs.filter((n) => n.st === 'dun' && n.f === c.loc.f);
  // 你在街上：先列街上的人，再列酒館裡的
  L.sort((a, b) => (b.st === 'town') - (a.st === 'town') || (d.met[b.id] ? 1 : 0) - (d.met[a.id] ? 1 : 0) || b.lv - a.lv);
  for (const n of L.slice(0, c.loc.town ? 8 : 6)) {
    const known = !!d.met[n.id];
    out.push({ n: known ? npcDesc(n) : `陌生的${WD.WEAPN[n.wt]}使`, st: n.st, sub: `Lv${known ? n.lv : '?'}・${n.fam === 'thanatos' ? '？？？' : famN(n.fam).replace('眷族', '')}・${st(n)}` });
  }
  return out;
});

// SS 加入前的世界：洛基、芙蕾雅補到 SS（一次）
function ssMig() { if (W.ssMig) return; W.ssMig = 1; for (const k of ['loki', 'freya']) { const s = W.fam[k], p0 = WD.FAMS[k].pts; if (s && s.pts < p0) s.pts = p0 + Math.max(0, s.pts - 52000); } }
H.on('worldLoad', (dir, world) => {
  WORLD = world; LIVE = true;
  const file = path.join(dir, 'world.json');
  // 主檔壞了用 .bak；沒有存檔就沿用記憶體裡的世界（跟以前一樣），兩個都壞才重新建立
  if (fs.existsSync(file) || fs.existsSync(file + '.bak')) {
    W = require('./safeio').readJSON(file, 'world.json', (v) => { if (!v || typeof v !== 'object' || !v.fam) throw new Error('內容不完整'); });
    try { if (W) normalize(W); } catch (e) { console.error('world.json 內容有問題，重新建立世界', e.message); W = null; }
  }
  if (!W) freshWorld();
  // 清掉異常重開殘留的不可序列化即時戰場物件（PvP 的 w.live 是文字陣列，照常保留）
  for (const w of W.wars || []) if (w && w.live && !Array.isArray(w.live)) w.live = null;
  if (W.melee && W.melee.cur && W.melee.cur.live && (!W.melee.cur.live.R || typeof W.melee.cur.live.R.rnd !== 'function')) W.melee.cur.live = null;
  namedSync();
  seedBig();
  ssMig();
  ssPowMig();
  applyAnom();
  aliasBackfill();
  nameDedupMig();
  if (!W.bounties.filter((b) => !b.done).length) for (let i = 0; i < 4; i++) newBounty();
  for (const c of Object.values(world.chars)) initChar(c);
});
H.on('worldSave', (dir, _world, closing) => {
  // 只有關機存檔才收掉進行中的即時戰場；定時存檔只略過序列化，不可中斷團戰或誤刪 PvP 戰報陣列
  if (closing) {
    try { for (const w of (W && W.wars) || []) if (w.live && w.live.B && !w.live.done) { try { finishLiveWar(w); } catch (_) { w.live = null; } } } catch (_) { /* */ }
    try { const ML = require('./melee'), E = ML.S().cur; if (E && E.live && E.live.R && !E.live.done) ML.finishLive(E); } catch (_) { /* */ }
  }
  if (!W) return;
  const file = path.join(dir, 'world.json');
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    const json = JSON.stringify(W, (k, v) => (k === 'live' && v && !Array.isArray(v) && (v.B || v.R) ? undefined : v));
    fs.writeFileSync(file + '.tmp', json);
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('世界存檔失敗', e.message); }
});
H.on('worldTick', (world) => {
  WORLD = world; ensure();
  const h0 = Math.floor(W.sec / HOUR);
  W.sec += TICK;
  if (Math.floor(W.sec / HOUR) !== h0) hourly();
  tickLiveWars();
});

// ---------------- 組隊（ARCH2.md 1.1）：W 提供名單，P 帶下地城 ----------------
// c.party 的格式歸 P 管：這裡只寬鬆地找 id（陣列、{ids}、{mem}、{list}，元素可以是 id 或 {id}）
function partyHas(c, id) {
  const p = c && c.party; if (!p) return false;
  const L = Array.isArray(p) ? p : ['ids', 'mem', 'members', 'list', 'npcs'].map((k) => p[k]).find(Array.isArray) || [];
  return L.some((x) => x === id || (x && x.id === id));
}
// 這個 NPC 現在能不能跟 c 下地城；null 可以，字串是原因（介面用）
function partyWhy(c, n) {
  if (!alive(n)) return '已經不在了';
  if (n.fam === 'thanatos') return '……';
  if (n.st === 'exp') return '遠征中';
  if (n.st === 'hurt') return '養傷中';
  if (n.trap) return '被困在 B18 以下';
  if (n.st === 'sos') return `在 B${n.sosF} 受困`;
  if (inParty(n.id) && !partyHas(c, n.id)) return '正跟別人在地城裡';
  if ((n.lv || 1) > (c.lv || 1) + 1) return `Lv.${n.lv} 的前輩不會帶 Lv.${c.lv || 1} 的新人`;
  return null;
}
function partyLine(n) {
  const L = WD.PARTY_L[n.pers] || WD.PARTY_L.friendly;
  return L[Math.floor(hashK(n.id + ':' + clock().day) * L.length)];
}
function rosterOf(n, src) {
  const gq = npcGearQ(n);
  let sig = null; try { sig = require('./npcsig').view(n); } catch (_) { /* */ }
  return { id: n.id, n: n.n, lv: n.lv, tier: npcTier(n), fam: famN(n.fam), famK: n.fam, wt: WT_PARTY[n.wt] || 'sword', wtN: WD.WEAPN[n.wt] || '',
    role: n.role || roleOf(n), st: npcStats(n), pers: n.pers, persN: (WD.PERS[n.pers] || {}).n || '', line: partyLine(n), alias: n.alias || '', src, gq,
    sig: sig ? sig.n : '', sigK: sig ? sig.k : '', sigD: sig ? sig.d : '' };
}
function partyRoster(c) {
  const d = wdOf(c), out = [];
  if (d.god) for (const n of npcMembers(d.god)) if (!partyWhy(c, n)) out.push(rosterOf(n, 'fam'));
  if (d.date) { const n = npcById(d.date.id); if (n && n.fam !== d.god && !partyWhy(c, n)) out.push(rosterOf(n, 'date')); }
  for (const x of sosHelpers(c)) if (!out.some((y) => y.id === x.id)) out.push(x);
  // 已編進隊伍的人：約會被下一個約蓋掉後仍要留在名單（否則介面只剩 id「n08」、再約別人 setParty 會因舊隊友不在名單而失敗）
  for (const id of (c.party && c.party.ids) || []) {
    if (out.some((y) => String(y.id) === String(id))) continue;
    const n = npcById(id);
    if (alive(n)) out.push(rosterOf(n, 'party'));
  }
  return out;
}
H.on('partyRoster', (c) => { ensure(); return partyRoster(c); });
// 小額的好感度先累積起來，滿 1 再加（addAff 會四捨五入）
function affBit(c, n, v, capPerDay) {
  const d = wdOf(c), day = clock().day, k = n.id;
  d.pa = d.pa || {};
  const r = d.pa[k] && d.pa[k].day === day ? d.pa[k] : (d.pa[k] = { day, v: 0, got: 0 });
  if (r.got >= capPerDay) return;
  r.v += v;
  if (r.v >= 1) { const g = Math.floor(r.v); r.v -= g; r.got += g; addAff(c, n, g); }
  for (const id of Object.keys(d.pa)) if (d.pa[id].day < day - 1) delete d.pa[id];
}
function partyEvent(c, id, type, data) {
  data = data || {};
  const d = wdOf(c);
  if (id == null) { // 玩家自己（例如樓層主戰）
    if (type === 'boss') { d.cnt.boss = (d.cnt.boss || 0) + 1; d.ver++; }
    return;
  }
  const n = npcById(String(id)); if (!alive(n)) return;
  meet(c, n);
  const f = (c.loc && c.loc.f) || n.f || 0;
  switch (type) {
    case 'join': if (n.st !== 'exp') n.st = 'party'; // 遠征後援隊補位的還算在遠征裡
      n.f = f; n.trap = false; affBit(c, n, 1, 3);
      if (d.date && d.date.id === n.id) { d.date = null; d.ver++; } // 已當隊友出發，約會清掉（不必再等地城相遇）
      break;
    case 'leave': if (n.st === 'party') n.st = 'town'; affBit(c, n, 2, 4); break;
    case 'down': {
      const fam = famState(n.fam), fk = managed(n.fam) ? 1 - .1 * (fam.home.forge || 0) : 1;
      n.st = 'hurt'; n.rest = Math.max(2, Math.round((4 + rnd() * 6) * fk));
      affBit(c, n, 1, 3);
      if (n.lv >= 3 && rnd() < .5) addNews(`${n.n}（${famN(n.fam)}，Lv.${n.lv}）在 B${f} 被打倒，被同伴背回了地面。`, 'hurt');
      break;
    }
    case 'save':
      affBit(c, n, 6, 12);
      d.cnt.saved = (d.cnt.saved || 0) + 1;
      if (rnd() < .25) addNews(`${n.n}（${famN(n.fam)}）在 B${f} 救了 ${c.name} 一命。`, 'w');
      break;
    case 'assist':
      n.exc += .04; npcLevel(n);
      affBit(c, n, .25, 6);
      break;
    case 'boss': {
      n.exc += 40 + (data.last ? 30 : 0) + (data.rank === 1 ? 15 : 0); n.boss = (n.boss || 0) + 1;
      addAff(c, n, 8);
      if (!n.alias) W.denQ.push({ t: 'npc', id: n.id, lv: n.lv, boss: true });
      npcLevel(n);
      if (data.last || data.rank === 1) addNews(`${n.n}（${famN(n.fam)}）在歌利亞討伐戰${data.last ? '給了最後一擊' : '打出了最多傷害'}！眾神已經在討論下次神會要給他什麼名字。`, 'boss', true);
      break;
    }
    default: return;
  }
  d.ver++; W.ver++;
}
H.on('partyEvent', (c, id, type, data) => { ensure(); try { partyEvent(c, id, type, data); } catch (e) { console.error('partyEvent', type, e.message); } });
// 真人組隊的紀錄（coop.js 發）：合作紀錄、眷族聲望、計數
function coopRec(c) { const d = wdOf(c); return d.co || (d.co = { runs: 0, secs: 0, kills: 0, big: 0, falls: 0, seen: 0, with: {} }); }
function coopEvent(c, type, data) {
  data = data || {};
  const d = wdOf(c), r = coopRec(c);
  switch (type) {
    case 'end': { // 一段一起狩獵結束（回到地面、離隊、解散）
      r.runs++; r.secs += data.secs || 0; r.kills += data.kills || 0; r.big += data.big || 0;
      for (const n of data.with || []) {
        const w = r.with[n] || (r.with[n] = { runs: 0, secs: 0, kills: 0 });
        w.runs++; w.secs += data.secs || 0; w.kills += data.kills || 0; w.last = clock().day;
      }
      const ks = Object.keys(r.with);
      if (ks.length > 30) { ks.sort((a, b) => r.with[a].secs - r.with[b].secs); for (const k of ks.slice(0, ks.length - 30)) delete r.with[k]; }
      // 跟別的眷族的人一起出生入死：對方眷族的聲望上升（每 20 分鐘 +1，每天每個眷族最多 +3）
      const day = clock().day;
      for (const g of data.gods || []) {
        if (!WD.FAMS[g] || g === d.god) continue;
        r.rd = r.rd && r.rd.day === day ? r.rd : { day, v: {} };
        const got = r.rd.v[g] || 0, add = Math.min(3 - got, Math.floor((data.secs || 0) / 1200));
        if (add > 0) { r.rd.v[g] = got + add; addRep(c, g, add); A.log(c, 'sys', `跟${famN(g)}的人一起出生入死：${famN(g)}對你的評價上升了（+${add}）。`); }
      }
      A.log(c, 'sys', `【合作紀錄】跟 ${(data.with || []).join('、') || '隊友'} 一起狩獵了 ${Math.max(1, Math.round((data.secs || 0) / 60))} 分鐘，隊伍打倒 ${data.kills || 0} 隻${data.big ? `（強敵 ${data.big} 隻）` : ''}。`);
      break;
    }
    case 'kill': if (data.with && data.with.length) addGuild(c, .2); break; // 合力打倒強敵：公會評價小幅上升
    case 'down': r.seen++; break; // 隊友倒下時你在場
    case 'fall': r.falls++; break;
    default: return;
  }
  d.ver++; W.ver++;
}
H.on('coopEvent', (c, type, data) => { ensure(); try { coopEvent(c, type, data); } catch (e) { console.error('coopEvent', type, e.message); } });
// 世界時間和新聞（ARCH2.md 1.2）。模擬器裡世界是懶惰建立的，時間跟著地城的 tick 走
A.worldTime = () => { ensure(); const k = clock(); return { sec: W.sec, day: k.day, h: k.h, part: k.part, live: LIVE }; };
A.npcLive = (id) => { ensure(); const n = npcById(String(id)); return alive(n) ? { lv: n.lv || 1, tier: npcTier(n) } : null; };
A.news = (s, k) => { ensure(); addNews(String(s), typeof k === 'string' ? k : 'w', true); };

// ---------------- 指令 ----------------
const inTownOnly = (c) => (c.loc.town ? null : '要在地面才能做這件事。');
function cmd(c, m) {
  const d = wdOf(c), a = m.a, n = m.id ? npcById(String(m.id)) : null;
  const num = (v, lo, hi) => clamp(Math.floor(Number(v)) || 0, lo, hi);
  switch (a) {
    case 'w_pick': {
      if (d.god) return '你已經有主神了。';
      const k = String(m.fam);
      if (!WD.START_FAMS.includes(k)) { const why = joinWhy(c, k); if (why) return why; }
      joinFam(c, k, true);
      return null;
    }
    case 'w_convert': {
      const e = inTownOnly(c); if (e) return e;
      const k = String(m.fam); if (!d.god) return '先選一位主神。';
      { const blk = H.first('convBlock', c); if (blk) return blk; }
      if (d.convAt && W.sec < d.convAt) return `改宗之後要等 ${CONV_DAYS} 個世界日（還要約 ${Math.ceil((d.convAt - W.sec) / DAY)} 天）。`;
      const why = joinWhy(c, k); if (why) return why;
      if (busy(d.god) && W.wars.some((w) => w.pc && w.b === d.god && w.phase !== 'done')) return '戰爭遊戲進行中，不能改宗。';
      const old = d.god;
      addRep(c, old, -20);
      A.log(c, 'sys npc', `${godN(old)}：「${old === 'hestia' ? '……嗚。你要走了嗎？……去吧。要是被欺負了，隨時回來。' : '……是嗎。保重。'}」`);
      joinFam(c, k, false);
      d.convAt = W.sec + DAY * CONV_DAYS;
      d.convEcho = clock().day; // 隔日本部一句（只敘事；聲望已在上面結完）
      addNews(fill(pick(WD.NEWS.convert), { n: c.name, from: famN(old), to: famN(k), god: godN(k) }), 'fam', true);
      return null;
    }
    case 'w_trial': {
      const e = inTownOnly(c); if (e) return e;
      const k = String(m.fam), F = WD.FAMS[k]; if (!F || !F.join.trial) return '這個眷族沒有入團考驗。';
      if (d.trial[k]) return '你已經通過考驗了。';
      if (d.trialCd > W.sec) return '上次失敗了，要等一天才能再挑戰。';
      const why = joinWhy(c, k); if (why && why !== '要先通過入團考驗') return '還沒達到報考的條件：' + why;
      return arenaStart(c, 'trial', { fam: k, list: warFoes(k, 3, (c.lv || 1) + 1, k === 'freya' ? 1.4 : 1.25) });
    }
    case 'w_donate': {
      if (!d.god) return '你還沒有眷族。';
      const v = num(m.n, 0, 1e9); if (v < 100) return '至少捐 ₣100。'; if (c.money < v) return '法利不夠。';
      const fs_ = famState(d.god), left = donateLeft(d.god);
      if (left < 100) return `今天的捐款到頂了（₣${fmt(donateCap(d.god))}）。眷族的錢要靠家人一起賺，明天再來。`;
      if (v > left) return `今天最多再捐 ₣${fmt(left)}（上限是 ₣${fmt(WD.DONATE.base)}＋家人昨天交來的錢）。`;
      fs_.don = { d: clock().day, v: (fs_.don && fs_.don.d === clock().day ? fs_.don.v : 0) + v };
      c.money -= v; fs_.fund += v; famPts(d.god, v / 2000);
      A.log(c, 'loot', `你捐了 ₣${fmt(v)} 給${famN(d.god)}的眷族資金。`);
      return null;
    }
    case 'w_home': {
      if (!d.god) return '你還沒有眷族。';
      const k = String(m.k), Hm = WD.HOME[k]; if (!Hm) return '沒有這個設施。';
      const s = famState(d.god), lv = s.home[k] || 0;
      const max = k === 'hall' ? Hm.max : Math.min(Hm.max, s.home.hall + 1);
      if (lv >= max) return k === 'hall' ? '本部已經是最高級了。' : '要先擴建本部才能再往上蓋。';
      const nr = k === 'hall' && WD.HALL_RANK[lv + 1]; if (nr && rankIdx(s.pts, d.god) < rankIdx(WD.FRANK.find(([r]) => r === nr)[1])) return `公會不准等級 ${rankOf(s.pts, d.god)} 的眷族蓋這麼大的本部（要 ${nr} 級）。`;
      const cost = Hm.cost[lv]; if (s.fund < cost) return `眷族資金不夠（要 ₣${fmt(cost)}）。`;
      const ms0 = homeMs(s).length;
      s.fund -= cost; s.home[k] = lv + 1; famPts(d.god, cost / 800);
      const msN = homeMs(s); if (msN.length > ms0) { const M = msN[msN.length - 1]; addNews(`${famN(d.god)}的本部有了「${M.n}」的名聲。`, 'fam', true); for (const o of pcMembers(d.god)) A.log(o, 'feat', `【本部】設施總等級 ${homeTotal(s)}：「${M.n}」——${M.d}。`); }
      const nm = k === 'hall' ? Hm.lvN[lv + 1] : `${Hm.n} Lv.${lv + 1}`;
      addNews(`${famN(d.god)}的本部擴建了：${nm}。戈布紐眷族的工匠忙了一整天。`, 'fam', true);
      for (const o of pcMembers(d.god)) { A.log(o, 'loot', `【本部】${nm} 完工了！${Hm.d(lv + 1)}。`); if (k === 'kitchen' && o.loc && o.loc.town && o.wd.meal && /^home/.test(o.wd.meal.k) && !o.wd.meal.used) o.wd.meal = null; if (o.loc && o.loc.town) homeMeal(o); }
      return null;
    }
    case 'w_build': return rvDonate(c, m);
    case 'w_b50': return b50Donate(c, m);
    case 'w_b50ship': case 'w_b50meal': case 'w_b50fix': return b50Service(c, a);
    case 'w_esc': return escTake(c, String(m.id));
    case 'w_escq': { if (!d.esc) return null; if (!c.loc.town) return '要回到地面才能放棄。'; escQuit(c); return null; }
    case 'w_eschand': return escHand(c, String(m.id));
    case 'w_heal': case 'w_feast': return expnCmd(c, a, m);
    case 'w_job': case 'w_jobauto': case 'w_recruit': case 'w_scout': case 'w_scout10': case 'w_hire': case 'w_reject': case 'w_reject_all': case 'w_dismiss': case 'w_store':
      return famCmd(c, d, a, m, n);
    case 'w_pot': {
      const e = inTownOnly(c); if (e) return e;
      const price = d.god === 'miach' ? 28 : repOf(c, 'miach') >= 40 ? 34 : 0; if (!price) return '米亞赫的藥舖只賣給成員和熟客（聲望 40）。';
      const q = num(m.n, 1, 9999); if (c.money < q * price) return '法利不夠。';
      c.money -= q * price; A.addPot(c, q); addRep(c, 'miach', Math.min(2, q / 50));
      A.log(c, 'loot', `米亞赫藥草堂：買了 ${q} 瓶回復藥水（₣${fmt(q * price)}）。「謝謝惠顧……真的很謝謝。」`);
      return null;
    }
    case 'w_hipot': {
      const e = inTownOnly(c); if (e) return e;
      const price = hipotPrice(c);
      const q = num(m.n, 1, 10); if (d.hipot + q > 10) return '最多帶 10 瓶。'; if (c.money < q * price) return '法利不夠。';
      c.money -= q * price; d.hipot += q; addRep(c, 'dian', q * .5);
      A.log(c, 'loot', `迪安凱特治療院：買了 ${q} 瓶高等回復藥（₣${fmt(q * price)}）。「歡迎再來——最好是受了重傷再來。」`);
      return null;
    }
    case 'w_meal': {
      const e = inTownOnly(c); if (e) return e;
      const k = String(m.k), M = Object.hasOwn(WD.MEALS, k) ? WD.MEALS[k] : null; if (!M || M.gift) return '沒有這道菜。';
      if (M.fam && d.god !== M.fam) return `只有${famN(M.fam)}的成員才吃得到。`;
      if (c.money < M.cost) return '法利不夠。';
      c.money -= M.cost; d.meal = { k, used: false };
      A.log(c, 'loot', `你吃了${M.n}（₣${M.cost}）。下一趟下地城：${M.d}。`);
      return null;
    }
    case 'w_forge': {
      const e = inTownOnly(c); if (e) return e;
      const src = m.src === 'goib' ? 'goibniu' : 'hephaestus', slot = String(m.slot);
      if (!I.SLOTS.includes(slot)) return '沒有這個部位。';
      const mem = d.god === src, rp = repOf(c, src);
      const k = mem ? 1 : src === 'hephaestus' ? (rp >= 50 ? 2 : 0) : (rp >= 30 ? 1.5 : 0);
      if (!k) return src === 'hephaestus' ? '赫菲斯托斯眷族只替成員和聲望 50 以上的人打造。' : '戈布紐眷族只替成員和聲望 30 以上的人打造。';
      if ((c.inv || []).length >= 100) return '背包滿了。';
      const band = I.bandOf(c.maxFloor || 1), disc = 1 - [0, 0, .1, .2][homeLv(c, 'forge')];
      const deepScale = band > 10 ? Math.pow(1.22, band - 10) : 1; // 修復 B30+ 只要 ₣8 萬刷 35 帶裝備的經濟脫鉤
      const cost = Math.round((src === 'hephaestus' ? 3000 : 1200) * band * deepScale * k * disc);
      if (c.money < cost) return `要 ₣${fmt(cost)}。`;
      c.money -= cost;
      let it = null;
      it = I.makeItem(A.R, { slot, sub: slot === 'weapon' ? (c.wt || 'dagger') : undefined, band, q: src === 'hephaestus' ? (rnd() < .08 ? 'named' : 'rare') : 'fine', f: 0 }); // 8% 打出金色名品（神匠只能在地下城撿）
      it.d = it.d || (src === 'hephaestus' ? '赫菲斯托斯眷族的鍛冶師為你打的一件。刻著小小的鍛冶師印記。' : '戈布紐眷族的老工匠打的。樸素、耐用。');
      c.inv.push(it); c.invVer = (c.invVer || 0) + 1;
      addRep(c, src, 2);
      A.log(c, 'loot q-' + it.q, `${src === 'hephaestus' ? '赫菲斯托斯' : '戈布紐'}眷族的工房交貨了：「${it.n}」（${I.QUALITY[it.q].n}，₣${fmt(cost)}）${it.q === 'named' ? '——竟然是名品！' : ''}`);
      if (it.q === 'named') addNews(`赫菲斯托斯眷族替 ${c.name} 打出了名品「${it.n}」！`, 'fam', true);
      return null;
    }
    case 'w_bclaim': {
      const e = inTownOnly(c); if (e) return e;
      const b = W.bounties.find((x) => x.id === m.id); if (!b || b.done) return '這個懸賞已經結束了。';
      if (b.kind !== 'mat') return '這個懸賞完成時會自動領。';
      const have = (c.mats || {})[b.m] || 0; if (have < b.n) return `「${b.m}」不夠（${have}/${b.n}）。`;
      c.mats[b.m] -= b.n; if (!c.mats[b.m]) delete c.mats[b.m];
      const v = bountyDone(c, b); c.money += v;
      A.log(c, 'loot q-named', `【懸賞】交出「${b.m}」×${b.n}，拿到 ₣${fmt(v)}。`);
      return null;
    }
    case 'w_bet': {
      const w = W.wars.find((x) => x.id === m.war && ((!x.pc && x.phase === 'bet') || (x.pvp && (x.phase === 'ask' || x.phase === 'prep')))); if (!w) return '這場戰爭遊戲不能下注了。';
      if (d.bets.some((x) => x.w === w.id)) return '你已經下注過了。';
      const side = m.side === 'b' ? 'b' : 'a', v = num(m.n, 0, 10000);
      if (v < 100) return '至少押 ₣100（最多 ₣10,000）。'; if (c.money < v) return '法利不夠。';
      if (d.god && (w.a === d.god || w.b === d.god) && w[side] !== d.god) return '不能押自己眷族輸。';
      c.money -= v; d.bets.push({ w: w.id, side, n: v, odds: w.odds[side] });
      A.log(c, 'loot', `你在${famN(w[side])}身上押了 ₣${fmt(v)}（賠率 ${w.odds[side]}）。`);
      return null;
    }
    case 'w_war': {
      const w = W.wars.find((x) => x.pc && x.b === d.god && x.phase === 'ask'); if (!w) return '現在沒有要回應的宣戰。';
      if (m.ans === 'refuse') {
        addRep(c, w.a, -5);
        if (w.pvp) { w.score = { a: { n: 0, by: '不戰而勝', at: W.sec }, b: null }; w.prize = Math.round(w.prize / 2); pvpEnd(w); return null; }
        pcWarEnd(w, false, c, '拒絕了戰爭遊戲，支付賠款');
        return null;
      }
      w.phase = 'prep'; w.until = W.sec + DAY / 2;
      addNews(`${famN(w.b)}接受了${godN(w.a)}的戰爭遊戲！半天後在城外的鬥技場開戰。`, 'war', true);
      warAcceptNotify(w, c.name);
      return null;
    }
    case 'w_pvp': return pvpDeclare(c, String(m.k));
    case 'w_nwgo': return nwGo(c);
    case 'w_nwsign': return nwSign(c);
    case 'w_wargo': { const e = inTownOnly(c); if (e) return e; return warGo(c); }
    case 'w_warsend': return warSend(c);
    case 'w_warsign': return warSign(c);
    case 'w_philia': {
      if (!W.philia || W.philia.st !== 'on') return '現在沒有怪物在街上。';
      const err = enterSpecial(c, 'philia'); if (err) return err;
      A.log(c, 'danger ev', '【怪物祭】你衝上東大街。攤販的帳篷倒了一地，觀眾在尖叫——怪物就在前面！');
      return null;
    }
    case 'w_whim': return whimBuy(c, String(m.k));
    case 'w_pexp': { // 12-09：不能自己組團——交給指揮官；眷族裡沒有能帶隊的人時，才自己組（也算今天自己請的那一次）
      const g_ = wdOf(c).god; if (g_ && CMD().commander(g_)) return '遠征交給指揮官安排：在遠征頁找他商量。';
      const CXm = require('./cmdexp'), e0 = CXm.useTurn(c, true); if (e0) return e0;
      const e = pexpStart(c, m.to, m.sup, m.corps, m.kit); if (!e) CXm.useTurn(c); return e; }
    case 'w_pexpok': {
      const d = wdOf(c), R = d.pexpRes;
      if (R && R.ok) A.log(c, 'sys', R.to >= 37
        ? `【遠征】公會大門外的風還帶著深處的潮氣。有人朝你點頭：「B${R.to}……回來了。」`
        : '【遠征】補給車的輪痕還留在公會門口。職員合上名冊：「遠征回來的人，先去休息。」');
      else if (R && !R.ok) A.log(c, 'sys', '【遠征】公會的燈還亮著。職員把半截地圖收進抽屜，沒有多說什麼。');
      d.pexpRes = null; d.ver++; return null;
    }
    case 'w_pexpgo': return pexpGo(c);
    case 'w_alfiaok': d.alfiaScene = null; d.ver++; require('./alfia').flushNews(); return null;
    case 'w_pexpj': { const CXm = require('./cmdexp'), e0 = CXm.useTurn(c, true); if (e0) return e0; const e = pexpJoin(c, m.id, m.sup); if (!e) CXm.useTurn(c); return e; } // 加入朋友的遠征也算今天的一次
    case 'w_pexpq': { const r = pexpRoot(c); if (!r) return '沒有遠征。'; if (!c.loc.town) return '要在地面才能離開遠征。'; if (r.L === c) pexpEnd(c, false, `${c.name} 解散了隊伍。`, null, true); else pexpLeave(c, '你自己決定退出。'); return null; }
    case 'w_rumor': {
      const e = inTownOnly(c); if (e) return e;
      if (c.money < 30) return '一杯麥酒要 ₣30。';
      c.money -= 30;
      const s = rumorText(c), r = revealOne(c);
      d.rumor = { s, n: r ? r.n : null, day: clock().day }; d.ver++;
      A.log(c, 'sys npc', `【${WD.TAVERN.n}】隔壁桌的冒險者傾身湊近，隔著酒杯說道：「${s}」`);
      return null;
    }
    case 'w_treat': {
      const e = inTownOnly(c); if (e) return e;
      if (!alive(n) || n.st !== 'tav') return '對方不在酒館裡。';
      const gift = !!m.gift, cost = gift ? 600 : 80, P = WD.PERS[n.pers], key = n.id + (gift ? 'g' : 'd');
      if (d.treat[key] === clock().day) return gift ? '今天已經送過禮了。' : '今天已經請過對方喝酒了。';
      if (c.money < cost) return '法利不夠。';
      c.money -= cost; d.treat[key] = clock().day;
      for (const k of Object.keys(d.treat)) if (d.treat[k] < clock().day - 3) delete d.treat[k];
      const likes = P.like === (gift ? 'gift' : 'drink');
      addAff(c, n, (gift ? 12 : 5) * P.k * (likes ? 1.5 : 1));
      A.log(c, 'sys npc', `${gift ? '你送了一份禮給' : '你請'} ${n.n}${gift ? '' : '喝了一杯'}。「${npcLine(n, gift ? 'gift' : 'drink')}」（好感度 ${Math.round(affOf(c, n))}）`);
      return null;
    }
    case 'w_round': {
      const e = inTownOnly(c); if (e) return e;
      const guests = W.npcs.filter((x) => alive(x) && x.st === 'tav');
      if (guests.length < 2) return '店裡現在人太少了，至少要兩位以上才喊得起全場。';
      const day = clock().day;
      if (d.roundDay === day) return '今天已經請過全場了，明天再來吧。';
      const cost = Math.min(2000, guests.length * 80);
      if (c.money < cost) return `請全場需要 ₣${fmt(cost)}，法利不夠。`;
      c.money -= cost; d.roundDay = day;
      const TOAST = {
        hot: ['爽快！這杯算我記著，下回迷宮裡幫你擋刀！', '哈哈，就愛這種豪氣！敬今天還活著的每個人！'],
        cold: ['……多謝。酒溫剛好。', '難得有人請客，這杯我領了。'],
        serious: ['承蒙款待。祝彼此下趟凱旋。', '多謝這杯麥酒，明天進迷宮更有精神了。'],
        greedy: ['免費的酒喝起來特別香！敬你的大錢包！', '喔喔，這可省了一頓酒錢！乾杯！'],
        proud: ['哼，算你懂規矩。這杯我收下了。', '大手筆嘛，那我就不客氣了。'],
        gentle: ['謝謝你的心意，今晚店裡暖和多了。', '大家笑得好開心，跟你一起舉杯真好。'],
        friendly: ['乾杯！跟你待在同一間酒館就是開心！', '來來來，杯子舉高一點！今天你最帥氣！'],
        lazy: ['呼啊……不用掏錢的麥酒最解乏了。', '謝啦，喝完這杯我就去睡覺。'],
        timid: ['謝、謝謝！我酒量不太好，不過這杯一定喝完！', '哇，整間店都在歡呼……謝謝款待！'],
        cunning: ['好眼光，請這輪可比砸錢買情報划算多了。', '敬歐拉麗的未來——還有你的好手腕！'],
      };
      for (const x of guests) {
        const P = WD.PERS[x.pers] || WD.PERS.friendly;
        addAff(c, x, (4 + (P.like === 'drink' ? 2 : 0)) * P.k);
      }
      const speakers = [...guests]
        .sort((a, b) => ((b.fam === d.god ? 1 : 0) - (a.fam === d.god ? 1 : 0)) || ((b.lv || 1) - (a.lv || 1)))
        .slice(0, 3)
        .map((x) => {
          const pool = TOAST[x.pers] || TOAST.friendly;
          let text = pick(pool);
          if (x.fam === d.god && rnd() < .5) text = `不愧是我們${famN(d.god)}的人！來，這杯我先乾為敬！`;
          else if ((x.lv || 1) >= 5 && rnd() < .45) text = `好久沒喝這麼痛快了。下回深層碰面，我罩你一程。`;
          return { n: x.n, lv: x.lv, fam: famN(x.fam), text };
        });
      d.tavToast = { day, n: guests.length, cost, lines: speakers };
      d.ver++;
      A.log(c, 'loot ev', `【${WD.TAVERN.n}】你拍桌喊了一聲「這輪我請全場！」（₣${fmt(cost)}），店裡 ${guests.length} 位冒險者齊聲舉杯。`);
      if (speakers[0]) A.log(c, 'sys npc', `${speakers[0].n} 舉起木杯：「${speakers[0].text}」`);
      if (guests.length >= 5) addNews(`【酒館】醉鹿亭今晚傳出震天歡呼——${c.name} 一口氣包下了全場 ${guests.length} 人的酒錢！`, 'city');
      return null;
    }
    case 'w_chat': {
      const e = inTownOnly(c); if (e) return e;
      if (!alive(n) || n.st !== 'tav') return '對方現在不在酒館裡。';
      if (!d.met[n.id]) return '還不熟，先請對方喝一杯認識一下吧。';
      const day = clock().day;
      d.chat = d.chat || {};
      if (d.chat[n.id] === day) return '今天已經聊過近況了，明天再來吧。';
      d.chat[n.id] = day;
      for (const k of Object.keys(d.chat)) if (d.chat[k] < day - 3) delete d.chat[k];
      const P = WD.PERS[n.pers] || WD.PERS.friendly;
      addAff(c, n, 2 * P.k);
      const aff = affOf(c, n);
      const pool = [];
      try { const bm = require('./bond').memoryChatLines(c, n); if (bm && bm.length) pool.push(...bm, ...bm); } catch (_) { /* */ }
      if (n.fam === d.god) pool.push(`最近本部氣氛真不錯，有你在大家下地城安心多了。`, `下回眷族出發記得叫上我，別一個人硬扛。`);
      if ((c.maxFloor || 1) >= 50) pool.push(`聽說你已經踏進 B${c.maxFloor} 了？那裡的空氣光聽就讓人背脊發涼。`);
      if (c.rival && (c.rival.w || 0) >= 5) pool.push(`酒館裡都在傳你跟那隻黑角交手好幾回都站著回來，真怪物啊你。`);
      if (d.alias) pool.push(`『${d.alias}』這個稱號最近在公會裡很響亮呢，改天請我吃頓飯吧。`);
      if (n.lvUpDay && day - n.lvUpDay <= 3) pool.push(`剛升上 Lv.${n.lv} 還在適應身體的力道，揮起武器輕得像拿木枝一樣！`);
      if ((n.best || 1) >= 37) pool.push(`這幾天在 B${n.best} 附近巡了一圈，怪群比上週躁動，下層要多帶幾瓶藥。`);
      if (aff >= 60) pool.push(`跟你聊完感覺肩膀都鬆了。在歐拉麗能有這種交情，比撿到名匠裝還難得。`);
      const byPers = {
        hot: '昨天差點被兩隻怪夾擊，好險硬劈出一條路！下次一起下去比誰清得快！',
        cold: '迷宮裡的風向變了。你裝備的磨耗記得檢查，別大意。',
        serious: '我把最近常去的樓層魔石行情整理好了，有空交流一下情報吧。',
        greedy: '偷偷跟你說，最近深層素材喊價漲得兇，有存貨先別急著脫手。',
        proud: '今天也把狀態磨到最好了。你可別太快被我甩在後頭。',
        gentle: '看你眉頭還皺著，剛從地城回來吧？今晚什麼都別想，好好吃頓熱飯。',
        friendly: '這家的燉肉今天特別香！你剛才在樓層裡有遇到什麼新鮮事嗎？',
        lazy: '呼……每天光想到要爬回 B1 就腿軟，真希望有人能直接把我扛回地面。',
        timid: '今天在通道轉角聽到怪叫差點逃回來……還好最後撐住了！',
        cunning: '剛才吧台那桌在聊哪個眷族快起衝突了，多聽兩句總沒壞處。',
      };
      pool.push(byPers[n.pers] || byPers.friendly);
      const text = pick(pool);
      d.tavChat = { day, id: n.id, n: n.n, lv: n.lv, fam: famN(n.fam), text };
      d.ver++;
      A.log(c, 'sys npc', `【${WD.TAVERN.n}】你在吧台邊跟 ${n.n} 聊了幾句。「${text}」`);
      return null;
    }
    case 'w_invite': {
      const e = inTownOnly(c); if (e) return e;
      if (!alive(n) || n.st === 'exp') return '找不到他。';
      if (!d.god) return '你還沒有眷族。';
      if (BIG.has(d.god)) return '大眷族的招募要經過團長，你不能自己拉人。';
      if (n.fam === d.god) return '他已經是你的家人了。';
      if (BIG.has(n.fam) || n.fam === 'thanatos') return `${n.n} 不可能離開${famN(n.fam)}。`;
      if (n.lv > 3) return '他的地位太高了，不會改宗的。';
      if (affOf(c, n) < 60) return `好感度要 60 以上（現在 ${Math.round(affOf(c, n))}）。`;
      if (npcMembers(d.god).length >= memberCap(d.god)) return `本部住不下了（成員上限 ${memberCap(d.god)}，擴建本部或客房）。`;
      if ((d.cnt.inv || 0) && d.cnt.invDay === clock().day) return '今天已經邀請過人了。';
      d.cnt.inv = 1; d.cnt.invDay = clock().day;
      if (rnd() < .4 + (affOf(c, n) - 60) / 80) {
        const old = n.fam; n.fam = d.god; n.job = 'dun'; addRep(c, old, -8);
        A.log(c, 'loot ev', `${n.n}：「${npcLine(n, 'yes')}」——${n.n} 改宗到了${famN(d.god)}！`);
        addNews(fill(pick(WD.NEWS.convert), { n: n.n, from: famN(old), to: famN(d.god), god: godN(d.god) }), 'fam', true);
      } else { addAff(c, n, -3); A.log(c, 'sys npc', `${n.n}：「${npcLine(n, 'no')}」`); }
      return null;
    }
    case 'w_date': {
      if (!alive(n) || n.st === 'exp' || n.st === 'hurt') return '他現在沒空。';
      if (affOf(c, n) < 30) return `好感度要 30 以上（現在 ${Math.round(affOf(c, n))}）。`;
      d.date = { id: n.id, day: clock().day }; d.ver++;
      // 約好就編進隊伍——以前只記約定、要自己去「編組」，很多人以為約了沒生效
      const ids = ((c.party && c.party.ids) || []).map(String);
      if (ids.includes(n.id)) {
        A.log(c, 'sys npc', `你跟 ${n.n} 約好下次一起下地城——他已經在隊伍名單裡了。「到時候見！」`);
        return null;
      }
      const why = partyWhy(c, n);
      if (why) {
        A.log(c, 'sys npc', `你跟 ${n.n} 約好下次一起下地城。「好啊！」（現在不能編隊：${why}——下去後會在地城會合，一起打一陣子）`);
        return null;
      }
      const PD = require('./partydata');
      if (ids.length >= PD.PARTY_MAX) {
        A.log(c, 'sys npc', `你跟 ${n.n} 約好下次一起下地城。「好啊！」（隊伍已滿 ${PD.PARTY_MAX} 人——可先在編組換人，或下去後在地城會合一起打）`);
        return null;
      }
      const err = require('./party').setParty(c, [...ids, n.id]);
      if (err) {
        A.log(c, 'sys npc', `你跟 ${n.n} 約好下次一起下地城。「好啊，到時候見！」（${err}——下去後會在地城會合）`);
        return null;
      }
      A.log(c, 'sys npc', `你跟 ${n.n} 約好了，已編進隊伍。下次出發會一起下地城。「走吧！」`);
      return null;
    }
    case 'w_carry': {
      const e = inTownOnly(c); if (e) return e;
      const k = String(m.k), G = WD.XENOS_GIFT[k]; if (!G) return '沒有這種禮物。';
      const cr = carryOf(c), n = (cr[k] || 0);
      if (n >= 3) return `「${G.n}」最多帶 3 份。`;
      if (c.money < G.cost) return '法利不夠。';
      c.money -= G.cost; cr[k] = n + 1; d.ver++;
      A.log(c, 'loot', `你買了${G.n}（₣${G.cost}）。帶進地城，也許能跟深處的「朋友」換東西。`);
      return null;
    }
    case 'w_offer': return answerOffer(c, !!m.yes, ['spare', 'help', 'kill', 'trade', 'shelter', 'move', 'refuse', 'catch'].includes(m.ch) ? m.ch : null);
    case 'w_report': {
      const e = inTownOnly(c); if (e) return e;
      const p = d.passed.find((x) => x.id === m.id); if (!p) return '沒有可以檢舉的事。';
      d.passed = d.passed.filter((x) => x !== p);
      if (clock().day - p.day > 2) return '太久以前的事了，公會不受理。';
      if (!alive(n)) return '他已經不在了。';
      const v = 300 * Math.max(1, p.f); c.money += v; n.money = Math.max(0, n.money - v * 2);
      addRep(c, n.fam, -5); addGuild(c, 2); addAff(c, n, -10);
      addNews(`公會對${famN(n.fam)}的 ${n.n} 處以罰款：在 B${p.f} 把怪物引到其他冒險者身上。`, 'guild');
      A.log(c, 'loot', `公會受理了你的檢舉。${n.n} 被罰款，你拿到賠償 ₣${fmt(v)}。`);
      return null;
    }
    case 'w_exp': {
      const e = inTownOnly(c); if (e) return e;
      const ex = d.god && W.exp[d.god]; if (!ex || ex.st !== 'gather') return '你的眷族現在沒有在募集遠征的後援。';
      if ((c.lv || 1) < 2) return '遠征的後援要 Lv.2 以上。';
      if (d.exp === ex.id) return '你已經登記了。';
      if (c.potions + (c.potStash || 0) < 10) return '要出 10 瓶藥水當補給。';
      { const fromS = Math.min(10, c.potStash || 0); c.potStash = (c.potStash || 0) - fromS; c.potions -= 10 - fromS; } d.exp = ex.id; ex.sup.push(c.id);
      A.log(c, 'sys ev', `你把 10 瓶藥水交給遠征隊。「辛苦了！回來分你一份！」`);
      return null;
    }
    case 'w_seen': if (m.k === 'title') d.titleNew = null; if (m.k === 'inbox') d.inbox = []; return null;
  }
  return '不知道要做什麼。';
}
// 眷族的管理：指派工作、招募、送走、領倉庫
// V4 其他開銷（使用者 12-08）：都是自己決定要不要花的，先扣眷族資金、不夠再從自己。
// 治療院：受傷的家人馬上康復（₣ 照等級和還要躺多久）；宴會：每 7 個世界日一次，全家對你的好感 +6（₣ 照人數）。
const EXPN = { healK: 400, feastPer: 3000, feastMin: 10000, feastAff: 6, feastCd: 7 };
const healCost = (n) => {
  let v = Math.round(EXPN.healK * (n.lv || 1) * Math.max(1, n.rest || 1) / 100) * 100;
  if (weekTheme(clock().day).k === 'rest') v = Math.max(100, Math.round(v * .85 / 100) * 100); // 休養日八五折
  return v;
};
const feastCost = (g) => Math.max(EXPN.feastMin, EXPN.feastPer * npcMembers(g).filter(alive).length);
const feastCdOf = () => EXPN.feastCd - (weekTheme(clock().day).k === 'rest' ? 1 : 0);
function expnCmd(c, a, m) {
  const d = wdOf(c), g = d.god; if (!g) return '你還沒有眷族。';
  if (!c.loc.town) return '要在地面。';
  if (BIG.has(g)) return '大眷族的事由團長安排。';
  const s = famState(g), { day } = clock(), fcd = feastCdOf();
  if (a === 'w_heal') {
    const L = npcMembers(g).filter((n) => alive(n) && n.st === 'hurt' && (m.id == null || String(n.id) === String(m.id)));
    if (!L.length) return '沒有受傷的家人。';
    const v = L.reduce((t, n) => t + healCost(n), 0), paid = payFam(c, v); if (!paid) return `眷族資金加上你身上的錢不夠（要 ₣${fmt(v)}）。`;
    for (const n of L) { n.st = 'town'; n.rest = 0; addAff(c, n, 2); }
    s.spent = s.spent || []; s.spent.unshift({ d: day, k: '治療院', v }); s.spent = s.spent.slice(0, 8);
    A.log(c, 'sys', `【${famN(g)}】把 ${L.map((n) => n.n).join('、')} 送去迪安凱特的治療院（₣${fmt(v)}${paid[0] ? `，眷族資金出了 ₣${fmt(paid[0])}` : ''}）${weekTheme(day).k === 'rest' ? '・休養日優惠' : ''}。傷口在藥水和治療師的手底下很快就合上了。`);
    d.ver++; W.ver++; return null;
  }
  if (a === 'w_feast') {
    if (s.feastD && day - s.feastD < fcd) return `上次宴會才過 ${day - s.feastD} 天，再等 ${fcd - (day - s.feastD)} 天。`;
    const L = npcMembers(g).filter(alive); if (!L.length) return '家裡沒有人可以請。';
    const v = feastCost(g), paid = payFam(c, v); if (!paid) return `眷族資金加上你身上的錢不夠（要 ₣${fmt(v)}）。`;
    for (const n of L) addAff(c, n, EXPN.feastAff);
    s.feastD = day; s.spent = s.spent || []; s.spent.unshift({ d: day, k: '宴會', v }); s.spent = s.spent.slice(0, 8);
    const star = pick(L), feastPool = (WD.FEAST_L && (WD.FEAST_L[star.pers] || WD.FEAST_L._)) || ['{n} 喝醉了站上桌子唱歌，大家笑到停不下來。'];
    A.log(c, 'loot ev', `【${famN(g)}】在${WD.TAVERN.n}包下了整層樓（₣${fmt(v)}${paid[0] ? `，眷族資金出了 ₣${fmt(paid[0])}` : ''}）。${fill(pick(feastPool), { n: star.n, fam: famN(g).replace('眷族', '') })}全家對你的好感 +${EXPN.feastAff}。`);
    d.ver++; W.ver++; return null;
  }
  return undefined;
}
function famCmd(c, d, a, m, n) {
  const g = d.god; if (!g) return '你還沒有眷族。';
  const s = famState(g);
  if (a === 'w_store') {
    const e = inTownOnly(c); if (e) return e;
    const L = Object.entries(s.store).filter(([, q]) => q > 0); if (!L.length) return '眷族倉庫是空的。';
    c.mats = c.mats || {}; let q = 0;
    for (const [mm, v] of L) { c.mats[mm] = (c.mats[mm] || 0) + v; q += v; }
    s.store = {};
    A.log(c, 'loot', `你把眷族倉庫的 ${q} 個素材搬回自己的倉庫（${L.slice(0, 4).map(([mm, v]) => `${mm}×${v}`).join('、')}${L.length > 4 ? '…' : ''}）。`);
    return null;
  }
  if (BIG.has(g)) return '大眷族的事由團長安排，你插不上手。';
  if (a === 'w_recruit') {
    if (s.rec) return '招募告示已經貼出去了，等人來應徵吧。';
    if (npcMembers(g).length >= memberCap(g)) return `本部住不下了（上限 ${memberCap(g)} 人）。先擴建本部或客房。`;
    const cost = recruitCost(g), fromFund = Math.min(s.fund, cost), fromMe = cost - fromFund;
    if (c.money < fromMe) return `招募告示要 ₣${fmt(cost)}（眷族資金 ₣${fmt(s.fund)} 不夠，差額 ₣${fmt(fromMe)} 要自己出）。`;
    s.fund -= fromFund; c.money -= fromMe;
    s.rec = { at: W.sec + HOUR * (4 + Math.floor(rnd() * 8)), q: 2 + (rankIdx(s.pts, g) >= 3 ? 1 : 0) + (hasMs(s, 10) ? 1 : 0) + (rnd() < .3 ? 1 : 0), by: c.name };
    A.log(c, 'sys', `你在公會的布告欄貼了${famN(g)}的招募告示（₣${fmt(cost)}${fromMe ? `，其中 ₣${fmt(fromMe)} 是你自己出的` : ''}）。幾個小時內應該會有人來。`);
    return null;
  }
  if (a === 'w_scout' || a === 'w_scout10') {
    const T = SCOUT[String(m.k)]; if (!T) return '沒有這種找人的門路。';
    const times = a === 'w_scout10' ? 10 : 1;
    const cap = memberCap(g);
    if (npcMembers(g).length + s.apps.length >= cap) return `本部住不下了（上限 ${cap} 人，應徵的人也算）。先擴建本部，或婉拒幾個應徵的人。`;
    const fromFund0 = Math.min(s.fund, T.cost), fromMe0 = T.cost - fromFund0;
    if (c.money < fromMe0) return `${T.n}要 ₣${fmt(T.cost)}（眷族資金 ₣${fmt(s.fund)} 不夠，差額 ₣${fmt(fromMe0)} 要自己出）。`;
    const P = (c.wd.scoutP = c.wd.scoutP || {});
    const needHeal = npcMembers(g).filter((n) => n.role === 'heal').length < Math.max(1, Math.ceil(npcMembers(g).length / 6));
    const found = []; let spent = 0; let stop = '';
    for (let i = 0; i < times; i++) {
      if (npcMembers(g).length + s.apps.length >= cap) { stop = 'full'; break; }
      const fromFund = Math.min(s.fund, T.cost), fromMe = T.cost - fromFund;
      if (c.money < fromMe) { stop = 'money'; break; }
      s.fund -= fromFund; c.money -= fromMe; spent += T.cost;
      P[m.k] = (P[m.k] || 0) + 1;
      let lv = 1; { const E = Object.entries(T.w), tot = E.reduce((x, [, w]) => x + w, 0); let q = rnd() * tot; for (const [l, w] of E) { if ((q -= w) < 0) { lv = +l; break; } } }
      if (T.pity && lv < 4 && P[m.k] >= T.pity) lv = 4;
      if (lv >= 4) P[m.k] = 0;
      const ap = makeScouted(g, lv, needHeal, String(m.k)); s.apps.push(ap); found.push(ap);
      if (lv >= 4) addNews(`有人看到 Lv.${lv} 的${ap.alias ? `「${ap.alias}」` : ''}${ap.n} 出入${famN(g)}的本部。`, 'fam', true);
    }
    if (!found.length) return stop === 'money'
      ? `${T.n}要 ₣${fmt(T.cost)}（眷族資金 ₣${fmt(s.fund)} 不夠，差額 ₣${fmt(T.cost - Math.min(s.fund, T.cost))} 要自己出）。`
      : `本部住不下了（上限 ${cap} 人，應徵的人也算）。先擴建本部，或婉拒幾個應徵的人。`;
    if (times === 1) {
      const ap = found[0], lv = ap.lv, star = '★'.repeat(lv);
      A.log(c, lv >= 3 ? 'loot q-named' : lv >= 2 ? 'loot q-rare' : 'loot ev', `【${T.n}】${star} ${ap.alias ? `「${ap.alias}」` : ''}${ap.n}（Lv.${lv}・${WD.WEAPN[ap.wt]}・${WD.ROLEN[ap.role]}）想見你一面。「${ap.intro}」${needHeal && ap.role === 'heal' ? '（剛好缺治療）' : ''}`);
      return null;
    }
    const byLv = {}; for (const ap of found) byLv[ap.lv] = (byLv[ap.lv] || 0) + 1;
    const odds = Object.keys(byLv).sort((a, b) => +a - +b).map((l) => `Lv.${l}×${byLv[l]}`).join('・');
    const hi = found.filter((ap) => ap.lv >= 3).map((ap) => `${'★'.repeat(ap.lv)}${ap.alias ? `「${ap.alias}」` : ''}${ap.n}`).slice(0, 4);
    const why = stop === 'money' ? `錢只夠找 ${found.length} 次` : stop === 'full' ? `本部住滿，只找了 ${found.length} 次` : `找了 ${found.length} 次`;
    const tag = found.some((ap) => ap.lv >= 4) ? 'loot q-named' : found.some((ap) => ap.lv >= 3) ? 'loot q-rare' : 'loot ev';
    A.log(c, tag, `【${T.n}】${why}（共 ₣${fmt(spent)}）：${odds}${hi.length ? `。較強的：${hi.join('、')}${found.filter((ap) => ap.lv >= 3).length > hi.length ? '…' : ''}` : ''}。`);
    return null;
  }
  if (a === 'w_reject_all') {
    if (!s.apps.length) return '現在沒有人在應徵。';
    const n = s.apps.length, names = s.apps.slice(0, 3).map((x) => x.n);
    s.apps = [];
    A.log(c, 'sys', `你一次婉拒了 ${n} 位應徵者（${names.join('、')}${n > 3 ? '…' : ''}）。「……我知道了。」`);
    return null;
  }
  if (a === 'w_hire' || a === 'w_reject') {
    const ap = s.apps.find((x) => x.id === String(m.id)); if (!ap) return '這個人已經走了。';
    s.apps = s.apps.filter((x) => x !== ap);
    if (a === 'w_reject') { A.log(c, 'sys', `你婉拒了 ${ap.n}。「……我知道了。謝謝你肯見我。」`); return null; }
    if (npcMembers(g).length >= memberCap(g)) { s.apps.push(ap); return `本部住不下了（上限 ${memberCap(g)} 人）。`; }
    const nn = hire(c, g, ap);
    A.log(c, 'loot ev', `${nn.n}（Lv.${nn.lv}・${WD.WEAPN[nn.wt]}・${WD.ROLEN[nn.role]}）加入了${famN(g)}！「${nn.intro}」`);
    for (const o of pcMembers(g)) if (o !== c) A.log(o, 'loot', `${c.name} 收了新的家人：${nn.n}。`);
    return null;
  }
  if (a === 'w_jobauto') {
    const ms = npcMembers(g).filter((x) => x.st !== 'exp');
    if (!ms.length) return '還沒有家人可以安排。';
    const plan = autoJobs(g, ms);
    for (const x of ms) { const j = plan[x.id] || 'dun'; if (x.job !== j && ['work', 'guard', 'train'].includes(x.st)) x.st = 'town'; x.job = j; }
    const cnt = {}; for (const x of ms) cnt[x.job] = (cnt[x.job] || 0) + 1;
    A.log(c, 'sys npc', `${godN(g)}拿起名冊想了一下：「${Object.entries(cnt).map(([k, v]) => `${WD.JOBS[k].n} ${v} 人`).join('、')}——這樣分怎麼樣？」`);
    return null;
  }
  if (!n || !isMember(n, g)) return '他不是你的家人。';
  if (a === 'w_job') {
    const j = String(m.job); if (!WD.JOBS[j]) return '沒有這種工作。';
    if (j === 'train' && !s.home.training) return '要先蓋訓練場才能特訓。';
    if (n.job === j) return null;
    n.job = j;
    if (['work', 'guard', 'train'].includes(n.st)) n.st = 'town';
    const say = (WD.PERS[n.pers] && WD.PERS[n.pers].L && WD.PERS[n.pers].L['job_' + j] && npcLine(n, 'job_' + j))
      || (WD.JOB_SAY && WD.JOB_SAY[j] && pick(WD.JOB_SAY[j]))
      || '……知道了。';
    A.log(c, 'sys npc', `${n.n}：「${say}」（${WD.JOBS[j].n}）`);
    return null;
  }
  if (a === 'w_dismiss') {
    const e = inTownOnly(c); if (e) return e;
    if (inParty(n.id)) return '他正跟你在隊伍裡。先讓他離隊。';
    const to = pick(WD.START_FAMS.filter((k) => k !== g));
    n.fam = to; n.job = 'dun'; addAff(c, n, -20);
    A.log(c, 'sys npc', `你跟 ${n.n} 談了很久。他收拾行李，改宗到了${famN(to)}。「……保重。」`);
    addNews(`${n.n} 離開了${famN(g)}，改宗到${famN(to)}。`, 'fam');
    return null;
  }
  return '不知道要做什麼。';
}
// 「交給主神安排」：前衛裡最強的守家（人多才需要），溫柔膽小的採集，懶散友善的打工，其他人去狩獵
function autoJobs(g, ms) {
  const s = famState(g), plan = {}, L = [...ms].sort((a, b) => b.lv - a.lv), N = ms.length;
  const nG = N >= 3 ? Math.min(3, 1 + Math.floor(N / 10)) : 0;
  for (const x of L.filter((y) => y.role === 'front').slice(0, nG)) plan[x.id] = 'guard';
  // 各種工作有名額，剩下的人去狩獵（狩獵才會升級、交最多錢）
  const quota = { gather: Math.round(N / 6), work: Math.round(N / 8), train: s.home.training ? Math.floor(N / 8) : 0 };
  const want = (x) => x.role === 'heal' || ['gentle', 'timid'].includes(x.pers) ? 'gather'
    : ['lazy', 'friendly', 'greedy'].includes(x.pers) && x.lv <= 1 ? 'work'
    : x.lv <= 1 && ['serious', 'hot'].includes(x.pers) ? 'train' : 'dun';
  for (const x of [...L].reverse()) {
    if (plan[x.id]) continue;
    const w = want(x);
    if (w !== 'dun' && quota[w] > 0) { quota[w]--; plan[x.id] = w; } else plan[x.id] = 'dun';
  }
  return plan;
}
function joinFam(c, k, first) {
  const d = wdOf(c), old = d.god, F = WD.FAMS[k];
  // 主神之間的關係會影響你在其他眷族眼中的印象
  for (const [o, rv] of Object.entries(F.rel || {})) d.rep[o] = r1(clamp((d.rep[o] || 0) + rv * .25 - (old ? ((WD.FAMS[old].rel || {})[o] || 0) * .25 : 0), -100, 100));
  d.god = k; d.rep[k] = Math.max(d.rep[k] || 0, 20); d.trial[k] = false; d.exp = null; d.ver++;
  famPts(k, 20);
  const hi = F.hi || pick(F.lines);
  A.log(c, 'feat', `✦ ${F.god}：「${hi}」——你成為了${F.n}的一員。`);
  A.log(c, 'sys', `【眷族加成：${F.perk.n}】${F.perk.d}`);
  if (first) addNews(`${c.name} 加入了${F.n}。${F.god}：「${hi}」`, 'fam', true);
}
function rumorText(c) {
  const ns = W.npcs.filter(inCity), n = pick(ns) || { n: '某人' }, fam = pick(Object.keys(WD.FAMS).filter((k) => k !== 'thanatos'));
  const ms = Object.entries(W.mkt).sort((a, b) => b[1] - a[1]);
  const hi = ms[0] ? ms[0][0] : '魔石', lo = ms[ms.length - 1] ? ms[ms.length - 1][0] : '魔石';
  const hp = hostilePairs(), pair = hp.length ? pick(hp) : ['loki', 'freya'];
  // 有資料的優先：赫爾墨斯的人看得到異常
  if (W.anom && W.anom.st === 'soon' && rnd() < .5) { const S = WD.ANOM.find((x) => x.k === W.anom.k); return `我有預感……${S.n}。${S.d}。`; }
  if (rnd() < (wdOf(c).god === 'hermes' ? .6 : .3)) { const s = ecoRumor(); if (s) return s; } // 地城的生態
  const t = pick(WD.RUMOR);
  return fill(t, { f: 3 + Math.floor(rnd() * 10), fam: famN(fam), god: godN(fam), n: n.n, a: famN(pair[0]), b: famN(pair[1]), m: t.includes('行情很差') ? lo : hi });
}
function revealOne(c) {
  const d = wdOf(c), un = W.npcs.filter((n) => alive(n) && !d.met[n.id] && n.fam !== 'thanatos');
  if (!un.length) return null;
  const n = pick(un); d.met[n.id] = 1; d.ver++;
  A.log(c, 'sys', `你記住了 ${n.n} 這個名字。`);
  return n;
}
H.on('command', (c, m) => {
  if (typeof m.a !== 'string') return undefined;
  ensure();
  // 在怪物祭會場／鬥技場時，直接去地下城：先結算
  if (m.a === 'go' && c.loc && c.loc.f === 0) { leaveSpecial(c, '離開了鬥技場'); return undefined; }
  if (!m.a.startsWith('w_')) return undefined;
  const r = cmd(c, m);
  W.ver++; wdOf(c).ver++;
  return r;
});

// ---------------- 給網頁的資料 ----------------
function lightView(c) {
  const d = wdOf(c), x = wx(c), { day, h, part } = clock();
  const v = { day, h, part, god: d.god, godN: d.god ? WD.FAMS[d.god].god : '', famN: d.god ? famN(d.god) : '', alias: d.alias, ruby: d.ruby,
    meal: d.meal ? WD.MEALS[d.meal.k].n : '', mealD: d.meal ? WD.MEALS[d.meal.k].d : '', hipot: d.hipot,
    perk: d.god && WD.FAMS[d.god].perk ? WD.FAMS[d.god].perk : null,
    packs: (W.lost || []).filter((p) => p.owner === c.id || p.by === c.id).map((p) => ({ f: p.f, zn: p.zn, v: packV(p), mine: p.owner === c.id, on: p.on, by: !!p.by, coop: !!p.coop, carrier: p.by ? ((charById(p.by) || {}).name || '') : '', left: Math.max(0, Math.round((PACK_LIFE - (W.sec - p.at)) / 60)) })) };
  if (!d.god) v.pick = Object.keys(WD.FAMS).filter((k) => WD.START_FAMS.includes(k) || !joinWhy(c, k)).map((k) => famCard(c, k));
  if (d.titleNew) v.title = d.titleNew;
  if (d.god && d.whim) { const w = d.whim; v.whim = { god: godN(d.god), line: w.line, prog: Math.min(w.n, whimProg(c)), n: w.n, done: !!w.done, left: Math.max(0, (whimWk() + 1) * 7 + 1 - day), trip: w.t === 'trip', mat: w.t === 'mat' }; }
  v.whimPts = d.whimPts || 0; v.whimT = d.whimT || []; v.whimDT = d.whimDT || []; v.whimN = d.whimN || 0;
  v.pexp = pexpView(c); { const cx = require('./cmdexp').view(c); if (cx) v.pexp.cx = cx; } // Y2 交給指揮官
  { const iv = require('./school').internView(c); if (iv) v.intern = iv; } // 學區實習（行動頁即時）
  { const sq = require('./expsquad').view(c); if (sq) v.sq = sq; } // W5 遠征小隊（即時）
  v.pexpRes = wdOf(c).pexpRes || null;
  { const al = require('./alfia').view(c); if (al) v.alfia = al; } // 阿爾霏亞的戰爭遊戲（一次性事件）
  v.sos = sosView(c);
  { const ep = ecoP(c), e = ecoKey(c) && W.eco && W.eco[ecoKey(c)]; if (e && e.lord) v.eco = '有什麼大東西在這附近進食。'; else if (ep >= 60) v.eco = '地上幾乎看不到魔石，強化種的氣息很濃。'; else if (ep >= 30) v.eco = '怪物好像變少了，岩壁上有被啃過的魔石碎片。'; }
  const w = d.god && W.wars.find((y) => y.pc && (y.b === d.god || (y.pvp && y.a === d.god)) && y.phase !== 'done');
  const foeK = w && (w.a === d.god ? w.b : w.a);
  if (w) v.war = { id: w.id, a: foeK, aN: famN(foeK), god: godN(foeK), phase: w.pvp && w.a === d.god && w.phase === 'ask' ? 'wait' : w.phase, pvp: !!w.pvp, went: !!(w.went && w.went.includes(c.id)), signed: !!(w.sign && w.sign[c.id]), ace: !w.pvp && w.b === d.god && w.phase === 'fight' && !w.fighter ? (() => { const n = famAce(w.b, w.a); return n ? `${n.n}（Lv.${n.lv}）` : null; })() : null,
    score: w.score ? { me: w.score[w.a === d.god ? 'a' : 'b'], foe: w.score[w.a === d.god ? 'b' : 'a'] } : null, rule: w.ruleN, ruleD: w.ruleD, cause: w.cause, prize: w.prize, left: Math.max(0, Math.round(w.until - W.sec)) };
  if (x.offer) {
    const n = npcById(x.offer.id), X = x.offer.k === 'xenos' ? XENOS[x.offer.xi] : null, G = x.offer.k === 'xenosG' ? XENOS_G[x.offer.i] : null;
    v.offer = { k: x.offer.k, n: X ? `${X.r}${xenD(c).t >= 3 ? X.n : ''}` : n ? n.n : (G ? '異端兒的來人' : x.offer.k === 'xenosRaid' ? '東區倉庫' : ''), p: x.offer.p, t: Math.ceil(x.offer.t), i: x.offer.i, line: G ? G.line : undefined, trade: x.offer.k === 'xenos' && xenosTradeOk(c) };
  }
  { const xd = xenD(c), XW = xenW(), raid = XW.raid && XW.raid.st === 'on';
    if (xd.met || xd.t || xd.room || raid || (XW.pend || []).length || (XW.hide && Object.keys(XW.hide).length)) {
      const tip = xd.t >= 3 ? '牠們記得你的好' : xd.t > 0 ? '見過幾面' : xd.t < 0 ? '被記恨了' : '打過交道';
      v.xenos = { tip, pend: (XW.pend || []).length, trust: XW.trust, betray: XW.betray };
      if (xd.room) v.xenos.room = { f: xd.room.f, zn: xd.room.zn, who: xd.room.who };
      const quiet = Object.keys(XW.hide || {}).filter((f) => xenosHideLeft(+f)).map(Number).sort((a, b) => a - b);
      if (quiet.length) v.xenos.quiet = quiet.slice(0, 4);
      if (raid) v.xenos.raid = { left: Math.max(0, Math.round((XW.raid.until - W.sec) / 60)), did: !!(XW.raid.help[c.id] || XW.raid.hunt[c.id]) };
    }
  }
  { const cr = carryOf(c), n = (cr.food || 0) + (cr.flower || 0) + (cr.book || 0);
    if (n) v.carry = Object.entries(WD.XENOS_GIFT).filter(([k]) => cr[k] > 0).map(([k, G]) => ({ k, n: G.n, q: cr[k] }));
  }
  if (d.god && d.whim && !d.whim.done && !c.loc.town && !c.trip) {
    v.whimCoop = chars().some((o) => o !== c && o.wd && o.wd.god === d.god && o.loc && !o.loc.town && !o.trip
      && (o.loc.f === c.loc.f || (pexpOf(c) && pexpOf(c) === pexpOf(o))));
  }
  if (c.dev && c.dev.length) { const F = require('./fun'), k = c.dev[c.dev.length - 1]; v.devLast = (F.DEV && F.DEV[k] && F.DEV[k].n) || k; }
  if (x.xesc) v.xesc = { n: XENOS[x.xesc.i].n, t: Math.ceil(x.xesc.t) };
  if (x.help) { const n = npcById(x.help.id); v.help = { n: n ? n.n : '', t: Math.ceil(x.help.t), k: x.help.k }; }
  if (x.rescue) { const n = npcById(x.rescue.id); v.rescue = { n: n ? n.n : '', t: Math.ceil(x.rescue.t) }; }
  if (x.duel) { const n = npcById(x.duel.id); v.duel = { n: n ? n.n : '' }; }
  if (x.arena) v.arena = { mode: x.arena.mode, i: x.arena.i, n: x.arena.list.length, fam: x.arena.mode === 'nat' ? WD.NATIONS[x.arena.fam].n : x.arena.ml ? (x.arena.list[Math.min(x.arena.i, x.arena.list.length - 1)] || {}).n : famN(x.arena.fam), cup: !!x.arena.cup, ml: !!x.arena.ml, mass: !!x.arena.mass };
  { tickLiveWars();
    const ww = (x.arena && x.arena.wid && W.wars.find((y) => y.id === x.arena.wid)) || (x.warWatch && W.wars.find((y) => y.id === x.warWatch));
    if (ww && ww.live && ww.live.B && !ww.live.done) {
      v.warLive = SQ().liveFrame(ww.live.B, ww.live.meId);
      v.warLive.phase = ww.live.phase; v.warLive.ruleN = ww.ruleN;
      if (x.warWatch) v.warWatch = true;
    }
  }
  { const ML = require('./melee'); ML.tickLive();
    const mf = ML.liveFrame(c);
    if (mf) { v.meleeLive = mf; if (x.mlWatch) v.mlWatch = true; }
    else if (x.mlWatch) { x.mlWatch = null; if (!x.arena && c.loc && c.loc.f === 0 && !c.trip) A.toTown(c); }
  }
  if (W.rv && W.rv.raid) { const r = W.rv.raid; v.raid = { st: r.st, near: rvNear(c) && c.loc.f >= 16, kills: rvKillsAll(r), need: RVF().raid.need, left: Math.max(0, Math.round(((r.st === 'on' ? r.until : r.at) - W.sec) / 60)) }; }
  if (d.esc) {
    const e = d.esc;
    const gCo = require('./coop').grp(c);
    const friends = (!c.loc.town && !c.trip) ? chars().filter((o) => o !== c && o.loc && !o.loc.town && !o.trip && o.loc.f === c.loc.f && !wdOf(o).esc
      && ((gCo && gCo === require('./coop').grp(o)) || (c.party && (c.party.ids || []).includes(o.id)) || (o.party && (o.party.ids || []).includes(c.id)) || (pexpOf(c) && pexpOf(c) === pexpOf(o))))
      .map((o) => ({ id: A.pubId(o), n: o.name })) : [];
    v.esc = { who: e.who, goal: e.goal, st: e.st, on: e.on, hp: Math.max(0, Math.round(e.hp)), max: e.max, t: Math.round(e.t || 0), stay: e.stay || (ESC_KIND[e.kind] && ESC_KIND[e.kind].stay) || 0, kind: e.kind, away: !!e.away, friends };
  }
  if (W.philia && W.philia.st === 'on') v.philia = { on: true, k: d.phK, left: Math.max(0, 20 - h), here: c.loc.f === 0 && c.loc.zone === 'philia' };
  if (d.god === 'hermes' && c.ev && !c.loc.town && !c.ev.cur && !c.ev.ask) v.intel = Math.max(0, Math.round(c.ev.cd));
  { const S_ = W.sch; if (S_ && S_.st === 'dock') v.schOn = { left: Math.max(0, (S_.end || 0) - clock().day), fest: !!S_.fest }; } // 學區停靠中（school.js）
  { const ac = require('./academy').lightOf(); if (ac) v.acOn = ac; } // U4 學術交流祭
  { const ml = require('./melee').light(c); if (ml) v.mlOn = ml; } // Y5 大亂戰（地面的公告）
  { const b = c.wbuff && c.wbuff.until > Date.now() ? c.wbuff : null; if (b) { const WB_ = require('./fun').WB, p_ = (x) => Math.round(x * b.m * 100); v.wb = { min: Math.ceil((b.until - Date.now()) / 60000), m: b.m, d: `裝備掉落 +${p_(WB_.s.dropK)}%、收入 +${p_(WB_.s.val)}%、移動 +${p_(WB_.s.travel)}%、藥水回復 +${p_(WB_.s.potionHeal)}%、B19 以後的探索 +${p_(WB_.explore)}%` }; } const E_ = W.wh; const N_ = W.nw; if (N_ && N_.st === 'on') v.nwOn = { kind: N_.kind, n: WD.NATIONS[N_.k].n, went: !!N_.who[c.id], signed: !!(N_.sign && N_.sign[c.id]), left: Math.max(0, Math.round((N_.at - W.sec) / 60)) }; if (E_ && E_.st === 'on') v.whOn = { left: Math.max(0, Math.round((E_.at - W.sec) / 60)), me: Math.round((E_.me || {})[c.id] || 0) }; }
  v.now = nowTip(c, v);
  return v;
}
// Z3：頂部「現在該做什麼」一句（優先序固定；進行中危機高於軟提示）
function nowTip(c, v) {
  const M = v.mlOn;
  if (M && M.can && !M.went && M.st !== 'on' && (!M.sign || (M.st === 'gather' && !M.ready)))
    return { t: M.sign ? '大亂戰：集合中，回到地面報到' : '大亂戰：還沒報名', tab: 'world' };
  const Wr = v.war;
  if (Wr && !Wr.went && !Wr.signed && (Wr.phase === 'fight' || Wr.phase === 'prep'))
    return { t: `戰爭遊戲：對 ${Wr.aN}，還沒報名`, tab: 'city', sub: 'war' };
  const PX = v.pexp;
  if (PX && PX.cx && PX.cx.call && !PX.on)
    return { t: `遠征：${(PX.cx.cm || '指揮官').replace(/（.*$/, '')}在問要不要去遠征`, tab: 'fam', fsub: 'exp' };
  if (v.offer && v.offer.k === 'xenosG')
    return { t: '地上：有人為異端兒的事來找你', tab: 'act' };
  if (v.esc) {
    const e = v.esc, low = e.max && e.hp < e.max * .35;
    return { t: `護衛中：${e.who}${e.away ? '・亂跑中' : ''}${low ? '・血低' : ''}`, tab: 'act' };
  }
  // 公會的任務辦完了、人還在地下城：提醒回公會領（排在神意進度前：神意一直都在，不然這句永遠輪不到；在地面時行動頁本來就有「領獎勵」）
  if (c.loc && !c.loc.town) { try { const Q = require('./quest'), q = Q.cur(c); if (q && Q.done(c)) return { t: `公會：「${q.n}」辦完了，回地面領報酬`, tab: 'act' }; } catch (_) { /* */ } }
  if (v.whim && !v.whim.done)
    return { t: `神意進行中（${v.whim.prog}/${v.whim.n}）${v.whimCoop ? '・家人也在一起做' : ''}`, tab: 'fam', fsub: 'home' };
  try {
    const nm = require('./named').S();
    const live = (nm.list || []).find((N) => (c.maxFloor || 1) >= N.f);
    if (live) return { t: `傳聞：特別種「${live.n}」在 B${live.f}`, tab: 'city', sub: 'bounty' };
  } catch (_) { /* */ }
  if (v.schOn) return { t: v.schOn.fest ? '學區祭進行中' : `學區停靠中（剩 ${v.schOn.left} 天）`, tab: 'city', sub: 'school' };
  // Z5 主題日：寫出今天偏什麼、實際有什麼好處
  const theme = weekTheme(clock().day);
  if (theme && themeFor(c, theme)) return { t: `今天偏${theme.n}（${theme.tip}）`, tab: theme.tab, sub: theme.sub, fsub: theme.fsub };
  return null;
}
// 這個主題日的好處，這個人現在用得到嗎？（用不到就不擠進「現在」，例如 Lv.1 看到遠征日）
function themeFor(c, th) {
  if (th.k === 'pexp') return (c.lv || 1) >= PEXP.minLv;
  if (th.k === 'esc') return (c.maxFloor || 1) >= 5;
  if (th.k === 'order') { try { return require('./smith').has(c, 'smith'); } catch (_) { return false; } }
  return true;
}
function weekTheme(day) {
  // 世界日 % 7：每種都有小幅加權（不只是標籤）
  const T = [
    { n: '護衛日', tab: 'city', sub: 'bounty', k: 'esc', tip: '委託最多 3 張' },
    { n: '鍛冶委託日', tab: 'city', sub: 'shop', k: 'order', tip: '公會鍛冶委託較勤' },
    { n: '傳聞日', tab: 'city', sub: 'bounty', k: 'named', tip: '特別種傳聞較常出現' },
    { n: '里維拉日', tab: 'city', sub: 'rv', k: 'rv', tip: '捐款進度多算一成' },
    { n: '神意日', tab: 'fam', fsub: 'home', k: 'whim', tip: '完成神意多 1 點' },
    { n: '遠征日', tab: 'fam', fsub: 'exp', k: 'pexp', tip: '補給單價九折' },
    { n: '休養日', tab: 'fam', fsub: 'fund', k: 'rest', tip: '治療院八五折・宴會可以早一天再辦' },
  ];
  return T[((day || 1) - 1) % 7];
}
function famCard(c, k) {
  const F = WD.FAMS[k], s = famState(k);
  return { k, n: F.n, god: F.god, dom: F.dom, spec: F.spec, loc: F.loc, pers: F.pers, perk: F.perk, join: F.join.d, rank: rankOf(s.pts, k), pts: Math.round(s.pts), homeT: homeTotal(s), homeN: (homeMs(s).slice(-1)[0] || {}).n || '',
    size: npcMembers(k).length + pcMembers(k).length, big: !!F.big, line: pick(F.lines),
    pcs: pcMembers(k).map((o) => ({ n: o.name, lv: o.lv || 1, on: !!o.online })) };
}
// 城裡的人看你的眼神：Lv.2 以上回到地面偶爾會碰到（半個世界日最多一次；只是文字）
function fameTown(c) {
  const d = wdOf(c), lv = Math.min(5, c.lv || 1); if (lv < 2 || !d.god) return;
  if ((d.fameAt || 0) > W.sec || rnd() > .35) return;
  d.fameAt = W.sec + DAY / 2;
  const weak = W.npcs.filter((n) => alive(n) && n.st === 'town' && n.fam !== 'thanatos' && n.lv < c.lv);
  const n = weak.length ? pick(weak) : null;
  const L = WD.FAME[lv].filter((s) => (n || !s.includes('{n}')) && (d.alias || !s.includes('{a}')));
  if (!L.length) return;
  A.log(c, 'sys ev', fill(pick(L), { a: d.alias, n: n ? `Lv.${n.lv} 的${n.n}` : '', fam: famN(d.god) }));
}
// ---------------- 歐拉麗以外的國家（N1）----------------
// 歐拉麗：所有冒險者和家人（塔納托斯除外）
function orarioPop() {
  const L = [...W.npcs.filter((n) => alive(n) && n.fam !== 'thanatos' && n.st !== 'abroad').map((n) => n.lv || 1), ...chars().filter((o) => o.wd && o.wd.god).map((o) => o.lv || 1)];
  const n = L.length, avg = n ? L.reduce((x, y) => x + y, 0) / n : 1;
  return { n, avg, hi: L.filter((x) => x >= 5).length, top: Math.max(1, ...L) };
}
const natPow = (n, avg) => Math.round(n * Math.pow(avg, 2.5));
function natW() {
  W.nat = W.nat || {};
  for (const [k, N] of Object.entries(WD.NATIONS)) if (!W.nat[k]) W.nat[k] = { pop: N.pop, avg: N.avg, rel: N.base };
  for (const k of Object.keys(WD.NATIONS)) natInit(k, W.nat[k]);
  return W.nat;
}
// ---- 國力（12-09 使用者：外國像雜魚 → 有高手、會成長、會追趕歐拉麗）----
// 國力 = 人口 × 平均等級^2.5 × k（訓練、裝備、軍隊的倍率）。k 一開始讓國力落在歐拉麗的 R 成；
// 之後每天往「歐拉麗 × R」靠（追趕），R 自己慢慢長（外國也在變強），打輸歐拉麗會更拚（R 上升）。
const NATK = { catchUp: .08, upMax: .05, dnMax: .03, rGrow: .002, rLoseWar: .03, rLoseHunt: .015, rWin: .01, poachCap: 3 };
function natInit(k, s) {
  const P = WD.NAT_POWER[k]; if (!P) return;
  if (s.R == null) s.R = P.R;
  if (s.k == null) { const O = orarioPop(), base = natPow(s.pop, s.avg) || 1; s.k = Math.max(1, P.R * natPow(O.n, O.avg) / base); }
  if (!s.el) s.el = P.el.map(([title, n, lv, wt]) => ({ title, n, lv, lv0: lv, wt }));
  if (!s.hist) s.hist = [];
}
const natPower = (k) => { const s = natW()[k]; return Math.round(natPow(s.pop, s.avg) * (s.k || 1)); };
const orPower = () => { const O = orarioPop(); return natPow(O.n, O.avg); };
// 高手的等級跟著國力：R 每比起始高 0.15，高手 +1（最多 7）
function natElites(k) {
  const s = natW()[k], P = WD.NAT_POWER[k];
  for (const e of s.el) e.lv = clamp(e.lv0 + Math.floor(Math.max(0, s.R - P.R) / .15), 1, 7);
  return s.el;
}
function natGrow() {
  const S = natW(), O = orPower();
  for (const k of Object.keys(WD.NATIONS)) {
    const s = S[k], P = WD.NAT_POWER[k]; if (!P) continue;
    s.R = clamp(s.R + NATK.rGrow * (.5 + rnd()), .2, P.Rmax);
    const cur = natPower(k), want = O * s.R, step = clamp((want / Math.max(1, cur) - 1) * NATK.catchUp, -NATK.dnMax, NATK.upMax);
    s.k = Math.max(.5, s.k * (1 + step + (rnd() - .5) * .01));
    s.hist = [...(s.hist || []), natPower(k)].slice(-6);
    const before = s.el.map((e) => e.lv).join(); natElites(k);
    const up = s.el.find((e, i) => e.lv > +before.split(',')[i]);
    if (up) addNews(`【世界】${WD.NATIONS[k].n}傳來消息：「${up.title}」${up.n} 升上了 Lv.${up.lv}。`, 'nat', up.lv >= 6);
  }
}
// 每天：人口和平均等級慢慢變、態度往基本值飄；三成機率有一件交流
function natDaily() {
  natGrow(); poachDaily(); natBuyDaily();
  const S = natW();
  for (const [k, N] of Object.entries(WD.NATIONS)) {
    const s = S[k];
    s.pop = Math.max(50, Math.round(s.pop * (1 + (rnd() - .45) * .02)));
    s.avg = r1x(clamp(s.avg + (rnd() - .4) * .01, N.avg * .8, N.avg * 1.4) * 100) / 100;
    s.rel = clamp(s.rel + (N.base - s.rel) * .05 + (rnd() - .5) * 2, -100, 100);
  }
  if (rnd() < .3) natEvent();
  natRankNews();
}
// 世界排名上新聞（12-09）：外國之間名次互換時一則；每 7 天一則排名快報
function natRanking() {
  const L = [{ k: 'orario', n: '歐拉麗', p: Math.round(orPower()) }, ...Object.keys(WD.NATIONS).map((k) => ({ k, n: WD.NATIONS[k].n, p: natPower(k) }))];
  return L.sort((a, b) => b.p - a.p);
}
function natRankNews() {
  // 名次有黏性：要比前一名多 2% 才算超過（國力差不多的兩國不會天天換來換去）
  const P = {}; for (const x of natRanking()) P[x.k] = x;
  const now = (W.natRank || natRanking().map((x) => x.k)).filter((k) => P[k]), day = clock().day;
  for (const k of Object.keys(P)) if (!now.includes(k)) now.push(k);
  for (let moved = true, guard = 0; moved && guard++ < 20;) {
    moved = false;
    for (let i = now.length - 1; i > 0; i--) {
      const lo = P[now[i]], hi = P[now[i - 1]];
      if (lo.p > hi.p * 1.02) {
        [now[i - 1], now[i]] = [now[i], now[i - 1]]; moved = true;
        if (lo.k !== 'orario') addNews(`【世界】${lo.n}的國力超過了${hi.n}，升上世界第 ${i}。${i === 2 ? '酒館裡有人說：「再這樣下去，歐拉麗也不能高枕無憂了。」' : ''}`, 'nat', i <= 2);
      }
    }
  }
  const R = now.map((k) => P[k]);
  W.natRank = now;
  if (!W.natRankDay || day - W.natRankDay >= 7) {
    W.natRankDay = day;
    const top = R.find((x) => x.k === 'orario').p;
    addNews(`【世界排名】${R.map((x, i) => `${i + 1}. ${x.n}${x.k === 'orario' ? '' : `（歐拉麗的 ${Math.round(x.p / top * 100)}%）`}`).join('　')}`, 'nat');
  }
}
function natEvent(force) {
  const S = natW(), ks = Object.keys(WD.NATIONS), k = force && force.k || pick(ks), N = WD.NATIONS[k], s = S[k];
  const w = { envoy: .25, trade: N.trade, duel: N.duel, friction: N.aggr }, tot = Object.values(w).reduce((a, b) => a + b, 0);
  let r = rnd() * tot, t = force && force.t || 'envoy';
  if (!(force && force.t)) for (const [kk, v] of Object.entries(w)) { r -= v; if (r <= 0) { t = kk; break; } }
  const big = pick([...BIG].filter((f) => f !== 'freya' || rnd() < .5)) || 'loki';
  const L_ = N.lines[t], txt = fill(Array.isArray(L_) ? pick(L_) : L_, { fam: famN(big) });
  if (t === 'envoy') s.rel += 5;
  else if (t === 'trade') { s.rel += 3; const mats = Object.keys(W.mkt).filter(() => rnd() < .08).slice(0, 4); if (mats.length) { const up = rnd() < .5; marketShock(mats, up ? .15 : -.15, `${N.n}的商隊${up ? '來收貨' : '運來了大批貨'}`, up); } }
  else if (t === 'duel') { s.rel += 2; famPts(big, 80); }
  else s.rel -= 6;
  s.rel = clamp(Math.round(s.rel), -100, 100); s.last = { t, d: clock().day };
  addNews(`【世界】${txt}`, 'nat', t === 'friction' || t === 'duel');
}
// ---- 挖角（12-09）：外國看上歐拉麗的 Lv.3 以上冒險者，請去當教官／客將一陣子（15–30 天），回來時帶著外國的經驗 ----
// 只挖沒有真人玩家的眷族（玩家的家人不會被挖走）；同時最多 3 人在外；被挖的國家國力 +2%
// 外國的高手也會下歐拉麗的地下城獵特別種（12-09）：約三成的特別種會被盯上；等級夠才下得去（Lv × 9 層）
function natHunter(f) {
  if (rnd() > .3) return null;
  const C = [];
  for (const k of Object.keys(WD.NATIONS)) for (const e of natElites(k)) if (e.lv * 9 >= f) C.push({ k, e });
  if (!C.length) return null;
  const x = pick(C); return { k: x.k, nat: WD.NATIONS[x.k].n, n: x.e.n, title: x.e.title, lv: x.e.lv };
}
function poachDaily() {
  const S = natW(), out = W.npcs.filter((n) => n.st === 'abroad');
  for (const n of out) if (clock().day >= n.abroad.back) poachBack(n);
  if (out.length >= NATK.poachCap) return;
  for (const k of Object.keys(WD.NATIONS)) {
    const P = WD.NAT_POWER[k]; if (!P || rnd() > P.poach * .12) continue;
    const L = W.npcs.filter((n) => alive(n) && n.st === 'town' && n.lv >= 3 && n.fam !== 'thanatos' && !pcMembers(n.fam).length && !inParty(n.id));
    if (!L.length) return;
    const n = pick(L), days = 15 + Math.floor(rnd() * 16);
    n.st = 'abroad'; n.abroad = { k, back: clock().day + days, from: clock().day };
    S[k].k *= 1.02;
    addNews(`【世界】${WD.NATIONS[k].n}挖角：${famN(n.fam)}的 ${n.n}（Lv.${n.lv}）答應去當${k === 'altena' ? '客座講師' : k === 'kaios' ? '商隊的護衛長' : '教官'}，大約 ${days} 天後回來。`, 'nat');
    for (const c of chars()) if (affOf(c, n) >= 30) inbox(c, `${n.n} 被${WD.NATIONS[k].n}請去了，大約 ${days} 天後才回來。「別擔心，我會回來的——說不定還會變強。」`, 'sys');
    return;
  }
}
function poachBack(n) {
  const k = n.abroad.k, natN = WD.NATIONS[k].n;
  n.st = 'town'; n.abroad = null;
  n.exc = (n.exc || 0) + Math.round((npcNeedOf(n) < Infinity ? npcNeedOf(n) : 2000) * .15); npcLevel(n);
  addNews(`${n.n}（${famN(n.fam)}）從${natN}回來了，看起來比走之前更沉穩。`, 'lvup');
  // 離開時有交情／自家會收信；回來也補 inbox（只動敘事）
  for (const c of chars()) if (affOf(c, n) >= 30 || wdOf(c).god === n.fam) {
    inbox(c, `【世界】${n.n} 從${natN}回來了。「我回來了——路上學了不少。」`, 'sys');
    c.poachEcho = { day: clock().day, n: n.n, nat: natN, mine: wdOf(c).god === n.fam }; // 回地面再結一句
    if (c.loc && c.loc.town) poachEcho(c);
  }
}
// 挖角歸來後第一次回地面：港口／本部一句（只敘事；偉業已在 poachBack 算完）
function poachEcho(c) {
  const e = c.poachEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.poachEcho = null; return; }
  c.poachEcho = null;
  A.log(c, 'sys', e.mine
    ? `【世界】本部走廊多了一個剛卸下行裝的人——${e.n} 從${e.nat}回來了，看起來更沉穩。`
    : `【世界】港口有人朝你揮手：是 ${e.n}。「從${e.nat}回來了——路上學了不少。」`);
}
// ---- 外國的收購單（12-09）：商人多的國家在懸賞板貼高價收購（照市價 ×1.6）。城裡的 NPC 也會搶；沒人交就被別國的商隊買走 ----
function natBuyDaily() {
  if (W.bounties.some((b) => b.nat && !b.done)) return;
  for (const k of Object.keys(WD.NATIONS)) {
    const P = WD.NAT_POWER[k]; if (!P || rnd() > P.buy * .5) continue;
    const f = bountyFloor(), m = pick(F_MATS[f] || []); if (!m) return;
    const N = WD.NATIONS[k], b = { id: 'b' + (++W.seq), f, fam: 'guild', nat: k, who: N.n, kind: 'mat', m, n: 6 + Math.floor(rnd() * 7), prog: {}, npc: null, done: null, until: W.sec + DAY * 1.5, npcAt: W.sec + DAY * .4 };
    b.txt = `${N.n}的商人在公會貼出收購單：「${m}，有多少收多少，價錢好說。」`;
    b.goal = `交出「${m}」${b.n} 個（${N.n}收購）`;
    bountyRew(b); b.rew = Math.round(b.rew * 1.6 / 10) * 10; b.v2 = 1;
    W.bounties.push(b);
    addNews(`【世界】${N.n}的商人在公會貼出了高價收購單（${m}）。`, 'mkt');
    return;
  }
}
// ---------------- 全世界的活動：野外大討伐（N2）----------------
// 地上的怪物（很久以前從地下城跑出去的後代）在各國肆虐，各國比誰清得多。歐拉麗：公會把冒險者在地下城的擊殺也算進來（削減源頭）。
// 每 5 個世界日一次（現實約 2.5 小時），預告 6 個世界小時，打 2 個世界日（現實 1 小時）。
// lax：歐拉麗上次贏太多，下一次很多人覺得「反正會贏」懶得出城（使用者 12-09：大眷族變強後不該穩贏）；輸了大家又會出來
const WH_LAX = { big: 1.3, over: 1.1, winK: .9, loseUp: 1.1, min: .5 }; // 12-09 外國有真的國力後，懶散只是小小的拉回（原本最低 .05）
const WHT = { natK: .5, ppK: 120, heatUp: 1.2, heatDn: .85, heatMin: .7, heatMax: 1.6, famK: 1.5, famPts: [150, 80, 40], famPay: [1, .5, .25],  every: 5, ann: 6, len: 2, k: .07, orK: .6, buffH: 2, topH: 3, top: 3 };
function whW() { W.wh = W.wh || { st: 'idle', at: W.sec + DAY * 2, hist: [] }; return W.wh; }
const whPts = (f) => 1 + (f || 0) / 10; // 越深的怪越算數
function whKill(c) {
  const E_ = whW(); if (E_.st !== 'on' || !c.loc || c.loc.town || !(c.loc.f > 0)) return;
  const d = wdOf(c); if (!d.god) return;
  const v = whPts(c.loc.f); E_.me[c.id] = (E_.me[c.id] || 0) + v; E_.nm[c.id] = c.name; E_.pp = (E_.pp || 0) + v; E_.pc += v;
  E_.fm = E_.fm || {}; E_.fm[d.god] = (E_.fm[d.god] || 0) + v;
}
function whHour() {
  const E_ = whW();
  if (E_.st === 'idle' && W.sec >= E_.at) {
    E_.st = 'ann'; E_.at = W.sec + HOUR * WHT.ann; E_.echo = 0;
    addNews('【世界】各國的神明聯名發出通告：地上的怪物又多起來了。六個小時後，「野外大討伐」開始——看哪個國家清得最多。', 'nat', true);
    for (const c of chars()) if (wdOf(c).god) inbox(c, '【野外大討伐】六小時後開始。地下城裡打倒的怪，都算歐拉麗的戰果。', 'sys ev');
  } else if (E_.st === 'ann' && W.sec >= E_.at) {
    E_.st = 'on'; E_.at = W.sec + DAY * WHT.len; E_.id = (E_.id || 0) + 1; E_.fm = {}; E_.me = {}; E_.nm = {}; E_.pc = 0; E_.echo = 0;
    E_.sc = { orario: 0 }; E_.focus = {}; E_.pp = 0;
    for (const k of Object.keys(WD.NATIONS)) { E_.sc[k] = 0; E_.focus[k] = .7 + rnd() * .8; }
    E_.focus.orario = .9 + rnd() * .2;
    addNews(E_.lax < .8 ? '【世界】野外大討伐開始了！各國都出動了——歐拉麗這邊倒是冷清：上次贏得太輕鬆，不少眷族說「反正會贏」，留在城裡沒出門。' : '【世界】野外大討伐開始了！各國的冒險者和士兵都出動了。', 'nat', true);
    whOnNotify(E_);
    whAccum(E_); // 開打當下就先算第一個小時（以前要等一個世界小時，各國一開始都是 0，看起來像壞掉）
  } else if (E_.st === 'on') {
    whAccum(E_);
    if (W.sec >= E_.at) whEnd(E_);
  }
}
// 每個世界小時：歐拉麗的基本盤、NPC 冒險者、各國
function whAccum(E_) {
  const S = natW(), O = orarioPop();
  const inc = natPow(O.n, O.avg) * WHT.k * WHT.orK * E_.focus.orario * (E_.lax || 1) * (.75 + rnd() * .5);
  E_.sc.orario += inc; whFamShare(E_, inc);
  whNpcs(E_);
  for (const k of Object.keys(WD.NATIONS)) E_.sc[k] += natPower(k) * WHT.k * WHT.natK * E_.focus[k] * (E_.heat || 1) * (.75 + rnd() * .5);
}
// NPC 冒險者的個人戰果（不只玩家在刷）：在地城裡的人每個世界小時依等級、所在樓層估擊殺數（越強越深越多）。
// 城裡的基本盤（E_.sc.orario、眷族的貢獻）已經算過 NPC，這裡只記個人排行和「冒險者們的戰果」
const WH_NPC_K = 2;
function whNpcs(E_) {
  for (const n of W.npcs) {
    if (!alive(n) || !['dun', 'party', 'exp'].includes(n.st) || n.fam === 'thanatos') continue;
    const f = clamp(n.f || n.best || 1, 1, D.MAX_FLOOR), v = WH_NPC_K * (n.lv || 1) * (.5 + rnd()) * whPts(f) * (E_.lax || 1);
    const id = 'npc:' + n.id; E_.me[id] = (E_.me[id] || 0) + v; E_.nm[id] = n.n; E_.pc = (E_.pc || 0) + v;
  }
}
// 眷族的貢獻：城裡的基本盤照各眷族 NPC 成員的實力分（每小時有起伏），冒險者的擊殺直接記在自己眷族上
function whFamShare(E_, inc) {
  E_.fm = E_.fm || {}; const w = {};
  for (const k of Object.keys(W.fam)) { if (k === 'thanatos' || !WD.FAMS[k]) continue; let p = 0; for (const n of npcMembers(k)) p += (n.lv || 1) * (n.lv || 1); if (p > 0) w[k] = p * (.6 + rnd() * .8); }
  const tot = Object.values(w).reduce((a, b) => a + b, 0); if (!tot) return;
  for (const [k, v] of Object.entries(w)) E_.fm[k] = (E_.fm[k] || 0) + inc * WHT.famK * v / tot;
}
function whFamRank(E_) { return Object.entries(E_.fm || {}).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ k, n: famN(k), v: Math.round(v) })); }
// 冒險者的戰果照平方根算（人越多、打越久，邊際越少）；各國輸了不服氣，下一次會更拚（heat）
const whOr = (E_) => (E_.sc.orario || 0) + WHT.ppK * Math.sqrt(E_.pp || 0);
function whRank(E_) { return Object.entries({ ...E_.sc, orario: whOr(E_) }).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ k, n: k === 'orario' ? '歐拉麗' : WD.NATIONS[k].n, v: Math.round(v) })); }
function whTop(E_) { return Object.entries(E_.me || {}).sort((x, y) => y[1] - x[1]).map(([id, v]) => ({ id, n: E_.nm[id], v: Math.round(v) })); }
function whEnd(E_) {
  const R_ = whRank(E_), pos = R_.findIndex((x) => x.k === 'orario') + 1, win = pos === 1, top = whTop(E_).slice(0, WHT.top);
  E_.st = 'idle'; E_.at = W.sec + DAY * WHT.every;
  E_.heat = clamp((E_.heat || 1) * (win ? WHT.heatUp : WHT.heatDn), WHT.heatMin, WHT.heatMax);
  { const or = (R_.find((x) => x.k === 'orario') || {}).v || 0, rest = R_.filter((x) => x.k !== 'orario'), sec = rest.length ? rest[0].v : 0;
    const big = win && sec > 0 && or >= sec * WH_LAX.big;
    // 贏很多：下次出城的人照「贏了幾倍」少掉（只留夠贏的人還嫌多）；險勝少一點；輸了大家慢慢回來
    E_.lax = clamp((E_.lax || 1) * (big ? clamp(sec * WH_LAX.over / or, .6, WH_LAX.winK) : win ? WH_LAX.winK : WH_LAX.loseUp), WH_LAX.min, 1);
    E_.laxNews = big && E_.lax < .8 ? 1 : 0; }
  const FR = whFamRank(E_);
  E_.last = { id: E_.id, rank: R_, top, pos, d: clock().day, fam: FR.slice(0, 3) };
  E_.hist = [...(E_.hist || []), { d: clock().day, rank: R_.map((x) => x.k) }].slice(-10);
  const S = natW(); for (const [i, x] of R_.entries()) if (x.k !== 'orario') S[x.k].rel = clamp(S[x.k].rel + (win && i === 1 ? -3 : !win && i === 0 ? -4 : 1), -100, 100); // 被搶走第一的、贏了歐拉麗的，都會跟歐拉麗更不對盤
  for (const x of R_) if (x.k !== 'orario' && S[x.k]) S[x.k].R = clamp((S[x.k].R || .5) + (win ? NATK.rLoseHunt : x === R_[0] ? -NATK.rWin : 0), .2, (WD.NAT_POWER[x.k] || {}).Rmax || .9); // 輸給歐拉麗就更拚
  addNews(`【世界】野外大討伐結束！第一名是${R_[0].n}${win ? '——歐拉麗拿下了第一！' : `，歐拉麗第 ${pos} 名。`}${FR.length ? `眷族裡出力最多的是${FR[0].n}。` : ''}${top.length ? `冒險者裡貢獻最多的是 ${top.map((x) => x.n).join('、')}。` : ''}${win ? `各國的神明很不服氣，揚言下一次要${R_[1].n === '拉基亞王國' ? '把整個軍團都派出去' : '派出更多人'}。` : ''}`, 'nat', true);
  for (const [i, f] of FR.slice(0, 3).entries()) famPts(f.k, WHT.famPts[i]);
  for (const c of chars()) {
    const g = wdOf(c).god, i = FR.findIndex((f) => f.k === g); if (!g || i < 0) continue;
    if (i < 3) { const v = Math.round((2000 + 2000 * (c.lv || 1)) * WHT.famPay[i]); c.money += v; inbox(c, `【野外大討伐】${famN(g)}是全城出力第 ${i + 1} 名的眷族！公會送來謝禮，你分到 ₣${fmt(v)}。${godN(g)}很得意。`, 'loot ev'); }
    else if ((E_.me || {})[c.id]) inbox(c, `【野外大討伐】${famN(g)}在全城的眷族裡排第 ${i + 1} 名。`, 'sys ev');
  }
  const now = Date.now(), give = (c, m, h) => { const u = now + h * 3600e3; if (!c.wbuff || c.wbuff.until < u || c.wbuff.m < m) c.wbuff = { until: Math.max(u, (c.wbuff && c.wbuff.until) || 0), m: Math.max(m, (c.wbuff && c.wbuff.until > now && c.wbuff.m) || 0) }; };
  if (win) for (const c of chars()) if (wdOf(c).god) { give(c, 1, WHT.buffH); inbox(c, '【世界的祝福】歐拉麗在野外大討伐拿下第一！眾神的祝福降在全城冒險者身上。', 'loot ev'); }
  for (const [i, x] of top.entries()) {
    if (!win && top.length < 2) break; // 輸了的時候，只有一個人參加就不算「前幾名」
    const c = chars().find((o) => o.id === x.id); if (!c) continue;
    give(c, win ? 1.5 : 1, WHT.topH);
    inbox(c, `【世界的祝福】你是歐拉麗貢獻第 ${i + 1} 名（${fmt(x.v)}）！${win ? '更強的祝福' : '祝福'}降在你身上（現實 3 小時）。`, 'loot ev');
    if (i === 0) addGuild(c, 3);
  }
  // 落幕後回地面一句餘韻（每人每場一次；一天內）
  E_.echo = E_.id; E_.echoDay = clock().day; E_.echoWin = win; E_.echoPos = pos;
  for (const c of chars()) if (c.loc && c.loc.town) whEcho(c);
}
// 野外大討伐開打：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；戰果／報酬照舊）
function whOnNotify(E_) {
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, '【野外大討伐】開始了！地下城裡打倒的怪，都算歐拉麗的戰果。', 'sys ev');
    if (!(c.loc && c.loc.town)) c.whOnEcho = { day: clock().day, id: E_.id };
  }
}
function whOnEcho(c) {
  const e = c.whOnEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.whOnEcho = null; return; }
  c.whOnEcho = null;
  A.log(c, 'sys', '【野外大討伐】公會門口貼著各國的旗。有人喊：「開打了——地下城那頭的擊殺，都算歐拉麗！」');
}
// 野外大討伐落幕後第一次回地面：廣場／城門一句（出力過／路過兩種）
function whEcho(c) {
  const E_ = W && W.wh; if (!E_ || !E_.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day > (E_.echoDay || 0) + 1) return;
  if (c.whEchoId === E_.echo) return;
  c.whEchoId = E_.echo;
  const did = !!(E_.me && E_.me[c.id]);
  const win = !!E_.echoWin, pos = E_.echoPos || 0;
  A.log(c, 'sys', did
    ? (win ? '【野外大討伐】城門邊還堆著各國的旗。有人朝你揮手：「地下城那頭，聽說你打了不少。」' : `【野外大討伐】公會門口貼著名次——歐拉麗第 ${pos} 名。有人小聲說：「下次再拚。」`)
    : (win ? '【野外大討伐】廣場上還在談歐拉麗拿下第一。旗子收了一半，酒氣還沒散。' : `【野外大討伐】廣場上的旗收了。有人念著這次第 ${pos} 名，搖了搖頭。`));
}
function whView(c) {
  const E_ = whW(), R_ = E_.st === 'on' ? whRank(E_) : null, top = E_.st === 'on' ? whTop(E_) : [];
  const mi = top.findIndex((x) => x.id === c.id);
  const FR = E_.st === 'on' ? whFamRank(E_) : [], g = wdOf(c).god, fi = FR.findIndex((f) => f.k === g);
  return { st: E_.st, left: Math.max(0, Math.round((E_.at - W.sec) / 60)), rank: R_, top: top.slice(0, 5), me: mi >= 0 ? { pos: mi + 1, v: top[mi].v } : null, pc: Math.round(E_.pc || 0), last: E_.last || null,
    fam: FR.slice(0, 5).map((f) => ({ ...f, me: f.k === g })), myFam: fi >= 0 ? { pos: fi + 1, v: FR[fi].v, n: FR[fi].n } : null };
}
// ---------------- 外國的戰爭、切磋大會（N3）----------------
// 態度很差的國家（拉基亞最常）會向歐拉麗宣戰；態度很好的國家會辦切磋大會。
// 預告半天 → 開打一天：每個冒險者可以在地面「出陣」一次（城外的戰場／比武場，連打 5 場）。
const NW = { ourK: .4, theirK: .7, perKill: .025, gap: 5, warRel: -20, cupRel: 15, warP: .45, cupP: .35, n: 5, npcP: .006, famPts: [120, 60, 30], famPay: [1, .5, .25] };
// 出陣的對手：前面是兵（等級照「訓練過的平均」），最後一個是叫得出名字的高手（12-09）
function nwFoes(k, cup) {
  const s = natW()[k], avg = clamp(s.avg * Math.pow(s.k || 1, 1 / 2.5), 1, 5), L = [];
  const el = natElites(k).slice().sort((a, b) => b.lv - a.lv), boss = cup ? pick(el) : el[0];
  const CUP_N = ['新銳', '精銳', '猛將', '宿將'];
  for (let i = 0; i < NW.n; i++) {
    const cap = i === NW.n - 1;
    // 切磋五連：等級／名號往上抬；戰爭仍照訓練平均＋最強高手
    const lv = cap
      ? (cup ? Math.max(boss.lv, Math.min(6, Math.ceil(avg) + 2)) : boss.lv)
      : clamp(Math.round(avg + (cup ? i * 0.7 : (i >= 2 ? 1 : 0)) + (rnd() - (cup ? .3 : .5))), 1, 6);
    const n = cap ? `「${boss.title}」${boss.n}`
      : cup ? `${WD.NATIONS[k].n}的${CUP_N[Math.min(CUP_N.length - 1, i)] || '戰士'}`
        : `${WD.NATIONS[k].n}的士兵`;
    const tier = cup
      ? (cap ? 4 : clamp(1 + Math.floor(i / 2), 1, 3))
      : (cap ? 3 : 1 + (i % 2));
    L.push({ n, lv, tier, cap, mult: cup ? (1 + i * 0.08) : 1, elite: cap ? 1 : 0 });
  }
  return L;
}
function nwStart(k, kind) {
  const N = WD.NATIONS[k];
  W.nw = { id: (W.nwSeq = (W.nwSeq || 0) + 1), k, kind, st: 'ann', at: W.sec + DAY / 2, who: {}, sign: {}, foes: nwFoes(k, kind === 'cup') };
  W.nwLast = clock().day;
  if (kind === 'war') {
    addNews(`【世界】${N.n}向歐拉麗宣戰了！${N.god}的軍隊半天後會兵臨城下。公會呼籲冒險者參戰——在城外的戰場上打倒越多敵人，報酬越多。`, 'nat', true);
    for (const c of chars()) if (wdOf(c).god) inbox(c, `【開戰】${N.n}的軍隊正往歐拉麗來。半天後開戰。`, 'danger ev');
  } else {
    addNews(`【世界】${N.n}邀請歐拉麗的冒險者參加切磋大會！半天後在城外搭起比武場，打得最好的人有獎。`, 'nat', true);
    for (const c of chars()) if (wdOf(c).god) inbox(c, `【切磋大會】${N.n}的戰士們想跟歐拉麗的冒險者交手。半天後開始。`, 'sys ev');
  }
}
function nwCheck() { // 每天
  if (W.nw && W.nw.st !== 'done') return;
  if (W.nwLast && clock().day - W.nwLast < NW.gap) return;
  const S = natW(), ks = Object.keys(WD.NATIONS);
  const foe = ks.filter((k) => S[k].rel <= NW.warRel).sort((a, b) => S[a].rel - S[b].rel)[0];
  if (foe && rnd() < NW.warP) return nwStart(foe, 'war');
  const fr = ks.filter((k) => S[k].rel >= NW.cupRel && WD.NATIONS[k].duel >= .2);
  if (fr.length && rnd() < NW.cupP) return nwStart(pick(fr), 'cup');
}
function nwHour() {
  const E_ = W.nw; if (!E_ || E_.st === 'done') return;
  if (E_.st === 'on' && W.sec < E_.at) { nwNpcHour(E_); return; }
  if (W.sec < E_.at) return;
  if (E_.st === 'ann') { E_.st = 'on'; E_.at = W.sec + DAY; addNews(E_.kind === 'war' ? `【世界】${WD.NATIONS[E_.k].n}軍到了城外！冒險者們陸續出城迎戰。` : `【世界】切磋大會開始了！城外的比武場擠滿了看熱鬧的人。`, 'nat', true);
    nwOnNotify(E_);
    for (const c of chars()) if (c.loc && c.loc.town && !c.trip) nwAuto(c);
    return; }
  if (E_.st === 'on') nwEnd(E_);
}
// 城裡的 NPC 冒險者也會陸續出陣（每人一次），打倒幾個就記在自己眷族上
function nwNpcHour(E_) {
  E_.fs = E_.fs || {}; E_.npcGo = E_.npcGo || {};
  for (const n of W.npcs) {
    if (!alive(n) || n.fam === 'thanatos' || !WD.FAMS[n.fam] || E_.npcGo[n.id] || n.st === 'exp' || rnd() > NW.npcP) continue;
    E_.npcGo[n.id] = 1; let k = 0;
    for (const f of E_.foes) { if (rnd() < clamp(.5 + .22 * ((n.lv || 1) - f.lv) - (f.cap ? .15 : 0), .05, .95)) k++; else break; }
    E_.fs[n.fam] = (E_.fs[n.fam] || 0) + k;
  }
}
function nwFamRank(E_) { return Object.entries(E_.fs || {}).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ k, n: famN(k), v })); }
function nwGo(c) {
  const E_ = W.nw, d = wdOf(c);
  if (!E_ || E_.st !== 'on') return '現在沒有可以出陣的戰場。';
  if (!d.god) return '要先加入眷族。';
  if (E_.who[c.id]) return '你這一場已經出陣過了。';
  E_.who[c.id] = { n: c.name, best: 0, at: W.sec };
  return arenaStart(c, 'nat', { fam: E_.k, cup: E_.kind === 'cup', list: E_.foes.map((e) => ({ ...e })) });
}
// 報名：預告或開打時在哪裡都可以報名；開打後一回到地面（或人就在地面）就自動出陣。
function warGo(c) {
  const d = wdOf(c);
  const pv = W.wars.find((x) => x.pvp && (x.a === d.god || x.b === d.god) && x.phase === 'fight');
  if (pv) {
    if (pv.went.includes(c.id)) return '你這一場已經出陣過了。';
    const side = pvpSide(pv, c), foe = side === 'a' ? pv.b : pv.a;
    pv.went.push(c.id); pvpLive(pv, `${c.name}（${famN(d.god)}）走進了鬥技場。`);
    return arenaStart(c, 'war', { wid: pv.id, fam: foe, list: pv.snap[side === 'a' ? 'b' : 'a'].map((e) => ({ ...e, mult: 1 })) });
  }
  const w = W.wars.find((x) => x.pc && x.b === d.god && x.phase === 'fight'); if (!w) return '現在沒有要打的戰爭遊戲。';
  if (w.rule === 'hunt') {
    w.hunt = w.hunt || { a: 0, b: 0, by: {} };
    A.log(c, 'ev', `【戰爭遊戲・狩獵比賽】本場規則為地下城狩獵賽！不必上鬥技場，直接進入地下城獵殺魔物就會計入眷族總收穫（目前 ${famN(w.b)} ₣${fmt(w.hunt.b)} vs ${famN(w.a)} ₣${fmt(w.hunt.a)}）。`);
    return null;
  }
  if (w.fighter && w.fighter !== c.id) { const o = chars().find((y) => y.id === w.fighter); if (o && o.loc && o.loc.f === 0) return `${o.name} 正在鬥技場裡奮戰。`; }
  w.fighter = c.id;
  if (massRule(w)) return massGo(c, w);
  const list = warFoes(w.a, 5, c.lv || 1, 1, true);
  const fam = famDuel(w, list, false);
  for (const s of fam.lines) A.log(c, 'ev', s);
  if (fam.lines.length) A.log(c, 'danger ev', fam.left.length === 1 ? `家人替你清出了一條路。剩下的，是${famN(w.a)}的團長。` : `家人打倒了 ${list.length - fam.left.length} 個人。剩下 ${fam.left.length} 個，輪到你了。`);
  return arenaStart(c, 'war', { wid: w.id, fam: w.a, list: fam.left });
}
// 眷族的家人（NPC 成員）也會出戰：最強的三個人先上，照實力加運氣一對一打；
// 真人出陣時家人只打團長以外的人（團長留給出陣的冒險者），沒有人出陣時家人代為出戰、連團長一起打。
const warPow = (n) => warFloor({ lv: n.lv, tier: npcTier(n) });
// U2（使用者 12-08）：夠格出戰＝Lv.2 以上；對方最強的也只有 Lv.1 時，Lv.1 也可以上。都不夠格才棄權。
const warNeed = (list) => Math.min(2, Math.max(1, ...(list || []).map((e) => e.lv || 1)));
const famFit = (k, need) => npcMembers(k).filter((n) => n.st !== 'exp' && n.st !== 'hurt' && n.st !== 'dead' && !n.trap && !inParty(n.id) && (n.lv || 1) >= (need || 1)).sort((x, y) => warPow(y) - warPow(x));
function famDuel(w, list, all) {
  const H_ = famFit(w.b, warNeed(list)).slice(0, 3);
  const left = [], lines = []; let i = 0;
  // 代表戰的過程（使用者 12-08：任何戰鬥都要看得到過程）：候場／場上／退場三排，一下一下記下來
  const U = [...H_.map((n) => ({ n: n.n, s: 'b', lv: n.lv, r: n.role || 'front', c: 0, p: 0 })), ...list.map((e) => ({ n: e.n, s: 'a', lv: e.lv, r: 'front', c: e.cap ? 1 : 0, p: 0 }))];
  const hp = U.map(() => 100), ln = U.map(() => 0), F = [], fr = (a) => F.push({ h: hp.slice(), l: ln.slice(), a });
  fr([]);
  list.forEach((e, ei) => {
    if ((e.cap && !all) || i >= H_.length) { left.push(e); return; }
    const n = H_[i], p = clamp(.5 + .06 * (warPow(n) - warFloor(e)), .1, .9), win = rnd() < p;
    const bi = i, ai = H_.length + ei, W_ = win ? bi : ai, L_ = win ? ai : bi;
    hp[bi] = 100; ln[bi] = ln[ai] = 1; fr([]); // 每一場之間喘口氣
    const ex = 3 + Math.floor(rnd() * 4), keep = 15 + Math.floor(rnd() * 60); // 交手幾下、贏的人最後剩多少血
    let wl = 100, ll = 100, k = 0;
    for (let x = 0; x < ex; x++) {
      const last = x === ex - 1, wHit = last || rnd() < .6;
      if (wHit) { ll = last ? 0 : Math.max(8, ll - Math.round((100 / ex) * (.8 + rnd() * .6))); hp[L_] = ll; fr([[W_, L_, last ? 1 : 0]]); }
      else { wl = Math.max(keep, wl - Math.round((100 - keep) / ex * (1 + rnd()))); hp[W_] = wl; fr([[L_, W_, 0]]); k++; }
    }
    ln[L_] = 2; fr([]);
    if (win) { ln[W_] = 0; lines.push(`${n.n}（Lv.${n.lv}）上場，和${e.n}（Lv.${e.lv}）交手 ${ex} 下，${k ? `挨了 ${k} 下` : '一下都沒挨'}，打倒了對方。`); }
    else { ln[W_] = 0; lines.push(`${n.n}（Lv.${n.lv}）和${e.n}（Lv.${e.lv}）纏鬥了 ${ex} 下，${ex - k > 1 ? `被打中 ${ex - k} 次，` : ''}先倒下了。`); i++; left.push(e); }
  });
  const scene = F.length > 1 ? { u: U, f: F, ln: ['候場', '場上', '退場'] } : null;
  if (scene) { const s_ = famState(w.b); if (s_) s_.lastDuel = { id: w.id + ':' + clock().day + ':' + (all ? 'f' : 'p'), aN: famN(w.a), bN: famN(w.b), day: clock().day, scene }; }
  return { left, lines, helpers: H_, scene };
}
const famAce = (k, foe) => famFit(k, warNeed(foe ? npcMembers(foe) : null))[0] || null;
// 派家人出戰：自己不上場，交給眷族裡最強的家人帶頭（跟沒人出陣時一樣，連團長一起打）
function warSend(c) {
  const d = wdOf(c), w = W.wars.find((x) => x.pc && !x.pvp && x.b === d.god && x.phase === 'fight');
  if (!w) return '現在沒有要打的戰爭遊戲。';
  if (w.fighter) return '已經有人出陣了。';
  const ace = famAce(w.b, w.a); if (!ace) return '眷族裡沒有夠格出戰的家人。';
  w.fighter = 'npc:' + ace.id;
  A.log(c, 'danger ev', `你把出戰的位子交給了${ace.n}（Lv.${ace.lv}）。「交給我吧。」`);
  famWar(w);
  return null;
}
// ---------------- W4 全員參戰（攻城戰、殲滅戰）----------------
// 使用者 12-08：雙方所有人上場、照陣型交鋒、指揮官下策略、血量翻倍的拉鋸戰（squad.js）。代表戰、狩獵比賽照舊。
const SQ = () => require('./squad');
const massRule = (w) => !!w && !w.pvp && (w.rule === 'siege' || w.rule === 'annihilate');
const PC_ROLE = { staff: 'back', bow: 'back' };
function massUnits(k, extra) {
  const cm = CMD().commander(k);
  const L = npcMembers(k).filter((n) => alive(n) && n.st !== 'exp' && n.st !== 'hurt' && !n.trap && !inParty(n.id))
    .map((n) => ({ id: n.id, n: n.n, lv: n.lv, tier: npcTier(n), role: n.role || 'front', cmd: !!(cm && cm.id === n.id) }));
  return [...L, ...(extra || [])];
}
const pcUnit = (o) => ({ id: 'pc:' + A.pubId(o), n: o.name, lv: o.lv || 1, tier: 0, role: PC_ROLE[o.wt] || 'front', pc: true });
function applyMassResult(w, r, o2) {
  o2 = o2 || {};
  w.mass = { scene: r.scene, mode: w.rule, win: r.win, rounds: r.rounds, strat: r.strat, log: r.log, snaps: r.snaps, acts: r.acts || [], units: r.units, hl: r.hl, mvp: r.mvp, flag: r.flag, at: W.sec };
  { const s_ = famState(w.b); if (s_) s_.lastMass = { ...w.mass, id: w.id, aN: famN(w.a), bN: famN(w.b), ruleN: w.ruleN, day: clock().day, won: r.win === 'b' }; }
  for (const u of r.units) if (u.down && !u.pc) { const n = npcById(u.id); if (n && alive(n) && n.st !== 'exp' && n.st !== 'party') { n.st = 'hurt'; n.rest = 3 + Math.floor(rnd() * 6); } }
  const hot = r.log.filter((l) => l.c === 'hot' || l.c === 'cmd').slice(0, 8).map((l) => l.s);
  const scenes = r.log.filter((l) => l.c === 'hit').slice(0, 16).map((l) => l.s);
  { const H1 = r.hl.find((h) => h.k === '1vN' && h.n >= 4) || r.hl.find((h) => h.k === 'up' && h.gap >= 2) || r.hl.find((h) => h.k === 'cmdDown');
    const un = (id) => r.units.find((u) => u.id === id) || {};
    if (H1) addNews(H1.k === '1vN' ? `【戰爭遊戲】${un(H1.u).n}（${H1.side === 'a' ? famN(w.a) : famN(w.b)}）一個人擋住了 ${H1.n} 個人。` : H1.k === 'up' ? `【戰爭遊戲】Lv.${un(H1.u).lv} 的${un(H1.u).n}打倒了 Lv.${un(H1.t).lv} 的${un(H1.t).n}！` : `【戰爭遊戲】${un(H1.u).n}突破陣線，打倒了對方的指揮官${un(H1.t).n}。`, 'war');
    if (o2.c) { const n = r.hl.filter((h) => h.k === 'up' && h.u === 'pc:' + A.pubId(o2.c)).length; if (n) A.addExc(o2.c, Math.min(3, n), '在戰爭遊戲的亂戰中打倒了高等級的對手'); } }
  for (const o of pcMembers(w.b)) inbox(o, `【戰爭遊戲・${w.ruleN}】雙方全員上場。\n── 指揮與高光 ──\n${hot.join('\n')}\n── 交手片段 ──\n${scenes.length ? scenes.join('\n') : '（這一場幾乎沒留下單人交手紀錄。）'}`, 'ev');
  pcWarEnd(w, r.win === 'b', o2.c || null, r.win === 'b' ? null : w.rule === 'siege' ? `${famN(w.a)}拔下了城上的旗子` : `家人一個接一個倒下了`);
  return r;
}
function massWar(w, pcs, o2) {
  o2 = o2 || {};
  let A = massUnits(w.a).filter((u) => !(o2.beat || []).includes(u.id));
  if (!A.length) A = warFoes(w.a, 5, 1, 1, true).map((e, i) => ({ id: 'wf' + i, n: e.n, lv: e.lv, tier: e.tier, role: i % 3 === 2 ? 'back' : 'front' }));
  const B = massUnits(w.b, pcs);
  if (!B.length) return pcWarEnd(w, false, null, '沒有人出戰，判定棄權');
  if (!o2.c && !(pcs || []).length) { const cb0 = CMD().commander(w.b); w.by = `${cb0 ? cb0.n + '帶著' : ''}家人 ${B.length} 人`; }
  const ca = CMD().commander(w.a), cb = CMD().commander(w.b);
  const r = SQ().battle({ strat: o2.strat, pre: o2.pre, a: A, b: B, mode: w.rule, rnd, cmdA: ca ? CMD().cmdOf(ca) : 0, cmdB: cb ? CMD().cmdOf(cb) : 0, nameA: famN(w.a), nameB: famN(w.b), lead: { a: ca && ca.n, b: cb && cb.n } });
  w.live = null;
  return applyMassResult(w, r, o2);
}
// 玩家出陣：現場開戰。你打自己那一路時，其他路已經在打；畫面有敵我血條、站位、補師光罩與移動。
const LANE_N = ['左翼', '中央', '右翼'];
const LIVE_MS = { duel: 1400, field: 900 };
function massGo(c, w) {
  let AU = massUnits(w.a);
  if (!AU.length) AU = warFoes(w.a, 5, 1, 1, true).map((e, i) => ({ id: 'wf' + i, n: e.n, lv: e.lv, tier: e.tier, role: i % 3 === 2 ? 'back' : 'front' }));
  const BU = massUnits(w.b, [pcUnit(c)]);
  const ca = CMD().commander(w.a), cb = CMD().commander(w.b);
  const P = SQ().plan({ a: AU, b: BU, rnd, cmdA: ca ? CMD().cmdOf(ca) : 0, cmdB: cb ? CMD().cmdOf(cb) : 0 });
  const me = P.B.find((u) => u.pc), lane = me ? me.lane : 1;
  const foes = P.A.filter((u) => u.lane === lane).sort((x, y) => y.P - x.P).slice(0, 4);
  if (!foes.length) foes.push(...[...P.A].sort((x, y) => y.P - x.P).slice(0, 1));
  const list = foes.reverse().map((u, i, L) => ({ n: u.n, lv: u.lv, cap: i === L.length - 1, mult: 1, id: u.id, tier: u.tier || 0 }));
  const holdIds = [me && me.id, ...list.map((e) => e.id)].filter(Boolean);
  const Bat = SQ().openBattle({ ready: { A: P.A, B: P.B }, strat: P.strat, mode: w.rule, rnd, nameA: famN(w.a), nameB: famN(w.b), lead: { a: ca && ca.n, b: cb && cb.n },
    pre: [`戰場拉開了——你站在${LANE_N[lane]}，眼前的對手要你親手解決；其餘的路已經殺成一團。`] });
  SQ().setHold(Bat, holdIds, true);
  w.live = { B: Bat, cid: c.id, meId: me && me.id, duelIds: list.map((e) => e.id), lane, phase: 'duel', nextAt: Date.now() + 600, done: false };
  w.massPre = { strat: P.strat, lane, ids: list.map((e) => e.id), c: c.id };
  const S = SQ().STRAT, top = list[list.length - 1];
  A.log(c, 'ev', `${cb ? cb.n : '眷族'}下令：「${S[P.strat.b.k].n}」。你被排在${LANE_N[lane]}（前衛擋前、後衛在後、治療罩住同一路）。`);
  A.log(c, 'danger ev', `${famN(w.a)}「${S[P.strat.a.k].n}」——${LANE_N[lane]}衝過來 ${list.length} 個人，帶頭的是 ${top.n}（Lv.${top.lv}）。戰場上各路的血條會一直跳。`);
  return arenaStart(c, 'war', { wid: w.id, fam: w.a, list, mass: 1 });
}
function finishLiveWar(w) {
  const L = w.live; if (!L || L.done || !L.B) return null;
  while (!L.B.win && L.B.r < SQ().MAX_R) SQ().tickBattle(L.B);
  const r = SQ().closeBattle(L.B);
  L.done = true; w.live = null;
  const c = L.cid && chars().find((o) => o.id === L.cid);
  for (const o of chars()) { const x = wx(o); if (x.warWatch === w.id) { x.warWatch = null; if (!x.arena && o.loc && o.loc.f === 0 && !o.trip) A.toTown(o); } }
  return applyMassResult(w, r, { c: c || null });
}
function tickLiveWars(now) {
  now = now || Date.now();
  for (const w of (W && W.wars) || []) {
    const L = w.live; if (!L || L.done || !L.B) continue;
    if (L.B.win) { finishLiveWar(w); continue; }
    const step = LIVE_MS[L.phase] || LIVE_MS.field;
    let n = 0;
    while (L.nextAt <= now && !L.B.win && n < 3) { SQ().tickBattle(L.B); L.nextAt += step; n++; }
    if (L.B.win) finishLiveWar(w);
  }
}
function massFinish(w, c, won, beaten) {
  const pre = w.massPre || {}; w.massPre = null;
  const ids = (pre.ids || []).slice(0, beaten);
  const line = won ? `${c.name}在${LANE_N[pre.lane || 1]}打倒了衝過來的 ${ids.length} 個人，守住了這一路。` : ids.length ? `${c.name}在${LANE_N[pre.lane || 1]}打倒了 ${ids.length} 個人，最後還是倒下了。` : `${c.name}在${LANE_N[pre.lane || 1]}第一個照面就倒下了。`;
  if (!w.live || !w.live.B) return massWar(w, won ? [pcUnit(c)] : [], { beat: ids, strat: pre.strat, pre: [line], c: won ? c : null });
  const L = w.live, B = L.B;
  B.say(B.r || 1, line, 'hot');
  for (const id of ids) SQ().dropUnit(B, id, c.name);
  const left = (pre.ids || []).filter((id) => !ids.includes(id));
  SQ().setHold(B, left, false);
  if (won) { const me = SQ().findUnit(B, L.meId); if (me) me.hold = false; A.log(c, 'ev', '你守住了這一截陣線。'); }
  else { SQ().dropUnit(B, L.meId, null); A.log(c, 'danger ev', '你倒下了。意識模糊前，還看得到左右兩翼的血條在跳。'); }
  L.phase = 'field'; L.nextAt = Date.now() + 400;
  const x = wx(c); x.arena = null; x.warWatch = w.id;
  if (c.loc) { c.loc.f = 0; c.loc.zone = 'arena'; c.loc.town = false; }
  if (B.win || B.r >= SQ().MAX_R) return finishLiveWar(w);
  return null;
}
// 沒有人出陣：家人代為出戰
function famWar(w) {
  if (massRule(w)) return massWar(w);
  if (w.rule === 'hunt') {
    w.hunt = w.hunt || { a: 0, b: 0, by: {} };
    if (!w.hunt.a && !w.hunt.b) {
      for (const [side, fk] of [['a', w.a], ['b', w.b]]) {
        for (const n of npcMembers(fk).filter((x) => alive(x) && x.st !== 'hurt')) w.hunt[side] += Math.round((300 + (n.lv || 1) * 700) * (.75 + rnd() * .5));
      }
    }
    const win = w.hunt.b >= w.hunt.a;
    const topId = Object.entries(w.hunt.by || {}).sort((x, y) => y[1] - x[1])[0]?.[0];
    const mvp = topId ? chars().find((o) => String(o.id) === String(topId)) || null : null;
    for (const o of pcMembers(w.b)) inbox(o, `【戰爭遊戲・狩獵比賽結算】${famN(w.b)} 總收穫 ₣${fmt(w.hunt.b)} vs ${famN(w.a)} ₣${fmt(w.hunt.a)}——${win ? '我方勝出！' : `${famN(w.a)}勝出。`}`, 'ev');
    return pcWarEnd(w, win, mvp, win ? null : `${famN(w.a)}的狩獵總值領先（₣${fmt(w.hunt.a)} 對 ₣${fmt(w.hunt.b)}）`);
  }
  const list = warFoes(w.a, 5, 1, 1, true), r = famDuel(w, list, true);
  if (!r.helpers.length) return pcWarEnd(w, false, null, npcMembers(w.b).some((n) => n.st !== 'dead') ? '家人裡沒有夠格上場的人，判定棄權' : '沒有人出戰，判定棄權');
  const used = r.helpers.slice(0, Math.min(r.helpers.length, 1 + r.lines.filter((l) => l.includes('先倒下')).length));
  w.by = used.map((n) => `${n.n}（Lv.${n.lv}）`).join('、');
  for (const o of pcMembers(w.b)) inbox(o, `【戰爭遊戲】沒有冒險者出陣，${w.by}代為出戰：\n${r.lines.join('\n')}`, 'ev');
  if (!r.left.length) pcWarEnd(w, true, null, null);
  else pcWarEnd(w, false, null, `代為出戰的家人敗下陣來`);
}
// 戰爭遊戲的報名：準備中或開戰時在哪裡都能報名；開戰後回到地面（或人就在地面）就自動出陣。
function myWar(c) { const g = wdOf(c).god; return g && W.wars.find((y) => y.pc && (y.b === g || (y.pvp && y.a === g)) && (y.phase === 'prep' || y.phase === 'fight')); }
function warSign(c) {
  const w = myWar(c); if (!w) return '現在沒有可以報名的戰爭遊戲。';
  if ((w.went || []).includes(c.id) || (!w.pvp && w.fighter === c.id)) return '你這一場已經出陣過了。';
  w.sign = w.sign || {};
  if (w.sign[c.id]) { delete w.sign[c.id]; A.log(c, 'sys', '你取消了報名。'); }
  else { w.sign[c.id] = true; A.log(c, 'sys', `你跟${godN(wdOf(c).god)}說了一聲：「戰爭遊戲我上。」開戰後一回到地面，就會走進鬥技場。`); }
  wdOf(c).ver++;
  return null;
}
function warAutoAll() { for (const c of chars()) if (c.loc && c.loc.town && !c.trip) warAuto(c); }
function warAuto(c) {
  const w = myWar(c);
  if (!w || w.phase !== 'fight' || !w.sign || !w.sign[c.id] || wx(c).arena) return;
  delete w.sign[c.id];
  if ((w.went || []).includes(c.id)) return;
  const err = warGo(c); if (err) A.log(c, 'sys', err);
}
function nwSign(c) {
  const E_ = W.nw;
  if (!E_ || (E_.st !== 'ann' && E_.st !== 'on')) return '現在沒有可以報名的戰場。';
  if (!wdOf(c).god) return '要先加入眷族。';
  if (E_.who[c.id]) return '你這一場已經出陣過了。';
  E_.sign = E_.sign || {};
  if (E_.sign[c.id]) { delete E_.sign[c.id]; A.log(c, 'sys', '你取消了報名。'); }
  else { E_.sign[c.id] = true; A.log(c, 'sys', E_.kind === 'war' ? '你在公會報了名。開戰後一回到地面，就會跟著隊伍出城。' : '你在公會報了名。大會開始後一回到地面，就會走上比武場。'); }
  wdOf(c).ver++;
  return null;
}
function nwAuto(c) {
  const E_ = W.nw;
  if (!E_ || E_.st !== 'on' || !E_.sign || !E_.sign[c.id] || E_.who[c.id] || wx(c).arena) return;
  const err = nwGo(c); if (err) A.log(c, 'sys', err);
}
function nwScore(c, cleared) {
  const E_ = W.nw; if (!E_ || !E_.who[c.id]) return;
  const r = E_.who[c.id], add = Math.max(0, cleared - r.best); r.best = Math.max(r.best, cleared); r.at = W.sec;
  const g = wdOf(c).god; if (g && add) { E_.fs = E_.fs || {}; E_.fs[g] = (E_.fs[g] || 0) + add; }
  A.log(c, 'sys', `${E_.kind === 'war' ? '【城外戰場】' : '【切磋大會】'}你打倒了 ${cleared}/${NW.n} 個對手。`);
}
function nwEnd(E_) {
  E_.st = 'done'; E_.doneAt = clock().day;
  const N = WD.NATIONS[E_.k], S = natW(), s = S[E_.k], O = orarioPop();
  const ppl = Object.entries(E_.who).sort((a, b) => b[1].best - a[1].best || a[1].at - b[1].at);
  const sum = ppl.reduce((t, [, r]) => t + r.best, 0);
  const FR = nwFamRank(E_); E_.famTop = FR.slice(0, 3);
  for (const [i, f] of FR.slice(0, 3).entries()) famPts(f.k, NW.famPts[i]);
  if (FR.length) addNews(`【世界】${E_.kind === 'war' ? '城外的戰場上' : '切磋大會上'}，出力最多的眷族是${FR.slice(0, 3).map((f) => f.n).join('、')}。`, 'nat');
  for (const c of chars()) {
    const g = wdOf(c).god, i = FR.findIndex((f) => f.k === g); if (!g || i < 0) continue;
    if (i < 3) { const v = Math.round((1500 + 1500 * (c.lv || 1)) * NW.famPay[i]); c.money += v; inbox(c, `【${E_.kind === 'war' ? '城外戰場' : '切磋大會'}】${famN(g)}是出力第 ${i + 1} 名的眷族（打倒 ${FR[i].v} 人）！公會的謝禮你分到 ₣${fmt(v)}。`, 'loot ev'); }
    else if (E_.who[c.id]) inbox(c, `【${E_.kind === 'war' ? '城外戰場' : '切磋大會'}】${famN(g)}在出力的眷族裡排第 ${i + 1} 名。`, 'sys ev');
  }
  if (E_.kind === 'war') {
    // 12-09：外國有真的國力了。沒人出陣時大約四成會輸；冒險者每打倒一個敵人，城外的士氣 +5%
    const our = natPow(O.n, O.avg) * NW.ourK * (.8 + rnd() * .4) * (1 + NW.perKill * sum), their = natPower(E_.k) * NW.theirK * (.8 + rnd() * .4);
    const win = our >= their; E_.res = { win, sum };
    try { E_.scene = nwScene(E_, ppl, win); } catch (_) { E_.scene = null; }
    s.rel = clamp(s.rel + (win ? 25 : 10), -100, 100); s.pop = Math.round(s.pop * (win ? .93 : .98));
    s.R = clamp((s.R || .5) + (win ? NATK.rLoseWar : -NATK.rWin), .2, (WD.NAT_POWER[E_.k] || {}).Rmax || .9);
    addNews(win ? `【世界】${N.n}軍撤退了！歐拉麗守住了。${ppl.length ? `城外的戰場上，${ppl.slice(0, 3).map(([, r]) => r.n).join('、')} 打得最兇。` : '這次大眷族一手包辦，冒險者們都沒出場。'}` : `【世界】歐拉麗吃了敗仗……${N.n}軍搶走了一批魔石才撤退。魔石的收購價會低迷一陣子。`, 'nat', true);
    if (!win) marketShock(Object.keys(W.mkt).filter(() => rnd() < .1).slice(0, 5), -.15, `${N.n}的掠奪`);
    for (const [i, [id, r]] of ppl.entries()) {
      const c = chars().find((o) => o.id === id); if (!c) continue;
      const v = Math.round((2000 + 2500 * (c.lv || 1)) * (r.best / NW.n) * (win ? 1 : .5) + (i === 0 && r.best ? 5000 * (c.lv || 1) : 0));
      c.money += v; addGuild(c, r.best); if (wdOf(c).god) famPts(wdOf(c).god, 40 * r.best);
      inbox(c, `【城外戰場】${win ? '歐拉麗贏了！' : '歐拉麗輸了……'}${r.best ? `你打倒了 ${r.best} 個敵人${i === 0 ? '，是全城最多的' : ''}。公會發給你 ₣${fmt(v)}。` : '你衝上了戰場，可是一個敵人都沒能打倒。'}`, r.best ? 'loot ev' : 'sys ev');
    }
  } else {
    s.rel = clamp(s.rel + 5, -100, 100);
    const champ = ppl[0] && ppl[0][1].best ? ppl[0] : null; E_.res = { champ: champ && champ[1].n, sum };
    addNews(`【世界】切磋大會結束了。${champ ? `打得最好的是 ${champ[1].n}（${champ[1].best}/${NW.n}），${N.n}的人送上了獎品。` : `${N.n}的戰士們有點失望——歐拉麗的冒險者都沒來。`}`, 'nat', true);
    for (const [i, [id, r]] of ppl.entries()) {
      const c = chars().find((o) => o.id === id); if (!c) continue;
      const v = Math.round((1500 + 1500 * (c.lv || 1)) * (r.best / NW.n) * (i === 0 ? 3 : 1));
      c.money += v; addRep(c, 'ganesha', 1);
      inbox(c, r.best ? `【切磋大會】你打倒了 ${r.best}/${NW.n} 個對手${i === 0 ? '，拿下了第一' : `，第 ${i + 1} 名`}。獎品 ₣${fmt(v)}。` : `【切磋大會】你第一場就輸了。${WD.NATIONS[E_.k].n}的戰士拍拍你的肩膀：「下次再來。」`, r.best ? 'loot ev' : 'sys ev');
    }
  }
  // 落幕後回地面一句餘韻（每人每場一次；一天內）
  E_.echo = E_.id;
  for (const c of chars()) if (c.loc && c.loc.town) nwEcho(c);
}
// 外國開戰／切磋開打：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；出陣／報酬照舊）
function nwOnNotify(E_) {
  const N = WD.NATIONS[E_.k]; if (!N) return;
  const war = E_.kind === 'war';
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, war ? `【開戰】${N.n}軍到了城外。現在可以出陣。` : `【切磋大會】城外的比武場開打了。現在可以上場。`, war ? 'danger ev' : 'sys ev');
    if (!(c.loc && c.loc.town)) c.nwOnEcho = { day: clock().day, id: E_.id, nat: N.n, war };
  }
}
function nwOnEcho(c) {
  const e = c.nwOnEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.nwOnEcho = null; return; }
  c.nwOnEcho = null;
  A.log(c, 'sys', e.war
    ? `【城外戰場】城門擠滿人。守衛喊：「${e.nat}軍到了——要出陣的，現在！」`
    : `【切磋大會】城外鼓聲隆隆。有人扯你袖子：「${e.nat}的比武場開了，還來得及上場。」`);
}
// 城外戰場／切磋落幕後第一次回地面：城門一句（出陣過／路過；戰爭／切磋不同）
function nwEcho(c) {
  const E_ = W && W.nw; if (!E_ || E_.st !== 'done' || !E_.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (clock().day - (E_.doneAt || 0) > 1) return;
  if (c.nwEchoId === E_.echo) return;
  c.nwEchoId = E_.echo;
  const N = WD.NATIONS[E_.k], did = !!(E_.who && E_.who[c.id]), war = E_.kind === 'war';
  if (war) {
    const win = !!(E_.res && E_.res.win);
    A.log(c, 'sys', did
      ? (win ? `【城外戰場】城門外的戰車轍印還沒掃淨，守門隊員舉槍致意：「${N.n}的人撤退了，聽說你那一路打得最硬。」` : `【城外戰場】城門邊還在搬運傷員，滿臉煙灰的隊員嘆了口氣：「${N.n}搶完魔石就撤了，你剛才也上場了吧？」`)
      : (win ? `【城外戰場】城門外的旗收了。守衛們還在說歐拉麗守住了——${N.n}軍的轍印一直延伸到地平線。` : `【城外戰場】城門邊堆著空箱子。有人罵了一句${N.n}，又把話吞回去。`));
  } else {
    A.log(c, 'sys', did
      ? `【切磋大會】比武場的台子拆了一半。${N.n}的戰士收拾兵器時朝你揮了揮手。`
      : `【切磋大會】城外的比武場拆了。地上還有幾根斷矛，風一吹旗布就響。`);
  }
}
// 城外戰場的戰況（使用者 12-08：任何戰鬥都要看得到過程）：大眷族的主力＋出陣的冒險者 對 外國的軍隊，勝負照上面算的結果
const NW_RANK = ['百人隊長', '重裝兵', '長槍兵', '弓兵', '騎兵', '魔導士', '盾兵', '斥候'];
function nwScene(E_, ppl, win) {
  const N = WD.NATIONS[E_.k];
  const pcs = ppl.map(([id]) => chars().find((o) => o.id === id)).filter(Boolean).slice(0, 6).map(pcUnit);
  const top = W.npcs.filter((n) => inCity(n) && n.st !== 'exp' && n.st !== 'hurt' && !n.trap && n.fam && n.fam !== 'thanatos').sort((x, y) => (y.lv || 1) - (x.lv || 1)).slice(0, Math.max(6, 12 - pcs.length))
    .map((n, i) => ({ id: n.id, n: `${n.n}（${famN(n.fam)}）`, lv: n.lv || 1, tier: npcTier(n), role: n.role || (i % 3 === 2 ? 'back' : 'front'), cmd: i === 0 }));
  const B_ = [...top, ...pcs], avg = B_.reduce((t, u) => t + u.lv, 0) / B_.length, n = Math.max(8, B_.length + 2);
  let r = null;
  for (let k = 0; k < 10; k++) {
    const lv = Math.max(1, Math.round(avg + (win ? -1 : 1) * (k / 3)));
    const A_ = Array.from({ length: n }, (_, i) => ({ id: 'nw' + i, n: `${N.n}的${NW_RANK[i % NW_RANK.length]}${i >= NW_RANK.length ? '・' + (Math.floor(i / NW_RANK.length) + 1) : ''}`, lv: i === 0 ? lv + 1 : lv, tier: 1, role: i % 4 === 3 ? 'heal' : i % 3 === 2 ? 'back' : 'front', cmd: i === 0 }));
    r = SQ().battle({ a: A_, b: B_, mode: 'annihilate', rnd, nameA: `${N.n}軍`, nameB: '歐拉麗', lead: { a: A_[0].n, b: top[0] && top[0].n } });
    if ((r.win === 'b') === win) break;
  }
  return r && r.scene ? { scene: r.scene, aN: `${N.n}軍`, rounds: r.rounds } : null;
}
function nwView(c) {
  const E_ = W.nw; if (!E_ || (E_.st === 'done' && clock().day - E_.doneAt > 1)) return null;
  const N = WD.NATIONS[E_.k];
  return { kind: E_.kind, n: N.n, st: E_.st, signed: !!(E_.sign && E_.sign[c.id]), left: Math.max(0, Math.round((E_.at - W.sec) / 60)), went: !!E_.who[c.id], my: E_.who[c.id] ? E_.who[c.id].best : null,
    ppl: Object.values(E_.who).sort((a, b) => b.best - a.best).slice(0, 5).map((r) => ({ n: r.n, best: r.best })), res: E_.res || null, scene: E_.st === 'done' && E_.scene ? { id: E_.id || E_.k + E_.doneAt, ...E_.scene } : null, foes: E_.foes.map((e) => ({ n: e.n, lv: e.lv })),
    fam: (E_.st === 'done' ? (E_.famTop || []) : nwFamRank(E_).slice(0, 5)).map((f) => ({ ...f, me: f.k === wdOf(c).god })), myFam: (() => { const FR = nwFamRank(E_), i = FR.findIndex((f) => f.k === wdOf(c).god); return i >= 0 ? { pos: i + 1, n: FR[i].n, v: FR[i].v } : null; })() };
}
// ---------------- 人口成長與移入（N4）----------------
// 每天：外國的冒險者陸續搬來（歐拉麗在國力、野外大討伐的排名越前面，來的越多）；
// 人口每多一截，城裡會冒出新的小眷族；偶爾整個眷族從外國搬來。NPC 總數有上限。
const POP = { cap: 540, found: 300, foundStep: 30 };
function natRankBonus() {
  const S = natW(), O = orarioPop(), ours = natPow(O.n, O.avg);
  const pos = 1 + Object.keys(S).filter((k) => natPower(k) > ours).length;
  const hist = (W.wh && W.wh.hist || []).slice(-3), wins = hist.filter((h) => h.rank[0] === 'orario').length;
  return (pos === 1 ? 1.5 : pos === 2 ? 1 : .6) + .4 * wins;
}
function mkImmigrant(fam, k, lv) {
  const N = WD.NATIONS[k];
  const name = uniqueNpcName({ east: false });
  const wt = pick(Object.keys(WD.WEAPN)), pers = pick(Object.keys(WD.PERS));
  const intro = `從${N.n}來的。聽說歐拉麗的地下城能讓人變強。`;
  const n = mkNpc([`r${++W.seq}`, name, fam, lv, wt, pers, lv >= 2 ? (VET_STYLE[wt] || '動作俐落') : WD.STYLE_ROOKIE[wt], intro, null, null]);
  n.exc = 0; n.born = clock().day; n.from = k;
  if (lv >= 2) { const t = npcTitle(n); n.alias = t.title; n.ruby = t.ruby; }
  W.npcs.push(n); W.stat.rookies++;
  return n;
}
function natLv(k) { const a = natW()[k].avg; return clamp(Math.round(a + (rnd() - .5) * 1.6), 1, 5); }
function addFam(k) {
  W.newFams = W.newFams || []; if (W.newFams.includes(k)) return false;
  W.newFams.push(k); WD.FAMS[k] = WD.NEWFAMS[k]; normalize(W);
  return true;
}
function popDaily() {
  const live = W.npcs.filter(alive).length; if (live >= POP.cap) return;
  const S = natW(), b = natRankBonus(), ks = Object.keys(WD.NATIONS);
  // 個別移入：一天 0–3 人，加入現有的小眷族
  const n = Math.floor(rnd() * 2 * b);
  const smalls = Object.keys(WD.FAMS).filter((k) => !BIG.has(k) && k !== 'thanatos' && k !== 'hestia' && !pcMembers(k).length);
  for (let i = 0; i < n && smalls.length; i++) {
    const k = pick(ks.filter((x) => S[x].pop > 100)); if (!k) break;
    const f = pick(smalls), x = mkImmigrant(f, k, natLv(k)); S[k].pop -= 1;
    addNews(`${x.n}（Lv.${x.lv}）從${WD.NATIONS[k].n}來到歐拉麗，加入了${famN(f)}。`, 'rookie');
  }
  const left = Object.keys(WD.NEWFAMS).filter((k) => !(W.newFams || []).includes(k)); if (!left.length) return;
  // 整個眷族移入
  const im = left.filter((k) => WD.NEWFAMS[k].from && S[WD.NEWFAMS[k].from].pop > 150);
  if (im.length && rnd() < .04 * b) {
    const k = pick(im), F = WD.NEWFAMS[k], from = F.from, m = 4 + Math.floor(rnd() * 5);
    addFam(k);
    for (let i = 0; i < m; i++) mkImmigrant(k, from, natLv(from));
    S[from].pop -= m; S[from].rel = clamp(S[from].rel - (from === 'rakia' ? 8 : 2), -100, 100);
    addNews(`【移入】${F.god}帶著整個眷族（${m} 人）從${WD.NATIONS[from].n}搬到了歐拉麗！新的本部在${F.loc}。`, 'nat', true);
    famArriveNotify('imm', F, { from: WD.NATIONS[from].n, m });
    return;
  }
  // 城裡成立新的眷族：人口每多一截
  const O = orarioPop(), founded = (W.newFams || []).filter((k) => !WD.NEWFAMS[k].from).length;
  const loc = left.filter((k) => !WD.NEWFAMS[k].from);
  if (loc.length && O.n >= POP.found + POP.foundStep * founded && rnd() < .15) {
    const k = loc[0], F = WD.NEWFAMS[k]; addFam(k);
    for (let i = 0; i < 3; i++) registerRookie(k);
    addNews(`【新眷族】歐拉麗的人越來越多了——${F.god}在${F.loc}成立了「${F.n}」。`, 'nat', true);
    famArriveNotify('new', F, {});
  }
}
// 眷族移入／新成立：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；人口／關係照舊）
function famArriveNotify(kind, F, extra) {
  const day = clock().day, from = extra && extra.from, m = extra && extra.m;
  const s = kind === 'imm'
    ? `【移入】${F.god}帶著整個眷族（${m} 人）從${from}搬到了歐拉麗！新的本部在${F.loc}。`
    : `【新眷族】歐拉麗的人越來越多了——${F.god}在${F.loc}成立了「${F.n}」。`;
  for (const c of chars()) {
    if (!wdOf(c).god) continue;
    inbox(c, s, 'sys ev');
    if (!(c.loc && c.loc.town)) c.famArriveEcho = { day, kind, god: F.god, n: F.n, loc: F.loc, from: from || null };
  }
}
function famArriveEcho(c) {
  const e = c.famArriveEcho; if (!e || !c.loc || !c.loc.town) return;
  if (clock().day > (e.day || 0) + 1) { c.famArriveEcho = null; return; }
  c.famArriveEcho = null;
  A.log(c, 'sys', e.kind === 'imm'
    ? `【移入】廣場上有人指著地圖：「${e.god}的人從${e.from}搬來了——本部在${e.loc}。」`
    : `【新眷族】酒館裡有人說：「${e.god}在${e.loc}掛起了「${e.n}」的牌子。」`);
}
function natView() {
  const S = natW(), O = orarioPop();
  const L = [{ k: 'orario', n: '歐拉麗', god: '（眾神）', d: '世界的中心，迷宮都市。地下城就在巴別塔底下。', pop: O.n, avg: Math.round(O.avg * 100) / 100, pow: natPow(O.n, O.avg), me: true }];
  for (const [k, N] of Object.entries(WD.NATIONS)) {
    const s = S[k], pow = natPower(k), h = s.hist || [], old = h.length >= 2 ? h[0] : pow;
    L.push({ k, n: N.n, god: N.god, d: N.d, pop: s.pop, avg: s.avg, pow, rel: s.rel, relN: WD.NAT_REL(s.rel), trend: old ? Math.round((pow / old - 1) * 100) : 0,
      el: natElites(k).map((e) => ({ t: e.title, n: e.n, lv: e.lv })), abroad: W.npcs.filter((n) => n.st === 'abroad' && n.abroad && n.abroad.k === k).map((n) => n.n) });
  }
  const ord = W.natRank || [], at = (k) => (ord.indexOf(k) + 1) || 99; // 跟新聞的名次一致（有 2% 的黏性）
  return { list: L.sort((x, y) => at(x.k) - at(y.k) || y.pow - x.pow), news: W.news.filter((n) => n.k === 'nat').slice(-8).reverse() };
}
// 歐拉麗冒險者排行：真人和 NPC 一起排（等級，同級看這一級絕對偉業——兩邊共用較大的 need 当分母，
// 不能各用 LV_NEED／NPC_NEED，不然玩家條短、剛升沒多久就看起來壓過大半同級 NPC）
function rankNeed(lv, F) {
  const a = NPC_NEED[lv], b = F.LV_NEED[lv];
  const cand = [a, b].filter((x) => x > 0 && x < Infinity);
  return cand.length ? Math.max(...cand) : 3000;
}
function rankList() {
  const L = [], F = require('./fun');
  for (const n of W.npcs) if (alive(n) && n.fam !== 'thanatos') {
    const lv = n.lv, need = rankNeed(lv, F);
    L.push({ id: n.id, n: n.n, alias: n.alias || '', lv, k: lv + Math.min(.99, (n.exc || 0) / need), fam: famN(n.fam) });
  }
  for (const o of chars()) if (o.wd && o.wd.god) {
    const lv = o.lv || 1, need = rankNeed(lv, F);
    // 偉業為主；同偉業再用最深樓層當小數 tie-break（不致讓剛升級的人壓過練滿的同級）
    const k = lv + Math.min(.98, (o.exc || 0) / need) + Math.min(.01, (o.maxFloor || 1) / 6000);
    L.push({ id: o.id, pc: 1, n: o.name, alias: o.wd.alias || '', lv, k, fam: famN(o.wd.god) });
  }
  return L.sort((x, y) => y.k - x.k || (y.lv - x.lv));
}
function rankView(c) {
  const L = rankList(), i = L.findIndex((e) => e.id === c.id);
  const top = L.slice(0, 10).map((e, j) => ({ pos: j + 1, n: e.n, alias: e.alias, lv: e.lv, fam: e.fam, pc: !!e.pc, me: e.id === c.id }));
  if (i < 0) return { top, n: L.length };
  const me = L[i];
  const above = i > 0 ? L[i - 1] : null;
  const peer = L.slice(0, i).reverse().find((e) => e.lv === me.lv) || null; // 同級前面那一個
  const up = L.slice(0, i).reverse().find((e) => e.lv === me.lv + 1) || null; // 下一級最末
  const pack = (e) => (e ? { n: e.n, lv: e.lv, alias: e.alias, pos: L.indexOf(e) + 1 } : null);
  return {
    top, n: L.length,
    me: {
      pos: i + 1, pct: Math.max(1, Math.round((i + 1) / L.length * 100)), lv: me.lv,
      above: pack(above), peer: pack(peer), nextLv: pack(up),
      topOfLv: !peer && !!above, // 本級已沒有人排在你前面
    },
  };
}
function heavyView(c) {
  const d = wdOf(c), { day, h, part } = clock(), g = d.god;
  const o = { ver: W.ver + ':' + d.ver };
  const nd = nextDay(7, 0, 12), np = nextDay(PHILIA_MOD, PHILIA_REM, 9);
  const pop = [...W.npcs.filter((n) => alive(n) && n.fam !== 'thanatos').map((n) => n.lv || 1), ...chars().filter((o) => o.wd && o.wd.god).map((o) => o.lv || 1)];
  const popN = pop.length, popAvg = popN ? pop.reduce((x, y) => x + y, 0) / popN : 1, popHi = pop.filter((x) => x >= 5).length;
  o.cal = { pop: { n: popN, avg: Math.round(popAvg * 100) / 100, hi: popHi, top: Math.max(1, ...pop) }, day, h, part, theme: weekTheme(day), den: nd, denIn: realMin(nd - day + (12 - h) / 24), philia: np, philiaIn: realMin(np - day + (9 - h) / 24), dayMin: DAY / 60,
    exps: Object.entries(W.exp).map(([k, e]) => ({ k, n: famN(k), st: e.st, at: e.at, target: e.target, last: e.last || null, sup: d.exp === e.id, n2: (e.who || []).length })),
    anom: W.anom && (W.anom.st === 'on' || g === 'hermes') ? { ...WD.ANOM.find((x) => x.k === W.anom.k), st: W.anom.st } : null,
    stat: W.stat,
    // 世界看板：全部共用樓層主（B17 歌利亞＋深層），按樓層排序；gol 仍給舊畫面／相容
    ...(() => {
      const lords = lordsBoard();
      return { lords, gol: lords.find((x) => x.f === GOL_F) || null };
    })() };
  o.rv = rvView(c);
  o.b50 = b50View(c);
  o.news = W.news.slice(-50).reverse();
  o.inbox = d.inbox.slice().reverse();
  o.guild = d.guild;
  o.fams = Object.keys(WD.FAMS).filter((k) => !WD.FAMS[k].hidden).map((k) => ({ ...famCard(c, k), rep: Math.round(repOf(c, k)), rel: relGod(c, k), why: joinWhy(c, k), trial: !!WD.FAMS[k].join.trial, passed: !!d.trial[k],
    exp: W.exp[k] ? W.exp[k].st : null }));
  if (g) {
    const F = WD.FAMS[g], s = famState(g);
    o.my = { k: g, n: F.n, god: F.god, dom: F.dom, pers: F.pers, loc: F.loc, perk: F.perk, line: pick(F.lines), fund: s.fund, pts: Math.round(s.pts), rank: rankOf(s.pts, g), homeT: homeTotal(s), homeMax: Object.values(WD.HOME).reduce((a, h) => a + h.max, 0), ms: WD.HOME_MS.map((m) => ({ ...m, ok: homeTotal(s) >= m.at })), donCap: donateCap(g), donLeft: donateLeft(g), big: !!F.big,
      ...(() => { const i = WD.FRANK.findIndex(([r]) => r === rankOf(s.pts, g)); return { prev: WD.FRANK[i][1], next: (WD.FRANK[i + 1] || [null, null])[1], gate: gateMiss(g) }; })(), cap: memberCap(g),
      home: Object.entries(WD.HOME).map(([k, Hm]) => { const lv = s.home[k] || 0, max = k === 'hall' ? Hm.max : Math.min(Hm.max, s.home.hall + 1), nr = k === 'hall' && WD.HALL_RANK[lv + 1], rk = nr && rankIdx(s.pts, g) < rankIdx(WD.FRANK.find(([r]) => r === nr)[1]) ? nr : null;
        return { k, n: Hm.n, lv, rk, lvN: k === 'hall' ? Hm.lvN[lv] : `Lv.${lv}`, d: Hm.d(lv), nd: lv < Hm.max ? Hm.d(lv + 1) : '', cost: lv < Hm.max ? Hm.cost[lv] : null, can: lv < max && !rk, lock: lv < Hm.max && lv >= max, up: upOf(k, lv), upN: lv < Hm.max ? upOf(k, lv + 1) : null }; }),
      cmdr: CMD().famCmdView(g), lastMass: s.lastMass || null, lastDuel: s.lastDuel || null,
      pcs: pcMembers(g).map((o2) => ({ n: o2.name, lv: o2.lv || 1, alias: o2.wd.alias, me: o2 === c, on: !!o2.online })),
      comp: (() => {
        const L = npcMembers(g), front = L.filter((n) => n.role === 'front').length, back = L.filter((n) => n.role === 'back' || n.wt === 'staff').length, heal = L.filter((n) => n.role === 'heal').length;
        const tip = !L.length ? null : !heal ? '缺治療：遠征深層會缺回血' : back < 1 ? '缺後排／法師：遠征沒有攻防支援' : null;
        return { front, back, heal, tip, needHeal: !heal && L.length >= 2 };
      })(),
      npcs: npcMembers(g).map((n) => ({ ...npcView(c, n), job: jobOf(n), role: n.role, rn: WD.ROLEN[n.role], pw: Object.values(npcStats(n)).reduce((a2, b2) => a2 + b2, 0),
        st6: npcStats(n), gq: npcGearQ(n), pwhy: partyWhy(c, n), inp: partyHas(c, n.id), inpO: !partyHas(c, n.id) && (inParty(n.id) || n.st === 'party'), trap: !!n.trap, nlv: (() => { const cap = npcExcCap(n); return cap < Infinity ? Math.round(Math.min(1, (n.exc || 0) / cap) * 100) : null; })() })),
      expn: F.big ? null : { feast: feastCost(g), feastIn: s.feastD ? Math.max(0, feastCdOf() - (clock().day - s.feastD)) : 0, feastAff: EXPN.feastAff, restDay: weekTheme(clock().day).k === 'rest', hurt: npcMembers(g).filter((n) => alive(n) && n.st === 'hurt').map((n) => ({ id: n.id, n: n.n, lv: n.lv, rest: n.rest, v: healCost(n) })), spent: (s.spent || []).slice(0, 5) },
      upkeep: F.big ? null : { list: upkeepOf(s), tot: upkeepOf(s).reduce((a, x) => a + x.v, 0), due: Math.round(s.due || 0), last: s.upLast || null, k: UPKEEP.k },
      tax: F.big ? null : (() => { const r = TAX_R[rankOf(s.pts, g)] * (hasMs(s, 20) ? .5 : 1), { day } = clock(), nd = day % 7 === 0 ? day + 7 : day + 7 - (day % 7); return { r, next: nd, inD: nd - day, est: Math.floor(s.fund * r), half: hasMs(s, 20), last: s.taxLast || null }; })(),
      mng: !F.big, jobs: WD.JOBS, roleN: WD.ROLEN, ledger: s.ledger.slice().reverse(), today: { dun: Math.round(s.today.dun), work: Math.round(s.today.work), mats: s.today.mats },
      store: Object.entries(s.store).filter(([, q]) => q > 0).map(([m2, q]) => ({ m: m2, q, p: Math.round((MAT_BASE[m2] || 1) * q) })), storeCap: WD.STORE_CAP[clamp(s.home.storage || 0, 0, 3)],
      apps: s.apps.map((a2) => ({ id: a2.id, n: a2.n, lv: a2.lv, alias: a2.alias || '', scout: !!a2.scout, sch: a2.sch ? a2.potN || '學區' : '', wt: WD.WEAPN[a2.wt], pers: WD.PERS[a2.pers].n, rn: WD.ROLEN[a2.role], role: a2.role, intro: a2.intro, style: a2.style,
        pw: Object.values(npcStats(a2)).reduce((x2, y2) => x2 + y2, 0), gq: npcGearQ(a2), left: Math.max(0, Math.round((a2.until - W.sec) / 60)) })),
      rec: s.rec ? { left: Math.max(1, Math.round((s.rec.at - W.sec) / 60)), by: s.rec.by } : null, recCost: recruitCost(g), scout: Object.entries(SCOUT).map(([k, T]) => ({ k, n: T.n, d: T.d, cost: T.cost, w: T.w, pity: T.pity ? T.pity - ((c.wd.scoutP || {})[k] || 0) : 0 })), training: s.home.training || 0,
      guards: npcMembers(g).filter((n) => jobOf(n) === 'guard' && avail(n)).length, gol: W.gol,
      exp: W.exp[g] && W.exp[g].st === 'gather' ? { ok: (c.lv || 1) >= 2 && d.exp !== W.exp[g].id, done: d.exp === W.exp[g].id, target: W.exp[g].target } : null };
  }
  o.titles = d.titles;
  o.allT = ALL_T.flatMap(([k, n]) => (d[k] || []).map((t) => ({ t, n }))); // 各系統拿到的稱號（二つ名另外列）
  o.whimShop = WD.WHIM_SHOP;
  o.pvp = pvpTargets(c).map((k) => ({ k, n: famN(k), pcs: pcMembers(k).map((x) => x.name), busy: busy(k) })); { const fs = d.god && famState(d.god); o.pvpCd = fs && fs.pvpCd > clock().day ? fs.pvpCd : 0; }
  o.escs = escW().filter((e) => !e.taken).map((e) => ({ id: e.id, kind: e.kind, kn: ESC_KIND[e.kind].n, who: e.who, pers: e.pers, goal: e.goal, f: e.f, rew: e.rew, left: Math.max(0, Math.round((e.until - W.sec) / 60)), mem: (W.escMem || {})[e.who] || 0 }));
  o.escT = (d.escT || []).slice();
  o.bounties = W.bounties.map((b) => ({ id: b.id, kind: b.kind, txt: b.txt, goal: b.goal, rew: Math.round(b.rew * (g === 'ganesha' ? 1.3 : 1)), stone: b.stone || 0, have: b.kind === 'mat' ? Math.min(b.n, (c.mats || {})[b.m] || 0) : Math.min(b.n, b.prog[c.id] || 0), n: b.n, f: b.f,
    left: Math.max(0, Math.round((b.until - W.sec) / 60)), done: b.done ? (b.done.exp ? '過期了' : b.done.cid ? `${b.done.name} 完成` : b.done.npc ? `${(npcById(b.done.npc) || {}).n || '別人'} 搶先完成` : '結束') : null,
    rival: b.npc && !b.done ? { n: d.met[b.npc.id] ? (npcById(b.npc.id) || {}).n : '某個冒險者', pct: Math.min(99, Math.round(b.npc.p / b.n * 100)) } : null }));
  o.market = Object.keys(W.mkt).filter((m) => MAT_BASE[m]).map((m) => ({ m, f: MAT_F[m], base: MAT_BASE[m], k: W.mkt[m], p: Math.round(MAT_BASE[m] * priceKPreview(c, m)), have: ((c.mats || {})[m] || 0) }))
    .sort((a, b) => (a.f || 99) - (b.f || 99) || a.base - b.base);
  // 名冊：真人冒險者跟 NPC 混在一起，照等級排（殉職的放最後）
  o.roster = [...W.npcs.map((n) => npcView(c, n)), ...chars().filter((p) => p.wd && p.wd.god).map((p) => pcView(c, p))]
    .sort((a, b) => (a.dead - b.dead) || ((b.lv || 0) - (a.lv || 0)));
  o.rank = rankView(c);
  o.nat = natView(); o.wh = whView(c); o.nw = nwView(c);
  o.tavern = W.npcs.filter((n) => n.st === 'tav').map((n) => npcView(c, n));
  o.rumor = d.rumor;
  o.tavToast = d.tavToast && d.tavToast.day === day ? d.tavToast : null;
  o.tavChat = d.tavChat && d.tavChat.day === day ? d.tavChat : null;
  o.tavRoundDone = d.roundDay === day;
  o.tavChatted = Object.keys(d.chat || {}).filter((k) => d.chat[k] === day);
  {
    const kills = Object.values(c.floorKills || {}).reduce((a2, b2) => a2 + (b2 || 0), 0);
    o.legend = {
      kills, maxF: c.maxFloor || 1, alias: d.alias || '', ruby: d.ruby || '',
      godN: g ? godN(g) : '', famN: g ? famN(g) : '',
      skillsN: (c.skills || []).length, skillsMax: Object.keys(require('./fun').SKILLS).length,
      bosses: (d.cnt && d.cnt.boss) || 0, wars: (d.cnt && d.cnt.war) || 0,
      nmN: d.nmN || 0, rivalW: (c.rival && c.rival.w) || 0, rivalL: (c.rival && c.rival.l) || 0,
      exps: (d.cnt && d.cnt.exp) || 0, day,
    };
  }
  o.passed = d.passed.filter((p) => day - p.day <= 2).map((p) => { const n = npcById(p.id); return n ? { id: p.id, n: n.n, f: p.f } : null; }).filter(Boolean);
  o.date = d.date && npcById(d.date.id) ? npcById(d.date.id).n : null;
  o.wars = W.wars.map((w) => ({ id: w.id, a: w.a, b: w.b, aN: famN(w.a), bN: famN(w.b), pc: !!w.pc, phase: w.phase, rule: w.ruleN, ruleD: w.ruleD, cause: w.cause, odds: w.odds || null,
    left: Math.max(0, Math.round((w.until - W.sec) / 60)), win: w.win ? famN(w.win) : null, bet: d.bets.find((x) => x.w === w.id) || null, mine: !!g && (w.a === g || w.b === g), prize: w.prize || 0,
    pa: g === 'hermes' ? Math.round(w.p * 100) : null, pvp: !!w.pvp, live: w.pvp ? (w.live || []).slice(-8) : null,
    score: w.pvp && w.score ? { a: w.score.a && w.score.a.n, b: w.score.b && w.score.b.n } : null, signed: !!(w.sign && w.sign[c.id]), canSign: myWar(c) === w && !(w.went || []).includes(c.id) }));
  o.tension = Object.entries(W.tension).filter(([, t]) => t >= 20).map(([k, t]) => { const [a, b] = k.split('|'); return { a: famN(a), b: famN(b), t: Math.round(t) }; }).sort((x, y) => y.t - x.t).slice(0, 5);
  o.meals = Object.entries(WD.MEALS).filter(([, M]) => !M.gift).map(([k, M]) => ({ k, n: M.n, d: M.d, cost: M.cost, fam: M.fam || null, ok: !M.fam || M.fam === g }));
  { const cr = carryOf(c); o.xenosGifts = Object.entries(WD.XENOS_GIFT).map(([k, G]) => ({ k, n: G.n, d: G.d, cost: G.cost, have: cr[k] || 0, needT: G.needT || 0 })); }
  o.shop = { pot: g === 'miach' ? 28 : repOf(c, 'miach') >= 40 ? 34 : null, msw: (() => { try { return require('./msword').shopView(c); } catch (_) { return null; } })(), mw: (() => { try { return require('./mwep').shopView(); } catch (_) { return null; } })(), hipot: hipotPrice(c), hipotK: wdOf(c).god === 'dian' ? 'm' : repOf(c, 'dian') >= 40 ? 'f' : 'o',
    heph: g === 'hephaestus' ? 1 : repOf(c, 'hephaestus') >= 50 ? 2 : null, goib: g === 'goibniu' ? 1 : repOf(c, 'goibniu') >= 30 ? 1.5 : null,
    band: I.bandOf(c.maxFloor || 1), disc: [0, 0, .1, .2][homeLv(c, 'forge')], slots: I.SLOTS, slotN: I.SLOTN };
  o.tavN = WD.TAVERN;
  Object.assign(o, H.merge('worldView', c)); // 外掛的畫面資料（school.js 學區）
  return o;
}
function priceKPreview(c, name) {
  let k = W.mkt[name] || 1; const g = c.wd && c.wd.god;
  if (g === 'soma') k *= 1.12; if (g === 'goibniu' && HARD.test(name)) k *= 1.15;
  return k * (1 + clamp(c.wd ? c.wd.guild : 0, -100, 100) / 1000);
}
function pcView(c, p) {
  const g = p.wd.god, on = !!p.online, l = p.loc || {};
  const st = !on ? '不在城裡' : l.town ? '在地面' : l.zone === 'arena' ? '在鬥技場' : l.f > 0 ? `B${l.f}` : '在街上';
  return { id: 'pc:' + A.pubId(p), pc: true, me: p.id === c.id, known: true, n: p.name, alias: p.wd.alias || '', fam: famN(g), famK: g, lv: p.lv || 1, tier: 0,
    wt: WD.WEAPN[p.wt] || '', st, dead: false, best: p.maxFloor || 1, mine: g === wdOf(c).god };
}
// 成長看得到（使用者 12-09）：這一級的偉業進度、最近幾次升級（第幾天）、三天內升過級
function npcGrowView(n) {
  const need = npcNeedOf(n), day = clock().day, H_ = (n.lvHist || []).filter(([, d]) => d >= 1);
  const cap = npcExcCap(n), den = cap < Infinity ? cap : need;
  return {
    prog: den < Infinity ? Math.round(clamp((n.exc || 0) / den, 0, 1) * 100) : null,
    soft: !!(NPC_SOFT_LV.has(n.lv || 1) && !npcGateOk(n)),
    gateLeft: n.gateDay ? Math.max(0, n.gateDay - day) : 0,
    lvHist: H_.slice(-4),
    upNew: n.lvAt != null && day - n.lvAt <= 3 ? day - n.lvAt : null,
  };
}
function npcView(c, n) {
  const d = wdOf(c), known = !!d.met[n.id] || (!!d.god && n.fam === d.god);
  const gath = n.st === 'dun' && jobOf(n) === 'gather';
  const st = { dun: n.trap ? `B${n.f}（被困在里維拉）` : gath ? `B${n.f} 採集中` : `B${n.f}${palTag(n)}`, tav: WD.TAVERN.n, town: '街上', hurt: '養傷中', exp: '遠征中', sos: `B${n.sosF}（受困，等待救援）`, dead: `殉職（第 ${n.died} 天・B${n.dieF}）`,
    work: `在${(WD.WORKPLACE[n.pers] || ['城裡'])[Math.floor(hashK(n.id) * (WD.WORKPLACE[n.pers] || ['']).length)]}打工`, guard: '駐守本部', train: '在訓練場特訓', party: '跟冒險者同行', abroad: n.abroad ? `在${WD.NATIONS[n.abroad.k].n}（約第 ${n.abroad.back} 天回來）` : '在國外' }[n.st] || '';
  if (!known) return { id: n.id, known: false, fam: n.fam === 'thanatos' ? '？？？' : famN(n.fam), lv: null, st: n.st === 'dead' ? st : '', dead: n.st === 'dead', wt: WD.WEAPN[n.wt] };
  let sig = null; try { sig = require('./npcsig').view(n); } catch (_) { /* */ }
  return { id: n.id, known: true, n: n.n, alias: n.alias, ruby: n.ruby, fam: n.fam === 'thanatos' ? '？？？' : famN(n.fam), famK: n.fam, lv: n.lv, tier: npcTier(n), wt: WD.WEAPN[n.wt], pers: WD.PERS[n.pers].n, style: n.style, intro: n.intro,
    st, stK: n.st, dead: n.st === 'dead', aff: Math.round(affOf(c, n)), best: n.best, mine: n.fam === d.god, ...npcGrowView(n), rn: WD.ROLEN[n.role] || '', role: n.role, ...CMD().cmdView(n), race: (require('./race').RACE[require('./race').npcRace(n)] || {}).n || '',
    sig: sig ? sig.n : '', sigK: sig ? sig.k : '', sigD: sig ? sig.d : '' };
}
H.on('view', (c) => {
  if (!c.wd) return {};
  ensure();
  const x = wx(c), v = { world: lightView(c) };
  const ver = W.ver + ':' + c.wd.ver;
  x.push++;
  // 有變化時立即送一次，平常每 30 次（約 15 秒）補送一次；避免 1000+ NPC 名冊每 2 秒狂灌遠端連線
  if (x.hv !== ver) { x.hv = ver; x.hvN = 1; }
  if (x.hvN > 0 || x.push % 30 === 1) { x.hvN = Math.max(0, (x.hvN || 0) - 1); v.wh = heavyView(c); }
  return v;
});

module.exports = { _enc: { pass: (c, n) => pass(c, n), rescue: (c, n) => rescue(c, n) }, _inCity: inCity, _nwScene: nwScene, _nat2: { natRanking, natRankNews, nwFoes, natPower, orPower, natGrow, natElites, natHunter, poachDaily, poachBack, natBuyDaily, NATK, poachEcho: (c) => poachEcho(c) }, _help: { cohunt: (c, n, t) => cohunt(c, n, t), helpTick: (c) => helpTick(c), dateMiss: (c) => dateMiss(c), convEcho: (c) => convEcho(c) }, _gol: { golHour, trapBelow, lordKill, DEEP_LORD_F, LORD_BOARD_F, lordsBoard, bossEcho: (c) => bossEcho(c), golEcho: (c) => golEcho(c) }, _need: NPC_NEED, _soft: { NPC_SOFT_GAP, NPC_GATE_DAYS, npcExcCap, clampNpcExc, npcGateTick, npcGateOk }, _grow: { npcGrowView, npcNear, npcLevel: (n) => npcLevel(n), lvEcho: (c) => lvEcho(c), nearEcho: (c) => nearEcho(c) }, _pals: { PAL, isLone, palChance, formGroup, palsOf, palSync, palTag, bondOf, npcHour: () => npcHour() }, _expn: { EXPN, healCost, feastCost: (g) => feastCost(g), feastEcho: (c) => feastEcho(c) }, _kit: { PEXP_KIT, kitCost, payFam: (c, v) => payFam(c, v) }, _up: { UPKEEP, TAX_R, upOf, upkeepOf, payUpkeep: (k, d) => payUpkeep(k, d), dueEcho: (c) => dueEcho(c), taxTake, taxEcho: (c) => taxEcho(c) }, _foe: { ADV, advLv, scaleFoe: (c, m, e) => scaleFoe(c, m, e), pvpBuff: (m) => pvpBuff(m), warFloor, cupFloor, warToughen }, _api: () => ({ joinFam, addFam, CONV_DAYS, natHunter, W, clock, DAY, HOUR, addNews, inbox, makeApplicant, mkNpc, famN, godN, chars, wdOf, repOf, addRep, affOf, addAff, npcById, pcMembers, npcMembers, famState, rnd, pick, clamp, fmt, fill, npcTitle, roleOf, addGuild }), _npcStats: (n) => npcStats(n), _npcGear: { rollNpcGearQ, npcGearQ, npcGearGrow, npcGearCap, rollNpcExc, NPC_SUM, NPC_SPAN, makeScouted, hire }, clock, weekTheme, ensure: () => ensure(), get W() { return W; }, genTitle, DAY, HOUR, _hourly: () => hourly(), _wx: wx, _pop: { popDaily: () => popDaily(), addFam: (k) => addFam(k), natRankBonus: () => natRankBonus(), POP, famArriveNotify, famArriveEcho: (c) => famArriveEcho(c) }, _nw: { nwStart: (k, kd) => nwStart(k, kd), nwHour: () => nwHour(), nwGo: (c) => nwGo(c), nwScore: (c, n) => nwScore(c, n), nwEnd: (e) => nwEnd(e), nwEcho: (c) => nwEcho(c), nwView: (c) => nwView(c), nwCheck: () => nwCheck(), nwSign: (c) => nwSign(c), nwFamRank: (e) => nwFamRank(e), nwNpcHour: (e) => nwNpcHour(e), NW, nwAuto: (c) => nwAuto(c), warSign: (c) => warSign(c), warAuto: (c) => warAuto(c), warGo: (c) => warGo(c), declareWar: (a, b, pc) => declareWar(a, b, pc), wx: (c) => wx(c), nwOnNotify, nwOnEcho: (c) => nwOnEcho(c) }, _wh: { WH_LAX, whHour: () => whHour(), whKill: (c) => whKill(c), whView: (c) => whView(c), whW: () => whW(), whEnd: (e) => whEnd(e), whEcho: (c) => whEcho(c), whFamRank: (e) => whFamRank(e), WHT, whOnNotify, whOnEcho: (c) => whOnEcho(c) }, _nat: { natDaily: () => natDaily(), natEvent: (f) => natEvent(f), natView: () => natView(), natW: () => natW() }, _exp: { expHour: () => expHour(), expReturn: (k, e) => expReturn(k, e), expEcho: (c) => expEcho(c), expDaily: () => expDaily(), expGoEcho: (c) => expGoEcho(c), expOutEcho: (c) => expOutEcho(c), EXP }, _fame: { rankView: (c) => rankView(c), fameTown: (c) => fameTown(c) }, _alias: { aliasBackfill: () => aliasBackfill(), denatus: () => denatus(), denEcho: (c) => denEcho(c) }, _name: { uniqueNpcName, usedNpcNames, nameDedupMig, rollNpcName }, _pvp: { famDuel: (w, l, a) => famDuel(w, l, a), famWar: (w) => famWar(w), warSend: (c) => warSend(c), PVP, pvpDeclare: (c, b) => pvpDeclare(c, b), pvpSnap: (k) => pvpSnap(k), pvpEnd: (w) => pvpEnd(w), pvpScore: (w, c, n) => pvpScore(w, c, n), arenaEnd: (c, won, why) => arenaEnd(c, won, why), lightView: (c) => lightView(c), heavyView: (c) => heavyView(c), warHour: () => warHour(), warEcho: (c) => warEcho(c), warSetEcho: (w, id) => warSetEcho(w, id), trialEcho: (c) => trialEcho(c), settleBets, betEcho: (c) => betEcho(c), warDecNotify, warDecEcho: (c) => warDecEcho(c), warForceNotify, warForceEcho: (c) => warForceEcho(c), warFightNotify, warFightEcho: (c) => warFightEcho(c), warAcceptNotify, warAcceptEcho: (c) => warAcceptEcho(c) }, _ml: { arenaStart: (c, m, o) => arenaStart(c, m, o), massUnits: (k, e) => massUnits(k, e), pcUnit: (o) => pcUnit(o), famPts: (k, n) => famPts(k, n), npcById: (id) => npcById(id), wx: (c) => wx(c) }, _pexp: { pexpJoin: (c, id, sp) => pexpJoin(c, id, sp), pexpEnd: (c, ok, w, b, k) => pexpEnd(c, ok, w, b, k), PEXP, PEXP_TITLE, pexpStart: (c, t, s, n, k, ids, cx) => pexpStart(c, t, s, n, k, ids, cx), pexpKill: (c) => pexpKill(c), pexpHour: () => pexpHour(), pexpTown: (c, f) => pexpTown(c, f), pexpGo: (c) => pexpGo(c), pexpView: (c) => pexpView(c), expDepth, soloSave, soloBack, CORPS, corpsCap: (c) => corpsCap(c), corpsPool: (c) => corpsPool(c), corpsPreview: (c, n) => corpsPreview(c, n), pexpOf: (c) => pexpOf(c), pexpRoot: (c) => pexpRoot(c), corpsOf: (x) => corpsOf(x), pexpMembers: (L, x) => pexpMembers(L, x), npcById: (id) => npcById(id), npcStats: (n) => npcStats(n), rosterOf: (n, s) => rosterOf(n, s) }, _theme: { themeFor, nowTip: (c, v) => nowTip(c, v) }, _whim: { whimNew: (c) => whimNew(c), whimTown: (c) => whimTown(c), whimBuy: (c, k) => whimBuy(c, k), whimProg: (c) => whimProg(c), whimDone: (c) => whimDone(c), whimEcho: (c) => whimEcho(c), whimOnHelp: (c) => whimOnHelp(c), whimHelpNpc: (n) => whimHelpNpc(n), whimHelpNeed: (g) => whimHelpNeed(g), WHIM_KIND, WHIM_DONE_TITLE, whimWk: () => whimWk() }, _eco: { ecoOf: (k) => ecoOf(k), ecoBounty: () => ecoBounty(), ecoRumor: () => ecoRumor(), ecoDaily: () => ecoDaily(), bountyHour: () => bountyHour(), ECO_LORD_TITLE, ecoEcho: (c) => ecoEcho(c), ecoKill: (c, m) => ecoKill(c, m), snatchEcho: (c) => snatchEcho(c), bountyNpcSnatch, buyExpEcho: (c) => buyExpEcho(c), bountyBuyExpire }, _esc: { escW, escNew, escHour, escTake, escTick, escHit, escFail, escDone, escHand, escEcho, ESC_KIND, ESC_TITLE }, _anom: { anomFloorMood, anomHour, anomDaily, applyAnom, anomEcho, ANOM_MOOD, anomOnNotify, anomOnEcho: (c) => anomOnEcho(c), anomEndNotify }, _philia: { philiaHour, philiaEnd, philiaEcho, philiaOnNotify, philiaOnEcho: (c) => philiaOnEcho(c), philiaOpenNotify, philiaOpenEcho: (c) => philiaOpenEcho(c), philiaEndNotify }, _funer: { funeralEcho, dieEcho: (c) => dieEcho(c), die }, _rv: { rvW, rvDonate, rvHour, rvEnd, rvKill, rvMods, rvView, rvCampMood, rvRaidMood, rvRaidEcho, rvRaidTownEcho, rvEndNotify, RV_HOLD_TITLE }, _b50: { b50W, b50Donate, b50View, b50Built, b50Arrive, b50CampMood, B50_TITLE }, _xen: { XENOS, xenD, xenW, answerOffer, ikelosAsk, xenosTown, xenosGAnswer, XENOS_G, xenosRoomTip, xenosRoomNudge, xenosTrade, xenosTradeOk, carryOf, xenosRaidStart, xenosRaidEnd, xenosRaidAnswer, xenosRaidHour, xenRaidEcho, xenRaidOnNotify, xenRaidOnEcho: (c) => xenRaidOnEcho(c), xenRaidEndNotify, XEN_TITLE, xenTrustTitle }, _recruit: { recruitHour, recruitEcho: (c) => recruitEcho(c), makeApplicant }, _harass: { harassDaily, harassEcho: (c) => harassEcho(c) }, _sos: { SOS, sosStart, sosHour, sosFound, sosTick, sosHelpers, sosView, sosFloorMood, sosEcho: (c) => sosEcho(c) }, _pack: { dropPack, packKill, packTown, packCoopCarry, packV, PACK_NEED, PACK_LIFE, PACK_MAX, PACK_TITLE } };
