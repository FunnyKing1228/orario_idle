'use strict';
// NPC 成長看得到、中高級加快（使用者 12-09）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcgrow_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, NEED = WM._need, G = WM._grow;
t('需求一級比一級高', [1, 2, 3, 4, 5].every((l) => l === 1 || NEED[l] > NEED[l - 1]), NEED);
t('Lv3→4 不再要好幾千（現實約兩天內）', NEED[3] < 2000, NEED[3]);
t('新世界已換算過舊偉業', W.needV2 === 1 && W.needV3 === 1);
const n = W.npcs.find((x) => x.lv === 3 && x.st !== 'dead');
n.exc = NEED[3] * .5; let v = G.npcGrowView(n);
t('進度百分比', v.prog === 50 && v.upNew === null, v);
n.exc = NEED[3]; G.npcLevel(n); v = G.npcGrowView(n);
t('升級後：等級+1、偉業歸零', n.lv === 4 && n.exc === 0);
t('升級後：顯示剛升級、有紀錄', v.upNew === 0 && v.lvHist.length === 1 && v.lvHist[0][0] === 4, v);
t('升級上新聞', W.news.some((x) => x.s.includes(n.n) && /Lv\.4/.test(x.s)));
n.exc = NEED[4] * .95; G.npcNear(n); t('快升級：記下這一級已傳過風聲', n.nearLv === 4);
// 舊存檔換算：照比例，不會一換門檻全城一起升級
const src = fs.readFileSync(ROOT + '/src/world.js', 'utf8'); t('有舊存檔換算', /needV2/.test(src) && /needV3/.test(src));
// needV3：誤用 NEED0 換算過的存檔，相對進度要補回
{
  const dir = __dirname + '/P_npcgrow_v3'; fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) fs.unlinkSync(dir + '/' + f);
  const raw = { v: 1, sec: 0, seq: 1, ver: 1, needV2: 1, npcs: [{ id: 't1', n: '測', fam: 'hestia', lv: 4, wt: 'sword', pers: 'brave', st: 'town', f: 1, left: 0, rest: 0, exc: 781, money: 0, best: 1, born: 1, job: 'dun' }], news: [], mkt: {}, fam: {}, wars: [], tension: {}, bounties: [], denQ: [], exp: {}, warSeq: 0, stat: { deaths: 0, rookies: 0, lvups: 0 } };
  fs.writeFileSync(dir + '/world.json', JSON.stringify(raw));
  const world2 = { chars: {} }; H.run('worldLoad', dir, world2);
  const n2 = WM.W.npcs.find((x) => x.id === 't1');
  t('needV3 補回相對進度', n2 && n2.exc > 1200 && WM.W.needV3 === 1, n2 && n2.exc);
}
console.log(`npcgrow: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
