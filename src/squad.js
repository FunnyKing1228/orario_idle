// 團隊自動戰鬥（W4 戰爭遊戲全員參戰、W5 遠征／打王的小隊共用）
// 使用者 12-08：「依陣型去打那個位置的人」「交鋒時會出現 1v5、3v8」「雙方血量大幅翻倍，拉鋸戰」「策略由指揮官去做」
// 純計算：給兩邊的單位和指揮官的策略，一回合一回合打，回傳戰報、每回合各路的狀況、結果。
//
// 戰場：左翼／中央／右翼三路。每個人在某一路的前排（前衛）、中排（後衛：遠程）、後排（治療）。
// 前衛先擋：同一路還有前衛站著，對面的前衛只能打前衛（斬首的刺客例外）；後衛可以打這一路任何人；治療每回合補這一路血最少的人。
// 某一路的敵人倒光了：殲滅戰往人最多的那一路支援（從側面殺進去，傷害 +20%）；攻城戰攻方去砍旗，守方回防。
// 等級差：力量 1.8^(Lv−1)，HP 和攻擊都照這個長，所以高一級大約抵得過兩、三個人——以多打少、以強打多都會發生。
'use strict';
// Fisher–Yates
// 這一路清空了要轉去哪：敵人最多的那一路；一樣多時挑離自己近的（左右一樣近就擲骰），不再固定往左翼擠
const laneTo = (cnt, from, rnd) => { const mx = Math.max(...cnt); if (mx <= 0) return -1; const c = [0, 1, 2].filter((i) => cnt[i] === mx), d = Math.min(...c.map((i) => Math.abs(i - from))), n = c.filter((i) => Math.abs(i - from) === d); return n.length > 1 ? n[Math.floor(rnd() * n.length)] : n[0]; };
const shuf = (L, rnd) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };

const LANES = ['左翼', '中央', '右翼'];
const HPK = 4;            // 戰爭遊戲裡血量大幅翻倍（拉鋸戰）
const MAX_R = 40;         // 最多 40 回合；時間到：殲滅戰比剩下的血，攻城戰守方贏

// 策略：dist＝三路分配比例（左、中、右）；k＝自己的傷害倍率；tk＝自己受到的傷害倍率
const STRAT = {
  center: { n: '集中突破', d: '把主力壓在中央，一口氣打穿。', dist: [.2, .6, .2], k: 1.1, tk: 1, beats: 'hold' },
  flank:  { n: '兩翼包圍', d: '主力放在兩翼，先吃掉側面再夾擊中央。', dist: [.4, .2, .4], k: 1, tk: 1, beats: 'bait' },
  hold:   { n: '死守',     d: '平均站好、互相掩護，慢慢磨。', dist: [1 / 3, 1 / 3, 1 / 3], k: .85, tk: .75, beats: 'flank' },
  bait:   { n: '誘敵',     d: '中央放弱的人引對方深入，強的人藏在兩翼。', dist: [.35, .3, .35], k: 1, tk: 1, beats: 'center' },
  behead: { n: '斬首',     d: '最強的兩個人不管陣型，直取對方指揮官。', dist: [1 / 3, 1 / 3, 1 / 3], k: 1, tk: 1, beats: 'center' },
};
const COUNTER_K = 1.15;   // 克制對方策略：整場傷害 +15%

const pw = (lv, tier) => Math.pow(1.8, (lv || 1) - 1 + (tier || 0) * .2);
// 單位：{ id, n, lv, tier, role: front/back/heal, pc, cmd }
function mkUnit(u, side, hpK) {
  const P = pw(u.lv, u.tier) * (u.k || 1);
  const maxhp = Math.round(22 * P * (u.role === 'front' ? 1.3 : u.role === 'heal' ? .9 : .8) * (hpK || HPK));
  const row = u.role === 'heal' ? 2 : u.role === 'back' ? 1 : 0; // 前衛／後衛／治療的站位（同一路裡由前到後）
  return { ...u, side, P, maxhp, hp: maxhp, atk: 10 * P * (u.role === 'back' ? 1.15 : u.role === 'heal' ? .5 : 1), lane: u.lane != null ? u.lane : 1, row, dealt: 0, taken: 0, healed: 0, kills: [], down: 0, hold: !!u.hold };
}

// 指揮官選策略：指揮越高越可能看穿對方（選到克制的）；看不穿就照自己的組成選
function pickStrat(units, cmd, foeStrat, rnd) {
  const read = Math.min(.85, (cmd || 0) / 100);
  if (foeStrat && rnd() < read) { const k = Object.keys(STRAT).find((x) => STRAT[x].beats === foeStrat); if (k) return { k, read: true }; }
  const n = units.length, fr = units.filter((u) => u.role === 'front').length / Math.max(1, n);
  const top = [...units].sort((a, b) => b.P - a.P), gap = top.length > 2 ? top[0].P / (top[2].P || 1) : 1;
  const opts = gap > 2.2 ? ['behead', 'center'] : fr > .5 ? ['center', 'hold'] : n >= 8 ? ['flank', 'bait'] : ['hold', 'center', 'flank'];
  return { k: opts[Math.floor(rnd() * opts.length)], read: false };
}

