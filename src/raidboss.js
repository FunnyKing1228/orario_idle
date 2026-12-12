// 深層樓層主全城 raid（B27 雙頭／B37 烏戴歐斯／B49 巴洛爾）
// 同歌利亞：共用 HP、傷害累加、誰打倒都行、重生前全城可過。狀態 DATA_DIR/raidboss.state。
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

const RAIDS = PD.SHARED_LORDS;
const DAY = 1800, TICK = .5, NPC_GRACE = 4, NPC_WIN = .35;
const rnd = () => H.api.rnd();
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const on = (o, k) => !!(o && o[k] && o[k].t > 0);
const log = (c, cls, s) => E.log(c, cls, s);

const bags = {}; // floor -> bag
let DIR = null;

function fresh(G) {
  return { v: 1, alive: true, hp: G.hp, maxhp: G.hp, phase: 0, respawnAt: 0, left: 0, lastKiller: null, lastDay: null, kills: 0, hist: [], fight: null, signup: [], got: {}, bornAt: null };
}
function mkBag(G) {
  return { G, F: G.f, ZONE: G.zone, S: fresh(G), M: null, T: null, timers: {}, atkT: G.atkGap, emptyT: 0 };
}
function ensureBags() {
  for (const [f, G] of Object.entries(RAIDS)) if (!bags[f]) bags[f] = mkBag(G);
}
function norm(G, s) {
  const o = { ...fresh(G), ...(s && typeof s === 'object' ? s : {}) };
  const oldMax = Math.max(1, Number((s && s.maxhp) || o.maxhp) || G.hp);
  const oldHp = Number((s && s.hp) != null ? s.hp : o.hp);
  o.maxhp = G.hp;
  o.hp = clamp(Math.round((Number.isFinite(oldHp) ? oldHp : o.maxhp) / oldMax * o.maxhp), 0, o.maxhp);
  if (o.alive && o.hp <= 0) o.hp = o.maxhp;
  o.phase = clamp(Math.floor(o.phase) || 0, 0, G.phases.length - 1);
  o.hist = Array.isArray(o.hist) ? o.hist.slice(-10) : []; o.signup = Array.isArray(o.signup) ? o.signup : []; o.got = o.got && typeof o.got === 'object' ? o.got : {};
  if (o.fight && (typeof o.fight !== 'object' || typeof o.fight.dmg !== 'object')) o.fight = null;
  return o;
}
const phaseOf = (B) => B.G.phases[B.S.phase];
function resetTimers(B, k) {
  B.timers = {};
  for (const [key, mv] of Object.entries(B.G.moves)) { const e = mv.every[B.S.phase]; if (e > 0) B.timers[key] = e * (k + rnd() * .4); }
}
function mkM(B) {
  const G = B.G, S = B.S;
  B.M = { id: -1000 - G.f, k: G.k, n: G.n, ext: 'boss', boss: 1, bf: G.f, lord: G.f, lv: G.lv, hp: S.hp, maxhp: S.maxhp,
    atk: G.atk * phaseOf(B).atkK, def: G.def, spd: G.spd, dex: G.dex, val: 0, atb: 0, age: 0, st: {}, ag: { _c: 'x' }, ch: null, hitCap: G.hitCap || .12 };
  B.T = null; B.atkT = G.atkGap; resetTimers(B, .5);
  return B.M;
}
const inNest = (B, c) => !!(c && c.loc && !c.loc.town && !c.trip && c.loc.f === B.F && c.loc.zone === B.ZONE);
function parts(B) { return P.chars().filter((c) => inNest(B, c) && c.state === 'hunt' && c.hp > 0 && B.M && c.mons.includes(B.M)); }
const say = (L, cls, s) => { for (const c of L) log(c, cls, s); };

function bagOfMons(m) { return m && m.bf && bags[m.bf] ? bags[m.bf] : null; }
function bagOfChar(c) {
  const m = (c.mons || []).find((x) => x.ext && x.bf && bags[x.bf]);
  return m ? bags[m.bf] : null;
}
function bagAt(c) {
  if (!c || !c.loc || c.loc.town) return null;
  const B = bags[c.loc.f]; return B && c.loc.zone === B.ZONE ? B : null;
}

