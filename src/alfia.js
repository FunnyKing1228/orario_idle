'use strict';
// 一次性的事件（使用者 12-09）：黑卡蒂眷族向「步槍兵彭梓育」所在的眷族發起戰爭遊戲，
// 派出 Lv.7 的阿爾霏亞。不能拒絕、他一定要上場（開打後不能下地城、不能改宗，等他上線就被帶進鬥技場）；
// 他會看著她發動「絕滅・奉告祈禱」。輸了的結果只有一個：他本人改宗到黑卡蒂。打完阿爾霏亞就離開歐拉麗。
const H = require('./hooks');
const X = () => require('./world')._api();
const TARGET = '步槍兵彭梓育';
const AL = { n: '阿爾霏亞', lv: 7, fam: 'hecate', prep: .5, skill: '絕滅・奉告祈禱', newsDelay: 70 };
const WN = { spear: '長槍', sword: '劍', dagger: '短刀', heavy: '大劍', staff: '法杖', bow: '弓', fist: '拳套' };

const S = () => { const W = X().W; return (W && W.alfia) || null; }; // 世界還沒載入（單元測試）時什麼都不做
const target = () => X().chars().find((c) => c.name === TARGET) || null;
const isTarget = (c) => { const s = S(); return !!(s && c && s.id === c.id && s.st !== 'done'); };

