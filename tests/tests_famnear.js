'use strict';
// 眷族／名冊：偉業 ≥90% 要看得見「快升級了」（對齊 npcNear 酒館風聲）
const ROOT = require('path').join(__dirname, '..');
const fs = require('fs');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const ui = fs.readFileSync(ROOT + '/public/world_ui.js', 'utf8');
t('家人卡看 nlv≥90', /n\.nlv >= 90/.test(ui) && /快升級了/.test(ui));
t('名冊卡看 prog≥90', /n\.prog >= 90/.test(ui));
t('提示對齊酒館風聲', /酒館裡大概很快會有人提起這名字/.test(ui));
console.log(`famnear: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