function join(B, c) {
  for (let i = c.mons.length - 1; i >= 0; i--) if (c.mons[i] && c.mons[i].ext) c.mons.splice(i, 1);
  if (!c.mons.includes(B.M)) c.mons.unshift(B.M);
  if (!B.S.fight) B.S.fight = { start: P.now(), t: 0, dmg: {}, who: {}, last: null, wipe: 0 };
  const first = !B.S.fight.who[c.id];
  B.S.fight.who[c.id] = c.name;
  if (first) {
    log(c, 'danger', B.G.lines.enter);
    log(c, 'danger', `樓層主「${B.G.n}」（Lv${B.G.lv}）低頭看著你。HP ${Math.round(B.M.hp / B.M.maxhp * 100)}%・${phaseOf(B).n}。`);
    const others = Object.values(B.S.fight.who).filter((n) => n !== c.name);
    if (others.length) log(c, 'sys', `一起戰鬥的冒險者：${others.join('、')}。`);
    for (const o of parts(B)) if (o !== c) log(o, 'sys', `${c.name} 衝進了${D.areaOf(B.F, B.ZONE).n}！`);
  }
}
function retreat(c) {
  const B = bagAt(c) || bagOfChar(c); if (!B) return false;
  c.mons = c.mons.filter((m) => !m.ext);
  c.loc = { f: B.F, zone: D.FLOORS[B.F].areas.find((a) => a.k !== B.ZONE)?.k || 'main' };
  log(c, 'sys', B.G.lines.flee);
  return true;
}

const keyOf = (c, a) => (a ? `a:${c.id}:${a.id}` : `p:${c.id}`);
function credit(c, a, d) {
  const B = bagOfChar(c); if (!B || !B.S.alive || !(d > 0)) return;
  if (!B.S.fight) B.S.fight = { start: P.now(), t: 0, dmg: {}, who: {}, last: null, wipe: 0 };
  const k = keyOf(c, a), e = B.S.fight.dmg[k] || (B.S.fight.dmg[k] = { n: a ? a.n : c.name, d: 0, cid: c.id, owner: c.name, ally: a ? a.id : null });
  e.d += d; B.S.fight.last = k;
  if (B.M) B.S.hp = B.M.hp;
}
function units(B, L) {
  const out = [];
  for (const c of L) {
    out.push({ c, a: null, k: P.tkey(c, B.M, 'me') });
    for (const a of P.alive(c)) out.push({ c, a, k: P.tkey(c, B.M, a.id) });
  }
  return out;
}
function threatOf(B, u) {
  const ag = B.M.ag;
  if (ag[u.k] == null) ag[u.k] = u.a ? PD.ROLE[u.a.role].start : PD.ME_START * P.meK(u.c);
  return ag[u.k];
}
function top(B, L) {
  let best = null, bv = -1;
  for (const u of units(B, L)) { const v = threatOf(B, u); if (v > bv) { bv = v; best = u; } }
  return best;
}
function tgName(c) {
  const B = bagOfChar(c); if (!B) return null;
  const L = parts(B); if (!L.length || !B.M) return null;
  const u = top(B, L); if (!u) return null;
  return u.c === c ? (u.a ? u.a.n : '你') : (u.a ? `${u.a.n}（${u.c.name}的隊友）` : u.c.name);
}
function interrupted(c, who) {
  const B = bagOfChar(c); if (!B || !B.T) return;
  const mv = B.G.moves[B.T.k]; if (!mv.int) return;
  if (B.S.fight) {
    B.S.fight.lastInterrupt = { who: who || c.name, move: mv.n };
    (B.S.fight.interruptTeams || (B.S.fight.interruptTeams = {}))[c.id] = true;
  }
  const L = parts(B);
  say(L.filter((x) => x !== c), 'feat', `${who || c.name} 打斷了${B.G.n}的「${mv.n}」！`);
  if (L.includes(c) && who) log(c, 'feat', `${who} 打斷了${B.G.n}的「${mv.n}」！`);
  B.T = null;
  const mk = Object.keys(B.G.moves).find((k) => B.G.moves[k] === mv);
  B.timers[mk] = (mv.every[B.S.phase] || 20) * .8;
  B.atkT = Math.max(B.atkT, 1.5);
}

