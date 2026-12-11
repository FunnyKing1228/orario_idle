// 歐拉麗・文字掛機版（fun 分支）：樓層主「歌利亞」（B17 嘆息大廳）
// 全伺服器共用一隻：HP 共用、傷害累加；狀態存在 DATA_DIR/boss.state。規格見 ARCH2.md 2.2。
//
// 做法：歌利亞是一個「共用的怪物物件」M，同時放在每個參戰玩家的 c.mons 最前面，
//   所以戰術清單、武技、魔法、狀態（暈眩、流血、破甲…）都照常作用在牠身上。
//   牠自己不吃各玩家的行動條（m.ext），由這裡每 0.5 秒統一行動一次：一般攻擊打仇恨最高的人、
//   用文字預告大招（蓄力中可以看、可以防禦、部分可以打斷）、分階段、再生。
// 時間用 party.now()（W 的世界時間；沒有就用真實時間），14 個世界日重生。
'use strict';
const fs = require('fs');
const path = require('path');
const D = require('./data');
const PD = require('./partydata');
const Falna = require('./fun');
const Instant = require('./instant');
const H = require('./hooks');
const E = require('./engine');
const P = require('./party');
let A = null; const AR = () => A || (A = require('./arts'));
require('./raidboss'); // 先掛 worldLoad／dealK，避免伺服器啟動時還沒載入
const RB = () => require('./raidboss');
const isRaidMons = (m) => !!(m && m.ext && m.bf && Number(m.bf) !== D.BOSS_FLOOR);
const raidOf = (c) => { const m = (c.mons || []).find(isRaidMons); return m ? RB() : null; };

const G = PD.GOLIATH, F = D.BOSS_FLOOR, HALL = 'hall', TICK = .5;
const DAY = 1800, RESP = G.respawnDays * DAY;
const NPC_GRACE = 4, NPC_WIN = .4; // 重生後 4 個世界日內 NPC 遠征不會打倒牠；之後每次經過 40%
const rnd = () => H.api.rnd();
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const on = (o, k) => !!(o && o[k] && o[k].t > 0);
const log = (c, cls, s) => E.log(c, cls, s);

// ---------------- 狀態（存檔）----------------
const fresh = () => ({ v: 1, alive: true, hp: G.hp, maxhp: G.hp, phase: 0, respawnAt: 0, left: 0, lastKiller: null, lastDay: null, kills: 0, hist: [], fight: null, signup: [], got: {} });
let S = fresh();
let M = null;          // 共用的怪物物件（不存檔，從 S 建出來）
let T = null;          // 正在預告的大招 { k, t, total, ch }
let timers = {};       // 各大招的冷卻（秒）
let atkT = G.atkGap;   // 一般攻擊的倒數
let emptyT = 0;        // 戰鬥中沒人在場的秒數
let DIR = null;

function norm(s) {
  const o = { ...fresh(), ...(s && typeof s === 'object' ? s : {}) };
  const oldMax = Math.max(1, Number((s && s.maxhp) || o.maxhp) || G.hp);
  const oldHp = Number((s && s.hp) != null ? s.hp : o.hp);
  o.maxhp = G.hp;
  // 曲線重算後：血量照「舊百分比」換算，避免存檔突然只剩一絲血或溢出血條
  o.hp = clamp(Math.round((Number.isFinite(oldHp) ? oldHp : o.maxhp) / oldMax * o.maxhp), 0, o.maxhp);
  if (o.alive && o.hp <= 0) o.hp = o.maxhp;
  o.phase = clamp(Math.floor(o.phase) || 0, 0, G.phases.length - 1);
  o.hist = Array.isArray(o.hist) ? o.hist.slice(-10) : []; o.signup = Array.isArray(o.signup) ? o.signup : []; o.got = o.got && typeof o.got === 'object' ? o.got : {};
  if (o.fight && (typeof o.fight !== 'object' || typeof o.fight.dmg !== 'object')) o.fight = null;
  return o;
}
const phase = () => G.phases[S.phase];
function mkM() {
  M = { id: -1700, k: 'goliath', n: G.n, ext: 'boss', boss: 1, lv: G.lv, hp: S.hp, maxhp: S.maxhp, atk: G.atk * phase().atkK, def: G.def, spd: G.spd, dex: G.dex,
    val: 0, atb: 0, age: 0, st: {}, ag: { _c: 'x' }, ch: null, hitCap: G.hitCap || .12 };
  T = null; atkT = G.atkGap; resetTimers(.5);
  return M;
}
function resetTimers(k) {
  timers = {};
  for (const [key, mv] of Object.entries(G.moves)) { const e = mv.every[S.phase]; if (e > 0) timers[key] = e * (k + rnd() * .4); }
}
const getM = () => (S.alive ? M || mkM() : null);

