// 歐拉麗・文字掛機版（fun 分支）：真人組隊（co-op）
//
// 隊伍只放在記憶體（G）；角色身上記 c.coop = { g }。伺服器重開時隊伍解散（init 清掉），每個人留在原地繼續單人掛機。
// 「同一場戰鬥」＝跟隊長在同一個區域（不在路上、不在地面）的隊員。這些人的 c.mons 指向同一個陣列 g.mons，
// 怪物物件也是同一批（跟歌利亞一樣）。引擎每個角色 tick 前後呼叫 pre/post：
//   pre：把共用的陣列交給他；post：他這回合打倒的怪（hp<=0 或 gone）從共用陣列拿掉，新叫出來的加進去。
//   撤退、倒下、移動的人不會動到共用的怪（只是自己離開）。
// 共用的怪（m.co）一個世界 tick 只行動一次、狀態只扣一次（m.tk / m.stk 記在哪一個 tick 動過）。
// 怪由隊長叫出來（隊員不叫），數量、HP、出現速度照「整場的人數（真人＋NPC 隊友）」算。
// 打倒：有出手的人各自結算（自己的魔石、掉落、任務、探索），但每人每隻只拿 f = 怪的 HP 倍率 / 在場真人數 的份
//   （累積到 1 才拿一整份），所以每個人每小時的收穫、任務進度跟單人差不多。成長只來自自己的行動（arts.strike / 被打）。
// 斷線：角色照常掛機；離線超過 GRACE_S（預設 120 秒）會進入 away（engine），這時自動離開隊伍。
'use strict';
const H = require('./hooks');
const E = require('./engine');
let PY = null; const P = () => PY || (PY = require('./party'));

const HUMAN_MAX = 4, TOTAL_MAX = 6, INV_TTL = 5 * 60 * 1000;
const G = new Map();
let seq = 0, TK = 0;
const log = (c, cls, s) => E.log(c, cls, s);
const say = (s) => { try { if (H.api.say) H.api.say('news', '', s); } catch (_) { /* */ } };
const news = (s, k = 'w') => { try { if (H.api.news) H.api.news(s, k); } catch (_) { /* */ } };
const ev = (c, type, data) => { try { H.run('coopEvent', c, type, data || {}); } catch (e) { console.error('coopEvent', type, e && e.message); } };
const TICK = 0.5;
const byId = (id) => P().chars().find((x) => String(x.id) === String(id) || E.pubId(x) === String(id)) || null;
const grp = (c) => (c && c.coop && G.get(c.coop.g)) || null;
const lead = (g) => byId(g.lead);
const mems = (g) => g.mem.map(byId).filter(Boolean);
const locKey = (c) => (!c || c.trip || !c.loc || c.loc.town ? null : c.loc.f + ':' + c.loc.zone);
const inTown = (c) => !!(c.loc && c.loc.town && !c.trip);
// 跟隊長在同一場戰鬥
function inInst(c) {
  const g = grp(c); if (!g) return false;
  const L = lead(g); if (!L) return false;
  const k = locKey(c);
  return !!k && k === locKey(L) && c.state !== 'away' && L.state !== 'away';
}
const inst = (g) => mems(g).filter(inInst);
const fighting = (x) => x.state === 'hunt' && x.hp > 0 && !x.trip && !(x.loc && x.loc.town);
const npcN = (x) => (x.loc && x.loc.town ? (x.party ? x.party.ids.length : 0) : P().alive(x).length);
const bodies = (g) => mems(g).reduce((s, x) => s + 1 + npcN(x), 0);

// ---------------- 引擎用 ----------------
const tk = () => TK;
// 同一場戰鬥裡、除了自己以外有幾個人（真人＋NPC）；不在共同戰鬥裡回 null（照原本的 NPC 隊友算）
function others(c) {
  if (!G.size || !inInst(c)) return null;
  return inst(grp(c)).reduce((s, x) => s + 1 + P().alive(x).length, 0) - 1;
}
// 壓等（PLAYTEST A2、專家評測 #2）：同一場戰鬥裡，輸出（攻擊 × 出手速度）超過最弱那個人 1.2 倍的，
// 打共用的怪時傷害壓到 1.2 倍。老手才不會一刀清場、新人整場出不了手。能力和成長照真實的算（成長本來就用真實戰力）。
const SYNC = Number(process.env.SYNC || 1.2);
// 輸出：攻擊 × 速度 ÷ gap（atk 已經乘過 gap）× 暴擊期望值 × 暗殺（專家評測二 B1）
const dps = (x) => { const s = E.stats(x), W = require('./data').WTYPE[E.gw(x).t] || {};
  return Math.max(s.atk, s.matk || 0) * s.spd / (W.gap || 1) * (1 + Math.min(1, s.crit) * s.critDmg) * (E.PAS(x, 'ambush') ? 1.5 : 1); };
