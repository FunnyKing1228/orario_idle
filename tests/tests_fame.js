'use strict';
// 優越感：排行、城裡的反應、淺層碾壓
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_fame_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id, lv, mf, exc) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = lv; c.maxFloor = mf; c.exc = exc || 0; world.chars[id] = c; return c; };
const lo = mk('lo', 1, 3), hi = mk('hi', 7, 60), fresh = mk('fresh', 4, 40, 5);
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, X = WM._fame; lo.wd.god = 'hestia'; hi.wd.god = 'hestia'; hi.wd.alias = '測試之刃'; fresh.wd.god = 'hestia';
const rh = X.rankView(hi), rl = X.rankView(lo);
t('Lv7 第一名', rh.me.pos === 1 && !rh.me.above && rh.top[0].me, JSON.stringify(rh.me));
t('Lv1 排在後面', rl.me.pos > rl.n / 3 && rl.me.above && rl.me.pct > 30, JSON.stringify(rl.me));
t('前十名', rh.top.length === 10 && rh.top.every((e, i) => i === 0 || e.lv <= rh.top[i - 1].lv));
const lv2 = W.npcs.find((n) => n.lv === 2 && n.fam !== 'thanatos'); t('下一級的目標', rl.me.nextLv && rl.me.nextLv.lv === 2, JSON.stringify(rl.me.nextLv));
// 剛升 Lv4：樓層再深、偉業幾乎 0，不該壓過練度高的同級 NPC，也不該擠進前十
{ const n4 = W.npcs.filter((n) => n.lv === 4 && n.fam !== 'thanatos')[0];
  t('世界裡有 Lv4 NPC', !!n4);
  if (n4) {
    n4.exc = Math.max(n4.exc || 0, Math.floor(WM._need[4] * .5));
    const rf = X.rankView(fresh);
    t('剛升級不靠舊樓層擠前十', rf.me.pos > 10, JSON.stringify(rf.me));
    const need = Math.max(WM._need[4], require(ROOT + '/src/fun').LV_NEED[4] || 0);
    const nk = 4 + Math.min(.99, n4.exc / need), pk = 4 + Math.min(.98, 5 / need) + Math.min(.01, 40 / 6000);
    t('剛升級分數低於高偉業 Lv4 NPC', pk < nk, { pk, nk, n4: n4.n, n4exc: n4.exc, need });
    t('前面一名是同級', rf.me.above && rf.me.above.lv === 4, JSON.stringify(rf.me.above));
    t('下一級目標另標', rf.me.nextLv && rf.me.nextLv.lv === 5 && rf.me.nextLv.pos < rf.me.pos, JSON.stringify(rf.me.nextLv));
    // 玩家 LV_NEED 較短：若各用各的分母，exc≈個人條 1/4 就會壓過大半同級；共用分母後應還有一截同級在前面
    fresh.exc = Math.floor(require(ROOT + '/src/fun').LV_NEED[4] * .25);
    const mid = X.rankView(fresh), gap = mid.me.nextLv ? mid.me.pos - mid.me.nextLv.pos : 0;
    const peersAhead = mid.me.peer ? mid.me.pos - mid.me.peer.pos : 0;
    t('個人條四分之一不該貼在 Lv5 屁股後面', gap >= 20, { pos: mid.me.pos, next: mid.me.nextLv, gap, peersAhead });
  } }
// 城裡的反應
let got = 0; for (let i = 0; i < 60; i++) { hi.wd.fameAt = 0; const n0 = hi.log.length; X.fameTown(hi); if (hi.log.length > n0) got++; }
t('高等回城會有反應', got > 8 && got < 40, got);
t('文字有二つ名或人名', hi.log.some((l) => /測試之刃|Lv\.\d 的/.test(l.s)));
t('沒有大括號殘留', !hi.log.some((l) => /\{\w+\}/.test(l.s)));
hi.wd.fameAt = 0; let c2 = 0; for (let i = 0; i < 30; i++) { const n0 = hi.log.length; X.fameTown(hi); if (hi.log.length > n0) c2++; } t('半天最多一次', c2 <= 1, c2);
let g1 = 0; for (let i = 0; i < 40; i++) { lo.wd.fameAt = 0; const n0 = lo.log.length; X.fameTown(lo); if (lo.log.length > n0) g1++; } t('Lv1 沒有', g1 === 0);
// 淺層碾壓
hi.loc = { f: 3, zone: 'main' }; hi.state = 'hunt'; hi.lv = 3; let crush = 0;
for (let i = 0; i < 3000; i++) { const n0 = hi.log.length; H.run('kill', hi, { k: 'goblin', n: '哥布林', hp: 0, maxhp: 10 }); if (hi.log.slice(n0).some((l) => /哥布林/.test(l.s) && l.c === 'sys')) crush++; }
t('淺層偶爾碾壓文字', crush >= 3 && crush <= 15, crush);
hi.loc = { f: 55, zone: 'main' }; crush = 0; for (let i = 0; i < 2000; i++) { const n0 = hi.log.length; H.run('kill', hi, { k: 'goblin', n: '哥布林', hp: 0, maxhp: 10 }); if (hi.log.slice(n0).some((l) => /哥布林/.test(l.s) && l.c === 'sys')) crush++; }
t('深層沒有', crush === 0, crush);
console.log(`fame: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
