// 歐拉麗・文字掛機版（fun 分支）：組隊（NPC 隊友、仇恨、隊友 AI）和里維拉（B18 安全樓層）
// 樓層主歌利亞在 boss.js。資料在 partydata.js。規格見 ARCH2.md 第 1、2 節。
//
// 隊伍的資料都在 c.party：
//   ids  下一趟要帶的隊友（NPC id，最多 3 位，在地面編隊）
//   mem  這一趟實際跟著的隊友（出發時從名單複製數值；倒下的留在清單裡標 ko）
//   down 倒下回地面休養的隊友 { id: 到什麼時候（世界時間秒）}
//   res  還沒看過的樓層主結算（boss.js 寫入）
// 隊友只在玩家「離開地面」時編成，回到地面就解散（下次出發再從名單重組，數值也跟著 W 的名單更新）。
// 能力成長：隊友打的傷害、打倒的怪都不會讓玩家的能力成長（成長只在 arts.strike／monAct 裡算玩家自己的行動）。
'use strict';
const D = require('./data');
const PD = require('./partydata');
const H = require('./hooks');
const Instant = require('./instant');
const E = require('./engine'); // engine 在 module.exports 之後才 require 這裡
let A = null; const AR = () => A || (A = require('./arts'));
let B = null; const BO = () => B || (B = require('./boss'));
let CQ = null; const CO = () => CQ || (CQ = require('./coop')); // 真人組隊

const TICK = .5;
const RAND_TG = Number(process.env.RAND_TG || .4); // 怪物不看仇恨、隨便挑一個人打的機率（亂戰）
const rnd = () => H.api.rnd();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pick = (a) => a[Math.floor(rnd() * a.length)];
const log = (c, cls, s) => E.log(c, cls, s);
const on = (o, k) => !!(o && o[k] && o[k].t > 0);

// ---------------- 時間：模擬器可以覆寫 > W 的世界時間 > 真實時間 ----------------
let clockOver = null;
function now() {
  if (clockOver) return clockOver();
  const wt = H.api.worldTime;
  if (typeof wt === 'function') { try { const t = wt(); if (t && isFinite(t.sec)) return t.sec; } catch (e) { /* W 還沒好 */ } }
  return Date.now() / 1000;
}
const clockKind = () => (clockOver ? 's' : typeof H.api.worldTime === 'function' ? 'w' : 'r');
function today() {
  const wt = H.api.worldTime;
  if (!clockOver && typeof wt === 'function') { try { const t = wt(); if (t && t.day) return t.day; } catch (e) { /* */ } }
  return Math.floor(now() / 1800) + 1;
}
// 新聞：W 有 news 就用（會進新聞欄並廣播），沒有就直接廣播
function news(s) {
  if (typeof H.api.news === 'function') { try { H.api.news(s, 'boss'); return; } catch (e) { /* */ } }
  if (H.api.emit) H.api.emit(s);
}
const event = (c, id, type, data) => { try { H.run('partyEvent', c, id, type, data || {}); } catch (e) { console.error('partyEvent', type, e && e.message); } };

// ---------------- 角色清單（伺服器的 world.chars；模擬器和測試用 init 時記下來的）----------------
let WORLD = null;
const CH = new Map();
const chars = () => (WORLD ? Object.values(WORLD.chars) : [...CH.values()]);

// ---------------- 隊友名單：W 的 partyRoster（模擬器可以覆寫）----------------
let rosterOver = null;
const normWt = (w) => (PD.WT[w] ? w : PD.WT_ALIAS[w] || 'sword');
function normNpc(n) {
  if (!n || n.id == null || !n.n) return null;
  const st = {};
  for (const k of E.STAT_KEYS) st[k] = Math.max(0, Number(n.st && n.st[k]) || 0);
  return { id: String(n.id), n: String(n.n).slice(0, 16), lv: clamp(Math.floor(Number(n.lv) || 1), 1, 7),
    tier: clamp(Math.floor(Number(n.tier) || 0), 0, 4), fam: n.fam ? String(n.fam) : '',
    wt: normWt(n.wt), role: PD.ROLE[n.role] ? n.role : 'back', st, pers: n.pers || '', line: n.line ? String(n.line) : '', alias: n.alias || '', src: n.src || '',
    sig: n.sig ? String(n.sig) : '', sigD: n.sigD ? String(n.sigD) : '',
    gq: Math.max(.5, Number(n.gq) || 1) };
}
function roster(c) {
  let L;
  try { L = rosterOver ? rosterOver(c) : H.run('partyRoster', c); } catch (e) { console.error('partyRoster', e && e.message); L = null; }
  if (!Array.isArray(L)) return [];
  const seen = new Set(), out = [];
  for (const x of L) { const n = normNpc(x); if (n && !seen.has(n.id)) { seen.add(n.id); out.push(n); } }
  return out;
}

// ---------------- 隊友的戰鬥數值：跟真實玩家同一套 engine.stats（無 ALLY_K／職責暗修）----------------
// 能力用 n.st；裝用 synthGear（該級實戰詞條與強化裝，無神匠被動）。完整保留爆傷、破甲、格擋、減傷、吸血與連斬。
function allyStats(n, c) {
  const lv = Math.max(1, n.lv | 0), q = n.gq > 0 ? n.gq : 1;
  const wt = n.wt === 'mage' ? 'staff' : (n.wt || 'sword');
  const st = n.st || {};
  const ghost = {
    id: '_ally', lv, wt, st: {
      str: Math.max(0, Number(st.str) || 0), end: Math.max(0, Number(st.end) || 0),
      dex: Math.max(0, Number(st.dex) || 0), agi: Math.max(0, Number(st.agi) || 0),
      mag: Math.max(0, Number(st.mag) || 0),
    },
    base: { str: 0, end: 0, dex: 0, agi: 0, mag: 0 },
    eq: PD.synthGear(lv, q, wt, n.role),
    arts: { nm: {}, st: {}, cd: {}, king: 0 },
    hp: 1e9, // 避免低血被動干擾面板
  };
  const p = E.stats(ghost), T = PD.GEAR_TIER[Math.min(7, lv)] || PD.GEAR_TIER[1];
  const t = PD.WT[normWt(n.wt)] || PD.WT.sword;
  let bb = { atkK: 1, defK: 1, hpK: 1 };
  if (c && n.id) { try { bb = require('./bond').allyBondBonus(c, n.id) || bb; } catch (_) { /* */ } }
  return {
    maxhp: Math.round(p.maxhp * bb.hpK), atk: Math.round(p.atk * bb.atkK), matk: Math.round(p.matk * bb.atkK), def: Math.round(p.def * bb.defK), spd: p.spd, dex: p.dex, crit: p.crit,
    critDmg: p.critDmg || .5, pen: p.pen || 0, block: p.block || 0, dr: p.dr || 0,
    ev: p.ev || 0, leech: Math.min(.12, T.leech || 0), regen: p.regen || 0, spdExtra: p.spdExtra || 0,
    gap: t.gap,
  };
}
const allyPotInit = (lv) => ({
  potions: 6 + Math.max(1, lv | 0) * 3,
  hiPot: (lv | 0) >= 5 ? 3 : (lv | 0) >= 4 ? 1 : 0,
});
function mkAlly(n, c) {
  const pots = allyPotInit(n.lv);
  const a = { ...n, cd: {}, fx: {}, atb: rnd() * .5, ko: false, dmg: 0, heal: 0, kills: 0, doing: '待命', saveCd: 0, chatCd: 10 + Math.floor(rnd() * 15), ...pots };
  a.kit = PD.kitOf(a);
  try { require('./npcsig').ensure(a); } catch (_) { /* */ }
  a.s = allyStats(a, c); a.hp = a.s.maxhp;
  return a;
}

// ---------------- 角色資料（新角色、舊存檔都會呼叫，可以重複呼叫）----------------
function init(c) {
  if (!c || typeof c !== 'object') return;
  const p = c.party && typeof c.party === 'object' && !Array.isArray(c.party) ? c.party : {};
  p.ids = Array.isArray(p.ids) ? p.ids.map(String).slice(0, PD.PARTY_MAX) : [];
  p.mem = Array.isArray(p.mem) ? p.mem.filter((a) => a && a.id && a.st && PD.ROLE[a.role]) : [];
  for (const a of p.mem) {
    a.wt = normWt(a.wt); a.cd = a.cd || {}; a.fx = a.fx || {};
    if (!a.kit || !a.kit.k) a.kit = PD.kitOf(a);
    const pots = allyPotInit(a.lv);
    if (!(a.potions >= 0)) a.potions = pots.potions;
    if (!(a.hiPot >= 0)) a.hiPot = pots.hiPot;
    if (!(a.chatCd >= 0)) a.chatCd = 10;
    a.s = allyStats(a, c); if (!(a.hp >= 0)) a.hp = a.s.maxhp; a.hp = Math.min(a.hp, a.s.maxhp);
  }
  // 遠征補位舊 bug：倒下的後援堆在 mem 裡（曾出現 29/4）。前線只留還站著的，最多 PARTY_MAX
  if (p.mem.length > PD.PARTY_MAX) p.mem = p.mem.filter((a) => !a.ko).slice(0, PD.PARTY_MAX);
  p.down = p.down && typeof p.down === 'object' ? p.down : {};
  if (!Array.isArray(p.gone)) p.gone = [];
  if (p.res === undefined) p.res = null;
  if (c.loc && c.loc.town) { p.mem = []; p.gone = []; }   // 在地面就不該有隨行的隊友（舊存檔、當機時存的）
  c.party = p;
  // 樓層主是全伺服器共用的物件：存檔裡的是舊的複本，載入時拿掉（boss.js 會在大廳裡重新放回去）
  if (Array.isArray(c.mons)) c.mons = c.mons.filter((m) => !(m && m.ext));
  if (c.id != null) CH.set(c.id, c);
  return c;
}

