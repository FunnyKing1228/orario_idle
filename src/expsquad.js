// W5 遠征的小隊（使用者 12-08：「遠征時也有指揮官，一次看到各個小隊的狀況……家人一起推進」「哪個小隊在承受傷害、哪個要到後面回血，各司其職」
// 「法師的支援 buff 一次給大範圍的人」「領域內瘋狂給隊友回血」「25 層以後怪物更常打玩家、傷害更高，靠治療的家人把血拉回來」）
//
// 遠征帶下去的後援隊，由指揮官（後援隊裡指揮最高的人）編成四人一組的小隊，分派職責：
//   先鋒：擋在最前面吃傷害（你受到的傷害約 −45%；深層加成後仍應比沒人護時輕）
//   主攻：清掉圍上來的怪（戰果算進遠征）
//   支援：治療補所有小隊的血；Lv.3 以上的治療展開「領域回復」，你也一直回血；法師給全體加攻擊與防禦（看等級）
//   （12-09 使用者：「大家都要好好做事」「就算不在支援隊也應該補血」）每個治療都出手：在支援隊的照看全體，
//   在其他隊的先顧自己隊（邊打邊補，效率打折），自己隊沒事就幫最危險的那隊。招式看等級：
//   急救（單隊）、群體治癒 Lv.2（兩隊以上受傷時）、領域 Lv.3（支援隊）、復甦 Lv.4（把倒下的小隊拉起來）；
//   法師：援護（全體攻防，取最高等級那位，不疊加）、結界 Lv.3（先鋒快撐不住時替他擋幾輪）。
//   後備：在後面待命；前面的小隊血掉到撤退線，就上去換人
//   遊擊（jr）：支援有餘韻、指揮夠時，指揮官讓後輩也上去清怪（血壓一上來就收回後備）
// 指揮越高：撤退線抓得越準、支援越好、越敢讓後輩上場。整個遠征結束時指揮官會成長（command.js）。
// 小隊只在你戰鬥的時候行動（每 3 秒一步）。你本人編進其中一隊（優先主攻，不另開「前線」位）：
// 先鋒小隊擋傷、主攻清周圍（戰果加總）、支援補血、後備換班／餘韻時遊擊。出怪上限／速度會跟著抬高。
// 受傷也照你所在小隊的職責分攤；身邊沒有前衛隊員時，先鋒會再多擋一截（不然招全砸在你身上）。
'use strict';
const H = require('./hooks');
const WM = () => require('./world');
const CM = () => require('./command');
const SQ = () => require('./squad');
const PY = () => { try { return require('./party'); } catch (_) { return null; } };

const STEP = 3;            // 秒
const DUTY = { van: '先鋒', atk: '主攻', sup: '支援', res: '後備', jr: '遊擊' };
const DUTY_HIT = { van: 1, atk: .55, jr: .4, sup: .2, res: 0 };
const DEEP = 25;           // 這一層以後怪物更兇
const DEEP_K = { dmg: 1.2, spd: 1.15, aggro: .3 };
const VAN_K = .55;         // 先鋒擋在前面：基礎減傷
const PC_DUTY_K = .5;      // 你編在小隊裡：職責越後面傷越少（0.5＋0.5×DUTY_HIT）
const VAN_SOLO_K = .62;    // 身邊沒前衛、只靠抽象先鋒時再乘（否則 100% 招打你）
const SQ_CAP = 2;          // 遠征時額外出怪上限（先鋒／主攻在場再加；B50+ 收斂）
const SQ_RATE = .55;       // 遠征時出怪間隔倍率（越小越密；B50+ 放寬）
const SQ_DEEP = 50;        // 這一層起遠征少塞一點（深層 deepPack 已經很兇）
const floorLv = (f) => 1 + Math.max(0, (f || 1) - 1) / 12;   // B13≈Lv2、B25≈Lv3、B37≈Lv4、B49≈Lv5
const P = (lv) => SQ().pw(lv, 0);

function px() { return WM()._pexp; }
// 指揮官：後援隊（和前線的家人）裡指揮最高的
function cmdrOf(L) { let best = null, bv = -1; for (const n of L) { const v = CM().cmdOf(n); if (v > bv) { bv = v; best = n; } } return best; }