// ---------------- 誰在大廳 ----------------
const inHall = (c) => !!(c && c.loc && !c.loc.town && !c.trip && c.loc.f === F && c.loc.zone === HALL);
function parts() { return P.chars().filter((c) => inHall(c) && c.state === 'hunt' && c.hp > 0 && M && c.mons.includes(M)); }
const say = (L, cls, s) => { for (const c of L) log(c, cls, s); };

function join(c) {
  // 原地修改陣列，避免真人組隊共用的 g.mons 脫鉤後被 CO().endTick() 洗回空陣列
  for (let i = c.mons.length - 1; i >= 0; i--) if (c.mons[i] && c.mons[i].ext && !c.mons[i].bf) c.mons.splice(i, 1);
  if (!c.mons.includes(M)) c.mons.unshift(M);
  if (!S.fight) S.fight = { start: P.now(), t: 0, dmg: {}, who: {}, last: null, wipe: 0 };
  const first = !S.fight.who[c.id];
  S.fight.who[c.id] = c.name;
  if (first) {
    log(c, 'danger', G.lines.enter);
    log(c, 'danger', `樓層主「${G.n}」（Lv${G.lv}）低頭看著你。HP ${Math.round(M.hp / M.maxhp * 100)}%・${phase().n}。`);
    const others = Object.values(S.fight.who).filter((n) => n !== c.name);
    if (others.length) log(c, 'sys', `一起戰鬥的冒險者：${others.join('、')}。`);
    for (const o of parts()) if (o !== c) log(o, 'sys', `${c.name} 衝進了嘆息大廳！`);
  }
}
// 撤退（在大廳／巢穴裡撤退成功）：退到大廳外
function retreat(c) {
  if (RB().inRaid(c)) return RB().retreat(c);
  c.mons = c.mons.filter((m) => !m.ext);
  c.loc = { f: F, zone: 'main' };
  log(c, 'sys', G.lines.flee);
}

// ---------------- 傷害紀錄、仇恨 ----------------
const keyOf = (c, a) => (a ? `a:${c.id}:${a.id}` : `p:${c.id}`);
function credit(c, a, d) {
  if (raidOf(c)) return RB().credit(c, a, d);
  if (!S.alive || !(d > 0)) return;
  if (!S.fight) S.fight = { start: P.now(), t: 0, dmg: {}, who: {}, last: null, wipe: 0 };
  const k = keyOf(c, a), e = S.fight.dmg[k] || (S.fight.dmg[k] = { n: a ? a.n : c.name, d: 0, cid: c.id, owner: c.name, ally: a ? a.id : null });
  e.d += d; S.fight.last = k;
  if (M) S.hp = M.hp;
}
// 仇恨最高的單位（玩家或隊友）
function units(L) {
  const out = [];
  for (const c of L) {
    out.push({ c, a: null, k: P.tkey(c, M, 'me') });
    for (const a of P.alive(c)) out.push({ c, a, k: P.tkey(c, M, a.id) });
  }
  return out;
}
function threatOf(u) {
  const ag = M.ag;
  if (ag[u.k] == null) ag[u.k] = u.a ? PD.ROLE[u.a.role].start : PD.ME_START * P.meK(u.c);
  return ag[u.k];
}
function top(L) {
  let best = null, bv = -1;
  for (const u of units(L)) { const v = threatOf(u); if (v > bv) { bv = v; best = u; } }
  return best;
}
function tgName(c) {
  if (raidOf(c)) return RB().tgName(c);
  const L = parts(); if (!L.length || !M) return null;
  const u = top(L); if (!u) return null;
  return u.c === c ? (u.a ? u.a.n : '你') : (u.a ? `${u.a.n}（${u.c.name}的隊友）` : u.c.name);
}
// 打斷（arts.interrupt、party 的隊友都會呼叫）
function interrupted(c, who) {
  if (raidOf(c)) return RB().interrupted(c, who);
  if (!T) return;
  const mv = G.moves[T.k];
  if (!mv.int) return;
  if (S.fight) {
    S.fight.lastInterrupt = { who: who || c.name, move: mv.n };
    (S.fight.interruptTeams || (S.fight.interruptTeams = {}))[c.id] = true;
  }
  const L = parts();
  say(L.filter((x) => x !== c), 'feat', `${who || c.name} 打斷了歌利亞的「${mv.n}」！`);
  if (L.includes(c) && who) log(c, 'feat', `${who} 打斷了歌利亞的「${mv.n}」！`);
  T = null;
  timers[mvKey(mv)] = (mv.every[S.phase] || 20) * .8;
  atkT = Math.max(atkT, 1.5);
}
const mvKey = (mv) => Object.keys(G.moves).find((k) => G.moves[k] === mv);