function syncK(c) {
  if (c._skT && Date.now() - c._skT < 5000) return c._sk;
  let k = 1;
  if (G.size && inInst(c)) { const L = inst(grp(c)); if (L.length > 1) { const me = dps(c), lo = Math.min(...L.map(dps)); k = me > 0 ? Math.min(1, SYNC * lo / me) : 1; } }
  c._skT = Date.now(); c._sk = k; return k;
}
const humans = (c) => (G.size && inInst(c) ? inst(grp(c)).length : 1);
const peers = (c) => (G.size && inInst(c) ? inst(grp(c)).filter((x) => x !== c && fighting(x)) : []);
const coOf = (c) => (G.size && inInst(c) ? grp(c).id : 0);
H.on('stats', (c, r) => {
  if (peers(c).length > 0) r.dropK = (r.dropK || 0) + .12; // 真人聯手默契：裝備掉落 +12%（不動成長紅線）
});
const canSpawn = (c) => !(G.size && inInst(c) && grp(c).lead !== c.id);
// 自動挑戰：同場的真人 HP 也要到門檻
const ready = (c, pct) => !(G.size && inInst(c)) || inst(grp(c)).every((x) => x === c || x.state !== 'hunt' || x.hp / E.stats(x).maxhp * 100 >= pct - 1e-9);
function tag(g, m) { if (m && !m.ext) m.co = g.id; }
function clean(g) { for (let i = g.mons.length - 1; i >= 0; i--) { const m = g.mons[i]; if (!m || m.hp <= 0 || m.gone) g.mons.splice(i, 1); } }
// 共用陣列要對著隊長現在的位置；換地方就清掉（新的地方重新來）
function place(g) {
  const L = lead(g), k = locKey(L);
  if (g.key === k) return;
  g.key = k; g.mons = k && L ? L.mons.filter((m) => m && m.hp > 0) : [];
  for (const m of g.mons) tag(g, m);
}
function begin() {
  TK++;
  if (!G.size) return;
  const t = Date.now();
  for (const g of [...G.values()]) {
    for (const [id, at] of Object.entries(g.inv)) if (t - at > INV_TTL) delete g.inv[id];
    fixLead(g);
    // 合作紀錄：同場至少兩個真人、有人在狩獵，才算一起狩獵的時間
    const I = G.has(g.id) ? inst(g) : [];
    if (I.length >= 2 && I.some((x) => x.state === 'hunt')) for (const x of I) {
      const r = rec(g, x); r.secs += TICK; r.f = Math.max(r.f, x.loc.f || 0);
      for (const o of I) if (o !== x) r.w[o.name] = 1;
    }
  }
}
// ---------------- 合作紀錄（world.js 的 coopEvent 寫進存檔：跟誰、多久、打倒幾隻、聲望）----------------
function rec(g, x) { g.st = g.st || {}; return g.st[x.id] || (g.st[x.id] = { secs: 0, kills: 0, big: 0, f: 0, w: {}, gods: {} }); }
function flush(x, g) {
  const r = g && g.st && g.st[x.id]; if (!r) return;
  delete g.st[x.id];
  if (r.secs < 60) return;
  for (const n of Object.keys(r.w)) { const o = P().chars().find((y) => y.name === n); if (o && o.wd && o.wd.god) r.gods[o.wd.god] = 1; }
  ev(x, 'end', { secs: r.secs, kills: r.kills, big: r.big, f: r.f, with: Object.keys(r.w), gods: Object.keys(r.gods) });
  // 一起狩獵夠久：上新聞（同一批人 10 分鐘內只發一次）
  if (r.secs >= 30 * 60 && Object.keys(r.w).length) {
    const ns = [x.name, ...Object.keys(r.w)], key = ns.slice().sort().join('|');
    g.said = g.said || {};
    if (!g.said[key] || Date.now() - g.said[key] > 10 * 60 * 1000) { g.said[key] = Date.now(); news(`${ns.join('、')} 組隊在地城待了 ${Math.round(r.secs / 60)} 分鐘（最深 B${r.f}），打倒了 ${r.kills} 隻怪物。`, 'w'); }
  }
}
function pre(c) {
  if (!G.size || !c.coop) return;
  const g = grp(c);
  if (!g) { delete c.coop; return; }
  if (c.state === 'away') { leave(c, `${c.name} 離線太久，離開了隊伍。`); return; }
  c._co = null;
  // 不在共同戰鬥裡（被留在原地、剛離開）：身上不該留著隊伍的怪
  if (!inInst(c)) { if (inTown(c)) flush(c, g); if (c.mons.some((m) => m && m.co)) c.mons = c.mons.filter((m) => !m.co); return; }
  place(g);
  if (c.mons !== g.mons) { for (const m of c.mons) if (m && m.hp > 0 && !g.mons.includes(m)) { tag(g, m); g.mons.push(m); } }
  c.mons = g.mons; c._co = g.key;
  const L = lead(g); if (L && L !== c) c.hunt = L.hunt;
}
function post(c) {
  if (!c._co) return;
  const k = c._co; c._co = null;
  const g = grp(c);
  if (!g || g.key !== k || locKey(c) !== k || !inInst(c)) return; // 撤退、倒下、移動：自己離開，不動共用的怪
  if (c.mons !== g.mons) {
    const mine = new Set(c.mons);
    for (const m of c.mons) if (m && !g.mons.includes(m)) { tag(g, m); g.mons.push(m); }
    for (let i = g.mons.length - 1; i >= 0; i--) { const m = g.mons[i]; if (!mine.has(m) && (m.hp <= 0 || m.gone)) g.mons.splice(i, 1); }
  }
  clean(g);
}
// 世界 tick 結束（樓層主行動前後）：同場的人都拿到同一個陣列
function endTick() {
  if (!G.size) return;
  for (const g of G.values()) {
    place(g); clean(g);
    for (const x of inst(g)) x.mons = g.mons;
  }
}

