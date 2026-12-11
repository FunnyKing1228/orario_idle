'use strict';
// 角色 id 就是登入 token（tok_xxx）：別的玩家收到的畫面資料裡不能出現它（12-12，接 p0sec 的公開 ID 隔離）
// A 做各種會被別人看到的事，再把 B 收到的整包畫面資料攤平找 A 的 id
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_idleak_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const SECRET = 'tok_leakTestSecret777';
const world = { chars: {} };
const A = E.newChar(SECRET, '甲', 'sword'), B = E.newChar('tok_otherPlayer000', '乙', 'sword');
for (const c of [A, B]) { c.online = true; c.lastSeen = Date.now(); c.lv = 5; c.maxFloor = 50; c.money = 1e9; world.chars[c.id] = c; }
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const leaks = (label) => {
  const v = JSON.stringify({ v: E.view(B), g: E.gearView(B) });
  t(`${label}：B 的畫面沒有 A 的 token`, !v.includes(SECRET), (v.match(new RegExp('.{60}' + SECRET + '.{20}')) || [])[0]);
};
leaks('一開始');
// B50：A 第一個抵達
A.loc = { f: 50, zone: 'camp' }; A.state = 'hunt'; H.run('enterFloor', A, 50, 'camp');
B.loc = { f: 50, zone: 'camp' };
const bv = E.view(B).b50 || (WM._b50 && WM._b50.b50View(B));
t('B50 有記下第一個抵達的人', !!(bv && bv.first && bv.first.n === '甲'), bv && bv.first);
t('B 看到的不是自己', bv && bv.first && bv.first.me === false);
t('A 看到的是自己', WM._b50.b50View(A).first.me === true);
leaks('B50 第一個抵達');
// 寄賣所：A 上架一件素材
A.mats = { '哥布林的牙': 5 }; A.loc = { town: true }; B.loc = { town: true };
H.first('command', A, { a: 'mk_list', kind: 'mat', name: '哥布林的牙', q: 2, price: 500 });
H.first('command', B, { a: 'mk_open' });
leaks('寄賣所上架');
// 世界跑幾個小時（新聞、看板、榜單）
for (let i = 0; i < 6; i++) { try { WM._hourly(); } catch (e) { /* 部分系統需要更多狀態，這裡只看資料 */ } }
leaks('世界跑過幾小時');
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`idleak: ${pass} 通過，${fail} 失敗`); if (fail) process.exitCode = 1;
