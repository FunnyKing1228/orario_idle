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
const A = H.api;

// ---------------- 常數 ----------------
const DAY = 1800, HOUR = 75;      // 1 世界日 = 現實 30 分鐘；1 世界小時 = 75 秒
const TICK = 0.5;
const NPC_MIN = 46;               // 活著的 NPC 少於這個數，公會就會登錄新人
const NPC_NEED = { 1: 200, 2: 420, 3: 800, 4: 1500, 5: 3000, 6: Infinity };
const NPC_RANGE = { 1: [1, 7], 2: [5, 15], 3: [12, 25], 4: [20, 38], 5: [30, 50], 6: [40, 58], 7: [50, 65] };
const BIG = new Set(Object.keys(WD.FAMS).filter((k) => WD.FAMS[k].big));
const FACIL = ['storage', 'pharmacy', 'forge', 'training', 'guest'];
const HARD = /甲|鱗|牙|角|爪|殼|皮/;

const rnd = () => A.rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));
const r1 = (x) => Math.round(x * 10) / 10;
const famN = (k) => (WD.FAMS[k] ? WD.FAMS[k].n : '無所屬');
const godN = (k) => (WD.FAMS[k] ? WD.FAMS[k].god : '');

// ---------------- 執行時加進資料：地面的特殊區域（怪物祭會場、鬥技場）、敵對冒險者 ----------------
// 這些怪物都是 fixed（不吃樓層倍率），出現後由 world.js 依玩家的程度重新調整數值
Object.assign(D.MON, {
  w_foe: { n: '冒險者', lv: 1, hp: 45, atk: 9, def: 2, spd: 50, dex: 60, val: 0, fixed: 1 },
  w_ph1: { n: '逃走的銀背猩猩', lv: 1, hp: 30, atk: 6.5, def: 1, spd: 40, dex: 50, val: 0, fixed: 1 },
  w_ph2: { n: '逃走的洞窟蜥蜴', lv: 1, hp: 30, atk: 6.5, def: 1, spd: 40, dex: 50, val: 0, fixed: 1 },
  w_ph3: { n: '暴走的一角兔', lv: 1, hp: 30, atk: 6.5, def: 1, spd: 70, dex: 50, val: 0, fixed: 1 },
  w_ph4: { n: '迷路的狗頭人', lv: 1, hp: 30, atk: 6.5, def: 1, spd: 50, dex: 50, val: 0, fixed: 1 },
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
  w.fam = w.fam || {}; w.mkt = w.mkt || {}; w.wars = w.wars || []; w.tension = w.tension || {}; w.bounties = w.bounties || []; w.denQ = w.denQ || [];
  w.news = w.news || []; w.npcs = w.npcs || []; w.exp = w.exp || {}; w.stat = w.stat || { deaths: 0, rookies: 0, lvups: 0 }; w.warSeq = w.warSeq || 0;
  for (const [k, f] of Object.entries(WD.FAMS)) {
    const s = w.fam[k] = w.fam[k] || {};
    s.fund = s.fund || 0; s.pts = s.pts ?? f.pts;
    s.home = Object.assign({ hall: 0, storage: 0, pharmacy: 0, forge: 0, training: 0, guest: 0 }, f.home, s.home || {});
    s.warCd = s.warCd || 0;
  }
  for (const m of Object.keys(MAT_BASE)) if (!w.mkt[m]) w.mkt[m] = 1;
}

// ---------------- 新聞 ----------------
function addNews(s, k = 'w', loud = false) {
  const { day, h } = clock();
  W.news.push({ i: ++W.seq, d: day, h, s, k });
  if (W.news.length > 80) W.news.splice(0, W.news.length - 80);
  W.ver++;
  if (loud && LIVE) A.emit(s);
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
  return { id, n, fam, lv, wt, pers, style, intro, alias: alias || '', ruby: ruby || '', st: 'town', f: 0, left: 0, rest: 0,
    exc: Math.floor(rnd() * Math.min(NPC_NEED[lv], 1000) * .85), money: 300 * lv * lv, best: NPC_RANGE[lv][0], born: 1 };
}
function rangeOf(n) {
  const [lo, hi] = NPC_RANGE[n.lv] || NPC_RANGE[7], P = WD.PERS[n.pers];
  return P.risk >= 1.2 ? [lo + 1, hi + 2] : P.risk <= .75 ? [lo, Math.max(lo + 1, hi - 2)] : [lo, hi];
}
function chooseFloor(n) {
  const [lo, hi] = rangeOf(n), u = Math.pow(rnd(), 1 / WD.PERS[n.pers].risk);
  return Math.round(lo + u * (hi - lo));
}
const npcById = (id) => ensure().npcs.find((n) => n.id === id);
const alive = (n) => n && n.st !== 'dead';
const npcDesc = (n) => `${n.n}${n.alias ? `「${n.alias}」` : ''}`;
const isMember = (n, k) => n.fam === k && alive(n);

function npcLine(n, k, o = {}) {
  const L = WD.PERS[n.pers].L[k] || WD.PERS.friendly.L[k] || [''];
  return fill(pick(L), { n: n.n, ...o });
}

// 一個世界小時：每個 NPC 決定要做什麼
function npcHour() {
  const { h } = clock();
  for (const n of W.npcs) {
    if (n.st === 'dead' || n.st === 'exp') continue;
    const P = WD.PERS[n.pers];
    if (n.st === 'hurt') { if (--n.rest <= 0) n.st = 'town'; continue; }
    if (n.st === 'dun') {
      const [lo, hi] = rangeOf(n), x = clamp((n.f - lo) / Math.max(1, hi - lo), 0, 1.3);
      const pDie = .00013 * (.4 + 2.2 * x * x) * P.risk * (n.lv >= 4 ? .45 : 1) * (n.fam === 'thanatos' ? 0 : 1);
      const pHurt = .006 * (.5 + 1.5 * x) * P.risk;
      const r = rnd();
      if (r < pDie) { die(n, n.f, pick(['怪物群', '強化種', '突然崩落的通道', '來不及逃走的怪物宴會'])); continue; }
      if (r < pDie + pHurt) {
        n.st = 'hurt'; n.rest = 4 + Math.floor(rnd() * 12);
        if (rnd() < .35) addNews(fill(pick(WD.NEWS.hurt), { n: n.n, fam: famN(n.fam), f: n.f }), 'hurt');
        continue;
      }
      n.exc += (.6 + x) * (.8 + rnd() * .4);
      n.money += Math.round(15 * n.f * (.5 + rnd()));
      if (n.f <= D.MAX_FLOOR) for (const m of F_MATS[n.f] || []) W.mkt[m] = Math.max(.6, (W.mkt[m] || 1) - .004);
      if (n.f > n.best) { n.best = n.f; if (n.lv >= 3 && rnd() < .3) addNews(fill(pick(WD.NEWS.deep), { n: n.n, fam: famN(n.fam), f: n.f }), 'deep'); }
      if (rnd() < .15) n.f = clamp(n.f + (rnd() < .5 ? -1 : 1), 1, rangeOf(n)[1] + 2);
      if (--n.left <= 0) n.st = 'town';
      npcLevel(n);
      continue;
    }
    // 在地面：下地城、去酒館、休息
    const night = h < 5 || h >= 23, eve = h >= 17;
    const goP = night ? .06 : eve ? .14 : .32;
    if (n.fam !== 'thanatos' && rnd() < goP) { n.st = 'dun'; n.f = chooseFloor(n); n.left = 3 + Math.floor(rnd() * 8); continue; }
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
}
function npcLevel(n) {
  if (n.exc < (NPC_NEED[n.lv] || Infinity)) return;
  n.exc = 0; n.lv++; W.stat.lvups++;
  addNews(fill(pick(WD.NEWS.lvup), { n: n.n, fam: famN(n.fam), lv: n.lv }), 'lvup', n.lv >= 3);
  W.denQ.push({ t: 'npc', id: n.id, lv: n.lv });
  famPts(n.fam, 150 * n.lv);
  for (const c of chars()) if (affOf(c, n) >= 30) inbox(c, `你認識的 ${n.n} 升到了 Lv.${n.lv}！下次在酒館遇到記得恭喜他。`, 'loot ev');
}
function die(n, f, why) {
  n.st = 'dead'; n.died = clock().day; n.dieF = f; n.why = why; W.stat.deaths++;
  addNews(fill(pick(WD.NEWS.death), { n: n.n, fam: famN(n.fam), lv: n.lv, f }) + (why ? `（${why}）` : ''), 'death', true);
  (W.funerals = W.funerals || []).push({ id: n.id, d: clock().day + 1 });
  for (const c of chars()) {
    const a = affOf(c, n), mine = wdOf(c).god === n.fam;
    if (a >= 30 || mine) inbox(c, mine ? `【訃聞】眷族的家人 ${n.n} 在 B${f} 沒有回來……${godN(n.fam)}整晚都沒有睡。` : `【訃聞】你認識的 ${n.n} 在 B${f} 殉職了。（好感度 ${Math.round(a)}）`, 'danger ev');
  }
}
function registerRookie() {
  const smallW = { hestia: 0, loki: 2, freya: 0, hephaestus: 3, ganesha: 4, miach: 2, dian: 3, takemikazuchi: 3, hermes: 3, demeter: 4, soma: 4, apollo: 3, goibniu: 3, njord: 3, ishtar: 3, thanatos: 0 };
  const ks = Object.keys(smallW); let r = rnd() * ks.reduce((a, k) => a + smallW[k], 0), fam = 'ganesha';
  for (const k of ks) { r -= smallW[k]; if (r <= 0) { fam = k; break; } }
  const east = fam === 'takemikazuchi' || rnd() < .08;
  let name;
  for (let i = 0; i < 20; i++) {
    name = east ? (([s, g]) => `${s} ${g}`)(pick(WD.EAST)) : `${pick(WD.GIVEN)}・${pick(WD.FAMILY)}`;
    if (!W.npcs.some((n) => n.n === name)) break;
  }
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
const rankOf = (pts) => { let r = 'I'; for (const [k, v] of WD.FRANK) if (pts >= v) r = k; return r; };
const famState = (k) => ensure().fam[k];
function famPts(k, n) { const s = famState(k); if (!s) return; const before = rankOf(s.pts); s.pts = Math.max(0, Math.round(s.pts + n)); const after = rankOf(s.pts);
  if (after !== before && n > 0) addNews(`公會把${famN(k)}的等級從 ${before} 調升到 ${after}。`, 'fam', true); }
const npcMembers = (k) => ensure().npcs.filter((n) => isMember(n, k));
const pcMembers = (k) => chars().filter((o) => o.wd && o.wd.god === k);
const memberCap = (k) => { const h = famState(k).home; return [1, 2, 4, 6, 8][h.hall] + 2 * h.guest; };
function famPower(k) {
  let p = Math.sqrt(famState(k).pts) * 2;
  for (const n of npcMembers(k)) p += n.lv * n.lv * 10;
  for (const o of pcMembers(k)) p += (o.lv || 1) * (o.lv || 1) * 12;
  return Math.max(5, p);
}
const homeOf = (c) => { const g = wdOf(c).god; return g ? famState(g).home : null; };
const homeLv = (c, k) => { const h = homeOf(c); return h ? h[k] || 0 : 0; };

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

// ---------------- 加成（PERK）----------------
function perkStats(c, o) {
  const d = c.wd; if (!d) return;
  const add = (k, v) => { o[k] = (o[k] || 0) + v; };
  const g = d.god;
  if (g === 'takemikazuchi') add('masteryK', .25);
  if (g === 'loki') add('critDmg', .1);
  else if (g === 'freya') add('dropK', .2);
  else if (g === 'miach') add('potionHeal', .08);
  else if (g === 'takemikazuchi') add('block', .03);
  else if (g === 'hermes') add('travel', .2);
  else if (g === 'njord') add('travel', .15);
  else if (g === 'apollo' && W) { const p = clock().part; if (p === '晨' || p === '午') add('atkPct', .06); }
  if (g && W) { const t = famState(g).home.training; if (t) add('defPct', .03 * t); }
  if (d.meal && WD.MEALS[d.meal.k]) for (const [k, v] of Object.entries(WD.MEALS[d.meal.k].s)) add(k, v);
}
const keepFrac = (c) => { const d = c.wd; if (!d || !d.god) return 0; return Math.min(.8, (d.god === 'hestia' ? .5 : 0) + .15 * homeLv(c, 'storage')); };

// ---------------- 市場 ----------------
function priceK(c, name) {
  ensure();
  let k = 1;
  if (LIVE && W.mkt[name]) { k *= W.mkt[name]; W.mkt[name] = Math.max(.6, W.mkt[name] - .005); }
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
function bountyFloor() {
  const fs_ = chars().map((o) => o.maxFloor || 1);
  if (fs_.length && rnd() < .8) { const m = pick(fs_); return clamp(m - Math.floor(rnd() * 3), 1, D.MAX_FLOOR); }
  return 1 + Math.floor(rnd() * 12);
}
function newBounty() {
  const f = bountyFloor(), r = rnd(), issuers = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && k !== 'hestia');
  const fam = rnd() < .3 ? 'guild' : pick(issuers);
  const who = fam === 'guild' ? '公會' : famN(fam);
  const b = { id: 'b' + (++W.seq), f, fam, n: 0, rew: 0, prog: {}, npc: null, done: null, until: W.sec + DAY * (2 + Math.floor(rnd() * 2)) };
  if (r < .55) {
    const ks = [...new Set(D.FLOORS[f].areas.flatMap((a) => a.mons))], k = pick(ks);
    b.kind = 'kill'; b.k = k; b.n = 15 + Math.floor(rnd() * 5) * 5;
    b.rew = Math.round(b.n * monVal(k, f) * 3 / 10) * 10;
    b.txt = fill(pick(WD.BOUNTY_TXT.kill), { fam: who, m: D.MON[k].n, f });
    b.goal = `在 B${f} 打倒 ${D.MON[k].n} ${b.n} 隻`;
  } else if (r < .88) {
    const m = pick(F_MATS[f]);
    b.kind = 'mat'; b.m = m; b.n = 3 + Math.floor(rnd() * 6);
    b.rew = Math.round(MAT_BASE[m] * b.n * 4 / 10) * 10 + 200;
    b.txt = fill(pick(WD.BOUNTY_TXT.mat), { fam: who, m });
    b.goal = `交出「${m}」${b.n} 個`;
  } else {
    b.kind = 'elite'; b.n = 1 + (rnd() < .3 ? 1 : 0);
    b.rew = Math.round((1000 + f * 400) * b.n / 10) * 10;
    b.txt = fill(pick(WD.BOUNTY_TXT.elite), { fam: who, f });
    b.goal = `在 B${f} 以下打倒強化種 ${b.n} 隻`;
  }
  b.who = who;
  W.bounties.push(b);
}
function bountyHour() {
  for (const b of W.bounties) {
    if (b.done) continue;
    if (W.sec > b.until) { b.done = { exp: true }; continue; }
    // NPC 也在搶：同一層附近的 NPC 裡有一個「對手」在累積進度
    const here = W.npcs.filter((n) => n.st === 'dun' && Math.abs(n.f - b.f) <= 1 && !(b.kind === 'elite' && n.f < b.f));
    if (!here.length) continue;
    if (!b.npc || (!here.some((n) => n.id === b.npc.id) && rnd() < .25)) b.npc = { id: pick(here).id, p: b.npc ? b.npc.p * .5 : 0 };
    const n = npcById(b.npc.id); if (!here.includes(n)) continue;
    b.npc.p += b.kind === 'elite' ? (rnd() < .03 * n.lv ? 1 : 0) : b.n * (.04 + .03 * rnd());
    if (b.npc.p >= b.n) {
      b.done = { npc: n.id }; n.money += b.rew;
      addNews(`${n.n}（${famN(n.fam)}）搶先完成了懸賞「${b.goal}」，拿走了 ₣${fmt(b.rew)}。`, 'bounty');
    }
  }
  // 結束超過半天的拿掉；補到 4 個
  W.bounties = W.bounties.filter((b) => !b.done || (b.doneAt = b.doneAt || W.sec) > W.sec - DAY / 2);
  while (W.bounties.filter((b) => !b.done).length < 4) newBounty();
}
function bountyDone(c, b) {
  const g = wdOf(c).god, k = g === 'ganesha' ? 1.3 : 1, v = Math.round(b.rew * k);
  b.done = { cid: c.id, name: c.name }; b.doneAt = W.sec;
  addNews(`${c.name} 完成了懸賞「${b.goal}」！`, 'bounty');
  if (b.fam !== 'guild') addRep(c, b.fam, 5);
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
  return w;
}
function warHour() {
  for (const w of W.wars) {
    if (w.phase === 'done' || W.sec < w.until) continue;
    if (!w.pc) { resolveNpcWar(w); continue; }
    if (w.phase === 'ask') { w.phase = 'prep'; w.until = W.sec + DAY / 2; addNews(`${famN(w.b)}沒有回應，神會強行通過了宣戰。戰爭遊戲將在半天後開始。`, 'war', true); notifyFam(w.b, `【戰爭遊戲】神會強行通過了${godN(w.a)}的宣戰。半天後開戰——到時候在地面點「出陣」。`); }
    else if (w.phase === 'prep') { w.phase = 'fight'; w.until = W.sec + DAY; addNews(`【戰爭遊戲】${famN(w.a)} 對 ${famN(w.b)} 開戰了！城外的鬥技場擠滿了人。`, 'war', true); notifyFam(w.b, `【戰爭遊戲】開戰了！一個世界日內，在地面點「出陣」去鬥技場。沒有人出戰就算棄權。`); }
    else if (w.phase === 'fight') pcWarEnd(w, false, null, '沒有人出戰，判定棄權');
  }
  W.wars = W.wars.filter((w) => w.phase !== 'done' || w.doneAt > W.sec - DAY * 2);
}
function resolveNpcWar(w) {
  const winA = rnd() < w.p, win = winA ? w.a : w.b, lose = winA ? w.b : w.a;
  w.phase = 'done'; w.win = win; w.doneAt = W.sec;
  famPts(win, famState(lose).pts * .05 + 200); famPts(lose, -famState(lose).pts * .08);
  let extra = '';
  const cand = npcMembers(lose).filter((n) => n.lv <= 3 && n.st !== 'exp');
  if (cand.length && rnd() < .4) { const n = pick(cand); n.fam = win; extra = `${n.n} 依照約定改宗到了${famN(win)}。`; }
  const upset = (winA ? w.p : 1 - w.p) < .4;
  addNews(`【戰爭遊戲結果】${famN(win)} 打敗了 ${famN(lose)}！${upset ? '大冷門！' : ''}${extra}`, 'war', true);
  // 下注
  for (const c of chars()) {
    const d = wdOf(c), bet = d.bets.find((x) => x.w === w.id); if (!bet) continue;
    d.bets = d.bets.filter((x) => x !== bet); d.ver++;
    if ((bet.side === 'a') === winA) { const v = Math.round(bet.n * bet.odds); c.money += v; inbox(c, `【下注】${famN(win)}贏了！你押中了，拿到 ₣${fmt(v)}。`, 'loot ev'); }
    else inbox(c, `【下注】${famN(win)}贏了……你押的 ₣${fmt(bet.n)} 沒了。`);
  }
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
    const a = atk.includes('apollo') ? 'apollo' : pick(atk);
    const w = declareWar(a, k, true);
    w.prize = 8000 + 4000 * Math.max(...ms.map((o) => o.lv || 1));
    s.warCd = clock().day + 12;
    notifyFam(k, `【宣戰】${godN(a)}：「${pick(WD.FAMS[a].lines)}」——${famN(a)}向你的眷族提出了戰爭遊戲（${w.ruleN}）。賭注 ₣${fmt(w.prize)}。一天內決定接受或拒絕。`);
  }
}
function warFoes(a, n, baseLv, mult) {
  const ms = npcMembers(a).filter((x) => x.st !== 'exp').sort((x, y) => x.lv - y.lv);
  const list = [];
  for (let i = 0; i < n; i++) {
    const cap = i === n - 1;
    const src = cap ? ms[ms.length - 1] : i < ms.length - 1 ? ms[i] : null;
    list.push({ n: src ? src.n : `${famN(a)}的團員`, lv: src ? Math.min(src.lv, baseLv + 1) : baseLv, cap, mult, id: src && src.id });
  }
  return list;
}
function pcWarEnd(w, won, c, why) {
  w.phase = 'done'; w.doneAt = W.sec; w.win = won ? w.b : w.a;
  const k = w.b, s = famState(k), a = w.a;
  if (won) {
    const v = w.prize, toFund = Math.round(v * .6);
    s.fund += toFund; famPts(k, 600); famPts(a, -famState(a).pts * .06);
    let extra = '';
    const cand = npcMembers(a).filter((n) => n.lv <= 2 && n.st !== 'exp');
    if (cand.length && npcMembers(k).length < memberCap(k)) { const n = pick(cand); n.fam = k; extra = `${n.n} 依照約定改宗到了${famN(k)}。`; }
    addNews(`【戰爭遊戲結果】${famN(k)} 打敗了 ${famN(a)}！${c ? c.name + ' 一個人打穿了整個鬥技場。' : ''}${extra}`, 'war', true);
    for (const o of pcMembers(k)) {
      addRep(o, a, -15); addGuild(o, 8);
      for (const f of Object.keys(WD.FAMS)) if (f !== a && f !== k) addRep(o, f, 1);
      if (o === c) { o.money += v - toFund; wdOf(o).cnt.war = (wdOf(o).cnt.war || 0) + 1; }
      inbox(o, `【勝利】戰爭遊戲贏了！眷族資金 +₣${fmt(toFund)}${o === c ? `，你拿到 ₣${fmt(v - toFund)}` : ''}。${extra}`, 'loot ev');
    }
  } else {
    const pay = Math.round(w.prize * (why && (why.includes('拒絕') || why.includes('棄權')) ? .5 : .8));
    let left = pay; const fromFund = Math.min(s.fund, left); s.fund -= fromFund; left -= fromFund;
    const payer = c || pcMembers(k).sort((x, y) => y.money - x.money)[0];
    if (payer && left > 0) { const m = Math.min(payer.money, left); payer.money -= m; left -= m; }
    famPts(k, -s.pts * .1); famPts(a, 300);
    let extra = '';
    const mine = npcMembers(k).filter((n) => n.st !== 'exp');
    if (mine.length && !(why && why.includes('拒絕'))) { const n = pick(mine); n.fam = a; extra = `${n.n} 被${famN(a)}帶走了。`; }
    addNews(`【戰爭遊戲結果】${famN(a)} 贏了 ${famN(k)}。${why || ''}${extra}`, 'war', true);
    for (const o of pcMembers(k)) { addGuild(o, why && why.includes('拒絕') ? -2 : -3); inbox(o, `【敗北】${why || '戰爭遊戲輸了'}。賠款 ₣${fmt(pay)}（先從眷族資金扣）。${extra}`, 'danger ev'); }
  }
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
      for (const c of pcMembers(k)) inbox(c, `【遠征】${famN(k)}明天出發遠征。Lv.2 以上的成員可以出 10 瓶藥水當後援補給，回來時分戰利品。`, 'sys ev');
    } else if (e.st === 'gather' && day >= e.at) {
      e.st = 'away'; e.at = day + 3 + Math.floor(rnd() * 3);
      e.who = W.npcs.filter((n) => alive(n) && n.st !== 'hurt' && n.lv >= 3 && (n.fam === k || (k === 'loki' && n.fam === 'hephaestus' && rnd() < .5))).map((n) => n.id);
      for (const id of e.who) { const n = npcById(id); n.st = 'exp'; }
      addNews(`${famN(k)}的遠征隊（${e.who.length} 人）從巴別塔出發了。街上的人揮手送行。`, 'exp', true);
    } else if (e.st === 'away' && day >= e.at) expReturn(k, e);
  }
}
function expReturn(k, e) {
  const reached = e.target - Math.floor(rnd() * 4), dead = [], hurt = [];
  for (const id of e.who || []) {
    const n = npcById(id); if (!n || n.st === 'dead') continue;
    const r = rnd();
    if (r < (n.lv >= 5 ? .012 : .035)) { dead.push(n); n.st = 'dead'; n.died = clock().day; n.dieF = reached; n.why = '遠征'; W.stat.deaths++; continue; }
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
  // 後援的玩家
  for (const c of chars()) {
    const d = wdOf(c); if (d.exp !== e.id) continue;
    d.exp = null;
    const v = Math.round((2500 + 1500 * (c.lv || 1)) * (.7 + rnd() * .6) * (reached >= e.target ? 1.3 : 1));
    c.money += v;
    const m = pick([...F_MATS[Math.min(15, Math.max(1, c.maxFloor || 1))]]); const q = 2 + Math.floor(rnd() * 4);
    c.mats = c.mats || {}; if (m) c.mats[m] = (c.mats[m] || 0) + q;
    inbox(c, `【遠征分紅】遠征隊回來了！你分到 ₣${fmt(v)}${m ? `和「${m}」×${q}` : ''}。`, 'loot ev');
  }
  e.st = 'idle'; e.at = clock().day + 8 + Math.floor(rnd() * 7); e.who = []; e.last = { reached, dead: dead.length, hurt: hurt.length };
}

// ---------------- 怪物祭 ----------------
const PHILIA_MOD = 20, PHILIA_REM = 5;
function philiaHour() {
  const { day, h } = clock();
  if (day % PHILIA_MOD !== PHILIA_REM) { if (W.philia && W.philia.st !== 'done') philiaEnd(); return; }
  if (!W.philia || W.philia.day !== day) W.philia = { day, st: 'pre', kills: {}, names: {} };
  const P = W.philia;
  if (h >= 9 && P.st === 'pre') { P.st = 'open'; addNews('【怪物祭】甘尼許眷族主辦的怪物祭開幕了！東大街擠滿了攤販和觀眾。', 'philia', true); }
  if (h >= 12 && h < 20 && P.st === 'open') { P.st = 'on'; addNews('【怪物祭】出事了！馴養的怪物從籠子裡逃出來，衝上了東大街！在地面的冒險者請協助制伏！', 'philia', true);
    for (const c of chars()) if (c.loc && c.loc.town) A.log(c, 'danger ev', '【怪物祭】東大街傳來尖叫聲——怪物逃出來了！（在地面點「參戰」）'); }
  if (P.st === 'on' && h > 12 && h < 20 && rnd() < .5) {
    const n = pick(W.npcs.filter((x) => alive(x) && x.st !== 'exp' && x.st !== 'hurt' && x.fam !== 'thanatos'));
    if (n) addNews(`${n.n}（${famN(n.fam)}）在東大街制伏了${pick(['逃走的銀背猩猩', '暴走的一角兔', '迷路的狗頭人', '逃走的洞窟蜥蜴'])}。`, 'philia');
  }
  if (h >= 20 && P.st === 'on') philiaEnd();
}
function philiaEnd() {
  const P = W.philia; if (!P) return;
  P.st = 'done';
  for (const c of chars()) if (c.loc && c.loc.f === 0 && c.loc.zone === 'philia' && !c.trip) { A.log(c, 'sys ev', '怪物都抓回籠子裡了。怪物祭結束。'); A.toTown(c); }
  const top = Object.entries(P.kills).sort((a, b) => b[1] - a[1])[0];
  addNews(`【怪物祭】怪物祭落幕了。${top ? `制伏最多怪物的是 ${P.names[top[0]] || '某位冒險者'}（${top[1]} 隻）！甘尼許大聲宣布了他的名字三次。` : '這次沒有冒險者參戰，甘尼許眷族自己收拾了殘局。'}`, 'philia', true);
  if (top) { const c = chars().find((o) => o.id === top[0]); if (c) { const v = 3000; c.money += v; addRep(c, 'ganesha', 8); addGuild(c, 4); inbox(c, `【怪物祭】你是這次制伏最多怪物的人！甘尼許眷族送來獎金 ₣${fmt(v)}。`, 'loot ev'); } }
}

// ---------------- 地城現象 ----------------
function applyAnom() {
  for (const [f, F] of Object.entries(D.FLOORS)) F.areas.forEach((a, i) => { const b = BASE_RARE[f + ':' + i]; if (b != null && a.rare) a.rare[1] = b; });
  const an = W.anom; if (!an || an.st !== 'on') return;
  const S = WD.ANOM.find((x) => x.k === an.k); if (!S) return;
  for (const f of S.fl) D.FLOORS[f] && D.FLOORS[f].areas.forEach((a, i) => { if (a.rare && a.rare[0] === S.mon) a.rare[1] = BASE_RARE[f + ':' + i] * S.k2; });
}
function anomHour() {
  const an = W.anom;
  if (an && an.st === 'soon' && W.sec >= an.at) { an.st = 'on'; an.until = W.sec + DAY; applyAnom(); const S = WD.ANOM.find((x) => x.k === an.k); addNews(`【地城現象】${S.n}！（${S.d}，持續一天）`, 'anom', true); }
  else if (an && an.st === 'on' && W.sec >= an.until) { W.anom = null; applyAnom(); addNews('地城的異常現象平息了。', 'anom'); }
}
function anomDaily() {
  if (W.anom || rnd() > .2) return;
  const S = pick(WD.ANOM);
  W.anom = { k: S.k, st: 'soon', at: W.sec + DAY * (.5 + rnd() * .5) };
  for (const c of chars()) if (wdOf(c).god === 'hermes') inbox(c, `【赫爾墨斯的情報】「噓——明天左右，${S.n}。${S.d}。別說是我說的喔。」`, 'rare ev');
}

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
function denatus() {
  const q = W.denQ; W.denQ = [];
  const host = pick(WD.TITLE.host);
  if (!q.length) { addNews(`【神會】今天的神會沒有新升級的孩子。${host}提議改成喝酒大會，全場通過。`, 'den', true); return; }
  addNews(`【神會】巴別塔頂樓召開了神會，主持人是${host}。這次有 ${q.length} 位冒險者要命名。`, 'den', true);
  const seen = new Set();
  for (const e of q) {
    const key = e.t + e.id; if (seen.has(key)) continue; seen.add(key);
    if (e.t === 'npc') {
      const n = npcById(e.id); if (!alive(n)) continue;
      const tr = { hot: ['str'], cold: ['dex', 'dark'], timid: ['agi'], proud: ['str', 'dark'], gentle: ['help'], cunning: ['agi', 'dark'], greedy: ['rich'], serious: ['end'], friendly: ['end'], lazy: ['faint'] }[n.pers] || ['str'];
      const t = genTitle(n.wt, tr, n.lv); n.alias = t.title; n.ruby = t.ruby;
      addNews(`【神會】${n.n}（${famN(n.fam)}，Lv.${n.lv}）的二つ名：『${t.title}（${t.ruby}）』`, 'den', true);
    } else {
      const c = chars().find((o) => o.id === e.id); if (!c) continue;
      const d = wdOf(c), t = genTitle(A.gw(c).t, traitsOf(c), c.lv);
      const jokes = [];
      while (jokes.length < 2) { const j = fill(pick(WD.TITLE.joke), { w: WD.WEAPN[A.gw(c).t] || '劍', n: c.name.slice(0, 1) }); if (!jokes.includes(j)) jokes.push(j); }
      const g = d.god && WD.FAMS[d.god];
      d.alias = t.title; d.ruby = t.ruby; d.titles.push({ lv: c.lv, t: t.title, r: t.ruby, day: clock().day });
      d.titleNew = { title: t.title, ruby: t.ruby, lv: c.lv, host, jokes: jokes.map((j) => `${pick(WD.TITLE.host)}：${j}`), react: pick(WD.TITLE.react), god: g ? g.god : '', godLine: g ? g.den : '', hostLine: WD.FAMS[Object.keys(WD.FAMS).find((k) => WD.FAMS[k].god === host)]?.den || '' };
      d.ver++;
      addNews(`【神會】${c.name}（${famN(d.god)}，Lv.${c.lv}）的二つ名：『${t.title}（${t.ruby}）』`, 'den', true);
      A.log(c, 'feat', `✦ 神會結束了。你的二つ名是——『${t.title}（${t.ruby}）』`);
    }
  }
}

// ---------------- 每小時、每天 ----------------
function hourly() {
  const { h, day } = clock();
  if (h === 0) daily(day);
  npcHour();
  marketHour();
  bountyHour();
  tensionHour();
  warHour();
  philiaHour();
  anomHour();
  if (h === 12 && day % 7 === 0) denatus();
  // 公會補新人
  const n = W.npcs.filter(alive).length;
  if (n < NPC_MIN && rnd() < .25) registerRookie();
  // 死掉很久的從名冊拿掉（留 6 天當紀念）
  W.npcs = W.npcs.filter((x) => x.st !== 'dead' || day - x.died < 6);
  W.ver++;
}
function daily(day) {
  // 葬禮
  for (const f of W.funerals || []) if (f.d <= day) { const n = npcById(f.id); if (n) addNews(fill(pick(WD.NEWS.funeral), { n: n.n, fam: famN(n.fam), god: godN(n.fam), loc: WD.FAMS[n.fam] ? WD.FAMS[n.fam].loc : '公墓' }), 'death'); }
  W.funerals = (W.funerals || []).filter((f) => f.d > day);
  expDaily();
  anomDaily();
  pcWarCheck();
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
    for (const n of npcMembers(k)) s.fund += 120 * n.lv;
    if (day % 7 === 0 && !BIG.has(k)) { const r = { I: 0, H: 0, G: 0, F: .03, E: .03, D: .05, C: .05, B: .08, A: .08, S: .08 }[rankOf(s.pts)]; const tax = Math.floor(s.fund * r); if (tax > 0 && pcMembers(k).length) { s.fund -= tax; for (const c of pcMembers(k)) inbox(c, `公會向${famN(k)}收了這週的稅 ₣${fmt(tax)}（眷族等級 ${rankOf(s.pts)}）。`); } }
  }
  // 在地面的玩家領每日的東西
  for (const c of chars()) if (c.loc && c.loc.town) dailyClaim(c);
  // 緊張度自然消退一點；偶爾和解
  for (const k of Object.keys(W.tension)) { W.tension[k] = r1(W.tension[k] * .97); if (rnd() < .03 && W.tension[k] > 30) { const [a, b] = k.split('|'); W.tension[k] = r1(W.tension[k] * .5); addNews(fill(pick(WD.NEWS.calm), { a: godN(a), b: godN(b) }), 'fight'); } }
}
function dailyClaim(c) {
  const d = wdOf(c), { day } = clock();
  if (d.dc >= day || !d.god) return;
  d.dc = day; d.ver++;
  const h = famState(d.god).home, got = [];
  const pot = [0, 3, 6, 10][h.pharmacy] || 0; if (pot) { c.potions += pot; got.push(`回復藥水 ×${pot}`); }
  const st = [0, 1, 1, 2][h.forge] || 0; if (st) { c.ws = c.ws || {}; c.ws.enh = (c.ws.enh || 0) + st; c.invVer = (c.invVer || 0) + 1; got.push(`強化石 ×${st}`); }
  if (d.god === 'soma' && day - d.soma >= 3) { d.soma = day; const v = 300 * (c.lv || 1); c.money += v; got.push(`失敗作神酒的分紅 ₣${fmt(v)}`); }
  if (got.length) A.log(c, 'loot', `【${famN(d.god)}】今天的配給：${got.join('、')}。`);
}

