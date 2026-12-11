'use strict';
// 學區（使用者 12-08 點子）第一段：公會出資的海上學園，每 30 個世界日停靠歐拉麗一次（停 7 天）。
// 學生 Lv.1–2、各有潛力；每天挑一個眷族去參訪。玩家可以接待（帶看本部、示範戰鬥、送禮），
// 好感夠的學生，船開走時會來你的眷族應徵（畢業生的潛力讓他們練得比一般新人快）。其他人有的會加入別的眷族。
// 學生不影響玩家本身的成長。
const H = require('./hooks');
const WD = require('./worlddata');
const X = () => require('./world')._api();

const SCH = { every: 30, stay: 7, ann: 2, n: 12, need: 40, applyDays: 20, npcJoin: .35, first: 3, ret: 6 };
const POT = {
  early: { n: '早熟', k: 1.2, d: '一開始就學得很快。' },
  late: { n: '大器晚成', k: 1.35, d: '起步慢，但越練越強。' },
  genius: { n: '天才', k: 1.5, d: '老師們私下說，十年才出一個。' },
  steady: { n: '努力家', k: 1.25, d: '每天最早到訓練場、最晚離開。' },
  keen: { n: '好奇心旺盛', k: 1.2, d: '什麼都想問、什麼都想試。' },
};
const POT_W = { early: 26, late: 22, genius: 6, steady: 26, keen: 20 };
// 接待：tour 帶看本部（只有今天來參訪你家的學生）、demo 示範戰鬥（等級要比學生高）、gift 送點東西（₣3000×Lv）
const HOST = {
  tour: { n: '帶看本部', aff: 12 },
  demo: { n: '示範戰鬥', aff: 8 },
  gift: { n: '請吃飯、送小東西', aff: 10, cost: 3000 },
};
const LINES = {
  ann: ['港口的瞭望台傳來消息：學區的船再兩天就會靠岸。', '公會開始在港口搭臨時的棧橋——學區的船快到了。'],
  dock: ['學區的大船靠岸了！穿著制服的學生們在港口排隊下船，好奇地看著巴別塔。', '一艘比城牆還高的船停在港口。學區回來了，大街上到處是穿制服的學生。'],
  visit: ['{s} 帶著筆記本來{fam}參訪，眼睛一直盯著訓練場。', '{s} 在{fam}的本部門口鞠了一個很深的躬：「今天請多指教！」', '學區的 {s} 來{fam}參觀，問了一大堆問題。'],
  leave: ['學區的船起錨了。港口擠滿了來送行的人，學生們在甲板上用力揮手。', '汽笛聲響遍整個歐拉麗——學區的船開走了。下一次，大概是一個月後。'],
};
const wtN = (wt) => (WD.WEAPN[wt] || wt);
function S() { const A = X(), w = A.W; if (!w.sch) w.sch = { st: 'idle', at: null, yr: 0, stu: [], hist: [] }; if (w.sch.at == null) w.sch.at = A.clock().day + SCH.first; return w.sch; }
function pickW(o) { const A = X(); let r = A.rnd() * Object.values(o).reduce((a, b) => a + b, 0); for (const [k, v] of Object.entries(o)) { r -= v; if (r <= 0) return k; } return Object.keys(o)[0]; }