// 指揮＋治療決定「除了先鋒／主攻外還敢讓幾隊上去打」（其餘留後備換班）
function jrSlots(cmd, healN, spare) {
  if (spare <= 0) return 0;
  if (healN < 1) return 0; // 沒治療就保守，全留後備
  let n = Math.floor(cmd / 45);           // 指揮 45／90／135… 各多一隊
  if (healN >= 2) n += 1;
  if (healN >= 3) n += 1;
  if (cmd >= 70 && healN >= 2) n += 1;    // 指揮好又有餘韻治療：再多放一隊
  return Math.min(spare, Math.max(0, n));
}
// 編隊：依角色平均分配（每隊盡量有前衛、治療），強的隊當先鋒，治療最多的當支援；餘下依指揮／治療決定主攻 vs 後備
function form(x) {
  const ns = px().corpsOf(x).filter((n) => n.st === 'exp');
  if (ns.length < 2) return null;
  const cm = cmdrOf(ns), N = Math.max(1, Math.round(ns.length / 4)), cmd = cm ? CM().cmdOf(cm) : 0;
  const by = (r) => ns.filter((n) => (n.role || 'front') === r).sort((a, b) => b.lv - a.lv);
  const groups = Array.from({ length: N }, () => []);
  let i = 0; for (const n of [...by('front'), ...by('heal'), ...by('back')]) { groups[i % N].push(n); i++; }
  const pw = (g) => g.reduce((s, n) => s + P(n.lv), 0), heals = (g) => g.filter((n) => n.role === 'heal').length;
  const healN = ns.filter((n) => n.role === 'heal').length;
  const order = groups.map((g, k) => ({ g, k })).filter((o) => o.g.length);
  const duty = {};
  if (order.length === 1) duty[order[0].k] = 'van';
  else {
    const sup = [...order].sort((a, b) => heals(b.g) - heals(a.g) || pw(a.g) - pw(b.g))[0];
    duty[sup.k] = 'sup';
    const rest = order.filter((o) => o !== sup).sort((a, b) => pw(b.g) - pw(a.g));
    rest.forEach((o, j) => {
      if (j === 0) duty[o.k] = 'van';
      else if (j === 1) duty[o.k] = 'atk';
      else duty[o.k] = 'res';
    });
    // 強隊當主攻／先鋒；多餘的後備裡，依指揮與治療餘韻先派幾隊當主攻（仍至少留一隊後備換班，除非只剩一隊）
    const spare = rest.slice(2);
    const keep = spare.length <= 1 ? spare.length : Math.max(1, spare.length - jrSlots(cmd, healN, spare.length));
    const push = spare.length - keep;
    spare.slice(0, push).forEach((o) => { duty[o.k] = 'atk'; });
  }
  const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const squads = order.map((o, j) => { const mx = Math.round(o.g.reduce((s, n) => s + 100 * P(n.lv), 0)); return { id: j, n: `第${NUM[j] || j + 1}小隊`, ids: o.g.map((n) => n.id), duty: duty[o.k], hp: mx, mx, st: 'ok', kills: 0, tank: 0, heal: 0 }; });
  return { cmdr: cm ? cm.id : null, squads, kills: 0, log: [], t: 0, swaps: 0, downs: 0, pcQ: null, spot: null, hi: [], mvp: {}, rally: 0, aegis: 0 };
}
// 把你編進其中一隊：優先主攻（跟大家一起打），沒主攻才進先鋒／遊擊／支援
function seatPc(S) {
  if (!S || !(S.squads || []).length) return;
  const ok = (d) => S.squads.find((q) => q.duty === d && q.st !== 'down');
  const q = ok('atk') || ok('van') || ok('jr') || ok('sup') || S.squads.find((q) => q.st !== 'down') || S.squads[0];
  S.pcQ = q ? q.id : null;
}
function pcSquad(S) {
  if (!S || S.pcQ == null) return null;
  return S.squads.find((q) => q.id === S.pcQ) || null;
}
function pcDutyHit(c) {
  const S = activeSq(c); if (!S) return null;
  const q = pcSquad(S); if (!q) return null;
  if (q.st === 'back' || q.st === 'down') return vanOk(c) ? .25 : 1;
  return DUTY_HIT[q.duty] == null ? .55 : DUTY_HIT[q.duty];
}
function hasPartyFront(c) {
  try { const P = PY(); return !!(P && P.alive && P.alive(c).some((a) => a.role === 'front')); } catch (_) { return false; }
}
const sqLog = (S, s) => { S.log.push(s); if (S.log.length > 30) S.log.shift(); };
const heroTag = (n) => n ? `${n.alias ? `『${n.alias}』` : ''}${n.n}（Lv.${n.lv}）` : '前線隊友';
const mvpOf = (S, n) => {
  if (!S || !n) return null;
  S.mvp = S.mvp || {};
  return S.mvp[n.id] || (S.mvp[n.id] = { id: n.id, n: n.n, alias: n.alias || '', lv: n.lv, role: n.role || 'front', tank: 0, guardN: 0, heal: 0, saveN: 0, dmg: 0, kills: 0, breakN: 0 });
};
const pushSpot = (S, c, kind, txt, logCls, keepHi) => {
  if (!S) return;
  S.spot = { kind, txt, t: 6 };
  sqLog(S, txt);
  if (keepHi) { S.hi = S.hi || []; if (S.hi.length < 18) S.hi.push({ kind, txt }); }
  if (c) {
    try {
      const E = require('./engine'), A = px(), r = A && A.pexpRoot && A.pexpRoot(c);
      const list = r ? A.pexpMembers(r.L, r.x) : [c];
      for (const o of list) if (o && o.loc && !o.loc.town && !o.trip) E.log(o, logCls || 'ally', txt);
    } catch (_) { /* */ }
  }
};
const memHeal = (q) => { const A = px(); return q.ids.map(A.npcById).filter((n) => n && n.role === 'heal'); };
const memMage = (q) => { const A = px(); return q.ids.map(A.npcById).filter((n) => n && (n.role === 'back' || n.wt === 'staff')); };
const livingNpcs = (S) => {
  if (!S) return [];
  const A = px();
  return S.squads.filter((q) => q.st !== 'down').flatMap((q) => q.ids.map(A.npcById).filter(Boolean));
};
const MAGE_EL = [['炎刃', '烈焰'], ['蒼雷', '雷光'], ['霜鋒', '寒霜'], ['星輝', '聖光']];
const elOfNpc = (n) => { let h = 0; const s = String((n && n.id) || 'a'); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return MAGE_EL[Math.abs(h) % MAGE_EL.length]; };
// 法師援護（魔導附刃）：攻防 +3%×等級（最多 18%），指揮越好越強，另附元素暴傷
function mageBuffOf(S) {
  if (!S) return null;
  const A = px(), mages = S.squads.filter((q) => q.st !== 'down').flatMap(memMage).sort((a, b) => b.lv - a.lv); if (!mages.length) return null;
  const lv = Math.max(...mages.map((n) => n.lv)), cm = S.cmdr && A.npcById(S.cmdr), ck = 1 + (cm ? CM().cmdOf(cm) : 0) / 200;
  let mk = 1; try { mk = require('./npcsig').sqFx(mages).mage || 1; } catch (_) { /* */ }
  const v = Math.min(.18, .03 * lv * mk) * ck, pct = Math.round(v * 100);
  const [blade, elN] = elOfNpc(mages[0]);
  const cdmg = lv >= 3 ? Math.min(.12, .02 * lv) : 0;
  return { pct, v, cdmg, blade, elN, n: mages[0].n, tag: heroTag(mages[0]), lv: mages[0].lv, nMage: mages.length, d: `${heroTag(mages[0])}${mages.length > 1 ? `等 ${mages.length} 人` : ''}以${elN}魔導附刃：全隊攻擊、防禦 +${pct}%${cdmg ? `、暴傷 +${Math.round(cdmg * 100)}%` : ''}。` };
}
// 遠征奇幻光環總覽（純依在場小隊狀態計算，出遠征即生效、不影響單人 8h 紅線）
function aurasOf(S) {
  if (!S) return [];
  const A = px(), all = livingNpcs(S), out = [];
  const mb = mageBuffOf(S);
  if (mb) out.push({ k: 'mage', ic: '🔥', n: `魔導附刃・${mb.blade}`, t: `攻防 +${mb.pct}%${mb.cdmg ? ` 暴傷 +${Math.round(mb.cdmg * 100)}%` : ''}`, d: mb.d });
  const sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok');
  const fHeals = sup ? memHeal(sup).filter((n) => n.lv >= 3).sort((a, b) => b.lv - a.lv) : [];
  if (fHeals.length) out.push({ k: 'field', ic: '✨', n: '晨曦聖域', t: `持續回血・淨化`, d: `${heroTag(fHeals[0])}${fHeals.length > 1 ? `等 ${fHeals.length} 位治療師` : ''}張開聖域光幕：全隊持續回復 HP，並定期淨化中毒、灼燒與緩速。` });
  // 靈泉回響：Lv.4+ 法師或治療師提供每輪精神力回復
  const mpSrc = all.filter((n) => n.lv >= 4 && (n.role === 'heal' || n.role === 'back' || n.wt === 'staff')).sort((a, b) => b.lv - a.lv)[0];
  if (mpSrc) {
    const mpPct = mpSrc.lv >= 6 ? 7 : mpSrc.lv >= 5 ? 5 : 4;
    out.push({ k: 'mana', ic: '💧', n: '靈泉回響', t: `精神 +${mpPct}%/波`, mpPct, who: mpSrc, d: `${heroTag(mpSrc)}引動魔力脈流：每隔數秒替你回復 ${mpPct}% 精神力，施法與戰技不再綁手綁腳。` });
  }
  // 疾風祝禱：Lv.4+ 後衛／支援或高指揮提供速度與迴避
  const hasteSrc = all.filter((n) => n.lv >= 4 && (n.role === 'back' || n.role === 'heal')).sort((a, b) => b.lv - a.lv)[0];
  if (hasteSrc) {
    const spd = hasteSrc.lv >= 6 ? .15 : hasteSrc.lv >= 5 ? .12 : .08;
    const ev = hasteSrc.lv >= 6 ? .05 : hasteSrc.lv >= 5 ? .04 : .03;
    out.push({ k: 'haste', ic: '⚡', n: '疾風祝禱', t: `速度 +${Math.round(spd * 100)}% 迴避 +${Math.round(ev * 100)}%`, spd, ev, who: hasteSrc, d: `${heroTag(hasteSrc)}吹起順風祝禱：全隊速度 +${Math.round(spd * 100)}%、迴避 +${Math.round(ev * 100)}%，行軍如風。` });
  }
  // 第一級威壓（王牌共鳴）：有 Lv.5+ 家人同行即激發
  const ace = all.filter((n) => n.lv >= 5).sort((a, b) => b.lv - a.lv)[0];
  if (ace) {
    const lv6 = ace.lv >= 6;
    const crit = lv6 ? .07 : .04, cdmg = lv6 ? .18 : .10;
    out.push({ k: 'ace', ic: '🌟', n: lv6 ? '第一級威壓・王者同行' : '第一級共鳴', t: `暴擊 +${Math.round(crit * 100)}% 暴傷 +${Math.round(cdmg * 100)}%`, crit, cdmg, who: ace, d: `${heroTag(ace)}坐鎮陣中，壓迫感令深層怪物膽寒：你的暴擊率 +${Math.round(crit * 100)}%、暴擊傷害 +${Math.round(cdmg * 100)}%。` });
  }
  // 主動高光 Buff：戰旗號令、穹頂光壁
  if (S.rally > 0) out.push({ k: 'rally', ic: '📯', n: '戰旗號令', t: `攻+12% 速+15% (${S.rally * STEP}s)`, atk: .12, spd: .15, crit: .08, d: `${S.rallyBy || '指揮官'}高舉戰旗號令總攻：攻擊 +12%、速度 +15%、暴擊 +8%。` });
  if (S.aegis > 0) out.push({ k: 'aegis', ic: '🛡', n: '穹頂光壁', t: `受傷 −22% (${S.aegis * STEP}s)`, d: `${S.aegisBy || '大魔導士'}撐起蒼白魔導穹頂：額外替你擋下 22% 傷害。` });
  return out;
}

