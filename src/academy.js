'use strict';
// U4 學術交流祭（使用者 12-08）：學術國阿爾提納每兩週左右來歐拉麗辦一次，和切磋大會並列，但比的是知識和魔法。
// 三個攤位（在地面、各一次）：
//   學術答辯——二十題（十四題怪物、六題魔法），從地下城的怪物出題（你打過的怪優先），答完當場有學者講解；
//   魔法展示——照你會的魔法、熟練、魔攻打分數；
//   研究協力——捐出倉庫裡不同種類的素材各一個給學院研究。
// 獎勵只有知識和魔法（魔導書、稱號、名聲），不給能力值，不加快成長。
const H = require('./hooks');
const WD = require('./worlddata');
const D = require('./data');
const AD = require('./artsdata');
const X = () => require('./world')._api();

const AC = { every: 14, ann: 1, len: 2, first: 9, host: 'altena', minRel: -20, qN: 20, qMag: 6, qPt: 5, resMax: 10, resPt: 10,
  // 總分門檻 → 魔導書的裝幀
  prize: [[200, 'fine'], [110, 'plain']], top: 'ancient', title: '阿爾提納的客座講師', titleP: '學術交流祭的常客' };
const SCHOLARS = ['阿爾提納的見習魔導士 莉榭', '阿爾提納的講師 歐斯文', '阿爾提納的老教授 葛蘭維爾', '阿爾提納的研究生 米絲緹', '阿爾提納的大賢者的弟子 塞巴斯', '阿爾提納的魔物學者 布魯諾'];
const LINES = {
  ann: ['阿爾提納的學者團已經在路上了。明天起，公會前的廣場會搭起帳篷，辦學術交流祭。', '公會的公告欄貼了阿爾提納的邀請函：「學術交流祭，誠邀歐拉麗的冒險者共襄盛舉。」'],
  open: ['學術交流祭開始了！公會前的廣場搭滿了帳篷，戴眼鏡的學者們抱著書走來走去。', '廣場上的帳篷一頂接一頂——阿爾提納的學術交流祭開幕了。魔物學、魔法展示、研究協力，三個攤位前都排了人。'],
  close: ['學術交流祭結束了。學者們收起帳篷，說筆記又多寫了好幾本。', '阿爾提納的學者團回國了。廣場上只剩幾張被風吹走的講義。'],
  quizOk: ['「正確。」學者在本子上打了個圈。', '「答得好！」旁邊的學生跟著鼓掌。', '學者推了推眼鏡：「看來你是真的下去過。」'],
  quizNo: ['「可惜。」學者搖搖頭，翻開書給你看。', '旁邊的學生小聲說：「我也以為是那個……」', '「實戰和書本總是有點出入。」'],
};

function S() {
  const A = X(), w = A.W;
  if (!w.acad) w.acad = { st: 'idle', at: A.clock().day + AC.first, yr: 0, pc: {}, npc: [], hist: [] };
  return w.acad;
}
const relOf = (k) => { try { return require('./world')._nat.natW()[k].rel; } catch (e) { return 0; } };
const hostN = () => WD.NATIONS[AC.host].n;