// ---------------- 每 0.5 秒（engine.tick 在所有角色之後呼叫一次）----------------
function tick() {
  try { RB().tick(); } catch (e) { /* 深層 raid */ }
  if (!S.alive) { if (P.now() >= S.respawnAt) respawn(); return; }
  if (!M) {
    // 還沒有人來過：不用建出怪物（也不吃亂數），只要讓 HP 慢慢回滿
    if (!P.chars().some(inHall)) { if (S.hp < S.maxhp) S.hp = Math.min(S.maxhp, S.hp + S.maxhp * G.regen.idle * TICK); return; }
    mkM();
  }
  for (const c of P.chars()) {
    if (!c.mons) continue;
    // 不在大廳的人身上不該有歌利亞（深層 raid 的 m.bf 留給 raidboss）
    if (!inHall(c)) { if (c.mons.some((m) => m.ext && !m.bf)) c.mons = c.mons.filter((m) => !(m.ext && !m.bf)); continue; }
    if (c.state === 'rest') { retreat(c); continue; }
    if (c.state !== 'hunt' || c.hp <= 0) { if (c.mons.includes(M)) c.mons = c.mons.filter((m) => m !== M); continue; }
    if (!c.mons.includes(M) || !(S.fight && S.fight.who[c.id])) join(c); // 真人組隊：共用陣列裡已經有歌利亞的隊員也要登記
  }
  const L = parts();
  if (!L.length) { idle(); return; }
  emptyT = 0;
  S.fight.t += TICK;
  // 狀態：流血、燃燒（算給上狀態的人）、暈眩、緩速、破甲
  const st = M.st;
  let dot = 0, by = null;
  for (const k of ['bleed', 'burn', 'poison']) if (on(st, k)) { dot += st[k].d * (st[k].n || 1) * TICK; by = by || st[k].by; }
  for (const k of Object.keys(st)) { st[k].t -= TICK; if (st[k].t <= 0) delete st[k]; }
  if (M.sti > 0) M.sti -= TICK;
  if (dot > 0) {
    const d = Math.min(M.hp, dot); M.hp -= d;
    const src = by && S.fight.dmg[by] ? S.fight.dmg[by] : null;
    if (src) { src.d += d; S.fight.last = by; }
    if (M.hp <= 0) { const k = src ? by : S.fight.last; const [, cid, aid] = (k || '').split(':'); const c = L.find((x) => String(x.id) === cid) || L[0]; defeat(c, aid ? P.alive(c).find((a) => a.id === aid) || { id: aid, n: src ? src.n : '?' } : null); return; }
  } else M.hp = Math.min(M.maxhp, M.hp + M.maxhp * G.regen.fight * TICK); // 原作：會再生（流血、燃燒時停住）
  S.hp = M.hp;
  // 分階段（60%、25%）
  const pi = M.hp / M.maxhp < G.phases[2].at ? 2 : M.hp / M.maxhp < G.phases[1].at ? 1 : 0;
  if (pi > S.phase) {
    S.phase = pi; M.atk = G.atk * phase().atkK;
    say(L, 'danger lvup', pi === 1 ? `【${phase().n}】歌利亞的眼睛變成血紅色——牠開始咆哮，攻擊越來越快！` : `【${phase().n}】歌利亞全身冒出蒸氣，傷口開始蠕動——牠要拚命了！`);
    for (const k of Object.keys(G.moves)) { const e = G.moves[k].every[pi]; if (e > 0 && !(timers[k] > 0)) timers[k] = e * .4; else if (!(e > 0)) delete timers[k]; }
  }
  if (on(st, 'stun')) { if (T) { T = null; M.ch = null; } return; }   // 暈眩：什麼都不做（預告也斷掉）
  const spdK = on(st, 'slow') ? .6 : 1;
  // 預告中的大招
  if (T) {
    if (M.ch !== T.ch) { T = null; return; }                   // 被打斷了（interrupt 把 M.ch 清掉）
    T.t -= TICK * spdK;
    if (T.t <= 0) { const k = T.k; T = null; M.ch = null; release(k, parts()); timers[k] = G.moves[k].every[S.phase] || 30; atkT = Math.max(atkT, 1); }
    return;
  }
  for (const k of Object.keys(timers)) timers[k] -= TICK * spdK;
  const ready = ['steam', 'roar', 'slam', 'howl', 'summon'].find((k) => timers[k] != null && timers[k] <= 0 && (k !== 'steam' || M.hp < M.maxhp * .5));
  if (ready) { tele(ready, L); return; }
  atkT -= TICK * spdK;
  if (atkT <= 0) { atkT = G.atkGap * phase().gapK * (.85 + rnd() * .3); hit(L); }
}
function tele(k, L) {
  const mv = G.moves[k];
  T = { k, t: mv.t, total: mv.t, ch: { n: mv.n, noInt: !mv.int, boss: 1, k } };
  M.ch = T.ch;
  say(L, 'danger tele', mv.tell.replace('{t}', mv.t));
}
function relOf(mv) { return { n: mv.n, verb: mv.verb, k: mv.k, st: mv.st, mag: mv.mag, aoe: mv.aoe, tg: mv.tg, warned: mv.t >= Instant.REACTION_SECONDS && !!mv.int, boss: 1 }; }  // M.atk 已經含階段倍率
function release(k, L) {
  const mv = G.moves[k];
  if (!L.length) return;
  if (k === 'summon') {
    for (const c of L) {
      const n = 1 + (S.phase >= 2 ? 1 : 0) + (P.alive(c).length >= 2 ? 1 : 0);
      for (let i = 0; i < n && c.mons.length < 6; i++) E.spawn(c, G.summonMons[Math.floor(rnd() * G.summonMons.length)]);
      log(c, 'danger', '牆壁的裂縫裡湧出了怪物！');
    }
    return;
  }
  if (k === 'steam') {
    const v = Math.round(M.maxhp * G.regen.steam);
    M.hp = Math.min(M.maxhp, M.hp + v); S.hp = M.hp;
    say(L, 'danger', `沒人打斷——歌利亞的傷口在蒸氣裡合起來了（HP +${fmt(v)}）。`);
    return;
  }
  const rel = relOf(mv);
  if (mv.tg === 'weak') {
    // 咆哮砲：打 HP 比例最低的人（玩家或隊友）
    let best = null, bv = 2;
    for (const u of units(L)) { const hp = u.a ? u.a.hp / u.a.s.maxhp : u.c.hp / E.stats(u.c).maxhp; if (hp < bv) { bv = hp; best = u; } }
    if (!best) return;
    for (const c of L) if (c !== best.c) log(c, 'danger', `歌利亞的咆哮砲轟向 ${best.a ? best.a.n : best.c.name}！`);
    if (best.a) P.hitAlly(best.c, M, best.a, rel); else AR().hitPlayer(best.c, M, E.stats(best.c), rel);
    return;
  }
  for (const c of L) {
    if (!c.mons.includes(M) || c.state !== 'hunt') continue;
    AR().hitPlayer(c, M, E.stats(c), rel);
    if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
  }
}
// 一般攻擊：打仇恨最高的（12% 機率亂打，被挑釁時不會）
function hit(L) {
  let u = top(L);
  if (!(M.taunt > 0) && rnd() < .12) { const U = units(L); u = U[Math.floor(rnd() * U.length)]; }
  if (M.taunt > 0) M.taunt -= G.atkGap;
  if (!u) return;
  if (u.a) P.hitAlly(u.c, M, u.a, null); else AR().hitPlayer(u.c, M, E.stats(u.c), null);
}
// 沒人在場：結束這一場（撤退或全滅），歌利亞快速再生
function idle() {
  if (!M) return;
  if (S.fight) {
    emptyT += TICK;
    if (emptyT >= 6) {
      const names = Object.values(S.fight.who), pct = Math.round(M.hp / M.maxhp * 100);
      for (const c of P.chars()) if (S.fight.who[c.id]) log(c, 'sys', `${G.lines.regen}（剩 ${pct}% 時撤退）`);
      if (names.length && S.fight.t > 20) P.news(`${names.join('、')} 挑戰樓層主歌利亞失敗了（牠剩 ${pct}% HP）。巨人的傷口冒著蒸氣，慢慢合了起來。`);
      S.fight = null; T = null; M.ch = null; M.st = {}; M.ag = { _c: 'x' }; emptyT = 0;
    }
  }
  // 打到一半的 6 秒空檔（例如有人倒下、隊友剛撤）不快速再生，只照戰鬥中的速度
  const k = S.fight ? G.regen.fight : G.regen.idle;
  if (M.hp < M.maxhp) {
    M.hp = Math.min(M.maxhp, M.hp + M.maxhp * k * TICK); S.hp = M.hp;
    if (M.hp >= M.maxhp && S.phase) { S.phase = 0; M.atk = G.atk * phase().atkK; resetTimers(.5); }
  }
}