function tele(B, k, L) {
  const mv = B.G.moves[k];
  B.T = { k, t: mv.t, total: mv.t, ch: { n: mv.n, noInt: !mv.int, boss: 1, k } };
  B.M.ch = B.T.ch;
  say(L, 'danger tele', mv.tell.replace('{t}', mv.t));
}
function relOf(mv) { return { n: mv.n, verb: mv.verb, k: mv.k, st: mv.st, mag: mv.mag, aoe: mv.aoe, tg: mv.tg, warned: mv.t >= Instant.REACTION_SECONDS && !!mv.int, boss: 1 }; }
function release(B, k, L) {
  const mv = B.G.moves[k], G = B.G, M = B.M;
  if (!L.length) return;
  if (k === 'summon') {
    const pool = G.summonMons || [];
    for (const c of L) {
      const n = 1 + (B.S.phase >= 2 ? 1 : 0) + (P.alive(c).length >= 2 ? 1 : 0);
      for (let i = 0; i < n && c.mons.length < 6 && pool.length; i++) E.spawn(c, pool[Math.floor(rnd() * pool.length)]);
      log(c, 'danger', `${G.n}從地裡喚出了援軍！`);
    }
    return;
  }
  if (k === 'steam') {
    const v = Math.round(M.maxhp * G.regen.steam);
    M.hp = Math.min(M.maxhp, M.hp + v); B.S.hp = M.hp;
    say(L, 'danger', `沒人打斷——${G.n}大量再生了（HP +${fmt(v)}）。`);
    return;
  }
  const rel = relOf(mv);
  const guarded = (c) => { const st = c.arts && c.arts.st; return on(st, 'guard') || on(st, 'stance') || on(st, 'wall') || on(st, 'brace'); };
  // B27 雙頭水蛇「劇毒瀑流」：場上有人已中毒／緩速時吸取毒血回復 1.5%
  if (k === 'venom') {
    const toxic = L.some((c) => { const st = c.arts && c.arts.st; return on(st, 'poison') || on(st, 'slow'); });
    for (const c of L) {
      if (!c.mons.includes(M) || c.state !== 'hunt') continue;
      AR().hitPlayer(c, M, E.stats(c), rel);
      if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
    }
    if (toxic && M.hp > 0) {
      const v = Math.round(M.maxhp * .015);
      M.hp = Math.min(M.maxhp, M.hp + v); B.S.hp = M.hp;
      say(L, 'danger', `${G.n}吞回瀰漫的毒霧，傷口癒合了一截（HP +${fmt(v)}）！`);
    }
    return;
  }
  // B37 黑骸骨巨人「漆黑王劍・裂空」：架起防禦姿態可彈返劍勢並讓骨王破甲 6 秒
  if (k === 'bslash') {
    let parried = 0;
    for (const c of L) {
      if (!c.mons.includes(M) || c.state !== 'hunt') continue;
      const g = guarded(c), p = E.stats(c);
      AR().hitPlayer(c, M, p, g ? { ...rel, k: rel.k * .35, st: null } : rel);
      if (g && c.hp > 0 && M.hp > 0) {
        parried++;
        const rf = Math.min(M.hp - 1, Math.round(Math.max(p.atk, p.def) * 2.5));
        if (rf > 0) { M.hp -= rf; credit(c, null, rf); log(c, 'me hit feat', `你用防禦硬架住漆黑王劍，順勢反震（${fmt(rf)} 點傷害）！`); }
      }
      if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
    }
    if (parried > 0 && M.hp > 0) { M.st.sunder = { t: 6 }; say(L, 'feat', `黑骸骨巨人的劍勢被震開，骨甲露出破綻（破甲 6 秒）！`); }
    return;
  }
  // B49 獨眼巨魔「灼熱魔眼・直視」：架起防禦／護盾可偏折視線，免除破甲並減傷 65%
  if (k === 'gaze') {
    for (const c of L) {
      if (!c.mons.includes(M) || c.state !== 'hunt') continue;
      const g = guarded(c) || on(c.arts && c.arts.st, 'shield');
      if (g) log(c, 'me', '你舉起武器與護壁偏折了灼熱魔眼的直射！');
      AR().hitPlayer(c, M, E.stats(c), g ? { ...rel, k: rel.k * .35, st: { burn: [.5, 6] } } : rel);
      if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
    }
    return;
  }
  // B60 深淵之瞳「虹膜虹吸」：抽走全場 18% 精神力（裂隙凝神藥減半）並轉為深淵之瞳的回復
  if (k === 'drain') {
    const SM = (() => { try { return require('./smith'); } catch (_) { return null; } })();
    let drained = 0;
    for (const c of L) {
      if (!c.mons.includes(M) || c.state !== 'hunt') continue;
      const p = E.stats(c);
      if (c.arts && c.arts.mp > 0) {
        const res = SM && SM.mixOn(c, 'rift_tonic') ? .5 : 1;
        const cut = Math.round(p.maxmp * .18 * res);
        const lost = Math.min(c.arts.mp, cut);
        c.arts.mp -= lost; drained += lost;
        log(c, 'danger', `深淵之瞳抽走了你的精神力（−${fmt(lost)} MP${res < 1 ? '・裂隙凝神藥減半' : ''}）！`);
      }
      AR().hitPlayer(c, M, p, rel);
      if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
    }
    if (drained > 0 && M.hp > 0) {
      const v = Math.round(M.maxhp * .012);
      M.hp = Math.min(M.maxhp, M.hp + v); B.S.hp = M.hp;
      say(L, 'danger', `${G.n}將吸來的魔力灌回虹膜（HP +${fmt(v)}）！`);
    }
    return;
  }
  // B70 墜星龍「星墜・天火焚原」：防禦大幅減傷；星核過載後龍鱗裂開（破甲 6 秒），倖存者獲得戰意反攻！
  if (k === 'nova') {
    for (const c of L) {
      if (!c.mons.includes(M) || c.state !== 'hunt') continue;
      const g = guarded(c) || on(c.arts && c.arts.st, 'shield');
      AR().hitPlayer(c, M, E.stats(c), g ? { ...rel, k: rel.k * .45 } : rel);
      if (c.hp > 0 && c.arts) { c.arts.st = c.arts.st || {}; c.arts.st.valor = { t: 10 }; log(c, 'feat', '你撐過了星火墜落！星核過載的餘暉燃起反攻戰意（戰歌 10 秒）！'); }
      if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
    }
    if (M.hp > 0) { M.st.sunder = { t: 6 }; say(L, 'feat', '星核過載裂開了——墜星龍的龍鱗露出致命破綻（破甲 6 秒）！'); }
    return;
  }
  if (mv.tg === 'weak') {
    let best = null, bv = 2;
    for (const u of units(B, L)) { const hp = u.a ? u.a.hp / u.a.s.maxhp : u.c.hp / E.stats(u.c).maxhp; if (hp < bv) { bv = hp; best = u; } }
    if (!best) return;
    for (const c of L) if (c !== best.c) log(c, 'danger', `${G.n}的「${mv.n}」轟向 ${best.a ? best.a.n : best.c.name}！`);
    if (best.a) P.hitAlly(best.c, M, best.a, rel); else AR().hitPlayer(best.c, M, E.stats(best.c), rel);
    return;
  }
  for (const c of L) {
    if (!c.mons.includes(M) || c.state !== 'hunt') continue;
    AR().hitPlayer(c, M, E.stats(c), rel);
    if (c.state === 'hunt' && !c.loc.town) P.hitAllies(c, M, rel);
  }
}
function hit(B, L) {
  let u = top(B, L);
  if (!(B.M.taunt > 0) && rnd() < .12) { const U = units(B, L); u = U[Math.floor(rnd() * U.length)]; }
  if (B.M.taunt > 0) B.M.taunt -= B.G.atkGap;
  if (!u) return;
  if (u.a) P.hitAlly(u.c, B.M, u.a, null); else AR().hitPlayer(u.c, B.M, E.stats(u.c), null);
}
function idle(B) {
  const G = B.G, M = B.M, S = B.S; if (!M) return;
  if (S.fight) {
    B.emptyT += TICK;
    if (B.emptyT >= 6) {
      const names = Object.values(S.fight.who), pct = Math.round(M.hp / M.maxhp * 100);
      for (const c of P.chars()) if (S.fight.who[c.id]) log(c, 'sys', `${G.lines.regen}（剩 ${pct}% 時撤退）`);
      if (names.length && S.fight.t > 20) P.news(`${names.join('、')} 挑戰樓層主「${G.n}」失敗了（牠剩 ${pct}% HP）。`);
      S.fight = null; B.T = null; M.ch = null; M.st = {}; M.ag = { _c: 'x' }; B.emptyT = 0;
    }
  }
  const k = S.fight ? G.regen.fight : G.regen.idle;
  if (M.hp < M.maxhp) {
    M.hp = Math.min(M.maxhp, M.hp + M.maxhp * k * TICK); S.hp = M.hp;
    if (M.hp >= M.maxhp && S.phase) { S.phase = 0; M.atk = G.atk * phaseOf(B).atkK; resetTimers(B, .5); }
  }
}