function step(c, x) {
  const S = x.sq, f = c.loc.f || 1, deep = f >= DEEP ? DEEP_K.dmg : 1;
  const boss = (c.mons || []).find((m) => m.ext && m.hp > 0), fl = floorLv(f) + (boss ? .7 : 0); // 打王：王比這一層的怪強一截
  const rnd = H.api.rnd || Math.random, A = px();
  const cm = S.cmdr && A.npcById(S.cmdr), cmd = cm ? CM().cmdOf(cm) : 0, ck = 1 + cmd / 200;
  const thr = Math.min(.5, .22 + cmd / 400);                        // 軟撤退線：指揮越高抓得越早
  const hardLine = thr * .45;                                       // 硬撤退線：有治療時先邊打邊回，掉更深才換班
  const mem = (q) => q.ids.map(A.npcById).filter(Boolean);
  const lvOf = (q) => { const L = mem(q); return L.length ? L.reduce((s, n) => s + n.lv, 0) / L.length : 1; };
  const sigFx = (q) => { try { return require('./npcsig').sqFx(mem(q)); } catch (_) { return { heal: 1, tank: 1, atk: 1, boss: 1, deep: 1, mage: 1 }; } };
  const sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok');
  const healers = sup ? mem(sup).filter((n) => n.role === 'heal') : [];
  if (S.fightHealCd > 0) S.fightHealCd -= 1;
  if (S.spot && --S.spot.t <= 0) S.spot = null;
  if (S.rally > 0) S.rally -= 1;
  if (S.aegis > 0) S.aegis -= 1;
  S.cd = S.cd || {};
  for (const k of Object.keys(S.cd)) if (S.cd[k] > 0) S.cd[k] -= 1;
  for (const q of S.squads) {
    if (q.hf > 0) q.hf -= 1; // 回血綠光剩餘 tick
    if (q.st === 'down') { q.dn = (q.dn || 0) + 1; if (q.dn >= 40) { q.dn = 0; q.st = 'back'; q.hp = q.mx * .3; sqLog(S, `${q.n}的人醒過來了，退在後面包紮。`); } continue; }
    q.hp = Math.min(q.mx, q.hp + q.mx * (q.duty === 'res' ? .02 : .004)); // 喘口氣：後備回得快
    const fx = sigFx(q);
    // 吃傷害（後備、後撤中的不吃）
    if (q.st === 'ok' && DUTY_HIT[q.duty]) {
      const d = q.mx * .014 * Math.pow(1.8, fl - lvOf(q)) * deep * DUTY_HIT[q.duty] * (.6 + rnd() * .8) * (q.ward > 0 ? .6 : 1) * fx.tank * (f >= DEEP ? fx.deep : 1);
      q.hp -= d; q.tank += d;
      if (q.duty === 'van') { const topT = mem(q).filter((n) => n.role === 'front').sort((a, b) => b.lv - a.lv)[0] || mem(q)[0]; const mv = mvpOf(S, topT); if (mv) mv.tank += d; }
    }
    if (q.st === 'back') {
      const miss = q.mx - q.hp, h = Math.min(miss, q.mx * .06); q.hp += h;
      if (h > q.mx * .01) q.hf = Math.max(q.hf || 0, 5);
      if (q.hp >= q.mx * .9) { q.st = 'ok'; q.duty = 'res'; sqLog(S, `${q.n}回好了血，回到後面待命。`); }
    }
    if (q.hp <= 0) { q.hp = 0; q.st = 'down'; q.dn = 0; S.downs++; sqLog(S, `${q.n}撐不住了——整隊被抬到後面。`); for (const n of mem(q)) n.sqDown = 1; }
    // 打王：先鋒擋王、主攻／遊擊砍王（各小隊的狀況在畫面上一次看到）
    if (boss && q.st === 'ok' && (q.duty === 'atk' || q.duty === 'van' || q.duty === 'jr')) {
      const d = boss.maxhp * .0015 * (q.duty === 'atk' ? 1 : q.duty === 'jr' ? .7 : .5) * mem(q).reduce((s, n) => s + P(n.lv), 0) / P(fl) * ck * (.7 + rnd() * .6) * fx.atk * fx.boss;
      boss.hp = Math.max(1, boss.hp - d); q.boss = (q.boss || 0) + d; S.bossD = (S.bossD || 0) + d;
      if (!S.bossSaid) { S.bossSaid = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「${S.squads.find((y) => y.duty === 'van').n}擋住${boss.n}！其他人從側面砍！」`); }
    }
    // 戰果
    if (!boss && q.st === 'ok' && (q.duty === 'atk' || q.duty === 'van' || q.duty === 'jr')) {
      const k = (q.duty === 'atk' ? .5 : q.duty === 'jr' ? .35 : .2) * mem(q).reduce((s, n) => s + P(n.lv), 0) / P(fl) / 4 * (.5 + rnd()) * fx.atk;
      q.kills += k; S.kills += k;
    }
  }
  heal(S, ck, mem, lvOf, fl);
  // 先鋒倒了、退了：指揮官叫血最多的後備（沒有就主攻）頂上先鋒
  if (!S.squads.some((q) => q.duty === 'van' && q.st === 'ok')) {
    const r = S.squads.filter((y) => y.st === 'ok' && (y.duty === 'res' || y.duty === 'jr') && y.hp >= y.mx * .6).sort((a, b) => b.hp - a.hp)[0]
      || S.squads.filter((y) => y.st === 'ok' && y.duty === 'atk' && y.hp >= y.mx * .5).sort((a, b) => b.hp - a.hp)[0];
    if (r) { r.duty = 'van'; r.jr = 0; sqLog(S, `${cm ? cm.n + '：' : ''}「${r.n}，頂上先鋒！」`); }
  }
  // 換班：有治療時先邊打邊回；血掉過硬線、或沒治療撐不住，才叫後備上去（遊擊也算前線，可被後備換下）
  for (const q of S.squads) {
    if (q.st !== 'ok' || !(q.duty === 'van' || q.duty === 'atk' || q.duty === 'jr') || q.hp >= q.mx * thr) { q.healHold = 0; continue; }
    if (S.healUp && q.hp >= q.mx * hardLine) {
      if (!q.healHold) { q.healHold = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「${q.n}撐住！治療，補！」`); }
      continue;
    }
    const r = S.squads.filter((y) => y.duty === 'res' && y.st === 'ok' && y.hp >= y.mx * .7).sort((a, b) => b.hp - a.hp)[0];
    if (r) { const was = q.duty; r.duty = was === 'jr' ? 'atk' : was; r.jr = 0; q.st = 'back'; q.duty = 'res'; q.jr = 0; q.healHold = 0; S.swaps++; sqLog(S, `${cm ? cm.n + '：' : ''}「${q.n}退下來喘口氣！${r.n}頂上${DUTY[r.duty]}！」`); }
    else if (!q.hard) { q.hard = 1; sqLog(S, `${q.n}重傷，沒人能換。硬撐。`); }
  }
  for (const q of S.squads) if (q.hard && q.hp >= q.mx * .6) q.hard = 0;
  // 支援有餘韻＋指揮夠：叫後備裡較弱的後輩上去遊擊；壓力大就收回
  {
    const frontOk = S.squads.filter((q) => q.st === 'ok' && (q.duty === 'van' || q.duty === 'atk'));
    const frontHurt = frontOk.some((q) => q.hp < q.mx * Math.max(thr, .45));
    const supOk = !!(sup && (sup.st === 'ok' || sup.st === 'back') && (sup.st === 'ok' ? (sup.hp >= (sup.mx || 1) * .55) : true));
    const slack = !frontHurt && supOk && healers.length >= 1 && (healers.length >= 2 || cmd >= 35);
    const resOk = S.squads.filter((q) => q.duty === 'res' && q.st === 'ok' && q.hp >= q.mx * .7);
    const jrNow = S.squads.filter((q) => q.duty === 'jr' && q.st === 'ok');
    const want = slack ? jrSlots(cmd, healers.length, resOk.length + jrNow.length) : 0;
    // 收回：不想要那麼多、或沒餘韻（先收回血最少的）
    while (jrNow.length > want) {
      jrNow.sort((a, b) => a.hp / a.mx - b.hp / b.mx);
      const weak = jrNow.shift(); if (!weak) break;
      weak.duty = 'res'; weak.jr = 0;
      if (!S.jrPullSaid) { S.jrPullSaid = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「前線緊了——遊擊退回後備！」`); }
    }
    // 推上：後備裡平均等級較低的當後輩（至少留一隊純後備換班，若還有兩隊以上後備）
    while (jrNow.length < want) {
      if (resOk.length <= 1 && (frontOk.length || jrNow.length)) break; // 留一隊換班
      if (!resOk.length) break;
      resOk.sort((a, b) => lvOf(a) - lvOf(b) || a.hp - b.hp);
      const junior = resOk.shift();
      junior.duty = 'jr'; junior.jr = 1;
      jrNow.push(junior);
      if (!S.jrPushSaid) { S.jrPushSaid = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「治療還撐得住——${junior.n}，上！」`); }
    }
    if (want === 0) S.jrPullSaid = 0;
  }
  // 領域回復＋聖域淨化＋靈泉回響：讓治療師與魔導士的支援真正被感覺到
  const field = healers.filter((n) => n.lv >= 3).sort((a, b) => b.lv - a.lv);
  const partyPcs = A.pexpMembers(A.pexpRoot(c).L, x).filter((o) => o && o.loc && !o.loc.town && !o.trip && o.hp > 0);
  if (field.length) {
    let fk = 1; try { for (const n of field) { const fx = require('./npcsig').fxOf(n); if (fx.fieldFeel || fx.sqHeal) fk = Math.max(fk, fx.sqHeal || 1.1); } } catch (_) { /* */ }
    const rate = Math.min(.08, .02 * field.length * ck * (f >= DEEP ? 1.8 : 1) * fk);
    let totF = 0;
    for (const o of partyPcs) {
      const mx = require('./engine').stats(o).maxhp, add = Math.min(mx - o.hp, mx * rate);
      if (add > 0) { o.hp += add; totF += add; }
      // 聖域淨化：每 12 秒清掉一個負面狀態
      if (!(S.cd.cleanse > 0) && o.arts && o.arts.st) {
        const badK = ['poison', 'burn', 'slow', 'bleed'].find((k) => o.arts.st[k] && o.arts.st[k].t > 0);
        if (badK) {
          delete o.arts.st[badK];
          S.cd.cleanse = 4;
          const BN = { poison: '劇毒', burn: '灼燒', slow: '遲緩', bleed: '流血' };
          pushSpot(S, o, 'heal', `✨【聖域淨化】${heroTag(field[0])}的晨曦光幕拂過，驅散了你身上的${BN[badK]}。`, 'ally');
        }
      }
    }
    if (totF > 0) { const mv = mvpOf(S, field[0]); if (mv) mv.heal += totF; }
    if (!S.fieldSaid) { S.fieldSaid = 1; pushSpot(S, c, 'heal', `✨【晨曦聖域】${heroTag(field[0])}展開聖域光幕，溫潤的光輝罩住整條通道——「只要在光裡，傷口就會癒合！」`, 'ally', true); }
  }
  // 靈泉回響：Lv.4+ 法師／治療師每步回復精神力
  {
    const auras = aurasOf(S), manaA = auras.find((a) => a.k === 'mana');
    if (manaA) {
      for (const o of partyPcs) if (o.arts) {
        const mxMp = require('./engine').stats(o).maxmp || 0;
        if (mxMp > 0 && o.arts.mp < mxMp) o.arts.mp = Math.min(mxMp, o.arts.mp + mxMp * manaA.mpPct / 100);
      }
    }
  }
  // 法師援護開場說一次
  const mb = mageBuffOf(S);
  if (mb && !S.buffSaid) { S.buffSaid = 1; pushSpot(S, c, 'buff', `🔥【魔導附刃】${mb.tag}吟唱完畢，${mb.elN}光暈纏上全隊兵刃（攻防 +${mb.pct}%${mb.cdmg ? `・暴傷 +${Math.round(mb.cdmg * 100)}%` : ''}）。`, 'ally', true); }
  // 戰旗號令：指揮官見怪多或打樓層主時高喊總攻（持續 18 秒、冷卻 45 秒）
  if (cm && !(S.cd.rally > 0) && !(S.rally > 0) && (boss || (c.mons || []).length >= 2)) {
    S.rally = 6; S.cd.rally = 15; S.rallyBy = heroTag(cm);
    const lines = [
      `📯【戰旗號令】${heroTag(cm)}高舉眷族旗幟喝令：「全陣壓上！攻防節奏別斷，一口氣撕開這波怪潮！」`,
      `📯【戰旗號令】${heroTag(cm)}沉聲號令：「前衛穩住、主攻全速突進——這場由我們主導！」`,
    ];
    pushSpot(S, c, 'buff', lines[Math.floor(rnd() * lines.length)], 'ally feat', true);
  }
  // 穹頂光壁：先鋒或你血壓吃緊時，Lv.3+ 法師張開魔導穹頂保護你（持續 12 秒、冷卻 36 秒）
  {
    const vanNow = S.squads.find((q) => q.duty === 'van' && q.st === 'ok');
    const cHpR = c.hp / Math.max(1, require('./engine').stats(c).maxhp);
    if (!(S.cd.aegis > 0) && !(S.aegis > 0) && (cHpR < .65 || (vanNow && vanNow.hp < vanNow.mx * .55))) {
      const mg = livingNpcs(S).filter((n) => n.lv >= 3 && (n.role === 'back' || n.wt === 'staff')).sort((a, b) => b.lv - a.lv)[0];
      if (mg) {
        S.aegis = 4; S.cd.aegis = 12; S.aegisBy = heroTag(mg);
        pushSpot(S, c, 'buff', `🛡【穹頂光壁】${heroTag(mg)}舉杖劃出魔導陣，蒼白光壁在眾人頭頂展開（受傷額外 −22%）。`, 'ally', true);
      }
    }
  }
  // 危機急癒檢查（若你殘血但還沒吃這輪急補）
  emergencyHeal(c, S);
  // 第一級王牌馳援（Lv.4+，Lv.5/Lv.6 氣勢最猛）：幫你破大招或從側翼劈開威脅（noGain 不刷成長）
  aceAssist(c, x, S);
}

