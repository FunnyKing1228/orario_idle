'use strict';
// S1 祈禱師（支援流派，2026-12-08）：治癒／加護（增益）／聖域（場地）三條分支。節點資料在 artsdata.js STYLES.priest。
// 全部掛在 combatTick（戰鬥中每 0.5 秒）和 stats 鉤子上；倒下前的神蹟、復甦由 arts.js 的 saveFromDeath 呼叫。
const H = require('./hooks');
const Instant = require('./instant');
const TICK = .5;
const BAD = ['stun', 'bleed', 'burn', 'poison', 'slow', 'sunder'];
const AR = () => require('./arts');
const has = (c, k) => !!(c.arts && c.arts.sn && c.arts.sn[k]);
const M = (c, k) => AR().rankK(c, k);
const use = (c, k, n) => AR().use(c, k, n);
const allies = (c) => (c.party ? c.party.mem.filter((a) => !a.ko) : []);
const coPeers = (c) => { try { return require('./coop').peers(c); } catch (_) { return []; } };
const on = (st, k) => !!(st && st[k] && st[k].t > 0);
const any = (c) => ['p_mend', 'p_haste', 'p_sanct', 'p_bless', 'p_ward', 'p_judg', 'p_revive', 'p_ks_crus', 'p_zeal'].some((k) => has(c, k));

// 祈癒：挑 HP 比例最低的人（自己、NPC 隊友、或同場真人隊友）
function mend(c, p) {
  const a = c.arts, saint = has(c, 'p_ks_saint'), E = require('./engine');
  if (a.cd._pmend > 0) return;
  const th = saint ? .8 : .6;
  const peers = coPeers(c).map((x) => { const mx = E.stats(x).maxhp; return { peer: x, mx, r: x.hp / mx }; });
  const L = [{ me: 1, r: c.hp / p.maxhp }, ...allies(c).map((x) => ({ x, r: x.hp / x.s.maxhp })), ...peers].filter((u) => u.r < th).sort((u, v) => u.r - v.r);
  if (!L.length) return;
  const u = L[0], m = M(c, 'p_mend');
  let k = .12 * m * (saint ? 1 + .5 * M(c, 'p_ks_saint') : 1) * (has(c, 'p_ks_crus') ? .7 : 1) * (1 + (p.healPow || 0));
  a.cd._pmend = 8 / m * (saint ? .5 : 1);
  let who;
  if (u.me) { c.hp = Math.min(p.maxhp, c.hp + p.maxhp * k); who = '你'; if (has(c, 'p_purge')) purge(c, a.st); }
  else if (u.peer) {
    const before = u.peer.hp;
    u.peer.hp = Math.min(u.mx, u.peer.hp + u.mx * k);
    who = u.peer.name;
    if (has(c, 'p_purge') && u.peer.arts) purge(c, u.peer.arts.st);
    H.api.log(u.peer, 'ally heal', `${c.name} 低聲祈禱——光落在你身上，傷口慢慢合起來（+${Math.round(u.peer.hp - before)} HP）。`, 'p_mend_co');
  } else { u.x.hp = Math.min(u.x.s.maxhp, u.x.hp + u.x.s.maxhp * k); who = u.x.n; if (has(c, 'p_purge')) purge(c, u.x.fx); }
  use(c, 'p_mend'); if (saint) use(c, 'p_ks_saint');
  if (has(c, 'p_zeal')) { a.st.zeal = { t: 6 }; use(c, 'p_zeal'); }
  H.api.log(c, 'me heal', `你低聲祈禱——光落在${who === '你' ? '自己' : who}身上，傷口慢慢合起來。`, 'p_mend');
  if (has(c, 'p_ks_crus')) smite(c, p, p.matk * M(c, 'p_ks_crus'), 'p_ks_crus');
}
function purge(c, st) {
  if (!st) return;
  let n = Math.max(1, Math.round(2 * M(c, 'p_purge')));
  for (const k of BAD) if (n > 0 && st[k]) { delete st[k]; n--; use(c, 'p_purge'); }
}
// 光屬性傷害打全部的怪（聖戰士、審判、神罰分支）：正規吃戰技威力、魔法暴傷與增傷
function smite(c, p, dmg, k) {
  const A = H.api, PA = require('./party'), BO = require('./boss'); let hit = 0;
  for (const m of [...c.mons]) {
    if (!(m.hp > 0)) continue;
    const res = (m.resist || []).includes('light') ? .5 : (m.weak || []).includes('light') ? 1.5 : 1;
    let raw = dmg * res * (1 + (p.skillDmg || 0)) * (.9 + A.rnd() * .2);
    if (A.rnd() < Math.max(.15, p.crit)) raw *= 1.65 + p.critDmg * .75;
    raw *= H.mul('dealK', c, m, { mag: true, aoe: true, noAct: true, el: 'light', p });
    const d = Math.min(m.hp, Instant.single(m.maxhp, Math.max(1, Math.round(raw))));
    m.hp -= d; m.lastEl = 'light'; hit++;
    c.sess && (c.sess.dealt += d);
    PA.onPlayerHit(c, m, d);
  }
  if (hit) use(c, k);
  for (const m of [...c.mons]) if (m.hp <= 0) { if (m.ext) BO.defeat(c, null); else A.kill(c, m); }
}