// ---------------- 小工具 ----------------
const alive = (c) => (c.party ? c.party.mem.filter((a) => !a.ko) : []);
const inDun = (c) => !!(c.loc && !c.loc.town);
function inParty(id) {
  id = String(id);
  return chars().some((c) => c.party && inDun(c) && c.party.mem.some((a) => a.id === id && !a.ko));
}
// 仇恨的 key：一般的怪是每個玩家自己的（me／隊友 id）；樓層主是全伺服器共用的，要加上玩家 id
const tkey = (c, m, who) => (m.ext || m.co ? (who === 'me' ? 'p:' + c.id : 'a:' + c.id + ':' + who) : who);
// 玩家的仇恨倍率：盾衛流派的節點、防禦姿態
function meK(c) {
  const sn = (c.arts && c.arts.sn) || {};
  let k = 1 + .25 * Object.keys(sn).filter((x) => x[0] === 'g' && x[1] === '_').length;
  if (c.arts && on(c.arts.st, 'guard')) k *= 1.5;
  return k;
}
function agOf(c, m) {
  if (m.co && !m.ext) { if (!m.ag || m.ag._c !== 'g') m.ag = { _c: 'g' }; return m.ag; } // 真人組隊：整場共用一張表
  if (m.ag && m.ag._c === (m.ext ? 'x' : c.id)) return m.ag;
  if (m.ext) { m.ag = m.ag || { _c: 'x' }; return m.ag; }
  // 第一次：前衛的初始仇恨比較高
  const ag = m.ag = { _c: c.id, me: PD.ME_START * meK(c) };
  for (const a of alive(c)) ag[a.id] = PD.ROLE[a.role].start;
  return ag;
}
function addThreat(c, m, who, v) {
  if (!m || !(v > 0)) return;
  const ag = agOf(c, m), k = tkey(c, m, who);
  if ((m.ext || m.co) && ag[k] == null) ag[k] = who === 'me' ? PD.ME_START * meK(c) : PD.ROLE[(c.party.mem.find((a) => a.id === who) || { role: 'back' }).role].start;
  ag[k] = (ag[k] || 0) + v;
}
// 玩家打中（arts.strike 呼叫）：累積仇恨；樓層主記傷害
function onPlayerHit(c, m, d) {
  if (m.ext) BO().credit(c, null, d);
  if (m.co) CO().credit(c, m, d);
  m.eng = 1; // 跟你纏鬥中（護衛委託：比較不會轉去打委託人）
  if (!m.ext && !m.co && !alive(c).length) return;
  addThreat(c, m, 'me', d * meK(c));
}
// 目前這隻怪在打誰（null＝玩家）
function topOf(c, m) {
  if (m.co && !m.ext) { const u = CO().top(c, m); return u && u.c === c ? u.a : null; } // 真人組隊：只回自己的 NPC 隊友
  const al = alive(c);
  if (!al.length) return null;
  const ag = agOf(c, m);
  let best = null, bv = ag.me || 0;
  for (const a of al) { const v = ag[a.id] || 0; if (v > bv) { bv = v; best = a; } }
  return best;
}
// 前線前衛還站著＝有坦；遠征先鋒也算「有人護著」（擋傷在 expsquad.takenK）
function frontsOf(c) { return alive(c).filter((a) => a.role === 'front'); }
function vanCover(c) {
  try { return !!require('./expsquad').vanOk(c); } catch (_) { return false; }
}
// 怪物要打誰（arts.monAct 呼叫）；沒有隊友就一定是玩家（而且不吃亂數，跟單人時完全一樣）
function target(c, m, rel) {
  if (m.ext) return null;
  if (m.co && CO().inInst(c)) return CO().target(c, m, rel, rnd, RAND_TG);
  const al = alive(c);
  if (!al.length) return null;
  if (rel && rel.tg === 'weak') {
    const p = E.stats(c);
    let best = null, bv = c.hp / p.maxhp;
    for (const a of al) { const v = a.hp / a.s.maxhp; if (v < bv) { bv = v; best = a; } }
    m.tgt = best ? best.id : 'me';
    return best;
  }
  const fronts = frontsOf(c);
  const covered = fronts.length > 0 || vanCover(c);
  let tg = topOf(c, m);
  // 亂戰：有前衛時優先砸坦，少點玩家（以前含玩家均勻抽，坦等於白帶）
  if (!(m.taunt > 0) && rnd() < RAND_TG) {
    if (fronts.length) {
      const r = rnd();
      if (r < .75) tg = pick(fronts);
      else if (r < .95) tg = pick(al);
      else tg = null;
    } else {
      const r = Math.floor(rnd() * (al.length + 1));
      tg = r < al.length ? al[r] : null;
    }
  }
  // 仇恨在你身上、但前衛還在：有機會被坦擋下來
  if (!tg && !(m.taunt > 0) && fronts.length && rnd() < .5) tg = pick(fronts);
  // W5：25 層以後更常衝你——有坦／先鋒護著就少硬鎖
  const deepForce = fronts.length ? .08 : covered ? .15 : .3;
  if (tg && !(m.taunt > 0) && c.loc && c.loc.f >= 25 && rnd() < deepForce) tg = null;
  m.tgt = tg ? tg.id : 'me';
  return tg;
}
function tgName(c, m) {
  if (m.ext) return BO().tgName(c);
  if (m.co && CO().inInst(c)) return CO().tgName(c, m);
  if (!alive(c).length) return null;
  const t = topOf(c, m);
  return t ? t.n : '你';
}
// 挑釁：把眼前所有怪的注意力拉到自己身上（who：'me' 或隊友物件）
function taunt(c, who) {
  const key = who === 'me' ? 'me' : who.id;
  for (const m of c.mons) {
    const ag = agOf(c, m);
    const top = Math.max(0, ...Object.entries(ag).filter(([k]) => k !== '_c').map(([, v]) => v || 0));
    ag[tkey(c, m, key)] = top * 1.2 + 30;
    m.taunt = 6;
  }
  if (who === 'me') {
    c.arts.cd.taunt = PD.TAUNT.cd;
    const esc = c.wd && c.wd.esc && c.wd.esc.on;
    log(c, 'me', esc ? `【護衛】你大喝一聲，把怪物從${c.wd.esc.who}身邊拉回來！` : '你大喝一聲，把怪物的注意力全部拉到自己身上！');
  }
  else { who.cd.taunt = PD.TAUNT.cd; log(c, 'ally', `${who.n} 舉起武器大吼：「看這邊！」——怪物轉向了 ${who.n}。`); }
}

// ---------------- 成長：隊友替你擋掉的攻擊 ----------------
// 有隊友時，怪物的攻擊會分散到每個人身上，玩家被打、閃避的次數會少很多（耐久、敏捷長不起來）。
// 所以「自己被打／閃開」那一下的耐久、敏捷成長照人數補回來，讓每小時的成長跟單人差不多（不會更快：sim 校準）。
const SHARE_K = Number(process.env.SHARE_K || .35);
const HSHARE = Number(process.env.HSHARE || 2);
const HP_N = Number(process.env.HP_N || .55);   // 每多一位 NPC 隊友，新出現的怪 HP +55%（確保組隊時每隻怪都夠你出手交鋒）
// 同一場戰鬥裡除了自己的人數（真人組隊時算整場；不然就是自己的 NPC 隊友）
const nOth = (c) => { const n = CO().others(c); return n == null ? Math.min(PD.PARTY_MAX, alive(c).length) : n; }; // 學區實習可能帶很多學生：出怪和成長補償最多照一般隊伍（3 人）算
// 加權：NPC 隊友（比較弱）和真人隊友各算各的（真人的權重用 sim --humans 校準，讓每個人分到的怪和單人差不多）
// 真人：怪的數量跟人數成正比（2 人 = 同時在場上限、出怪速度都 ×2），每隻的 HP 照單人（HP_H = 0）
const HP_H = Number(process.env.HP_H || 0), CAP_H = Number(process.env.CAP_H || 1), RATE_H = Number(process.env.RATE_H || 1);
const wOth = (c, kn, kh) => { const n = nOth(c); if (!n) return 0; const h = CO().humans(c); return (n - (h - 1)) * kn + (h - 1) * kh; };
const hpK = (c) => 1 + wOth(c, HP_N, HP_H);
// 組隊全能力補償：隊友分掉部分出手與清怪節奏時，把玩家自己每次出手／施法的成長補齊到與單刷平級（單刷 n=0 恆為 1）
const HALL = Number(process.env.HALL || .25);
const NPC_ALL = Number(process.env.NPC_ALL || .42);
function gainK(c, k) {
  const h = CO().humans(c); // 戰力差很多的隊伍靠壓等（coop.syncK）拉平，補償照一般隊伍給
  const n = c.party || h > 1 ? nOth(c) : 0;
  if (!n) return 1;
  const nNpc = Math.max(0, n - (h - 1));
  const all = (h > 1 ? 1 + HALL * Math.pow(h - 1, .6) : 1) * (nNpc > 0 ? 1 + NPC_ALL * Math.pow(nNpc, .55) : 1);
  if (k !== 'end' && k !== 'agi') return all;
  // 真人隊友搶的是同一份仇恨（平分），補得比 NPC 多
  return all * (1 + SHARE_K * nNpc + (h > 1 ? HSHARE * Math.pow(h - 1, .45) : 0));
}

