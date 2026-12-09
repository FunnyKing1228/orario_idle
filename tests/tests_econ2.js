'use strict';
// 收緊經濟（2026-12-08）：中層起強化更貴、B19 起裝備掉落減半、高等回復藥人人可買但貴、一次性魔劍
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_econ2_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), I = require(ROOT + '/src/items'), D = require(ROOT + '/src/data'), MS = require(ROOT + '/src/msword');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
// 強化費
const old = (it) => Math.round(({ plain: 80, fine: 120, rare: 240 }[it.q]) * it.band * 3 * (1 + it.plus * .5) * 1.3 ** it.plus);
for (const b of [1, 2, 3]) t(`階 ${b} 強化費不變`, I.enhCost({ q: 'plain', band: b, plus: 4 }) === old({ q: 'plain', band: b, plus: 4 }));
t('階 6 約 ×2.2', Math.abs(I.enhCost({ q: 'fine', band: 6, plus: 3 }) / old({ q: 'fine', band: 6, plus: 3 }) - 2.2) < .01);
t('階 12 約 ×4.6', Math.abs(I.enhCost({ q: 'plain', band: 12, plus: 8 }) / old({ q: 'plain', band: 12, plus: 8 }) - 4.6) < .01);
// 掉落：B18 照舊、B19 減半；稀有怪不受影響
const rate = (f, rare, n = 200000) => { let s = 1, hit = 0; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < n; i++) if (I.rollDrop(r, f, rare)) hit++; return hit / n; };
const r18 = rate(18), r19 = rate(19), r30 = rate(30);
t('B18 掉落約 3%', Math.abs(r18 - .03) < .004, r18);
t('B19 掉落約 1.5%', Math.abs(r19 - .015) < .003, r19);
t('B30 也減半', Math.abs(r30 - .015) < .003, r30);
t('稀有怪一定掉', rate(25, true, 2000) > .99);
// 高等回復藥
const world = { chars: {} };
const c = E.newChar('ec', 'ec', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.ec = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const cmd = (m) => H.first('command', c, m);
c.money = 100000;
t('外人也買得到高等回復藥：₣6000', cmd({ a: 'w_hipot', n: 1 }) === null && c.money === 94000, c.money);
c.wd.rep.dian = 40; cmd({ a: 'w_hipot', n: 1 }); t('熟客 ₣2400', c.money === 91600, c.money);
c.wd.god = 'dian'; cmd({ a: 'w_hipot', n: 1 }); t('成員 ₣1200', c.money === 90400, c.money);
t('店家畫面寫價錢', WM._pvp.heavyView(c).shop.hipot === 1200);
// 魔劍：購買
c.money = 300000;
t('買魔劍', cmd({ a: 'msw_buy', g: 'lo', el: 'fire' }) === null && c.money === 280000 && c.msw.length === 1);
cmd({ a: 'msw_buy', g: 'hi', el: 'thunder' }); cmd({ a: 'msw_buy', g: 'lo', el: 'ice' });
t('最多 3 把', typeof cmd({ a: 'msw_buy', g: 'lo', el: 'fire' }) === 'string' && c.msw.length === 3);
t('亂給種類不行', typeof cmd({ a: 'msw_buy', g: 'x', el: 'fire' }) === 'string');
c.loc = { f: 5, zone: D.FLOORS[5].areas[0].k }; c.money = 1e6;
t('地城裡不能買', typeof cmd({ a: 'msw_buy', g: 'lo', el: 'fire' }) === 'string');
t('店家畫面有魔劍', (() => { c.loc = { town: true }; const s = WM._pvp.heavyView(c).shop.msw; return s && s.have.length === 3 && s.g.hi.cost === 90000; })());
// 魔劍：揮出去
c.loc = { f: 26, zone: D.FLOORS[26].areas[0].k }; c.state = 'hunt'; c.mons = []; c.sess = { secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
for (let i = 0; i < 4; i++) E.spawn(c);
const mk = (k, hp) => c.mons.find((m) => m.k === k);
c.msw = [{ el: 'thunder', g: 'hi' }];
const before = c.mons.map((m) => m.hp), n0 = c.mons.length;
MS._swing(c, 0);
t('揮完就碎', c.msw.length === 0);
t('戰報有寫', c.log.some((l) => /拔出雷之上等魔劍/.test(l.s)), c.log.slice(-2).map((l) => l.s));
t('一般怪吃了傷害或倒下', c.mons.length < n0 || c.mons.every((m, i) => m.hp < before[i]));
// 強敵最多削三成
c.mons = []; E.spawn(c); const bm = c.mons[0]; bm.rare = 1; bm.maxhp = bm.hp = 100000;
c.msw = [{ el: 'fire', g: 'hi' }]; MS._swing(c, 0);
t('強敵最多削 30%', bm.hp === 70000 || (bm.hp >= 70000 && bm.hp < 100000), bm.hp);
// 自動使用：4 隻以上才揮；冷卻
c.mons = []; E.spawn(c, D.areaOf(c.loc.f, c.loc.zone).mons.find((k) => !D.MON[k].rare)); Object.assign(c.mons[0], { elite: 0, rare: 0, ext: 0 }); /* 固定一隻普通怪：隨機叫怪偶爾抽到稀有／精英，魔劍本來就會揮 */ c.msw = [{ el: 'fire', g: 'lo' }]; c._mswCd = 0;
H.run('combatTick', c, E.stats(c)); t('只有 1 隻普通怪：不揮', c.msw.length === 1);
for (let i = 0; i < 4; i++) E.spawn(c); c.mons.forEach((m) => { m.maxhp = m.hp = 1e6; });
H.run('combatTick', c, E.stats(c)); t('4 隻以上：自動揮', c.msw.length === 0, c.mons.length);
c.msw = [{ el: 'fire', g: 'lo' }]; H.run('combatTick', c, E.stats(c)); t('冷卻中不再揮', c.msw.length === 1);
// 弱點挑選：上等 vs 屬性
c.mons = []; E.spawn(c); const w = (D.MON[c.mons[0].k].weak || [])[0];
if (w) { c.msw = [{ el: w === 'fire' ? 'ice' : 'fire', g: 'lo' }, { el: w, g: 'lo' }]; t('挑打得到弱點的那把', MS._pick(c) === 1); } else pass++;
console.log(`econ2: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
