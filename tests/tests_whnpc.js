'use strict';
// 野外大討伐：NPC 冒險者也有個人戰果（2026-12-07 使用者：排行只有自己一個人在刷）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_whnpc_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('wn', 'wn', 'dagger'); c.online = true; c.loc = { town: true }; c.log = []; world.chars.wn = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W; c.wd.god = 'hestia';
W.wh = { st: 'ann', at: W.sec - 1, hist: [] };
WM._hourly(); t('大討伐開始', W.wh.st === 'on', W.wh.st);
// 跑大半場（一場 48 個世界小時），途中 NPC 會換狀態
for (let i = 0; i < 40 && W.wh.st === 'on'; i++) { W.sec += WM.HOUR; WM._hourly(); }
const top = Object.entries(W.wh.me).sort((a, b) => b[1] - a[1]);
const npcs = top.filter(([id]) => id.startsWith('npc:'));
t('有 NPC 的個人戰果', npcs.length >= 10, npcs.length);
t('名字有記', npcs.every(([id]) => W.wh.nm[id]));
t('冒險者們的戰果包含 NPC', W.wh.pc >= npcs.reduce((a, [, v]) => a + v, 0) - 1, W.wh.pc);
// 強的比弱的多：前 5 名的平均等級高於全體
const lvOf = (id) => (W.npcs.find((n) => 'npc:' + n.id === id) || {}).lv || 1;
const avgTop = npcs.slice(0, 5).reduce((a, [id]) => a + lvOf(id), 0) / 5, avgAll = npcs.reduce((a, [id]) => a + lvOf(id), 0) / npcs.length;
t('前幾名是強的冒險者', avgTop > avgAll, avgTop.toFixed(1) + ' vs ' + avgAll.toFixed(1));
// 數量級：大半場第一名的 NPC 在 1,000–8,000（使用者 Lv3 打一整場約 1,200）
t('第一名的數量合理', top[0][1] > 1000 && top[0][1] < 8000, Math.round(top[0][1]));
// 畫面：前 5 名裡看得到 NPC；玩家沒打就不在排行
const v = WM._pvp.heavyView(c).wh;
t('還在進行中', v && v.st === 'on', v && v.st);
if (v && v.top) t('畫面上的前 5 名有 NPC', v.top.length === 5 && !!v.top[0].n, JSON.stringify(v.top[0]));
// 結束：NPC 拿不到祝福也不會出錯
for (let i = 0; i < 20 && W.wh.st === 'on'; i++) { W.sec += WM.HOUR; WM._hourly(); }
t('結束時不出錯、有紀錄', W.wh.st === 'idle' && W.wh.last && W.wh.last.top.length >= 1, W.wh.st);
t('最後的前幾名可以是 NPC', W.wh.last.top.some((x) => String(x.id).startsWith('npc:')));
console.log(`whnpc: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