function newStudent() {
  const A = X(), a = A.makeApplicant('hestia'), pot = pickW(POT_W);
  return { id: 's' + a.id, n: a.n, lv: A.rnd() < .3 ? 2 : 1, wt: a.wt, pers: a.pers, role: a.role, pot, aff: {}, host: {}, vis: null, gone: null };
}
// 參訪：大眷族、名氣大的眷族比較受歡迎；有真人在的眷族多一點機會（讓玩家遇得到）
function visitDay(sc, day) {
  const A = X(), fams = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && !WD.FAMS[k].hidden);
  const w = Object.fromEntries(fams.map((k) => { const s = A.famState(k); return [k, 1 + Math.min(4, ((s && s.pts) || 0) / 300) + (A.pcMembers(k).length ? 3 : 0)]; }));
  // 每個學生的台詞進紀錄；信箱一天只放一封（信箱只留 20 封，不讓參訪擠掉別的信）
  const got = new Map();
  for (const s of sc.stu) {
    s.vis = pickW(w);
    for (const c of A.pcMembers(s.vis)) {
      H.api.log(c, 'sys ev', `【學區】${A.fill(A.pick(LINES.visit), { s: s.n, fam: A.famN(s.vis) })}（${POT[s.pot].n}・Lv.${s.lv}・${wtN(s.wt)}）`);
      if (!got.has(c)) got.set(c, []); got.get(c).push(s);
    }
  }
  for (const [c, L] of got) {
    const d = A.wdOf(c); d.inbox.push({ d: day, s: `【學區】今天來${A.famN(L[0].vis)}參訪的學生：${L.map((s) => `${s.n}（${POT[s.pot].n}・Lv.${s.lv}・${wtN(s.wt)}）`).join('、')}。` });
    if (d.inbox.length > 20) d.inbox.shift(); d.ver++;
  }
  sc.visDay = day;
}
function dock(sc, day) {
  const A = X();
  sc.st = 'dock'; sc.yr++; sc.end = day + SCH.stay; sc.echo = 0;
  sc.stu = (sc.ret || []).slice(0, SCH.ret); sc.ret = [];
  if (sc.stu.length) A.addNews(`【學區】上次的學生也回來了：${sc.stu.map((s) => s.n).join('、')}——個子都長高了。`, 'w');
  for (let i = 0; i < SCH.n * 3 && sc.stu.length < SCH.n; i++) { const x = newStudent(); if (!sc.stu.some((y) => y.n === x.n)) sc.stu.push(x); } // 同一船不要撞名
  A.addNews(`【學區】${A.pick(LINES.dock)}這次停 ${SCH.stay} 天。`, 'w', true);
  schDockNotify(sc);
  visitDay(sc, day);
}
function leave(sc, day) {
  const A = X(), W = A.W, out = [];
  for (const c of A.chars()) if (c.intern) endIntern(c, 'leave');
  for (const s of sc.stu) {
    // 好感最高的玩家（要過門檻、而且有眷族）
    const best = Object.entries(s.aff).sort((x, y) => y[1] - x[1]).map(([id, v]) => ({ c: A.chars().find((o) => o.id === id), v })).find((x) => x.c && x.v >= SCH.need && A.wdOf(x.c).god);
    if (best) {
      const g = A.wdOf(best.c).god, F = A.famState(g);
      const G = require('./world')._npcGear;
      const app = { id: 'r' + (++W.seq), n: s.n, lv: s.lv, wt: s.wt, pers: s.pers, role: s.role, style: WD.STYLE_ROOKIE[s.wt],
        exc: G.rollNpcExc(s.lv, 'recruit'), gq: G.rollNpcGearQ(s.lv, 'recruit', 'sch' + W.seq), scoutCh: 'recruit',
        intro: `學區的時候受您照顧了。${s.learn ? `實習的時候看您用${wtN(s.learn)}，我偷偷練了很久。` : ''}我畢業了——請讓我加入${A.famN(g)}！`, until: W.sec + A.DAY * SCH.applyDays, sch: sc.yr, pot: s.pot, potN: POT[s.pot].n, potK: POT[s.pot].k };
      F.apps.push(app); F.apps = F.apps.slice(-12);
      A.inbox(best.c, `【學區】${s.n}（${POT[s.pot].n}）在船開走之前跑來找你：「我想加入${A.famN(g)}。」手裡緊緊抓著一封寫了好幾遍的自薦信。`, 'loot ev');
      s.gone = g; out.push(`${s.n}→${A.famN(g)}（應徵）`);
    } else if (A.rnd() < SCH.npcJoin) {
      const fams = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && !WD.FAMS[k].hidden && !A.pcMembers(k).length);
      const k = A.pick(fams); if (!k) continue;
      const G = require('./world')._npcGear;
      const n = A.mkNpc([s.id.slice(1), s.n, k, s.lv, s.wt, s.pers, WD.STYLE_ROOKIE[s.wt], '學區畢業的新人。', null, null]);
      n.exc = G.rollNpcExc(s.lv, 'recruit'); n.gq = G.rollNpcGearQ(s.lv, 'recruit', n.id);
      n.born = day; n.role = s.role; n.job = 'dun'; n.sch = sc.yr; n.pot = s.pot; n.potK = POT[s.pot].k;
      W.npcs.push(n); W.stat.rookies++;
      s.gone = k; out.push(`${s.n}→${A.famN(k)}`);
      A.addNews(`學區的 ${s.n}（${POT[s.pot].n}）留在歐拉麗，加入了${A.famN(k)}。`, 'rookie');
    }
  }
  for (const c of A.chars()) { const d = A.wdOf(c); if (d.schYr === sc.yr && (d.schHostN || 0) >= FEST.hostN && title(c, FEST.title)) A.inbox(c, `【學區】學生們在甲板上朝你喊：「下次也要來喔！」——你得到稱號「${FEST.title}」。`, 'loot ev'); }
  sc.ret = require('./squad').shuf(sc.stu.filter((s) => !s.gone), A.rnd).slice(0, SCH.ret).map((s) => ({ ...s, lv: Math.min(3, s.lv + 1), host: {}, int: {}, vis: null, back: (s.back || 0) + 1 }));
  A.addNews(`【學區】${A.pick(LINES.leave)}`, 'w', true);
  sc.hist = [...(sc.hist || []), { yr: sc.yr, d: day, stu: sc.stu.map((s) => ({ n: s.n, lv: s.lv, pot: s.pot, gone: s.gone ? A.famN(s.gone) : null })) }].slice(-5);
  sc.echo = sc.yr; sc.echoDay = day;
  sc.st = 'idle'; sc.at = day + SCH.every; sc.stu = []; sc.end = null; sc.fest = false;
  schLeaveNotify(sc);
  for (const c of A.chars()) if (c.loc && c.loc.town) schLeaveEcho(c);
  return out;
}
// 學區開船：有眷族的人 inbox；地面當場／地城錯過回地面再走 schLeaveEcho（只敘事；應徵／稱號照舊）
function schLeaveNotify(sc) {
  const A = X();
  for (const c of A.chars()) {
    if (!A.wdOf(c).god) continue;
    A.inbox(c, '【學區】學區的船起錨了。港口擠滿了送行的人——下一次大概是一個月後。', 'sys ev');
  }
}
// 開船後第一次回地面：港口一句餘韻（接待過／路過；一天內）
function schLeaveEcho(c) {
  const sc = S(); if (!sc || !sc.echo) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (X().clock().day > (sc.echoDay || 0) + 1) return;
  if (c.schEchoYr === sc.echo) return;
  c.schEchoYr = sc.echo;
  const d = X().wdOf(c), did = d.schYr === sc.echo && (d.schHostN || 0) > 0;
  H.api.log(c, 'sys', did
    ? '【學區】港口還留著送行的紙屑。有學生在甲板上朝這邊揮手，直到船拐過防波堤。'
    : '【學區】港口空了一截。纜繩還散在碼頭上，汽笛聲剛遠去。');
}
function onDay(day) {
  const A = X(), sc = S();
  if (sc.st === 'idle' && day >= sc.at - SCH.ann) {
    sc.st = 'ann'; A.addNews(`【學區】${A.pick(LINES.ann)}`, 'w', true);
    for (const c of A.chars()) if (A.wdOf(c).god) A.inbox(c, '【學區】學區的船再兩天就靠岸了。港口的商人已經開始搬貨，學生們會到各個眷族參訪。', 'sys ev');
  }
  if (sc.st === 'ann' && day >= sc.at) dock(sc, day);
  else if (sc.st === 'dock') {
    if (day >= sc.end) leave(sc, day);
    else { visitDay(sc, day); if (day >= sc.end - 1 && !sc.fest) {
      sc.fest = true; A.addNews('【學區祭】學區停靠的最後一天，港口辦起了學區祭！攤販、展示、學生的成果發表——整條港邊大街都是人。', 'w', true);
      schFestNotify(sc);
    } }
  }
  A.W.ver++;
}
H.on('worldDay', (day) => onDay(day));
// 學區靠岸：有眷族的人 inbox；地面當場氣氛；地城錯過的回地面再走 schDockMood（只敘事；接待／點數照舊）
function schDockNotify(sc) {
  const A = X();
  for (const c of A.chars()) {
    if (!A.wdOf(c).god) continue;
    A.inbox(c, `【學區】學區的船靠岸了！學生們在港口下船，會到各個眷族參訪——這次停 ${SCH.stay} 天。`, 'sys ev');
    if (c.loc && c.loc.town) schDockMood(c);
  }
}
// 靠岸期間第一次回地面／靠岸時在地面：港口一句（每屆一次）
function schDockMood(c) {
  const sc = S(); if (!sc || sc.st !== 'dock') return;
  if (!c || !c.loc || !c.loc.town) return;
  if (c.schDockYr === sc.yr) return;
  c.schDockYr = sc.yr;
  H.api.log(c, 'sys', '【學區】港口的纜繩還在晃。制服袖子捲起的學生們拖著行李往大街走，有人抬頭盯著巴別塔看了很久。');
}
// 學區祭開幕：有眷族的人 inbox；地面當場氣氛；地城錯過的回地面再走 schFestMood（只敘事；點數／胸針照舊）
function schFestNotify(sc) {
  const A = X();
  for (const c of A.chars()) {
    if (!A.wdOf(c).god) continue;
    A.inbox(c, '【學區祭】港口辦起了學區祭！攤販、展示、學生的成果發表——整條港邊大街都是人。', 'sys ev');
    if (c.loc && c.loc.town) schFestMood(c);
  }
}
// 學區祭進行中回地面／祭開始時在地面：給一句氣氛（每屆一次）
function schFestMood(c) {
  const sc = S(); if (!sc || sc.st !== 'dock' || !sc.fest) return;
  if (!c || !c.loc || !c.loc.town) return;
  if (c.schFestYr === sc.yr) return;
  c.schFestYr = sc.yr;
  H.api.log(c, 'sys', '【學區祭】港邊攤販的燈從船舷一路掛到大街。學生們把制服袖子捲起來，在烤串攤和展示牌之間穿梭。');
}
H.on('town', (c) => { schDockMood(c); schFestMood(c); schLeaveEcho(c); });

