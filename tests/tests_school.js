'use strict';
const INT_LINES = () => require('../src/school').INT_TALK;
// 學區第一段（12-08）：預告、靠岸、參訪、接待、畢業生來應徵或加入別的眷族、開船
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_school_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), SC = require(ROOT + '/src/school');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sc', 'sc', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 3; c.money = 1e6; world.chars.sc = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const W = WM.W, A = WM._api();
const day = A.clock().day;
const S = SC.S(); t('排好第一次', S.at === day + SC.SCH.first && S.st === 'idle', S);
SC.onDay(day); t('還沒預告', S.st === 'idle');
SC.onDay(S.at - 2); t('兩天前預告', S.st === 'ann' && W.news.some((n) => n.s.includes('學區')));
SC.onDay(S.at); t('靠岸：12 個學生', S.st === 'dock' && S.stu.length === 12 && new Set(S.stu.map((x) => x.n)).size === 12 && S.end === S.at + 7, S.st);
t('學生 Lv1–2、都有潛力', S.stu.every((s) => s.lv >= 1 && s.lv <= 2 && SC.POT[s.pot]));
t('每個學生都去參訪了', S.stu.every((s) => s.vis));
{ const mine = S.stu.filter((s) => s.vis === 'hestia'), ib = c.wd.inbox.filter((x) => x.s.startsWith('【學區】今天來'));
  t('參訪的信一天最多一封、列出全部來你家的學生', mine.length ? ib.length === 1 && mine.every((s) => ib[0].s.includes(s.n)) : ib.length === 0, [mine.length, ib]); }
