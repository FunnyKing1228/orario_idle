'use strict';
// B50 首達故事閉環：稱號、全服第一人新聞、不重複
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_b50f_tmp';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; c.maxFloor = 50; world.chars[id] = c; return c; };
const A = mk('bfa'), B = mk('bfb');
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W, B50 = WM._b50; delete W.b50;
const e0 = A.exc || 0, s0 = JSON.stringify(A.st || {});
A.loc = { town: true };
t('地面不觸發', (B50.b50Arrive(A), !A.b50Arr));
A.loc = { f: 49, zone: 'main' }; B50.b50Arrive(A);
t('B49 不觸發', !A.b50Arr);
A.loc = { f: 50, zone: 'camp' }; B50.b50Arrive(A);
t('首達標記', !!A.b50Arr);
t('稱號', (A.wd.b50T || []).includes(B50.B50_TITLE), A.wd.b50T);
t('日誌', A.log.some((l) => /深層營地/.test(l.s) && /木牌/.test(l.s)));
t('全服第一新聞', W.news.some((n) => /抵達了 B50/.test(n.s) && n.s.includes(A.name) && /營火又亮了/.test(n.s)));
t('W.first', W.b50.first && W.b50.first.id === A.id, W.b50.first);
t('不加偉業', (A.exc || 0) === e0);
t('能力不動', JSON.stringify(A.st || {}) === s0);
const n0 = W.news.length, L0 = A.log.length;
B50.b50Arrive(A);
t('自己不重複', A.log.length === L0 && (A.wd.b50T || []).length === 1);
B.loc = { f: 50, zone: 'camp' }; B50.b50Arrive(B);
t('第二人稱號', (B.wd.b50T || []).includes(B50.B50_TITLE));
t('第二人不是 first', W.b50.first.id === A.id);
t('第二人新聞較短', W.news.length > n0 && W.news.some((n) => /也走到了 B50/.test(n.s) && n.s.includes(B.name)));
// enterFloor hook
require(ROOT + '/src/boss')._state().alive = false;
// 深層三王改成全城共用（12-09）：這裡測的是 B50 首達，先讓路上的王都倒下（NPC 遠征隊打倒的情況）
{ const BO = require(ROOT + '/src/boss'), RB = require(ROOT + '/src/raidboss'); for (const f of [27, 37, 49]) RB._bag(f).S.bornAt = -1e12; for (const f of [27, 37, 49]) for (let i = 0; i < 200 && BO.api.alive(f); i++) BO.api.killByNpc(f, '測試'); t('路上的樓層主都倒了', [27, 37, 49].every((f) => BO.passable(f))); }
const C = mk('bfc'); C.maxFloor = 50; C.loc = { f: 49, zone: 'main' };
E.goDungeon(C, 50, 'camp');
if (C.trip) { C.trip.left = 0; E.tickChar(C, Date.now()); }
t('進地城觸發', !!C.b50Arr && (C.wd.b50T || []).includes(B50.B50_TITLE), JSON.stringify({ arr: C.b50Arr, t: C.wd && C.wd.b50T, trip: !!C.trip, loc: C.loc }));
const hv = B50.b50View(A); t('b50View', hv.first && hv.first.n === A.name && hv.titles.includes(B50.B50_TITLE) && hv.arrived);
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