// 依策略排三路
function deploy(units, sk) {
  const S = STRAT[sk], L = [...units].sort((a, b) => b.P - a.P);
  const n = L.length, want = S.dist.map((x) => x * n), cnt = [0, 0, 0];
  const order = sk === 'bait' ? [...L.slice(Math.ceil(n * .3)), ...L.slice(0, Math.ceil(n * .3))].reverse() : L; // 誘敵：中央先放弱的
  for (const u of order) {
    let best = 0, gap = -1e9;
    for (let i = 0; i < 3; i++) { const g = want[i] - cnt[i]; if (g > gap + 1e-9 || (Math.abs(g - gap) < 1e-9 && i === 1)) { gap = g; best = i; } }
    if (sk === 'bait' && cnt[1] < want[1] && u.P <= L[Math.floor(n / 2)].P) best = 1;
    u.lane = best; cnt[best]++;
  }
  if (sk === 'behead') for (const u of L.slice(0, Math.min(2, Math.max(1, n - 1)))) u.behead = true;
}

const alive = (u) => u.hp > 0;
// 戰場重播（使用者 12-08：「要看得到打鬥過程的場景，這時誰在哪處跟對方戰鬥、誰攻擊了誰」「任何戰鬥都是，不要直接說結果」）
// 每回合記下：每個人在哪一路、剩幾成血；這回合誰打了誰（0 攻擊、1 打倒、2 治療）。畫面用 world_ui.js 的 sceneHtml 播放。
function sceneRec(all) {
  const ix = new Map(all.map((u, i) => [u, i]));
  const sc = { u: all.map((u) => ({ n: u.n, s: u.side, lv: u.lv || 1, r: u.role, c: u.cmd ? 1 : 0, p: u.pc ? 1 : 0 })), f: [] };
  let cur = [];
  const frame = () => { sc.f.push({ h: all.map((u) => Math.max(0, Math.round(u.hp / u.maxhp * 100))), l: all.map((u) => u.lane), a: cur }); cur = []; };
  return { sc, frame, hit: (u, t, kill) => cur.push([ix.get(u), ix.get(t), kill ? 1 : 0]), heal: (u, t) => cur.push([ix.get(u), ix.get(t), 2]) };
}
// mode：'annihilate'（殲滅）、'siege'（a 攻、b 守）
// o：{ a, b, cmdA, cmdB, nameA, nameB, mode, rnd, hpK, lead, strat?, pre?, ready?: {A,B} }
// 可逐步推進：openBattle → tickBattle* → closeBattle；battle() 一次打完（家人代打）。
function openBattle(o) {
  const rnd = o.rnd || Math.random, mode = o.mode || 'annihilate';
  let A, B, a1, b1;
  if (o.ready) {
    A = o.ready.A; B = o.ready.B;
    a1 = { ...(o.strat && o.strat.a || { k: 'hold' }) }; b1 = { ...(o.strat && o.strat.b || { k: 'hold' }) };
  } else {
    A = o.a.map((u) => mkUnit(u, 'a', o.hpK)); B = o.b.map((u) => mkUnit(u, 'b', o.hpK));
    if (o.strat) { a1 = { ...o.strat.a }; b1 = { ...o.strat.b }; }
    else { const b0 = pickStrat(B, 0, null, rnd); a1 = pickStrat(A, o.cmdA, b0.k, rnd); b1 = pickStrat(B, o.cmdB, a1.k, rnd); }
    deploy(A, a1.k); deploy(B, b1.k);
  }
  for (const u of [...A, ...B]) if (u.row == null) u.row = u.role === 'heal' ? 2 : u.role === 'back' ? 1 : 0;
  const all = [...A, ...B], side = { a: A, b: B };
  const strat = { a: a1, b: b1 };
  const rec = sceneRec(all); rec.frame();
  const ck = { a: STRAT[a1.k].beats === b1.k ? COUNTER_K : 1, b: STRAT[b1.k].beats === a1.k ? COUNTER_K : 1 };
  const log = [], snaps = [], hl = [], acts = [];
  const nm = { a: o.nameA || '攻方', b: o.nameB || '守方' };
  const say = (r, s, cls) => log.push({ r, s, c: cls || '' });
  for (const l of o.pre || []) say(0, l, 'hot');
  say(0, `${o.lead && o.lead.a ? o.lead.a + '下令' : nm.a}：「${STRAT[a1.k].n}」${a1.read ? '——看穿了對方的布陣' : ''}。`, 'cmd');
  say(0, `${o.lead && o.lead.b ? o.lead.b + '下令' : nm.b}：「${STRAT[b1.k].n}」${b1.read ? '——看穿了對方的布陣' : ''}。`, 'cmd');
  for (let i = 0; i < 3; i++) { const na = A.filter((u) => u.lane === i).length, nb = B.filter((u) => u.lane === i).length; say(0, `${LANES[i]}：${nm.a} ${na} 人 對 ${nm.b} ${nb} 人。`); }
  let flag = mode === 'siege' ? Math.round(A.reduce((s, u) => s + u.atk, 0) * 3) : 0; const flag0 = flag || 1;
  return { rnd, mode, A, B, all, side, a1, b1, strat, ck, log, snaps, hl, acts, nm, say, flag, flag0, seen: new Set(), r: 0, win: null, roundActs: [], roundMoves: [], roundHeals: [], rec };
}

