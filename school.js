'use strict';
// 學區（使用者 12-08 點子）第一段：公會出資的海上學園，每 30 個世界日停靠歐拉麗一次（停 7 天）。
// 學生 Lv.1–2、各有潛力；每天挑一個眷族去參訪。玩家可以接待（帶看本部、示範戰鬥、送禮），
// 好感夠的學生，船開走時會來你的眷族應徵（畢業生的潛力讓他們練得比一般新人快）。其他人有的會加入別的眷族。
// 學生不影響玩家本身的成長。
const H = require('./hooks');
const WD = require('./worlddata');
const X = () => require('./world')._api();

const SCH = { every: 30, stay: 7, ann: 2, n: 12, need: 40, applyDays: 20, npcJoin: .35, first: 3 };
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
  for (const s of sc.stu) {
    s.vis = pickW(w);
    const pcs = A.pcMembers(s.vis);
    if (pcs.length) for (const c of pcs) A.inbox(c, `【學區】${A.fill(A.pick(LINES.visit), { s: s.n, fam: A.famN(s.vis) })}（${POT[s.pot].n}・Lv.${s.lv}・${wtN(s.wt)}）`, 'sys ev');
  }
  sc.visDay = day;
}
function dock(sc, day) {
  const A = X();
  sc.st = 'dock'; sc.yr++; sc.end = day + SCH.stay;
  sc.stu = [];
  for (let i = 0; i < SCH.n * 3 && sc.stu.length < SCH.n; i++) { const x = newStudent(); if (!sc.stu.some((y) => y.n === x.n)) sc.stu.push(x); } // 同一船不要撞名
  A.addNews(`【學區】${A.pick(LINES.dock)}這次停 ${SCH.stay} 天。`, 'w', true);
  visitDay(sc, day);
}
function leave(sc, day) {
  const A = X(), W = A.W, out = [];
  for (const s of sc.stu) {
    // 好感最高的玩家（要過門檻、而且有眷族）
    const best = Object.entries(s.aff).sort((x, y) => y[1] - x[1]).map(([id, v]) => ({ c: A.chars().find((o) => o.id === id), v })).find((x) => x.c && x.v >= SCH.need && A.wdOf(x.c).god);
    if (best) {
      const g = A.wdOf(best.c).god, F = A.famState(g);
      const app = { id: 'r' + (++W.seq), n: s.n, lv: s.lv, wt: s.wt, pers: s.pers, role: s.role, style: WD.STYLE_ROOKIE[s.wt], exc: 0,
        intro: `學區的時候受您照顧了。我畢業了——請讓我加入${A.famN(g)}！`, until: W.sec + A.DAY * SCH.applyDays, sch: sc.yr, pot: s.pot, potN: POT[s.pot].n, potK: POT[s.pot].k };
      F.apps.push(app); F.apps = F.apps.slice(-12);
      A.inbox(best.c, `【學區】${s.n}（${POT[s.pot].n}）在船開走之前跑來找你：「我想加入${A.famN(g)}。」——到眷族頁的應徵者裡看看吧。`, 'loot ev');
      s.gone = g; out.push(`${s.n}→${A.famN(g)}（應徵）`);
    } else if (A.rnd() < SCH.npcJoin) {
      const fams = Object.keys(WD.FAMS).filter((k) => k !== 'thanatos' && !WD.FAMS[k].hidden && !A.pcMembers(k).length);
      const k = A.pick(fams); if (!k) continue;
      const n = A.mkNpc([s.id.slice(1), s.n, k, s.lv, s.wt, s.pers, WD.STYLE_ROOKIE[s.wt], '學區畢業的新人。', null, null]);
      n.exc = 0; n.born = day; n.role = s.role; n.job = 'dun'; n.sch = sc.yr; n.pot = s.pot; n.potK = POT[s.pot].k;
      W.npcs.push(n); W.stat.rookies++;
      s.gone = k; out.push(`${s.n}→${A.famN(k)}`);
      A.addNews(`學區的 ${s.n}（${POT[s.pot].n}）留在歐拉麗，加入了${A.famN(k)}。`, 'rookie');
    }
  }
  A.addNews(`【學區】${A.pick(LINES.leave)}`, 'w', true);
  sc.hist = [...(sc.hist || []), { yr: sc.yr, d: day, stu: sc.stu.map((s) => ({ n: s.n, lv: s.lv, pot: s.pot, gone: s.gone ? A.famN(s.gone) : null })) }].slice(-5);
  sc.st = 'idle'; sc.at = day + SCH.every; sc.stu = []; sc.end = null;
  return out;
}
function onDay(day) {
  const A = X(), sc = S();
  if (sc.st === 'idle' && day >= sc.at - SCH.ann) {
    sc.st = 'ann'; A.addNews(`【學區】${A.pick(LINES.ann)}`, 'w', true);
    for (const c of A.chars()) if (A.wdOf(c).god) A.inbox(c, '【學區】學區的船再兩天就靠岸了。學生們會到各個眷族參訪——好好接待的話，說不定會有人畢業後想加入。', 'sys ev');
  }
  if (sc.st === 'ann' && day >= sc.at) dock(sc, day);
  else if (sc.st === 'dock') { if (day >= sc.end) leave(sc, day); else visitDay(sc, day); }
  A.W.ver++;
}
H.on('worldDay', (day) => onDay(day));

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
  const L = {
    tour: `你帶 ${s.n} 看了${A.famN(g)}的本部。${s.n} 在訓練場前面站了很久。`,
    demo: `你在 ${s.n} 面前示範了一套${wtN(c.wt)}的動作。${c.wt === s.wt ? `${s.n} 用的也是${wtN(s.wt)}，看得眼睛發亮。` : `${s.n} 拼命做筆記。`}`,
    gift: `你請 ${s.n} 吃了一頓飯，又送了一點小東西（₣${A.fmt(cost)}）。「這……可以收嗎？」`,
  }[k];
  H.api.log(c, 'sys', `【學區】${L}${s.aff[c.id] >= SCH.need && s.aff[c.id] - add < SCH.need ? `${s.n} 好像很喜歡你們家。` : ''}`);
  A.W.ver++; A.wdOf(c).ver++;
  return null;
}
H.on('command', (c, m) => (m.a === 'sch_host' ? host(c, String(m.id), String(m.k)) : undefined));

H.on('worldView', (c) => {
  const A = X(), sc = S(), { day } = A.clock(), g = c.wd && c.wd.god;
  const v = { st: sc.st, in: sc.at != null ? Math.max(0, sc.at - day) : null, left: sc.end ? Math.max(0, sc.end - day) : null, yr: sc.yr, need: SCH.need, every: SCH.every, stay: SCH.stay,
    host: Object.fromEntries(Object.entries(HOST).map(([k, T]) => [k, { n: T.n, aff: T.aff, cost: T.cost || 0 }])),
    stu: sc.stu.map((s) => ({ id: s.id, n: s.n, lv: s.lv, wt: wtN(s.wt), pers: (WD.PERS[s.pers] || {}).n || '', pot: POT[s.pot].n, potD: POT[s.pot].d, aff: Math.round(s.aff[c.id] || 0),
      vis: s.vis ? A.famN(s.vis) : '', mine: !!g && s.vis === g, done: s.host[c.id] === day, same: c.wt === s.wt })),
    hist: (sc.hist || []).slice(-1)[0] || null };
  return { sch: v };
});

module.exports = { SCH, POT, HOST, S, onDay, host, leave, dock };