// ---------------- 打倒 ----------------
function defeat(c, a) {
  if (raidOf(c)) return RB().defeat(c, a);
  if (!S.alive) return;
  const f = S.fight || { t: 0, dmg: {}, who: {} }, lastKey = keyOf(c, a), t = P.now();
  S.alive = false; S.hp = 0; S.respawnAt = t + RESP; S.left = RESP; S.kills++;
  if (M) { M.hp = 0; for (const x of P.chars()) if (x.mons && x.mons.includes(M)) x.mons = x.mons.filter((m) => m !== M); }
  M = null; T = null;
  const lastName = a ? `${a.n}（${c.name}的隊友）` : c.name;
  const ent = Object.entries(f.dmg).map(([k, e]) => ({ k, ...e })).filter((e) => e.d > 0).sort((x, y) => y.d - x.d);
  const total = ent.reduce((s, e) => s + e.d, 0) || 1;
  const teams = {};
  for (const e of ent) { const tm = teams[e.cid] || (teams[e.cid] = { cid: e.cid, n: e.owner, d: 0, me: 0 }); tm.d += e.d; if (!e.ally) tm.me += e.d; }
  for (const x of P.chars()) if (((inHall(x) && x.state === 'hunt') || f.interruptTeams?.[x.id]) && !teams[x.id]) teams[x.id] = { cid: x.id, n: x.name, d: 0, me: 0 };
  const order = Object.values(teams).sort((x, y) => y.d - x.d);
  order.forEach((tm, i) => { tm.rank = i + 1; });
  const day = respawnDay();
  const board = ent.slice(0, 12).map((e) => ({ n: e.n, d: Math.round(e.d), pct: Math.round(e.d / total * 1000) / 10, cid: e.cid, ally: !!e.ally, owner: e.owner }));
  for (const tm of order) {
    const x = P.chars().find((o) => String(o.id) === String(tm.cid)); if (!x) continue;
    const share = tm.d / total, lastMe = String(lastKey.split(':')[1]) === String(x.id);
    if (share < G.exc.minShare && !inHall(x) && !lastMe && !f.interruptTeams?.[x.id]) continue;
    const base = G.exc.join + Math.round(share * G.exc.share) + (lastMe ? G.exc.last : 0);
    // 舊檔以實際既有的討伐數回認。新角色只觀戰保留一般參加獎，不用掉個人首勝。
    if (x.goliathFeat == null) x.goliathFeat = !!x.cnt?.goliath;
    const first = !x.goliathFeat && (share >= G.exc.minShare || lastMe || f.interruptTeams?.[x.id]);
    if (first) x.goliathFeat = true;
    const amount = first ? Falna.firstVictory(x, Falna.needLv(F), base) : base;
    const loot = [[G.loot.shard, 1 + Math.floor(share * 4)]];
    if (tm.rank === 1 || lastMe) loot.push([G.loot.fang, 1]);
    if (tm.rank <= 3) loot.push([G.loot.hide, 1]);
    const box = x.loc && x.loc.town ? (x.mats = x.mats || {}) : x.bag;
    for (const [n, q] of loot) box[n] = (box[n] || 0) + q;
    x.cnt = x.cnt || {}; x.cnt.goliath = (x.cnt.goliath || 0) + 1;
    { const bl = tm.rank <= 3 ? 2 : 1; x.ws = x.ws || {}; x.ws.bless = (x.ws.bless || 0) + bl; x.invVer = (x.invVer || 0) + 1; log(x, 'loot rare', `崩塌的巨體底下，滾出 ${bl} 顆發著暖光的祝福石。`); }
    log(x, 'feat lvup', `✦✦ 歌利亞的巨體晃了晃，往前倒下——整個大廳都在震動。樓層主「${G.n}」被打倒了！`);
    log(x, 'feat', `最後一擊：${lastMe ? (a ? `你的隊友 ${a.n}` : '你') : lastName}。你的隊伍排第 ${tm.rank} 名（${Math.round(share * 1000) / 10}%）。`);
    const earnedExc = Falna.addExc(x, amount, first ? '首次合力討伐樓層主歌利亞' : '討伐樓層主歌利亞', F);
    log(x, 'loot q-named', `歌利亞崩成了灰，留下：${loot.map(([n, q]) => `${n}×${q}`).join('、')}${x.loc && x.loc.town ? '（已經送進倉庫）' : '（在背包裡，倒下會掉）'}。`);
    let item = null;
    const it = require('./items').rollDrop(H.api.R, F, true, 1.5);
    if (it) {
      const delivery = H.api.giveReward(x, it);
      item = `${require('./items').QUALITY[it.q].n}「${it.n}」${delivery === 'held' ? '（結算時交公會保管）' : delivery === 'converted' ? '（已換為金核）' : ''}`;
    }
    P.event(x, null, 'boss', { dmg: Math.round(tm.me), rank: tm.rank, last: lastMe && !a, share });
    for (const e of ent) if (e.cid === x.id && e.ally) P.event(x, e.ally, 'boss', { dmg: Math.round(e.d), rank: ent.indexOf(e) + 1, last: lastKey === e.k });
    const al = P.alive(x).find((y) => ent.some((e) => e.ally === y.id && e.cid === x.id));
    if (al) log(x, 'ally', `${al.n}：${PD.LINES.win[Math.floor(rnd() * PD.LINES.win.length)]}`);
    x.party.res = { n: G.n, title: G.title, secs: Math.round(f.t), total: Math.round(total), board: board.map((b) => ({ ...b, mine: String(b.cid) === String(x.id), cid: undefined })),
      last: lastName, lastMe, lastInterrupt: f.lastInterrupt || null, rank: tm.rank, teams: order.length, share: Math.round(share * 1000) / 10, exc: amount, earnedExc, loot: loot.map(([n, q]) => ({ n, q })), item, day, kills: S.kills, t: Date.now() };
    if (tm.rank === 1 && tm.d > 0) try { require('./feattp').onGoliathTop(x); } catch (e) { /* */ }
    x.bossEcho = { day: P.today(), n: G.n, f: F, kind: 'gol' }; // 回地面再結一句（只敘事）
    H.run('charDirty', x);
  }
  const names = order.filter((tm) => tm.d > 0).map((tm) => tm.n);
  P.news(`【討伐】${names.join('、') || c.name} 在嘆息大廳打倒了樓層主「${G.n}」！最後一擊：${lastName}。往 B18 的路打開了（大約第 ${day} 天重生）。`);
  S.lastKiller = lastName; S.lastDay = P.today();
  // 打完就能下去：找到大廳、被擋在這裡的人，路馬上就通了
  for (const x of P.chars()) if (x.maxFloor === F && x.lordHint && x.lordHint[F]) { try { require('./engine').explore(x, F, require('./data').exploreNeed(F)); } catch (e) { /* */ } }
  // 遠征隊卡在大廳：defeat 不發 kill，巢又不刷怪——開路後要主動接續（cmdexp.lead）
  try { H.run('bossDown', F); } catch (e) { /* */ }
  S.hist.push({ day: S.lastDay, by: lastName, names, secs: Math.round(f.t) }); S.hist = S.hist.slice(-10);
  S.fight = null; S.signup = []; S.got = {};
}
function respawn() {
  S.bornAt = P.now();
  S.alive = true; S.hp = S.maxhp = G.hp; S.phase = 0; S.fight = null; S.left = 0;
  M = null; T = null;
  P.news(`嘆息大廳的牆壁再次裂開——樓層主「${G.n}」重生了。往 B18 的路又被堵住了。`);
  for (const c of P.chars()) {
    if (!c.loc || c.loc.town) continue;
    if (c.loc.f > F) log(c, 'danger', '頭上傳來地鳴一樣的咆哮……歌利亞重生了。往地面的路被堵住了——不打倒牠，回不去。');
    else if (c.loc.f === D.SAFE_FLOOR) log(c, 'danger', '頭上傳來地鳴一樣的咆哮……歌利亞重生了。往地面的路被堵住了——不打倒牠，回不去。');
    else if (inHall(c)) log(c, 'danger', G.lines.wake);
  }
}
function respawnDay() {
  if (S.alive) return null;
  return P.today() + Math.max(0, Math.ceil((S.respawnAt - P.now()) / DAY));
}

