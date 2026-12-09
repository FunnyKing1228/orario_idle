'use strict';
// 有樓層主的樓層：探索找的是樓層主的房間，打倒才能下去（使用者 12-08）
// 深層三王改全城 raid（同歌利亞）：誰打倒都行
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_lordgate_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), B = require(ROOT + '/src/boss'), RB = require(ROOT + '/src/raidboss');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const mk = (f) => { const c = E.newChar('lg' + f, 'lg' + f, 'sword'); c.lv = 5; c.maxFloor = f; c.loc = { f, zone: 'main' }; c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; return c; };
const logHas = (c, re) => c.log.some((l) => re.test(l.s || ''));

// 1. 深層全城王（B27）：探索滿了 → 找到牠的巢，不是樓梯；別人打倒才通
{ RB._reset(27); RB._bag(27).S.alive = true;
  const c = mk(27), LD = D.LORDS[27], room = D.areaOf(27, LD.zone).n;
  E.explore(c, 27, D.exploreNeed(27) * 2);
  t('B27：沒有直接找到樓梯', c.maxFloor === 27);
  t('B27：找到樓層主的巢', c.lordHint && c.lordHint[27] && logHas(c, new RegExp(room)));
  { const st = E.view(c).stair; t('畫面：探索找的是樓層主的房間（全城戰）', st.lord && st.lord.found && st.lord.shared && st.lord.room === room, st); }
  E.explore(c, 27, D.exploreNeed(27) * 2); t('再怎麼探索也過不去', c.maxFloor === 27);
  // 別人把牠打倒了 → 下一次探索就通
  RB._bag(27).S.alive = false; E.explore(c, 27, 1);
  t('B27 全城王倒下後就過得去', c.maxFloor >= 28, c.maxFloor);
  t('B27 passable', B.passable(27)); }
// 2. 還沒找到的時候：畫面上也標樓層主的房間
{ RB._reset(37); RB._bag(37).S.alive = true;
  const c = mk(37); E.explore(c, 37, 1); const st = E.view(c).stair; t('B37 還在找：畫面標樓層主的房間（還沒找到）', st.lord && !st.lord.found && st.lord.shared && st.lord.alive === 1, st); }
// 2b. 王已倒、探索還沒滿：畫面要說「已被打倒」，不要變成普通找樓梯
{ RB._reset(37); RB._bag(37).S.alive = false;
  const c = mk(37); c.explore = { 37: Math.floor(D.exploreNeed(37) * .04) }; c.lordHint = { 37: 1 };
  const st = E.view(c).stair;
  t('B37 王倒了仍標樓層主', st.lord && st.lord.alive === 0 && st.lord.n && st.pct < 30, st);
  const ui = fs.readFileSync(ROOT + '/public/app.js', 'utf8');
  t('側欄文案區分王已倒', /已被打倒（現在不在）/.test(ui) && /還得摸清往下的路/.test(ui)); }
// 3. B17 的歌利亞：還活著 → 找到嘆息大廳、過不去
{ B._reset && B._reset(); B._state().alive = true;
  const c = mk(17); E.explore(c, 17, D.exploreNeed(17) * 2);
  t('B17：歌利亞還在，沒有找到往下的路', c.maxFloor === 17);
  t('B17：找到嘆息大廳', c.lordHint && c.lordHint[17] && logHas(c, /嘆息大廳/));
  { const st = E.view(c).stair; t('畫面：歌利亞擋路（大家一起打的）', st.lord && st.lord.found && st.lord.shared, st); }
  B._state().alive = false; E.explore(c, 17, 1);
  t('歌利亞倒下後就過得去', c.maxFloor >= 18, c.maxFloor);
  const c2 = mk(17); E.explore(c2, 17, D.exploreNeed(17)); t('歌利亞不在：照舊找到樓梯', c2.maxFloor >= 18); }
console.log(`lordgate: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