function canAct(u) { return alive(u) && !u.hold; }
function canTarget(u) { return alive(u) && !u.hold; }

function tickBattle(B) {
  if (B.win || B.r >= MAX_R) return B;
  const { rnd, mode, A, B: Bb, all, side, a1, strat, ck, nm, say, seen } = B;
  B.r += 1; const r = B.r;
  const hits = []; B.roundActs = []; B.roundMoves = []; B.roundHeals = [];
  for (let i = 0; i < 3; i++) {
    const la = A.filter((u) => canAct(u) && u.lane === i), lb = Bb.filter((u) => canAct(u) && u.lane === i);
    for (const [x, y, sx] of [[la, lb, 'a'], [lb, la, 'b']]) {
      if (x.length === 1 && y.length >= 3 && !seen.has(`${x[0].id}:${y.length}`)) { seen.add(`${x[0].id}:${y.length}`); say(r, `${LANES[i]}：${x[0].n}（Lv.${x[0].lv}）一個人擋在 ${y.length} 個人面前。`, 'hot'); B.hl.push({ r, k: '1vN', u: x[0].id, n: y.length, side: sx }); }
    }
    if (la.length >= 2 && lb.length >= 2 && Math.max(la.length, lb.length) >= Math.min(la.length, lb.length) * 2.5 && !seen.has(`lane${i}:${la.length}:${lb.length}`) && r > 1) {
      seen.add(`lane${i}:${la.length}:${lb.length}`); say(r, `${LANES[i]}：${la.length} 對 ${lb.length}，${la.length > lb.length ? nm.a : nm.b}壓上去了。`);
    }
  }
  const act = shuf(all.filter(canAct), rnd); // 真的洗牌（sort 亂數比較會讓 a 方固定比較常先出手）
  for (const u of act) {
    if (!canAct(u)) continue;
    const foeSide = side[u.side === 'a' ? 'b' : 'a'];
    const foesAll = foeSide.filter(alive), foes = foesAll.filter((f) => !f.hold), mates = side[u.side].filter(alive);
    if (!foesAll.length) break;
    let lane = u.lane;
    let here = foes.filter((f) => f.lane === lane);
    const occupy = foesAll.filter((f) => f.lane === lane);
    if (u.role === 'heal') {
      const L = mates.filter((m) => m.lane === lane && m.hp < m.maxhp && !m.hold);
      if (L.length) {
        const t = L.sort((p, q) => p.hp / p.maxhp - q.hp / q.maxhp)[0];
        const h = Math.min(t.maxhp - t.hp, u.atk * 1.6 * (.8 + rnd() * .4)); t.hp += h; u.healed += h;
        B.roundHeals.push({ r, lane, an: u.n, bn: t.n, h: Math.round(h), side: u.side });
        if (B.rec) B.rec.heal(u, t);
        if (h >= t.maxhp * .08) say(r, `${LANES[lane]}：${u.n} 的治療光罩罩住 ${t.n}。`, 'hit');
        continue;
      }
    }
    let flankK = 1;
    // 這一路還有人（含正在跟玩家對決的）就不算清空；對決中的目標暫時不能被 AI 打。
    if (!occupy.length) {
      if (mode === 'siege' && u.side === 'a') { const d = u.atk * (.8 + rnd() * .4) * ck.a * STRAT[a1.k].k; B.flag -= d; u.dealt += d; if (!seen.has('flag' + lane)) { seen.add('flag' + lane); say(r, `${LANES[lane]}打通了！${nm.a}衝向城堡的旗子。`, 'hot'); } continue; }
      const cnt = [0, 1, 2].map((i) => foesAll.filter((f) => f.lane === i).length);
      const to = mode === 'siege' && cnt[1] ? 1 : laneTo(cnt, lane, rnd);
      if (to < 0) continue;
      const from = lane; u.lane = lane = to; here = foes.filter((f) => f.lane === lane); flankK = 1.2;
      if (!seen.has(`mv${u.side}${to}${r}`)) { seen.add(`mv${u.side}${to}${r}`); say(r, `${nm[u.side]}的人從側面殺進${LANES[to]}。`); B.roundMoves.push({ r, side: u.side, from, to, n: u.n }); }
    } else if (!here.length) continue;
    let tg;
    if (u.behead) { const cmdr = foes.find((f) => f.cmd) || [...foes].sort((p, q) => q.P - p.P)[0]; tg = cmdr; }
    else if (u.role === 'front') { const fr = here.filter((f) => f.role === 'front'); tg = (fr.length ? fr : here).sort((p, q) => p.hp - q.hp)[0]; }
    else tg = here.sort((p, q) => p.hp / p.maxhp - q.hp / q.maxhp)[0];
    if (!tg) continue;
    const S = STRAT[strat[u.side].k], T = STRAT[strat[tg.side].k];
    let k = S.k * ck[u.side] * flankK * T.tk * (strat[u.side].k2 || 1);
    if (strat[u.side].k === 'center' && lane === 1 && r <= 6) k *= 1.15;
    if (strat[u.side].k === 'bait' && lane !== 1 && r >= 3) { const mid = foes.filter((f) => f.lane === 1).length; if (mid >= 2) k *= 1.2; }
    if (strat[u.side].k === 'flank' && flankK > 1) k *= 1.1;
    const d = u.atk * k * (.8 + rnd() * .4);
    tg.hp -= d; u.dealt += d; tg.taken += d;
    const kill = tg.hp <= 0;
    if (B.rec) B.rec.hit(u, tg, kill);
    hits.push({ lane, an: u.n, bn: tg.n, aid: u.id, bid: tg.id, side: u.side, d, pct: d / tg.maxhp, left: Math.max(0, tg.hp / tg.maxhp), kill });
    if (kill) {
      tg.hp = 0; tg.down = r; u.kills.push(tg.id);
      const up = (tg.lv || 1) - (u.lv || 1);
      say(r, `${LANES[lane]}：${u.n}${up > 0 ? `（Lv.${u.lv}）` : ''}打倒了 ${tg.n}${up > 0 ? `（Lv.${tg.lv}）` : ''}${tg.cmd ? '——對方的指揮官倒下了！' : '。'}`, up > 0 || tg.cmd ? 'hot' : 'hit');
      if (up > 0) B.hl.push({ r, k: 'up', u: u.id, t: tg.id, gap: up, side: u.side });
      if (tg.cmd) B.hl.push({ r, k: 'cmdDown', u: u.id, t: tg.id, side: u.side });
    }
  }
  for (let i = 0; i < 3; i++) {
    const L = hits.filter((h) => h.lane === i && !h.kill).sort((x, y) => y.d - x.d);
    const shown = new Set();
    for (const h of L) {
      if (shown.size >= 2) break;
      const key = h.aid + '>' + h.bid; if (shown.has(key)) continue; shown.add(key);
      const how = h.left <= 0 ? '' : h.left < .3 ? '，對方已經搖搖欲墜' : h.pct >= .25 ? '，重重砍中' : '';
      say(r, `${LANES[i]}：${h.an} 攻向 ${h.bn}${how}。`, 'hit');
      B.acts.push({ r, lane: i, an: h.an, bn: h.bn, side: h.side, kill: false, d: Math.round(h.d) });
      B.roundActs.push({ r, lane: i, an: h.an, bn: h.bn, side: h.side, kill: false, d: Math.round(h.d) });
    }
    for (const h of hits.filter((h) => h.lane === i && h.kill)) {
      B.acts.push({ r, lane: i, an: h.an, bn: h.bn, side: h.side, kill: true, d: Math.round(h.d) });
      B.roundActs.push({ r, lane: i, an: h.an, bn: h.bn, side: h.side, kill: true, d: Math.round(h.d) });
    }
  }
  for (const s of ['a', 'b']) { const c = side[s].find((u) => u.cmd); if (c && !alive(c) && !c.moraled) { c.moraled = 1; strat[s].k2 = .9; say(r, `${nm[s]}的指揮官倒下了，陣線開始動搖。`, 'hot'); } }
  if (B.rec) B.rec.frame();
  B.snaps.push({ r, lanes: [0, 1, 2].map((i) => ({
    a: A.filter((u) => alive(u) && u.lane === i).length, b: Bb.filter((u) => alive(u) && u.lane === i).length,
    ah: Math.round(A.filter((u) => u.lane === i).reduce((s2, u) => s2 + Math.max(0, u.hp), 0)), bh: Math.round(Bb.filter((u) => u.lane === i).reduce((s2, u) => s2 + Math.max(0, u.hp), 0)),
    aWho: A.filter((u) => alive(u) && u.lane === i).sort((p, q) => q.P - p.P).slice(0, 4).map((u) => u.n + (u.cmd ? '★' : '')),
    bWho: Bb.filter((u) => alive(u) && u.lane === i).sort((p, q) => q.P - p.P).slice(0, 4).map((u) => u.n + (u.cmd ? '★' : '')),
  })), flag: mode === 'siege' ? Math.max(0, Math.round(B.flag / B.flag0 * 100)) : null });
  const la = A.some(alive), lb = Bb.some(alive);
  if (mode === 'siege' && B.flag <= 0) { B.win = 'a'; say(r, `${nm.a}拔下了城堡上的旗子！`, 'hot'); }
  else if (!la && !lb) { /* 雙滅 */ }
  else if (!lb) { B.win = 'a'; say(r, `${nm.b}全員倒下。`, 'hot'); }
  else if (!la) { B.win = 'b'; say(r, `${nm.a}全員倒下。`, 'hot'); }
  if (!la && !lb) { B.win = B.win || null; }
  return B;
}

