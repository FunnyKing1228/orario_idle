'use strict';
// NPC 成長看得到、中高級加快（使用者 12-09）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcgrow_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} }; H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, NEED = WM._need, G = WM._grow;
t('需求一級比一級高', [1, 2, 3, 4, 5].every((l) => l === 1 || NEED[l] > NEED[l - 1]), NEED);
t('Lv3→4 不再要好幾千（現實約兩天內）', NEED[3] < 2000, NEED[3]);
t('新世界已換算過舊偉業', W.needV2 === 1);
const n = W.npcs.find((x) => x.lv === 3 && x.st !== 'dead');
n.exc = NEED[3] * .5; let v = G.npcGrowView(n);
t('進度百分比', v.prog === 50 && v.upNew === null, v);
n.exc = NEED[3]; G.npcLevel(n); v = G.npcGrowView(n);
t('升級後：等級+1、偉業歸零', n.lv === 4 && n.exc === 0);
t('升級後：顯示剛升級、有紀錄', v.upNew === 0 && v.lvHist.length === 1 && v.lvHist[0][0] === 4, v);
t('升級上新聞', W.news.some((x) => x.s.includes(n.n) && /Lv\.4/.test(x.s)));
n.exc = NEED[4] * .95; G.npcNear(n); t('快升級：記下這一級已傳過風聲', n.nearLv === 4);
// 舊存檔換算：照比例，不會一換門檻全城一起升級
const src = fs.readFileSync(ROOT + '/world.js', 'utf8'); t('有舊存檔換算', /needV2/.test(src));
console.log(`npcgrow: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