// 鬼門關急拉：血線跌破 40% 時，遠征治療師發動聖域急癒把你拉回安全線
function emergencyHeal(c, S) {
  if (!c || !S || c.state !== 'hunt' || c.loc.town || c.trip || c.hp <= 0) return false;
  S.cd = S.cd || {};
  if (S.cd.pcHeal > 0) return false;
  const E = require('./engine'), p = E.stats(c);
  if (c.hp >= p.maxhp * .40) return false;
  const healer = livingNpcs(S).filter((n) => n.role === 'heal' && n.lv >= 2).sort((a, b) => b.lv - a.lv)[0];
  if (!healer) return false;
  const pct = healer.lv >= 6 ? .55 : healer.lv >= 5 ? .48 : healer.lv >= 4 ? .42 : healer.lv >= 3 ? .36 : .28;
  const healAmt = Math.min(p.maxhp - c.hp, Math.round(p.maxhp * pct));
  if (healAmt <= 0) return false;
  c.hp = Math.min(p.maxhp, c.hp + healAmt);
  if (c.arts && c.arts.st) for (const k of ['poison', 'burn', 'bleed']) delete c.arts.st[k];
  S.cd.pcHeal = healer.lv >= 5 ? 5 : 7; // 約 15～21 秒冷卻
  const mv = mvpOf(S, healer); if (mv) { mv.heal += healAmt; mv.saveN += 1; }
  const lines = [
    `✚【聖域急癒】${heroTag(healer)}長詠瞬間落成，銀白光柱把你從鬼門關拉了回來（+${E.fmt ? E.fmt(healAmt) : healAmt} HP）——「別怕，有我在後面看著，誰都倒不了！」`,
    `✚【聖域急癒】${heroTag(healer)}抬手傾瀉治癒輝光，你身上的重傷迅速癒合（+${healAmt} HP）——「撐住！血線我來兜底！」`,
  ];
  pushSpot(S, c, 'heal', lines[Math.floor((H.api.rnd || Math.random)() * lines.length)], 'ally feat', true);
  return true;
}

