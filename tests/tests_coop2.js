// 真人組隊第二批：隊友被打的紀錄、突發事件全隊共享、合作紀錄與聲望
'use strict';
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_coop2_tmp';
const E = require(ROOT + '/src/engine'), CO = require(ROOT + '/src/coop'), F = require(ROOT + '/src/fun'), H = require(ROOT + '/src/hooks');
let s = 11, force = null; E.setRandom(() => (force != null ? force : (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || info === undefined ? '' : '  ' + info}`); };
const world = { chars: {} };
const mk = (id, w) => { const c = E.newChar(id, id, w); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
const A = mk('ca', 'sword'), B = mk('cb', 'dagger');
const tick = (n) => { for (let i = 0; i < n; i++) { A.lastSeen = B.lastSeen = Date.now(); E.tick(world, Date.now()); } };
const has = (c, re) => c.log.some((l) => re.test(l.s));
E.command(A, { a: 'c_inv', n: 'cb' }); E.command(B, { a: 'c_acc', g: A.coop.g });
E.command(A, { a: 'go', f: 1, zone: 'main' });
tick(80);
for (let i = 0; i < 400 && !A.mons.length; i++) tick(1);
t('同一場戰鬥', A.mons === B.mons && A.mons.length > 0);
A.hp = B.hp = 1e9; // 不要倒
tick(600);
t('隊友被打：A 看得到 cb 被打', has(A, /打中 cb/), A.log.slice(-5).map((l) => l.s).join(' / '));
t('隊友被打：B 看得到 ca 被打', has(B, /打中 ca/));
t('隊員不自己觸發事件', !B.ev.cur && !B.ev.ask);
// 強制觸發泉水（只看全隊）
A.hp = 10; B.hp = 10; A.ev.cd = 0; A.ev.cur = null; A.ev.ask = null;
A.log.length = 0; B.log.length = 0; const fire0 = 0;
let fired = false; for (let i = 0; i < 20 && !fired; i++) { tick(1); fired = A.log.slice(fire0).some((l) => /異常事態|發現|相遇/.test(l.s)); }
t('隊長觸發了事件', fired, JSON.stringify([A.loc, A.state, A.hp, A.ev, A.log.slice(-4).map((l) => l.s)]));
const evA = A.log.slice(fire0).filter((l) => /異常事態|發現/.test(l.s)).length, evB = B.log.filter((l) => /異常事態|發現/.test(l.s)).length;
t('隊員也看得到事件（相遇除外）', evB > 0 || A.log.slice(fire0).some((l) => /相遇/.test(l.s)), `${evA} ${evB}`);
// 牛頭人：逃跑時共用的怪一起清掉
A.ev.cur = null; A.ev.ask = { k: 'mino', t: 20 }; E.spawnK ? 0 : 0;
H.api.spawnK(A, 'mino');
const mino = A.mons.find((m) => m.k === 'mino');
B.log.length = 0; force = 0.01; F.answer(A, 'flee'); force = null;
tick(2);
t('逃跑：牛頭人從共用的怪裡消失', !A.mons.includes(mino) && !B.mons.includes(mino));
t('逃跑：隊員看到隊長喊撤', has(B, /撤/));
// 強化種：有出手的人各拿一整份
A.state = B.state = 'hunt'; A.hunt = true; tick(4);
const el0 = [A.cnt.elite || 0, B.cnt.elite || 0];
const m = { id: 9999, k: A.mons[0] ? A.mons[0].k : 'kobold', n: '強化種・測試', hp: 1, maxhp: 1, pk: 2, lv: 1, atk: 1, def: 1, spd: 1, dex: 1, val: 10, atb: 0, elite: true, co: A.coop.g, dm: { ca: 5, cb: 5 } };
A.mons.push(m); E.kill(A, m);
t('強化種：兩個人都算打倒', (A.cnt.elite || 0) === el0[0] + 1 && (B.cnt.elite || 0) === el0[1] + 1, JSON.stringify([el0, A.cnt.elite, B.cnt.elite]));
// 合作紀錄：一起回地面 → 存進 wd.co
E.command(A, { a: 'town' });
tick(120);
t('回到地面', A.loc.town && B.loc.town, JSON.stringify([A.loc, B.loc]));
const r = A.wd && A.wd.co;
t('合作紀錄寫進存檔', r && r.runs >= 1 && r.with.cb && r.with.cb.secs >= 60, JSON.stringify(r));
t('紀錄訊息', has(A, /合作紀錄/));
const v = E.view ? null : null;
console.log(`\n${pass} 通過，${fail} 失敗`);
require('fs').rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