function closeBattle(B) {
  if (!B.win) {
    if (B.mode === 'siege') { B.win = 'b'; B.say(MAX_R, `時間到，旗子還在城上——${B.nm.b}守住了。`, 'hot'); }
    else {
      const ha = B.A.reduce((s, u) => s + u.hp / u.maxhp, 0) / B.A.length, hb = B.B.reduce((s, u) => s + u.hp / u.maxhp, 0) / B.B.length;
      B.win = ha >= hb ? 'a' : 'b'; B.say(MAX_R, `時間到。神會看了看雙方還站著的人——判定${B.nm[B.win]}獲勝。`, 'hot');
    }
  }
  const mvp = [...B.all].filter((u) => u.side === B.win).sort((p, q) => (q.kills.length * 1000 + q.dealt + q.healed) - (p.kills.length * 1000 + p.dealt + p.healed))[0] || null;
  return { scene: B.rec && B.rec.sc, win: B.win, rounds: B.snaps.length, strat: { a: { ...B.a1, n: STRAT[B.a1.k].n }, b: { ...B.b1, n: STRAT[B.b1.k].n } }, counter: B.ck, log: B.log, snaps: B.snaps, acts: B.acts, hl: B.hl,
    mvp: mvp && { id: mvp.id, n: mvp.n, kills: mvp.kills.length },
    units: B.all.map((u) => ({ id: u.id, n: u.n, side: u.side, lv: u.lv, role: u.role, lane: u.lane, row: u.row, hp: Math.round(Math.max(0, u.hp)), maxhp: u.maxhp, down: u.down, kills: u.kills, dealt: Math.round(u.dealt), healed: Math.round(u.healed), pc: !!u.pc, cmd: !!u.cmd })),
    flag: B.mode === 'siege' ? Math.max(0, Math.round(B.flag / (B.flag0 || 1) * 100)) : null };
}

