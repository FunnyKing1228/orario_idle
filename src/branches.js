'use strict';
// S2 流派分支的效果引擎：branchdata.js 的 fx 是資料，這裡統一接到鉤子上（arts.js 的 dealK／dealt／takenK／taken／evaded，
// 引擎的 stats／combatTick／kill）。數值乘上節點的熟練度（I 40% … V 100%）；fixed 的（代價）不乘。
// 只有學了節點才會動到亂數，所以沒點分支的人（含模擬器）完全不受影響。
const H = require('./hooks');
const Instant = require('./instant');
const AD = require('./artsdata');
const TICK = .5;
const AR = () => require('./arts');
const FX = []; // [節點 key, fx]
for (const [k, N] of Object.entries(AD.NODE)) for (const f of N.fx || []) FX.push([k, f]);
const has = (c, k) => !!(c.arts && c.arts.sn && c.arts.sn[k]);
const M = (c, k) => AR().rankK(c, k);
const sc = (c, k, f) => (f.fixed ? 1 : M(c, k));
const allies = (c) => (c.party ? c.party.mem.filter((a) => !a.ko) : []);
const coPeers = (c) => { try { return require('./coop').peers(c); } catch (_) { return []; } };
const on = (st, k) => !!(st && st[k] && st[k].t > 0);
const mine = (c) => (c.arts && c.arts.sn ? FX.filter(([k]) => c.arts.sn[k]) : []);

function cond(c, f, p) {
  if (!f.if) return true;
  const hpR = c.hp / ((p && p.maxhp) || (c.arts && c.arts._mx) || Math.max(1, c.hp)); // 不在這裡呼叫 stats（會繞回 stats 鉤子）
  switch (f.if) {
    case 'fight': return !!(c.mons && c.mons.length);
    case 'low': return hpR < .5;
    case 'dying': return hpR < .35;
    case 'hp30': return hpR < .3 && hpR > 0;
    case 'party': return allies(c).length > 0 || coPeers(c).length > 0;
    case 'solo': return !allies(c).length && !coPeers(c).length;
    case 'guard': return on(c.arts.st, 'guard');
    case 'one': return (c.mons || []).filter((m) => m.hp > 0).length === 1;
    case 'many': return (c.mons || []).filter((m) => m.hp > 0).length >= 3;
    case 'allyLow': return allies(c).some((a) => a.hp < a.s.maxhp * .35) || coPeers(c).some((y) => y.hp < ((y.arts && y.arts._mx) || Math.max(1, y.hp)) * .35);
    case 'mpHigh': return !!(c.arts && p && p.maxmp && c.arts.mp >= p.maxmp * .5);
    case 'shield': return !!(c.eq && c.eq.shield && c.eq.shield.slot === 'shield');
    default: if (f.if.startsWith('buff:')) return on(c.arts.st, f.if.slice(5)); return true;
  }
}
const pass = (f, o) => !f.f || Object.entries(f.f).every(([k, v]) => (k === 'notMag' ? !o.mag : !!o[k] === !!v));
// 對象的狀態：poisoned 中毒、bleeding 流血、clean 沒中毒也沒流血、ctl 暈眩或緩速、strong 強敵、lowT 目標 HP<30%
const stOn = (m, k) => !!(m && m.st && m.st[k] && m.st[k].t > 0);
function vsOk(f, m) {
  if (!f.vs) return true; if (!m) return false;
  switch (f.vs) {
    case 'poisoned': return stOn(m, 'poison');
    case 'bleeding': return stOn(m, 'bleed');
    case 'clean': return !stOn(m, 'poison') && !stOn(m, 'bleed');
    case 'ctl': return stOn(m, 'stun') || stOn(m, 'slow');
    case 'strong': return !!(m.rare || m.elite || m.boss || m.ext || m.lord || m.k === 'mino');
    case 'lowT': return m.hp < m.maxhp * .3;
    case 'trapped': return !!m.trapped;
    case 'free': return !stOn(m, 'stun') && !stOn(m, 'slow');
    default: return true;
  }
}
// 分支的毒：每秒扣 攻擊×0.26（×熟練度×異常增傷）；疊加取比較強的，並記住樓層主歸屬
function poison(c, p, m, secs, k) {
  const S = m.st || (m.st = {}), d = p.atk * .26 * k * (1 + ((p && p.dotDmg) || 0)), cur = S.poison;
  S.poison = { t: Math.max(secs, cur && cur.t > 0 ? cur.t : 0), d: Math.max(d, (cur && cur.d) || 0), ...(m.ext ? { by: 'p:' + c.id } : {}) };
}

