// W5 遠征的小隊（使用者 12-08：「遠征時也有指揮官，一次看到各個小隊的狀況……家人一起推進」「哪個小隊在承受傷害、哪個要到後面回血，各司其職」
// 「法師的支援 buff 一次給大範圍的人」「領域內瘋狂給隊友回血」「25 層以後怪物更常打玩家、傷害更高，靠治療的家人把血拉回來」）
//
// 遠征帶下去的後援隊，由指揮官（後援隊裡指揮最高的人）編成四人一組的小隊，分派職責：
//   先鋒：擋在最前面吃傷害（你受到的傷害 −15%）
//   主攻：清掉圍上來的怪（戰果算進遠征）
//   支援：治療補所有小隊的血；Lv.3 以上的治療展開「領域回復」，你也一直回血；法師給全體加攻擊與防禦（看等級）
//   後備：在後面待命；前面的小隊血掉到撤退線，就上去換人
//   遊擊（jr）：支援有餘韻、指揮夠時，指揮官讓後輩也上去清怪（血壓一上來就收回後備）
// 指揮越高：撤退線抓得越準、支援越好、越敢讓後輩上場。整個遠征結束時指揮官會成長（command.js）。
// 小隊只在你戰鬥的時候行動（每 3 秒一步）。你本人在「前線」，不佔編號小隊——眼前的怪由你（和前線隊員）打；
// 先鋒替你擋傷害、主攻清周圍（戰果加總）、支援補血、後備換班／餘韻時遊擊。出怪上限／速度會跟著前線抬高。
'use strict';
const H = require('./hooks');
const WM = () => require('./world');
const CM = () => require('./command');
const SQ = () => require('./squad');

