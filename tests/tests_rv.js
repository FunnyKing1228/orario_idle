'use strict';
// 前線營地（K3）：捐建、設施效果、遇襲、守住／沒守住
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_rv_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), PY = require(ROOT + '/src/party'), PD = require(ROOT + '/src/partydata'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
const A = mk('ra'), B = mk('rb');
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, RV = WM._rv; delete W.rv;
const R = PD.RIVIRA, apo = R.fac.find((f) => f.k === 'apoth');
// 1. 地城裡不能捐
A.loc = { f: 5, zone: 'main' }; A.money = 1e7;
t('地城不能捐', typeof RV.rvDonate(A, { k: 'apoth', n: 1000 }) === 'string');
// 2. 地面捐錢、捐素材
A.loc = { town: true };
t('捐錢', RV.rvDonate(A, { k: 'apoth', n: 300000 }) === null && W.rv.fac.apoth.m === 300000 && A.money === 1e7 - 300000);
B.loc = { town: true }; B.money = 1e7;
RV.rvDonate(B, { k: 'apoth', n: 9e9 });
t('捐錢不會超過所需', W.rv.fac.apoth.m === apo.m, W.rv.fac.apoth.m);
t('錢夠了：不能再捐錢', typeof RV.rvDonate(B, { k: 'apoth', n: 10 }) === 'string');
t('還沒蓋好（缺素材）', !W.rv.fac.apoth.done);
A.mats = { '獠牙虎的牙': 50 }; A.bag = { '曼陀羅草的根': 10 };
RV.rvDonate(A, { k: 'apoth', mat: 1 });
t('素材只拿需要的', A.mats['獠牙虎的牙'] === 20 && !A.bag['曼陀羅草的根'] && W.rv.fac.apoth.mats['曼陀羅草的根'] === 10, JSON.stringify([A.mats, W.rv.fac.apoth.mats]));
B.mats = { '曼陀羅草的根': 5 }; B.log = [];
RV.rvDonate(B, { k: 'apoth', mat: 1 });
t('蓋好了', W.rv.fac.apoth.done);
t('新聞有名牌', W.news.some((n) => /藥草屋蓋好了/.test(n.s) && /捐建/.test(n.s)));
t('最後一捐有完工日誌', B.log.some((l) => /【里維拉】/.test(l.s || '') && /蓋好了/.test(l.s || '') && /這一捐/.test(l.s || '')), B.log.map((l) => l.s));
// 3. 效果：藥水兩倍
A.loc = { f: 18, zone: 'rivira' }; A.state = 'idle'; A.trip = null;
const v = PY.view(A).rv;
t('藥水 ×2', v && v.shop.find((s) => s.k === 'pot').price === D.POTION.cost * 2, v && v.shop.find((s) => s.k === 'pot').price);
// 4. 倉庫託運
W.rv.fac.store.done = true;
A.stones = 1000; A.stoneN = 10; A.bag = { '熊獸的毛皮': 3 }; A.mats = {}; const m0 = A.money;
t('託運成功', PY.rivira(A, { a: 'rv_ship' }) === null && A.mats['熊獸的毛皮'] === 3 && A.stoneN === 0 && A.money > m0, A.money - m0);
W.rv.fac.store.done = false;
t('沒倉庫不能託運', typeof PY.rivira(A, { a: 'rv_ship' }) === 'string');
// 5. 遇襲：預告→開始→守住
W.rv.next = W.sec + 10; RV.rvHour();
t('預告', W.rv.raid && W.rv.raid.st === 'soon');
W.sec = W.rv.next + 1; RV.rvHour();
t('開始', W.rv.raid.st === 'on');
t('遇襲中不能捐', typeof (B.loc = { town: true }, RV.rvDonate(B, { k: 'inn', n: 1000 })) === 'string');
A.loc = { f: 17, zone: 'main' }; const am = A.money;
for (let i = 0; i < 45; i++) H.run('kill', A, { k: 'liger', n: '獠牙虎' });
t('守城計數', W.rv.raid.kills[A.id] === 45);
B.loc = { f: 10, zone: 'main' }; H.run('kill', B, { k: 'liger', n: '獠牙虎' });
t('B10 不算', !W.rv.raid.kills[B.id]);
W.sec = W.rv.raid.until + 1; RV.rvHour();
t('守住了', !W.rv.raid && W.rv.held === 1 && W.rv.fac.apoth.done);
t('謝禮', A.money - am === 45 * R.raid.pay, A.money - am);
t('第 1 次守城稱號', (A.wd.rvHoldN || 0) === 1 && (A.wd.rvT || []).includes('守過里維拉的人') && A.log.some((l) => /守過里維拉的人/.test(l.s)));
// 6. 沒守住：設施被毀（沒守住不加守城次數）
const hold0 = A.wd.rvHoldN;
W.rv.next = W.sec; RV.rvHour(); W.sec += 1; RV.rvHour(); t('第二次開始', W.rv.raid && W.rv.raid.st === 'on');
A.loc = { f: 17, zone: 'main' }; H.run('kill', A, { k: 'liger', n: '獠牙虎' });
W.sec = W.rv.raid.until + 1; W.rv.raid.npc = 0; RV.rvHour();
t('沒守住：藥草屋被毀', !W.rv.fac.apoth.done && W.rv.fac.apoth.m === Math.floor(apo.m * R.raid.lose), W.rv.fac.apoth.m);
t('沒守住不加次數', A.wd.rvHoldN === hold0);
t('重建新聞', W.news.some((n) => /重建/.test(n.s)));
t('藥水回到原價', PY.view((A.loc = { f: 18, zone: 'rivira' }, A)).rv.shop.find((s) => s.k === 'pot').price === Math.round(D.POTION.cost * 3.5));
// 7. 畫面資料
const hv = RV.rvView(A); t('rvView', hv.fac.length === R.fac.length && hv.fac[0].mats.length === 2 && (hv.titles || []).includes('守過里維拉的人'));
// 營業氣氛：全蓋好有 vibe；走進里維拉給一句日誌
for (const F of R.fac) { W.rv.fac[F.k].done = true; W.rv.fac[F.k].m = F.m; }
const hv2 = RV.rvView(A); t('營業氣氛 vibe', /真正的|蓋回來|燈/.test(hv2.vibe || '') && hv2.fac.every((f) => f.done && f.mood), hv2.vibe);
A.rvMood = 0; A.loc = { f: 18, zone: 'rivira' }; A.log = [];
RV.rvCampMood(A);
t('里維拉氣氛日誌', A.rvMood === 1 && A.log.some((l) => /里維拉/.test(l.s)), A.log.map((l) => l.s));
const nMood = A.log.length; RV.rvCampMood(A);
t('氣氛不重複', A.log.length === nMood);
H.run('town', A, false); t('回地面清氣氛旗', A.rvMood === 0);
// 遇襲氣氛：走進 B18／B16 給一句；同趟不重複；回地面清旗
{ W.rv.raid = { st: 'on', until: W.sec + 100, kills: {}, names: {}, npc: 0 };
  A.rvRaidMood = 0; A.loc = { f: 18, zone: 'rivira' }; A.log = [];
  RV.rvRaidMood(A);
  t('遇襲氣氛日誌', A.rvRaidMood === 1 && A.log.some((l) => /里維拉遇襲/.test(l.s)), A.log.map((l) => l.s));
  const nRaid = A.log.length; RV.rvRaidMood(A);
  t('遇襲氣氛不重複', A.log.length === nRaid);
  A.rvRaidMood = 0; A.loc = { f: 16, zone: 'main' }; A.log = [];
  RV.rvRaidMood(A);
  t('B16 遇襲氣氛', A.rvRaidMood === 1 && A.log.some((l) => /里維拉遇襲/.test(l.s)));
  W.rv.raid = { st: 'soon', at: W.sec + 10, kills: {}, names: {}, npc: 0 };
  A.rvRaidMood = 0; A.log = []; RV.rvRaidMood(A);
  t('預告中不唸遇襲氣氛', !A.rvRaidMood && !A.log.length);
  W.rv.raid = { st: 'on', until: W.sec + 100, kills: {}, names: {}, npc: 0 };
  A.rvRaidMood = 1; H.run('town', A, false);
  t('回地面清遇襲氣氛旗', A.rvRaidMood === 0);
  W.rv.raid = null;
}
// 第 5 次守城稱號（直接模擬累積）
{ A.wd.rvHoldN = 4; A.wd.rvT = ['守過里維拉的人']; A.log = [];
  W.rv.raid = { st: 'on', until: W.sec + 10, kills: { [A.id]: 40 }, names: { [A.id]: A.name }, npc: 0 };
  W.sec = W.rv.raid.until + 1; RV.rvHour();
  t('第 5 次守城稱號', A.wd.rvHoldN === 5 && (A.wd.rvT || []).includes('里維拉信得過的人') && A.log.some((l) => /里維拉信得過的人/.test(l.s)));
  const nTitle = A.log.filter((l) => /里維拉信得過的人/.test(l.s)).length;
  A.wd.rvHoldN = 4; W.rv.raid = { st: 'on', until: W.sec + 10, kills: { [A.id]: 40 }, names: { [A.id]: A.name }, npc: 0 };
  W.sec = W.rv.raid.until + 1; RV.rvHour();
  t('稱號不重複', A.wd.rvT.filter((x) => x === '里維拉信得過的人').length === 1 && A.log.filter((l) => /里維拉信得過的人/.test(l.s)).length === nTitle);
}
// 遇襲餘韻：結束後第一次走進里維拉給一句；每人每場一次
{ t('守住後有餘韻旗', W.rv.echo === 'held' && W.rv.echoN === W.rv.n, W.rv.echo);
  delete A.rvEchoN; A.rvTownEcho = null; A.loc = { f: 18, zone: 'rivira' }; A.log = [];
  RV.rvRaidEcho(A);
  t('守住餘韻日誌', A.rvEchoN === W.rv.echoN && A.log.some((l) => /撐過來|重蓋|清血/.test(l.s)), A.log.map((l) => l.s));
  const nEcho = A.log.length; RV.rvRaidEcho(A);
  t('餘韻不重複', A.log.length === nEcho);
  W.rv.raid = { st: 'on', until: W.sec + 10, kills: { [A.id]: 1 }, names: { [A.id]: A.name }, npc: 0 };
  W.sec = W.rv.raid.until + 1; W.rv.raid.npc = 0; RV.rvHour();
  t('沒守住餘韻旗', W.rv.echo === 'lost', W.rv.echo);
  delete A.rvEchoN; A.rvTownEcho = null; A.log = []; RV.rvRaidEcho(A);
  t('沒守住餘韻日誌', A.rvEchoN === W.rv.echoN && A.log.some((l) => /又來一次|重建|廢墟|碎片/.test(l.s)), A.log.map((l) => l.s));
}
// 參戰者回地面也有餘韻（進 B18 與回地面一場共用一次）
{ W.rv.raid = { st: 'on', until: W.sec + 10, kills: { [A.id]: 20 }, names: { [A.id]: A.name }, npc: 40 };
  A.loc = { f: 17, zone: 'main' }; delete A.rvEchoN; A.rvTownEcho = null; A.log = [];
  const money0 = A.money; W.sec = W.rv.raid.until + 1; RV.rvHour();
  t('參戰結束寫入 rvTownEcho', A.rvTownEcho && A.rvTownEcho.echoN === W.rv.echoN && A.rvTownEcho.held, A.rvTownEcho);
  const money1 = A.money; A.loc = { town: true }; A.log = [];
  H.run('town', A, false);
  t('回地面守城餘韻', !A.rvTownEcho && A.rvEchoN === W.rv.echoN && A.log.some((l) => /【里維拉】/.test(l.s) && /撐住了|公會門口/.test(l.s)), A.log.map((l) => l.s).filter((s) => /里維拉/.test(s)));
  t('回地面餘韻不加錢', A.money === money1, [A.money, money1, money0]);
  const nTown = A.log.filter((l) => /【里維拉】/.test(l.s) && /撐住了|公會門口/.test(l.s)).length;
  H.run('town', A, false);
  t('回地面餘韻不重複', A.log.filter((l) => /【里維拉】/.test(l.s) && /撐住了|公會門口/.test(l.s)).length === nTown);
  A.loc = { f: 18, zone: 'rivira' }; A.log = []; RV.rvRaidEcho(A);
  t('進 B18 不與回地面重複', !A.log.some((l) => /【里維拉】/.test(l.s)));
}
{ delete W.rv; const v0 = RV.rvView(A); t('未建設時 vibe 空', !v0.vibe, v0.vibe);
  const ui = fs.readFileSync(ROOT + '/public/world_ui.js', 'utf8');
  t('里維拉空狀態文案', ui.includes('什麼都還沒蓋') && ui.includes('捐錢或素材') && ui.includes('pempty'));
  t('日曆緊張空提示', ui.includes('各眷族相安無事') && ui.includes('戰爭遊戲') && ui.includes('pempty'));
  t('外面消息空提示', ui.includes('外面沒有新消息') && ui.includes('切磋或進攻') && ui.includes('pempty'));
  t('信箱空提示', ui.includes('沒有你的信') && ui.includes('活動結算') && ui.includes('pempty'));
  t('傳聞空提示', ui.includes('最近沒有傳聞') && ui.includes('特別強的個體') && ui.includes('pempty'));
  t('懸賞空提示', ui.includes('板子上空了') && ui.includes('護衛委託') && ui.includes('傳聞特別種') && ui.includes('pempty'));
  t('隊伍空狀態文案', fs.readFileSync(ROOT + '/public/party_ui.js', 'utf8').includes('點「編組」選家人一起下去'));
  const pui = fs.readFileSync(ROOT + '/public/party_ui.js', 'utf8');
  t('編組無人提示', pui.includes('先在眷族頁招募家人') && pui.includes('pempty'));
  t('邀請無人提示', pui.includes('也可以在上面用名字邀請') && pui.includes('pempty'));
  const shop = fs.readFileSync(ROOT + '/public/app.js', 'utf8');
  t('委託空狀態提示', shop.includes('布告欄上還沒有委託') && shop.includes('貼委託') && shop.includes('pempty'));
  const arts = fs.readFileSync(ROOT + '/public/arts_ui.js', 'utf8');
  t('戰術空清單提示', arts.includes('清單是空的：只會普攻') && arts.includes('加一格') && arts.includes('pempty'));
  t('換裝空狀態提示', shop.includes('還沒有換裝方案') && shop.includes('記住這套') && shop.includes('pempty'));
  const wui = fs.readFileSync(ROOT + '/public/world_ui.js', 'utf8');
  t('神意空狀態提示', wui.includes('本週神意還沒來') && wui.includes('pempty'));
  t('家人空狀態提示', wui.includes('家裡還沒有其他人') && wui.includes('貼招募告示') && wui.includes('pempty'));
  t('應徵空狀態提示', wui.includes('現在沒有人在應徵') && wui.includes('找人') && wui.includes('pempty'));
  t('偉業空狀態提示', shop.includes('最近刻在恩惠上的事蹟') && shop.includes('手冊「偉業」') && shop.includes('pempty'));
  t('同層無人提示', shop.includes('這一層現在沒有其他人') && shop.includes('編組') && shop.includes('pempty'));
  const arts2 = fs.readFileSync(ROOT + '/public/arts_ui.js', 'utf8');
  t('魔法欄空提示', arts2.includes('魔法欄是空的') && arts2.includes('魔導書') && arts2.includes('pempty'));
  t('書架空提示', arts2.includes('書架是空的') && arts2.includes('魔導書店') && arts2.includes('pempty'));
  t('流派空提示', arts2.includes('還沒點任何節點') && arts2.includes('流派點數') && arts2.includes('pempty'));
  t('任務做完提示', shop.includes('公會的任務都做完了') && shop.includes('懸賞板') && shop.includes('pempty'));
  t('下潛空提示', shop.includes('還沒下過地下城') && shop.includes('這一頁會記') && shop.includes('pempty'));
  t('背包空提示', shop.includes('背包是空的') && shop.includes('打怪會掉裝備') && shop.includes('pempty'));
  t('素材空提示', shop.includes('素材倉庫是空的') && shop.includes('訂做裝備') && shop.includes('pempty'));
  t('強化空提示', shop.includes('現在沒有能強化的裝備') && shop.includes('商店貨不能強化') && shop.includes('pempty'));
  t('樓層主排行空提示', pui.includes('還沒有人打中牠') && pui.includes('出手後排行') && pui.includes('pempty'));
  t('稱號空提示', wui.includes('還沒有稱號') && wui.includes('手冊「稱號」') && wui.includes('pempty'));
  t('設施空提示', wui.includes('還沒蓋任何設施') && wui.includes('捐建') && wui.includes('pempty'));
  t('眷族倉庫空提示', wui.includes('倉庫是空的') && wui.includes('家人狩獵') && wui.includes('搬回自己的倉庫') && wui.includes('pempty'));
  t('治療院空提示', wui.includes('現在沒有人受傷') && wui.includes('遠征帶傷') && wui.includes('pempty'));
  t('遠征計畫空提示', wui.includes('眷族最近沒有遠征的計畫') && wui.includes('pempty'));
  t('覺醒空提示', arts2.includes('經歷向的魔法都覺醒了') && arts2.includes('魔導書店') && arts2.includes('pempty'));
  t('裝備詳情空提示', shop.includes('點一件裝備看詳細') && shop.includes('分享到聊天') && shop.includes('pempty'));
  t('討伐報名空提示', pui.includes('還沒有人報名') && pui.includes('先登記') && pui.includes('pempty'));
  t('指揮官未帶隊提示', wui.includes('還沒帶過隊') && wui.includes('指揮紀錄') && wui.includes('pempty'));
  t('學區無參訪提示', wui.includes('今天沒有學生來你家參訪') && wui.includes('接待') && wui.includes('pempty'));
  t('大亂戰無交情提示', wui.includes('也沒有跟你有交情的') && wui.includes('客將') && wui.includes('pempty'));
  t('大亂戰未開場提示', wui.includes('還沒辦過大亂戰') && wui.includes('世界') && wui.includes('pempty'));
  t('裝備無屬性提示', shop.includes('這件沒有額外屬性') && shop.includes('強化') && shop.includes('pempty'));
  t('無加成提示', shop.includes('現在沒有額外加成') && shop.includes('眷族設施') && shop.includes('pempty')); }
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