// ---------------- 出怪：人多怪多，但每個人分到的不會變多（引擎呼叫）----------------
const CAP_N = Number(process.env.CAP_N || .65);
// NPC 隊友：1 位 +1、2–3 位 +2（讓雙人／三人隊有足夠目標出手）；真人隊友：每多一位，多一整份區域上限
const capAdd = (c, z) => { const n = nOth(c); if (!n) return 0; const h = CO().humans(c); return Math.round((n - (h - 1)) * CAP_N + .01) + Math.round((h - 1) * CAP_H * ((z && z.cap) || 1)); };
const rateK = (c) => 1 / (1 + wOth(c, .85, RATE_H));
// 自動挑戰：隊友的 HP 也要到門檻（倒下的不算）
const ready = (c, pct) => alive(c).every((a) => a.hp / a.s.maxhp * 100 >= pct - 1e-9) && CO().ready(c, pct);
const restDone = (c) => alive(c).every((a) => a.hp >= a.s.maxhp);
function regen(c, k) { for (const a of alive(c)) a.hp = Math.min(a.s.maxhp, a.hp + a.s.maxhp * k * TICK); }
function restTick(c, p, k) { regen(c, k); for (const a of alive(c)) { cool(a); a.fx = {}; a.doing = '休息'; } }

// ---------------- 隊友的回合（引擎在玩家出手之後、怪物出手之前呼叫）----------------
function cool(a) {
  for (const k of Object.keys(a.cd)) { a.cd[k] -= TICK; if (a.cd[k] <= 0) delete a.cd[k]; }
  if (a.saveCd > 0) a.saveCd -= TICK;
  if (a.chatCd > 0) a.chatCd -= TICK;
}
function banterLine(kind, pers) {
  const B = PD.BANTER && PD.BANTER[kind];
  if (!B) return '';
  if (Array.isArray(B)) return pick(B);
  const pool = (pers && B[pers] && B[pers].length && rnd() < .75) ? B[pers] : (B._ || []);
  return pool.length ? pick(pool) : '';
}
function banter(c, a, kind, minGap = 24000) {
  if (!a || a.ko || a.chatCd > 0) return false;
  const t = Date.now();
  if (t - (c._pChatAt || 0) < minGap) return false;
  const line = banterLine(kind, a.pers);
  if (!line) return false;
  a.chatCd = 45; c._pChatAt = t;
  log(c, 'ally', `${a.n}：${line}`);
  return true;
}
function tryDrinkPot(c, a) {
  if (!a || a.ko || !(a.hp > 0) || a.cd.pot > 0 || on(a.fx, 'stun')) return false;
  const ratio = a.hp / Math.max(1, a.s.maxhp);
  const useHi = ratio < .26 && a.hiPot > 0;
  if (!useHi && !(a.potions > 0)) return false;
  let pct, potName, cd;
  if (useHi) { a.hiPot--; pct = .55; potName = '特級回復藥'; cd = 8; }
  else { a.potions--; pct = .35; potName = '回復藥水'; cd = 6; }
  a.cd.pot = cd;
  const before = a.hp;
  a.hp = Math.min(a.s.maxhp, a.hp + Math.round(a.s.maxhp * pct));
  const gained = Math.max(1, Math.round(a.hp - before));
  a.doing = '喝藥水';
  const t = Date.now();
  let extra = '';
  if (!(a.chatCd > 0) && t - (c._pChatAt || 0) >= 20000) {
    const q = banterLine('pot', a.pers);
    if (q) { extra = q; a.chatCd = 40; c._pChatAt = t; }
  }
  log(c, 'ally heal', `${a.n} 掏出隨身${potName}灌了下去，恢復 ${fmt(gained)} HP。${extra}`);
  return true;
}
function tick(c, p) {
  const P = c.party; if (!P || !P.mem.length) return;
  try { require('./bond').tickCombat(c, TICK); } catch (_) { /* */ }
  const z = E.areaHere(c);
  if (!c._pRestAt) c._pRestAt = Date.now();
  for (const m of c.mons) if (m.taunt > 0 && !(m.co && m.ttk === CO().tk())) { m.taunt -= TICK; if (m.co) m.ttk = CO().tk(); }
  for (const a of alive(c)) {
    cool(a);
    // 狀態：暈眩、流血、燃燒、中毒、緩速
    for (const [k, s] of Object.entries(a.fx)) {
      if (s.d) { a.hp -= s.d * TICK; if (a.hp <= 0) { down(c, a, { 'bleed': '傷口', 'burn': '火焰', 'poison': '毒' }[k] || '傷勢'); break; } }
      s.t -= TICK; if (s.t <= 0) delete a.fx[k];
    }
    if (a.ko) continue;
    if (a.s.regen > 0 && a.hp < a.s.maxhp) a.hp = Math.min(a.s.maxhp, a.hp + a.s.maxhp * a.s.regen * TICK);
    if (!c.mons.length) {
      a.hp = Math.min(a.s.maxhp, a.hp + a.s.maxhp * .015 * (z.regen || 1) * TICK);
      a.atb = Math.min(1, a.atb + E.effAtbSpd(a.s.spd) / 100 * TICK / a.s.gap);
      a.doing = '警戒';
      if (c.state === 'hunt' && c.loc && !c.loc.town && a.hp > a.s.maxhp * .6 && Date.now() - c._pRestAt >= 150000 && rnd() < .025) {
        if (banter(c, a, 'rest', 45000)) c._pRestAt = Date.now();
      }
      continue;
    }
    if (on(a.fx, 'stun')) { a.doing = '暈眩'; continue; }
    a.atb += E.effAtbSpd(a.s.spd) / 100 * TICK / a.s.gap * (on(a.fx, 'slow') ? .7 : 1);
    if (a.atb >= 1) { a.atb = Math.min(1, a.atb - 1); act(c, a, p); if (c.state !== 'hunt' || !c.mons.length) break; }
  }
}
// 單位（玩家或隊友）的 HP 比例
function units(c, p) { return [{ me: 1, n: '你', hp: c.hp, max: p.maxhp }, ...alive(c).map((a) => ({ a, n: a.n, hp: a.hp, max: a.s.maxhp }))]; }
const hasDot = (fx) => !!(fx && ['poison', 'bleed', 'burn'].some((k) => on(fx, k)));
function tryBandage(c, a) {
  const B = PD.ALLY_BANDAGE; if (!B || a.role === 'heal' || (a.lv || 1) < B.lv) return false;
  if (a.cd.bandage > 0 || !hasDot(a.fx) || rnd() >= B.p) return false;
  a.cd.bandage = B.cd;
  for (const k of ['poison', 'bleed', 'burn']) delete a.fx[k];
  a.doing = '包紮';
  log(c, 'ally heal', `${a.n} 撕開繃帶裹住傷口（清掉異常）。`);
  return true;
}
function act(c, a, p) {
  const mons = c.mons.filter((m) => m.hp > 0); if (!mons.length) return;
  if (a.hp < a.s.maxhp * .42 && tryDrinkPot(c, a)) return;
  if (tryBandage(c, a)) return;
  if (c.hp > 0 && p && c.hp < p.maxhp * .32 && rnd() < .35) banter(c, a, 'worry', 30000);
  const sk = PD.skillsOf(a);
  const ready = (s) => s && !(a.cd[s.k] > 0);
  const intS = sk.filter((s) => s.int && ready(s)).sort((x, y) => x.cd - y.cd)[0];
  const brace = sk.find((s) => s.selfGuard && ready(s));
  const dmgAll = sk.filter((s) => !s.int && !s.selfGuard && ready(s));
  const dmgS = (mons.length >= 2 && dmgAll.find((s) => s.aoe)) || dmgAll[0];
  const charging = mons.find((m) => m.ch && !m.ch.noInt);
  // 治療：危急先奶；否則有異常先解毒，再補最低的人（你門檻較鬆，別讓你自己灌藥水）
  if (a.role === 'heal') {
    const healAt = (u) => (u.me ? (PD.HEAL.meAt || .78) : PD.HEAL.at);
    const hurt = units(c, p).filter((u) => u.hp > 0 && u.hp / u.max < PD.MASS.at);
    if ((a.lv || 1) >= PD.MASS.lv && hurt.length >= 2 && !(a.cd.mass > 0)) return massHeal(c, a, p);
    const U = units(c, p).filter((u) => u.hp > 0).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
    const critLow = U && U.hp / U.max < .25;
    const doCure = () => {
      if (a.cd.cure > 0) return false;
      if (hasDot(c.arts && c.arts.st)) { cure(c, a, null); return true; }
      const t = alive(c).find((x) => hasDot(x.fx)); if (t) { cure(c, a, t); return true; }
      return false;
    };
    if (!critLow && doCure()) return;
    if (U && U.hp / U.max < healAt(U) && !(a.cd.heal > 0)) return heal(c, a, p, U);
    if (doCure()) return;
  }
  // 法師：結界（Lv.3，最危險的人）、援護（Lv.2，含你）
  if (isMage(a)) {
    if ((a.lv || 1) >= PD.WARD.lv && !(a.cd.ward > 0)) {
      const wardAt = (u) => (u.me ? (PD.WARD.meAt || .6) : PD.WARD.at);
      const U = units(c, p).filter((u) => u.hp > 0 && u.hp / u.max < wardAt(u) && !(u.me ? on(c.arts && c.arts.st, 'shield') : on(u.a.fx, 'ward'))).sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
      if (U) return ward(c, a, p, U);
    }
    if ((a.lv || 1) >= PD.GUARD.lv && !(a.cd.guard > 0) && (!on(c.arts && c.arts.st, 'cover') || alive(c).some((x) => !on(x.fx, 'guard')))) return guard(c, a);
  }
  // 前衛：有怪在打後排（或快倒下的玩家）就挑釁
  if (a.role === 'front' && !(a.cd.taunt > 0)) {
    const hurt = mons.find((m) => { const t = m.ext ? null : topOf(c, m); return t ? t.role !== 'front' : (!m.ext && c.hp < p.maxhp * .5); });
    if (hurt && mons.length) { if (c.hp < p.maxhp * .3 && !(a.saveCd > 0)) saved(c, a); return taunt(c, a); }
  }
  // 半血以下先開自保架勢（套裝）
  if (brace && a.hp < a.s.maxhp * .55 && !on(a.fx, 'guard')) return skill(c, a, p, brace, a);
  // 打斷：前衛和後衛看到蓄力就用打斷的招（治療不會）
  if (charging && intS && a.role !== 'heal') return skill(c, a, p, intS, charging);
  // 目標：後衛打最殘的，前衛打在打隊友的，治療打最近的
  let tg = mons[0];
  if (a.role === 'back' || a.role === 'heal') tg = mons.reduce((b, m) => (m.hp / m.maxhp < b.hp / b.maxhp ? m : b), mons[0]);
  else { const t = mons.find((m) => !m.ext && topOf(c, m) && topOf(c, m) !== a); if (t) tg = t; }
  if (dmgS && a.role !== 'heal') return skill(c, a, p, dmgS, tg);
  // 打斷的招在沒有蓄力的時候也拿來輸出（冷卻好太久就用掉）
  if (intS && a.role !== 'heal' && rnd() < .25) return skill(c, a, p, intS, tg);
  basic(c, a, tg);
}
function basic(c, a, m) {
  const mag = !!PD.WT[a.wt].magic;
  a.doing = `攻擊 ${m.n}`;
  // 短刀／拳：普攻拆兩段（每段獨立結算，好磨硬殼）
  if (!mag && (a.wt === 'dagger' || a.wt === 'fist')) {
    for (let i = 0; i < 2; i++) {
      if (!c.mons.includes(m) || m.hp <= 0) break;
      strike(c, a, m, .5, i ? (a.wt === 'fist' ? '再補一拳' : '再補一刺') : '出手', { basic: 1 });
    }
    return;
  }
  strike(c, a, m, 1, mag ? '放出魔力彈' : '出手', { basic: 1, mag });
}
function skill(c, a, p, S, tg) {
  a.cd[S.k] = S.cd;
  a.doing = `【${S.n}】`;
  log(c, 'ally art', `${a.n}：【${S.n}】！`);
  if (S.selfGuard) {
    a.fx.guard = { t: PD.GUARD.t };
    log(c, 'ally heal', `${a.n} 擺出「${S.n}」（受傷減輕）。`);
    return;
  }
  const list = S.aoe ? [...c.mons] : [tg];
  if (S.mag) return Instant.run(a, () => skillHits(c, a, S, list));
  skillHits(c, a, S, list);
}
function skillHits(c, a, S, list) {
  for (const m of list) for (let i = 0; i < (S.hits || 1); i++) {
    const t = c.mons.includes(m) && m.hp > 0 ? m : (S.aoe ? null : c.mons.find((x) => x.hp > 0));
    if (!t) break;
    strike(c, a, t, S.mul, S.n, { mag: !!S.mag, el: S.el, int: S.int, st: S.st, pen: S.pen, exec: S.exec });
  }
}
// 隊友打一下（跟 arts.strike 同一套傷害公式，但不會讓玩家成長）
function strike(c, a, m, mul, verb, o = {}) {
  if (!c.mons.includes(m) || m.hp <= 0) return 0;
  const s = a.s, Ar = AR(), tags = Ar.tagsOf(m), MB = D.MON[m.k] || {};
  if (!o.mag) {
    let mist = E.areaHere(c).mist;
    if (tags.includes('flying') && a.wt !== 'spear') mist += .12;
    if (!E.hitRoll(s.dex, m.dex, mist)) { if (!o.basic) log(c, 'ally miss', `${a.n} 的${verb}被 ${m.n} 躲開了。`); return 0; }
  }
  let mult = mul, tag = '';
  if (o.el) {
    if ((MB.weak || []).includes(o.el)) { mult *= 1.5; tag = '（弱點！）'; }
    else if ((MB.resist || []).includes(o.el)) mult *= .5;
  }
  if (tags.includes('armored') && !on(m.st, 'sunder') && !o.mag) mult *= .65;
  mult *= Ar.guardK(c, m);
  const crit = !o.mag && rnd() < s.crit;
  const def = m.def * (on(m.st, 'sunder') ? .3 : 1), pen = o.mag ? .75 : Math.min(.85, (o.pen || 0) + (s.pen || 0));
  if (o.exec && m.maxhp > 0 && m.hp / m.maxhp <= o.exec) { mult *= 1.35; tag = tag || '（追擊）'; }
  const pk = PD.allyPowerK(a);
  let sigK = 1; try { sigK = require('./npcsig').allyAtkK(a, m) || 1; } catch (_) { /* */ }
  const rawOut = (o.mag ? s.matk : s.atk) * mult * pk * sigK * (.85 + rnd() * .3);
  let d = E.applyDef(rawOut, def, pen, .5); // 戰鬥 2.0：隊友攻擊同步改用平滑減傷防禦
  if (crit) d *= 1 + (s.critDmg || .5);
  if (o.mag && E.areaHere(c).crystal) d *= .7; // 晶石區
  d = Math.round(Math.min(d, m.hp));
  if (o.mag) d = Instant.limit(a, m, Instant.single(m.maxhp, d));
  m.hp -= d; a.dmg += d; m.lastEl = o.el || null;
  if (s.leech > 0 && d > 0 && !a.ko && a.hp < s.maxhp) {
    a.hp = Math.min(s.maxhp, a.hp + Math.min(s.maxhp * .045, d * s.leech));
  }
  addThreat(c, m, a.id, d * PD.ROLE[a.role].threat);
  if (m.ext) BO().credit(c, a, d);
  if (m.co) CO().credit(c, m, d);
  log(c, 'ally' + (o.basic ? ' ab' : '') + (crit ? ' crit' : ''), `${a.n} ${o.basic ? verb + '，' : '的' + verb + '打中，'}${m.n} 受到 ${fmt(d)} 點傷害${tag}${crit ? '（暴擊！）' : ''}。`);
  if (m.hp > 0) {
    if (o.int && m.ch) {
      if (m.ch.noInt) log(c, 'ally', `${a.n} 想打斷「${m.ch.n}」，但牠根本不在乎！`);
      else { const n = m.ch.n; m.ch = null; m.acts = 0; m.atb = Math.max(0, m.atb - .3); log(c, 'ally int', `${a.n} 打斷了 ${m.n} 的「${n}」！`); if (m.ext) BO().interrupted(c, a.n); }
    }
    const pp = { atk: s.atk, matk: s.matk };
    for (const [k, [ch, secs]] of Object.entries(o.st || {})) if (rnd() < ch) Ar.applyM(c, pp, m, k, secs, { n: a.n, key: `a:${c.id}:${a.id}` });
  } else {
    a.kills++;
    if (m.ext) BO().defeat(c, a);
    else {
      log(c, 'ally', `${a.n} 給了 ${m.n} 最後一擊。`);
      if (m.eng && c.state === 'hunt' && c.hp > 0) shareCoKillGain(c, m); // 玩家親自交手過的怪被隊友收尾：補回協戰成長（未出手的怪不給，防掛機白嫖）
      E.kill(c, m);
      if (m.elite || m.rare || m.k === 'mino') event(c, a.id, 'assist', { k: m.k, n: m.n, strong: 1 });
      else if (rnd() < .2) event(c, a.id, 'assist', { k: m.k, n: m.n });
    }
  }
  // 真實冒險者清群機制：長武／重武／劍順勢橫掃＋高攻速疾影追擊（不對單體王灌傷）
  if (o.basic && !o.side && !o.chase && !a.ko && c.state === 'hunt' && c.mons.length > 1) {
    if (!o.mag && (a.wt === 'sword' || a.wt === 'heavy' || a.wt === 'spear')) {
      const other = c.mons.find((x) => x !== m && x.hp > 0);
      if (other) strike(c, a, other, .45, '順勢橫掃', { basic: 1, side: 1 });
    }
    const chaseN = Math.min(2, s.spdExtra || 0);
    if (chaseN > 0 && c.mons.length > 1) {
      let prev = m;
      for (let ci = 0; ci < chaseN && c.state === 'hunt' && !a.ko; ci++) {
        const next = c.mons.find((x) => x !== prev && x.hp > 0);
        if (!next) break;
        prev = next;
        strike(c, a, next, .75, '疾影追擊', { basic: 1, chase: 1, mag: !!o.mag });
      }
    }
  }
  return d;
}
function heal(c, a, p, U) {
  a.cd.heal = PD.HEAL.cd;
  let hk = 1; try { hk = require('./npcsig').allyHealK(a) || 1; } catch (_) { /* */ }
  const v = Math.round((U.max * PD.HEAL.k + a.s.matk * PD.HEAL.magK) * PD.allyPowerK(a) * hk);
  a.doing = `治療 ${U.n}`;
  if (U.me) {
    const before = c.hp, low = c.hp < p.maxhp * .25;
    c.hp = Math.min(p.maxhp, c.hp + v);
    log(c, 'ally heal', `${a.n}：「${PD.HEAL.n}」——你的傷口在光裡合起來（+${Math.round(c.hp - before)} HP）。`);
    if (low && !(a.saveCd > 0)) saved(c, a);
    healThreat(c, a, c.hp - before);
  } else {
    const t = U.a, before = t.hp; t.hp = Math.min(t.s.maxhp, t.hp + v);
    log(c, 'ally heal', `${a.n}：「${PD.HEAL.n}」→ ${t.n}（+${Math.round(t.hp - before)} HP）`);
    a.heal += t.hp - before; healThreat(c, a, t.hp - before);
  }
}
const isMage = (a) => a.role !== 'heal' && !!(PD.WT[a.wt] && PD.WT[a.wt].magic);
function massHeal(c, a, p) {
  a.cd.mass = PD.MASS.cd; a.cd.heal = Math.max(a.cd.heal || 0, 2);
  a.doing = PD.MASS.n; let tot = 0;
  let hk = 1; try { hk = require('./npcsig').allyHealK(a) || 1; } catch (_) { /* */ }
  for (const U of units(c, p)) {
    if (!(U.hp > 0)) continue;
    const v = (U.max * PD.MASS.k + a.s.matk * PD.MASS.magK) * PD.allyPowerK(a) * hk;
    if (U.me) { const b = c.hp; c.hp = Math.min(p.maxhp, c.hp + v); tot += c.hp - b; }
    else { const b = U.a.hp; U.a.hp = Math.min(U.a.s.maxhp, U.a.hp + v); tot += U.a.hp - b; }
  }
  a.heal += tot; healThreat(c, a, tot);
  log(c, 'ally heal', `${a.n}：「${PD.MASS.n}」——光落在每個人身上。`);
}
function ward(c, a, p, U) {
  a.cd.ward = PD.WARD.cd; a.doing = `${PD.WARD.n} ${U.n}`;
  if (U.me) { const v = Math.round(p.maxhp * PD.WARD.k); c.arts.st.shield = { t: PD.WARD.t, v }; log(c, 'ally heal', `${a.n}：「${PD.WARD.n}」——你面前張開了一層光（擋 ${fmt(v)}）。`); }
  else { U.a.fx.ward = { t: PD.WARD.t }; log(c, 'ally heal', `${a.n}：「${PD.WARD.n}」→ ${U.n}`); }
}
function guard(c, a) {
  a.cd.guard = PD.GUARD.cd; a.doing = PD.GUARD.n;
  for (const x of alive(c)) x.fx.guard = { t: PD.GUARD.t };
  c.arts.st.cover = { t: PD.GUARD.t }; // 也罩你（減傷，不是防禦姿態）
  log(c, 'ally heal', `${a.n}：「${PD.GUARD.n}」——光罩住了你和隊友。`);
}
function cure(c, a, t) {
  a.cd.cure = PD.CURE.cd;
  if (!t) { for (const k of ['poison', 'bleed', 'burn']) delete c.arts.st[k]; log(c, 'ally heal', `${a.n} 替你${PD.CURE.n}，身上的毒和傷口都清乾淨了。`); }
  else { for (const k of ['poison', 'bleed', 'burn']) delete t.fx[k]; log(c, 'ally heal', `${a.n} 替 ${t.n} ${PD.CURE.n}。`); }
  a.doing = PD.CURE.n;
}
function healThreat(c, a, v) { if (!(v > 0) || !c.mons.length) return; for (const m of c.mons) addThreat(c, m, a.id, v * .5 * PD.ROLE.heal.threat / c.mons.length); }
function saved(c, a) {
  a.saveCd = 90;
  log(c, 'ally', `${a.n}：${pick(PD.LINES.save)}`);
  event(c, a.id, 'save', {});
  try { require('./bond').onAllySavedMe(c, a); } catch (_) { /* */ }
}