// ---------------- 出題 ----------------
// 每隻怪最早出現在哪一層
let FIRST = null;
function firstFloor() {
  if (FIRST) return FIRST;
  FIRST = {};
  for (const f of Object.keys(D.FLOORS).map(Number).sort((a, b) => a - b)) for (const ar of D.FLOORS[f].areas || []) for (const k of ar.mons || []) if (FIRST[k] == null) FIRST[k] = f;
  return FIRST;
}
const ELK = Object.keys(AD.ELEM);
const elN = (e) => AD.ELEM[e] || e;
function shuffle(L, rnd) { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; }
function monNote(k) {
  const m = D.MON[k], f = firstFloor()[k];
  return `${m.n}：B${f} 起出現${m.weak ? `，怕${m.weak.map(elN).join('、')}` : ''}${m.resist ? `，抗${m.resist.map(elN).join('、')}` : ''}${m.tele ? `；會「${m.tele.n}」，然後${m.tele.verb}` : ''}。`;
}
// 一題：{ q, opts[3], a（正解的 index）, note（講解）}
function mkQ(kind, k, rnd) {
  const m = D.MON[k], F = firstFloor();
  if (kind === 'weak' || kind === 'resist') {
    const ok = m[kind][0], bad = shuffle(ELK.filter((e) => !(m.weak || []).includes(e) && !(m.resist || []).includes(e)), rnd).slice(0, 2);
    if (bad.length < 2) return null;
    const opts = shuffle([ok, ...bad], rnd);
    return { q: kind === 'weak' ? `「${m.n}」最怕哪一種屬性？` : `「${m.n}」不太吃哪一種屬性？`, opts: opts.map(elN), a: opts.indexOf(ok), note: monNote(k) };
  }
  if (kind === 'floor') {
    const f = F[k], cand = shuffle([f - 6, f - 3, f + 3, f + 5, f + 8].filter((x) => x >= 1 && x <= D.MAX_FLOOR), rnd).slice(0, 2);
    if (cand.length < 2) return null;
    const opts = shuffle([f, ...cand], rnd);
    return { q: `「${m.n}」最早會在哪一層出現？`, opts: opts.map((x) => `B${x}`), a: opts.indexOf(f), note: monNote(k) };
  }
  if (kind === 'tele') {
    const others = shuffle(Object.keys(F).filter((o) => o !== k && D.MON[o] && !D.MON[o].hidden && D.MON[o].n !== m.n), rnd).slice(0, 2);
    if (others.length < 2) return null;
    const opts = shuffle([k, ...others], rnd);
    return { q: `看到牠「${m.tele.n}」的時候要小心——說的是哪一隻？`, opts: opts.map((o) => D.MON[o].n), a: opts.indexOf(k), note: monNote(k) };
  }
  return null;
}
// 魔法題（使用者 12-08：「魔法的相關內容也可以」）：屬性、詠唱、類型
const SPT = { hit: '攻擊', aoe: '範圍攻擊', buff: '強化', heal: '治療', shield: '護盾', ench: '附魔', regen: '持續回復', debuff: '削弱', summon: '召喚' };
function spNote(k) { const S = AD.SPELLS[k]; return `「${S.n}」：${elN(S.el)}屬性的${SPT[S.t] || ''}魔法。詠唱「${S.chant}」${S.d}`; }
function mkSQ(kind, k, rnd) {
  const S = AD.SPELLS[k], others = (f) => shuffle(Object.keys(AD.SPELLS).filter((o) => o !== k && f(AD.SPELLS[o])), rnd);
  if (kind === 'el') { const bad = shuffle(ELK.filter((e) => e !== S.el), rnd).slice(0, 2); const opts = shuffle([S.el, ...bad], rnd); return { q: `魔法「${S.n}」是哪一種屬性？`, opts: opts.map(elN), a: opts.indexOf(S.el), note: spNote(k), sp: 1 }; }
  if (kind === 'chant') { const o = others((x) => x.chant && x.n !== S.n).slice(0, 2); if (o.length < 2) return null; const opts = shuffle([k, ...o], rnd); return { q: `「${S.chant}」——這是哪一個魔法的詠唱？`, opts: opts.map((x) => AD.SPELLS[x].n), a: opts.indexOf(k), note: spNote(k), sp: 1 }; }
  if (kind === 'type') { const bad = shuffle(Object.keys(SPT).filter((x) => x !== S.t), rnd).slice(0, 2); const opts = shuffle([S.t, ...bad], rnd); return { q: `魔法「${S.n}」是哪一類的魔法？`, opts: opts.map((x) => SPT[x]), a: opts.indexOf(S.t), note: spNote(k), sp: 1 }; }
  return null;
}
// 打過的怪優先（實戰的知識），不夠再從還沒見過的怪裡補；另外出幾題魔法（自己會的魔法優先）
function makeQuiz(c, rnd) {
  const nM = AC.qN - AC.qMag, out = monQuiz(c, rnd, nM), book = new Set((c.arts && c.arts.book) || []);
  const sp = [...shuffle(Object.keys(AD.SPELLS).filter((k) => book.has(k)), rnd), ...shuffle(Object.keys(AD.SPELLS).filter((k) => !book.has(k) && AD.SPELLS[k].grim), rnd), ...shuffle(Object.keys(AD.SPELLS).filter((k) => !book.has(k) && !AD.SPELLS[k].grim), rnd)];
  for (const k of sp) { if (out.length >= AC.qN) break; for (const kd of shuffle(['el', 'chant', 'type'], rnd)) { const q = mkSQ(kd, k, rnd); if (q) { out.push(q); break; } } }
  return shuffle(out, rnd);
}
function monQuiz(c, rnd, N) {
  const F = firstFloor(), book = c.book || {};
  const all = Object.keys(F).filter((k) => D.MON[k] && !D.MON[k].hidden && !D.MON[k].fixed);
  const seen = shuffle(all.filter((k) => book[k]), rnd), unseen = shuffle(all.filter((k) => !book[k]).sort((a, b) => F[a] - F[b]).slice(0, 30), rnd); // 沒見過的從淺層的怪出
  const out = [], used = new Set();
  for (const k of [...seen, ...unseen]) {
    if (out.length >= N) break;
    if (used.has(k)) continue;
    const m = D.MON[k], kinds = shuffle(['floor', m.weak && 'weak', m.resist && 'resist', m.tele && 'tele'].filter(Boolean), rnd);
    for (const kd of kinds) { const q = mkQ(kd, k, rnd); if (q) { out.push(q); used.add(k); break; } }
  }
  return out;
}

