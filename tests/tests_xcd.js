'use strict';
// 遠征的冷卻（使用者 12-09：「遠征改成有 cd，不然錢太好賺」；12-10：1 天＝現實連續 24 小時）：
// 每現實 24 小時指揮官主動問一次（可拒絕；拒絕或放著不回，隔兩個世界日再問）；每現實 24 小時自己可以請他發起一次；除此之外不能自己組團
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_xcd_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), CX = require(ROOT + '/src/cmdexp');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let now = new Date(2026, 11, 9, 10, 0).getTime(); CX.setNow(() => now);
const world = { chars: {} };
const mk = (id, lv = 3) => { const c = E.newChar(id, id, 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = lv; c.maxFloor = 20; c.money = 5e6; c.log = []; world.chars[id] = c; return c; };
const c = mk('xc'), solo = mk('xs'), fr = mk('xf');
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, A = WM._api(), P = WM._pexp;
const g = 'hestia'; c.wd.god = g; fr.wd.god = g;
for (const n of W.npcs) if (n.fam === g || n.fam === 'hermes') n.fam = 'apollo';
const fam = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos' && n.fam !== 'apollo').slice(0, 10);
fam.forEach((n, i) => { n.fam = g; n.lv = i === 0 ? 4 : 3; n.st = 'town'; n.trap = 0; n.role = i % 4 === 3 ? 'heal' : 'front'; n.cmdXp = i === 0 ? 2000 : 0; });
solo.wd.god = 'hermes'; // 沒有家人：沒有指揮官
const cmd = (o, m) => H.first('command', o, m);
const home = () => { c.trip = null; c.loc = { town: true }; c.solo = null; c.maxFloor = 20; for (const n of fam) { n.st = 'town'; n.sub = 0; } };
const endExp = (o) => { if (A.wdOf(o).pexp) P.pexpEnd(o, false, '測試結束。', null, true); home(); };
const D0 = A.clock().day;
// 1. 冷卻好了就會來問一次
H.run('worldDay', D0);
t('還沒去：指揮官來問（寄信）', !!c.wd.cxCall && c.wd.inbox.some((i) => /要一起去嗎/.test(i.s)), c.wd.inbox.map((i) => i.s));
t('沒有指揮官的眷族：沒人來問', !solo.wd.cxCall);
t('畫面：在問你', CX.view(c).call === true);
// 2. 拒絕：隔兩個世界日再問
t('拒絕', cmd(c, { a: 'cx_decline' }) === null && !c.wd.cxCall && c.log.some((l) => /過兩天我再問你/.test(l.s)));
t('畫面：大約兩個世界日後再問', CX.view(c).next === 2, CX.view(c).next);
H.run('worldDay', D0 + 1); t('隔天不問', !c.wd.cxCall);
H.run('worldDay', D0 + 2); t('兩個世界日後再問', !!c.wd.cxCall);
// 3. 放著不回：過期算拒絕，再隔兩天
const exp = c.wd.cxCall; H.run('worldDay', exp + 1); t('放著不回：過期了不再問', !c.wd.cxCall && c.wd.cxNext === exp + 3, [c.wd.cxCall, c.wd.cxNext]);
H.run('worldDay', exp + 3); t('再隔兩天又來問', !!c.wd.cxCall);
// 4. 答應：用掉這次的邀請；24 小時內不再來問
t('跟他商量（用邀請）', cmd(c, { a: 'cx_ask' }) === null && c.wd.cxPlan && c.wd.cxPlan.via === 'inv', c.wd.cxPlan);
t('出發', cmd(c, { a: 'cx_go' }) === null && c.wd.pexp, c.log.slice(-2).map((l) => l.s));
t('邀請用掉了、自己請的那次還在', !!c.wd.xq.invAt && !c.wd.xq.selfAt);
endExp(c);
H.run('worldDay', exp + 4); t('邀請還在冷卻：不再來問', !c.wd.cxCall);
// 5. 自己請一次
t('自己請他安排一次', cmd(c, { a: 'cx_ask' }) === null && c.wd.cxPlan.via === 'self');
t('出發（自己請的）', cmd(c, { a: 'cx_go' }) === null && c.wd.pexp && !!c.wd.xq.selfAt);
endExp(c);
t('自己請的也用掉了：不能再請', /剛才已經請指揮官安排過/.test(cmd(c, { a: 'cx_ask' }) || ''));
t('畫面：兩次都用掉', (() => { const v = CX.view(c); return v.inv === 1 && v.self === 1 && !v.call; })());
// 6. 不能自己組團
t('有指揮官：不能自己組', /交給指揮官/.test(cmd(c, { a: 'w_pexp', to: 22, sup: 20 }) || ''));
t('沒有指揮官的眷族：可以自己組一次', cmd(solo, { a: 'w_pexp', to: 22, sup: 20 }) === null && solo.wd.pexp && !!solo.wd.xq.selfAt);
// 7. 加入朋友的遠征也算一次
fr.wd.xq = { invAt: now, selfAt: now };
t('兩次都還在冷卻：不能加入朋友的遠征', /剛才已經請指揮官安排過/.test(cmd(fr, { a: 'w_pexpj', id: 'xs' }) || ''));
fr.wd.xq = { invAt: now, selfAt: null };
t('還有自己的那次：可以加入，並用掉', cmd(fr, { a: 'w_pexpj', id: 'xs' }) === null && !!fr.wd.xq.selfAt);
endExp(solo);
t('沒有指揮官的眷族：冷卻中第二次不行', /剛才已經/.test(cmd(solo, { a: 'w_pexp', to: 22, sup: 20 }) || ''));
// 8. 過現實 24 小時：都恢復
now += CX.CD_MS; c.wd.cxNext = null;
H.run('worldDay', exp + 5); t('過了現實 24 小時：指揮官又來問', !!c.wd.cxCall && CX.view(c).inv === 0 && CX.view(c).self === 0);
cmd(c, { a: 'cx_decline' });
t('拒絕了邀請，自己請的那次還能用', cmd(c, { a: 'cx_ask' }) === null && c.wd.cxPlan.via === 'self');
// 9. Lv.2：不能自己請，只能等他來問
{ const L = mk('xl', 2); L.wd.god = g; L.maxFloor = 10; L.wd.xq = null;
  t('Lv2：沒人問時不能請', /召集/.test(cmd(L, { a: 'cx_ask' }) || ''));
  H.run('worldDay', exp + 6); t('Lv2 也會被問', !!L.wd.cxCall && L.wd.inbox.some((i) => /你也來/.test(i.s)));
  t('Lv2：被問了可以跟', cmd(L, { a: 'cx_ask' }) === null && L.wd.cxPlan && L.wd.cxPlan.via === 'inv'); }
// 10. 畫面：冷卻剩幾分鐘（現實連續 24 小時）
{ now = new Date(2026, 11, 10, 12, 0).getTime(); c.wd.xq = { invAt: now - 23 * 3600e3, selfAt: now - 23 * 3600e3 };
  const v = CX.view(c); t('畫面：離冷卻結束還有約 60 分鐘', v.reset === 60, v.reset); }
// 11. 舊存檔日曆日遷移：今天用過 → 剩到午夜的時間當滾動剩餘
{ const mid = new Date(2026, 11, 10, 23, 0).getTime(); now = mid;
  const M = mk('xm', 3); M.wd.god = g; M.wd.xq = { k: 20261210, inv: 1, self: 1 };
  const v = CX.view(M); t('舊日曆存檔遷移後仍在冷卻', v.inv === 1 && v.self === 1 && v.reset === 60, v);
  now += 60 * 60e3; t('舊日曆存檔：過了原午夜就恢復', CX.view(M).inv === 0 && CX.view(M).self === 0); }
console.log(`xcd: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
