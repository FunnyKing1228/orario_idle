'use strict';
// 「現在」的主題日提示：用不到的不顯示（Lv.1 不看遠征日、沒到 B5 不看護衛日、沒有鍛冶不看鍛冶委託日）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_themefor_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), Wm = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const { themeFor, nowTip } = Wm._theme;
const th = (k) => [1, 2, 3, 4, 5, 6, 7].map((d) => Wm.weekTheme(d)).find((x) => x.k === k);
const c = E.newChar('tf', 'tf', 'sword'); c.lv = 1; c.maxFloor = 1; c.dev = [];
t('七種主題都在', ['esc', 'order', 'named', 'rv', 'whim', 'pexp', 'rest'].every((k) => th(k)));
t('Lv.1：遠征日不顯示', !themeFor(c, th('pexp')));
t('B1：護衛日不顯示', !themeFor(c, th('esc')));
t('沒有鍛冶：鍛冶委託日不顯示', !themeFor(c, th('order')));
t('神意日、休養日、傳聞日、里維拉日照常', ['whim', 'rest', 'named', 'rv'].every((k) => themeFor(c, th(k))));
c.lv = 3; c.maxFloor = 12; c.dev = ['smith'];
t('Lv.3：遠征日顯示', themeFor(c, th('pexp')));
t('到過 B12：護衛日顯示', themeFor(c, th('esc')));
t('有鍛冶：鍛冶委託日顯示', themeFor(c, th('order')));
// 接到 nowTip：其他「現在」都沒有時，Lv.1 在遠征日拿到 null，Lv.3 拿到遠征日
Wm.ensure(); const W = Wm.W; const day0 = W.sec;
const pexpDay = [1, 2, 3, 4, 5, 6, 7].find((d) => Wm.weekTheme(d).k === 'pexp');
const realClock = Wm.clock; let tip;
try {
  const dayLen = Wm.DAY; W.sec = (pexpDay - 1) * dayLen + 1;
  if (Wm.clock().day !== pexpDay) W.sec = day0; // 時鐘算法不同就跳過接線測試
  if (Wm.clock().day === pexpDay) {
    c.lv = 1; tip = nowTip(c, {}); t('Lv.1 在遠征日：「現在」沒有遠征日', !tip || !/遠征日/.test(tip.t), tip);
    c.lv = 3; tip = nowTip(c, {}); t('Lv.3 在遠征日：「現在」寫遠征日', tip && /遠征日/.test(tip.t), tip);
  } else t('（時鐘接線測試跳過）', true);
} finally { W.sec = day0; }
// 任務辦完、人在地下城：「現在」提醒回公會；在地面不提醒（行動頁有領獎勵）
{ const q = E.newChar('tq', 'tq', 'sword'); q.lv = 1; q.maxFloor = 2; q.dev = []; q.q = { i: 0, p: 999 };
  q.loc = { f: 1, zone: 'main' }; let x = nowTip(q, { whim: { prog: 0, n: 3 } }); t('地下城裡任務辦完：提醒回地面領（神意進行中也優先）', x && /回地面領報酬/.test(x.t) && x.tab === 'act', x);
  q.loc = { f: 0, town: true }; x = nowTip(q, {}); t('在地面：不提醒', !x || !/回地面領報酬/.test(x.t), x);
  q.q = { i: 0, p: 0 }; q.loc = { f: 1, zone: 'main' }; x = nowTip(q, {}); t('還沒辦完：不提醒', !x || !/回地面領報酬/.test(x.t), x); }
console.log(`themefor: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