function host(c, id, k) {
  const A = X(), sc = S(), { day } = A.clock();
  if (sc.st !== 'dock') return '學區的船不在港口。';
  if (!c.loc || !c.loc.town) return '要在地面才能接待。';
  const g = A.wdOf(c).god; if (!g) return '要先加入眷族。';
  const s = sc.stu.find((x) => x.id === id); const T = HOST[k];
  if (!s || !T) return '找不到這個學生。';
  if (s.host[c.id] === day) return '今天已經陪過這個學生了。';
  if (k === 'tour' && s.vis !== g) return `${s.n} 今天不是來你們家參訪的。`;
  if (k === 'demo' && (c.lv || 1) <= s.lv) return '等級要比學生高才能示範。';
  const cost = T.cost ? T.cost * s.lv : 0;
  if (cost && c.money < cost) return '法利不夠。';
  c.money -= cost;
  const add = T.aff + (k === 'demo' && c.wt === s.wt ? 4 : 0);
  s.aff[c.id] = Math.min(100, (s.aff[c.id] || 0) + add); s.host[c.id] = day;
  { const d = A.wdOf(c); if (d.schYr !== sc.yr) { d.schYr = sc.yr; d.schHostN = 0; } d.schHostN++; }
  const L = {
    tour: `你帶 ${s.n} 看了${A.famN(g)}的本部。${s.n} 在訓練場前面站了很久。`,
    demo: `你在 ${s.n} 面前示範了一套${wtN(c.wt)}的動作。${c.wt === s.wt ? `${s.n} 用的也是${wtN(s.wt)}，看得眼睛發亮。` : `${s.n} 拼命做筆記。`}`,
    gift: `你請 ${s.n} 吃了一頓飯，又送了一點小東西（₣${A.fmt(cost)}）。「這……可以收嗎？」`,
  }[k];
  H.api.log(c, 'sys', `【學區】${L}${s.aff[c.id] >= SCH.need && s.aff[c.id] - add < SCH.need ? `${s.n} 好像很喜歡你們家。` : ''}`);
  A.W.ver++; A.wdOf(c).ver++;
  return null;
}
H.on('command', (c, m) => (m.a === 'sch_host' ? host(c, String(m.id), String(m.k)) : m.a === 'sch_intern' ? (String(m.id) === 'all' ? internAll(c) : intern(c, String(m.id))) : m.a === 'sch_mock' ? mock(c) : undefined));