H.on('combatTick', (c, p) => {
  if (!c.arts || !c.arts.sn || !any(c) || !c.mons.length) return;
  const a = c.arts; a.cd = a.cd || {}; a.st = a.st || {};
  if (has(c, 'p_mend')) mend(c, p);
  const peers = coPeers(c), E = peers.length ? require('./engine') : null;
  if (has(c, 'p_haste') && !(a.cd._phaste > 0)) {
    const m = M(c, 'p_haste'); a.cd._phaste = 20 / m;
    c.atb = Math.min(1, (c.atb || 0) + .25 * m);
    for (const x of allies(c)) x.atb = Math.min(1, (x.atb || 0) + .25 * m);
    for (const y of peers) y.atb = Math.min(1, (y.atb || 0) + .25 * m);
    use(c, 'p_haste');
    if (has(c, 'p_choir')) {
      const h = .06 * M(c, 'p_choir') * (1 + (p.healPow || 0)); c.hp = Math.min(p.maxhp, c.hp + p.maxhp * h);
      for (const x of allies(c)) x.hp = Math.min(x.s.maxhp, x.hp + x.s.maxhp * h);
      for (const y of peers) {
        const yp = E.stats(y);
        y.hp = Math.min(yp.maxhp, y.hp + yp.maxhp * h);
        if (y.arts && y.arts.mp != null) y.arts.mp = Math.min(yp.maxmp, y.arts.mp + yp.maxmp * .04 * M(c, 'p_choir'));
      }
      if (a.mp != null) a.mp = Math.min(p.maxmp, a.mp + p.maxmp * .04 * M(c, 'p_choir'));
      use(c, 'p_choir');
    }
    H.api.log(c, 'me', has(c, 'p_choir') ? '你唱起聖歌，身體一下子輕了起來，傷口也不那麼痛了。' : '你短短地祈禱了一句，身體一下子輕了起來。', 'p_haste');
    for (const y of peers) H.api.log(y, 'ally', `${c.name} ${has(c, 'p_choir') ? '唱起聖歌，腳步一輕、傷勢緩了下來' : '念出迅捷祈禱，你的腳步輕了起來'}。`, 'p_haste_co');
  }
  if (has(c, 'p_sanct')) {
    const r = .008 * M(c, 'p_sanct') * (1 + (p.healPow || 0)) * TICK;
    c.hp = Math.min(p.maxhp, c.hp + p.maxhp * r);
    for (const x of allies(c)) x.hp = Math.min(x.s.maxhp, x.hp + x.s.maxhp * r);
    for (const y of peers) { const yp = E.stats(y); y.hp = Math.min(yp.maxhp, y.hp + yp.maxhp * r); }
    use(c, 'p_sanct', TICK);
    if (has(c, 'p_judg')) smite(c, p, p.matk * .24 * M(c, 'p_judg') * TICK, 'p_judg');
  }
  if (has(c, 'p_bless')) { for (const x of allies(c)) x.atb = Math.min(1, (x.atb || 0) + .04 * M(c, 'p_bless') * TICK); for (const y of peers) y.atb = Math.min(1, (y.atb || 0) + .04 * M(c, 'p_bless') * TICK); use(c, 'p_bless', TICK); }
  // 光之帳：新的一波（上一個 tick 沒有怪），同場真人隊友也拿到一半護盾
  if (has(c, 'p_ward') && !a._pwave) {
    const v = p.maxhp * .12 * M(c, 'p_ward') * (1 + (p.healPow || 0));
    if (!on(a.st, 'shield') || a.st.shield.v < v) { a.st.shield = { t: 20, v }; use(c, 'p_ward'); }
    for (const y of peers) {
      if (!y.arts) continue; y.arts.st = y.arts.st || {};
      const yv = E.stats(y).maxhp * .06 * M(c, 'p_ward') * (1 + (p.healPow || 0));
      if (!on(y.arts.st, 'shield') || y.arts.st.shield.v < yv) y.arts.st.shield = { t: 20, v: yv };
    }
  }
  a._pwave = 1;
  // 復甦：倒下的隊友拉回來（先找 mem 裡的，再找這趟撤回 gone 且仍在 down 冷卻裡的隊友）
  if (has(c, 'p_revive') && !(a.cd._prev > 0) && c.party) {
    let x = c.party.mem.find((y) => y.ko && c.party.down && c.party.down[y.id]);
    if (!x && c.party.gone && c.party.down) {
      const gi = c.party.gone.findIndex((g) => g && g.ko && c.party.down[g.id] && g._snap);
      if (gi >= 0) {
        const g = c.party.gone.splice(gi, 1)[0];
        x = g._snap; c.party.mem.push(x);
      }
    }
    if (x) {
      x.ko = false; x.hp = Math.max(1, Math.round(x.s.maxhp * .3 * M(c, 'p_revive'))); x.doing = ''; delete c.party.down[x.id];
      a.cd._prev = 180 / M(c, 'p_revive'); use(c, 'p_revive');
      H.api.log(c, 'feat', `你跪在 ${x.n} 身邊祈禱——${x.n} 咳了一聲，撐著站了起來。`);
    }
  }
});
// 一波打完：下一波再張光之帳
H.on('kill', (c) => { if (c.arts && !c.mons.length) c.arts._pwave = 0; });
// 攻擊加成：祝福、熱誠；聖者的代價（stats 鉤子改的是裝備加總：加在攻擊％、魔法威力％上）
H.on('stats', (c, r) => {
  if (!c.arts || !c.arts.sn) return;
  let k = 0;
  if (has(c, 'p_bless') && c.mons && c.mons.length) k += .1 * M(c, 'p_bless');
  if (has(c, 'p_zeal') && on(c.arts.st, 'zeal')) k += .2;
  if (has(c, 'p_ks_saint')) k -= .2;
  if (k) { r.atkPct = (r.atkPct || 0) + k; r.magPct = (r.magPct || 0) + k; }
});
// 倒下前：神蹟（每趟一次）→ 一個人時的復甦
function saveFromDeath(c, p) {
  const a = c.arts;
  if (has(c, 'p_cap') && !a.miracle) {
    a.miracle = 1; const m = M(c, 'p_cap');
    c.hp = Math.max(1, Math.round(p.maxhp * m)); a.st.shield = { t: 20, v: p.maxhp * .3 };
    for (const x of allies(c)) x.hp = Math.max(x.hp, Math.round(x.s.maxhp * m));
    const peers = coPeers(c);
    if (peers.length) {
      const E = require('./engine');
      for (const y of peers) { const yp = E.stats(y); y.hp = Math.max(y.hp, Math.round(yp.maxhp * m)); H.api.log(y, 'feat', `${c.name} 倒下前降下的奇蹟之光也包住了你，傷口瞬間癒合！`); }
    }
    use(c, 'p_cap');
    H.api.log(c, 'feat', '倒下的瞬間，天上落下一道光——奇蹟。你站了起來，身邊的每個人都被光包住了。');
    return true;
  }
  if (has(c, 'p_revive') && !allies(c).length && !(a.cd._prevs > 0)) {
    const m = M(c, 'p_revive'); a.cd._prevs = 600 / m;
    c.hp = Math.max(1, Math.round(p.maxhp * .15 * m)); use(c, 'p_revive');
    H.api.log(c, 'feat', '眼前一黑的瞬間，你聽見了自己的祈禱聲。你撐住了。');
    return true;
  }
  return false;
}
module.exports = { saveFromDeath, _mend: mend };