// 玩家與隊友合力擊倒怪物（m.eng 成立）時，補回隊友分攤掉的那一段出手與警戒成長（不超過單刷）
function shareCoKillGain(c, m) {
  if (!c || !m || m.ext) return;
  const p = E.stats(c), wt = (E.gw(c) && E.gw(c).t) || 'sword';
  const mPow = E.pow({ atk: m.atk / (m.gak || 1), def: m.def, maxhp: m.maxhp / (m.pk || 1) / (m.ghk || 1), spd: m.spd });
  const r = m.gr != null ? m.gr : (mPow / Math.max(1, E.pow(p)));
  const gk2 = 40 / (40 + (c.st.agi || 0) * .09);
  const offBase = p.gap * gk2 * 1.05;
  if (wt === 'staff') {
    E.gain(c, 'mag', offBase / Math.max(1, gainK(c, 'mag')), r);
    E.gain(c, 'dex', offBase * .35 / Math.max(1, gainK(c, 'dex')), r);
  } else {
    const ag = ({ dagger: .35, spear: .08, bow: .2, fist: .18 })[wt] || 0;
    E.gain(c, 'str', offBase * (1 - ag) / Math.max(1, gainK(c, 'str')), r);
    if (ag) E.gain(c, 'agi', offBase * ag / Math.max(1, gainK(c, 'agi')), r);
    E.gain(c, 'dex', offBase * .35 / Math.max(1, gainK(c, 'dex')), r);
  }
  const myEv = clamp(.05 + (p.spd - m.spd) / 400 + (p.dex - m.dex) / 2000 + (p.ev || 0), .05, .6);
  E.gain(c, 'end', (1 - myEv) * .65 / Math.max(1, gainK(c, 'end')), r);
  E.gain(c, 'agi', myEv * 1.45 * .65 / Math.max(1, gainK(c, 'agi')), r);
}