// ---------------- 學區二：實習、模擬戰 ----------------
// 實習：帶一個學生下地城（Lv.1 的到 B5、Lv.2 的到 B7）。學生跟在後面看你打；回到地面時照打倒的數量評分。
// 走到學生不能去的樓層，學生會自己折返（實習中斷、好感下降）；你倒下的話學生也受了傷，被老師約談（好感、公會評價下降）。
// 模擬戰：三個學生組隊挑戰你（練習用，不影響成長），一天一次。學區點數之後拿來上老師的課。
const INT = { cap: { 1: 5, 2: 7, 3: 9 }, grade: [[150, 'S', 20, 5], [80, 'A', 15, 3], [30, 'B', 10, 2], [0, 'C', 4, 1]], turnBack: 10, faintAff: 15, faintGuild: 3 };
// 實習途中學生的反應（照打倒的數量，每個門檻只說一次）
const INT_TALK = {
  5: ' 躲在你背後，抱著筆記本一直寫。',
  15: ' 小聲地說：「原來要先看腳步……」',
  30: ' 已經不怕了，開始幫你注意後面有沒有怪物。',
  55: ' 撿起掉在地上的魔石，擦乾淨才收進袋子裡。',
  80: ' 看你的眼神完全變了：「回去一定要跟同學講。」',
  120: ' 的筆記本已經寫到最後一頁，開始寫在手臂上。',
  150: ' 喘著氣跟上來：「這、這就是冒險者的日常嗎……」',
};
const INT_BYE = { S: '「我……我以後也想變成這樣的冒險者！」', A: '「今天真的學到好多！」', B: '「謝謝你帶我下去。」', C: '「下次可以再帶我去嗎？」' };
const INT_TITLE = [[3, '帶過實習生的人'], [10, '學區的實習老師']];
const MOCK = { n: 3, winAff: 5, loseAff: 8, winP: 2, loseP: 1 };
const capOf = (s) => INT.cap[s.lv] || 5;
const sp = (c, v) => { const d = X().wdOf(c); d.schP = (d.schP || 0) + v; d.ver++; };
// 使用者 12-08：只有今天來參訪你家的學生能帶；出發前（人還在地面）可以一個一個加進來，也可以一次全帶。
const sidsOf = (I) => I.sids || [I.sid];
function busyIds(c) { return new Set(X().chars().filter((o) => o !== c && o.intern).flatMap((o) => sidsOf(o.intern))); }
function canTake(c, s, day, busy) {
  const g = X().wdOf(c).god;
  if (s.gone) return '這個學生已經不在學區了。';
  if (!g || s.vis !== g) return `${s.n} 今天不是來你們家參訪的。`;
  if (c.intern && sidsOf(c.intern).includes(s.id)) return `${s.n} 已經在你的隊上了。`;
  if ((s.int || {})[c.id] === day) return `${s.n} 今天已經跟你實習過了。`;
  if (busy.has(s.id)) return `${s.n} 正跟著別人實習。`;
  return null;
}
function takeable(c) { const A = X(), sc = S(), { day } = A.clock(), busy = busyIds(c); return sc.stu.filter((s) => !canTake(c, s, day, busy)); }
function addStu(c, L) {
  const A = X(), { day } = A.clock();
  for (const s of L) (s.int = s.int || {})[c.id] = day;
  const sc = S(), I = c.intern || { sids: [], kills: 0, d: day };
  I.sids = [...sidsOf(I).filter(Boolean), ...L.map((s) => s.id)]; I.sid = I.sids[0];
  const all = I.sids.map((id) => sc.stu.find((x) => x.id === id)).filter(Boolean);
  I.cap = Math.min(...all.map(capOf)); I.n = all.length > 1 ? `${all[0].n}等 ${all.length} 人` : all[0].n;
  const first = !c.intern; c.intern = I;
  H.api.log(c, 'sys', L.length > 1 ? `【學區】${L.map((s) => s.n).join('、')}——${L.length} 個學生背著背包排成一列：「今天請多指教！」（實習：B${I.cap} 以內）`
    : first ? `【學區】${L[0].n} 背著比自己還大的背包跑過來：「今天請多指教！」（實習：B${I.cap} 以內）` : `【學區】${L[0].n} 也跑過來排進隊伍裡：「我也要去！」（現在 ${all.length} 人・B${I.cap} 以內）`);
  A.W.ver++; A.wdOf(c).ver++; return null;
}
function precheck(c) {
  const A = X(), sc = S();
  if (sc.st !== 'dock') return '學區的船不在港口。';
  if (!c.loc || !c.loc.town || c.trip) return '要在地面才能帶學生。';
  if (!A.wdOf(c).god) return '要先加入眷族。';
  return null;
}
function intern(c, id) {
  const e = precheck(c); if (e) return e;
  const A = X(), sc = S(), { day } = A.clock();
  const s = sc.stu.find((x) => x.id === id); if (!s) return '找不到這個學生。';
  const why = canTake(c, s, day, busyIds(c)); if (why) return why;
  return addStu(c, [s]);
}
function internAll(c) {
  const e = precheck(c); if (e) return e;
  const L = takeable(c);
  if (!L.length) return c.intern ? '今天來你家參訪的學生都已經在隊上了。' : '今天沒有來你家參訪、還能帶的學生。';
  return addStu(c, L);
}
function endIntern(c, why) {
  const A = X(), sc = S(), I = c.intern; if (!I) return; c.intern = null;
  const L = sidsOf(I).map((id) => sc.stu.find((x) => x.id === id)).filter(Boolean), s = L[0];
  const add = (v) => { for (const y of L) y.aff[c.id] = Math.max(0, Math.min(100, (y.aff[c.id] || 0) + v)); };
  if (why === 'faint') {
    add(-INT.faintAff); A.addGuild(c, -INT.faintGuild);
    A.inbox(c, `【學區】實習中你倒下了，${I.n} 也受了傷，被抬回船上。學區的老師把你叫去談了很久。`, 'danger ev');
  } else if (why === 'deep') {
    add(-INT.turnBack);
    if (c.party && c.party.mem) c.party.mem = c.party.mem.filter((a) => !a.stu);
    H.api.log(c, 'danger', `【學區】${I.n} 在 B${I.cap} 的樓梯口停下來：「老師說不可以再往下……」學生自己折返了。（實習中斷）`);
  } else if (why === 'leave') {
    H.api.log(c, 'sys', `【學區】船要開了，${I.n} 匆匆跑回港口。`);
  } else {
    const G = INT.grade.find(([n]) => I.kills >= n);
    const pts = Math.round(G[3] * (1 + .5 * Math.max(0, L.length - 1)));
    add(G[2]); sp(c, pts); for (const y of L) y.learn = c.wt;
    const own = (I.own || []).filter((a) => a.k > 0).sort((x, y) => y.k - x.k);
    // 主日誌一句（inbox 另有明細；獎勵不變）
    H.api.log(c, 'sys', `【學區】實習結束。${I.n} 跟你道了別：「評分 ${G[1]}……謝謝前輩。」（打倒 ${I.kills} 隻・學區點數 +${pts}${(I.hurt || []).length ? `・${I.hurt.length} 人受傷` : ''}）`);
    A.inbox(c, `【學區】實習結束。${I.n} 跟著你打倒了 ${I.kills} 隻${own.length ? `（自己出手打倒的：${own.map((a) => `${a.n} ${a.k}`).join('、')}）` : ''}${(I.hurt || []).length ? `，${I.hurt.length} 人受了傷` : ''}，評分 ${G[1]}。學區點數 +${pts}。${INT_BYE[G[1]]}`, 'loot ev');
    // 平安結算的實習累積稱號（倒下／折返／開船不算）
    const d = A.wdOf(c); d.schIntN = (d.schIntN || 0) + 1;
    for (const [n, tn] of INT_TITLE) if (d.schIntN === n && title(c, tn)) {
      H.api.log(c, 'feat', `學區的老師在名簿上畫了一個圈：「你已經平安帶完 ${n} 趟實習了。」——你得到稱號「${tn}」。`);
      A.inbox(c, `【學區】你得到稱號「${tn}」。`, 'loot ev');
    }
  }
  A.W.ver++;
}
// 實習生跟在隊伍裡一起打（party.js 出發時編進來）：看得到血條、會出手、會挨打
H.on('partyExtra', (c) => {
  const I = c.intern; if (!I) return undefined;
  const sc = S(), RO = require('./world')._pexp.rosterOf;
  return sidsOf(I).map((id) => sc.stu.find((x) => x.id === id)).filter(Boolean)
    .map((s) => ({ ...RO({ id: s.id, n: s.n, lv: s.lv, wt: s.wt, pers: s.pers, role: s.role, fam: 'school', exc: 0 }, 'school'), fam: '學區', line: '「今天請多指教！」' }));
});
// 學生自己打倒的數量（隊伍在回地面時會先解散，先記下來）
H.on('combatTick', (c) => { const I = c.intern; if (!I || !c.party) return; const L = c.party.mem.filter((a) => a.stu); if (L.length) I.own = L.map((a) => ({ n: a.n, k: a.kills || 0 })); });
// 實習生被打倒：老師的規定是馬上退到安全的地方（好感 −5），隊伍裡顯示「倒下」
H.on('stuDown', (c, a, by) => {
  const I = c.intern, sc = S(), s = sc.stu.find((x) => x.id === a.id); if (!I || !s) return;
  (I.hurt = I.hurt || []).includes(s.id) || I.hurt.push(s.id);
  s.aff[c.id] = Math.max(0, (s.aff[c.id] || 0) - 5);
  H.api.log(c, 'danger', `【學區】${s.n} 被${by}打倒了！你把${s.n}拖到牆邊——「對、對不起……」（${s.n}這趟不能再打了）`);
});
H.on('kill', (c) => {
  const I = c.intern; if (!I || !c.loc || c.loc.town) return;
  if (c.loc.f > I.cap) return endIntern(c, 'deep');
  I.kills++;
  const L = INT_TALK[I.kills]; if (L) H.api.log(c, 'sys', `【學區】${I.n}${L}`);
});
H.on('faint', (c) => { if (c.intern) endIntern(c, 'faint'); });
H.on('town', (c, fainted) => { if (c.intern) endIntern(c, fainted ? 'faint' : 'ok'); });
function mock(c) {
  const A = X(), sc = S(), { day } = A.clock(), d = A.wdOf(c);
  if (sc.st !== 'dock') return '學區的船不在港口。';
  if (!c.loc || !c.loc.town) return '要在地面才能比。';
  if (!d.god) return '要先加入眷族。';
  if (d.schMock === day) return '今天已經比過了。';
  const L = require('./squad').shuf([...sc.stu], A.rnd).slice(0, MOCK.n); // 均勻洗牌 if (!L.length) return '沒有學生。';
  const avg = L.reduce((a, s) => a + s.lv, 0) / L.length, p = A.clamp(.55 + .15 * ((c.lv || 1) - avg), .2, .95), win = A.rnd() < p;
  for (const s of L) s.aff[c.id] = Math.min(100, (s.aff[c.id] || 0) + (win ? MOCK.winAff : MOCK.loseAff));
  sp(c, win ? MOCK.winP : MOCK.loseP); d.schMock = day;
  const ns = L.map((s) => s.n).join('、');
  H.api.log(c, win ? 'loot' : 'sys', win ? `【學區・模擬戰】${ns} 三個人一起衝上來——你一一擋下，最後一個人的木劍被你挑飛了。學生們坐在地上喘氣，卻笑得很開心。（學區點數 +${MOCK.winP}）`
    : `【學區・模擬戰】${ns} 配合得出奇地好，你被逼到場邊，裁判舉旗——學生們贏了！他們抱在一起尖叫。（學區點數 +${MOCK.loseP}）`);
  A.W.ver++; return null;
}

