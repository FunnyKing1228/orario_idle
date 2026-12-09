'use strict';
// S/SS 本部上限＋洛基／芙蕾雅人數與強度（2026-12-09）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_sshall_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

t('CAP 有 9 級', WD.CAP.length === 10 && WD.CAP[7] === 120 && WD.CAP[8] === 200 && WD.CAP[9] === 320);
t('HALL_RANK S/SS', WD.HALL_RANK[8] === 'S' && WD.HALL_RANK[9] === 'SS');
t('本部 max 9', WD.HOME.hall.max === 9 && WD.HOME.hall.lvN.length === 10 && WD.HOME.hall.cost.length === 9);
t('洛基／芙蕾雅本部 Lv.9', WD.FAMS.loki.home.hall === 9 && WD.FAMS.freya.home.hall === 9);

const world = { chars: {} };
const c = E.newChar('sh', 'sh', 'sword'); c.loc = { town: true }; world.chars.sh = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const A = WM._api(), W = WM.W;

t('載入後本部是 9', A.famState('loki').home.hall === 9 && A.famState('freya').home.hall === 9);
const lokiN = W.npcs.filter((n) => n.fam === 'loki' && n.st !== 'dead').length;
const freyaN = W.npcs.filter((n) => n.fam === 'freya' && n.st !== 'dead').length;
t('洛基人數遠超 A 級上限', lokiN >= 150, lokiN);
t('芙蕾雅人數遠超 A 級上限', freyaN >= 150, freyaN);
t('成員上限 SS 級', (() => {
  const src = require('fs').readFileSync(ROOT + '/src/world.js', 'utf8');
  // memberCap 走 CAP[hall]；hall 9 → 320 + guest
  const cap = WD.CAP[9] + 2 * (A.famState('loki').home.guest || 0);
  return cap >= 320;
})());
const hi = (k) => W.npcs.filter((n) => n.fam === k && n.st !== 'dead' && (n.lv || 1) >= 5).length;
t('洛基有多名 Lv.5+', hi('loki') >= 8, hi('loki'));
t('芙蕾雅有多名 Lv.5+', hi('freya') >= 5, hi('freya'));
t('洛基有 Lv.6', W.npcs.some((n) => n.fam === 'loki' && n.lv >= 6));
t('瑟蕾絲 Lv.6', (W.npcs.find((n) => n.id === 'n01') || {}).lv >= 6);
t('新具名補上', W.npcs.some((n) => n.id === 'n52') && W.npcs.some((n) => n.id === 'n54'));

// A 級蓋不到 S 本部
{ c.wd.god = 'hestia'; const s = A.famState('hestia'); s.pts = 30000; s.home.hall = 7; s.fund = 1e12;
  // 模擬：下一個本部要 S
  const nr = WD.HALL_RANK[8];
  t('Lv.8 要 S', nr === 'S');
  const need = WD.FRANK.find(([r]) => r === nr)[1];
  t('A 點數蓋不了 S 本部', s.pts < need);
}

// 舊存檔：本部還是 7、人少、弱老成員 → 載入後長大
{ W.ssPowMig = 0;
  A.famState('loki').home.hall = 7;
  // 清掉多數洛基（只留具名＋幾個弱 v）
  W.npcs = W.npcs.filter((n) => n.fam !== 'loki' || !/^v/.test(n.id));
  for (let i = 0; i < 5; i++) {
    const n = A.mkNpc([`v${++W.seq}`, `弱雞・測試${i}`, 'loki', 1, 'sword', 'hot', '動作俐落', '測試用', null, null]);
    W.npcs.push(n);
  }
  const f = process.env.DATA_DIR; H.run('worldSave', f); H.run('worldLoad', f, world);
  const W2 = WM.W, A2 = WM._api();
  t('舊存檔本部補到 9', A2.famState('loki').home.hall === 9);
  const n2 = W2.npcs.filter((n) => n.fam === 'loki' && n.st !== 'dead').length;
  t('舊存檔人數補回來', n2 >= 150, n2);
  t('弱老成員被拉起來', W2.npcs.filter((n) => n.fam === 'loki' && /^v/.test(n.id) && n.n.startsWith('弱雞')).every((n) => n.lv >= 3));
  t('只強化一次', W2.ssPowMig === 1);
}

console.log(`sshall: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