function declare(c) {
  const A = X(), W = A.W, d = A.wdOf(c);
  if (!require('./worlddata').FAMS[AL.fam]) A.addFam(AL.fam); // 黑卡蒂眷族還沒在城裡成立的話，先成立
  const from = d.god || null;
  W.alfia = { id: c.id, st: 'decl', from, at: W.sec + A.DAY * AL.prep, t0: W.sec };
  const fN = from ? A.famN(from) : '無所屬的冒險者';
  A.addNews(`【戰爭遊戲】${A.famN(AL.fam)}向${fN}宣戰！黑卡蒂只提了一個條件：「讓 ${c.name} 出來。」神會當場批准，不得拒絕。`, 'war', true);
  A.addNews(`黑卡蒂眷族的陣中，聽說來了一個沒人見過的女人。灰色長髮，總是閉著眼睛。`, 'war');
  A.inbox(c, `【戰爭遊戲】${A.famN(AL.fam)}指名要你出戰。神會已經批准了——這一場，你不能拒絕，也逃不掉。大約半天後開打。`, 'danger ev');
  d.ver++; W.ver++;
}
function startFight() {
  const A = X(), s = S(); s.st = 'fight';
  const c = target(); const n = c ? c.name : TARGET;
  A.addNews(`【戰爭遊戲】${A.famN(AL.fam)}對${s.from ? A.famN(s.from) : n}——鬥技場的看台坐滿了人，大家都在等 ${n} 出場。`, 'war', true);
  if (c) A.inbox(c, `【戰爭遊戲】開打了。一回到地面，你就會被押進鬥技場。`, 'danger ev');
}
// 他上線了：在地下城就被帶回地面；在地面就開打
function pull(c) {
  const A = X(), E = require('./engine');
  if (!c.online) return;
  if (!c.loc.town || c.trip) {
    if (!c.loc.town && !c.trip) { H.api.log(c, 'danger ev', '【戰爭遊戲】公會的使者在地下城找到了你：「神會的命令。現在，跟我回去。」'); E.toTown(c); }
    return;
  }
  duel(c);
}
function scene(c) {
  const A = X(), w = WN[c.wt] || WN[(require('./data').WEAP[c.weapon] || {}).t] || '武器', lv = c.lv || 1, me = c.name;
  const from = S().from ? A.famN(S().from) : '他自己';
  return [
    { s: '鬥技場的鐘響了一聲。全城的人都擠在看台上。', w: 2200 },
    { s: `${A.famN(AL.fam)}的陣地裡，只走出一個人。灰色的長髮，閉著眼睛，一身黑色的禮服。`, w: 2800 },
    { s: `「${A.famN(AL.fam)}，${AL.n}。Lv.${AL.lv}。」——主持人念出這個等級的時候，聲音在發抖。`, w: 2800 },
    { s: `${from}那一邊，被指名的 ${me}（Lv.${lv}）握緊了${w}。`, w: 2400 },
    { s: `${me} 衝了上去。${w}全力揮出——她連眼睛都沒睜開，只偏了一下頭。`, w: 2600 },
    { s: '第二下、第三下。每一次都停在她面前一指的地方，像撞上一堵看不見的牆。', w: 2600 },
    { s: '「……吵死了。」', c: 'al-say', w: 2400 },
    { s: '她只輕輕抬起一手，看台上的喧囂瞬間像被掐斷了喉嚨，整座鬥技場靜得能聽見沙礫滾落。', w: 2800 },
    { s: '「鐘啊，為逝去的人而鳴——」', c: 'al-chant', w: 2600 },
    { s: '「把喧囂埋進灰裡，把祈禱還給天上。」', c: 'al-chant', w: 2600 },
    { s: '「此身即是終焉之鐘；此聲，即是最後的告解——」', c: 'al-chant', w: 3000 },
    { s: `「——${AL.skill}。」`, c: 'al-cast', w: 3600 },
    { s: '鐘聲。不是一聲，是成千上萬聲同時落下。', c: 'al-boom', w: 3000 },
    { s: '看台上的人全都捂住了耳朵。鬥技場的地面一圈一圈裂開，石板碎成白色的粉。', w: 3000 },
    { s: `${me} 連喊都來不及喊，就被那片聲音吞了進去。`, w: 2800 },
    { s: `塵埃落下。他倒在場地中央，${w}脫手飛到了好幾公尺外。`, w: 2800 },
    { s: `${AL.n}轉過身，往場外走。「……就這樣。」`, c: 'al-say', w: 2800 },
    { s: `【戰爭遊戲結果】${A.famN(AL.fam)} 勝。依照約定，${me} 改宗到${A.famN(AL.fam)}。`, c: 'al-res', w: 2600 },
    { s: '黑卡蒂笑著走過來：「歡迎來到十字路口。接下來的一個月，你哪裡都去不了喔。」', w: 1500 },
  ];
}
function duel(c) {
  const A = X(), W = A.W, d = A.wdOf(c), s = S();
  const lines = scene(c);
  s.st = 'done'; s.doneAt = W.sec;
  d.alfiaScene = { t: W.sec, lines };
  for (const l of lines) H.api.log(c, l.c === 'al-res' ? 'feat' : 'ev', l.s);
  const old = d.god;
  A.joinFam(c, AL.fam, false);
  d.convAt = W.sec + A.DAY * A.CONV_DAYS;
  // 號外等演出播完才發（不然畫面上方的跑馬燈會先劇透）：他按下關閉、或約 70 秒後，先到先發
  s.news = [`【號外】戰爭遊戲：${A.famN(AL.fam)}的${AL.n}（Lv.${AL.lv}）一招「${AL.skill}」結束了比賽。${c.name}${old ? `（原${A.famN(old)}）` : ''}依照約定改宗到${A.famN(AL.fam)}。`,
    `那個叫${AL.n}的女人，當天晚上就離開了歐拉麗。沒有人知道她從哪裡來、又往哪裡去。`];
  s.newsAt = W.sec + AL.newsDelay;
  d.ver++; W.ver++;
}
function flushNews() {
  const s = S(); if (!s || !s.news) return;
  const A = X(); for (const t of s.news) A.addNews(t, 'war', true);
  s.news = null; s.newsAt = null; A.W.ver++;
}
H.on('worldHour', () => {
  const A = X(), W = A.W, s = S();
  if (!s) { const c = target(); if (c) declare(c); return; }
  if (s.news && W.sec >= s.newsAt) flushNews();
  if (s.st === 'decl' && W.sec >= s.at) startFight();
  if (s.st === 'fight') { const c = X().chars().find((o) => o.id === s.id); if (c) pull(c); }
});
// 他一回到地面（或上線）就開打，不用等整點
H.on('town', (c) => { const s = S(); if (s && s.st === 'fight' && s.id === c.id && c.online) duel(c); });
// 開打後不能下地城；宣戰後不能改宗
H.on('dunBlock', (c) => { const s = S(); return s && s.st === 'fight' && s.id === c.id ? '神會的人守在巴別塔門口：「戰爭遊戲還沒打。你哪裡也不准去。」' : undefined; });
H.on('convBlock', (c) => (isTarget(c) ? '你被指名參加戰爭遊戲了，現在不能改宗。' : undefined));
function view(c) {
  const s = S(), d = X().wdOf(c);
  return d.alfiaScene ? { t: d.alfiaScene.t, lines: d.alfiaScene.lines } : null;
}
module.exports = { AL, TARGET, S, view, declare, startFight, duel, pull, flushNews };