// 先鋒護衛（替你擋致命重擊）：在 arts.js hitPlayer 扣血前觸發
function interceptHit(c, m, d, p) {
  const S = activeSq(c);
  if (!S || !m || m.pvp || !d || d <= 0) return 0;
  S.cd = S.cd || {};
  if (S.cd.pcGuard > 0) return 0;
  const danger = d >= p.maxhp * .22 || (c.hp - d) <= p.maxhp * .35;
  if (!danger) return 0;
  const van = S.squads.find((q) => q.duty === 'van' && q.st === 'ok' && q.hp > 0);
  if (!van) return 0;
  const A = px(), vMem = van.ids.map(A.npcById).filter(Boolean);
  const tank = vMem.filter((n) => n.role === 'front').sort((a, b) => b.lv - a.lv)[0] || vMem.sort((a, b) => b.lv - a.lv)[0];
  if (!tank) return 0;
  const frac = tank.lv >= 6 ? .85 : tank.lv >= 5 ? .78 : .68;
  const blocked = Math.round(d * frac);
  if (blocked <= 0) return 0;
  van.tank += blocked;
  van.hp = Math.max(1, van.hp - Math.min(van.mx * .08, blocked * .12));
  S.cd.pcGuard = tank.lv >= 6 ? 6 : 8; // 約 18～24 秒冷卻
  const mv = mvpOf(S, tank); if (mv) { mv.tank += blocked; mv.guardN += 1; }
  const sigNote = tank.sig && tank.sig.n ? `【${tank.sig.n}】` : '';
  const lines = [
    `🛡【先鋒護衛】${heroTag(tank)}${sigNote}橫盾踏前一步，替你硬生生接下 ${m.n} 的致命重擊（擋下 ${blocked.toLocaleString()} 傷害）——「後面交給我，儘管往前砍！」`,
    `🛡【先鋒護衛】眼看 ${m.n} 的攻勢就要砸中你，${heroTag(tank)}搶身頂住正面（擋下 ${blocked.toLocaleString()} 傷害）——「想動我們家的人，先過我這關！」`,
  ];
  pushSpot(S, c, 'tank', lines[Math.floor((H.api.rnd || Math.random)() * lines.length)], 'ally feat', true);
  return blocked;
}

