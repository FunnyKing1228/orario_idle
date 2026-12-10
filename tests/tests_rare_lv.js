'use strict';
// 稀有怪危險度至少踩在該區普通怪上限之上（血已 × monK，標籤不能卡舊模板）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_rare_lv_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('rl', 'rl', 'sword'); c.maxFloor = 60; c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
const spawn = (f, k) => { c.loc = { f, zone: 'main' }; c.mons = []; c.hp = E.stats(c).maxhp; return E.spawn(c, k); };
const areaHi = (f) => {
  const z = D.areaOf(f, 'main'), L = (z.mons || []).map((k) => D.MON[k]).filter((b) => b && !b.rare && !b.fixed);
  return Math.max(...L.map((b) => b.lv + (z.lv || 0)));
};
{ const m = spawn(47, 'dunicorn'); t('B47 黑角獸 ≥ 樹海上限 +1', m.lv >= areaHi(47) + 1, [m.lv, areaHi(47)]); }
{ const m = spawn(45, 'wdeer'); t('B45 白霜鹿 ≥ 凍土上限 +1', m.lv >= areaHi(45) + 1, [m.lv, areaHi(45)]); }
{ const m = spawn(27, 'pearl'); t('B27 真珠大貝 ≥ 瀑布上限 +1', m.lv >= areaHi(27) + 1, [m.lv, areaHi(27)]); }
{ const m = spawn(49, 'behem'); t('B49 古代巨獸 ≥ 荒野上限 +1', m.lv >= areaHi(49) + 1, [m.lv, areaHi(49)]); }
console.log(`rare_lv: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