// 實習的狀況（行動頁即時顯示）：現在的評分、離下一個評分還差幾隻
function internView(c) {
  const I = c.intern; if (!I) return null;
  const G = INT.grade.find(([n]) => I.kills >= n), i = INT.grade.indexOf(G), N = i > 0 ? INT.grade[i - 1] : null;
  return { n: I.n, k: sidsOf(I).length, hurt: (I.hurt || []).length, cap: I.cap, kills: I.kills, g: G[1], next: N ? { g: N[1], left: N[0] - I.kills } : null };
}
H.on('worldView', (c) => {
  const A = X(), sc = S(), { day } = A.clock(), g = c.wd && c.wd.god;
  const v = { st: sc.st, in: sc.at != null ? Math.max(0, sc.at - day) : null, left: sc.end ? Math.max(0, sc.end - day) : null, yr: sc.yr, need: SCH.need, every: SCH.every, stay: SCH.stay,
    host: Object.fromEntries(Object.entries(HOST).map(([k, T]) => [k, { n: T.n, aff: T.aff, cost: T.cost || 0 }])),
    stu: sc.stu.map((s) => ({ id: s.id, n: s.n, lv: s.lv, wt: wtN(s.wt), pers: (WD.PERS[s.pers] || {}).n || '', pot: POT[s.pot].n, potD: POT[s.pot].d, aff: Math.round(s.aff[c.id] || 0),
      vis: s.vis ? A.famN(s.vis) : '', mine: !!g && s.vis === g, done: s.host[c.id] === day, same: c.wt === s.wt, back: s.back || 0, cap: capOf(s), inMine: !!(c.intern && sidsOf(c.intern).includes(s.id)), canInt: !canTake(c, s, day, busyIds(c)), intDone: (s.int || {})[c.id] === day, intBusy: A.chars().some((o) => o !== c && o.intern && sidsOf(o.intern).includes(s.id)) }))
      // 今天來你家的排前面，再來是還沒陪過的、好感高的
      .sort((a, b) => (b.mine - a.mine) || (a.done - b.done) || (b.aff - a.aff)),
    hist: (sc.hist || []).slice(-1)[0] || null,
    intern: internView(c), wantN: c.loc && c.loc.town ? takeable(c).length : 0, visN: g ? sc.stu.filter((s) => !s.gone && s.vis === g).length : 0, pts: (c.wd && c.wd.schP) || 0, mockDone: !!(c.wd && c.wd.schMock === day),
    teach: Object.entries(TEACH).map(([k, T]) => ({ k, n: T.n, who: T.who, d: T.d, p: T.p, m: T.m })), buff: c.schBuff && c.schBuff.until > Date.now() ? { n: TEACH[c.schBuff.k].n, min: Math.ceil((c.schBuff.until - Date.now()) / 60000) } : null,
    reset: !!(c.wd && c.wd.schReset), vet: { n: VET.n, d: VET.d, p: VET.p, done: !!(c.wd && c.wd.schVet === day), title: VET.title },
    fest: !!sc.fest, pin: { n: FEST.pin.n, p: FEST.pin.p, got: !!(c.wd && c.wd.schPin === sc.yr) },
    show: { got: !!(c.wd && c.wd.schShow === sc.yr), title: FEST.showTitle }, titles: (c.wd && c.wd.schT) || [] };
  return { sch: v };
});