// 第一級王牌馳援：Lv.4+（尤其是 Lv.5/Lv.6）從側翼切入破招或斬殺深層怪（不加玩家成長）
function aceAssist(c, x, S) {
  if (!c || !S || c.state !== 'hunt' || c.loc.town || c.trip || !(c.mons || []).length) return false;
  S.cd = S.cd || {};
  if (S.cd.ace > 0) return false;
  const aces = livingNpcs(S).filter((n) => n.lv >= 4 && n.role !== 'heal').sort((a, b) => b.lv - a.lv);
  const ace = aces[0]; if (!ace) return false;
  const charging = c.mons.find((m) => m.hp > 0 && m.ch && m.ch.int !== false);
  if (!charging && c.mons.length < 2 && !c.mons.some((m) => m.ext || m.boss || m.elite || m.rare)) return false;
  const tg = charging || c.mons.find((m) => m.hp > 0 && !m.ext) || c.mons.find((m) => m.hp > 0);
  if (!tg) return false;
  const E = require('./engine'), p = E.stats(c);
  // 傷害看王牌等級與你的面板，對王與小怪各有合理上限（有感但不秒王）
  const lvMul = ace.lv >= 6 ? 3.2 : ace.lv >= 5 ? 2.4 : 1.7;
  let dmg = Math.round(Math.max(p.atk, p.matk || 0) * lvMul * (1 + (ace.lv - 4) * .25));
  if (tg.ext || tg.boss) dmg = Math.min(dmg, Math.round(tg.maxhp * (ace.lv >= 6 ? .035 : .022)));
  else dmg = Math.min(tg.hp, dmg);
  dmg = Math.max(1, dmg);
  let broke = false;
  if (charging && tg === charging) { tg.ch = null; tg.atb = Math.max(0, (tg.atb || 0) - .4); broke = true; }
  tg.hp = Math.max(tg.ext ? 1 : 0, tg.hp - dmg);
  const mv = mvpOf(S, ace);
  if (mv) { mv.dmg += dmg; if (broke) mv.breakN += 1; }
  const killed = !tg.ext && tg.hp <= 0;
  if (killed) {
    if (mv) mv.kills += 1;
    try { E.kill(c, tg); } catch (_) { c.mons = c.mons.filter((m) => m !== tg); }
  }
  S.cd.ace = ace.lv >= 6 ? 6 : ace.lv >= 5 ? 8 : 11; // Lv.6 約 18 秒、Lv.5 約 24 秒
  const sigNote = ace.sig && ace.sig.n ? `施展「${ace.sig.n}」` : '化作流光自側翼掠過';
  const txt = broke
    ? `⚡【王牌馳援】${heroTag(ace)}${sigNote}，硬生生打斷了 ${tg.n} 的蓄力（${dmg.toLocaleString()} 傷害）——「節奏別亂，跟著我壓過去！」`
    : killed
      ? `⚡【王牌馳援】${heroTag(ace)}${sigNote}，一擊斬落 ${tg.n}（${dmg.toLocaleString()} 傷害）——「雜魚交給我清，你盯緊前面！」`
      : `⚡【王牌馳援】${heroTag(ace)}${sigNote}，重創 ${tg.n}（${dmg.toLocaleString()} 傷害）——「別退，一起壓制牠！」`;
  pushSpot(S, c, 'ace', txt, 'ally feat', true);
  return true;
}

// 治療出手（12-09）：每個還站著的治療都動。支援隊的照看全體；其他隊的先顧自己隊（一邊打一邊補，打七折），
// 自己隊沒事才幫最危險的那隊（打五折）。招式依等級：急救／群體治癒 Lv.2／復甦 Lv.4。法師的結界 Lv.3。
const HEAL_K = .03;             // 一個治療一步補的量（集中補最需要的那隊；量表：2 治療 B55 開始倒，6 治療撐到 B60 左右）
const SK = { aid: '急救', mass: '群體治癒', rev: '復甦', ward: '結界' };
function heal(S, ck, mem, lvOf, fl) {
  const up = S.squads.filter((q) => q.st !== 'down');
  const cast = (q, n, k) => { q.cast = { n: n.n, k: SK[k], t: 2 }; };
  for (const q of S.squads) if (q.cast && --q.cast.t <= 0) q.cast = null;
  const hurt = (q) => q.st !== 'down' && q.hp < q.mx * .85;
  const give = (q, amt, by) => { const h = Math.min(q.mx - q.hp, amt); if (h <= 0) return 0; q.hp += h; by.heal += h; if (h > q.mx * .006) q.hf = Math.max(q.hf || 0, 5); return h; };
  let healUp = 0;
  for (const own of up) {
    for (const n of mem(own).filter((m) => m.role === 'heal')) {
      healUp++;
      const isSup = own.duty === 'sup', pw = P(n.lv) * ck, id = n.id;
      let hk = 1; try { hk = require('./npcsig').allyHealK(n) || 1; } catch (_) { /* */ }
      // 復甦：把倒下的小隊拉起來（Lv.4 以上，一個人大約 2 分鐘一次）
      const dn = n.lv >= 4 && !(S.cd['rev' + id] > 0) && S.squads.find((q) => q.st === 'down');
      if (dn) { dn.st = 'back'; dn.hp = dn.mx * .35; dn.dn = 0; S.cd['rev' + id] = 40; cast(dn, n, 'rev'); const mv = mvpOf(S, n); if (mv) mv.saveN += 1; sqLog(S, `${heroTag(n)}詠唱「復甦」——${dn.n}重新站了起來，退回後面包紮。`); continue; }
      // 群體治癒：兩隊以上受傷（Lv.2 以上，支援隊的人才放）
      const many = up.filter(hurt);
      if (isSup && n.lv >= 2 && many.length >= 2 && !(S.cd['mass' + id] > 0)) {
        let totM = 0;
        for (const q of many) totM += give(q, q.mx * HEAL_K * pw / Math.max(1, P(lvOf(q))) * .75 * hk, own);
        if (totM > 0) { const mv = mvpOf(S, n); if (mv) mv.heal += totM; }
        S.cd['mass' + id] = 3; cast(own, n, 'mass');
        if (!(S.cd.massLog > 0) && many.some((q) => q.hp < q.mx * .5)) { S.cd.massLog = 30; sqLog(S, `${heroTag(n)}展開「群體治癒」，翠綠光雨落向各隊！`); }
        continue;
      }
      // 急救：自己隊優先（不是支援隊的話），否則最危險的那隊
      const tg = (!isSup && own.st === 'ok' && hurt(own)) ? own : [...up].filter(hurt).sort((a, b) => a.hp / a.mx - b.hp / b.mx)[0];
      if (!tg) continue;
      const eff = isSup ? 1 : tg === own ? .7 : .5;
      const h = give(tg, tg.mx * HEAL_K * pw / Math.max(1, P(lvOf(tg))) * eff * hk, own);
      if (h > 0) { const mv = mvpOf(S, n); if (mv) mv.heal += h; cast(tg, n, 'aid'); if (tg.st === 'ok' && (tg.duty === 'van' || tg.duty === 'atk') && tg.hp < tg.mx * .6 && !(S.fightHealCd > 0)) { S.fightHealCd = 4; sqLog(S, `${heroTag(n)}施放「急救」，穩住了${tg.n}的血線！`); } }
    }
  }
  S.healUp = healUp;
  // 結界：先鋒快撐不住時，Lv.3 以上的法師替他擋幾輪（這幾步先鋒受的傷減四成）
  const van = S.squads.find((q) => q.duty === 'van' && q.st === 'ok');
  if (van && van.ward > 0) van.ward -= 1;
  if (van && !(van.ward > 0) && van.hp < van.mx * .45) {
    const mg = up.flatMap(memMage).filter((n) => n.lv >= 3 && !(S.cd['ward' + n.id] > 0)).sort((a, b) => b.lv - a.lv)[0];
    if (mg) { van.ward = 3; S.cd['ward' + mg.id] = 15; cast(van, mg, 'ward'); sqLog(S, `${mg.n}：結界。${van.n}前面張開了一層光。`); }
  }
}