function battle(o) {
  const B = openBattle(o);
  while (!B.win && B.r < MAX_R) tickBattle(B);
  return closeBattle(B);
}

function packUnit(u, meId) {
  return { id: u.id, n: u.n, lv: u.lv || 1, role: u.role || 'front', row: u.row != null ? u.row : 0,
    hp: Math.max(0, Math.round(u.hp)), maxhp: u.maxhp, pct: Math.max(0, Math.min(100, Math.round(Math.max(0, u.hp) / u.maxhp * 100))),
    cmd: !!u.cmd, pc: !!u.pc, hold: !!u.hold, down: !alive(u), me: !!(meId && u.id === meId) };
}

function sideCards(U, meId) {
  const live = U.filter(alive), deadN = U.filter((u) => !alive(u)).length;
  const notable = live.filter((u) => u.pc || u.cmd || u.role === 'heal' || u.hold || u.hp < u.maxhp * .55);
  const rest = live.filter((u) => !notable.includes(u)).sort((a, b) => b.P - a.P);
  const show = [...notable, ...rest].slice(0, 7);
  const hidden = live.filter((u) => !show.includes(u));
  const cards = show.sort((a, b) => a.row - b.row || b.P - a.P).map((u) => packUnit(u, meId));
  if (hidden.length) {
    const hp = hidden.reduce((s, u) => s + Math.max(0, u.hp), 0), maxhp = hidden.reduce((s, u) => s + u.maxhp, 0) || 1;
    cards.push({ id: 'pool:' + (U[0] ? U[0].side + U[0].lane : 'x'), n: `其餘 ${hidden.length} 人`, pool: true, role: 'front', row: 0, hp: Math.round(hp), maxhp: Math.round(maxhp), pct: Math.round(hp / maxhp * 100), cmd: false, pc: false, hold: false, down: false, me: false });
  }
  return { cards, n: live.length, down: deadN, sq: Math.round(live.reduce((s, u) => s + Math.max(0, u.hp), 0) / Math.max(1, live.reduce((s, u) => s + u.maxhp, 0)) * 100) };
}

// 給現場畫面用的一幀：三路、站位、血條、補師光罩、這一回合的移動／交手
function liveFrame(B, meId) {
  if (!B) return null;
  return {
    r: B.r, maxR: MAX_R, mode: B.mode, done: !!B.win, win: B.win,
    strat: { a: { k: B.a1.k, n: STRAT[B.a1.k].n }, b: { k: B.b1.k, n: STRAT[B.b1.k].n } },
    names: { a: B.nm.a, b: B.nm.b },
    flag: B.mode === 'siege' ? Math.max(0, Math.round(B.flag / (B.flag0 || 1) * 100)) : null,
    feed: B.log.slice(-8).map((l) => ({ r: l.r, s: l.s, c: l.c })),
    acts: (B.roundActs || []).slice(0, 14),
    moves: B.roundMoves || [],
    heals: B.roundHeals || [],
    me: (() => { const u = meId && B.all.find((x) => x.id === meId); return u ? { id: u.id, n: u.n, lane: u.lane, row: u.row, hold: !!u.hold, hp: Math.round(Math.max(0, u.hp)), maxhp: u.maxhp, pct: Math.round(Math.max(0, u.hp) / u.maxhp * 100) } : null; })(),
    lanes: [0, 1, 2].map((i) => ({
      i, n: LANES[i],
      healA: B.A.some((u) => alive(u) && u.lane === i && u.role === 'heal'),
      healB: B.B.some((u) => alive(u) && u.lane === i && u.role === 'heal'),
      a: sideCards(B.A.filter((u) => u.lane === i), meId),
      b: sideCards(B.B.filter((u) => u.lane === i), meId),
    })),
  };
}

function setHold(B, ids, on) {
  const S = new Set(ids || []);
  for (const u of B.all) if (S.has(u.id)) u.hold = !!on;
}
function dropUnit(B, id, byN) {
  const u = B.all.find((x) => x.id === id); if (!u || !alive(u)) return false;
  u.hp = 0; u.down = B.r || 1; u.hold = false;
  if (byN) B.say(B.r || 1, `${LANES[u.lane]}：${byN}打倒了 ${u.n}。`, 'hot');
  return true;
}
function findUnit(B, id) { return B.all.find((u) => u.id === id) || null; }

