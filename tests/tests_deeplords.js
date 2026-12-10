'use strict';
// 深層樓層主（B27／37／49 全城共用）：大眷族遠征隊路過時順手打倒；一層一層來；越深越久才重生（使用者 12-09）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_deeplords_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), BO = require(ROOT + '/src/boss'), RB = require(ROOT + '/src/raidboss'), PD = require(ROOT + '/src/partydata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let s = 7; E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, G = WM._gol, X = WM._exp;
BO._state().alive = false; // 歌利亞已倒，專心看深層
for (const f of G.DEEP_LORD_F) RB._bag(f).S.bornAt = -1e12;
t('一開始深層王都在', G.DEEP_LORD_F.every((f) => BO.api.alive(f)));
const R = [PD.GOLIATH, ...G.DEEP_LORD_F.map((f) => PD.SHARED_LORDS[f])].map((x) => x.respawnDays);
t('越深越久才重生（歌利亞 < 雙頭 < 烏戴歐斯 < 巴洛爾 < 深淵之瞳）', R.every((d, i) => i === 0 || d > R[i - 1]), R);
// 甘尼許的遠征（目標 B30）：只會經過 B27
W.exp = { ganesha: { st: 'away', g17: true, target: 30, at: 999, lordAt: 0 } };
for (let h = 0; h < 60 && BO.api.alive(27); h++) { W.sec += WM.HOUR; X.expHour(); }
t('目標 B30 的遠征：打倒了 B27 的雙頭', !BO.api.alive(27));
for (let h = 0; h < 60; h++) { W.sec += WM.HOUR; X.expHour(); }
t('目標 B30 的遠征：不會去碰 B37、B49、B60', BO.api.alive(37) && BO.api.alive(49) && BO.api.alive(60));
t('上了討伐新聞', W.news.some((n) => /遠征隊在 B27 擊敗了樓層主/.test(n.s)));
// 洛基的遠征（目標 B55）：一路打到 B49，而且照順序（還碰不到 B60）
const order = []; const n0 = W.news[W.news.length - 1];
W.exp = { loki: { st: 'away', g17: true, target: 55, at: 999, lordAt: 0 } };
for (let h = 0; h < 200 && (BO.api.alive(37) || BO.api.alive(49)); h++) { W.sec += WM.HOUR; X.expHour(); for (const f of [37, 49]) if (!BO.api.alive(f) && !order.includes(f)) order.push(f); }
t('目標 B55 的遠征：B37、B49 都打倒了', !BO.api.alive(37) && !BO.api.alive(49));
t('目標 B55 打不到 B60', BO.api.alive(60));
t('一層一層來（先 37 再 49）', order.join() === '37,49', order);
t('打不過時只上一則「擋下來」新聞', W.news.slice(W.news.indexOf(n0) + 1).filter((n) => /被「[^」]+」擋了下來/.test(n.s)).length <= 2);
t('倒下的王全城過得去', [27, 37, 49].every((f) => BO.passable(f)));
t('還沒打到的 B60 仍擋路', BO.api.alive(60) && !BO.passable(60));
// 剛重生的窗口：遠征隊不搶
RB._bag(27).S.alive = true; RB._bag(27).S.hp = RB._bag(27).S.maxhp; RB._bag(27).S.bornAt = Date.now() / 1000;
const pnow = require(ROOT + '/src/party').now; RB._bag(27).S.bornAt = pnow();
t('剛重生：遠征隊不打（grace）', G.lordKill('loki', 27, {}) === false && BO.api.npcNo === 'grace', BO.api.npcNo);
// 世界看板要列全部共用樓層主（不只歌利亞 B17）
{ const board = G.lordsBoard();
  t('看板樓層含 17／27／37／49／60／70', board.map((x) => x.f).join() === '17,27,37,49,60,70', board.map((x) => x.f));
  t('看板依樓層排序', board.every((x, i) => !i || x.f > board[i - 1].f), board.map((x) => x.f));
  t('看板有名字與死活', board.every((x) => x.n && typeof x.alive === 'boolean'), board);
  const ui = fs.readFileSync(ROOT + '/public/world_ui.js', 'utf8');
  t('世界 UI 用 C.lords 列多隻', /C\.lords/.test(ui) && /join\('<br>'\)/.test(ui));
  // 看板改 lords 時不可漏掉 cal.stat（城市日曆會讀 C.stat.lvups）
  const c = E.newChar('lb', 'lb', 'sword'); c.loc = { town: true }; world.chars.lb = c;
  c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
  const hv = WM._pvp.heavyView(c);
  t('heavyView.cal 仍帶 stat', hv.cal && hv.cal.stat && typeof hv.cal.stat.lvups === 'number', hv.cal && hv.cal.stat);
  t('heavyView.cal 仍帶 lords', !!(hv.cal && hv.cal.lords && hv.cal.lords.length === 6), hv.cal && hv.cal.lords && hv.cal.lords.map((x) => x.f));
}
console.log(`deeplords: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