// 隊友替玩家接下怪物攻勢時，玩家透過協防觀察補回對應的耐久／敏捷成長（避免帶前衛坦導致耐敏歸零）
function shareDefGain(c, m) {
  if (!c || !m || c.state !== 'hunt' || !(c.hp > 0) || m.ext) return;
  const p = E.stats(c);
  const mPow = E.pow({ atk: m.atk / (m.gak || 1), def: m.def, maxhp: m.maxhp / (m.pk || 1) / (m.ghk || 1), spd: m.spd });
  const r = m.gr != null ? m.gr : (mPow / Math.max(1, E.pow(p)));
  const nAlive = Math.max(1, alive(c).length);
  const myEv = clamp(.05 + (p.spd - m.spd) / 400 + (p.dex - m.dex) / 2000 + (p.ev || 0), .05, .6);
  const share = .55 / nAlive;
  // 除以 gainK 避免重複疊乘，穩定把組隊耐敏拉回接近單刷水準
  E.gain(c, 'end', (1 - myEv) * share / Math.max(1, gainK(c, 'end')), r);
  E.gain(c, 'agi', myEv * 1.45 * share / Math.max(1, gainK(c, 'agi')), r);
}

// ---------------- 怪物打隊友（arts.monAct 呼叫）----------------
// rel：蓄力的那一下（k 倍率、verb、st、mag），沒有就是普通攻擊
function hitAlly(c, m, a, rel) {
  if (!a || a.ko) return;
  const s = a.s, b = D.MON[m.k] || {}, mag = !!(rel && rel.mag);
  let ev = clamp(.05 + (s.spd - m.spd) / 400 + (s.dex - m.dex) / 2000 + (s.ev || 0) + E.areaHere(c).mist * .8, .02, .48);
  if (mag) ev *= .5;
  if (on(a.fx, 'stun')) ev = 0;
  const what = rel ? `「${rel.n}」` : '攻擊';
  shareDefGain(c, m);
  if (rnd() < ev) { log(c, 'ally ah', `${a.n} 閃開了 ${m.n} 的${what}。`); return; }
  const rawIn = (m.atk * (rel ? rel.k : 1) * AR().monAtkK(m)) * (.85 + rnd() * .3);
  let d = mag ? Math.max(1, rawIn) : E.applyDef(rawIn, s.def, m.pen || 0, rel ? 1.15 : .5); // 戰鬥 2.0：隊友承傷同步走平滑減傷防禦
  const blk = !mag && !on(a.fx, 'stun') && rnd() < (s.block || 0);
  if (blk) d *= a.role === 'front' ? .3 : .4;
  if (a.role === 'front' && !mag) d *= .85; // 前衛會用武器和身體擋
  if (s.dr > 0) d *= 1 - s.dr;
  if (rel && rel.aoe) d *= PD.ALLY_AOE_K; // 全隊攻擊：隊友沒有手動硬殼操作，略散
  if (on(a.fx, 'ward')) d *= 1 - .4; else if (on(a.fx, 'guard')) d *= PD.GUARD.k; // 法師的結界／援護
  try {
    const SG = require('./npcsig'), fx = SG.fxOf(a);
    d *= SG.allyTakenK(a) || 1;
    if (fx.deepTaken && c.loc && (c.loc.f || 0) >= 25) d *= fx.deepTaken;
  } catch (_) { /* */ }
  d = Math.max(1, Math.round(d));
  if (mag && !rel.warned) d = Instant.single(s.maxhp, d);
  else {
    // 物理單下封頂；Lv≥4 前衛／後衛再用薄硬殼收緊（比 HIT_CAP 更緊）
    let cap = (PD.ALLY_HIT_CAP && PD.ALLY_HIT_CAP[a.role]) || .32;
    const shell = PD.allyShellPct(a);
    if (shell > 0) cap = Math.min(cap, shell);
    d = Math.min(d, Math.max(1, Math.round(s.maxhp * cap)));
  }
  a.hp -= d;
  if (blk) {
    log(c, 'ally ah', `${a.n} 舉盾格擋了 ${m.n} 的${what}，只受 ${fmt(d)} 點傷害。`);
    if (a.role === 'front' && rnd() < .3) banter(c, a, 'block', 28000);
  } else if (rel) log(c, 'ally hurt', `${m.n} ${rel.verb}——${a.n} 受到 ${fmt(d)} 點傷害。`);
  else log(c, 'ally ah', `${m.n} 攻擊 ${a.n}，${a.n} 受到 ${fmt(d)} 點傷害。`);
  if (a.hp <= 0) { down(c, a, m.n); return; }
  for (const [k, [ch, secs]] of Object.entries((rel && rel.st) || {})) if (rnd() < ch) fxAlly(a, m, k, secs);
  for (const [k, [ch, v]] of Object.entries(b.hit || {})) if (k !== 'drain' && rnd() < ch) fxAlly(a, m, k, v);
}
function hitAllies(c, m, rel) { for (const a of alive(c)) if (c.state === 'hunt') hitAlly(c, m, a, rel); }
function fxAlly(a, m, k, secs) {
  const dk = { bleed: .08, poison: .07, burn: .1 }[k];
  if (k === 'stun') { if (!(a.sti > 0)) { a.fx.stun = { t: secs }; } return; }
  if (dk) { const cur = a.fx[k]; a.fx[k] = { t: Math.max(secs, cur ? cur.t : 0), d: Math.max(m.atk * dk, cur ? cur.d : 0) }; }
  else a.fx[k] = { t: secs };
}
// 隊友倒下：撤退回地面休養（不會死）
function down(c, a, by) {
  a.ko = true; a.hp = 0; a.fx = {}; a.doing = '倒下';
  if (a.stu) { for (const m of c.mons) if (m.ag) delete m.ag[tkey(c, m, a.id)]; H.run('stuDown', c, a, by); return; } // 實習生：school.js 處理
  const P = c.party;
  P.down[a.id] = now() + PD.DOWN_SECS;
  log(c, 'danger', `${a.n} 被${by}打倒了！${pick(PD.LINES.down).replace('{n}', a.n)}——其他冒險者扶著 ${a.n} 撤回地面休養。`);
  for (const m of c.mons) if (m.ag) delete m.ag[tkey(c, m, a.id)];
  event(c, a.id, 'down', { by, f: c.loc && c.loc.f });
  // 撤回前線（不再佔隊伍格）；這趟戰果記在 gone，回城再結算
  P.gone = P.gone || [];
  const goneRec = { id: a.id, n: a.n, dmg: a.dmg || 0, heal: a.heal || 0, kills: a.kills || 0, ko: 1, src: a.src };
  Object.defineProperty(goneRec, '_snap', { value: a, enumerable: false, configurable: true });
  P.gone.push(goneRec);
  P.mem = P.mem.filter((x) => x !== a);
  // 遠征的後援隊：前線還沒滿才補上（world.js 的 corpsSub）——不可把倒下的人堆在 mem 裡
  if (alive(c).length < PD.PARTY_MAX) {
    let sub = null; try { sub = normNpc(H.first('corpsSub', c)); } catch (_) { sub = null; }
    if (sub) { const b = mkAlly(sub); P.mem.push(b); log(c, 'ally', `${b.n} 從後援隊衝上來補了位置。「換我上！」`); event(c, b.id, 'join', { f: c.loc && c.loc.f }); return; }
  }
  if (!alive(c).length) log(c, 'sys', '隊友都撤退了，剩下你一個人。');
}