// ---------------- 給 W 用的 API（ARCH2.md 1.3）----------------
const api = {
  alive: (f) => { const n = Number(f); if (n === F) return S.alive; return RB().alive(n); },
  info: (f) => {
    const n = Number(f);
    if (n !== F) return RB().info(n);
    return { n: G.n, alive: S.alive, respawnDay: respawnDay(), respawnIn: S.alive ? 0 : Math.max(0, Math.round(S.respawnAt - P.now())),
      lastKiller: S.lastKiller, lastDay: S.lastDay, kills: S.kills, hp: S.alive ? Math.round((M ? M.hp : S.hp) / S.maxhp * 100) : 0, fighting: S.alive ? parts().length : 0 };
  },
  // 大眷族的遠征經過：有人正在打的時候不搶（回 false，W 之後再試）
  killByNpc: (f, fam) => {
    // 不成的原因留在 api.npcNo（W 寫新聞用）：busy＝有冒險者正在打、grace＝剛重生的窗口、lose＝打不過
    api.npcNo = null;
    if (Number(f) !== F) { const ok = RB().killByNpc(Number(f), fam); api.npcNo = RB().api.npcNo; return ok; }
    if (!S.alive) return false;
    if (parts().length) { api.npcNo = 'busy'; return false; }
    // 重生後頭幾天各眷族還在準備：給玩家一段公平的討伐窗口；之後遠征隊也不一定打得過（W 會晚點再試）
    if (P.now() - (S.bornAt ?? -1e12) < NPC_GRACE * DAY) { api.npcNo = 'grace'; return false; }
    if (rnd() >= NPC_WIN) { api.npcNo = 'lose'; return false; }
    S.alive = false; S.hp = 0; S.respawnAt = P.now() + RESP; S.left = RESP; S.kills++;
    S.lastKiller = String(fam || '某個眷族'); S.lastDay = P.today(); S.fight = null; S.signup = []; S.got = {};
    S.hist.push({ day: S.lastDay, by: S.lastKiller, names: [S.lastKiller], secs: 0 }); S.hist = S.hist.slice(-10);
    M = null; T = null;
    return true;
  },
};
H.api.boss = api;
// 無參＝歌利亞（舊呼叫相容）；有樓層＝該層共用王是否已倒
const passable = (f) => (f == null || Number(f) === F) ? !S.alive : RB().passable(Number(f));