function respawnDay(B) {
  if (B.S.alive) return null;
  return P.today() + Math.max(0, Math.ceil((B.S.respawnAt - P.now()) / DAY));
}
function respawn(B) {
  const G = B.G, S = B.S;
  S.bornAt = P.now();
  S.alive = true; S.hp = S.maxhp = G.hp; S.phase = 0; S.fight = null; S.left = 0;
  B.M = null; B.T = null;
  P.news(`B${G.f}「${D.areaOf(G.f, G.zone).n}」——樓層主「${G.n}」重生了。${G.nextN}又被堵住了。`);
  for (const c of P.chars()) {
    if (!c.loc || c.loc.town) continue;
    if (inNest(B, c)) log(c, 'danger', G.lines.wake);
    else if (c.loc.f > G.f) log(c, 'danger', `遠處傳來異響……「${G.n}」重生了。往地面的路被堵住了——不打倒牠，回不去。`);
    else if (c.loc.f === G.f) log(c, 'danger', `遠處傳來異響……「${G.n}」重生了。`);
  }
}

function defeat(c, a) {
  const B = bagOfChar(c); if (!B || !B.S.alive) return;
  const G = B.G, S = B.S, F = B.F, M = B.M;
  const f = S.fight || { t: 0, dmg: {}, who: {} }, lastKey = keyOf(c, a), t = P.now();
  const RESP = G.respawnDays * DAY;
  S.alive = false; S.hp = 0; S.respawnAt = t + RESP; S.left = RESP; S.kills++;
  if (M) { M.hp = 0; for (const x of P.chars()) if (x.mons && x.mons.includes(M)) x.mons = x.mons.filter((m) => m !== M); }
  B.M = null; B.T = null;
  const lastName = a ? `${a.n}（${c.name}的隊友）` : c.name;
  const ent = Object.entries(f.dmg).map(([k, e]) => ({ k, ...e })).filter((e) => e.d > 0).sort((x, y) => y.d - x.d);
  const total = ent.reduce((s, e) => s + e.d, 0) || 1;
  const teams = {};
  for (const e of ent) { const tm = teams[e.cid] || (teams[e.cid] = { cid: e.cid, n: e.owner, d: 0, me: 0 }); tm.d += e.d; if (!e.ally) tm.me += e.d; }
  for (const x of P.chars()) if (((inNest(B, x) && x.state === 'hunt') || f.interruptTeams?.[x.id]) && !teams[x.id]) teams[x.id] = { cid: x.id, n: x.name, d: 0, me: 0 };
  const order = Object.values(teams).sort((x, y) => y.d - x.d);
  order.forEach((tm, i) => { tm.rank = i + 1; });
  const day = respawnDay(B);
  const board = ent.slice(0, 12).map((e) => ({ n: e.n, d: Math.round(e.d), pct: Math.round(e.d / total * 1000) / 10, cid: e.cid, ally: !!e.ally, owner: e.owner }));
  const featK = G.feat + 'Feat', cntK = G.feat;
  for (const tm of order) {
    const x = P.chars().find((o) => String(o.id) === String(tm.cid)); if (!x) continue;
    const share = tm.d / total, lastMe = String(lastKey.split(':')[1]) === String(x.id);
    if (share < G.exc.minShare && !inNest(B, x) && !lastMe && !f.interruptTeams?.[x.id]) continue;
    const base = G.exc.join + Math.round(share * G.exc.share) + (lastMe ? G.exc.last : 0);
    if (x[featK] == null) x[featK] = !!(x.cnt && x.cnt[cntK]);
    const first = !x[featK] && (share >= G.exc.minShare || lastMe || f.interruptTeams?.[x.id]);
    if (first) x[featK] = true;
    const amount = first ? Falna.firstVictory(x, Falna.needLv(F), base) : base;
    const loot = [[G.loot.shard, 1 + Math.floor(share * 4)]];
    if (tm.rank === 1 || lastMe) loot.push([G.loot.fang, 1]);
    if (tm.rank <= 3 && G.loot.hide) loot.push([G.loot.hide, 1]);
    const box = x.loc && x.loc.town ? (x.mats = x.mats || {}) : x.bag;
    for (const [n, q] of loot) box[n] = (box[n] || 0) + q;
    x.cnt = x.cnt || {}; x.cnt[cntK] = (x.cnt[cntK] || 0) + 1;
    { const bl = tm.rank <= 3 ? 3 : 2; x.ws = x.ws || {}; x.ws.bless = (x.ws.bless || 0) + bl; x.invVer = (x.invVer || 0) + 1; log(x, 'loot rare', `巢穴深處滾出 ${bl} 顆發著暖光的祝福石。`); }
    log(x, 'feat lvup', `✦✦ 樓層主「${G.n}」倒下了！`);
    log(x, 'feat', `最後一擊：${lastMe ? (a ? `你的隊友 ${a.n}` : '你') : lastName}。你的隊伍排第 ${tm.rank} 名（${Math.round(share * 1000) / 10}%）。`);
    const earnedExc = Falna.addExc(x, amount, first ? `首次合力討伐樓層主${G.n}` : `討伐樓層主${G.n}`, F);
    log(x, 'loot q-named', `${G.n}留下：${loot.map(([n, q]) => `${n}×${q}`).join('、')}${x.loc && x.loc.town ? '（已經送進倉庫）' : '（在背包裡）'}。`);
    let item = null;
    const it = require('./items').rollDrop(H.api.R, F, true, 1.5);
    if (it) {
      const delivery = H.api.giveReward(x, it);
      item = `${require('./items').QUALITY[it.q].n}「${it.n}」${delivery === 'held' ? '（結算時交公會保管）' : delivery === 'converted' ? '（已換為金核）' : ''}`;
    }
    P.event(x, null, 'boss', { dmg: Math.round(tm.me), rank: tm.rank, last: lastMe && !a, share, f: F });
    x.party = x.party || {};
    x.party.res = { n: G.n, title: G.title, where: `第 ${G.f} 層 ・ ${D.areaOf(G.f, G.zone).n}`, secs: Math.round(f.t), total: Math.round(total), board: board.map((b) => ({ ...b, mine: String(b.cid) === String(x.id), cid: undefined })),
      last: lastName, lastMe, lastInterrupt: f.lastInterrupt || null, rank: tm.rank, teams: order.length, share: Math.round(share * 1000) / 10, exc: amount, earnedExc, loot: loot.map(([n, q]) => ({ n, q })), item, day, kills: S.kills, t: Date.now() };
    try {
      const FT = require('./feattp');
      if (lastMe && !a && FT.isSoloFight(x, f)) FT.onDeepSolo(x, F);
    } catch (e) { /* */ }
    x.bossEcho = { day: P.today(), n: G.n, f: F, kind: 'raid' }; // 回地面再結一句（只敘事）
    H.run('charDirty', x);
  }
  const names = order.filter((tm) => tm.d > 0).map((tm) => tm.n);
  P.news(`【討伐】${names.join('、') || c.name} 打倒了 B${F} 的樓層主「${G.n}」！最後一擊：${lastName}。${G.nextN}打開了（大約第 ${day} 天重生）。`);
  S.lastKiller = lastName; S.lastDay = P.today();
  for (const x of P.chars()) if (x.maxFloor === F && x.lordHint && x.lordHint[F]) { try { require('./engine').explore(x, F, require('./data').exploreNeed(F)); } catch (e) { /* */ } }
  // 遠征隊卡在樓層主巢：defeat 不發 kill，巢 noSpawn——開路後接續（cmdexp.lead）
  try { H.run('bossDown', F); } catch (e) { /* */ }
  S.hist.push({ day: S.lastDay, by: lastName, names, secs: Math.round(f.t) }); S.hist = S.hist.slice(-10);
  S.fight = null; S.signup = []; S.got = {};
}