// ---------------- 仇恨、目標 ----------------
function units(c) {
  const out = [];
  for (const x of inst(grp(c))) {
    if (!fighting(x)) continue;
    out.push({ c: x, a: null });
    for (const a of P().alive(x)) out.push({ c: x, a });
  }
  return out;
}
const ukey = (u) => (u.a ? 'a:' + u.c.id + ':' + u.a.id : 'p:' + u.c.id);
const uhp = (u) => (u.a ? u.a.hp / u.a.s.maxhp : u.c.hp / E.stats(u.c).maxhp);
function top(c, m) {
  const U = units(c); if (!U.length) return null;
  const ag = P().agOf(c, m);
  let best = U[0], bv = -1;
  for (const u of U) { const v = ag[ukey(u)] != null ? ag[ukey(u)] : (u.a ? 0 : 1); if (v > bv) { bv = v; best = u; } }
  return best;
}
// 怪物要打誰：回傳 NPC 隊友物件或 null（玩家）；m._tgC 是被打的那個真人（arts.monAct 換成他）
function target(c, m, rel, rnd, RAND_TG) {
  const U = units(c);
  if (!U.length) { m._tgC = c; return null; }
  let u;
  if (rel && rel.tg === 'weak') { u = U[0]; for (const x of U) if (uhp(x) < uhp(u)) u = x; }
  else { const rt = U.some((x) => x.c && syncK(x.c) < 1) ? Math.max(RAND_TG, .7) : RAND_TG; u = top(c, m); if (!(m.taunt > 0) && rnd() < rt) u = U[Math.floor(rnd() * U.length)]; } // 壓等的隊伍：怪比較會亂打，被帶的人也會挨打
  m._tgC = u.c; m.tgt = ukey(u);
  return u.a;
}
function tgName(c, m) { const u = top(c, m); return !u ? null : u.a ? u.a.n : u.c === c ? '你' : u.c.name; }
// 給隊友看的紀錄（怪打中誰、誰倒下）
function echo(c, cls, s) { if (!G.size || !inInst(c)) return; for (const x of inst(grp(c))) if (x !== c) log(x, cls, s); }
// 同場的真人（突發事件全隊共享）；follower：在隊長身邊、但不是隊長
const crew = (c) => (G.size && inInst(c) ? inst(grp(c)) : [c]);
const follower = (c) => !!(G.size && inInst(c) && String(grp(c).lead) !== String(c.id));
H.on('faint', (c, m) => {
  if (!G.size || !inInst(c)) return;
  echo(c, 'ally danger', `${c.name} 被 ${m ? m.n : '怪物'} 打倒了，被送回地面！`);
  for (const x of inst(grp(c))) if (x !== c) ev(x, 'down', { n: c.name });
  ev(c, 'fall', { with: inst(grp(c)).filter((x) => x !== c).map((x) => x.name) });
});
// 範圍攻擊、蓄力的提示：同場在打的每個人
const aoeOf = (c, m) => (m && m.co && G.size && inInst(c) ? inst(grp(c)).filter(fighting) : [c]);