// ---------------- 學區三：老師、學區祭、下次回來 ----------------
// 老師的課：付學區點數或法利。加成只給不影響成長的東西（移動、藥水、賣價），或流派重置打折。
const TEACH = {
  maze: { n: '迷宮學', who: '公會派來的老教官', d: '移動 +20%、藥水回復 +15%（現實 1 小時）', p: 3, m: 20000, s: { travel: .2, potionHeal: .15 } },
  trade: { n: '商學', who: '戴單片眼鏡的商會顧問', d: '賣價 +8%（現實 1 小時）', p: 3, m: 25000, s: { val: .08 } },
  style: { n: '流派理論', who: '寫了三本流派論的學者', d: '下一次流派重置（全部或退一點）半價', p: 4, m: 30000 },
};
const VET = { n: '「鐵壁」葛倫', lv: 5, p: 5, title: '學區教官認可', d: '退役的 Lv.5 老兵。實戰指導課只收打得過他三招的人。' };
const FEST = { pin: { n: '學區祭紀念胸針', p: 6, fixed: { hp: 10, val: .05 } }, hostN: 3, title: '學區祭的常客', showTitle: '聽過發表的人' };
const BUFF_H = 1;
const title = (c, t) => { const d = X().wdOf(c); d.schT = d.schT || []; if (d.schT.includes(t)) return false; d.schT.push(t); d.ver++; return true; };
function pay(c, T, how) {
  const d = X().wdOf(c);
  if (how === 'p') { if ((d.schP || 0) < T.p) return '學區點數不夠。'; d.schP -= T.p; return null; }
  if (c.money < T.m) return '法利不夠。'; c.money -= T.m; return null;
}
function lesson(c, k, how) {
  const A = X(), sc = S(), T = TEACH[k];
  if (sc.st !== 'dock') return '學區的船不在港口。';
  if (!c.loc || !c.loc.town) return '要在地面才能上課。';
  if (!T) return '沒有這堂課。';
  if (k === 'style' && A.wdOf(c).schReset) return '上次學的還沒用到。';
  const e = pay(c, T, how === 'p' ? 'p' : 'm'); if (e) return e;
  if (T.s) c.schBuff = { k, until: Date.now() + BUFF_H * 3600e3 };
  else A.wdOf(c).schReset = 1;
  H.api.log(c, 'sys', `【學區】你去旁聽了${T.who}的「${T.n}」。${T.s ? '筆記寫了滿滿三頁。' : '「重點是，點錯了不要怕，改就好。」'}（${T.d}）`);
  A.wdOf(c).ver++; A.W.ver++; return null;
}
H.on('stats', (c, r) => { const b = c.schBuff; if (!b || !(b.until > Date.now())) return; for (const [k, v] of Object.entries(TEACH[b.k].s)) r[k] = (r[k] || 0) + v; });
H.on('resetDisc', (c) => (c.wd && c.wd.schReset ? .5 : undefined));
H.on('resetUsed', (c) => { if (c.wd) { c.wd.schReset = 0; c.wd.ver++; } });
// 實戰指導：一天一次，付點數；打得過有稱號
function vet(c) {
  const A = X(), sc = S(), d = A.wdOf(c), { day } = A.clock();
  if (sc.st !== 'dock') return '學區的船不在港口。';
  if (!c.loc || !c.loc.town) return '要在地面。';
  if (d.schVet === day) return '今天已經上過了。';
  if ((d.schP || 0) < VET.p) return '學區點數不夠。';
  d.schP -= VET.p; d.schVet = day;
  const win = A.rnd() < A.clamp(.15 + .2 * ((c.lv || 1) - 3), .03, .9);
  if (win && title(c, VET.title)) { H.api.log(c, 'feat', `【學區・實戰指導】${VET.n} 的盾被你撞開了一條縫。老兵退了一步，笑了：「合格。」——你得到稱號「${VET.title}」。`); A.addNews(`學區的退役老兵${VET.n}認可了 ${c.name}。`, 'w'); }
  else if (win) H.api.log(c, 'loot', `【學區・實戰指導】你又一次逼退了${VET.n}。「你根本不用上我的課了吧。」`);
  else H.api.log(c, 'sys', `【學區・實戰指導】${VET.n} 只用盾就把你推出了場外。「腳步太急。下次再來。」`);
  d.ver++; A.W.ver++; return null;
}
// 學區祭：停靠的最後一天
function buyPin(c) {
  const A = X(), sc = S(), d = A.wdOf(c), I = require('./items');
  if (sc.st !== 'dock' || !sc.fest) return '學區祭還沒開始。';
  if (!c.loc || !c.loc.town) return '要在地面。';
  if (d.schPin === sc.yr) return '每次學區祭只能買一個。';
  if ((d.schP || 0) < FEST.pin.p) return '學區點數不夠。';
  if (c.inv.length >= require('./engine').INV_MAX) return '背包滿了。';
  d.schP -= FEST.pin.p; d.schPin = sc.yr;
  c.inv.push({ id: I.newId(), slot: 'neck', sub: '', band: 1, q: 'fine', f: 0, n: `${FEST.pin.n}（第 ${sc.yr} 屆）`, fixed: { ...FEST.pin.fixed }, lines: [], tries: 0, plus: 0, enh: {}, cost: 0, shop: true, isNew: true,
    d: '學區祭的攤位上，學生們親手做的胸針。背面刻著停靠的日子。' });
  c.invVer = (c.invVer || 0) + 1;
  H.api.log(c, 'loot', `【學區祭】你用學區點數換了一個${FEST.pin.n}。做胸針的學生紅著臉說：「請、請好好戴著！」`);
  d.ver++; A.W.ver++; return null;
}
// 學區祭・成果發表：聽一次學生上台講這趟學到的事（敘事＋點／好感；不動成長）
function festShow(c) {
  const A = X(), sc = S(), d = A.wdOf(c);
  if (sc.st !== 'dock' || !sc.fest) return '學區祭還沒開始。';
  if (!c.loc || !c.loc.town) return '要在地面。';
  if (d.schShow === sc.yr) return '這次學區祭的發表你已經聽過了。';
  const known = sc.stu.filter((s) => !s.gone && ((s.aff[c.id] || 0) > 0 || s.host[c.id] != null || (s.int || {})[c.id]));
  const pool = known.length ? known : sc.stu.filter((s) => !s.gone);
  if (!pool.length) return '台上還沒有人。';
  const s = A.pick(pool), mine = known.includes(s), pts = mine ? 2 : 1;
  d.schShow = sc.yr; sp(c, pts);
  s.aff[c.id] = Math.min(100, (s.aff[c.id] || 0) + (mine ? 8 : 4));
  const topic = s.learn ? `「實習的時候看前輩用${wtN(s.learn)}……我也想練成那樣。」`
    : s.pot === 'keen' ? '「地城裡的怪為什麼長那樣？我列了十八個問題。」'
    : s.pot === 'genius' ? '「歐拉麗的一天，夠寫一整本筆記。」'
    : '「我在歐拉麗學到的事——還有，謝謝願意聽的人。」';
  H.api.log(c, 'loot ev', `【學區祭・成果發表】${s.n}站在臨時搭的台上，聲音有點發抖：${topic}台下有人鼓掌。${mine ? '你認出那是這趟停靠認識的人。' : ''}（學區點數 +${pts}）`);
  if (title(c, FEST.showTitle)) A.inbox(c, `【學區】你得到稱號「${FEST.showTitle}」。港口的風裡還有掌聲。`, 'loot ev');
  d.ver++; A.W.ver++; return null;
}
H.on('command', (c, m) => (m.a === 'sch_lesson' ? lesson(c, String(m.k), m.how) : m.a === 'sch_vet' ? vet(c) : m.a === 'sch_pin' ? buyPin(c) : m.a === 'sch_show' ? festShow(c) : undefined));

module.exports = { internView, internAll, INT_TALK, INT_TITLE, TEACH, VET, FEST, lesson, vet, buyPin, festShow, INT, MOCK, intern, endIntern, mock, SCH, POT, HOST, S, onDay, host, leave, dock, schFestMood, schLeaveEcho, schFestNotify, schDockNotify, schDockMood, schLeaveNotify };