// ---------------- 介面資料 ----------------
function view(c) {
  const out = {};
  const sign = S.signup.filter((x) => x && x.n);
  out.bx = { n: G.n, alive: S.alive, hp: S.alive ? Math.round((M ? M.hp : S.hp) / S.maxhp * 1000) / 10 : 0, phase: S.phase, pn: phase().n, respawnDay: respawnDay(),
    respawnIn: S.alive ? 0 : Math.max(0, Math.round(S.respawnAt - P.now())), last: S.lastKiller, lastDay: S.lastDay, kills: S.kills, fighting: S.alive ? parts().length : 0,
    signup: sign.map((x) => x.n), signed: sign.some((x) => x.id === c.id), where: `B${F}・嘆息大廳` };
  if (S.alive && M && c.mons && c.mons.includes(M)) {
    const ent = Object.entries((S.fight && S.fight.dmg) || {}).map(([, e]) => e).sort((x, y) => y.d - x.d), total = ent.reduce((s, e) => s + e.d, 0) || 1;
    const mine = ent.filter((e) => e.cid === c.id);
    out.bf = {
      n: G.n, id: M.id, hp: Math.ceil(M.hp), maxhp: M.maxhp, phase: S.phase, pn: phase().n, marks: G.phases.slice(1).map((p) => p.at),
      tele: T ? { n: G.moves[T.k].n, left: Math.max(0, Math.ceil(T.t * 10) / 10), total: T.total, int: !!G.moves[T.k].int, k: T.k } : null,
      st: Object.entries(M.st).filter(([, s]) => s.t > 0).map(([k, s]) => ({ k, n: (AR().STATUS[k] || { n: k }).n, t: Math.ceil(s.t) })),
      regen: !on(M.st, 'bleed') && !on(M.st, 'burn'), tg: tgName(c), secs: Math.round((S.fight && S.fight.t) || 0),
      board: ent.slice(0, 8).map((e) => ({ n: e.n, d: Math.round(e.d), pct: Math.round(e.d / total * 1000) / 10, mine: e.cid === c.id, ally: !!e.ally })),
      myPct: Math.round(mine.reduce((s, e) => s + e.d, 0) / total * 1000) / 10,
      who: parts().map((x) => x.name),
    };
  }
  return out;
}