// 一個觸發型效果（機率、數值都乘熟練度：I 40% … V 100%）
function fire(c, k, f, ctx) {
  const a = c.arts, A = H.api, E = require('./engine');
  const p = ctx.p || E.stats(c), m = sc(c, k, f), key = '_br' + k + (f.tag || '');
  if (f.cd && a.cd[key] > 0) return;
  if (f.ch && A.rnd() >= f.ch * m) return;
  if (f.tgt && !ctx.m) ctx = { ...ctx, m: c.mons.find((x) => x.hp > 0) }; // 時機沒有對象（新的一波、每秒）：打第一隻
  const mon = ctx.m && c.mons.includes(ctx.m) && ctx.m.hp > 0 ? ctx.m : null;
  if (f.vs && !vsOk(f, ctx.m)) return;
  if (f.cd) a.cd[key] = f.cd;
  const peers = coPeers(c);
  if (f.heal) c.hp = Math.min(p.maxhp, c.hp + p.maxhp * f.heal * m * (1 + (p.healPow || 0)));
  if (f.hurt) c.hp = Math.max(1, c.hp - p.maxhp * f.hurt * (f.fixedHurt ? 1 : m));
  if (f.allyHeal) {
    const hk = 1 + (p.healPow || 0);
    for (const x of allies(c)) x.hp = Math.min(x.s.maxhp, x.hp + x.s.maxhp * f.allyHeal * m * hk);
    for (const y of peers) { const yp = E.stats(y); y.hp = Math.min(yp.maxhp, y.hp + yp.maxhp * f.allyHeal * m * hk); }
  }
  if (f.lowAlly) {
    const hk = 1 + (p.healPow || 0);
    const pool = [...allies(c).map((x) => ({ npc: x, r: x.hp / x.s.maxhp })), ...peers.map((y) => { const yp = E.stats(y); return { peer: y, mx: yp.maxhp, r: y.hp / yp.maxhp }; })].sort((u, v) => u.r - v.r);
    const u = pool[0];
    if (u && u.npc) u.npc.hp = Math.min(u.npc.s.maxhp, u.npc.hp + u.npc.s.maxhp * f.lowAlly * m * hk);
    else if (u && u.peer) u.peer.hp = Math.min(u.mx, u.peer.hp + u.mx * f.lowAlly * m * hk);
  }
  if (f.atb) c.atb = Math.min(1, (c.atb || 0) + f.atb * m);
  if (f.allyAtb) {
    for (const x of allies(c)) x.atb = Math.min(1, (x.atb || 0) + f.allyAtb * m);
    for (const y of peers) y.atb = Math.min(1, (y.atb || 0) + f.allyAtb * m);
  }
  if (f.shield) { const v = p.maxhp * f.shield * m; if (!on(a.st, 'shield') || a.st.shield.v < v) a.st.shield = { t: 20, v }; }
  if (f.mp && a.mp != null) a.mp = Math.min(p.maxmp, a.mp + p.maxmp * f.mp * m);
  if (f.buff) a.st[f.buff.k] = { t: f.buff.t };
  const tg = f.all ? c.mons.filter((x) => x.hp > 0 && (f.all !== 'others' || x !== ctx.m)) : mon ? [mon] : [];
  const isTrap = k.startsWith('rt_') || f.trapMark;
  for (const x of tg) {
    if (isTrap) x.trapped = 1; // 修復陷阱大師未標記受困導致專屬組合技 0% 觸發
    if (f.stun) AR().applyM(c, p, x, 'stun', f.stun, null, tg.length > 1);
    if (f.slow) AR().applyM(c, p, x, 'slow', f.slow);
    if (f.bleed) AR().applyM(c, p, x, 'bleed', f.bleed);
    if (f.sunder) AR().applyM(c, p, x, 'sunder', f.sunder);
    if (f.poison) poison(c, p, x, f.poison, m);
    if (f.burn) AR().applyM(c, p, x, 'burn', f.burn);
  }
  if (f.leech && ctx.d && !(c.lvGate && c.lvGate.fight)) c.hp = Math.min(p.maxhp, c.hp + ctx.d * f.leech * m);
  const PA = () => require('./party'), BO = () => require('./boss');
  const finish = (x) => { if (x.ext) BO().defeat(c, null); else A.kill(c, x); };
  // 正規化分支傷害：讓陷阱、召喚、元素連鎖、屬性附魔與組合技都能吃戰技威力、暴擊與增傷，在 B50–70 真正能打
  const scaledHit = (x, base, mag) => {
    if (!x || !(x.hp > 0)) return 0;
    let d = base * (1 + (p.skillDmg || 0)) * (.9 + A.rnd() * .2);
    if (A.rnd() < (mag ? Math.max(.15, p.crit * .7) : p.crit)) d *= mag ? (1.65 + p.critDmg * .75) : (1 + p.critDmg);
    d *= H.mul('dealK', c, x, { art: !mag, mag: !!mag, aoe: true, noAct: true, br: true, p });
    const v = Instant.limit(c, x, Math.min(x.hp, Instant.single(x.maxhp, Math.max(1, Math.round(d)))));
    x.hp -= v; c.sess && (c.sess.dealt += v); if (v > 0) PA().onPlayerHit(c, x, v);
    return v;
  };
  if (f.dmgAll) {
    for (const x of [...c.mons]) if (x.hp > 0) {
      if (isTrap) x.trapped = 1;
      scaledHit(x, p.atk * f.dmgAll * m * (1 + (p.aoe || 0) * .5), false);
    }
    for (const x of [...c.mons]) if (x.hp <= 0 && !(ctx.inStrike && x === ctx.m)) finish(x);
  }
  // 魔法彈：對象（bolt）或另一隻（boltOther）受到魔法攻擊 ×k；全體魔法傷害 dmgAllM
  const zap = (x, k2) => scaledHit(x, p.matk * k2 * m, true);
  if (f.bolt && mon) zap(mon, f.bolt);
  if (f.boltOther) { const L = c.mons.filter((x) => x !== ctx.m && x.hp > 0); if (L.length) zap(L[Math.floor(A.rnd() * L.length)], f.boltOther); }
  if (f.dmgAllM) for (const x of c.mons) zap(x, f.dmgAllM);
  if (f.bolt || f.boltOther || f.dmgAllM) for (const x of [...c.mons]) if (x.hp <= 0 && x !== ctx.m) finish(x);
  if (f.bolt && mon && mon.hp <= 0 && c.mons.includes(mon) && !ctx.inStrike) finish(mon);
  if (f.splash && ctx.m) for (const x of [...c.mons]) if (x !== ctx.m && x.hp > 0) AR().strike(c, p, x, f.splash * m, '的餘勁掃到', true, { noAct: 1, br: 1, gk: .2 });
  if (mon && (f.reflect || f.reflectRaw)) {
    const baseRef = (f.reflect ? ctx.d * f.reflect : (ctx.raw || ctx.d) * f.reflectRaw) * m;
    // Lv.3+ 深層反傷補上攻防下限，避免百萬血怪反彈幾十點完全刮痧（保留 Lv.1 荊棘精準測試）
    const floorRef = (c.lv || 1) >= 3 ? (p.atk * .45 + p.def * 1.4) * (f.reflect || f.reflectRaw) * 2.2 * m : 0;
    const v = Math.min(mon.hp, Math.round(Math.max(baseRef, floorRef)));
    if (v > 0) { mon.hp -= v; c.sess && (c.sess.dealt += v); PA().onPlayerHit(c, mon, v); A.log(c, 'me hit', `${mon.n} 被彈回 ${v} 點傷害。`, '_brref'); if (mon.hp <= 0) finish(mon); }
  }
  const cb = AD.NODE[k] && AD.NODE[k].s === 'combo'; // S4 分支組合技：紀錄寫「◆ 組合技」並計次
  if (cb) { a.cc = a.cc || {}; a.cc[k] = (a.cc[k] || 0) + 1; if (f.say) A.log(c, 'combo', `◆ 組合技・${AD.NODE[k].n}！${f.say}。`, 'combo:' + k); }
  if (mon && f.hit && mon.hp > 0 && c.mons.includes(mon)) AR().strike(c, p, mon, f.hit * m, f.say || '反擊', false, { noAct: 1, br: 1, gk: .3 });
  else if (f.say && !cb) A.log(c, 'me', f.say + '。', '_brs' + k);
  AR().use(c, k);
}
function run(c, when, ctx) {
  for (const [k, f] of mine(c)) if (f.on === when && pass(f, ctx) && cond(c, f, ctx.p)) fire(c, k, f, ctx);
}