// ---------------- 編隊（只能在地面）----------------
function setParty(c, ids) {
  if (!c.loc.town) return '要在地面才能編隊（隊友跟著你出發，回到地面才解散）。';
  if (!Array.isArray(ids)) return '隊伍的格式不對。';
  ids = [...new Set(ids.map(String))];
  if (ids.length > PD.PARTY_MAX) return `最多帶 ${PD.PARTY_MAX} 位隊友。`;
  { const e = CO().npcCap(c, ids.length); if (e) return e; }
  RV_CACHE.delete(c.id); // 約會／編組剛改過，不要用 3 秒快取的舊名單
  const R = roster(c), ok = new Set(R.map((n) => n.id));
  const bad = ids.find((id) => !ok.has(id));
  if (bad) return '這位現在不能一起下地城（可能在養傷、遠征，或已經不在名單上）。';
  const t = now(); for (const id of ids) if (c.party.down[id] > t) return '這位還在養傷。';
  const before = c.party.ids;
  c.party.ids = ids;
  const add = ids.filter((id) => !before.includes(id)).map((id) => R.find((n) => n.id === id).n);
  const rem = before.filter((id) => !ids.includes(id)).map((id) => (R.find((n) => n.id === id) || { n: '隊友' }).n);
  if (add.length) log(c, 'sys', `${add.join('、')} 加入了隊伍。下次出發時一起下地城。`);
  if (rem.length && !ids.length) log(c, 'sys', '隊伍解散了，下次一個人出發。');
  else if (rem.length) log(c, 'sys', `${rem.join('、')} 從隊伍名單移除了。下次出發時不會一起下去。`);
  RV_CACHE.delete(c.id);
  return null;
}
// 出發（從地面往下走的瞬間，engine.goDungeon 呼叫）：照名單把隊友編進來
function depart(c) {
  const P = c.party; P.mem = [];
  let extra = []; try { extra = H.run('partyExtra', c) || []; } catch (_) { extra = []; } // 學區實習的學生（school.js）：跟在隊伍裡一起打
  if (!P.ids.length && !extra.length) return;
  const R = P.ids.length ? roster(c) : [], t = now(), names = [], miss = [];
  for (const id of P.ids) {
    const n = R.find((x) => x.id === id);
    if (!n || P.down[id] > t) { miss.push(id); continue; }
    const a = mkAlly(n, c); P.mem.push(a); names.push(`${a.n}（${PD.ROLE[a.role].n}）`);
  }
  if (miss.length) { P.ids = P.ids.filter((id) => !miss.includes(id)); log(c, 'sys', `有 ${miss.length} 位隊友這次沒辦法一起去，從隊伍裡拿掉了。`); }
  for (const x of extra) { const n = normNpc(x); if (!n || P.mem.some((a) => a.id === n.id)) continue; const a = mkAlly(n, c); a.stu = 1; P.mem.push(a); names.push(`${a.n}（實習生・${PD.ROLE[a.role].n}）`); }
  if (!P.mem.length) return;
  c._pRestAt = Date.now();
  try { require('./bond').onPartyEnter(c); } catch (_) { /* */ }
  log(c, 'sys', `隊伍出發：${names.join('、')}。`);
  const a0 = pick(P.mem);
  log(c, 'ally', `${a0.n}：${a0.line ? `「${a0.line.replace(/^「|」$/g, '')}」` : pick(PD.LINES.join)}`);
  for (const a of P.mem) event(c, a.id, 'join', { f: 0 });
}
// 地城裡讓一位隊友先回去
function dismiss(c, id) {
  const P = c.party, a = P.mem.find((x) => x.id === String(id));
  if (!a) { P.ids = P.ids.filter((x) => x !== String(id)); return null; }
  if (c.mons.length && !a.ko) return '戰鬥中沒辦法讓隊友離開。';
  P.mem = P.mem.filter((x) => x !== a); P.ids = P.ids.filter((x) => x !== a.id);
  if (!a.ko) { log(c, 'sys', `${a.n} 先回地面了。「下次再一起來吧。」`); event(c, a.id, 'leave', {}); }
  return null;
}
// 回到地面：隊友分走自己的那份魔石，然後解散
function onTown(c, fainted) {
  const P = c.party; if (!P) return;
  const t = now();
  for (const id of Object.keys(P.down)) if (P.down[id] <= t) delete P.down[id];
  const trip = [...(P.mem || []), ...(P.gone || [])];
  if (!trip.length) { P.mem = []; P.gone = []; return; }
  const up = P.mem.filter((a) => !a.ko);
  if (fainted && up.length) log(c, 'sys', `${up.map((a) => a.n).join('、')} 把你扛回了地面。`);
  const parts = trip.map((a) => `${a.n} 傷害 ${fmt(a.dmg || 0)}${a.heal ? `・治療 ${fmt(a.heal)}` : ''}${a.kills ? `・擊倒 ${a.kills}` : ''}${a.ko ? '（倒下）' : ''}`);
  log(c, 'sys', `這趟的隊伍：${parts.join('；')}`);
  for (const a of P.mem) if (!a.ko) event(c, a.id, 'leave', { dmg: a.dmg, kills: a.kills, fainted: !!fainted });
  P.mem = []; P.gone = [];
}
// 里維拉託運後第一次回地面：倉庫口一句（只敘事；貨已當場入帳）
function shipEcho(c) {
  const e = c.shipEcho; if (!e || !c.loc || !c.loc.town) return;
  if (today() > (e.day || 0) + 1) { c.shipEcho = null; return; }
  c.shipEcho = null;
  const bits = [];
  if (e.stone) bits.push(`${e.stone} 顆魔石的收據`);
  if (e.mat) bits.push(`${e.mat} 件素材的木箱`);
  log(c, 'sys', `【里維拉】公會倉庫口還堆著剛卸下的箱子。搬運工朝你點頭：「${bits.join('、') || '託運的貨'}——到了。」`);
}