const STEP = 3;            // 秒
const DUTY = { van: '先鋒', atk: '主攻', sup: '支援', res: '後備', jr: '遊擊' };
const DUTY_HIT = { van: 1, atk: .55, jr: .4, sup: .2, res: 0 };
const DEEP = 25;           // 這一層以後怪物更兇
const DEEP_K = { dmg: 1.2, spd: 1.15, aggro: .3 };
const VAN_K = .85;         // 先鋒擋在前面：你受到的傷害
const SQ_CAP = 2;          // 遠征時額外出怪上限（先鋒／主攻在場再加）
const SQ_RATE = .55;       // 遠征時出怪間隔倍率（越小越密）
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
  return { cmdr: cm ? cm.id : null, squads, kills: 0, log: [], t: 0, swaps: 0, downs: 0 };
}
const sqLog = (S, s) => { S.log.push(s); if (S.log.length > 30) S.log.shift(); };
const memHeal = (q) => { const A = px(); return q.ids.map(A.npcById).filter((n) => n && n.role === 'heal'); };
const memMage = (q) => { const A = px(); return q.ids.map(A.npcById).filter((n) => n && (n.role === 'back' || n.wt === 'staff')); };
// 法師援護：攻防 +3%×等級（最多 15%），指揮越好越強
function mageBuffOf(S) {
  if (!S) return null;
  const A = px(), sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok'); if (!sup) return null;
  const mages = memMage(sup); if (!mages.length) return null;
  const lv = Math.max(...mages.map((n) => n.lv)), cm = S.cmdr && A.npcById(S.cmdr), ck = 1 + (cm ? CM().cmdOf(cm) : 0) / 200;
  const v = Math.min(.15, .03 * lv) * ck, pct = Math.round(v * 100);
  return { pct, v, n: mages[0].n, nMage: mages.length, d: `${mages[0].n}${mages.length > 1 ? `等 ${mages.length} 人` : ''}的援護：全體攻擊・防禦 +${pct}%（看法師等級與指揮）` };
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
  const sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok');
  const healers = sup ? mem(sup).filter((n) => n.role === 'heal') : [];
  const hp = healers.reduce((s, n) => s + P(n.lv), 0) * ck, nUp = Math.max(1, S.squads.filter((q) => q.st !== 'down').length);
  if (S.fightHealCd > 0) S.fightHealCd -= 1;
  for (const q of S.squads) {
    if (q.hf > 0) q.hf -= 1; // 回血綠光剩餘 tick
    if (q.st === 'down') { q.dn = (q.dn || 0) + 1; if (q.dn >= 40) { q.dn = 0; q.st = 'back'; q.hp = q.mx * .3; sqLog(S, `${q.n}的人醒過來了，退在後面包紮。`); } continue; }
    q.hp = Math.min(q.mx, q.hp + q.mx * (q.duty === 'res' ? .02 : .004)); // 喘口氣：後備回得快
    // 吃傷害（後備、後撤中的不吃）
    if (q.st === 'ok' && DUTY_HIT[q.duty]) {
      const d = q.mx * .014 * Math.pow(1.8, fl - lvOf(q)) * deep * DUTY_HIT[q.duty] * (.6 + rnd() * .8);
      q.hp -= d; q.tank += d;
    }
    // 補血：支援隊邊打邊補全體（不必退後）；後撤中的自己回得快（缺血且真的補到才閃綠光）
    if (hp > 0 && q.hp > 0) {
      const miss = q.mx - q.hp, h = Math.min(miss, q.mx * .055 * hp / Math.max(1, P(lvOf(q))) / nUp);
      q.hp += h; if (sup) sup.heal += h;
      if (h > q.mx * .006 && miss > q.mx * .02) {
        q.hf = Math.max(q.hf || 0, 5);
        if (q.st === 'ok' && (q.duty === 'van' || q.duty === 'atk') && !(S.fightHealCd > 0)) {
          S.fightHealCd = 4; sqLog(S, `支援小隊邊打邊補——${q.n}的光還亮著。`);
        }
      }
    }
    if (q.st === 'back') {
      const miss = q.mx - q.hp, h = Math.min(miss, q.mx * .06); q.hp += h;
      if (h > q.mx * .01) q.hf = Math.max(q.hf || 0, 5);
      if (q.hp >= q.mx * .9) { q.st = 'ok'; q.duty = 'res'; sqLog(S, `${q.n}回好了血，回到後面待命。`); }
    }
    if (q.hp <= 0) { q.hp = 0; q.st = 'down'; S.downs++; sqLog(S, `${q.n}撐不住了——整隊被抬到後面。`); for (const n of mem(q)) n.sqDown = 1; }
    // 打王：先鋒擋王、主攻／遊擊砍王（各小隊的狀況在畫面上一次看到）
    if (boss && q.st === 'ok' && (q.duty === 'atk' || q.duty === 'van' || q.duty === 'jr')) {
      const d = boss.maxhp * .0015 * (q.duty === 'atk' ? 1 : q.duty === 'jr' ? .7 : .5) * mem(q).reduce((s, n) => s + P(n.lv), 0) / P(fl) * ck * (.7 + rnd() * .6);
      boss.hp = Math.max(1, boss.hp - d); q.boss = (q.boss || 0) + d; S.bossD = (S.bossD || 0) + d;
      if (!S.bossSaid) { S.bossSaid = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「${S.squads.find((y) => y.duty === 'van').n}擋住${boss.n}！其他人從側面砍！」`); }
    }
    // 戰果
    if (!boss && q.st === 'ok' && (q.duty === 'atk' || q.duty === 'van' || q.duty === 'jr')) {
      const k = (q.duty === 'atk' ? .5 : q.duty === 'jr' ? .35 : .2) * mem(q).reduce((s, n) => s + P(n.lv), 0) / P(fl) / 4 * (.5 + rnd());
      q.kills += k; S.kills += k;
    }
  }
  // 換班：有治療時先邊打邊回；血掉過硬線、或沒治療撐不住，才叫後備上去（遊擊也算前線，可被後備換下）
  for (const q of S.squads) {
    if (q.st !== 'ok' || !(q.duty === 'van' || q.duty === 'atk' || q.duty === 'jr') || q.hp >= q.mx * thr) { q.healHold = 0; continue; }
    if (healers.length && q.hp >= q.mx * hardLine) {
      if (!q.healHold) { q.healHold = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「${q.n}先撐住！支援邊打邊補！」`); }
      continue;
    }
    const r = S.squads.filter((y) => y.duty === 'res' && y.st === 'ok' && y.hp >= y.mx * .7).sort((a, b) => b.hp - a.hp)[0];
    if (r) { const was = q.duty; r.duty = was === 'jr' ? 'atk' : was; r.jr = 0; q.st = 'back'; q.duty = 'res'; q.jr = 0; q.healHold = 0; S.swaps++; sqLog(S, `${cm ? cm.n + '：' : ''}「${q.n}退下來喘口氣！${r.n}頂上${DUTY[r.duty]}！」`); }
    else if (!q.hard) { q.hard = 1; sqLog(S, `${q.n}的血掉得很低，後面沒有人能換——只能硬撐，靠支援補。`); }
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
      if (!S.jrPushSaid) { S.jrPushSaid = 1; sqLog(S, `${cm ? cm.n + '：' : ''}「支援還有餘韻——${junior.n}也上去打！後輩別客氣。」`); }
    }
    if (want === 0) S.jrPullSaid = 0;
  }
  // 領域回復：支援隊有 Lv.3 以上的治療，你（和隊友）一直回血
  const field = healers.filter((n) => n.lv >= 3);
  if (field.length) {
    for (const o of A.pexpMembers(A.pexpRoot(c).L, x)) if (o.loc && !o.loc.town && !o.trip && o.hp > 0) { const mx = require('./engine').stats(o).maxhp; o.hp = Math.min(mx, o.hp + mx * Math.min(.06, .012 * field.length * ck * (f >= DEEP ? 1.5 : 1)) ); }
    if (!S.fieldSaid) { S.fieldSaid = 1; sqLog(S, `${field[0].n}展開了領域——光一直落在你身上。`); }
  }
  // 法師援護開場說一次
  const mb = mageBuffOf(S);
  if (mb && !S.buffSaid) { S.buffSaid = 1; sqLog(S, `${mb.n}施放援護——全體攻擊・防禦 +${mb.pct}%。`); }
}