// ---------------- 指令：公會的討伐隊報名 ----------------
function command(c, m) {
  switch (m.a) {
    case 'b_signup': {
      if (!c.loc.town) return '要在地面的公會報名。';
      if (!S.alive) return '歌利亞現在不在（已經被打倒了）。';
      if ((c.lv || 1) < 2) return '公會規定：Lv.2 以上才能報名討伐隊。';
      if (S.signup.some((x) => x.id === c.id)) return '你已經報名了。';
      S.signup.push({ id: c.id, n: c.name, t: P.now() });
      let s = `你在公會報名了歌利亞討伐隊（目前 ${S.signup.length} 人）。`;
      if (!S.got[c.id]) { S.got[c.id] = 1; c.potions += 3; s += '公會的人塞給你三瓶回復藥水：「活著回來。」'; }
      log(c, 'sys', s);
      P.news(`${c.name} 報名了歌利亞討伐隊（目前 ${S.signup.length} 人：${S.signup.map((x) => x.n).join('、')}）。`);
      return null;
    }
    case 'b_unsign': {
      if (!S.signup.some((x) => x.id === c.id)) return '你沒有報名。';
      S.signup = S.signup.filter((x) => x.id !== c.id);
      log(c, 'sys', '你取消了討伐隊的報名。');
      return null;
    }
  }
  return undefined;
}

