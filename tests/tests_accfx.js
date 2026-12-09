'use strict';
// R5 飾品效果（12-08）：新詞條只在 B19 起出現；吸血、反擊、魔力回復、強敵傷害、狀態抗性、掉落率、探索
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_accfx_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), I = require(ROOT + '/src/items'), H = require(ROOT + '/src/hooks'), AX = require(ROOT + '/src/accfx'), AR = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const NEW = ['leech', 'counter', 'mpRegen', 'dropK', 'stairs', 'vsStrong', 'stRes'];
t('七個新詞條', NEW.every((k) => I.AFFIX[k] && I.AFFIX[k].minB === 9));
t('帶 9 以下不出（保 B1–18）', NEW.every((k) => I.AFFIX[k].minB === 9));
t('深層可出到武器／手套等', I.AFFIX.leech.slots.includes('weapon') && I.AFFIX.vsStrong.slots.includes('hands') && I.AFFIX.counter.slots.includes('shield'));
t('數值都是正的', NEW.every((k) => I.AFFIX[k].v.every((v) => v > 0)));
// 掉落：B1–18 飾品不會有，B19 起會有
let seed = 11; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const seen = (f) => { const n = {}; for (let i = 0; i < 3000; i++) for (const slot of ['ring', 'neck', 'ear']) { const it = I.makeItem(R, { slot, band: I.bandOf(f), q: 'rare', f }); for (const l of it.lines) n[l.s] = (n[l.s] || 0) + 1; } return n; };
const s18 = seen(18), s30 = seen(30);
t('B18 沒有新詞條', NEW.every((k) => !s18[k]), NEW.filter((k) => s18[k]));
t('B30 每個新詞條都出現', NEW.every((k) => s30[k] > 20), NEW.map((k) => k + ':' + s30[k]));
t('文字', I.fmtStat('leech', .05) === '吸血 +5%' && I.fmtStat('stRes', .3) === '狀態抗性 +30%', I.fmtStat('leech', .05));
// 加成計算
const c = E.newChar('ax', 'ax', 'sword'); c.log = []; c.online = true; c.loc = { town: true }; c.lv = 3;
for (const k of ['str', 'end', 'dex', 'agi']) c.st[k] = 900;
t('沒戴的人沒有加成', AX.acc(c) === null);
const ring = I.makeItem(R, { slot: 'ring', band: 12, q: 'plain', f: 25 }); ring.lines = [{ s: 'leech', tier: 1, v: .05 }, { s: 'vsStrong', tier: 1, v: .15 }, { s: 'counter', tier: 1, v: .9 }];
const ear = I.makeItem(R, { slot: 'ear', band: 12, q: 'plain', f: 25 }); ear.lines = [{ s: 'stRes', tier: 1, v: .3 }, { s: 'mpRegen', tier: 1, v: .008 }, { s: 'stairs', tier: 1, v: .2 }];
const neck = I.makeItem(R, { slot: 'neck', band: 12, q: 'plain', f: 25 }); neck.lines = [{ s: 'dropK', tier: 1, v: .2 }];
c.eq.ring = ring; c.eq.ear = ear; c.eq.neck = neck;
const A = AX.acc(c); t('加總、有上限', A.leech === .05 && A.counter === AX.CAP.counter && A.stRes === .3, A);
t('掉落率進到裝備加總', Math.abs(E.gearFx(c).dropK - .2) < 1e-9);
// 狀態抗性
c.arts.st = {}; AR.applyP(c, { atk: 10 }, 'slow', 10); t('緩速時間 ×0.7', Math.abs(c.arts.st.slow.t - 7) < 1e-9, c.arts.st.slow);
// 強敵傷害
t('強敵 ×1.15', Math.abs(H.mul('dealK', c, { rare: 1 }, {}) - 1.15) < 1e-9, H.mul('dealK', c, { rare: 1 }, {}));
t('普通怪不加', H.mul('dealK', c, { k: 'goblin' }, {}) === 1);
// 吸血：dealt
const p = E.stats(c); c.hp = 10; H.run('dealt', c, {}, 100, { p }); t('吸血 5%', Math.abs(c.hp - 15) < 1e-9, c.hp);
// 魔力回復：每 0.5 秒 0.4%
c.arts.mp = 0; c.mons = [{}]; H.run('combatTick', c, p); t('魔力回復', Math.abs(c.arts.mp - p.maxmp * .004) < 1e-9, c.arts.mp); c.mons = [];
// 探索：+20%
c.maxFloor = 25; c.explore = {}; E.explore(c, 25, 10); const e1 = c.explore[25]; c.eq.ear = null; c.explore = {}; E.explore(c, 25, 10); const e0 = c.explore[25]; c.eq.ear = ear;
t('探索 ×1.2', Math.abs(e1 / e0 - 1.2) < 1e-9, [e1, e0]);
// 實戰：反擊、吸血跑起來沒錯
c.maxFloor = 12; c.potions = 50; c.hp = E.stats(c).maxhp; const world = { chars: { ax: c } };
t('出發', E.goDungeon(c, 10, 'wood') == null);
let err = null; try { for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
t('跑 20 分鐘沒錯誤', !err, err);
// 反擊：被打時（機率上限 35%）回敬一下
{ c.mons = []; E.spawn(c); const m = c.mons[0]; m.hp = m.maxhp = 1e6; let n = 0; for (let i = 0; i < 200; i++) { const h0 = m.hp; H.run('taken', c, m, 5, { p: E.stats(c) }); if (m.hp < h0) n++; }
  t('反擊約 35%', n > 45 && n < 95, n); t('紀錄寫反擊', c.log.some((l) => l.s.includes('順勢反擊'))); c.mons = []; }
console.log(`accfx: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
