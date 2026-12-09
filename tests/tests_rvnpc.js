'use strict';
// 里維拉遇襲：NPC 多幫忙（使用者 12-09）。中層有 NPC 時沒有玩家也守得住；中層沒人時靠里維拉的人擋不夠，還是會被踏平
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_rvnpc_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
require(ROOT + '/src/engine'); const Wm = require(ROOT + '/src/world'), RV = require(ROOT + '/src/partydata').RIVIRA.raid;
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
Wm.ensure(); const W = Wm.W, { rvW, rvHour } = Wm._rv, HOUR = Wm.HOUR, DAY = Wm.DAY;
const mid = W.npcs.filter((n) => n.st !== 'dead').slice(0, 6);
const run = (nNear) => {
  for (const n of W.npcs) if (n.st === 'dun' && n.f >= 16 && n.f <= 18) n.f = 5;
  mid.forEach((n, i) => { if (i < nNear) { n.st = 'dun'; n.f = 17; } else if (n.st === 'dun') n.f = 5; });
  const w = rvW(); w.raid = null; w.next = W.sec; rvHour();
  const r = w.raid; W.sec = r.at; rvHour(); // 開打
  const n0 = W.news[W.news.length - 1]; let mx = 0;
  for (let h = 0; h < 30 && w.raid; h++) { W.sec += HOUR; mx = Math.max(mx, w.raid.npc); const rr = w.raid; rvHour(); if (!w.raid) return { r: rr, mx, news: W.news.slice(W.news.indexOf(n0) + 1).map((x) => x.s) }; }
  return { r: w.raid, mx, news: W.news.slice(W.news.indexOf(n0) + 1).map((x) => x.s) };
};
const a = run(4);
t('中層有 4 個 NPC：NPC 擋下的數量到上限', a.mx === RV.npcMax, a.mx);
t('里維拉的人自己也擋（約每兩小時一隻）', a.r.town >= 10 && a.r.town <= 13, a.r.town);
t('沒有玩家也守住了', a.news.some((s) => /里維拉守住了/.test(s)), a.news);
t('越過門檻時有「戰線穩住」的新聞', a.news.some((s) => /中層的冒險者們守住了街口/.test(s)), a.news);
const b = run(0);
t('中層沒人：只有里維拉的人擋', b.r.npc === 0 && b.r.town > 0, [b.r.npc, b.r.town]);
t('中層沒人又沒玩家：守不住', b.news.some((s) => /里維拉被怪物踏平/.test(s)), b.news);
const c = run(1);
t('中層只有 1 個 NPC 一整天：還差一點，要有人幫', c.news.some((s) => /踏平/.test(s)) && c.r.npc + c.r.town < RV.need, [c.r.npc, c.r.town]);
t('NPC 每小時最多算 4 隻', RV.npcHr === 4 && DAY > 0);
console.log(`rvnpc: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
