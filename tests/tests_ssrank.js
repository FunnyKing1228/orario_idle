'use strict';
// 眷族等級 SS（使用者 12-08：要有 SS 展現真正大工會的霸主地位）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_ssrank_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
// 舊世界：洛基、芙蕾雅還在 S
fs.writeFileSync(process.env.DATA_DIR + '/world.json', '');
const world = { chars: {} };
const c = E.newChar('ss', 'ss', 'sword'); c.loc = { town: true }; world.chars.ss = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api();
t('SS 在等級表最上面', WD.FRANK[WD.FRANK.length - 1][0] === 'SS' && WD.FRANK_GATE.SS);
t('新世界：洛基、芙蕾雅是 SS', ['loki', 'freya'].every((k) => A.famState(k).pts >= 100000));
// 舊存檔的移轉
{ W.ssMig = 0; A.famState('loki').pts = 53809; A.famState('freya').pts = 55016;
  const f = process.env.DATA_DIR; H.run('worldSave', f); H.run('worldLoad', f, world);
  const W2 = WM.W, A2 = WM._api();
  t('舊世界：洛基補到 SS（多出的點數保留）', A2.famState('loki').pts === 112000 + 1809, A2.famState('loki').pts);
  t('舊世界：芙蕾雅補到 SS', A2.famState('freya').pts >= 118000);
  t('只補一次', W2.ssMig === 1);
  A2.famState('loki').pts = 1000; H.run('worldSave', f); H.run('worldLoad', f, world); t('補過就不再補', WM._api().famState('loki').pts === 1000); }
const A3 = WM._api();
// 越上面越難爬
{ const X = WM._ml; const s = A3.famState('ganesha');
  s.pts = 1000; X.famPts('ganesha', 100); t('低階：點數照加', s.pts === 1100, s.pts);
  s.pts = 30000; X.famPts('ganesha', 100); t('A：打六折', s.pts === 30060, s.pts);
  s.pts = 60000; X.famPts('ganesha', 100); t('S：打四折', s.pts === 60040, s.pts);
  s.pts = 60000; X.famPts('ganesha', -100); t('扣點不打折', s.pts === 59900, s.pts); }
// 小眷族的家人不夠強：點數到了也停在 S 以下
{ A3.famState('loki').pts = 112000; const L = WM._pvp.heavyView(c).fams; t('名冊：洛基、芙蕾雅標 SS', L && ['loki', 'freya'].every((k) => (L.find((f) => f.k === k) || {}).rank === 'SS'), L && L.map((f) => f.k + f.rank).join(' ')); }
{ const s = A3.famState('hestia'); s.pts = 200000; c.wd.god = 'hestia'; const my = WM._pvp.heavyView(c).my;
  t('小眷族：家人不夠強就不是 SS', my && my.rank !== 'SS', my && my.rank); }
// 稅率表有 SS
t('稅率有 SS', WM._up.TAX_R.SS != null);
console.log(`ssrank: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