H.on('stats', (c, r) => {
  for (const [k, f] of mine(c)) if (f.p && cond(c, f)) r[f.p] = (r[f.p] || 0) + f.v * sc(c, k, f);
});
H.on('dealK', (c, mon, o) => {
  let x = 1;
  const p = (o && o.p) || (c && c.st ? require('./engine').stats(c) : null);
  for (const [k, f] of mine(c)) if (f.deal && pass(f, o) && cond(c, f, p) && vsOk(f, mon)) { x *= 1 + f.deal * sc(c, k, f); if (f.use) delete c.arts.st[f.use]; if (!o.noAct) AR().use(c, k); }
  return x;
});
H.on('takenK', (c, mon, o) => {
  let x = 1;
  for (const [k, f] of mine(c)) if (f.take && pass(f, o) && cond(c, f, o.p) && vsOk(f, mon)) { x *= Math.max(.05, 1 + f.take * sc(c, k, f)); AR().use(c, k); }
  return x;
});
H.on('dealt', (c, m, d, o) => run(c, 'dealt', { ...o, m, d, inStrike: 1 }));
H.on('taken', (c, m, d, o) => {
  run(c, 'taken', { ...o, m, d });
  // 純被動：被打中／格擋／組隊時被打／殘血被打（看節點的 u 與 if）
  trainPassive(c, '被打中', o);
  if (o && o.blk) trainPassive(c, '格擋', o);
  trainPassive(c, '組隊時被打', o);
  trainPassive(c, '殘血被打', o);
});
H.on('evaded', (c, m, p) => {
  run(c, 'evaded', { m, p });
  trainPassive(c, '閃避', { p }); // 暗處等：純迴避被動靠閃避練
});
H.on('kill', (c, m) => { if (c.arts) { run(c, 'kill', { m }); if (!c.mons.length) c.arts._brWave = 0; } });
H.on('combatTick', (c, p) => {
  const L = mine(c); if (!L.length) return;
  const a = c.arts; a.cd = a.cd || {}; a._mx = p.maxhp;
  if (!a._brWave) { a._brWave = 1; run(c, 'wave', { p }); }
  a._brT = (a._brT || 0) + TICK;
  for (const [k, f] of L) if (f.on === 'tick' && cond(c, f, p)) {
    const e = f.every || 1; if (Math.floor(a._brT / e) === Math.floor((a._brT - TICK) / e)) continue;
    fire(c, k, f, { p });
  }
});
// 純被動（整顆只有 p: 加成、不會自己觸發 use）照 u 練熟練
// 施法／出手／暴擊／喝藥／閃避／格擋／被打中／組隊時被打／殘血被打
const PASSIVE_U = new Set(['施法', '出手', '暴擊', '喝藥', '閃避', '格擋', '被打中', '組隊時被打', '殘血被打']);
function trainPassive(c, u, ctx) {
  if (!c.arts || !c.arts.sn) return;
  const p = ctx && ctx.p, done = new Set();
  for (const [k] of mine(c)) {
    if (done.has(k)) continue;
    const N = AD.NODE[k]; if (!N || N.u !== u || !PASSIVE_U.has(u)) continue;
    const all = N.fx || [];
    // 有 on／deal／take 的會自己 use；這裡只練「整顆純 p:」
    if (!all.length || all.some((x) => x.on || x.deal != null || x.take != null) || !all.some((x) => x.p)) continue;
    if (!all.filter((x) => x.p).some((x) => cond(c, x, p))) continue;
    done.add(k);
    AR().use(c, k);
  }
}
H.on('spellCast', (c) => trainPassive(c, '施法'));
H.on('basicHit', (c) => trainPassive(c, '出手'));
H.on('crit', (c) => trainPassive(c, '暴擊'));
H.on('potion', (c) => trainPassive(c, '喝藥'));
// 回城：下一趟重新算一波
H.on('town', (c) => { if (c.arts) c.arts._brWave = 0; });
module.exports = { FX, cond, vsOk, trainPassive };