// ---------------- 里維拉（B18）----------------
const inRivira = (c) => !!(c.loc && c.loc.f === D.SAFE_FLOOR && E.areaHere(c).safe && !c.trip);
const MOD = () => (H.api.rvMods ? H.api.rvMods() : {});
const rvBuyK = () => MOD().buyK || PD.RIVIRA.buyK;
function rvFavK(c) { return c.wd && c.wd.rvFav && c.wd.rvFav >= today() ? .9 : 1; }
const rvInn = (c) => Math.round((PD.RIVIRA.inn.base + PD.RIVIRA.inn.perAlly * alive(c).length) * (MOD().innK || 1) * rvFavK(c));
function rvPrice(it, c) {
  let v;
  if (it.price) v = it.price;
  else if (it.base === 'potion' && MOD().potK) v = Math.round(D.POTION.cost * MOD().potK) * (it.qty || 1);
  else {
    const base = it.base === 'potion' ? D.POTION.cost : require('./items').STONES.enh.cost;
    v = Math.round(base * it.mul) * (it.qty || 1);
  }
  return Math.round(v * (c ? rvFavK(c) : 1));
}
function rvDeal() {
  const R = PD.RIVIRA, d = today();
  const m = R.dealMats[(d * 7 + 3) % R.dealMats.length];
  return { m, n: R.dealN, k: MOD().dealK || R.dealK, day: d };
}
// 歌利亞的戰利品不在里維拉賤賣（要留著打造；想賣回地面賣）
const KEEP = new Set(Object.values(PD.GOLIATH.loot));
function rvSellable(c) { return Object.entries(c.bag).filter(([name]) => !KEEP.has(name)); }
function rvSellK(c, name, preview, val) { return (1 + (val != null ? val : E.stats(c).val)) * H.mul('priceK', c, name, preview) * rvBuyK(); }
function rivira(c, m) {
  if (!inRivira(c)) return '要在里維拉才能用。';
  const R = PD.RIVIRA, p = E.stats(c);
  switch (m.a) {
    case 'rv_buy': {
      const it = R.shop.find((x) => x.k === String(m.k)); if (!it) return '沒有賣這個。';
      const v = rvPrice(it, c); if (c.money < v) return `法利不夠（₣${fmt(v)}）。`;
      c.money -= v;
      const fav = rvFavK(c) < 1 ? '（熟客九折）' : '';
      if (it.base === 'potion') { E.addPot(c, it.qty || 1); log(c, 'loot', `在里維拉買了${it.n}（₣${fmt(v)}${fav}）。老闆：「地面的價錢？這裡是第 18 層啊。」`); }
      else if (it.base === 'stone') { c.ws.enh = (c.ws.enh || 0) + 1; c.invVer++; log(c, 'loot', `在里維拉買了一顆強化石（₣${fmt(v)}${fav}）。`); }
      else if (it.k === 'mind') { c.arts.mp = p.maxmp; c.arts.md = 0; log(c, 'loot', `你一口氣喝乾了精神藥（₣${fmt(v)}${fav}），腦袋清楚多了。`); }
      else if (it.k === 'meal') { c.hp = p.maxhp; c.arts.st.might = { t: 120 }; log(c, 'loot', `迷宮特製燉肉（₣${fmt(v)}${fav}）：不知道是什麼肉，但很好吃（HP 回滿，戰意 2 分鐘）。`); }
      return null;
    }
    case 'rv_sell': {
      let v = c.stones * (1 + p.val) * rvBuyK(), n = c.stoneN;
      const L = rvSellable(c);
      for (const [name, q] of L) { v += H.api.priceOf(name) * q * rvSellK(c, name, false, p.val); n += q; }
      if (!n) return '背包裡沒有可以賣的（歌利亞的戰利品不在這裡賣）。';
      v = Math.round(v); c.money += v; c.stones = 0; c.stoneN = 0; for (const [name] of L) delete c.bag[name];
      log(c, 'loot', `里維拉的收購站壓著價收走了 ${n} 件魔石和素材：₣${fmt(v)}（地面的${MOD().buyK ? '七成半' : '六成'}）。「嫌便宜？那你扛回去啊。」`);
      return null;
    }
    case 'rv_deal': {
      const d = rvDeal(), have = c.bag[d.m] || 0;
      if (have < d.n) return `要 ${d.n} 個「${d.m}」（背包裡有 ${have} 個）。`;
      c.party.deal = c.party.deal || {};
      if (c.party.deal.day === d.day) return '今天的委託已經做過了。明天再來。';
      c.bag[d.m] -= d.n; if (!c.bag[d.m]) delete c.bag[d.m];
      const v = Math.round(H.api.priceOf(d.m) * d.n * d.k * (1 + p.val));
      c.money += v; c.party.deal = { day: d.day };
      log(c, 'loot', `布告欄的委託：交出「${d.m}」×${d.n}，拿到 ₣${fmt(v)}（地面的 ${d.k} 倍）。「這才叫做生意。」`);
      return null;
    }
    case 'rv_ship': {
      if (!MOD().ship) return '里維拉還沒有倉庫。';
      const nb = Object.values(c.bag).reduce((a, b) => a + b, 0);
      if (!c.stoneN && !nb) return '背包是空的。';
      const sn = c.stoneN;
      const fee = Math.round(c.stones * (1 + p.val) * .1);
      c.money += Math.round(c.stones * (1 + p.val)) - fee;
      c.mats = c.mats || {}; for (const [name, q] of Object.entries(c.bag)) c.mats[name] = (c.mats[name] || 0) + q;
      const ship = Object.entries(c.bag).reduce((a, [name, q]) => a + Math.round(H.api.priceOf(name) * q * .1), 0);
      c.money = Math.max(0, c.money - ship);
      log(c, 'loot', `倉庫的人把你的背包封箱、綁上公會的標籤：${sn} 顆魔石換成 ₣${fmt(Math.round(c.stones * (1 + p.val)))}，素材 ${nb} 件送到地面的倉庫。運費 ₣${fmt(fee + ship)}。`);
      c.stones = 0; c.stoneN = 0; c.bag = {}; c.invVer = (c.invVer || 0) + 1;
      c.shipEcho = { day: today(), mat: nb, stone: sn }; // 回地面再結一句（只敘事；貨已當場入帳）
      return null;
    }
    case 'rv_inn': {
      const v = rvInn(c);
      const need = c.hp < p.maxhp || c.arts.mp < p.maxmp || alive(c).some((a) => a.hp < a.s.maxhp) || on(c.arts.st, 'poison') || on(c.arts.st, 'bleed');
      if (!need) return '大家都精神飽滿，不用住店。';
      if (c.money < v) return `住一晚要 ₣${fmt(v)}。`;
      c.money -= v; c.hp = p.maxhp; c.arts.mp = p.maxmp; c.arts.md = 0; c.arts.st = {};
      for (const a of alive(c)) { a.hp = a.s.maxhp; a.fx = {}; const pots = allyPotInit(a.lv); a.potions = Math.max(a.potions || 0, pots.potions); a.hiPot = Math.max(a.hiPot || 0, pots.hiPot); }
      log(c, 'loot', `住進了${R.inn.n}（₣${fmt(v)}）。床很硬，但一覺醒來全身都輕了。`);
      return null;
    }
  }
  return undefined;
}
function riviraView(c) {
  const R = PD.RIVIRA, p = E.stats(c), d = rvDeal(), day = today();
  let v = c.stones * (1 + p.val) * rvBuyK();
  const L = rvSellable(c);
  for (const [name, q] of L) v += H.api.priceOf(name) * q * rvSellK(c, name, true, p.val);
  const n = c.stoneN + L.reduce((a, [, q]) => a + q, 0), kept = Object.keys(c.bag).filter((k) => KEEP.has(k));
  const rum = []; for (let i = 0; i < 3; i++) rum.push(R.rumors[(day * 5 + i * 7 + (c.id ? String(c.id).length : 0)) % R.rumors.length]);
  return { n: R.n, d: R.d, shops: R.shops, deeper: R.deeper,
    shop: R.shop.map((it) => ({ k: it.k, n: it.n, d: it.d.replace('{base}', fmt(it.base === 'potion' ? D.POTION.cost : 0)), price: rvPrice(it, c), ground: it.base === 'potion' ? D.POTION.cost * (it.qty || 1) : it.base === 'stone' ? require('./items').STONES.enh.cost : null })),
    fav: rvFavK(c) < 1,
    sellV: Math.round(v), sellN: n, kept, inn: { n: R.inn.n, d: R.inn.d, price: rvInn(c) }, buyPct: Math.round(rvBuyK() * 100), ship: !!MOD().ship,
    lords: MOD().tower ? Object.entries(D.LORDS).map(([f, L]) => {
      const ff = +f;
      if (L.shared) { const i = BO().api.info(ff); return i && !i.alive ? { f: ff, n: i.n, left: Math.max(0, Math.round((i.respawnIn || 0) / 60)) } : null; }
      if (!(c.lords && c.lords[f])) return null;
      return { f: ff, n: (D.MON[L.k] || {}).n || L.k, left: Math.max(0, Math.round((L.resp - (now() - c.lords[f])) / 60)) };
    }).filter(Boolean) : null,
    deal: { m: d.m, n: d.n, k: d.k, have: c.bag[d.m] || 0, done: !!(c.party.deal && c.party.deal.day === d.day), v: Math.round(H.api.priceOf(d.m) * d.n * d.k * (1 + p.val)) },
    rumors: [...new Set(rum)], boss: BO().api.info(D.BOSS_FLOOR) };
}

