'use strict';
// 剛登錄的冒險者 HP、精神力是滿的（以前法杖開局 MP 20/26、精靈也沒滿）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_topup_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), RC = require(ROOT + '/src/race');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const races = RC.list().map((r) => r.k);
t('有種族可選', races.length >= 3, races);
for (const w of Object.keys(D.WEAP)) for (const r of races) {
  const c = E.newChar('tu' + w + r, 'tu', w); E.command(c, { a: 'race', k: r }); E.topUp(c);
  const p = E.stats(c);
  t(`${w}／${r}：精神力滿`, Math.round(c.arts.mp) === Math.round(p.maxmp), [c.arts.mp, p.maxmp]);
  t(`${w}／${r}：HP 滿`, c.hp === p.maxhp, [c.hp, p.maxhp]);
}
// 伺服器創角有呼叫
t('伺服器創角時補滿', /E\.topUp\(c\)/.test(fs.readFileSync(ROOT + '/server.js', 'utf8')));
console.log(`topup: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