// 開戰前：只決定策略和站位（玩家要知道自己被排在哪一路、對面有誰）
function plan(o) {
  const rnd = o.rnd || Math.random;
  const A = o.a.map((u) => mkUnit(u, 'a', o.hpK)), B = o.b.map((u) => mkUnit(u, 'b', o.hpK));
  const b0 = pickStrat(B, 0, null, rnd), a1 = pickStrat(A, o.cmdA, b0.k, rnd), b1 = pickStrat(B, o.cmdB, a1.k, rnd);
  deploy(A, a1.k); deploy(B, b1.k);
  return { strat: { a: { k: a1.k, read: a1.read }, b: { k: b1.k, read: b1.read } }, A, B };
}

// Y5 大亂戰：多眷族上場。可帶 team（紅／藍）：同隊不互打，剩一隊就結束。
// o：{ sides: [{ k, n, units, cmd, lead, strat?, lanes?, team? }], rnd, hpK, pre }
const teamOf = (u) => u.team || u.side;
function openRoyal(o) {
  const rnd = o.rnd || Math.random, S = o.sides;
  const sideU = {}, nm = {}, strat = {}, team = {};
  for (const sd of S) {
    const U = sd.units.map((u) => { const m = mkUnit(u, sd.k, o.hpK); m.team = sd.team || sd.k; return m; });
    sideU[sd.k] = U; nm[sd.k] = sd.n || sd.k; team[sd.k] = sd.team || sd.k;
    const st = sd.strat ? { k: sd.strat } : pickStrat(U, sd.cmd, null, rnd); strat[sd.k] = { k: st.k };
    deploy(U, st.k); if (sd.lanes) for (const u of U) if (sd.lanes[u.id] != null) u.lane = sd.lanes[u.id];
  }
  const all = S.flatMap((sd) => sideU[sd.k]);
  const rec = sceneRec(all); rec.frame();
  const log = [], snaps = [], hl = [], out = [];
  const say = (r, s, cls) => log.push({ r, s, c: cls || '' });
  for (const l of o.pre || []) say(0, l, 'hot');
  for (const sd of S) say(0, `${sd.lead ? sd.lead + '（' + nm[sd.k] + '）下令' : nm[sd.k]}：「${STRAT[strat[sd.k].k].n}」，${sideU[sd.k].length} 人上場。`, 'cmd');
  return { rnd, S, sideU, nm, strat, team, all, rec, log, snaps, hl, out, say, seen: new Set(), r: 0, rank: null, winTeam: null, roundActs: [], roundMoves: [], done: false };
}
function canActR(u) { return alive(u) && !u.hold; }
function tickRoyal(R) {
  if (R.done || R.rank) return R;
  const liveTeams = () => { const T = new Set(); for (const u of R.all) if (alive(u)) T.add(teamOf(u)); return T.size; };
  if (R.r >= MAX_R || liveTeams() <= 1) { closeRoyal(R); return R; }
  const { rnd, S, sideU, nm, strat, all, rec, say, seen, out } = R;
  R.r += 1; const r = R.r; R.roundActs = []; R.roundMoves = [];
  for (let i = 0; i < 3; i++) for (const sd of S) {
    const me = sideU[sd.k].filter((u) => canActR(u) && u.lane === i), them = all.filter((u) => canActR(u) && teamOf(u) !== (R.team[sd.k] || sd.k) && u.lane === i);
    if (me.length === 1 && them.length >= 4 && !seen.has('1v' + me[0].id)) { seen.add('1v' + me[0].id); say(r, `${LANES[i]}：${me[0].n}（Lv.${me[0].lv}・${nm[sd.k]}）一個人擋在 ${them.length} 個人面前。`, 'hot'); R.hl.push({ r, k: '1vN', u: me[0].id, n: them.length, side: sd.k }); }
  }
  const act = shuf(all.filter(canActR), rnd);
  for (const u of act) {
    if (!canActR(u)) continue;
    const foes = shuf(all.filter((f) => canActR(f) && teamOf(f) !== teamOf(u)), rnd); if (!foes.length) break;
    let lane = u.lane, here = foes.filter((f) => f.lane === lane);
    if (u.role === 'heal') {
      const L = sideU[u.side].filter((m) => alive(m) && !m.hold && m.lane === lane && m.hp < m.maxhp);
      if (L.length) { const t = L.sort((p, q) => p.hp / p.maxhp - q.hp / q.maxhp)[0]; const h = Math.min(t.maxhp - t.hp, u.atk * 1.6 * (.8 + rnd() * .4)); t.hp += h; u.healed += h; if (rec) rec.heal(u, t); R.roundActs.push({ lane, a: u.side, b: t.side, kill: false, heal: true, n: 1 }); continue; }
    }
    let flankK = 1;
    if (!here.length) {
      const cnt = [0, 1, 2].map((i) => foes.filter((f) => f.lane === i).length), to = laneTo(cnt, lane, rnd);
      if (to < 0) continue;
      u.lane = lane = to; here = foes.filter((f) => f.lane === lane); flankK = 1.2;
      if (!seen.has(`mv${u.side}${to}${r}`)) { seen.add(`mv${u.side}${to}${r}`); say(r, `${nm[u.side]}的人從側面殺進${LANES[to]}。`); R.roundMoves.push({ n: nm[u.side], side: u.side, to }); }
    }
    let tg = u.foe && here.find((f) => f.id === u.foe && canActR(f));
    if (!tg && u.behead) tg = foes.find((f) => f.cmd && canActR(f)) || [...foes].filter(canActR).sort((p, q) => q.P - p.P)[0];
    if (!tg && u.role === 'front') { const fr = here.filter((f) => f.role === 'front'); tg = (fr.length ? fr : here).sort((p, q) => p.hp - q.hp)[0]; }
    if (!tg) tg = here.sort((p, q) => p.hp / p.maxhp - q.hp / q.maxhp)[0];
    if (!tg || !canActR(tg)) continue;
    const Su = STRAT[strat[u.side].k], T = STRAT[strat[tg.side].k];
    let k = Su.k * flankK * T.tk * (strat[u.side].k2 || 1);
    if (strat[u.side].k === 'center' && lane === 1 && r <= 6) k *= 1.15;
    if (strat[u.side].k === 'flank' && flankK > 1) k *= 1.1;
    const d = u.atk * k * (.8 + rnd() * .4);
    tg.hp -= d; u.dealt += d; tg.taken += d; tg.foe = u.id; rec.hit(u, tg, tg.hp <= 0);
    const killed = tg.hp <= 0;
    R.roundActs.push({ lane, a: u.side, b: tg.side, kill: killed, heal: false, n: 1 });
    if (killed) {
      tg.hp = 0; tg.down = r; u.kills.push(tg.id);
      const up = (tg.lv || 1) - (u.lv || 1);
      say(r, `${u.n}（${nm[u.side]}${up > 0 ? `・Lv.${u.lv}` : ''}）打倒了 ${tg.n}（${nm[tg.side]}${up > 0 ? `・Lv.${tg.lv}` : ''}）${tg.cmd ? '——指揮官倒下了！' : '。'}`, up > 0 || tg.cmd || u.pc ? 'hot' : '');
      if (up > 0) R.hl.push({ r, k: 'up', u: u.id, t: tg.id, gap: up, side: u.side });
      if (tg.cmd) R.hl.push({ r, k: 'cmdDown', u: u.id, t: tg.id, side: u.side });
    }
  }
  for (const sd of S) { const c = sideU[sd.k].find((u) => u.cmd); if (c && !alive(c) && !c.moraled) { c.moraled = 1; strat[sd.k].k2 = .9; say(r, `${nm[sd.k]}的指揮官倒下了，陣線開始動搖。`, 'hot'); } }
  for (const sd of S) if (!out.includes(sd.k) && !sideU[sd.k].some(alive)) { out.push(sd.k); say(r, `${nm[sd.k]}全員倒下，退出戰場。`, 'hot'); }
  rec.frame();
  R.snaps.push({ r, lanes: [0, 1, 2].map((i) => Object.fromEntries(S.map((sd) => [sd.k, sideU[sd.k].filter((u) => alive(u) && u.lane === i).length]))) });
  if (liveTeams() <= 1 || R.r >= MAX_R) closeRoyal(R);
  return R;
}
function closeRoyal(R) {
  if (R.done) return R.result;
  const { S, sideU, nm, strat, team, all, rec, say, out, snaps, hl, log } = R;
  const hpR = (k) => sideU[k].reduce((a, u) => a + Math.max(0, u.hp) / u.maxhp, 0) / Math.max(1, sideU[k].length);
  const tOf = (k) => (team && team[k]) || k;
  const teams = [...new Set(S.map((sd) => tOf(sd.k)))];
  const teamScore = (t) => all.filter((u) => teamOf(u) === t).reduce((a, u) => a + Math.max(0, u.hp) / u.maxhp, 0);
  const teamAlive = (t) => all.some((u) => teamOf(u) === t && alive(u));
  let winTeam = null, rank;
  if (teams.length === 2) {
    const standingT = teams.filter(teamAlive).sort((a, b) => teamScore(b) - teamScore(a));
    winTeam = standingT[0] || [...teams].sort((a, b) => teamScore(b) - teamScore(a))[0];
    const winF = S.map((sd) => sd.k).filter((k) => tOf(k) === winTeam).sort((a, b) => hpR(b) - hpR(a));
    const loseF = S.map((sd) => sd.k).filter((k) => tOf(k) !== winTeam).sort((a, b) => hpR(b) - hpR(a));
    rank = [...winF, ...loseF];
    const TN = { red: '紅方', blue: '藍方' };
    if (standingT.length > 1) say(MAX_R, `時間到。眾神看了看還站著的人——${TN[winTeam] || winTeam}留下最多人。`, 'hot');
    else say(R.r || 1, `${TN[winTeam] || winTeam}壓制了全場！`, 'hot');
  } else {
    const standing = S.map((sd) => sd.k).filter((k) => !out.includes(k)).sort((a, b) => hpR(b) - hpR(a));
    rank = [...standing, ...out.slice().reverse()];
    if (standing.length > 1) say(MAX_R, `時間到。眾神看了看還站著的人——${nm[rank[0]]}留下最多人。`, 'hot');
    else if (rank[0]) say(R.r || 1, `${nm[rank[0]]}是最後還站著的眷族！`, 'hot');
  }
  R.rank = rank; R.winTeam = winTeam;
  const mvpPool = winTeam ? all.filter((u) => teamOf(u) === winTeam) : all.filter((u) => u.side === rank[0]);
  const mvp = mvpPool.sort((p, q) => (q.kills.length * 1000 + q.dealt + q.healed) - (p.kills.length * 1000 + p.dealt + p.healed))[0] || null;
  R.done = true;
  R.result = { scene: rec.sc, rank, winTeam, rounds: snaps.length, strat: Object.fromEntries(S.map((sd) => [sd.k, { k: strat[sd.k].k, n: STRAT[strat[sd.k].k].n }])), log, snaps, hl, mvp: mvp && { id: mvp.id, n: mvp.n, kills: mvp.kills.length, side: mvp.side, team: teamOf(mvp) },
    units: all.map((u) => ({ id: u.id, n: u.n, side: u.side, team: teamOf(u), lv: u.lv, role: u.role, lane: u.lane, hp: Math.round(Math.max(0, u.hp)), maxhp: u.maxhp, down: u.down, kills: u.kills, dealt: Math.round(u.dealt), healed: Math.round(u.healed), pc: !!u.pc, cmd: !!u.cmd })) };
  return R.result;
}
function royal(o) {
  const R = openRoyal(o);
  while (!R.done) tickRoyal(R);
  return R.result;
}
// 現場畫面：以「同路小隊」為單位（每眷族每路一張卡），交手合併成少數粗線
function liveRoyalFrame(R, meId, mine) {
  if (!R) return null;
  const myTeam = (() => { const u = meId && R.all.find((x) => x.id === meId); if (u) return teamOf(u); const sd = R.S.find((x) => x.k === mine); return sd ? (R.team[sd.k] || sd.k) : mine; })();
  const sides = R.S.map((sd, i) => ({ k: sd.k, n: R.nm[sd.k], i, mine: sd.k === mine, team: R.team[sd.k] || sd.k, ally: (R.team[sd.k] || sd.k) === myTeam }));
  const packSq = (k, lane) => {
    const U = R.sideU[k].filter((u) => u.lane === lane), live = U.filter(alive);
    if (!U.length) return null;
    const hp = live.reduce((s, u) => s + Math.max(0, u.hp), 0), maxhp = U.reduce((s, u) => s + u.maxhp, 0) || 1;
    const top = [...live].sort((a, b) => (b.cmd ? 2 : 0) + (b.pc ? 2 : 0) + b.P - a.P).slice(0, 2);
    const hold = live.some((u) => u.hold), me = !!(meId && live.some((u) => u.id === meId));
    const tm = R.team[k] || k;
    return { k, n: R.nm[k], lane, cnt: live.length, down: U.length - live.length, pct: Math.round(hp / maxhp * 100),
      top: top.map((u) => ({ n: u.n, lv: u.lv, cmd: !!u.cmd, me: u.id === meId })), hold, me, mine: k === mine, ally: tm === myTeam, team: tm, out: live.length === 0 };
  };
  // 合併本回合交手：同路 (出手眷族→目標眷族)
  const clashMap = new Map();
  for (const a of R.roundActs || []) {
    const key = `${a.lane}|${a.a}|${a.b}|${a.heal ? 'h' : 'x'}`;
    const cur = clashMap.get(key) || { lane: a.lane, a: a.a, b: a.b, n: 0, kill: 0, heal: !!a.heal };
    cur.n += a.n || 1; if (a.kill) cur.kill += 1; clashMap.set(key, cur);
  }
  const clashes = [...clashMap.values()];
  return {
    r: R.r, maxR: MAX_R, done: !!R.done, rank: R.rank, winTeam: R.winTeam, mine, myTeam,
    names: { ...R.nm },
    sides,
    strat: Object.fromEntries(R.S.map((sd) => [sd.k, { k: R.strat[sd.k].k, n: STRAT[R.strat[sd.k].k].n }])),
    feed: R.log.slice(-6).map((l) => ({ r: l.r, s: l.s, c: l.c })),
    moves: R.roundMoves || [],
    clashes,
    me: (() => { const u = meId && R.all.find((x) => x.id === meId); return u ? { id: u.id, n: u.n, lane: u.lane, hold: !!u.hold, side: u.side } : null; })(),
    lanes: [0, 1, 2].map((i) => ({
      i, n: LANES[i],
      squads: R.S.map((sd) => packSq(sd.k, i)).filter(Boolean).sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || b.cnt - a.cnt),
      clashes: clashes.filter((c) => c.lane === i && !c.heal),
    })),
  };
}
// 亂戰開打前的站位（玩家要知道自己在哪一路、會碰上誰）
function royalPlan(sides, rnd) {
  rnd = rnd || Math.random; const o = {};
  for (const sd of sides) { const U = sd.units.map((u) => mkUnit(u, sd.k)); const st = pickStrat(U, sd.cmd, null, rnd); deploy(U, st.k); o[sd.k] = { strat: st.k, lanes: Object.fromEntries(U.map((u) => [u.id, u.lane])), U }; }
  return o;
}
module.exports = { shuf, royal, openRoyal, tickRoyal, closeRoyal, liveRoyalFrame, royalPlan, plan, battle, openBattle, tickBattle, closeBattle, liveFrame, setHold, dropUnit, findUnit, canAct, STRAT, LANES, pickStrat, deploy, mkUnit, pw, HPK, MAX_R };