// 每個戰鬥 tick：隊長推進小隊
H.on('combatTick', (c) => {
  const A = px(); if (!A || !A.pexpRoot) return;
  const r = A.pexpRoot(c); if (!r || r.L !== c) return;
  const x = r.x; if (!x || !(x.corps || []).length || c.loc.town || !c.loc.f) return;
  if (!x.sq) {
    x.sq = form(x); if (!x.sq) return;
    const cm = x.sq.cmdr && A.npcById(x.sq.cmdr);
    sqLog(x.sq, `${cm ? cm.n : '後援隊'}把後援隊分成 ${x.sq.squads.length} 個小隊：${x.sq.squads.map((q) => `${q.n}（${DUTY[q.duty]}）`).join('、')}。`);
    const healN0 = x.sq.squads.flatMap((q) => q.ids.map(A.npcById).filter((n) => n && n.role === 'heal')).length;
    if (!healN0) sqLog(x.sq, '支援小隊沒有治療——只能靠自然回血與換班。');
    else sqLog(x.sq, '支援會邊打邊補；血掉太低才換班喘口氣。');
    if ((c.loc.f || 0) >= SCOUT_MIN_F) sqLog(x.sq, '不打仗的小隊分頭去找往下的樓梯。');
    const atkN = x.sq.squads.filter((q) => q.duty === 'atk').length;
    sqLog(x.sq, `你在前線（不佔小隊名額）——眼前的怪你來打；${DUTY.van}替你擋、主攻 ${atkN} 隊清周圍，支援邊打邊補、法師援護、後備換班；支援有餘韻時指揮官會叫後輩遊擊。`);
  }
  x.sq.t = (x.sq.t || 0) + .5;
  if (x.sq.t >= STEP) { x.sq.t -= STEP; step(c, x); }
});

// 先鋒擋在前面；25 層以後怪物更兇（打玩家更痛）
function activeSq(c) {
  const A = px(); if (!A || !A.pexpOf) return null;
  const x = A.pexpOf(c); return x && x.sq && !c.loc.town && c.loc.f ? x.sq : null;
}
H.on('takenK', (c, m) => {
  if (!c || !c.loc || c.loc.town || !m || m.pvp) return undefined;
  let k = c.loc.f >= DEEP ? DEEP_K.dmg : 1;
  const S = activeSq(c); if (S && S.squads.some((q) => q.duty === 'van' && q.st === 'ok' && q.hp > 0)) k *= VAN_K;
  return k === 1 ? undefined : k;
});
// 分頭找路（使用者 12-08：「大隊伍一起找路才合理」）：還站得住的小隊各自去探，每一隊算一個你。
// 只在 B19 以後（B1–18 的進度不變）；沒有後援隊就沒有變化。
const SCOUT_MIN_F = 19;
const scoutN = (c) => { const S = activeSq(c); return S ? S.squads.filter((q) => q.st !== 'down').length : 0; };
H.on('exploreK', (c, f) => { if (f < SCOUT_MIN_F) return undefined; const n = scoutN(c); return n ? 1 + n : undefined; });
// 法師的支援：全體攻擊、防禦 +3%×等級（最多 15%），指揮越好越強
H.on('stats', (c, o) => {
  const mb = mageBuffOf(activeSq(c)); if (!mb) return;
  o.atkPct = (o.atkPct || 0) + mb.v; o.defPct = (o.defPct || 0) + mb.v;
});

// 遠征出怪：場上要看得出「大家一起在打」，先鋒／主攻在場就多塞怪、出得密一點
function capAdd(c) {
  const S = activeSq(c); if (!S) return 0;
  const front = S.squads.filter((q) => q.st === 'ok' && (q.duty === 'van' || q.duty === 'atk' || q.duty === 'jr')).length;
  return Math.min(3, SQ_CAP + (front ? 1 : 0));
}
function rateK(c) {
  const S = activeSq(c); if (!S) return 1;
  return SQ_RATE;
}

