'use strict';
// 側欄的每小時收入：狩獵滿 5 分鐘才估，之前不顯示（1 分鐘就外推會跳來跳去）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_inch_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('ih', 'ih', 'sword');
c.sess = { start: Date.now(), secs: 90, kills: 10, val: 200, dealt: 0, taken: 0, faints: 0 };
t('90 秒：還不估', E.view(c).incH === 0, E.view(c).incH);
c.sess.secs = 299; t('299 秒：還不估', E.view(c).incH === 0);
c.sess.secs = 300; c.sess.val = 1000; t('5 分鐘：開始估（₣1000／5 分 = ₣12,000/h）', E.view(c).incH === 12000, E.view(c).incH);
c.sess = null; t('沒有本趟紀錄：0', E.view(c).incH === 0);
console.log(`inch: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
