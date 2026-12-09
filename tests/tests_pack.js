'use strict';
// 遺落的背包（world.js）：倒下留背包、自己撿、別人撿轉還、過期
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_pack_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const world = { chars: {} };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
const A = mk('pa'), B = mk('pb');
H.run('worldLoad', process.env.DATA_DIR, world);
const W = WM.W; W.lost = [];
const here = (c, f, zone) => { c.loc = { f, zone }; c.state = 'hunt'; };
const faint = (c) => { c._lost = { s: c.stones, n: c.stoneN, b: { ...c.bag } }; c.stones = 0; c.stoneN = 0; c.bag = {}; H.run('faint', c, { n: '怪' }); delete c._lost; c.loc = { town: true }; H.run('town', c, true); };
const m = { k: 'kobold', n: '狗頭人' };
// 1. 倒下留背包
here(A, 3, 'main'); A.stones = 1000; A.stoneN = 10; A.bag = { '狗頭人的爪子': 4 };
const keep = A.wd && ['hestia'].includes(A.wd.god);
faint(A);
t('倒下：背包留在 B3', W.lost.length === 1 && W.lost[0].f === 3 && W.lost[0].owner === A.id, JSON.stringify(W.lost));
t('身上清空', A.stones === 0 && !Object.keys(A.bag).length);
// 2. 別的區域只給提示
here(B, 3, 'narrow'); B.log = [];
H.run('kill', B, m);
t('別的區域：提示一次', B.log.some((l) => /背包/.test(l.s)) && !W.lost[0].by);
// 3. 同一區打 25 隻找到，回地面轉還
here(B, 3, 'main'); for (let i = 0; i < 25; i++) H.run('kill', B, m);
t('別人找到', W.lost[0].by === B.id);
const s0 = B.stones; B.loc = { town: true }; H.run('town', B, false);
t('撿到的人拿兩成', B.stones - s0 === 200, B.stones - s0);
t('背包從地城消失', W.lost.length === 0);
t('送回餘韻', B.log.some((l) => /失物招領/.test(l.s) && /空背包|墨水/.test(l.s)), B.log.map((l) => l.s));
t('第 1 次送回稱號', B.wd.packN === 1 && (B.wd.packT || []).includes('找回背包的人') && B.log.some((l) => /找回背包的人/.test(l.s)));
H.run('town', A, false);
t('物主拿八成', A.stones === 800 && A.bag['狗頭人的爪子'] === 3, `${A.stones} ${JSON.stringify(A.bag)}`);
// 4. 自己撿：全拿回
here(A, 4, 'main'); A.stones = 500; A.stoneN = 5; A.bag = {}; faint(A);
here(A, 4, 'main'); for (let i = 0; i < 25; i++) H.run('kill', A, m);
A.loc = { town: true }; H.run('town', A, false);
t('自己撿回全部', A.stones === 500, A.stones);
t('自己撿也算送回次數', A.wd.packN === 1 && (A.wd.packT || []).includes('找回背包的人'));
t('自己撿回不唸失物招領餘韻', !A.log.some((l) => /失物招領/.test(l.s) && /空背包|墨水/.test(l.s)));
// 5. 撿到又倒下：背包回原位（不加次數）
const bN = B.wd.packN;
here(A, 5, 'main'); A.stones = 300; faint(A);
here(B, 5, 'main'); for (let i = 0; i < 25; i++) H.run('kill', B, m);
B.loc = { town: true }; B.stones = 0; B.bag = {}; H.run('town', B, true);
t('撿到又倒下：背包回到地城', W.lost.length === 1 && !W.lost[0].by);
t('倒下不加送回次數', B.wd.packN === bN);
// 6. 過期
const oldId = W.lost[0].id; W.lost[0].at = W.sec - WM.DAY * 7; WM._hourly();
t('過期就不見', !W.lost.some((x) => x.id === oldId)); // 同一小時 NPC 可能掉新的背包，只看過期的那個
// 7. 上限 3 個
for (let i = 0; i < 4; i++) { here(A, 6 + i, 'main'); A.stones = 100; faint(A); }
t('同一個人最多留 3 個', W.lost.filter((p) => p.owner === A.id).length === 3);
// 8. 真人組隊：隊友當場背走
{ const CO = require(ROOT + '/src/coop');
  const C = mk('pc'), D = mk('pd');
  C.loc = { town: true }; D.loc = { town: true };
  t('組隊', !E.command(C, { a: 'c_inv', n: 'pd' }) && !E.command(D, { a: 'c_acc', g: C.coop.g }));
  E.command(C, { a: 'go', f: 2, zone: 'main' });
  for (let i = 0; i < 80 && (C.trip || D.trip); i++) E.tick(world, Date.now());
  here(C, 2, 'main'); here(D, 2, 'main'); C.hp = E.stats(C).maxhp; D.hp = E.stats(D).maxhp;
  C.stones = 2000; C.stoneN = 20; C.bag = { '狗頭人的爪子': 5 };
  const before = W.lost.length;
  C._lost = { s: C.stones, n: C.stoneN, b: { ...C.bag } }; C.stones = 0; C.stoneN = 0; C.bag = {};
  H.run('faint', C, { n: '怪' }); delete C._lost;
  const p = W.lost.find((x) => x.owner === C.id && x.by === D.id && x.coop);
  t('組隊倒下：隊友當場背起背包', !!p && W.lost.length === before + 1, JSON.stringify(W.lost.slice(-1)));
  t('雙方都有紀錄', C.log.some((l) => /背起來/.test(l.s)) && D.log.some((l) => /組隊/.test(l.s) && /背起來/.test(l.s)));
  C.loc = { town: true }; H.run('town', C, true); // 倒下者回城不影響已背起的包
  const sD = D.stones; D.loc = { town: true }; H.run('town', D, false);
  t('隊友交還：自己不拿謝禮', D.stones === sD, D.stones - sD);
  H.run('town', C, false);
  t('物主拿回全部', C.stones === 2000 && C.bag['狗頭人的爪子'] === 5, `${C.stones} ${JSON.stringify(C.bag)}`);
  t('組隊交還也算', D.wd.packN === 1 && (D.wd.packT || []).includes('找回背包的人'));
}
// 第 5 次送回稱號
{ B.wd.packN = 4; B.wd.packT = ['找回背包的人']; B.log = [];
  W.lost.push({ id: 'pt5', owner: A.id, on: A.name, f: 3, zone: 'main', zn: '主', s: 100, n: 0, b: {}, at: W.sec, prog: {}, by: B.id, hint: {} });
  B.loc = { town: true }; H.run('town', B, false);
  t('第 5 次送回稱號', B.wd.packN === 5 && (B.wd.packT || []).includes('公會認得的拾荒者') && B.log.some((l) => /公會認得的拾荒者/.test(l.s)));
  const nTitle = B.log.filter((l) => /公會認得的拾荒者/.test(l.s)).length;
  B.wd.packN = 4; W.lost.push({ id: 'pt6', owner: A.id, on: A.name, f: 3, zone: 'main', zn: '主', s: 100, n: 0, b: {}, at: W.sec, prog: {}, by: B.id, hint: {} });
  H.run('town', B, false);
  t('背包稱號不重複', B.wd.packT.filter((x) => x === '公會認得的拾荒者').length === 1 && B.log.filter((l) => /公會認得的拾荒者/.test(l.s)).length === nTitle);
}
console.log(`${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