// ---------------- 地下城裡的相遇 ----------------
function candidates(c) {
  const f = c.loc.f;
  if (LIVE) return W.npcs.filter((n) => n.st === 'dun' && Math.abs(n.f - f) <= 1);
  return W.npcs.filter((n) => alive(n) && n.st !== 'exp' && n.fam !== 'thanatos' && (([lo, hi]) => f >= lo - 1 && f <= hi)(rangeOf(n)));
}
function encGap(c) {
  const g = (240 + rnd() * 240) * (1 - .1 * homeLv(c, 'guest'));
  return wdOf(c).god === 'loki' ? g * .9 : g;
}
function encounter(c, p) {
  const d = wdOf(c), x = wx(c);
  let cs = candidates(c);
  if (d.date) { const dn = npcById(d.date.id); if (alive(dn) && dn.st !== 'exp' && dn.st !== 'hurt') { dn.st = 'dun'; dn.f = c.loc.f; dn.left = Math.max(dn.left, 3); cs = [dn]; } }
  if (!cs.length) { x.enc = 60 + rnd() * 60; return; }
  // 洛基眷族：常常遇到自家前輩
  if (d.god === 'loki' && rnd() < .3) { const ls = W.npcs.filter((n) => isMember(n, 'loki') && n.st !== 'exp' && n.st !== 'hurt'); if (ls.length) { const n = pick(ls); n.st = 'dun'; n.f = c.loc.f; n.left = Math.max(n.left, 2); cs = [n]; } }
  const n = pick(cs);
  n.f = c.loc.f;
  const first = meet(c, n);
  if (first) A.log(c, 'sys npc', `你遇到了 ${npcDesc(n)}（Lv.${n.lv}・${famN(n.fam)}・${WD.WEAPN[n.wt]}）。「${n.intro}」`);
  if (d.date && d.date.id === n.id) { d.date = null; d.ver++; A.log(c, 'sys npc', `${n.n} 照約定在 B${c.loc.f} 等你。「來了啊，走吧！」`); cohunt(c, n, 120); return; }
  const a = affOf(c, n), P = WD.PERS[n.pers], g = d.god;
  const hostile = a < -15 || relGod(c, n.fam) <= -30 || n.fam === 'thanatos';
  const calm = c.mons.length <= 1 && c.hp >= p.maxhp * .5 && !c.ev.cur && !c.ev.ask;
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
  A.log(c, 'sys npc', `${n.n} ${pick(WD.WEAPV[n.wt] || WD.WEAPV.sword)}，打倒了一隻怪物。${pick(['他朝你點了點頭。', '「喲。」', '他擦了擦汗，往更深處走去。', '你們擦身而過。'])}`);
  addAff(c, n, 1);
}
function cohunt(c, n, t) {
  const x = wx(c);
  x.help = { id: n.id, t, st0: c.stones, k: 0 };
  A.log(c, 'sys npc ev', `【相遇】${n.n}（Lv.${n.lv}）：「${npcLine(n, 'hunt')}」——一起狩獵一陣子。`);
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
  if (!c.mons.length || rnd() > .16 + .03 * n.lv) return;
  const m = pick(c.mons), frac = clamp(.15 + .1 * n.lv - .012 * c.loc.f, .1, .9);
  const dmg = Math.max(1, Math.round(m.maxhp * frac * (.8 + rnd() * .4)));
  m.hp -= dmg;
  A.log(c, 'me ally', `${n.n} ${pick(WD.WEAPV[n.wt] || WD.WEAPV.sword)}，${m.n} 受到 ${fmt(Math.min(dmg, dmg + m.hp))} 點傷害。`);
  if (m.hp <= 0) { m.hp = 0; h.k++; A.kill(c, m); }
}
function rescue(c, n) {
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
    A.log(c, 'loot ev', `${n.n}：「${npcLine(n, 'thank')}」（好感度大幅上升；回到地面時${famN(n.fam)}會送謝禮）`);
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
  const z = A.area(c), k = 2 + (rnd() < .5 ? 1 : 0);
  const line = n.fam === 'thanatos' ? '兜帽下的人看了你一眼，然後消失在黑暗裡。後面跟著一大群怪物——' : `${n.n}：「${npcLine(n, 'pass')}」`;
  A.log(c, 'danger ev', `【怪物轉嫁】${line}（${k} 隻怪物被引到你身上）`);
  for (let i = 0; i < k; i++) A.spawnK(c, pick(z.mons));
  addAff(c, n, -15); addRep(c, n.fam, -4);
  const d = wdOf(c); d.passed.push({ id: n.id, day: clock().day, f: c.loc.f }); if (d.passed.length > 5) d.passed.shift();
  if (n.fam !== 'thanatos') A.log(c, 'sys', `（回到地面後可以向公會檢舉 ${n.n}。）`);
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
    A.log(c, 'sys npc ev', `【情報】${n.n} 在地上畫了一張草圖：「往下的樓梯應該在這附近。」（B${f} 探索度 +${Math.round(add / D.exploreNeed(f) * 100)}%）`);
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
function offerTick(c) {
  const x = wx(c), o = x.offer; o.t -= TICK;
  if (o.t > 0) return;
  x.offer = null;
  const n = npcById(o.id); if (!alive(n)) return;
  if (o.k === 'duel') { addAff(c, n, -4); A.log(c, 'sys npc', `${n.n}：「哼，膽小鬼。」他轉身走了。`); }
  else A.log(c, 'sys npc', `${n.n} 失望地走開了。`);
}
function answerOffer(c, yes) {
  const x = wx(c), o = x.offer; if (!o) return '現在沒有要回答的事。';
  x.offer = null;
  const n = npcById(o.id); if (!alive(n)) return null;
  if (o.k === 'trade') {
    if (!yes) { A.log(c, 'sys npc', `你搖了搖頭。${n.n} 嘆了口氣走開了。`); return null; }
    if (c.potions < 1) return '你沒有藥水了。';
    c.potions--; c.money += o.p; addAff(c, n, 8); addRep(c, n.fam, 2);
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
    scaleFoe(c, m, { n: n.n, lv: n.lv, mult: 1, cap: false });
    m.duel = n.id; x.duel = { id: n.id, mid: m.id };
    A.log(c, 'danger ev', `你拔出武器。${n.n} 擺好了架式——決鬥開始！（HP 掉到 30% 以下就算輸）`);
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
function scaleFoe(c, m, e) {
  const b = D.MON[m.k], t = clamp(c.maxFloor || 1, 1, D.MAX_FLOOR), fk = D.floorK(t), LK = 1 + .1 * ((c.lv || 1) - 1);
  const lvM = clamp(1 + .15 * ((e.lv || 1) - (c.lv || 1)), .75, 1.6) * (e.mult || 1);
  const hpM = e.cap ? 1.8 : 1, atM = e.cap ? 1.2 : 1;
  m.hp = m.maxhp = Math.round(b.hp * fk * LK * lvM * hpM);
  m.atk = b.atk * fk * LK * lvM * atM; m.def = b.def * fk * LK; m.dex = b.dex * fk * (e.cap ? 1.2 : 1);
  m.lv = Math.max(1, t + (e.lv || 1) - 1 + (e.cap ? 2 : 0));
  m.n = e.n + (e.cap ? '（團長）' : '');
  m.wsc = true;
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
  for (const m of c.mons) {
    if (m.wsc) continue;
    if (m.k === 'w_foe' && x.arena) { const e = x.arena.list[x.arena.i] || x.arena.list[x.arena.list.length - 1]; scaleFoe(c, m, e); A.log(c, 'danger ev', `【第 ${x.arena.i + 1}/${x.arena.list.length} 戰】${m.n}（Lv.${e.lv}）走進了鬥技場。`); }
    else if (PH_MUL[m.k]) { const [hk, ak] = PH_MUL[m.k]; scaleFoe(c, m, { n: m.n, lv: 1, mult: 1 }); m.hp = m.maxhp = Math.round(m.maxhp * hk); m.atk *= ak; }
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
  A.log(c, 'danger ev', mode === 'war' ? `【戰爭遊戲】你走進了城外的鬥技場。看台上的眾神在歡呼。對手：${famN(o.fam)}，連戰 ${o.list.length} 場。`
    : `【入團考驗】${godN(o.fam)}：「讓咱看看你有幾兩重。」連戰 ${o.list.length} 場。`);
  return null;
}
function arenaEnd(c, won, why) {
  const x = wx(c), a = x.arena; if (!a) return;
  x.arena = null;
  const d = wdOf(c);
  if (a.mode === 'war') {
    const w = W.wars.find((y) => y.id === a.wid);
    if (w && w.phase === 'fight') pcWarEnd(w, won, c, won ? null : why || '出戰的冒險者倒下了');
  } else if (a.mode === 'trial') {
    if (won) { d.trial[a.fam] = true; A.log(c, 'feat', `【入團考驗】通過了！${godN(a.fam)}：「不錯嘛。想來的話，咱家的門是開著的。」（現在可以改宗到${famN(a.fam)}）`); addRep(c, a.fam, 10); }
    else { d.trialCd = W.sec + DAY; A.log(c, 'danger ev', `【入團考驗】失敗了。${why || ''}一天後可以再挑戰。`); }
  }
  d.ver++;
  if (won && c.loc.f === 0 && !c.trip) A.toTown(c);
}
function leaveSpecial(c, why) {
  const x = wx(c), d = wdOf(c);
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
H.on('priceK', (c, name) => priceK(c, name));

H.on('dungeonTick', (c, p) => {
  ensure();
  const d = wdOf(c), x = wx(c);
  x.ticks++;
  if (d.meal && !d.meal.used) { d.meal.used = true; d.ver++; }
  // 倒下時保住一部分：先記下背包
  if (keepFrac(c) > 0) x.snap = { s: c.stones, n: c.stoneN, b: { ...c.bag } };
  // 武御雷：熟練度 +25% 改由 stats 鉤子的 masteryK 處理（arts.js 支援）
  // 迪安凱特的高等回復藥：HP 25% 以下自動喝
  if (x.hipCd > 0) x.hipCd -= TICK;
  if (d.hipot > 0 && c.hp > 0 && c.hp < p.maxhp * .25 && !(x.hipCd > 0)) {
    const before = c.hp; c.hp = Math.min(p.maxhp, c.hp + p.maxhp * .6); d.hipot--; x.hipCd = 8; d.ver++;
    A.log(c, 'me', `你咬開高等回復藥的瓶塞一口喝乾（+${Math.round(c.hp - before)} HP，剩 ${d.hipot}）`);
  }
  if (c.loc.f === 0) { specialTick(c, p, x); return; }
  if (x.arena) arenaEnd(c, false, '離開了鬥技場');
  if (x.help) helpTick(c);
  if (x.rescue) rescueTick(c);
  if (x.offer) offerTick(c);
  if (x.duel) duelTick(c, p);
  if (x.help || x.rescue || x.offer || x.duel) return;
  if (d.date && x.enc > 15) x.enc = 15;
  x.enc -= TICK;
  if (x.enc > 0) return;
  x.enc = encGap(c);
  encounter(c, p);
});

H.on('kill', (c, m) => {
  ensure();
  const d = wdOf(c), x = wx(c), f = c.loc.f;
  // 懸賞進度
  for (const b of W.bounties) {
    if (b.done || b.kind === 'mat') continue;
    const hit = b.kind === 'kill' ? m.k === b.k && f === b.f : m.elite && f >= b.f;
    if (!hit) continue;
    b.prog[c.id] = (b.prog[c.id] || 0) + 1;
    if (b.prog[c.id] >= b.n) { const v = bountyDone(c, b); d.bpay.push({ g: b.goal, v }); A.log(c, 'loot q-named', `【懸賞】「${b.goal}」完成了！回到地面領 ₣${fmt(v)}。`); }
  }
  if (m.elite && d.god) famPts(d.god, 5);
  if (m.k === 'mino' && d.god) famPts(d.god, 60);
  // 決鬥贏了
  if (m.duel) { const n = npcById(m.duel); x.duel = null; if (alive(n)) { addAff(c, n, 10); addRep(c, n.fam, -1); d.cnt.duelWin = (d.cnt.duelWin || 0) + 1; A.log(c, 'loot ev', `${n.n} 單膝跪地：「${npcLine(n, 'dlose')}」（決鬥贏了）`); } }
  if (f === 0) {
    if (c.loc.zone === 'philia') { d.phK++; if (W.philia) { W.philia.kills[c.id] = (W.philia.kills[c.id] || 0) + 1; W.philia.names[c.id] = c.name; } }
    if (x.arena && m.k === 'w_foe') {
      x.arena.i++;
      if (x.arena.i >= x.arena.list.length) x.arena.win = true;
      else A.log(c, 'sys ev', `勝利！還剩 ${x.arena.list.length - x.arena.i} 場。`);
    }
  }
});

H.on('faint', (c) => {
  ensure();
  const x = wx(c), k = keepFrac(c);
  if (k > 0 && x.snap) {
    c.stones += Math.floor(x.snap.s * k); c.stoneN += Math.floor(x.snap.n * k);
    for (const [n, q] of Object.entries(x.snap.b)) { const v = Math.floor(q * k); if (v) c.bag[n] = (c.bag[n] || 0) + v; }
    const g = wdOf(c).god;
    A.log(c, 'loot', g === 'hestia' ? `赫斯緹雅衝進醫務室：「笨蛋！笨蛋笨蛋！……背包我幫你撿回來 ${Math.round(k * 100)}% 了啦！」` : `眷族倉庫的保險起了作用：背包的 ${Math.round(k * 100)}% 保住了。`);
  }
  x.snap = null;
  if (x.rescue) rescueFail(c, '你倒下了');
  x.help = null; x.offer = null; x.duel = null;
  if (x.arena) arenaEnd(c, false, '在鬥技場倒下了');
  if (c.loc.f === 0) leaveSpecial(c, '倒下了');
});

H.on('town', (c, fainted) => {
  ensure();
  const d = wdOf(c), x = wx(c);
  leaveSpecial(c, fainted ? '倒下了' : '離開了鬥技場');
  if (x.rescue) rescueFail(c, '你回到了地面');
  x.help = null; x.offer = null; x.duel = null;
  for (const t of d.thanks) { c.money += t.v; A.log(c, 'loot', `${famN(t.fam)}的 ${t.n} 在公會等你：「上次真的謝謝你。」收下了謝禮 ₣${fmt(t.v)}。`); }
  d.thanks = [];
  for (const b of d.bpay) { c.money += b.v; A.log(c, 'loot', `【懸賞】公會付了「${b.g}」的獎金 ₣${fmt(b.v)}。`); }
  d.bpay = [];
  if (d.meal && d.meal.used) d.meal = null;
  if (d.god === 'njord' && !d.meal && rnd() < .35) { d.meal = { k: 'fish', used: false }; A.log(c, 'loot', '尼約爾德扛著一籃魚經過：「拿去！下次下地城前吃！」（烤魚：下一趟 HP +8%、防禦 +4%）'); }
  if (d.date && d.date.day < clock().day - 1) d.date = null;
  dailyClaim(c);
  d.ver++;
});

H.on('update', (c) => {
  const d = wdOf(c), g = d.god && WD.FAMS[d.god];
  if (!g) return;
  if (rnd() < .45) A.log(c, 'sys npc', `${g.god}：「${pick(g.up)}」`);
  if (d.god === 'hestia' && rnd() < .3) { c.potions++; A.log(c, 'loot', '赫斯緹雅塞給你一袋炸馬鈴薯球和一瓶藥水：「打工的地方多給的！」'); }
});

H.on('levelUp', (c) => {
  ensure();
  const d = wdOf(c);
  W.denQ.push({ t: 'pc', id: c.id, lv: c.lv });
  addGuild(c, 5);
  if (d.god) { famPts(d.god, 300 * c.lv); addRep(c, d.god, 5); }
  if (d.god === 'apollo') { const v = 5000 * c.lv; c.money += v; A.log(c, 'loot', `阿波羅送來一大束花和賀禮 ₣${fmt(v)}：「美！太美了！」`); }
  addNews(`${c.name}（${famN(d.god)}）升到了 Lv.${c.lv}！下一次神會（第 ${nextDay(7, 0, 12)} 天）將決定二つ名。`, 'lvup');
  A.log(c, 'sys ev', `下一次神會在第 ${nextDay(7, 0, 12)} 天中午。眾神會替你取二つ名……祈禱不要太羞恥吧。`);
});

H.on('here', (c) => {
  if (!W || !c.loc || c.trip || c.loc.f === 0) return [];
  const d = wdOf(c), out = [];
  const st = (n) => ({ dun: `B${n.f} 狩獵中`, tav: `在${WD.TAVERN.n}`, town: '在街上', hurt: '養傷中', exp: '遠征中' })[n.st] || '';
  const L = c.loc.town ? W.npcs.filter((n) => n.st === 'tav' || n.st === 'town') : W.npcs.filter((n) => n.st === 'dun' && n.f === c.loc.f);
  L.sort((a, b) => (b.st === 'tav') - (a.st === 'tav') || (d.met[b.id] ? 1 : 0) - (d.met[a.id] ? 1 : 0) || b.lv - a.lv);
  for (const n of L.slice(0, c.loc.town ? 8 : 6)) {
    const known = !!d.met[n.id];
    out.push({ n: known ? npcDesc(n) : `陌生的${WD.WEAPN[n.wt]}使`, st: n.st, sub: `Lv${known ? n.lv : '?'}・${n.fam === 'thanatos' ? '？？？' : famN(n.fam).replace('眷族', '')}・${st(n)}` });
  }
  return out;
});

H.on('worldLoad', (dir, world) => {
  WORLD = world; LIVE = true;
  const file = path.join(dir, 'world.json');
  try { if (fs.existsSync(file)) { W = JSON.parse(fs.readFileSync(file, 'utf8')); normalize(W); } } catch (e) { console.error('world.json 讀不到，重新建立世界', e.message); W = null; }
  if (!W) freshWorld();
  applyAnom();
  if (!W.bounties.filter((b) => !b.done).length) for (let i = 0; i < 4; i++) newBounty();
  for (const c of Object.values(world.chars)) initChar(c);
});
H.on('worldSave', (dir) => {
  if (!W) return;
  const file = path.join(dir, 'world.json');
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.writeFileSync(file + '.tmp', JSON.stringify(W));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('世界存檔失敗', e.message); }
});
H.on('worldTick', (world) => {
  WORLD = world; ensure();
  const h0 = Math.floor(W.sec / HOUR);
  W.sec += TICK;
  if (Math.floor(W.sec / HOUR) !== h0) hourly();
});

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
      const why = joinWhy(c, k); if (why) return why;
      if (d.convAt && W.sec < d.convAt) return `改宗之後要等 3 個世界日（還要約 ${Math.ceil((d.convAt - W.sec) / 60)} 分鐘）。`;
      if (busy(d.god) && W.wars.some((w) => w.pc && w.b === d.god && w.phase !== 'done')) return '戰爭遊戲進行中，不能改宗。';
      const old = d.god;
      addRep(c, old, -20);
      A.log(c, 'sys npc', `${godN(old)}：「${old === 'hestia' ? '……嗚。你要走了嗎？……去吧。要是被欺負了，隨時回來。' : '……是嗎。保重。'}」`);
      joinFam(c, k, false);
      d.convAt = W.sec + DAY * 3;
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
      c.money -= v; famState(d.god).fund += v; famPts(d.god, v / 500);
      A.log(c, 'loot', `你捐了 ₣${fmt(v)} 給${famN(d.god)}的眷族資金。`);
      return null;
    }
    case 'w_home': {
      if (!d.god) return '你還沒有眷族。';
      const k = String(m.k), Hm = WD.HOME[k]; if (!Hm) return '沒有這個設施。';
      const s = famState(d.god), lv = s.home[k] || 0;
      const max = k === 'hall' ? Hm.max : Math.min(Hm.max, s.home.hall + 1);
      if (lv >= max) return k === 'hall' ? '本部已經是最高級了。' : '要先擴建本部才能再往上蓋。';
      const cost = Hm.cost[lv]; if (s.fund < cost) return `眷族資金不夠（要 ₣${fmt(cost)}）。`;
      s.fund -= cost; s.home[k] = lv + 1; famPts(d.god, cost / 200);
      const nm = k === 'hall' ? Hm.lvN[lv + 1] : `${Hm.n} Lv.${lv + 1}`;
      addNews(`${famN(d.god)}的本部擴建了：${nm}。戈布紐眷族的工匠忙了一整天。`, 'fam', true);
      for (const o of pcMembers(d.god)) A.log(o, 'loot', `【本部】${nm} 完工了！${Hm.d(lv + 1)}。`);
      return null;
    }
    case 'w_pot': {
      const e = inTownOnly(c); if (e) return e;
      const price = d.god === 'miach' ? 28 : repOf(c, 'miach') >= 40 ? 34 : 0; if (!price) return '米亞赫的藥舖只賣給成員和熟客（聲望 40）。';
      const q = num(m.n, 1, 9999); if (c.money < q * price) return '法利不夠。';
      c.money -= q * price; c.potions += q; addRep(c, 'miach', Math.min(2, q / 50));
      A.log(c, 'loot', `米亞赫藥草堂：買了 ${q} 瓶回復藥水（₣${fmt(q * price)}）。「謝謝惠顧……真的很謝謝。」`);
      return null;
    }
    case 'w_hipot': {
      const e = inTownOnly(c); if (e) return e;
      const price = d.god === 'dian' ? 360 : repOf(c, 'dian') >= 40 ? 600 : 0; if (!price) return '迪安凱特的高等回復藥只賣給成員和熟客（聲望 40）。';
      const q = num(m.n, 1, 10); if (d.hipot + q > 10) return '最多帶 10 瓶。'; if (c.money < q * price) return '法利不夠。';
      c.money -= q * price; d.hipot += q; addRep(c, 'dian', q * .5);
      A.log(c, 'loot', `迪安凱特治療院：買了 ${q} 瓶高等回復藥（₣${fmt(q * price)}）。「歡迎再來——最好是受了重傷再來。」`);
      return null;
    }
    case 'w_meal': {
      const e = inTownOnly(c); if (e) return e;
      const k = String(m.k), M = WD.MEALS[k]; if (!M || M.gift) return '沒有這道菜。';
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
      const cost = Math.round((src === 'hephaestus' ? 3000 : 1200) * band * k * disc);
      if (c.money < cost) return `要 ₣${fmt(cost)}。`;
      c.money -= cost;
      let it = null;
      if (src === 'hephaestus' && rnd() < .08) it = I.makeNamed(A.R, c.maxFloor || 1);
      if (!it) it = I.makeItem(A.R, { slot, sub: slot === 'weapon' ? (c.wt || 'dagger') : undefined, band, q: src === 'hephaestus' ? 'rare' : 'fine', f: 0 });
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
      const w = W.wars.find((x) => x.id === m.war && !x.pc && x.phase === 'bet'); if (!w) return '這場戰爭遊戲不能下注了。';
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
        pcWarEnd(w, false, c, '拒絕了戰爭遊戲，支付賠款');
        return null;
      }
      w.phase = 'prep'; w.until = W.sec + DAY / 2;
      addNews(`${famN(w.b)}接受了${godN(w.a)}的戰爭遊戲！半天後在城外的鬥技場開戰。`, 'war', true);
      notifyFam(w.b, `【戰爭遊戲】${c.name} 代表眷族接受了挑戰。半天後開戰。`);
      return null;
    }
    case 'w_wargo': {
      const e = inTownOnly(c); if (e) return e;
      const w = W.wars.find((x) => x.pc && x.b === d.god && x.phase === 'fight'); if (!w) return '現在沒有要打的戰爭遊戲。';
      if (w.fighter && w.fighter !== c.id) { const o = chars().find((y) => y.id === w.fighter); if (o && o.loc && o.loc.f === 0) return `${o.name} 正在鬥技場裡奮戰。`; }
      w.fighter = c.id;
      return arenaStart(c, 'war', { wid: w.id, fam: w.a, list: warFoes(w.a, 5, c.lv || 1, 1) });
    }
    case 'w_philia': {
      if (!W.philia || W.philia.st !== 'on') return '現在沒有怪物在街上。';
      const err = enterSpecial(c, 'philia'); if (err) return err;
      A.log(c, 'danger ev', '【怪物祭】你衝上東大街。攤販的帳篷倒了一地，觀眾在尖叫——怪物就在前面！');
      return null;
    }
    case 'w_rumor': {
      const e = inTownOnly(c); if (e) return e;
      if (c.money < 30) return '一杯麥酒要 ₣30。';
      c.money -= 30;
      const s = rumorText(c), r = revealOne(c);
      d.rumor = { s, n: r ? r.n : null, day: clock().day }; d.ver++;
      A.log(c, 'sys npc', `【${WD.TAVERN.n}】隔壁桌的冒險者壓低聲音：「${s}」`);
      return null;
    }
    case 'w_treat': {
      const e = inTownOnly(c); if (e) return e;
      if (!alive(n) || n.st !== 'tav') return '他不在酒館裡。';
      const gift = !!m.gift, cost = gift ? 600 : 80, P = WD.PERS[n.pers], key = n.id + (gift ? 'g' : 'd');
      if (d.treat[key] === clock().day) return gift ? '今天已經送過禮了。' : '今天已經請過他喝酒了。';
      if (c.money < cost) return '法利不夠。';
      c.money -= cost; d.treat[key] = clock().day;
      for (const k of Object.keys(d.treat)) if (d.treat[k] < clock().day - 3) delete d.treat[k];
      const likes = P.like === (gift ? 'gift' : 'drink');
      addAff(c, n, (gift ? 12 : 5) * P.k * (likes ? 1.5 : 1));
      A.log(c, 'sys npc', `${gift ? '你送了一份禮給' : '你請'} ${n.n}${gift ? '' : '喝了一杯'}。「${npcLine(n, gift ? 'gift' : 'drink')}」（好感度 ${Math.round(affOf(c, n))}）`);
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
        const old = n.fam; n.fam = d.god; addRep(c, old, -8);
        A.log(c, 'loot ev', `${n.n}：「${npcLine(n, 'yes')}」——${n.n} 改宗到了${famN(d.god)}！`);
        addNews(fill(pick(WD.NEWS.convert), { n: n.n, from: famN(old), to: famN(d.god), god: godN(d.god) }), 'fam', true);
      } else { addAff(c, n, -3); A.log(c, 'sys npc', `${n.n}：「${npcLine(n, 'no')}」`); }
      return null;
    }
    case 'w_date': {
      if (!alive(n) || n.st === 'exp' || n.st === 'hurt') return '他現在沒空。';
      if (affOf(c, n) < 30) return `好感度要 30 以上（現在 ${Math.round(affOf(c, n))}）。`;
      d.date = { id: n.id, day: clock().day };
      A.log(c, 'sys npc', `你跟 ${n.n} 約好下次一起下地城。「好啊，到時候見！」`);
      return null;
    }
    case 'w_offer': return answerOffer(c, !!m.yes);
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
      if (c.potions < 10) return '要出 10 瓶藥水當補給。';
      c.potions -= 10; d.exp = ex.id; ex.sup.push(c.id);
      A.log(c, 'sys ev', `你把 10 瓶藥水交給遠征隊。「辛苦了！回來分你一份！」`);
      return null;
    }
    case 'w_seen': if (m.k === 'title') d.titleNew = null; if (m.k === 'inbox') d.inbox = []; return null;
  }
  return '不知道要做什麼。';
}
function joinFam(c, k, first) {
  const d = wdOf(c), old = d.god, F = WD.FAMS[k];
  // 主神之間的關係會影響你在其他眷族眼中的印象
  for (const [o, rv] of Object.entries(F.rel || {})) d.rep[o] = r1(clamp((d.rep[o] || 0) + rv * .25 - (old ? ((WD.FAMS[old].rel || {})[o] || 0) * .25 : 0), -100, 100));
  d.god = k; d.rep[k] = Math.max(d.rep[k] || 0, 20); d.trial[k] = false; d.exp = null; d.ver++;
  famPts(k, 20);
  A.log(c, 'feat', `✦ ${F.god}：「${pick(F.lines)}」——你成為了${F.n}的一員。`);
  A.log(c, 'sys', `【眷族加成：${F.perk.n}】${F.perk.d}`);
  if (first) addNews(`${c.name} 加入了${F.n}。${F.god}：「${pick(F.lines)}」`, 'fam', true);
}
function rumorText(c) {
  const ns = W.npcs.filter(alive), n = pick(ns) || { n: '某人' }, fam = pick(Object.keys(WD.FAMS).filter((k) => k !== 'thanatos'));
  const ms = Object.entries(W.mkt).sort((a, b) => b[1] - a[1]);
  const hi = ms[0] ? ms[0][0] : '魔石', lo = ms[ms.length - 1] ? ms[ms.length - 1][0] : '魔石';
  const hp = hostilePairs(), pair = hp.length ? pick(hp) : ['loki', 'freya'];
  // 有資料的優先：赫爾墨斯的人看得到異常
  if (W.anom && W.anom.st === 'soon' && rnd() < .5) { const S = WD.ANOM.find((x) => x.k === W.anom.k); return `我有預感……${S.n}。${S.d}。`; }
  const t = pick(WD.RUMOR);
  return fill(t, { f: 3 + Math.floor(rnd() * 10), fam: famN(fam), god: godN(fam), n: n.n, a: famN(pair[0]), b: famN(pair[1]), m: t.includes('行情很差') ? lo : hi });
}
function revealOne(c) {
  const d = wdOf(c), un = W.npcs.filter((n) => alive(n) && !d.met[n.id] && n.fam !== 'thanatos');
  if (!un.length) return null;
  const n = pick(un); d.met[n.id] = 1; d.ver++;
  A.log(c, 'sys', `（你記住了一個名字：${npcDesc(n)}，${famN(n.fam)}，Lv.${n.lv}。冒險者名冊更新了。）`);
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
    meal: d.meal ? WD.MEALS[d.meal.k].n : '', hipot: d.hipot };
  if (!d.god) v.pick = Object.keys(WD.FAMS).filter((k) => WD.START_FAMS.includes(k) || !joinWhy(c, k)).map((k) => famCard(c, k));
  if (d.titleNew) v.title = d.titleNew;
  const w = d.god && W.wars.find((y) => y.pc && y.b === d.god && y.phase !== 'done');
  if (w) v.war = { id: w.id, a: w.a, aN: famN(w.a), god: godN(w.a), phase: w.phase, rule: w.ruleN, ruleD: w.ruleD, cause: w.cause, prize: w.prize, left: Math.max(0, Math.round(w.until - W.sec)) };
  if (x.offer) { const n = npcById(x.offer.id); v.offer = { k: x.offer.k, n: n ? n.n : '', p: x.offer.p, t: Math.ceil(x.offer.t) }; }
  if (x.help) { const n = npcById(x.help.id); v.help = { n: n ? n.n : '', t: Math.ceil(x.help.t), k: x.help.k }; }
  if (x.rescue) { const n = npcById(x.rescue.id); v.rescue = { n: n ? n.n : '', t: Math.ceil(x.rescue.t) }; }
  if (x.duel) { const n = npcById(x.duel.id); v.duel = { n: n ? n.n : '' }; }
  if (x.arena) v.arena = { mode: x.arena.mode, i: x.arena.i, n: x.arena.list.length, fam: famN(x.arena.fam) };
  if (W.philia && W.philia.st === 'on') v.philia = { on: true, k: d.phK, left: Math.max(0, 20 - h), here: c.loc.f === 0 && c.loc.zone === 'philia' };
  if (d.god === 'hermes' && c.ev && !c.loc.town && !c.ev.cur && !c.ev.ask) v.intel = Math.max(0, Math.round(c.ev.cd));
  return v;
}
function famCard(c, k) {
  const F = WD.FAMS[k], s = famState(k);
  return { k, n: F.n, god: F.god, dom: F.dom, spec: F.spec, loc: F.loc, pers: F.pers, perk: F.perk, join: F.join.d, rank: rankOf(s.pts), pts: Math.round(s.pts),
    size: npcMembers(k).length + pcMembers(k).length, big: !!F.big, line: pick(F.lines) };
}
function heavyView(c) {
  const d = wdOf(c), { day, h, part } = clock(), g = d.god;
  const o = { ver: W.ver + ':' + d.ver };
  const nd = nextDay(7, 0, 12), np = nextDay(PHILIA_MOD, PHILIA_REM, 9);
  o.cal = { day, h, part, den: nd, denIn: realMin(nd - day + (12 - h) / 24), philia: np, philiaIn: realMin(np - day + (9 - h) / 24), dayMin: DAY / 60,
    exps: Object.entries(W.exp).map(([k, e]) => ({ k, n: famN(k), st: e.st, at: e.at, target: e.target, last: e.last || null, sup: d.exp === e.id, n2: (e.who || []).length })),
    anom: W.anom && (W.anom.st === 'on' || g === 'hermes') ? { ...WD.ANOM.find((x) => x.k === W.anom.k), st: W.anom.st } : null,
    stat: W.stat };
  o.news = W.news.slice(-50).reverse();
  o.inbox = d.inbox.slice().reverse();
  o.guild = d.guild;
  o.fams = Object.keys(WD.FAMS).filter((k) => !WD.FAMS[k].hidden).map((k) => ({ ...famCard(c, k), rep: Math.round(repOf(c, k)), rel: relGod(c, k), why: joinWhy(c, k), trial: !!WD.FAMS[k].join.trial, passed: !!d.trial[k],
    exp: W.exp[k] ? W.exp[k].st : null }));
  if (g) {
    const F = WD.FAMS[g], s = famState(g);
    o.my = { k: g, n: F.n, god: F.god, dom: F.dom, pers: F.pers, loc: F.loc, perk: F.perk, line: pick(F.lines), fund: s.fund, pts: Math.round(s.pts), rank: rankOf(s.pts), big: !!F.big,
      next: (WD.FRANK.find(([, v]) => v > s.pts) || [null, null])[1], cap: memberCap(g),
      home: Object.entries(WD.HOME).map(([k, Hm]) => { const lv = s.home[k] || 0, max = k === 'hall' ? Hm.max : Math.min(Hm.max, s.home.hall + 1);
        return { k, n: Hm.n, lv, lvN: k === 'hall' ? Hm.lvN[lv] : `Lv.${lv}`, d: Hm.d(lv), nd: lv < Hm.max ? Hm.d(lv + 1) : '', cost: lv < Hm.max ? Hm.cost[lv] : null, can: lv < max, lock: lv < Hm.max && lv >= max }; }),
      pcs: pcMembers(g).map((o2) => ({ n: o2.name, lv: o2.lv || 1, alias: o2.wd.alias, me: o2 === c, on: !!o2.online })),
      npcs: npcMembers(g).map((n) => npcView(c, n)),
      exp: W.exp[g] && W.exp[g].st === 'gather' ? { ok: (c.lv || 1) >= 2 && d.exp !== W.exp[g].id, done: d.exp === W.exp[g].id, target: W.exp[g].target } : null };
  }
  o.titles = d.titles;
  o.bounties = W.bounties.map((b) => ({ id: b.id, kind: b.kind, txt: b.txt, goal: b.goal, rew: Math.round(b.rew * (g === 'ganesha' ? 1.3 : 1)), have: b.kind === 'mat' ? Math.min(b.n, (c.mats || {})[b.m] || 0) : Math.min(b.n, b.prog[c.id] || 0), n: b.n, f: b.f,
    left: Math.max(0, Math.round((b.until - W.sec) / 60)), done: b.done ? (b.done.exp ? '過期了' : b.done.cid ? `${b.done.name} 完成` : b.done.npc ? `${(npcById(b.done.npc) || {}).n || 'NPC'} 搶先完成` : '結束') : null,
    rival: b.npc && !b.done ? { n: d.met[b.npc.id] ? (npcById(b.npc.id) || {}).n : '某個冒險者', pct: Math.min(99, Math.round(b.npc.p / b.n * 100)) } : null }));
  o.market = Object.keys(W.mkt).filter((m) => MAT_BASE[m]).map((m) => ({ m, f: MAT_F[m], base: MAT_BASE[m], k: W.mkt[m], p: Math.round(MAT_BASE[m] * priceKPreview(c, m)), have: ((c.mats || {})[m] || 0) }))
    .sort((a, b) => (a.f || 99) - (b.f || 99) || a.base - b.base);
  o.roster = W.npcs.map((n) => npcView(c, n));
  o.tavern = W.npcs.filter((n) => n.st === 'tav').map((n) => npcView(c, n));
  o.rumor = d.rumor;
  o.passed = d.passed.filter((p) => day - p.day <= 2).map((p) => { const n = npcById(p.id); return n ? { id: p.id, n: n.n, f: p.f } : null; }).filter(Boolean);
  o.date = d.date && npcById(d.date.id) ? npcById(d.date.id).n : null;
  o.wars = W.wars.map((w) => ({ id: w.id, a: w.a, b: w.b, aN: famN(w.a), bN: famN(w.b), pc: !!w.pc, phase: w.phase, rule: w.ruleN, ruleD: w.ruleD, cause: w.cause, odds: w.odds || null,
    left: Math.max(0, Math.round((w.until - W.sec) / 60)), win: w.win ? famN(w.win) : null, bet: d.bets.find((x) => x.w === w.id) || null, mine: !!g && (w.a === g || w.b === g), prize: w.prize || 0,
    pa: g === 'hermes' ? Math.round(w.p * 100) : null }));
  o.tension = Object.entries(W.tension).filter(([, t]) => t >= 20).map(([k, t]) => { const [a, b] = k.split('|'); return { a: famN(a), b: famN(b), t: Math.round(t) }; }).sort((x, y) => y.t - x.t).slice(0, 5);
  o.meals = Object.entries(WD.MEALS).filter(([, M]) => !M.gift).map(([k, M]) => ({ k, n: M.n, d: M.d, cost: M.cost, fam: M.fam || null, ok: !M.fam || M.fam === g }));
  o.shop = { pot: g === 'miach' ? 28 : repOf(c, 'miach') >= 40 ? 34 : null, hipot: g === 'dian' ? 360 : repOf(c, 'dian') >= 40 ? 600 : null,
    heph: g === 'hephaestus' ? 1 : repOf(c, 'hephaestus') >= 50 ? 2 : null, goib: g === 'goibniu' ? 1 : repOf(c, 'goibniu') >= 30 ? 1.5 : null,
    band: I.bandOf(c.maxFloor || 1), disc: [0, 0, .1, .2][homeLv(c, 'forge')], slots: I.SLOTS, slotN: I.SLOTN };
  o.tavN = WD.TAVERN;
  return o;
}
function priceKPreview(c, name) {
  let k = W.mkt[name] || 1; const g = c.wd && c.wd.god;
  if (g === 'soma') k *= 1.12; if (g === 'goibniu' && HARD.test(name)) k *= 1.15;
  return k * (1 + clamp(c.wd ? c.wd.guild : 0, -100, 100) / 1000);
}
function npcView(c, n) {
  const d = wdOf(c), known = !!d.met[n.id];
  const st = { dun: `B${n.f}`, tav: WD.TAVERN.n, town: '街上', hurt: '養傷中', exp: '遠征中', dead: `殉職（第 ${n.died} 天・B${n.dieF}）` }[n.st] || '';
  if (!known) return { id: n.id, known: false, fam: n.fam === 'thanatos' ? '？？？' : famN(n.fam), lv: null, st: n.st === 'dead' ? st : '', dead: n.st === 'dead', wt: WD.WEAPN[n.wt] };
  return { id: n.id, known: true, n: n.n, alias: n.alias, ruby: n.ruby, fam: n.fam === 'thanatos' ? '？？？' : famN(n.fam), famK: n.fam, lv: n.lv, wt: WD.WEAPN[n.wt], pers: WD.PERS[n.pers].n, style: n.style, intro: n.intro,
    st, stK: n.st, dead: n.st === 'dead', aff: Math.round(affOf(c, n)), best: n.best, mine: n.fam === d.god };
}
H.on('view', (c) => {
  if (!c.wd) return {};
  ensure();
  const x = wx(c), v = { world: lightView(c) };
  const ver = W.ver + ':' + c.wd.ver;
  x.push++;
  if (x.hv !== ver || x.push % 8 === 1) { x.hv = ver; v.wh = heavyView(c); }
  return v;
});

module.exports = { clock, ensure: () => ensure(), get W() { return W; }, genTitle, DAY, HOUR, _hourly: () => hourly(), _wx: wx };