function tickOne(B) {
  const G = B.G, S = B.S;
  if (!S.alive) { if (P.now() >= S.respawnAt) respawn(B); return; }
  if (!B.M) {
    if (!P.chars().some((c) => inNest(B, c))) { if (S.hp < S.maxhp) S.hp = Math.min(S.maxhp, S.hp + S.maxhp * G.regen.idle * TICK); return; }
    mkM(B);
  }
  const M = B.M;
  for (const c of P.chars()) {
    if (!c.mons) continue;
    if (!inNest(B, c)) { if (c.mons.some((m) => m.ext && m.bf === B.F)) c.mons = c.mons.filter((m) => !(m.ext && m.bf === B.F)); continue; }
    if (c.state === 'rest') { retreat(c); continue; }
    if (c.state !== 'hunt' || c.hp <= 0) { if (c.mons.includes(M)) c.mons = c.mons.filter((m) => m !== M); continue; }
    if (!c.mons.includes(M) || !(S.fight && S.fight.who[c.id])) join(B, c);
  }
  const L = parts(B);
  if (!L.length) { idle(B); return; }
  B.emptyT = 0;
  S.fight.t += TICK;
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
  } else M.hp = Math.min(M.maxhp, M.hp + M.maxhp * G.regen.fight * TICK);
  S.hp = M.hp;
  const pi = M.hp / M.maxhp < G.phases[2].at ? 2 : M.hp / M.maxhp < G.phases[1].at ? 1 : 0;
  if (pi > S.phase) {
    S.phase = pi; M.atk = G.atk * phaseOf(B).atkK;
    say(L, 'danger lvup', `【${phaseOf(B).n}】${G.n}的氣勢變了！`);
    for (const k of Object.keys(G.moves)) { const e = G.moves[k].every[pi]; if (e > 0 && !(B.timers[k] > 0)) B.timers[k] = e * .4; else if (!(e > 0)) delete B.timers[k]; }
  }
  if (on(st, 'stun')) { if (B.T) { B.T = null; M.ch = null; } return; }
  const spdK = on(st, 'slow') ? .6 : 1;
  if (B.T) {
    if (M.ch !== B.T.ch) { B.T = null; return; }
    B.T.t -= TICK * spdK;
    if (B.T.t <= 0) { const k = B.T.k; B.T = null; M.ch = null; release(B, k, parts(B)); B.timers[k] = G.moves[k].every[S.phase] || 30; B.atkT = Math.max(B.atkT, 1); }
    return;
  }
  for (const k of Object.keys(B.timers)) B.timers[k] -= TICK * spdK;
  const order = ['steam', 'venom', 'bslash', 'gaze', 'drain', 'nova', 'roar', 'slam', 'howl', 'summon'].filter((k) => G.moves[k]);
  const ready = order.find((k) => B.timers[k] != null && B.timers[k] <= 0 && (k !== 'steam' || M.hp < M.maxhp * .5));
  if (ready) { tele(B, ready, L); return; }
  B.atkT -= TICK * spdK;
  if (B.atkT <= 0) { B.atkT = G.atkGap * phaseOf(B).gapK * (.85 + rnd() * .3); hit(B, L); }
}

