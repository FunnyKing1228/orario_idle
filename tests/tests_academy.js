'use strict';
// U4 學術交流祭：日程、三個攤位、排名與獎勵（魔導書、稱號），不碰能力值
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_academy_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), AC = require(ROOT + '/src/academy'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('ac', 'ac', 'staff'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.maxFloor = 12; world.chars.ac = c;
const c2 = E.newChar('ac2', 'ac2', 'sword'); c2.online = true; c2.lastSeen = Date.now(); c2.loc = { town: true }; world.chars.ac2 = c2;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api();
c.wd.god = 'hestia'; c2.wd.god = 'hestia';
const cmd = (o, m) => H.first('command', o, m);

// 1. 出題：五題、三個選項、正解在選項裡；打過的怪優先
c.book = { goblin: 50, kobold: 30, armored: 4 };
{ const Q = AC.makeQuiz(c, Math.random);
  t('二十題', Q.length === 20, Q.length);
  t('每題三個選項、正解有效', Q.every((q) => q.opts.length === 3 && q.a >= 0 && q.a < 3 && new Set(q.opts).size === 3), JSON.stringify(Q[0]));
  t('有講解', Q.every((q) => q.note && q.note.length > 5));
  const mag = Q.filter((q) => q.sp); // 魔物題的題目也可能提到「魔法」（怕什麼魔法），用標記分
  t('六題魔法', mag.length === 6, mag.length);
  t('會的魔法優先（法杖會火花）', mag.some((q) => q.note.includes('火花')), mag.map((q) => q.q));
  { let bad = 0; const AD = require(ROOT + '/src/artsdata'); for (const k of Object.keys(AD.SPELLS)) for (const kd of ['el', 'chant', 'type']) { const q = AC.mkSQ(kd, k, Math.random); if (q && (q.a < 0 || q.opts.length !== 3 || new Set(q.opts).size !== 3)) bad++; } t('魔法題正解都在選項裡、選項不重複', bad === 0, bad); }
  const seen = Q.filter((q) => /^(哥布林|狗頭人|硬甲獸)：/.test(q.note)).length;
  t('打過的怪優先出題', seen >= 3, seen);
  const F = AC.firstFloor(); t('最早樓層：哥布林 B1', F.goblin === 1, F.goblin);
  // 所有怪的每一種題型都出得出來（不會卡住）
  let bad = 0; for (const k of Object.keys(F)) for (const kd of ['floor', 'weak', 'resist', 'tele']) { const m = D.MON[k]; if ((kd === 'weak' && !m.weak) || (kd === 'resist' && !m.resist) || (kd === 'tele' && !m.tele)) continue; const q = AC.mkQ(kd, k, Math.random); if (q && (q.a < 0 || q.opts.length !== 3)) bad++; }
  t('所有題型正解都在選項裡', bad === 0, bad); }

// 2. 沒開的時候不能參加
t('沒開不能參加', typeof cmd(c, { a: 'ac_demo' }) === 'string');

// 3. 日程：預告 → 開幕 → 閉幕
const sc = AC.S(); const d0 = A.clock().day;
sc.at = d0 + 1; sc.st = 'idle'; AC.onDay(d0);
t('前一天預告', sc.st === 'ann', sc.st);
AC.onDay(d0 + 1);
t('開幕', sc.st === 'on' && sc.end === d0 + 1 + AC.AC.len, sc.st);
t('有對手（學者、魔導士）', sc.npc.length >= 3, sc.npc.length);
t('開幕寄信', (c.wd.inbox || []).some((x) => x.s.includes('學術交流祭')));
t('在地城不能參加', (() => { c.loc = { f: 3 }; const r = cmd(c, { a: 'ac_demo' }); c.loc = { town: true }; return typeof r === 'string'; })());

// 4. 答辯
t('打開攤位出題', cmd(c, { a: 'ac_open' }) === null && sc.pc[c.id].q.length === 20);
{ const Q = sc.pc[c.id].q; let ok = 0;
  for (let i = 0; i < 20; i++) { const pick = i < 19 ? Q[i].a : (Q[i].a + 1) % 3; t('答題 ' + i, cmd(c, { a: 'ac_quiz', i, pick }) === null); if (pick === Q[i].a) ok++; }
  t('同一題不能再答', typeof cmd(c, { a: 'ac_quiz', i: 0, pick: 0 }) === 'string');
  t('答錯會講正解', c.log.some((l) => JSON.stringify(l).includes('正解是')));
  t('答對 19 題＝95 分', AC.scoreOf(sc.pc[c.id]) === 95, AC.scoreOf(sc.pc[c.id])); }

// 5. 魔法展示：法杖有火花 → 有分數；不能再展示
{ const before = JSON.stringify(c.s);
  t('展示', cmd(c, { a: 'ac_demo' }) === null && sc.pc[c.id].demo.v > 0, sc.pc[c.id].demo);
  t('只能一次', typeof cmd(c, { a: 'ac_demo' }) === 'string');
  t('展示不動能力值', JSON.stringify(c.s) === before);
  t('劍士沒魔法也能展示（分數低）', cmd(c2, { a: 'ac_demo' }) === null && sc.pc[c2.id].demo.v < sc.pc[c.id].demo.v, [sc.pc[c2.id].demo, sc.pc[c.id].demo]); }

// 6. 研究協力：每種素材捐一個
c.mats = { 'a': 5, 'b': 3, 'c': 1, '金核': 40, '蒼晶': 30 }; for (let i = 0; i < 12; i++) c.mats['m' + i] = 2;
{ t('沒素材不能捐', (() => { const m = c2.mats; c2.mats = {}; const r = cmd(c2, { a: 'ac_res' }); c2.mats = m; return typeof r === 'string'; })());
  t('捐', cmd(c, { a: 'ac_res' }) === null);
  const p = sc.pc[c.id].res;
  t('最多 10 種、各一個', p.L.length === 10 && c.mats.a === 4, [p.L.length, c.mats.a]);
  t('只有 1 個的不捐', c.mats.c === 1);
  t('蒼晶、金核不捐', c.mats['金核'] === 40 && c.mats['蒼晶'] === 30);
  t('研究 100 分', p.v === 100, p.v);
  t('只能一次', typeof cmd(c, { a: 'ac_res' }) === 'string'); }

// 7. 畫面
{ const v = AC.view(c);
  t('畫面：進行中、題目、答過的有講解', v.st === 'on' && v.me.q.length === 20 && v.me.q[0].ans && v.me.q[0].ans.note, v.me && v.me.q && v.me.q[0]);
  t('畫面：排名有我', v.rank.some((x) => x.me), v.rank);
  const lv = WM._pvp.lightView(c); t('地面有交流祭的牌子', lv.acOn && lv.acOn.left >= 0, lv.acOn);
  const hv = WM._pvp.heavyView(c); t('heavy view 有 acad', hv.acad && hv.acad.st === 'on'); }

// 8. 閉幕：第一名（壓過學者）拿古代魔導書＋稱號；能力值不變
{ for (const n of sc.npc) n.v = 50;
  const s0 = JSON.stringify(c.s), b0 = (c.arts.book || []).length, mx0 = JSON.stringify(c.arts.mxp || {}), m0 = c.money;
  AC.onDay(sc.end);
  t('閉幕', sc.st === 'idle' && sc.at === sc.end + AC.AC.every - 0 || sc.st === 'idle', sc.st);
  const got = (c.arts.book || []).length > b0 || JSON.stringify(c.arts.mxp || {}) !== mx0;
  t('第一名拿到魔導書（學會新魔法或熟練）', got);
  t('稱號', (c.wd.acT || []).includes(AC.AC.title), c.wd.acT);
  t('結算信', (c.wd.inbox || []).some((x) => x.s.includes('全場第 1 名')), (c.wd.inbox || []).slice(-1));
  t('能力值不變、不扣錢', JSON.stringify(c.s) === s0 && c.money === m0);
  t('劍士分數低也有信', (c2.wd.inbox || []).some((x) => x.s.includes('你的成績')));
  t('新聞', W.news.some((n) => JSON.stringify(n).includes('學術交流祭結束') || JSON.stringify(n).includes('學者團回國')));
  t('歷史留下前五', sc.hist.length === 1 && sc.hist[0].top[0].pc); }

// 9. 阿爾提納跟歐拉麗鬧翻就不來
{ const N = WM._nat.natW().altena; const r0 = N.rel; N.rel = -50; sc.at = A.clock().day + 1; AC.onDay(A.clock().day);
  t('關係太差不辦', sc.st === 'idle' && sc.at > A.clock().day + 1, sc.st); N.rel = r0; }
// 10. 開幕氣氛：開幕／回地面給一句；每屆一次
{ const sc2 = AC.S(); sc2.st = 'ann'; sc2.at = A.clock().day; c.acFestYr = 0; c.loc = { town: true }; c.log = [];
  AC.onDay(A.clock().day);
  t('開幕氣氛', sc2.st === 'on' && c.acFestYr === sc2.yr && c.log.some((l) => /學術交流祭/.test(l.s) && /帳篷|廣場/.test(l.s)), c.log.map((l) => l.s).filter((s) => /學術交流祭/.test(s)));
  const nAc = c.log.filter((l) => /帳篷|廣場/.test(l.s)).length; H.run('town', c, false);
  t('氣氛不重複', c.log.filter((l) => /帳篷|廣場/.test(l.s)).length === nAc);
  c.acFestYr = 0; c.loc = { f: 2, zone: 'main' }; c.log = []; AC.acFestMood(c);
  t('地城不唸', !c.acFestYr && !c.log.length);
  c.loc = { town: true }; H.run('town', c, false);
  t('回地面補唸', c.acFestYr === sc2.yr && c.log.some((l) => /帳篷|廣場/.test(l.s)));
}
// 11. 落幕餘韻：參加過／路過兩種；每屆一次；過期不唸
{ const sc3 = AC.S();
  sc3.st = 'on'; sc3.yr = 9; sc3.end = A.clock().day; sc3.pc = { [c.id]: { n: c.name, ans: [{ ok: 1 }], demo: { v: 10 }, res: null }, [c2.id]: { n: c2.name, ans: [], demo: { v: 1 }, res: null } }; sc3.npc = [{ n: 'x', v: 1 }];
  c.loc = { town: true }; c2.loc = { f: 3, zone: 'main' }; c.acEchoYr = 0; c2.acEchoYr = 0; c.log = []; c2.log = [];
  AC.onDay(A.clock().day);
  const echoRe = /帳篷收了|握手告別|寫滿公式|風一吹/;
  t('落幕設 echo', sc3.echo === 9 && sc3.echoDid.includes(c.id), [sc3.echo, sc3.echoDid]);
  t('在地面參加者當場唸', c.acEchoYr === 9 && c.log.some((l) => echoRe.test(l.s)), c.log.map((l) => l.s).filter((s) => /學術/.test(s)));
  t('地城的人不當場唸餘韻', !c2.acEchoYr && !c2.log.some((l) => echoRe.test(l.s)), c2.acEchoYr);
  c2.loc = { town: true }; H.run('town', c2, false);
  t('參加者回地面補唸', c2.acEchoYr === 9 && c2.log.some((l) => /帳篷收了|握手告別/.test(l.s)));
  const nEcho = c.log.filter((l) => echoRe.test(l.s)).length; H.run('town', c, false);
  t('餘韻不重複', c.log.filter((l) => echoRe.test(l.s)).length === nEcho);
  const c3 = E.newChar('ac3', 'ac3', 'dagger'); c3.online = true; c3.loc = { town: true }; world.chars.ac3 = c3; c3.wd = A.wdOf(c3); c3.wd.god = 'hestia'; c3.log = [];
  H.run('town', c3, false);
  t('沒參加過的路過餘韻', c3.acEchoYr === 9 && c3.log.some((l) => /寫滿公式|風一吹/.test(l.s)), c3.log.map((l) => l.s));
  sc3.echoDay = A.clock().day - 2; c3.acEchoYr = 0; c3.log = []; H.run('town', c3, false);
  t('過期不唸', !c3.acEchoYr && !c3.log.some((l) => echoRe.test(l.s)));
}
console.log(`academy: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
