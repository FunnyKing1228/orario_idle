'use strict';
// 戰鬥紀錄的篩選：戰鬥中的紅字歸到「敵方」（使用者 12-08：點戰利品結果一堆戰鬥的紅字）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_logf_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require(ROOT + '/src/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('lf', 'lf', 'sword'); c.mons = [{ hp: 1 }];
const L = () => c.log[c.log.length - 1].c;
E.log(c, 'danger', '石像鬼 的攻擊打中你'); t('戰鬥中的 danger → 敵方', /\benemy\b/.test(L()), L());
E.log(c, 'danger tele', '開始蓄力'); t('預告 → 敵方', /\benemy\b/.test(L()), L());
E.log(c, 'danger ev', '宿敵出現'); t('事件不動', L() === 'danger ev', L());
E.log(c, 'loot', '魔石'); t('戰利品不動', L() === 'loot', L());
E.log(c, 'me hit', '你打中'); t('我方不動', L() === 'me hit', L());
c.mons = []; E.log(c, 'danger tele', '隊友那邊的怪在蓄力'); t('預告：身邊沒怪也算敵方', /\benemy\b/.test(L()), L());
c.mons = []; E.log(c, 'danger', '樓梯在牠身後'); t('不在戰鬥中的 danger 不動', L() === 'danger', L());
// 前端：敵方關掉會藏起 .enemy
t('CSS：關掉敵方藏 .enemy', /#log\.no-enemy \.enemy \{ display: none; \}/.test(fs.readFileSync(ROOT + '/public/style.css', 'utf8')));
console.log(`logfilter: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