function tick() { ensureBags(); for (const B of Object.values(bags)) tickOne(B); }

const passable = (f) => { ensureBags(); const B = bags[f]; return B ? !B.S.alive : true; };
const alive = (f) => { ensureBags(); const B = bags[f]; return !!(B && B.S.alive); };
function info(f) {
  ensureBags(); const B = bags[f]; if (!B) return null;
  return { n: B.G.n, alive: B.S.alive, respawnDay: respawnDay(B), respawnIn: B.S.alive ? 0 : Math.max(0, Math.round(B.S.respawnAt - P.now())),
    lastKiller: B.S.lastKiller, lastDay: B.S.lastDay, kills: B.S.kills, hp: B.S.alive ? Math.round((B.M ? B.M.hp : B.S.hp) / B.S.maxhp * 100) : 0, fighting: B.S.alive ? parts(B).length : 0, shared: 1, f: B.F };
}
function killByNpc(f, fam) {
  ensureBags(); const B = bags[f]; if (!B || !B.S.alive) return false;
  api.npcNo = null;
  if (parts(B).length) { api.npcNo = 'busy'; return false; }
  if (P.now() - (B.S.bornAt ?? -1e12) < NPC_GRACE * DAY) { api.npcNo = 'grace'; return false; }
  if (rnd() >= NPC_WIN) { api.npcNo = 'lose'; return false; }
  const RESP = B.G.respawnDays * DAY;
  B.S.alive = false; B.S.hp = 0; B.S.respawnAt = P.now() + RESP; B.S.left = RESP; B.S.kills++;
  B.S.lastKiller = String(fam || '某個眷族'); B.S.lastDay = P.today(); B.S.fight = null; B.S.signup = []; B.S.got = {};
  B.S.hist.push({ day: B.S.lastDay, by: B.S.lastKiller, names: [B.S.lastKiller], secs: 0 }); B.S.hist = B.S.hist.slice(-10);
  B.M = null; B.T = null;
  return true;
}
const api = { alive, info, killByNpc, npcNo: null };

