'use strict';
// 深層的怪出手比較快（2026-12-07）：B19 起每層 +3%，B1–18 完全不變
// 2026-03-10：B31 起再疊加速度；測例對齊 MON_SPD_K
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_deepspd_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const D = require(ROOT + '/src/data'), E = require(ROOT + '/src/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
const c = E.newChar('sp', 'sp', 'sword'); c.log = [];
H.run('worldLoad', process.env.DATA_DIR, { chars: { sp: c } }); WM.ensure();
const spawnAt = (f) => { c.loc = { f, zone: D.FLOORS[f].areas[0].k }; c.mons = []; E.spawn(c); return c.mons[0]; };
for (const f of [1, 10, 17]) { const m = spawnAt(f); t(`B${f}：速度照原本`, !m.rare && m.spd === D.MON[m.k].spd || m.rare, `${m.k} ${m.spd} vs ${D.MON[m.k].spd}`); }
for (const f of [19, 30, 45]) { const m = spawnAt(f); t(`B${f}：速度 ×${D.MON_SPD_K(f).toFixed(2)}`, Math.abs(m.spd - D.MON[m.k].spd * D.MON_SPD_K(f)) < 1e-9, `${m.k} ${m.spd}`); }
t('B30 尚未疊第二段加速度', Math.abs(D.MON_SPD_K(30) - (1 + .03 * (30 - 18))) < 1e-12);
t('B31 起比舊 +3% 曲線更快', D.MON_SPD_K(45) > 1 + .03 * (45 - 18));
t('越深越快', D.MON_SPD_K(50) > D.MON_SPD_K(30) && D.MON_SPD_K(30) > D.MON_SPD_K(19) && D.MON_SPD_K(18) === 1);
t('B47 尚未疊第三段加速度', Math.abs(D.MON_SPD_K(47) - ((1 + .03 * (47 - 18)) * (1 + .025 * (47 - 30)))) < 1e-12);
t('B60 > B47 > B30：SPD', D.MON_SPD_K(60) > D.MON_SPD_K(47) && D.MON_SPD_K(47) > D.MON_SPD_K(30));
t('B48 起第三段比雙段曲線更快', D.MON_SPD_K(60) > (1 + .03 * (60 - 18)) * (1 + .025 * (60 - 30)));
console.log(`deepspd: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
