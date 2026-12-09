'use strict';
// 異端兒（world.js）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_pack_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const c = E.newChar('xa', 'xa', 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars.xa = c;
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, X = WM._xen, x = WM._wx(c);
c.lv = 3; c.st = { str: 600, end: 600, dex: 600, agi: 600, mag: 0 }; c.maxFloor = 20; c.loc = { f: 20, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.mons = [];
// 放過
x.offer = { k: 'xenos', xi: 0, t: 30 };
X.answerOffer(c, true, 'spare');
t('放過：信任 +1', X.xenD(c).t === 1 && X.xenW().trust === 1);
// 帶牠離開：一分鐘後信任 +2
x.offer = { k: 'xenos', xi: 1, t: 30 };
X.answerOffer(c, true, 'help');
t('護送開始、怪湧上來', !!x.xesc && c.mons.length >= 1, c.mons.length);
const p = E.stats(c);
for (let i = 0; i < 125; i++) { c.hp = p.maxhp; H.run('dungeonTick', c, p); }
t('護送成功：信任 +2', !x.xesc && X.xenD(c).t === 3, X.xenD(c).t);
// 打倒：偉業一次，信任下降
c.mons = []; const e0 = c.exc;
x.offer = { k: 'xenos', xi: 2, t: 30 };
X.answerOffer(c, true, 'kill');
const m = c.mons.find((q) => q.xen != null);
t('打倒：牠變成怪', !!m && /格羅斯/.test(m.n), m && m.n);
H.run('kill', c, m);
t('偉業 +1', c.exc === e0 + 1, `${e0} ${c.exc}`);
t('信任 -5、出賣 +1', X.xenD(c).t === -2 && X.xenW().betray === 1);
x.offer = { k: 'xenos', xi: 2, t: 30 }; X.answerOffer(c, true, 'kill'); const m2 = c.mons.find((q) => q.xen != null && q !== m); H.run('kill', c, m2);
t('偉業有冷卻', c.exc === e0 + 1);
// 伊可洛斯
X.xenD(c).intel = 2; X.xenD(c).seenF = { 20: 1, 22: 1 }; x.offer = null;
for (let i = 0; i < 20 && !x.offer; i++) X.ikelosAsk(c);
t('伊可洛斯來買情報', x.offer && x.offer.k === 'ikelos');
const m0 = c.money; X.answerOffer(c, true);
t('賣了拿錢、出賣增加', c.money > m0 && X.xenW().betray === 4 && X.xenD(c).intel === 0);
t('出賣後樓層安靜', X.xenW().hide && X.xenW().hide[20] > W.sec && X.xenW().hide[22] > W.sec, JSON.stringify(X.xenW().hide));
// 劇情
X.xenW().betray = 10; const n0 = W.news[W.news.length - 1]; WM._hourly();
t('出賣累積到門檻：新聞', X.xenW().arc >= 1 && W.news.indexOf(n0) < W.news.length - 1);
X.xenD(c).t = 5; x.offer = null; x.xesc = null; const L = { lord: 27, n: '雙頭水蛇', hp: 10000, maxhp: 10000 }; c.mons = [L];
for (let i = 0; i < 40; i++) H.run('dungeonTick', c, p);
t('信任夠：樓層主戰有異端兒幫忙', L.hp < 10000, L.hp);
// Z6：地上可選大事件
{ X.xenW().trust = 15; X.xenW().done = {}; X.xenW().pend = []; X.xenW().arc = 0; X.xenD(c).met = 1; X.xenD(c).gSeen = {};
  WM._hourly(); t('信任門檻：新聞＋待回應', (X.xenW().pend || []).includes(0), X.xenW().pend);
  c.loc = { town: true }; x.offer = null; X.xenosTown(c);
  t('地面觸發 xenosG', x.offer && x.offer.k === 'xenosG' && x.offer.i === 0, x.offer);
  const t0 = X.xenD(c).t, tw = X.xenW().trust;
  X.answerOffer(c, true, 'shelter');
  t('包庇：信任上升、有信', X.xenD(c).t > t0 && X.xenW().trust > tw && (c.wd.inbox || []).some((m) => /異端兒/.test(m.s || m)));
  t('同一檔不重複', (X.xenosTown(c), !x.offer || x.offer.k !== 'xenosG' || x.offer.i !== 0));
}
// K2→G-2：信任夠告訴你縫在哪；人到位就找到
{
  const F = require(ROOT + '/src/fun');
  X.xenD(c).t = 4; X.xenD(c).room = null; c.maxFloor = 25; c.loc = { f: 20, zone: 'main' }; c.state = 'hunt'; c.mons = [];
  F.init(c); c.log = [];
  t('提示縫隙', X.xenosRoomTip(c, X.XENOS[0]) && !!X.xenD(c).room && /後面有縫/.test((c.log.slice(-1)[0] || {}).s || ''), X.xenD(c).room);
  const tip = X.xenD(c).room;
  c.loc = { f: tip.f, zone: tip.zone === 'main' ? (D => { const F = D.FLOORS[tip.f]; const a = (F.areas || []).find((x) => x.k !== tip.zone && !x.lord); return a ? a.k : tip.zone; })(require(ROOT + '/src/data')) : 'main' };
  if (c.loc.zone !== tip.zone) {
    X.xenosRoomNudge(c);
    t('錯區提一次', tip.said === 1 && c.log.some((l) => /縫隙/.test(l.s)));
    X.xenosRoomNudge(c);
    t('錯區不重複唸', tip.said === 1);
  } else t('錯區提一次', true); // 只有一個區就略過
  c.loc = { f: tip.f, zone: tip.zone }; c.ev.cd = 0; c.ev.cur = null; c.ev.ask = null; c.mons = [];
  const m0 = c.money, g0 = c.bag['金核'] || 0, n0 = c.log.length;
  F.tick(c, E.stats(c));
  t('到位發現房間', !X.xenD(c).room && (c.money > m0 || (c.bag['金核'] || 0) > g0 || (c.ev.cur && c.ev.cur.k === 'elite') || c.log.slice(n0).some((l) => /隱藏的房間|後面的縫|沒有說錯/.test(l.s))), c.log.slice(n0).map((l) => l.s).join('|'));
  t('文案提到提示', c.log.slice(n0).some((l) => /照著|沒有說錯|後面的縫/.test(l.s)), c.log.slice(n0).map((l) => l.s).join('|'));
}
// 地面禮物交換
{
  const cmd = (m) => H.first('command', c, m);
  c.loc = { town: true }; c.money = 10000; X.xenD(c).t = 4; X.xenD(c).tradeAt = 0; X.carryOf(c).food = 0;
  t('地面買乾糧', cmd({ a: 'w_carry', k: 'food' }) === null && X.carryOf(c).food === 1);
  c.loc = { f: 20, zone: 'main' }; x.offer = { k: 'xenos', xi: 5, t: 30 }; // 拉烏爾
  const b0 = c.bag['蒼晶'] || 0, t0 = X.xenD(c).t;
  t('可交換', X.xenosTradeOk(c));
  X.answerOffer(c, true, 'trade');
  t('換到蒼晶、信任 +1、乾糧 −1', (c.bag['蒼晶'] || 0) > b0 && X.xenD(c).t === t0 + 1 && X.carryOf(c).food === 0);
  t('冷卻中不能再換', !X.xenosTradeOk(c) && typeof X.xenosTrade(c, X.XENOS[0]) === 'string');
  X.xenD(c).tradeAt = 0; X.carryOf(c).book = 1; X.xenD(c).t = 4;
  t('圖畫書要信任 5', !X.xenosTradeOk(c));
  X.xenD(c).t = 5; t('圖畫書信任夠', X.xenosTradeOk(c));
}
// 換物人情：第 3 次認出、第 8 次稱號
{ X.xenD(c).t = 5; X.xenD(c).tradeAt = 0; X.xenD(c).tradeN = 2; X.carryOf(c).food = 1; c.loc = { f: 20, zone: 'main' }; c.log = [];
  X.xenosTrade(c, X.XENOS[0]);
  t('第 3 次認出', X.xenD(c).tradeN === 3 && c.log.some((l) => /又是你/.test(l.s)));
  X.xenD(c).tradeAt = 0; X.xenD(c).tradeN = 7; X.carryOf(c).food = 1; c.wd.xenT = (c.wd.xenT || []).filter((x) => x !== '帶禮物下來的人');
  X.xenosTrade(c, X.XENOS[1]);
  t('第 8 次稱號', X.xenD(c).tradeN === 8 && (c.wd.xenT || []).includes('帶禮物下來的人') && c.log.some((l) => /帶禮物下來的人/.test(l.s)));
  const nGift = c.log.filter((l) => /帶禮物下來的人/.test(l.s)).length;
  X.xenD(c).tradeAt = 0; X.xenD(c).tradeN = 7; X.carryOf(c).food = 1;
  X.xenosTrade(c, X.XENOS[2]);
  t('換物稱號不重複', c.wd.xenT.filter((x) => x === '帶禮物下來的人').length === 1 && c.log.filter((l) => /帶禮物下來的人/.test(l.s)).length === nGift);
}
// 高潮：被逼上地面、選邊站
{
  X.xenW().raid = null; X.xenW().done = { 0: 1, 1: 1 }; X.xenW().pend = []; X.xenW().trust = 50; X.xenW().betray = 5; X.xenW().arc = 2;
  const n0 = W.news[W.news.length - 1]; WM._hourly();
  t('高潮開始', X.xenW().raid && X.xenW().raid.st === 'on' && W.news.slice(W.news.indexOf(n0) + 1).some((n) => /東區|圍捕|選邊/.test(n.s)), [X.xenW().raid && X.xenW().raid.st, W.news.slice(W.news.indexOf(n0) + 1).map((n) => n.s)]);
  c.loc = { town: true }; x.offer = null; X.xenD(c).met = 1; X.xenD(c).t = 3; X.xenW().raid.seen = {};
  X.xenosTown(c);
  t('地上選邊 offer', x.offer && x.offer.k === 'xenosRaid', x.offer);
  const t0 = X.xenD(c).t, tw = X.xenW().trust;
  X.answerOffer(c, true, 'shelter');
  t('藏匿：信任上升', X.xenD(c).t > t0 && X.xenW().trust > tw && !!X.xenW().raid.help[c.id]);
  X.xenW().raid.until = 0; c.xenEchoAt = 0; c.log = []; X.xenosRaidHour();
  const R = X.xenW().raid;
  t('高潮收尾新聞', R.st === 'done' && W.news.some((n) => /東區的一夜/.test(n.s)));
  t('落幕設 echo', R.echo === 1 && R.outcome === 'help' && R.echoDay === WM.clock().day, R);
  t('藏匿餘韻', c.xenEchoAt === R.echoDay && c.log.some((l) => /門縫那張紙條還在|我們還在/.test(l.s)), c.log.map((l) => l.s).filter((s) => /異端兒/.test(s)).slice(-2));
  const nEcho = c.log.filter((l) => /門縫那張紙條還在|鐵籠拖過|朝你看一眼|籠子是空的|籠子抬走了|誰也不確定/.test(l.s)).length;
  H.run('town', c); t('異端兒餘韻不重複', c.log.filter((l) => /門縫那張紙條還在|鐵籠拖過|朝你看一眼|籠子是空的|籠子抬走了|誰也不確定/.test(l.s)).length === nEcho);
  const day = WM.clock().day;
  const c2 = E.newChar('xe2', 'xe2', 'dagger'); c2.online = true; c2.loc = { town: true }; world.chars.xe2 = c2; c2.wd = WM._api().wdOf(c2); c2.xenEchoAt = 0; c2.log = [];
  R.help = {}; R.hunt = {}; R.seen = {}; R.outcome = 'help'; H.run('town', c2);
  t('路過餘韻', c2.xenEchoAt === day && c2.log.some((l) => /籠子是空的|鬆了口氣/.test(l.s)), c2.log.map((l) => l.s));
  R.outcome = 'hunt'; c2.xenEchoAt = 0; c2.log = []; X.xenRaidEcho(c2);
  t('圍捕結局路過', c2.log.some((l) => /籠子抬走了|安靜得可怕/.test(l.s)));
  R.help = {}; R.hunt = { [c.id]: 1 }; R.seen = {}; c.xenEchoAt = 0; c.log = []; X.xenRaidEcho(c);
  t('圍捕餘韻', c.log.some((l) => /鐵籠拖過石板/.test(l.s)));
  R.help = {}; R.hunt = {}; R.seen = { [c.id]: 1 }; c.xenEchoAt = 0; c.log = []; X.xenRaidEcho(c);
  t('見過袖手餘韻', c.log.some((l) => /朝你看一眼/.test(l.s)));
  const c3 = E.newChar('xe3', 'xe3', 'bow'); c3.online = true; c3.loc = { f: 20, zone: 'main' }; world.chars.xe3 = c3; c3.wd = WM._api().wdOf(c3); c3.xenEchoAt = 0; c3.log = [];
  R.outcome = 'empty'; R.help = {}; R.hunt = {}; R.seen = {}; H.run('town', c3, false);
  t('地城不唸', !c3.xenEchoAt);
  c3.loc = { town: true }; H.run('town', c3, false);
  t('回地面補唸', c3.xenEchoAt === day && c3.log.some((l) => /誰也不確定昨晚/.test(l.s)));
  R.echoDay = day - 2; c3.xenEchoAt = 0; c3.log = []; H.run('town', c3, false);
  t('異端兒過期不唸', !c3.xenEchoAt && !c3.log.some((l) => /東區/.test(l.s)));
}
// 信任里程碑稱號（看過的最高信任）
{ c.wd.xenT = []; X.xenD(c).peak = 0; X.xenD(c).t = 5; X.xenTrustTitle(c);
  t('信任 5 稱號', (c.wd.xenT || []).includes('地下的朋友') && c.log.some((l) => /地下的朋友/.test(l.s)));
  X.xenD(c).t = 3; X.xenTrustTitle(c);
  t('掉信任不丟稱號', (c.wd.xenT || []).includes('地下的朋友') && X.xenD(c).peak >= 5);
  X.xenD(c).t = 10; X.xenTrustTitle(c);
  t('信任 10 稱號', (c.wd.xenT || []).includes('縫隙那邊的人'));
  const n = c.log.filter((l) => /縫隙那邊的人/.test(l.s)).length;
  X.xenTrustTitle(c);
  t('稱號不重複', c.wd.xenT.filter((x) => x === '縫隙那邊的人').length === 1 && c.log.filter((l) => /縫隙那邊的人/.test(l.s)).length === n);
}
console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