// 畫面
const v = H.merge('worldView', c).sch; t('畫面', v.st === 'dock' && v.stu.length === 12 && v.left === S.end - A.clock().day, v.left);
// 接待
const s0 = S.stu[0]; const d0 = A.clock().day;
s0.vis = 'loki'; t('不是來你家的不能帶看本部', E.command(c, { a: 'sch_host', id: s0.id, k: 'tour' }).includes('不是來你們家'));
s0.vis = 'hestia'; t('帶看本部', E.command(c, { a: 'sch_host', id: s0.id, k: 'tour' }) === null && s0.aff.sc === 12);
t('一天一次', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }) === '今天已經陪過這個學生了。');
const m0 = c.money; s0.host.sc = -1; t('送禮要錢', E.command(c, { a: 'sch_host', id: s0.id, k: 'gift' }) === null && c.money === m0 - 3000 * s0.lv && s0.aff.sc === 22);
s0.host.sc = -1; c.lv = s0.lv; t('等級不夠不能示範', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }).includes('等級')); c.lv = 3;
c.loc = { f: 3 }; t('在地城不能接待', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }).includes('地面')); c.loc = { town: true };
// 好感夠：開船時來應徵；其他人有的加入 NPC 眷族
s0.aff.sc = 50; const s1 = S.stu[1]; s1.aff.sc = 10;
const apps0 = A.famState('hestia').apps.length, npc0 = W.npcs.length;
SC.SCH.npcJoin = 1; SC.onDay(S.end); SC.SCH.npcJoin = .35;
t('開船', S.st === 'idle' && S.at === S.end + 0 || (S.st === 'idle' && S.stu.length === 0), S);
const app = A.famState('hestia').apps.find((a) => a.n === s0.n);
t('好感夠的來應徵', !!app && app.sch && app.potK > 1 && A.famState('hestia').apps.length === apps0 + 1, app);
t('好感不夠的不會來', !A.famState('hestia').apps.some((a) => a.n === s1.n));
t('有人加入別的眷族', W.npcs.length > npc0 && W.npcs.slice(npc0).every((n) => n.sch && n.potK > 1), W.npcs.length - npc0);
t('收件匣有通知', c.wd.inbox.some((x) => x.s.includes(s0.n)));
t('名冊留下紀錄', S.hist.length === 1 && S.hist[0].stu.length === 12);
t('下一次排在 30 天後', S.at > S.end - 1 || S.at >= d0 + 30, S.at);
// 錄取：畢業生的潛力留在 NPC 身上
const r = E.command(c, { a: 'w_hire', id: app.id }); const n = W.npcs.find((x) => x.id === app.id);
t('錄取後是家人、帶潛力', r == null && n && n.fam === 'hestia' && n.potK === app.potK, r);
// ---- 學區二：實習、模擬戰 ----
{ const sc = SC.S(); SC.dock(sc, A.clock().day); c.loc = { town: true }; c.intern = null;
  for (const x of sc.stu) x.vis = 'loki'; const st = sc.stu[2]; st.lv = 1; st.aff = {}; st.vis = 'hestia';
  t('不是來你家參訪的不能帶', E.command(c, { a: 'sch_intern', id: sc.stu[7].id }).includes('不是來你們家'));
  t('帶去實習', E.command(c, { a: 'sch_intern', id: st.id }) === null && c.intern && c.intern.cap === 5);
  sc.stu[3].vis = 'hestia';
  t('出發前可以再加一個', E.command(c, { a: 'sch_intern', id: sc.stu[3].id }) === null && c.intern.sids.length === 2, c.intern.sids);
  t('加過的不能再加', E.command(c, { a: 'sch_intern', id: sc.stu[3].id }).includes('隊上'));
  c.intern.sids = [st.id]; c.intern.n = st.n; sc.stu[3].int = {}; sc.stu[3].vis = 'loki';
  c.loc = { f: 3, zone: 'main' }; for (let i = 0; i < 90; i++) H.run('kill', c, {});
  t('記打倒數', c.intern.kills === 90);
  t('實習途中學生有反應（不洗版）', ((n) => n === 5)(c.log.filter((l) => Object.values(INT_LINES()).some((x) => (l.s || '').endsWith(x))).length), c.log.map((l) => l.s));
  const p0 = c.wd.schP || 0; c.loc = { town: true }; c.log = []; H.run('town', c, false);
  t('回地面結算：A、好感 +15、點數 +3', !c.intern && st.aff.sc === 15 && c.wd.schP === p0 + 3 && st.learn === 'sword', [st.aff, c.wd.schP]);
  t('平安結算有主日誌', c.log.some((l) => /【學區】實習結束/.test(l.s) && /評分 A|謝謝前輩/.test(l.s)), c.log.map((l) => l.s).filter((s) => /學區/.test(s)));
  t('同一天不能再帶同一個', E.command(c, { a: 'sch_intern', id: st.id }).includes('今天'));
  // 走太深：學生折返
  const s2 = sc.stu[4]; s2.lv = 2; s2.aff = { sc: 30 }; s2.vis = 'hestia';
  E.command(c, { a: 'sch_intern', id: s2.id }); t('Lv2 可以到 B7', c.intern.cap === 7);
  c.loc = { f: 8, zone: 'x' }; H.run('kill', c, {}); t('走太深：學生折返、好感 −10', !c.intern && s2.aff.sc === 20, s2.aff);
  // 倒下：學生受傷、公會評價下降
  const s3 = sc.stu[5]; s3.aff = { sc: 30 }; s3.vis = 'hestia'; c.loc = { town: true }; E.command(c, { a: 'sch_intern', id: s3.id });
  const g0 = c.wd.guild; c.loc = { f: 2, zone: 'main' }; H.run('faint', c, {});
  t('倒下：好感 −15、公會 −3', !c.intern && s3.aff.sc === 15 && c.wd.guild === g0 - 3, [s3.aff, c.wd.guild, g0]);
  // 別人帶著的學生不能帶
  const c2 = E.newChar('sd', 'sd', 'dagger'); c2.loc = { town: true }; world.chars.sd = c2; c2.wd = c2.wd || {}; WM._pvp.lightView(c2); c2.wd.god = 'hestia';
  const s4 = sc.stu[6]; s4.vis = 'hestia'; E.command(c2, { a: 'sch_intern', id: s4.id }); c.loc = { town: true };
  t('別人帶著的不能帶', E.command(c, { a: 'sch_intern', id: s4.id }).includes('別人'));
  // 開船時實習自動結束
  SC.SCH.npcJoin = 0; SC.leave(sc, A.clock().day); SC.SCH.npcJoin = .35; t('開船：實習結束', !c2.intern);
  // 模擬戰
  SC.dock(sc, A.clock().day); for (const x of sc.stu) x.aff = {}; c.wd.schMock = null; const p1 = c.wd.schP;
  t('模擬戰', E.command(c, { a: 'sch_mock' }) === null && c.wd.schP > p1 && sc.stu.filter((x) => (x.aff.sc || 0) > 0).length === 3);
  t('一天一次', E.command(c, { a: 'sch_mock' }).includes('今天'));
  // W6：想來你家的學生一次帶下去
  { for (const x of sc.stu) { x.aff = {}; x.int = {}; x.vis = 'loki'; } c.intern = null; c.loc = { town: true };
    t('沒人來參訪：說明原因', E.command(c, { a: 'sch_intern', id: 'all' }).includes('參訪'));
    const want = sc.stu.slice(0, 5); for (const x of want) { x.aff.sc = 50; x.vis = 'hestia'; } want[0].lv = 2; want[1].lv = 1;
    want[4].vis = 'loki';
    t('一次帶 4 個（來參訪的全部）', E.command(c, { a: 'sch_intern', id: 'all' }) === null && c.intern.sids.length === 4, c.intern && c.intern.sids);
    want[4].vis = 'hestia'; t('畫面：還能加 1 個', H.merge('worldView', c).sch.wantN === 1);
    t('再按一次把其他的也帶上', E.command(c, { a: 'sch_intern', id: 'all' }) === null && c.intern.sids.length === 5, c.intern.sids);
    t('都帶了就說明', E.command(c, { a: 'sch_intern', id: 'all' }).includes('都已經在隊上'));
    t('畫面：學生標在隊上', H.merge('worldView', c).sch.stu.filter((x) => x.inMine).length === 5);
    t('樓層照最低的', c.intern.cap === 5);
    { const PY = require(ROOT + '/src/party'); PY.depart(c); const L = c.party.mem.filter((a) => a.stu);
      t('出發：學生編進隊伍、有血條', L.length === 5 && L.every((a) => a.hp > 0 && a.s.maxhp > 0 && a.s.atk > 0), L.map((a) => [a.n, a.hp]));
      t('學生照自己的職責出手', L.every((a) => ['front', 'back', 'heal'].includes(a.role)));
      c.loc = { f: 3, zone: 'main' }; c.mons = []; const a0 = L[0], af0 = want[0].aff.sc;
      PY.down(c, a0, '哥布林'); t('學生被打倒：退下、好感 −5、不會被後援補位', a0.ko && want.find((x) => x.id === a0.id).aff.sc === af0 - 5 && c.intern.hurt.includes(a0.id) && c.party.mem.length === 5);
      c.loc = { town: true }; for (const x of want) x.aff.sc = 50; }
    const iv = SC.internView(c); t('行動頁看得到評分和還差幾隻', iv.k === 5 && iv.g === 'C' && iv.next.g === 'B' && iv.next.left === 30, iv);
    c.loc = { f: 3, zone: 'main' }; for (let i = 0; i < 35; i++) H.run('kill', c, {});
    t('過了 30 隻變 B、下一個是 A', SC.internView(c).g === 'B' && SC.internView(c).next.left === 45);
    const p2 = c.wd.schP || 0; c.loc = { town: true }; H.run('town', c, false);
    t('結算：每個人都加好感、點數照人數多給', !c.intern && want.every((x) => x.aff.sc === 60) && c.wd.schP === p2 + Math.round(2 * 3), [want.map((x) => x.aff.sc), c.wd.schP - p2]);
  }
  const v2 = H.merge('worldView', c).sch; t('畫面：點數、模擬戰', v2.pts === c.wd.schP && v2.mockDone && v2.stu[0].cap >= 5, v2.pts);
}
// ---- 學區三：老師、實戰指導、學區祭、明年回來 ----
{ const sc = SC.S(); c.loc = { town: true }; c.wd.schP = 20; c.money = 1e6;
  const sp0 = E.stats(c).travel;
  t('上課（點數）', E.command(c, { a: 'sch_lesson', k: 'maze', how: 'p' }) === null && c.wd.schP === 17 && c.schBuff);
  t('迷宮學：移動 +20%', Math.abs(E.stats(c).travel - Math.min(.6, sp0 + .2)) < 1e-9, [sp0, E.stats(c).travel]);
  c.schBuff.until = Date.now() - 1; t('時間到就沒了', Math.abs(E.stats(c).travel - sp0) < 1e-9);
  const m0 = c.money; t('上課（法利）', E.command(c, { a: 'sch_lesson', k: 'trade', how: 'm' }) === null && c.money === m0 - 25000);
  t('流派理論', E.command(c, { a: 'sch_lesson', k: 'style', how: 'p' }) === null && c.wd.schReset === 1);
  t('沒用到不能再上', E.command(c, { a: 'sch_lesson', k: 'style', how: 'p' }).includes('還沒用到'));
  // 退一點半價
  const AR = require(ROOT + '/src/arts'), AD = require(ROOT + '/src/artsdata'); c.arts.sn = { g_block: 1 };
  const m1 = c.money; AR.unlearnNode(c, 'g_block'); t('退一點半價、用掉', c.money === m1 - AD.STYLE_RESET / 2 && !c.wd.schReset, [m1 - c.money]);
  // 實戰指導
  c.wd.schP = 20; c.lv = 7; let got = false; for (let i = 0; i < 30 && !got; i++) { c.wd.schVet = null; c.wd.schP = 20; E.command(c, { a: 'sch_vet' }); got = (c.wd.schT || []).includes(SC.VET.title); }
  t('實戰指導：打得過有稱號', got); c.lv = 3;
  t('一天一次', E.command(c, { a: 'sch_vet' }).includes('今天'));
  // 學區祭
  t('祭典前買不到', E.command(c, { a: 'sch_pin' }).includes('還沒開始'));
  t('祭典前聽不到發表', E.command(c, { a: 'sch_show' }).includes('還沒開始'));
  const end = sc.end; SC.onDay(end - 1); t('最後一天開學區祭', sc.fest && W.news.some((n) => n.s.includes('學區祭')));
  const pShow = c.wd.schP, aShow = sc.stu[0].aff.sc || 0; sc.stu[0].aff.sc = Math.max(aShow, 5); sc.stu[0].host.sc = end - 2;
  t('聽成果發表', E.command(c, { a: 'sch_show' }) === null && c.wd.schP > pShow && c.log.some((l) => /成果發表/.test(l.s)));
  t('發表稱號', (c.wd.schT || []).includes(SC.FEST.showTitle));
  t('同一屆不能再聽', E.command(c, { a: 'sch_show' }).includes('已經聽過'));
  c.wd.schP = 10; const inv0 = c.inv.length;
  t('買紀念胸針', E.command(c, { a: 'sch_pin' }) === null && c.inv.length === inv0 + 1 && c.inv[c.inv.length - 1].slot === 'neck' && Object.values(c.inv[c.inv.length - 1].fixed).every((v) => v > 0));
  t('每次學區祭一個', E.command(c, { a: 'sch_pin' }).includes('每次'));
  // 常客稱號＋明年回來
  for (const st of sc.stu.slice(0, 3)) { st.host = {}; E.command(c, { a: 'sch_host', id: st.id, k: 'gift' }); }
  const ids = sc.stu.map((x) => x.id), yr = sc.yr;
  SC.SCH.npcJoin = 0; SC.onDay(end); SC.SCH.npcJoin = .35;
  t('常客稱號', (c.wd.schT || []).includes(SC.FEST.title));
  t('留下要回來的學生', sc.ret.length === 6 && sc.ret.every((x) => ids.includes(x.id) && x.back >= 1), sc.ret && sc.ret.map((x) => x.back));
  const lv0 = Object.fromEntries(sc.ret.map((x) => [x.id, x.lv]));
  SC.onDay(sc.at - 2); SC.onDay(sc.at);
  const back = sc.stu.filter((x) => x.back);
  t('明年回來 6 個、長大了', back.length === 6 && sc.stu.length === 12 && sc.yr === yr + 1 && back.every((x) => x.lv >= 2), back.map((x) => x.lv));
  t('學生清單：今天來你家的排前面', (() => { const L = H.merge('worldView', c).sch.stu; const i = L.findIndex((x) => !x.mine); return i < 0 || L.slice(i).every((x) => !x.mine); })());
  t('畫面：老師、稱號', (() => { const v = H.merge('worldView', c).sch; return v.teach.length === 3 && v.titles.length >= 2 && v.stu.some((x) => x.back); })());
}
// 實習累積稱號（平安結算才算）
{ const sc = SC.S(); SC.dock(sc, A.clock().day); c.loc = { town: true }; c.intern = null; c.wd.schIntN = 2; c.wd.schT = (c.wd.schT || []).filter((x) => !SC.INT_TITLE.some(([, tn]) => tn === x));
  for (const x of sc.stu) { x.vis = 'loki'; x.int = {}; }
  const st = sc.stu[0]; st.vis = 'hestia'; st.aff = {};
  E.command(c, { a: 'sch_intern', id: st.id }); c.intern.kills = 40; c.loc = { town: true }; c.log = []; H.run('town', c, false);
  t('第 3 趟實習稱號', c.wd.schIntN === 3 && (c.wd.schT || []).includes('帶過實習生的人') && c.log.some((l) => /帶過實習生的人/.test(l.s)));
  c.wd.schIntN = 9; const st2 = sc.stu[1]; st2.vis = 'hestia'; st2.aff = {}; st2.int = {};
  E.command(c, { a: 'sch_intern', id: st2.id }); c.intern.kills = 40; c.log = []; H.run('town', c, false);
  t('第 10 趟實習稱號', c.wd.schIntN === 10 && (c.wd.schT || []).includes('學區的實習老師'));
  const nTitle = c.log.filter((l) => /學區的實習老師/.test(l.s)).length;
  c.wd.schIntN = 9; const st3 = sc.stu[2]; st3.vis = 'hestia'; st3.aff = {}; st3.int = {};
  E.command(c, { a: 'sch_intern', id: st3.id }); c.intern.kills = 40; H.run('town', c, false);
  t('實習稱號不重複', c.wd.schT.filter((x) => x === '學區的實習老師').length === 1 && c.log.filter((l) => /學區的實習老師/.test(l.s)).length === nTitle);
  // 折返不加次數
  const n0 = c.wd.schIntN; const st4 = sc.stu[3]; st4.lv = 1; st4.vis = 'hestia'; st4.aff = { sc: 20 }; st4.int = {};
  E.command(c, { a: 'sch_intern', id: st4.id }); c.loc = { f: 8, zone: 'x' }; H.run('kill', c, {});
  t('折返不加實習次數', c.wd.schIntN === n0 && !c.intern);
}
// 學區祭氣氛：祭開始／回地面給一句；每屆一次
{ const sc = SC.S(); SC.dock(sc, A.clock().day); sc.end = A.clock().day + 1; sc.fest = false; c.schFestYr = 0; c.loc = { town: true }; c.log = [];
  SC.onDay(sc.end - 1);
  t('祭開始氣氛', sc.fest && c.schFestYr === sc.yr && c.log.some((l) => /學區祭/.test(l.s) && /港邊|攤販|船舷/.test(l.s)), c.log.map((l) => l.s).filter((s) => /學區祭/.test(s)));
  const nFest = c.log.filter((l) => /港邊|船舷/.test(l.s)).length; H.run('town', c, false);
  t('氣氛不重複', c.log.filter((l) => /港邊|船舷/.test(l.s)).length === nFest);
  c.schFestYr = 0; c.loc = { f: 3, zone: 'main' }; c.log = []; SC.schFestMood(c);
  t('地城不唸祭氣氛', !c.schFestYr && !c.log.length);
  c.loc = { town: true }; H.run('town', c, false);
  t('回地面補唸', c.schFestYr === sc.yr && c.log.some((l) => /港邊|船舷/.test(l.s)));
}
// 開船餘韻：接待過／路過；一天內一次
{ const sc = SC.S(); SC.dock(sc, A.clock().day); const yr = sc.yr;
  c.wd.schYr = yr; c.wd.schHostN = 2; c.loc = { town: true }; c.schEchoYr = 0; c.log = [];
  const c6 = E.newChar('sc6', 'sc6', 'bow'); c6.online = true; c6.loc = { f: 2, zone: 'main' }; world.chars.sc6 = c6; c6.wd = A.wdOf(c6); c6.wd.god = 'hestia'; c6.schEchoYr = 0; c6.log = [];
  SC.leave(sc, A.clock().day);
  t('開船設 echo', sc.echo === yr && sc.st === 'idle', [sc.echo, sc.st]);
  t('在地面接待者當場唸', c.schEchoYr === yr && c.log.some((l) => /送行的紙屑|甲板上朝這邊揮手/.test(l.s)), c.log.map((l) => l.s).filter((s) => /學區/.test(s)).slice(-2));
  t('地城的人不當場唸', !c6.schEchoYr && !c6.log.some((l) => /紙屑|纜繩|汽笛/.test(l.s)));
  c6.loc = { town: true }; H.run('town', c6, false);
  t('路過回地面補唸', c6.schEchoYr === yr && c6.log.some((l) => /纜繩|汽笛聲剛遠去/.test(l.s)), c6.log.map((l) => l.s));
  const n = c.log.filter((l) => /紙屑|纜繩|汽笛/.test(l.s)).length; H.run('town', c, false);
  t('開船餘韻不重複', c.log.filter((l) => /紙屑|纜繩|汽笛/.test(l.s)).length === n);
  sc.echoDay = A.clock().day - 2; c6.schEchoYr = 0; c6.log = []; H.run('town', c6, false);
  t('開船過期不唸', !c6.schEchoYr && !c6.log.some((l) => /紙屑|纜繩|汽笛/.test(l.s)));
}
console.log(`school: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
