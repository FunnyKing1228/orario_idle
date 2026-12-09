'use strict';
// 不知道性別的人（NPC 冒險者、路人、玩家）不寫「他／她」；主神有固定性別，不在這裡檢查
const ROOT = require('path').join(__dirname, '..'), fs = require('fs');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const src = (f) => fs.readFileSync(ROOT + '/src/' + f, 'utf8').split('\n');
const bad = (l) => /(?<!其)[他她](?!們)/.test(l.replace(/\/\/.*$/, ''));
const CHECK = [
  ['fun.js', /【相遇】|骨骸/], ['world.js', /你認識的|VET_INTRO|怪物祭落幕|歌利亞重生/],
  ['worlddata.js', /^\s*3: \[|^\s*death:|^\s*fight:|^\s*convert:/],
];
for (const [f, re] of CHECK) for (const [i, l] of src(f).entries()) if (re.test(l)) t(`${f}:${i + 1} 不寫他／她`, !bad(l), l.trim().slice(0, 80));
// NPC 冒險者的個性台詞（PERS）
const WD = require(ROOT + '/src/worlddata');
for (const [k, P] of Object.entries(WD.PERS)) for (const L of Object.values(P.L)) t(`PERS.${k}`, !L.some((s) => bad(s)));
console.log(`pron: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