// 每個戰鬥 tick：隊長推進小隊
H.on('combatTick', (c) => {
  const A = px(); if (!A || !A.pexpRoot) return;
  const r = A.pexpRoot(c); if (!r || r.L !== c) return;
  const x = r.x; if (!x || !(x.corps || []).length || c.loc.town || !c.loc.f) return;
  if (!x.sq) {
    x.sq = form(x); if (!x.sq) return;
    seatPc(x.sq);
    const cm = x.sq.cmdr && A.npcById(x.sq.cmdr);
    const mine = pcSquad(x.sq);
    sqLog(x.sq, `${cm ? cm.n : '後援隊'}把後援隊分成 ${x.sq.squads.length} 個小隊：${x.sq.squads.map((q) => `${q.n}（${DUTY[q.duty]}）`).join('、')}。`);
    const healN0 = x.sq.squads.flatMap((q) => q.ids.map(A.npcById).filter((n) => n && n.role === 'heal')).length;
    if (!healN0) sqLog(x.sq, '沒有治療。受傷只能換班。');
    else sqLog(x.sq, '治療在後面補血。撐不住就換後備。');
    if ((c.loc.f || 0) >= SCOUT_MIN_F) sqLog(x.sq, '閒著的小隊分頭找樓梯。');
    const atkN = x.sq.squads.filter((q) => q.duty === 'atk').length;
    const seat = mine ? `${mine.n}，職責是${DUTY[mine.duty] || mine.duty}` : '其中一隊';
    sqLog(x.sq, `你編進${seat}。${DUTY.van}擋在前面，主攻 ${atkN} 隊清周圍，治療在後，後備待命。`);
  } else if (x.sq.pcQ == null) seatPc(x.sq);
  x.sq.t = (x.sq.t || 0) + .5;
  if (x.sq.t >= STEP) { x.sq.t -= STEP; step(c, x); }
});

// 先鋒擋在前面；你編在小隊裡則再依職責分攤；身邊沒前衛時抽象先鋒多擋一截
function activeSq(c) {
  const A = px(); if (!A || !A.pexpOf) return null;
  const x = A.pexpOf(c); return x && x.sq && !c.loc.town && c.loc.f ? x.sq : null;
}
function vanOk(c) {
  const S = activeSq(c);
  return !!(S && S.squads.some((q) => q.duty === 'van' && q.st === 'ok' && q.hp > 0));
}
H.on('takenK', (c, m) => {
  if (!c || !c.loc || c.loc.town || !m || m.pvp) return undefined;
  let k = c.loc.f >= DEEP ? DEEP_K.dmg : 1;
  if (vanOk(c)) k *= VAN_K;
  const dh = pcDutyHit(c);
  if (dh != null) k *= PC_DUTY_K + (1 - PC_DUTY_K) * dh;
  if (vanOk(c) && !hasPartyFront(c)) k *= VAN_SOLO_K;
  const S = activeSq(c);
  if (S && S.aegis > 0) k *= .78; // 穹頂光壁主動減傷
  return k === 1 ? undefined : k;
});
// 遠征被打到殘血時立刻觸發奶媽急癒
H.on('taken', (c) => { const S = activeSq(c); if (S) emergencyHeal(c, S); });
// 分頭找路（使用者 12-08：「大隊伍一起找路才合理」）：還站得住的小隊各自去探，每一隊算一個你。
// 只在 B19 以後（B1–18 的進度不變）；沒有後援隊就沒有變化。
const SCOUT_MIN_F = 19;
const scoutN = (c) => { const S = activeSq(c); return S ? S.squads.filter((q) => q.st !== 'down').length : 0; };
H.on('exploreK', (c, f) => { if (f < SCOUT_MIN_F) return undefined; const n = scoutN(c); return n ? 1 + n : undefined; });
// 遠征奇幻光環全部注入角色數值（僅遠征期間生效）
H.on('stats', (c, o) => {
  const S = activeSq(c); if (!S) return;
  const mb = mageBuffOf(S);
  if (mb) { o.atkPct = (o.atkPct || 0) + mb.v; o.defPct = (o.defPct || 0) + mb.v; if (mb.cdmg) o.critDmg = (o.critDmg || 0) + mb.cdmg; }
  for (const a of aurasOf(S)) {
    if (a.spd) o.speedPct = (o.speedPct || 0) + a.spd;
    if (a.ev) o.evade = (o.evade || 0) + a.ev;
    if (a.crit) o.crit = (o.crit || 0) + a.crit;
    if (a.cdmg) o.critDmg = (o.critDmg || 0) + a.cdmg;
    if (a.atk) o.atkPct = (o.atkPct || 0) + a.atk;
  }
});

// 遠征出怪：場上要看得出「大家一起在打」；B50+ 深層本身已很滿，少塞一點
function capAdd(c) {
  const S = activeSq(c); if (!S) return 0;
  const front = S.squads.filter((q) => q.st === 'ok' && (q.duty === 'van' || q.duty === 'atk' || q.duty === 'jr')).length;
  const deep = (c.loc && c.loc.f || 0) >= SQ_DEEP;
  const base = deep ? 1 : SQ_CAP;
  return Math.min(deep ? 2 : 3, base + (front ? 1 : 0));
}
function rateK(c) {
  const S = activeSq(c); if (!S) return 1;
  return (c.loc && c.loc.f || 0) >= SQ_DEEP ? .75 : SQ_RATE;
}

