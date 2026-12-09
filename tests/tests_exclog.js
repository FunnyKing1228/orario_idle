'use strict';
// Y1：最近的偉業（側欄點開）＋手冊「偉業」
const ROOT = require('path').join(__dirname, '..');
const E = require(ROOT + '/src/engine'), F = require(ROOT + '/src/fun'), fs = require('fs');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('xl', 'xl', 'sword'); c.loc = { f: 3, zone: 'main' };
const e0 = c.exc || 0;
F.addExc(c, 6, '在上層打倒了牛頭人');
t('偉業照算', c.exc === e0 + 6, c.exc);
t('記在最近的偉業', c.excLog && c.excLog.length === 1 && c.excLog[0].why.includes('牛頭人') && c.excLog[0].n === 6, c.excLog);
for (let i = 0; i < 20; i++) F.addExc(c, 1, '打倒強化種（x）');
t('只留最近 12 筆', c.excLog.length === 12);
const v = F.view(c); t('畫面：新的在前', v.excLog && v.excLog.length === 12 && v.excLog[0].t >= v.excLog[11].t, v.excLog && v.excLog.length);
// Lv3 在低樓層：記成打折的
c.lv = 3; F.addExc(c, 4, '打倒強化種（y）'); t('低樓層打折有標記', c.excLog[c.excLog.length - 1].weak && c.excLog[c.excLog.length - 1].n === 1, c.excLog.slice(-1));
const app = fs.readFileSync(ROOT + '/public/app.js', 'utf8');
t('手冊有「偉業」', app.includes("['偉業', '"));
for (const w of ['強化種', '牛頭人', '幼龍', '樓層主', '戰爭遊戲', '會說話的怪物', '怪物宴會']) t('手冊寫了 ' + w, app.slice(app.indexOf("['偉業', '"), app.indexOf("['恩惠與升級'")).includes(w));
console.log(`exclog: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