function view(c) {
  ensureBags();
  const out = {};
  // 側欄：當前樓層若是共用王，顯示 bx（非歌利亞時）
  const f = c.loc && !c.loc.town ? c.loc.f : null;
  if (f && bags[f] && !(require('./boss').inHall && require('./boss').inHall(c))) {
    const B = bags[f], G = B.G, S = B.S;
    out.rx = { n: G.n, alive: S.alive, hp: S.alive ? Math.round((B.M ? B.M.hp : S.hp) / S.maxhp * 1000) / 10 : 0, phase: S.phase, pn: phaseOf(B).n, respawnDay: respawnDay(B),
      respawnIn: S.alive ? 0 : Math.max(0, Math.round(S.respawnAt - P.now())), last: S.lastKiller, lastDay: S.lastDay, kills: S.kills, fighting: S.alive ? parts(B).length : 0,
      where: `B${G.f}・${D.areaOf(G.f, G.zone).n}`, shared: 1, sig: G.sig || null, signup: S.signup.map((x) => x.n), signed: S.signup.some((x) => x.id === c.id), f: G.f };
  }
  const B = bagOfChar(c);
  if (B && B.S.alive && B.M && c.mons && c.mons.includes(B.M)) {
    const ent = Object.entries((B.S.fight && B.S.fight.dmg) || {}).map(([, e]) => e).sort((x, y) => y.d - x.d), total = ent.reduce((s, e) => s + e.d, 0) || 1;
    const mine = ent.filter((e) => e.cid === c.id);
    out.bf = {
      n: B.G.n, id: B.M.id, hp: Math.ceil(B.M.hp), maxhp: B.M.maxhp, phase: B.S.phase, pn: phaseOf(B).n, marks: B.G.phases.slice(1).map((p) => p.at),
      sig: B.G.sig || null,
      tele: B.T ? { n: B.G.moves[B.T.k].n, left: Math.max(0, Math.ceil(B.T.t * 10) / 10), total: B.T.total, int: !!B.G.moves[B.T.k].int, k: B.T.k } : null,
      st: Object.entries(B.M.st).filter(([, s]) => s.t > 0).map(([k, s]) => ({ k, n: (AR().STATUS[k] || { n: k }).n, t: Math.ceil(s.t) })),
      regen: !on(B.M.st, 'bleed') && !on(B.M.st, 'burn'), tg: tgName(c), secs: Math.round((B.S.fight && B.S.fight.t) || 0),
      board: ent.slice(0, 8).map((e) => ({ n: e.n, d: Math.round(e.d), pct: Math.round(e.d / total * 1000) / 10, mine: e.cid === c.id, ally: !!e.ally })),
      myPct: Math.round(mine.reduce((s, e) => s + e.d, 0) / total * 1000) / 10,
      who: parts(B).map((x) => x.name),
    };
  }
  return out;
}

