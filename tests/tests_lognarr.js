'use strict';
// 紀錄要用故事口吻：括號裡不放「指示玩家去做什麼」的話（規則放手冊、狀態放畫面）
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const hits = [];
for (const f of files) fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((L, i) => {
  if (!/\blog\(/.test(L)) return;
  for (const m of L.matchAll(/（([^）（]{1,30})）[`']/g)) if (/^(帶|回地面|去|現在可以|記得|請)/.test(m[1])) hits.push(`${f}:${i + 1} （${m[1]}）`);
});
t('紀錄結尾沒有括號指示', !hits.length, hits);
const W = fs.readFileSync(path.join(ROOT, 'src', 'world.js'), 'utf8');
t('找到受困者：用敘述說要帶回地面', /得救了。」接下來得把他平安帶回地面。/.test(W));
t('入團考驗通過：用敘述說大門敞開', /的大門也為你敞開了。/.test(W));
console.log(`lognarr: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
