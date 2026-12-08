'use strict';
// 眷族 › 遠征（Lv.3 以後能帶隊）整頁空白：pexpHtml 用了別的函式裡的變數 my（使用者 12-09）
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'world_ui.js'), 'utf8');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const i = src.indexOf('function pexpHtml('), j = src.indexOf('\n  function ', i + 10), body = src.slice(i, j);
t('找得到 pexpHtml', i > 0 && j > i);
const own = /\b(?:const|let)\s+[^;]*\bmy\b|function pexpHtml\([^)]*\bmy\b/.test(body);
t('pexpHtml 沒宣告 my 就不能用 my', own || !/(^|[^.\w])my\b/.test(body), (body.match(/.{30}[^.\w]my\b.{20}/) || [])[0]);
console.log(`famexp: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