// 畫面：所有小隊一次看到；標出「你在前線」、哪隊在守你
function view(c) {
  const S = activeSq(c) || (() => { const A = px(); const x = A && A.pexpOf && A.pexpOf(c); return x && x.sq; })();
  if (!S) return null;
  const A = px(), cm = S.cmdr && A.npcById(S.cmdr);
  const van = S.squads.find((q) => q.duty === 'van' && q.st === 'ok');
  const atks = S.squads.filter((q) => q.duty === 'atk' && q.st === 'ok');
  const jrs = S.squads.filter((q) => q.duty === 'jr' && q.st === 'ok');
  const sup = S.squads.find((q) => q.duty === 'sup' && q.st === 'ok');
  const all = S.squads.flatMap((q) => q.ids.map(A.npcById).filter(Boolean));
  const healN = all.filter((n) => n.role === 'heal').length;
  const mageN = all.filter((n) => n.role === 'back' || n.wt === 'staff').length;
  const hard = S.squads.some((q) => q.hard);
  const field = !!(sup && memHeal(sup).some((n) => n.lv >= 3));
  const buff = mageBuffOf(S);
  const hold = S.squads.some((q) => q.healHold);
  return {
    cmdr: cm ? { n: cm.n, cmd: CM().cmdOf(cm), r: CM().rankOf(CM().cmdOf(cm)) } : null,
    kills: Math.floor(S.kills), swaps: S.swaps, downs: S.downs, log: S.log.slice(-6),
    healN, mageN, field, hard, hold, jr: jrs.length,
    buff: buff ? { n: '法師援護', t: `攻防＋${buff.pct}%`, pct: buff.pct, d: buff.d } : null,
    fieldBuff: field ? { n: '領域回復', d: '支援隊 Lv.3 以上治療展開領域，你與隊友持續回血。' } : null,
    me: { front: true, cover: van ? van.n : null, tip: '你在前線（不佔小隊）。眼前的怪由你打；先鋒替你擋、主攻清周圍，支援邊打邊補、法師援護，後備換班；支援有餘韻時後輩也會遊擊清怪。' },
    how: van || atks.length || jrs.length
      ? `眼前這幾隻是你在打${van ? `・${van.n}守你` : ''}${atks.length ? `・主攻 ${atks.length} 隊清周圍` : ''}${jrs.length ? `・遊擊 ${jrs.length} 隊` : ''}${buff ? `・法師援護＋${buff.pct}%` : ''}${field ? '・領域回血' : ''}`
      : '眼前的怪由你打；先鋒／主攻暫時不在前線',
    scout: (() => { // 分頭找路：只在最深、還沒找到往下的路的那一層
      const f = c.loc && c.loc.f, n = scoutN(c), D = require('./data');
      if (!f || f < SCOUT_MIN_F || f !== c.maxFloor || f >= D.MAX_FLOOR || !n) return null;
      const need = D.exploreNeed(f), cur = (c.explore && c.explore[f]) || 0;
      return { n, to: f + 1, pct: Math.min(99, Math.floor(cur / need * 100)) };
    })(),
    boss: (() => { const b = (c.mons || []).find((m) => m.ext && m.hp > 0); return b ? { n: b.n, hp: Math.round(b.hp / b.maxhp * 100) } : null; })(),
    squads: S.squads.map((q) => ({
      n: q.n, bd: Math.round(q.boss || 0),
      duty: q.st === 'back' ? '後退喘息' : q.st === 'down' ? '倒下' : DUTY[q.duty],
      dk: q.st === 'ok' ? q.duty : q.st, hp: Math.round(q.hp / q.mx * 100), hard: !!q.hard,
      cover: !!(q.duty === 'van' && q.st === 'ok'),
      healFlash: (q.hf || 0) > 0,
      healHold: !!q.healHold,
      mageBuff: !!(q.duty === 'sup' && q.st === 'ok' && buff),
      fieldOn: !!(q.duty === 'sup' && q.st === 'ok' && field),
      mem: q.ids.map(A.npcById).filter(Boolean).map((n) => ({ n: n.n, lv: n.lv, r: n.role })),
      kills: Math.floor(q.kills),
    })),
  };
}

// 遠征結束：倒下過的人帶傷回去；戰報裡寫小隊的功勞
function settle(x) {
  const S = x && x.sq; if (!S) return null;
  const A = px();
  for (const q of S.squads) for (const n of q.ids.map(A.npcById).filter(Boolean)) if (n.sqDown) { n.sqDown = 0; if (n.st !== 'dead') { n.st = 'hurt'; n.rest = 6 + Math.floor(Math.random() * 10); } }
  const best = [...S.squads].sort((a, b) => b.tank - a.tank)[0];
  return { kills: Math.floor(S.kills), swaps: S.swaps, downs: S.downs, best: best ? best.n : null };
}

module.exports = { scoutN, SCOUT_MIN_F, form, step, view, settle, capAdd, rateK, floorLv, DEEP, DEEP_K, VAN_K, DUTY, SQ_CAP, SQ_RATE, mageBuffOf, jrSlots };