// ---------------- 攤位 ----------------
function me(c) { const sc = S(); sc.pc[c.id] = sc.pc[c.id] || { n: c.name, q: null, ans: [], demo: null, res: null }; sc.pc[c.id].n = c.name; return sc.pc[c.id]; }
const scoreOf = (p) => (p.ans || []).filter((x) => x && x.ok).length * AC.qPt + (p.demo ? p.demo.v : 0) + (p.res ? p.res.v : 0);
function canGo(c) {
  const sc = S();
  if (sc.st !== 'on') return '學術交流祭現在沒有在辦。';
  if (!c.loc || !c.loc.town || c.trip) return '帳篷搭在公會前的廣場，要在地面才能去。';
  return null;
}
function quiz(c, i, pick) {
  const e = canGo(c); if (e) return e;
  const A = X(), p = me(c);
  if (!p.q) p.q = makeQuiz(c, A.rnd);
  i = Number(i); pick = Number(pick);
  const Q = p.q[i]; if (!Q) return '沒有這一題。';
  if (p.ans[i]) return '這一題已經答過了。';
  if (!(pick >= 0 && pick < Q.opts.length)) return '要選一個答案。';
  const ok = pick === Q.a;
  p.ans[i] = { pick, ok };
  H.api.log(c, ok ? 'sys' : 'sys', `【學術交流祭】${Q.q}你答「${Q.opts[pick]}」。${A.pick(ok ? LINES.quizOk : LINES.quizNo)}${ok ? '' : `（正解是「${Q.opts[Q.a]}」）`}${Q.note}`);
  if (p.ans.filter(Boolean).length === p.q.length) H.api.log(c, 'sys', `【學術交流祭】學術答辯結束：答對 ${p.ans.filter((x) => x && x.ok).length}/${p.q.length} 題。`);
  bump(c); return null;
}
function demo(c) {
  const e = canGo(c); if (e) return e;
  const p = me(c); if (p.demo) return '你已經上台展示過了。';
  const Ar = require('./arts');
  const book = (c.arts && c.arts.book) || [], ranks = book.reduce((s, k) => s + (Ar.spRank(c, k) - 1), 0);
  const matk = H.api.stats(c).matk || 0;
  const a = Math.min(40, book.length * 10), b = Math.min(20, ranks * 4), m = Math.min(40, Math.round(16 * Math.log2(1 + matk / 10)));
  const v = a + b + m;
  p.demo = { v, n: book.length, ranks, matk: Math.round(matk) };
  const best = book.slice().sort((x, y) => Ar.spRank(c, y) - Ar.spRank(c, x))[0], S_ = best && AD.SPELLS[best];
  H.api.log(c, 'sys', `【學術交流祭】${S_ ? `你在學者們面前放了「${S_.n}」。` : '你不會魔法，只好在學者們面前演示了一下怎麼用身體擋魔法。'}${v >= 70 ? '台下一片驚呼，好幾個人站起來抄筆記。' : v >= 40 ? '學者們點點頭，在本子上記了幾行。' : '台下禮貌地鼓了鼓掌。'}（展示 ${v} 分）`);
  bump(c); return null;
}
function research(c) {
  const e = canGo(c); if (e) return e;
  const p = me(c); if (p.res) return '你已經捐過研究素材了。';
  const mats = c.mats || {};
  // 各種素材捐一個；挑存量最多的那幾種（捨不得的稀有素材通常沒幾個）
  // 蒼晶、金核（訂做用的稀有結晶）和祝福石這類東西不捐；只捐有兩個以上的素材
  const keep = (n) => D.RMAT[n] || /祝福石|魔劍|遺品/.test(n);
  const L = Object.entries(mats).filter(([n, q]) => q >= 2 && !keep(n)).sort((x, y) => y[1] - x[1]).slice(0, AC.resMax).map(([n]) => n);
  if (!L.length) return '倉庫裡沒有可以捐的素材（要有兩個以上的）。';
  for (const n of L) { mats[n]--; if (!mats[n]) delete mats[n]; }
  const v = L.length * AC.resPt;
  p.res = { v, L };
  H.api.log(c, 'sys', `【學術交流祭】你把${L.length} 種素材各一個交給了阿爾提納的研究員：${L.join('、')}。${L.length >= 8 ? '「這麼多種……！可以寫三篇論文了。」' : '研究員仔細地貼上了標籤。'}（研究協力 ${v} 分）`);
  c.invVer = (c.invVer || 0) + 1;
  bump(c); return null;
}
function bump(c) { const A = X(); A.wdOf(c).ver++; A.W.ver++; }