// ---------------- 打倒：有出手的人各自結算 ----------------
function kill(c, m) {
  const g = grp(c); if (!g || !inInst(c)) return false;
  const L = inst(g), hn = L.length; if (hn < 2) return false;
  m.hp = Math.min(m.hp, 0); m._cok = 1;
  for (const x of L) if (x.ev && x.ev.cur && x.ev.cur.k === 'party') x.ev.cur.kills++; // 怪物宴會的計數（在隊長身上）
  const dm = m.dm || {};
  const big = !!(m.elite || m.rare || m.k === 'mino'); // 強化種、稀有怪、牛頭人：有出手的人各拿一整份（偉業、圖鑑、懸賞才不會漏）
  const who = L; // 同場的真人都算（被帶的人摸不到怪也分得到；專家評測二 B1）
  for (const x of who) { const r = rec(g, x); r.kills++; if (big) r.big++; }
  if (big) {
    for (const x of who) E.reward(x, m);
    for (const x of who) ev(x, 'kill', { k: m.k, n: m.n, f: c.loc.f, with: who.filter((y) => y !== x).map((y) => y.name) });
    if (who.length >= 2) news(`${who.map((x) => x.name).join('、')} 的隊伍在 B${c.loc.f} 合力打倒了${m.k === 'mino' ? '不該出現在上層的牛頭人' : `「${m.n}」`}！`, m.k === 'mino' ? 'boss' : 'w');
    return true;
  }
  // 有出手的人平分（有壓等，被帶的人也打得到；之前照傷害比例分，被帶的人錢只有單人的 40%）
  for (const x of who) {
    x.coK = (x.coK || 0) + Math.min(1, (m.pk || 1) / who.length);
    if (x.coK >= 1 - 1e-9) { x.coK -= 1; E.reward(x, m); }
    else { E.explore(x, x.loc.f, require('./data').EXPLORE_PER_KILL); } // 探索度每隻都算（不然隊伍會卡在淺層）
  }
  return true;
}
const credit = (c, m, d) => { if (m.co && d > 0) { const dm = m.dm || (m.dm = {}); dm[c.id] = (dm[c.id] || 0) + d; } };

