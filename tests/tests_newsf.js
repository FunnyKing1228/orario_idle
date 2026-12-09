'use strict';
// 城市 › 新聞的分類篩選：每種新聞都分得到一類、切換會重畫、爬查工具認得這個鍵
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const ui = fs.readFileSync(path.join(ROOT, 'public', 'world_ui.js'), 'utf8');
const blk = (ui.match(/const NEWS_G = [^\n]*\n[^\n]*const newsG = [^\n]*\n/) || [])[0];
t('world_ui 有分類表', !!blk);
const { newsG } = new Function(blk + 'return { newsG };')();
// 伺服器端用到的新聞種類
const kinds = new Set();
for (const f of fs.readdirSync(path.join(ROOT, 'src')).filter((x) => x.endsWith('.js'))) for (const m of fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').matchAll(/addNews\([^;]*?, '([a-z]+)'(?:, (?:true|false))?\)/g)) kinds.add(m[1]);
t('找得到新聞種類', kinds.size >= 10, [...kinds]);
t('每種都分到三類之一', [...kinds].every((k) => ['big', 'adv', 'mkt'].includes(newsG(k))), [...kinds].map((k) => k + ':' + newsG(k)));
t('受傷、升級、新人算「冒險者」', ['hurt', 'lvup', 'rookie'].every((k) => newsG(k) === 'adv'));
t('市場、懸賞算「市場・懸賞」', ['mkt', 'bounty'].every((k) => newsG(k) === 'mkt'));
t('歌利亞、戰爭、神會算「大事」', ['boss', 'war', 'den'].every((k) => newsG(k) === 'big'));
t('沒見過的種類歸「大事」', newsG('zzz') === 'big');
t('篩選有存起來', /localStorage\.setItem\('oi_newsf', newsF\)/.test(ui));
t('切換篩選會重畫（在 x_city 的 key 裡）', /OI\.once\('x_city', \[[^\]]*newsF/.test(ui));
t('爬查工具認得 data-nf', /'data-nf'/.test(fs.readFileSync(path.join(__dirname, 'ui_crawl.js'), 'utf8')));
console.log(`newsf: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