// ---------------- 日程 ----------------
function open(sc, day) {
  const A = X();
  sc.st = 'on'; sc.yr++; sc.end = day + AC.len; sc.pc = {}; sc.echo = 0; sc.echoDid = [];
  // 阿爾提納的學者＋歐拉麗的魔導士（等級高的家人）也來參加
  const mages = A.W.npcs.filter((n) => n.st !== 'dead' && n.st !== 'exp' && n.st !== 'abroad' && (n.wt === 'staff' || n.role === 'heal') && WD.FAMS[n.fam]).sort((a, b) => (b.lv || 1) - (a.lv || 1)).slice(0, 3);
  sc.npc = [...A.pick([SCHOLARS.slice(0, 3), SCHOLARS.slice(3)]).map((n, i) => ({ n, v: Math.round(120 + 40 * i + A.rnd() * 70) })),
    ...mages.map((n) => ({ n: `${n.n}（${A.famN(n.fam)}）`, v: Math.round(Math.min(280, 70 + 28 * (n.lv || 1) + A.rnd() * 60)) }))];
  A.addNews(`【世界】${A.pick(LINES.open)}`, 'nat', true);
  for (const c of A.chars()) if (A.wdOf(c).god) A.inbox(c, `【學術交流祭】${hostN()}的學者團到了。兩天之內，回到地面就能去公會前的廣場：學術答辯、魔法展示、研究協力，各一次。`, 'sys ev');
  for (const c of A.chars()) if (c.loc && c.loc.town) acFestMood(c);
}
// 開幕中回地面／開幕時在地面：給一句廣場氣氛（每屆一次）
function acFestMood(c) {
  const sc = S(); if (!sc || sc.st !== 'on') return;
  if (!c || !c.loc || !c.loc.town) return;
  if (c.acFestYr === sc.yr) return;
  c.acFestYr = sc.yr;
  H.api.log(c, 'sys', `【學術交流祭】公會前的廣場搭滿了帳篷。${hostN()}的學者們在門口排成一列，墨水和羊皮紙的味道混在一起。`);
}
// 落幕後第一次回地面：廣場一句餘韻（參加過／路過兩種；落幕後一天內）
function acFestEcho(c) {
  const sc = S(); if (!sc || !sc.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  const day = X().clock().day; if (day > (sc.echoDay || 0) + 1) return;
  if (c.acEchoYr === sc.echo) return;
  c.acEchoYr = sc.echo;
  const did = (sc.echoDid || []).includes(c.id);
  H.api.log(c, 'sys', did
    ? `【學術交流祭】廣場上的帳篷收了。幾個${hostN()}的學者還在跟公會的人握手告別——看到你時點了點頭。`
    : `【學術交流祭】公會前的帳篷拆了大半。地上還有幾張寫滿公式的紙，風一吹就飛走。`);
}
// 預告：有眷族的人 inbox；地城錯過的回地面再結一句（只敘事；開幕後改走開幕氣氛）
function acAnnNotify(sc, day) {
  const A = X();
  for (const c of A.chars()) {
    if (!A.wdOf(c).god) continue;
    A.inbox(c, `【學術交流祭】${hostN()}的學者團再 ${AC.ann} 天就到歐拉麗了。公會前的廣場會搭帳篷。`, 'sys ev');
    if (!(c.loc && c.loc.town)) c.acAnnEcho = { day, yr: (sc.yr || 0) + 1 };
  }
}
function acAnnEcho(c) {
  const e = c.acAnnEcho; if (!e || !c.loc || !c.loc.town) return;
  const day = X().clock().day;
  if (day > (e.day || 0) + 1) { c.acAnnEcho = null; return; }
  const sc = S();
  if (sc && sc.st === 'on') { c.acAnnEcho = null; return; } // 已開幕：改由 acFestMood 唸廣場
  c.acAnnEcho = null;
  H.api.log(c, 'sys', `【學術交流祭】公會門口貼了告示：「${hostN()}的學者團快到了。」有人已經在搬帳篷木架。`);
}
H.on('town', (c) => { acAnnEcho(c); acFestMood(c); acFestEcho(c); });

function close(sc, day) {
  const A = X(), Ar = require('./arts');
  const pcs = Object.entries(sc.pc).map(([id, p]) => ({ id, n: p.n, v: scoreOf(p), p })).filter((x) => x.p.demo || x.p.res || (x.p.ans || []).some(Boolean));
  const R = [...pcs.map((x) => ({ n: x.n, v: x.v, id: x.id })), ...sc.npc].sort((a, b) => b.v - a.v);
  const champ = R[0];
  for (const x of pcs) {
    const c = A.chars().find((o) => o.id === x.id); if (!c) continue;
    const pos = R.findIndex((r) => r.id === x.id) + 1, p = x.p;
    const lines = [`【學術交流祭】你的成績：答辯 ${(p.ans || []).filter((a) => a && a.ok).length * AC.qPt}・展示 ${p.demo ? p.demo.v : 0}・研究 ${p.res ? p.res.v : 0}，合計 ${x.v} 分，全場第 ${pos} 名（${R.length} 人）。`];
    let tier = pos === 1 ? AC.top : (AC.prize.find(([need]) => x.v >= need) || [])[1];
    if (tier) {
      const cat = A.pick(Object.keys(AD.BOOK_CAT));
      lines.push(pos === 1 ? `你拿下了第一！${hostN()}的學者把一本${AD.BOOK_TIER[tier].n}交到你手上：「學院的藏書，請你收下。」` : `學院送你一本${AD.BOOK_TIER[tier].n}當作謝禮。`);
      Ar._freeBook(c, cat, tier, '學術交流祭的謝禮');
    } else lines.push('學者們跟你握了手：「下次再來。」');
    if (pos === 1 && title(c, AC.title)) lines.push(`你得到了稱號「${AC.title}」。`);
    const d = A.wdOf(c); d.acN = (d.acN || 0) + 1; if (d.acN >= 3 && title(c, AC.titleP)) lines.push(`你得到了稱號「${AC.titleP}」。`);
    A.inbox(c, lines.join('\n'), tier ? 'loot ev' : 'sys ev');
  }
  // 參加的冒險者越多，阿爾提納對歐拉麗越有好感（最多 +3）
  try { const N = require('./world')._nat.natW()[AC.host]; if (N) N.rel += Math.min(3, pcs.length); } catch (e) { /* sim */ }
  A.addNews(`【世界】${A.pick(LINES.close)}${champ ? `第一名是${champ.n}（${champ.v} 分）。` : ''}`, 'nat', true);
  sc.hist = [...(sc.hist || []), { d: day, yr: sc.yr, top: R.slice(0, 5).map((r) => ({ n: r.n, v: r.v, pc: !!r.id })) }].slice(-3);
  sc.echo = sc.yr; sc.echoDay = day; sc.echoDid = pcs.map((x) => x.id);
  sc.st = 'idle'; sc.at = day + AC.every; sc.pc = {}; sc.npc = [];
  for (const c of A.chars()) if (c.loc && c.loc.town) acFestEcho(c);
}
const title = (c, t) => { const d = X().wdOf(c); d.acT = d.acT || []; if (d.acT.includes(t)) return false; d.acT.push(t); d.ver++; return true; };
function onDay(day) {
  const A = X(), sc = S();
  if (sc.st === 'idle' && day >= sc.at - AC.ann) {
    if (relOf(AC.host) <= AC.minRel) { sc.at = day + AC.every; A.addNews(`【世界】${hostN()}的學院今年不派學者團來了。聽說是跟公會鬧得不太愉快。`, 'nat'); return; }
    sc.st = 'ann'; A.addNews(`【世界】${A.pick(LINES.ann)}`, 'nat', true); acAnnNotify(sc, day);
  } else if (sc.st === 'ann' && day >= sc.at) open(sc, day);
  else if (sc.st === 'on' && day >= sc.end) close(sc, day);
  A.W.ver++;
}
H.on('worldDay', (day) => onDay(day));
H.on('command', (c, m) => (m.a === 'ac_quiz' ? quiz(c, m.i, m.pick) : m.a === 'ac_demo' ? demo(c) : m.a === 'ac_res' ? research(c) : undefined));

// ---------------- 畫面 ----------------
function view(c) {
  const A = X(), sc = S(), { day } = A.clock(), p = sc.st === 'on' ? sc.pc[c.id] : null;
  const v = { st: sc.st, n: hostN(), in: Math.max(0, sc.at - day), left: sc.st === 'on' ? Math.max(0, sc.end - day) : null, titles: (c.wd && c.wd.acT) || [],
    hist: (sc.hist || []).slice(-1)[0] || null, prize: AC.prize.map(([n, t]) => ({ n, b: AD.BOOK_TIER[t].n })), top: AD.BOOK_TIER[AC.top].n };
  if (sc.st === 'on') {
    v.me = p ? { q: p.q ? p.q.map((Q, i) => ({ q: Q.q, opts: Q.opts, ans: p.ans[i] ? { pick: p.ans[i].pick, ok: p.ans[i].ok, a: Q.a, note: Q.note } : null })) : null, demo: p.demo, res: p.res, tot: scoreOf(p) } : { q: null, demo: null, res: null, tot: 0 };
    v.mats = Object.entries(c.mats || {}).filter(([n, q]) => q >= 2 && !D.RMAT[n] && !/祝福石|魔劍|遺品/.test(n)).length;
    v.rank = [...Object.entries(sc.pc).map(([id, x]) => ({ n: x.n, v: scoreOf(x), me: id === c.id })).filter((x) => x.v > 0), ...sc.npc].sort((a, b) => b.v - a.v).slice(0, 8);
  }
  return v;
}
H.on('worldView', (c) => ({ acad: view(c) }));
// 答辯的題目要先出（第一次打開攤位時）
H.on('command', (c, m) => { if (m.a !== 'ac_open') return undefined; const e = canGo(c); if (e) return e; const p = me(c); if (!p.q) p.q = makeQuiz(c, X().rnd); bump(c); return null; });
const lightOf = () => { const sc = S(); return sc.st === 'on' ? { left: Math.max(0, sc.end - X().clock().day) } : null; };

module.exports = { AC, S, makeQuiz, mkQ, mkSQ, firstFloor, quiz, demo, research, onDay, view, lightOf, scoreOf, _close: close, _open: open, acFestMood, acFestEcho, acAnnNotify, acAnnEcho };