// ---------------- 隊伍管理 ----------------
function tell(g, s, cls = 'sys') { for (const x of mems(g)) log(x, cls, s); }
function mkGroup(c) { const g = { id: ++seq, lead: c.id, mem: [c.id], inv: {}, mons: [], key: null }; G.set(g.id, g); c.coop = { g: g.id }; return g; }
function passLead(g, why) {
  const M = mems(g).filter((x) => String(x.id) !== String(g.lead) && x.state !== 'away');
  const nx = M.find((x) => locKey(x)) || M.find((x) => x.online) || M[0];
  if (!nx) return;
  g.lead = nx.id; g.key = null;
  const why0 = why || '';
  for (const x of mems(g)) log(x, 'sys', x === nx ? `${why0}你接手當隊長。` : `${why0}${nx.name} 接手當隊長。`);
}
function fixLead(g) {
  const L = lead(g);
  if (!L) { g.mem = g.mem.filter((id) => byId(id)); if (!g.mem.length) { G.delete(g.id); return; } passLead(g, ''); return; }
  // 隊長回到地面（倒下、自己回去），還有人在地城裡：交給地城裡的人
  if (inTown(L) && mems(g).some((x) => x !== L && locKey(x))) passLead(g, `隊長 ${L.name} 回到了地面，`);
}
function detach(c, g) {
  if (c.mons === g.mons) c.mons = c.mons.filter((m) => m.ext); // 自己退開（共用的怪留給隊伍）
  delete c.coop; c._co = null;
}
function leave(c, msg, others) {
  const g = grp(c); if (!g) { delete c.coop; return; }
  flush(c, g);
  g.mem = g.mem.filter((id) => String(id) !== String(c.id));
  detach(c, g);
  log(c, 'sys', msg || '你離開了隊伍。');
  tell(g, others || msg || `${c.name} 離開了隊伍。`);
  if (g.mem.length <= 1) return dissolve(g, '隊伍只剩一個人，解散了。');
  if (String(g.lead) === String(c.id)) passLead(g, '');
}
function dissolve(g, msg) {
  for (const x of mems(g)) {
    flush(x, g);
    if (x.mons === g.mons) x.mons = g.mons.slice();
    for (const m of x.mons) if (m.co) { m.co = 0; m.ag = null; m.dm = null; }
    delete x.coop; x._co = null;
    if (msg) log(x, 'sys', msg);
  }
  G.delete(g.id);
}
// 可以組隊的位置：都在地面，或在同一層（區域不同沒關係，加入時會走過去）
const floorOf = (x) => (x.trip ? null : inTown(x) ? 0 : x.loc && x.loc.f);
const nearBy = (a, b) => floorOf(a) != null && floorOf(a) === floorOf(b);
const sameSpot = (x, L) => (inTown(x) && inTown(L)) || (!!locKey(x) && locKey(x) === locKey(L));
const onlineish = (x) => x.online || Date.now() - (x.lastSeen || 0) < E.GRACE * 1000;
function invite(c, name) {
  name = String(name || '').trim();
  const t = P().chars().find((x) => x.name === name);
  if (!t) return `找不到叫「${name}」的冒險者。`;
  if (t === c) return '不能邀請自己。';
  if (!t.online) return `${t.name} 現在不在線上。`;
  if (!nearBy(c, t)) return `${t.name} 不在你這一層（${where(t)}）。要在同一層（或都在地面）才能邀請。`;
  let g = grp(c);
  if (g && String(g.lead) !== String(c.id)) return '只有隊長能邀請。';
  if (grp(t)) return `${t.name} 已經在別的隊伍裡了。`;
  const hn = g ? g.mem.length : 1;
  if (hn >= HUMAN_MAX) return `真人最多 ${HUMAN_MAX} 位。`;
  const b = (g ? bodies(g) : 1 + npcN(c)) + 1 + npcN(t);
  if (b > TOTAL_MAX) return `一場戰鬥最多 ${TOTAL_MAX} 人（真人＋NPC 隊友）：加上 ${t.name}${npcN(t) ? `和他的 ${npcN(t)} 位隊友` : ''}會變成 ${b} 人。先減少 NPC 隊友。`;
  if (!g) g = mkGroup(c);
  if (g.inv[t.id]) return `已經邀請過 ${t.name} 了，等他回覆。`;
  g.inv[t.id] = Date.now();
  log(c, 'sys', `你邀請了 ${t.name} 加入隊伍（5 分鐘內有效）。`);
  log(t, 'sys', `${c.name} 朝你招了招手，問你要不要一起走。`);
  return null;
}
function accept(c, gid) {
  const g = G.get(Number(gid));
  if (!g || !g.inv[c.id]) return '這個邀請已經失效了。';
  if (grp(c)) return '你已經在隊伍裡了，先離開。';
  const L0 = lead(g);
  if (L0 && !nearBy(c, L0)) return `要跟隊長 ${L0.name} 在同一層（或都在地面）才能加入。隊長現在在${where(L0)}。`;
  delete g.inv[c.id];
  if (g.mem.length >= HUMAN_MAX) return `隊伍已經滿了（真人最多 ${HUMAN_MAX} 位）。`;
  if (bodies(g) + 1 + npcN(c) > TOTAL_MAX) return `加上你（和你的 NPC 隊友）會超過 ${TOTAL_MAX} 人。先減少 NPC 隊友。`;
  g.mem.push(c.id); c.coop = { g: g.id };
  const L = lead(g);
  tell(g, `${c.name} 加入了隊伍。（隊長：${L ? L.name : '?'}）`);
  say(`${c.name} 加入了 ${L ? L.name : ''} 的隊伍。`);
  if (L && !sameSpot(c, L) && locKey(L)) { const e = E.goDungeon(c, L.loc.f, L.loc.zone); if (!e) log(c, 'sys', `走到隊長身邊（B${L.loc.f}）。`); }
  return null;
}
function follow(c) {
  const g = grp(c); if (!g) return '你不在隊伍裡。';
  const L = lead(g); if (!L || L === c) return '你就是隊長。';
  if (c.trip) return '正在移動中。';
  if (sameSpot(c, L)) return '你已經在隊長身邊了。';
  const to = L.trip ? { f: L.trip.to, z: L.trip.zone } : inTown(L) ? { f: 0 } : { f: L.loc.f, z: L.loc.zone };
  if (!to.f) { log(c, 'sys', '回地面跟隊長會合。'); return E.toTown(c); }
  if ((c.maxFloor || 1) < to.f) return `你還沒到過 B${to.f}。`;
  const e = E.goDungeon(c, to.f, to.z); if (e) return e;
  log(c, 'sys', `往隊長那裡去（B${to.f}）。`);
  return null;
}
// 隊長移動：同一個地方的隊員一起走（路上的秒數對齊）
function moveTogether(c, fn) {
  const g = grp(c); if (!g) return undefined;
  if (String(g.lead) !== String(c.id)) return null;
  const W = mems(g).filter((x) => x !== c && sameSpot(x, c));
  const r0 = fn(c, true); if (r0) return r0;
  for (const x of W) {
    if (!onlineish(x)) { leave(x, `${x.name} 不在線上，離開了隊伍。`); continue; }
    const e = fn(x, false);
    if (e) { log(x, 'sys', `沒能跟上隊伍：${e}`); continue; }
    if (x.trip && c.trip) { x.trip.left = c.trip.left; x.trip.total = c.trip.total; }
  }
  return 'ok';
}
function command(c, m) {
  switch (m.a) {
    case 'c_inv': return invite(c, m.n);
    case 'c_acc': return accept(c, m.g);
    case 'c_dec': { const g = G.get(Number(m.g)); if (g && g.inv[c.id]) { delete g.inv[c.id]; const L = lead(g); if (L) log(L, 'sys', `${c.name} 婉拒了邀請。`); log(c, 'sys', L ? `你婉拒了 ${L.name} 的邀請。` : '你婉拒了邀請。'); } return null; }
    case 'c_leave': return grp(c) ? (leave(c), null) : '你不在隊伍裡。';
    case 'c_kick': {
      const g = grp(c); if (!g || String(g.lead) !== String(c.id)) return '只有隊長能請人離開。';
      const t = byId(m.id); if (!t || t === c || !g.mem.some((id) => String(id) === String(t.id))) return '這個人不在隊伍裡。';
      leave(t, '你被隊長請出了隊伍。', `${t.name} 被隊長請出了隊伍。`); return null;
    }
    case 'c_lead': {
      const g = grp(c); if (!g || String(g.lead) !== String(c.id)) return '只有隊長能交出隊長。';
      const t = byId(m.id); if (!t || t === c || !g.mem.some((id) => String(id) === String(t.id))) return '這個人不在隊伍裡。';
      g.lead = t.id; g.key = null;
      for (const x of mems(g)) {
        if (x === c) log(x, 'sys', `你把隊長交給了 ${t.name}。`);
        else if (x === t) log(x, 'sys', `${c.name} 把隊長交給了你。`);
        else log(x, 'sys', `${c.name} 把隊長交給了 ${t.name}。`);
      }
      return null;
    }
    case 'c_follow': return follow(c);
    case 'c_list': c._coList = Date.now(); return null;
  }
  const g = grp(c); if (!g) return undefined;
  const isLead = String(g.lead) === String(c.id);
  switch (m.a) {
    case 'go': {
      if (!isLead) return '去哪裡由隊長決定。';
      const f = Math.floor(Number(m.f));
      const slow = mems(g).find((x) => x !== c && sameSpot(x, c) && (x.maxFloor || 1) < f);
      if (slow) return `${slow.name} 還沒到過 B${f}，隊伍去不了。`;
      const r = moveTogether(c, (x) => E.goDungeon(x, m.f, m.zone));
      return r === 'ok' ? null : r;
    }
    case 'town': {
      if (!isLead) return undefined; // 隊員自己回地面：可以（留在隊伍裡，之後再歸隊）
      const r = moveTogether(c, (x) => E.toTown(x));
      return r === 'ok' ? null : r;
    }
    case 'hunt': return isLead ? undefined : '狩獵由隊長決定（你會跟著隊長）。';
  }
  return undefined;
}
// p_set（NPC 隊友）的人數上限
function npcCap(c, n) {
  const g = grp(c); if (!g) return null;
  const b = bodies(g) - npcN(c) + n;
  return b > TOTAL_MAX ? `隊伍裡已經有 ${bodies(g) - npcN(c)} 人，再帶 ${n} 位 NPC 會超過 ${TOTAL_MAX} 人。` : null;
}
function where(x) {
  if (x.trip) return x.trip.to ? `往 B${x.trip.to}` : '回地面中';
  if (inTown(x)) return '地面';
  return `B${x.loc.f}`;
}
function view(c) {
  const out = {};
  const g = grp(c);
  if (g) {
    const L = lead(g);
    out.co = { id: g.id, lead: L ? L.name : '', me: String(g.lead) === String(c.id), with: !!(L && sameSpot(c, L)),
      mem: mems(g).map((x) => { const p = E.stats(x); return { id: E.pubId(x), n: x.name, lv: x.lv, tier: require('./fun').tier(x), hp: Math.max(0, Math.round(x.hp)), maxhp: p.maxhp, atb: Math.min(1, x.atb || 0), st: x.state, where: where(x), on: !!x.online, npc: npcN(x), lead: String(x.id) === String(g.lead), me: x === c, with: !!(L && sameSpot(x, L)) }; }),
      inv: Object.keys(g.inv).map((id) => (byId(id) || {}).name).filter(Boolean), max: HUMAN_MAX, total: TOTAL_MAX, bodies: bodies(g) };
  }
  const inv = [];
  for (const x of G.values()) if (x.inv[c.id]) { const L = lead(x); inv.push({ g: x.id, from: L ? L.name : '?', n: x.mem.length }); }
  if (inv.length) out.coInv = inv;
  // 合作紀錄（world.js 存在 c.wd.co）：總計＋最常一起的三個人
  const r = c.wd && c.wd.co;
  if (r && r.runs) out.coRec = { runs: r.runs, min: Math.round(r.secs / 60), kills: r.kills, big: r.big, top: Object.entries(r.with).sort((a, b) => b[1].secs - a[1].secs).slice(0, 3).map(([n, w]) => ({ n, min: Math.round(w.secs / 60), runs: w.runs })) };
  if (c._coList && Date.now() - c._coList < 60000) {
    out.coOnline = P().chars().filter((x) => x !== c && x.online && x.name).slice(0, 60).map((x) => ({ n: x.name, lv: x.lv, busy: !!grp(x), here: nearBy(c, x), at: where(x) }));
  }
  return out;
}
function init(c) {
  if (c && c.coop) { delete c.coop; log(c, 'sys', '伺服器重新啟動過，真人隊伍解散了（你留在原地繼續）。'); }
  if (c) { delete c._co; delete c._coList; if (Array.isArray(c.mons)) for (const m of c.mons) if (m && m.co) { m.co = 0; m.ag = null; m.dm = null; } }
}
const _reset = () => { G.clear(); };
module.exports = { syncK, echo, crew, peers, follower, flush, G, tk, begin, pre, post, endTick, others, humans, coOf, canSpawn, ready, target, tgName, top, aoeOf, kill, credit, command, npcCap, view, init, inInst, grp, leave, dissolve, units, _reset, HUMAN_MAX, TOTAL_MAX };