// 畫面：所有小隊一次看到；標出你編在哪一隊
function view(c) {
  const S = activeSq(c) || (() => { const A = px(); const x = A && A.pexpOf && A.pexpOf(c); return x && x.sq; })();
  if (!S) return null;
  if (S.pcQ == null) seatPc(S);
  const A = px(), cm = S.cmdr && A.npcById(S.cmdr);
  const van = S.squads.find((q) => q.duty === 'van' && q.st === 'ok');
  const atks = S.squads.filter((q) => q.duty === 'atk' && q.st === 'ok');
  const jrs = S.squads.filter((q) => q.duty === 'jr' && q.st === 'ok');
  const sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok');
  const mine = pcSquad(S);
  const all = S.squads.flatMap((q) => q.ids.map(A.npcById).filter(Boolean));
  const healN = S.squads.filter((q) => q.st !== 'down').flatMap((q) => q.ids.map(A.npcById).filter(Boolean)).filter((n) => n.role === 'heal').length;
  const mageN = all.filter((n) => n.role === 'back' || n.wt === 'staff').length;
  const hard = S.squads.some((q) => q.hard);
  const field = !!(sup && memHeal(sup).some((n) => n.lv >= 3));
  const buff = mageBuffOf(S);
  const hold = S.squads.some((q) => q.healHold);
  const dutyN = mine ? (mine.st === 'back' ? '在後面喘口氣' : mine.st === 'down' ? '倒下' : DUTY[mine.duty]) : null;
    const seat = mine ? `${mine.n}・${dutyN}` : null;
    const tip = seat
      ? `你固定在${mine.n}，職責是${dutyN}。先鋒擋傷；身邊有前衛時怪也比較少點你。`
      : '你跟小隊一起推進。';
  return {
    cmdr: cm ? { n: cm.n, cmd: CM().cmdOf(cm), r: CM().rankOf(CM().cmdOf(cm)) } : null,
    kills: Math.floor(S.kills), swaps: S.swaps, downs: S.downs, log: S.log.slice(-6),
    healN, mageN, field, hard, hold, jr: jrs.length,
    buff: buff ? { n: `魔導附刃・${buff.blade}`, t: `攻防 +${buff.pct}%`, pct: buff.pct, d: buff.d } : null,
    fieldBuff: field ? { n: '晨曦聖域', d: '治療的聖域光幕。你和隊友持續回血，並自動淨化負面狀態。' } : null,
    auras: aurasOf(S).map(({ k, ic, n, t, d }) => ({ k, ic, n, t, d })),
    spot: S.spot ? { kind: S.spot.kind, txt: S.spot.txt } : null,
    me: {
      front: false,
      q: mine ? mine.n : null,
      duty: dutyN,
      seat, // 「第二小隊・主攻」——畫面固定寫死
      cover: van ? van.n : null,
      tip,
    },
    how: seat
      ? `你：${seat}${van && mine !== van ? `・${van.n}擋在前面` : ''}${atks.length ? `・主攻 ${atks.length} 隊` : ''}${jrs.length ? `・遊擊 ${jrs.length} 隊` : ''}`
      : (van || atks.length || jrs.length
        ? `${van ? `${van.n}擋在前面` : ''}${atks.length ? `${van ? '・' : ''}主攻 ${atks.length} 隊` : ''}${jrs.length ? `・遊擊 ${jrs.length} 隊` : ''}`
        : '先鋒、主攻都退了。'),
    scout: (() => { // 分頭找路：只在最深、還沒找到往下的路的那一層
      const f = c.loc && c.loc.f, n = scoutN(c), D = require('./data');
      if (!f || f < SCOUT_MIN_F || f !== c.maxFloor || f >= D.MAX_FLOOR || !n) return null;
      const need = D.exploreNeed(f), cur = (c.explore && c.explore[f]) || 0;
      return { n, to: f + 1, pct: Math.min(99, Math.floor(cur / need * 100)) };
    })(),
    boss: (() => { const b = (c.mons || []).find((m) => m.ext && m.hp > 0); return b ? { n: b.n, hp: Math.round(b.hp / b.maxhp * 100) } : null; })(),
    squads: (() => {
      const list = S.squads.map((q) => {
        const you = !!(mine && q.id === mine.id);
        const mem = q.ids.map(A.npcById).filter(Boolean).map((n) => ({ n: n.n, alias: n.alias || '', lv: n.lv, tier: n.tier || 0, r: n.role, sig: n.sig ? n.sig.n : '' }));
        if (you) mem.unshift({ n: c.name || '你', alias: '', lv: c.lv || 1, tier: 0, r: 'you', you: true });
        return {
          n: q.n, bd: Math.round(q.boss || 0),
          tank: Math.round(q.tank || 0), heal: Math.round(q.heal || 0),
          duty: q.st === 'back' ? '在後面喘口氣' : q.st === 'down' ? '倒下' : DUTY[q.duty],
          dk: q.st === 'ok' ? q.duty : q.st, hp: Math.round(q.hp / q.mx * 100), hard: !!q.hard,
          cover: !!(q.duty === 'van' && q.st === 'ok'),
          you,
          healFlash: (q.hf || 0) > 0,
          healHold: !!q.healHold,
          mageBuff: !!(buff && q.st !== 'down' && q.ids.some((id) => (A.npcById(id) || {}).n === buff.n)),
          cast: q.cast ? `${q.cast.n}・${q.cast.k}` : null,
          fieldOn: !!(q.duty === 'sup' && q.st === 'ok' && field),
          mem,
          kills: Math.floor(q.kills),
        };
      });
      // 你的小隊排最前，一眼就看到
      list.sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0));
      return list;
    })(),
  };
}

// 遠征結束：倒下過的人帶傷回去；戰報裡寫小隊功勞、三大英雄 MVP 與本趟名場面
function settle(x) {
  const S = x && x.sq; if (!S) return null;
  const A = px();
  for (const q of S.squads) for (const n of q.ids.map(A.npcById).filter(Boolean)) if (n.sqDown) { n.sqDown = 0; if (n.st !== 'dead') { n.st = 'hurt'; n.rest = 6 + Math.floor(Math.random() * 10); } }
  const best = [...S.squads].sort((a, b) => b.tank - a.tank)[0];
  const ms = Object.values(S.mvp || {});
  const pickTop = (fn) => [...ms].filter((m) => fn(m) > 0).sort((a, b) => fn(b) - fn(a))[0] || null;
  const topTank = pickTop((m) => m.tank + m.guardN * 2000);
  const topHeal = pickTop((m) => m.heal + m.saveN * 2000);
  const topAce = pickTop((m) => m.dmg + m.kills * 1500 + m.breakN * 3000);
  const mvp = {
    tank: topTank && { n: topTank.n, alias: topTank.alias, lv: topTank.lv, v: Math.round(topTank.tank), guardN: topTank.guardN },
    heal: topHeal && { n: topHeal.n, alias: topHeal.alias, lv: topHeal.lv, v: Math.round(topHeal.heal), saveN: topHeal.saveN },
    ace: topAce && { n: topAce.n, alias: topAce.alias, lv: topAce.lv, v: Math.round(topAce.dmg), kills: topAce.kills, breakN: topAce.breakN },
  };
  const hi = (S.hi || []).slice(-3).map((e) => e.txt);
  return { kills: Math.floor(S.kills), swaps: S.swaps, downs: S.downs, best: best ? best.n : null, mvp, hi };
}

module.exports = { scoutN, SCOUT_MIN_F, form, step, view, settle, capAdd, rateK, floorLv, DEEP, DEEP_K, VAN_K, PC_DUTY_K, VAN_SOLO_K, DUTY, DUTY_HIT, SQ_CAP, SQ_RATE, mageBuffOf, aurasOf, interceptHit, emergencyHeal, aceAssist, jrSlots, activeSq, vanOk, seatPc, pcSquad, pcDutyHit };