const FILE = 'raidboss.state';
function load(dir) {
  DIR = dir; ensureBags();
  const file = path.join(dir, FILE);
  let raw = null;
  for (const f of [file, file + '.bak']) {
    try { if (fs.existsSync(f)) { raw = JSON.parse(fs.readFileSync(f, 'utf8')); break; } } catch (e) { console.error(`${path.basename(f)} 讀不到`, e.message); }
  }
  for (const [fs_, B] of Object.entries(bags)) {
    const s = raw && raw.byFloor && raw.byFloor[fs_];
    B.S = norm(B.G, s);
    if (!B.S.alive) B.S.respawnAt = P.now() + Math.max(0, Number(B.S.left) || 0);
    if (B.S.age != null) B.S.bornAt = P.now() - Math.max(0, Number(B.S.age) || 0);
    else if (B.S.alive) B.S.bornAt = P.now();
    if (B.S.fight) B.S.fight.wipe = 1;
    B.M = null; B.T = null; B.emptyT = 0;
  }
}
function save(dir) {
  dir = dir || DIR; if (!dir) return;
  ensureBags();
  const byFloor = {};
  for (const [f, B] of Object.entries(bags)) {
    if (B.M) B.S.hp = B.M.hp;
    B.S.left = B.S.alive ? 0 : Math.max(0, Math.round(B.S.respawnAt - P.now()));
    B.S.age = B.S.bornAt != null ? Math.max(0, Math.round(P.now() - B.S.bornAt)) : null;
    byFloor[f] = B.S;
  }
  const file = path.join(dir, FILE);
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.writeFileSync(file + '.tmp', JSON.stringify({ v: 1, byFloor }));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('深層樓層主存檔失敗', e.message); }
}
// 深層樓層主公會討伐隊召集（rb_signup / rb_unsign）
const RAID_LV = { 27: 3, 37: 4, 49: 5, 60: 6, 70: 6 };
function command(c, m) {
  if (m.a !== 'rb_signup' && m.a !== 'rb_unsign') return undefined;
  ensureBags();
  const f = Number(m.f), B = bags[f];
  if (!B) return '沒有這個樓層的討伐隊。';
  const S = B.S, G = B.G;
  if (m.a === 'rb_signup') {
    if (!c.loc || !c.loc.town) return '要在地面的公會報名。';
    if (!S.alive) return `${G.n}現在不在（已經被打倒了）。`;
    const need = RAID_LV[f] || 3;
    if ((c.lv || 1) < need) return `公會規定：Lv.${need} 以上才能報名 B${f}「${G.n}」討伐隊。`;
    if (S.signup.some((x) => x.id === c.id)) return '你已經報名了。';
    S.signup.push({ id: c.id, n: c.name, t: P.now() });
    let s = `你在公會報名了 B${f}「${G.n}」討伐隊（目前 ${S.signup.length} 人）。`;
    if (!S.got[c.id]) { S.got[c.id] = 1; c.potions += 3; s += '公會的人塞給你三瓶回復藥水：「活著回來。」'; }
    log(c, 'sys', s);
    P.news(`${c.name} 報名了 B${f}「${G.n}」討伐隊（目前 ${S.signup.length} 人：${S.signup.map((x) => x.n).join('、')}）。`);
    return null;
  }
  if (!S.signup.some((x) => x.id === c.id)) return '你沒有報名。';
  S.signup = S.signup.filter((x) => x.id !== c.id);
  log(c, 'sys', `你取消了 B${f}「${G.n}」討伐隊的報名。`);
  return null;
}
H.on('worldLoad', (dir) => load(dir));
H.on('worldSave', (dir) => save(dir));
H.on('view', view);
H.on('command', command);

// mist：共用王身上的魔法削弱（m.lord = floor）
H.on('dealK', (c, m, o) => {
  if (!m || !m.bf || !o || !o.mag) return;
  const G = RAIDS[m.bf]; return G && G.mist != null ? G.mist : undefined;
});

function inRaid(c) { ensureBags(); return !!bagAt(c); }
function tryJoin(c) {
  ensureBags(); const B = bagAt(c); if (!B || !B.S.alive || !c.hunt) return false;
  if (!B.M) mkM(B);
  if (!c.mons.includes(B.M)) join(B, c);
  return true;
}

const _bag = (f) => { ensureBags(); return bags[f]; };
const _reset = (f, o) => { ensureBags(); const B = bags[f]; if (!B) return; B.S = norm(B.G, o || fresh(B.G)); B.M = null; B.T = null; B.emptyT = 0; };

module.exports = { tick, credit, defeat, interrupted, tgName, passable, alive, info, killByNpc, api, view, command, retreat, inRaid, tryJoin, bagOfChar, bagAt, load, save, _bag, _reset, _release: release, RAIDS };