// ---------------- 存檔 ----------------
const FILE = 'boss.state';
function load(dir) {
  DIR = dir;
  // 副檔名不用 .json：server.js 會把 DATA_DIR 裡所有 .json 當角色存檔讀
  const file = path.join(dir, FILE), old = path.join(dir, 'boss.json');
  S = fresh();
  for (const f of [file, file + '.bak', old]) {
    try { if (fs.existsSync(f)) { S = norm(JSON.parse(fs.readFileSync(f, 'utf8'))); break; } } catch (e) { console.error(`${path.basename(f)} 讀不到`, e.message); }
  }
  // 舊版的 boss.json 改名收起來（下次開伺服器就不會被當成角色讀）
  try { if (fs.existsSync(old)) fs.renameSync(old, old + '.old'); } catch (_) { /* 唯讀也沒關係 */ }
  // 重生倒數用「剩幾秒」存：時間來源換了（例如世界還沒建好）也接得上
  if (!S.alive) S.respawnAt = P.now() + Math.max(0, Number(S.left) || 0);
  if (S.age != null) S.bornAt = P.now() - Math.max(0, Number(S.age) || 0);
  else if (S.alive) S.bornAt = P.now(); // 第一次建立世界：也給玩家同樣的窗口
  // 當機或重開時正在打：這一場算結束（參戰的人重開後都還沒連線），歌利亞的 HP 留著，會慢慢再生
  if (S.fight) S.fight.wipe = 1;
  M = null; T = null;
}
function save(dir) {
  dir = dir || DIR; if (!dir) return;
  if (M) S.hp = M.hp;
  S.left = S.alive ? 0 : Math.max(0, Math.round(S.respawnAt - P.now()));
  S.age = S.bornAt != null ? Math.max(0, Math.round(P.now() - S.bornAt)) : null;
  const file = path.join(dir, FILE);
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.writeFileSync(file + '.tmp', JSON.stringify(S));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('歌利亞存檔失敗', e.message); }
}
H.on('worldLoad', (dir) => load(dir));
H.on('worldSave', (dir) => save(dir));
H.on('view', view);

// 測試用
const _state = () => S;
const _reset = (o) => { S = norm(o || fresh()); M = null; T = null; emptyT = 0; };
const _M = () => M;
const _T = () => T;

module.exports = { retreat, tick, credit, defeat, interrupted, tgName, passable, api, view, command, inHall, parts, respawn, load, save, _state, _reset, _M, _T, getM };