// ---------------- 介面資料 ----------------
const RV_CACHE = new Map(); // 名單每 3 秒最多跟 W 要一次
function rosterView(c) {
  const x = RV_CACHE.get(c.id), t = Date.now();
  if (x && t - x.t < 3000) return x.v;
  const t2 = now();
  const v = roster(c).map((n) => {
    const s = allyStats(n), kit = PD.kitOf(n);
    return { id: n.id, n: n.n, lv: n.lv, tier: n.tier || 0, fam: n.fam, wt: n.wt, wtN: PD.WT[n.wt].n, role: n.role, rn: PD.ROLE[n.role].n, pers: n.pers, line: n.line, alias: n.alias, src: n.src,
      kit: kit.n, kitK: kit.k, sig: n.sig || '', sigD: n.sigD || '',
      st: n.st, hp: s.maxhp, atk: Math.round(n.wt === 'mage' || n.role === 'heal' ? s.matk : s.atk), def: Math.round(s.def), spd: Math.round(s.spd), down: c.party.down[n.id] > t2 ? Math.ceil(c.party.down[n.id] - t2) : 0 };
  });
  RV_CACHE.set(c.id, { t, v });
  return v;
}
function view(c) {
  const P = c.party; if (!P) return {};
  const t = now();
  const out = {
    px: {
      ids: P.ids, max: PD.PARTY_MAX,
      mem: P.mem.map((a) => {
        const live = !a.stu && H.api.npcLive ? H.api.npcLive(a.id) : null;
        const lv = (live && live.lv) || a.lv;
        const tier = live ? live.tier : (a.tier || 0);
        return { id: a.id, stu: !!a.stu, n: a.n, lv, tier, role: a.role, rn: PD.ROLE[a.role].n, wt: PD.WT[a.wt].n, kit: (a.kit && a.kit.n) || PD.kitOf(a).n, sig: (a.sig && a.sig.n) || '', hp: Math.max(0, Math.round(a.hp)), maxhp: a.s.maxhp, atb: Math.min(1, a.atb), pot: (a.potions || 0) + (a.hiPot || 0),
          ko: !!a.ko, doing: a.doing, fx: Object.entries(a.fx).filter(([, s]) => s.t > 0).map(([k, s]) => ({ k, n: (AR().STATUS[k] || { n: k }).n, t: Math.ceil(s.t) })), dmg: Math.round(a.dmg), heal: Math.round(a.heal), kills: a.kills };
      }),
      down: Object.entries(P.down).filter(([, v]) => v > t).map(([id, v]) => ({ id, left: Math.ceil(v - t) })),
      res: P.res || null,
      taunt: alive(c).length ? { cd: Math.ceil((c.arts && c.arts.cd.taunt) || 0) } : null,
    },
  };
  if (c.loc.town || P.want) { out.px.roster = rosterView(c); P.want = false; }
  if (inRivira(c)) out.rv = riviraView(c);
  Object.assign(out.px, CO().view(c));
  return out;
}

// ---------------- 指令 ----------------
function command(c, m) {
  { const r = CO().command(c, m); if (r !== undefined) return r; }
  switch (m.a) {
    case 'p_set': return setParty(c, m.ids);
    case 'p_roster': c.party.want = true; RV_CACHE.delete(c.id); return null;
    case 'p_dismiss': return dismiss(c, m.id);
    case 'p_resok': c.party.res = null; return null;
    case 'rv_buy': case 'rv_sell': case 'rv_deal': case 'rv_inn': case 'rv_ship': return rivira(c, m);
  }
  return BO().command(c, m);
}

// ---------------- 鉤子 ----------------
H.on('init', (c) => { init(c); CO().init(c); });
H.on('town', (c, fainted) => { onTown(c, fainted); if (!fainted) shipEcho(c); });
H.on('faint', (c) => { for (const a of alive(c)) a.doing = '撤退'; });
H.on('view', view);
H.on('command', command);
H.on('worldLoad', (dir, world) => { WORLD = world; for (const c of Object.values(world.chars)) init(c); });
H.api.inParty = inParty;

// 給測試、模擬器用
const setRoster = (f) => { rosterOver = f; RV_CACHE.clear(); };
const setClock = (f) => { clockOver = f; };

module.exports = {
  init, roster, allyStats, mkAlly, alive, inParty, target, tgName, taunt, onPlayerHit, addThreat, topOf, capAdd, rateK, ready, restDone, regen, restTick,
  tick, hitAlly, hitAllies, down, setParty, depart, dismiss, onTown, shipEcho, inRivira, rivira, view, command, now, today, news, event, chars, clockKind,
  setRoster, setClock, strike, meK, tkey, agOf, CH, tryBandage, tryDrinkPot, banter,
  gainK, hpK, passable: (f) => BO().passable(f), worldTick: () => { CO().endTick(); BO().tick(); CO().endTick(); },
  CO: () => CO(), aoeOf: (c, m) => CO().aoeOf(c, m),
};
// 樓層主在 boss.js（會註冊自己的鉤子和 H.api.boss）
BO();
