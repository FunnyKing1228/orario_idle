// 外掛鉤子：讓各個系統模組（world.js、arts.js…）不用改 engine.js / server.js 就能接進來
// 用法：H.on('kill', (c, m) => {...})；引擎在對應的時機呼叫 H.run('kill', c, m)
// 各鉤子的意思和參數見 ARCH.md 第 3 節
'use strict';
const L = {};
const on = (ev, fn) => { (L[ev] = L[ev] || []).push(fn); };
// 依序執行全部；回傳最後一個不是 undefined 的結果
function run(ev, ...a) { let r; for (const f of L[ev] || []) { const x = f(...a); if (x !== undefined) r = x; } return r; }
// 第一個回傳不是 undefined 的就停（指令用：沒處理就回 undefined）
function first(ev, ...a) { for (const f of L[ev] || []) { const x = f(...a); if (x !== undefined) return x; } return undefined; }
// 把每個回傳的物件合併（view 用）
function merge(ev, ...a) { const o = {}; for (const f of L[ev] || []) Object.assign(o, f(...a) || {}); return o; }
// 乘起來（倍率用）
function mul(ev, ...a) { let k = 1; for (const f of L[ev] || []) { const x = f(...a); if (typeof x === 'number') k *= x; } return k; }
// 引擎在載入時填進來的工具（log、emit、spawnK、stats、pickUp…，見 ARCH.md）
const api = {};
module.exports = { on, run, first, merge, mul, api };
