'use strict';
// 喝藥的紀錄是故事口吻，有回了多少、剩幾瓶；喝光時說是最後一瓶；不動亂數
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_potline_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AR = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('pl', 'pl', 'sword'); c.loc = { f: 1, zone: 'main' }; c.log = []; c.potions = 3;
const p = E.stats(c); const rnd0 = H.api.rnd; let calls = 0; H.api.rnd = () => { calls++; return rnd0(); };
const seen = new Set();
for (let i = 0; i < 3; i++) { c.hp = 1; AR.drinkPotion(c, p); const s = c.log[c.log.length - 1].s; seen.add(s.split('（')[0]);
  t('第' + (i + 1) + '瓶：有回復量', /（\+\d+ HP，/.test(s), s);
  t('第' + (i + 1) + '瓶：剩幾瓶', i < 2 ? s.includes(`還剩 ${2 - i} 瓶`) : s.includes('這是最後一瓶'), s);
  t('第' + (i + 1) + '瓶：不是舊的系統口吻', !/^喝藥 \+/.test(s), s); }
t('三瓶的說法不一樣', seen.size === 3, [...seen]);
t('沒用到亂數', calls === 0, calls);
H.api.rnd = rnd0;
console.log(`potline: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
