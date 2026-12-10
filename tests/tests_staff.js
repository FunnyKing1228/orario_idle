'use strict';
// R1 法杖（2026-12-08）：武器種類、魔力彈、武技、裝備、掉落（B1–18 照舊、B19 起才有法杖）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_staff_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), I = require(ROOT + '/src/items'), AD = require(ROOT + '/src/artsdata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('武器種類有法杖', D.WTYPE.staff && D.WTYPE.staff.n === '法杖' && D.WEAP.staff && D.WEAP_DESC.staff);
t('十五招武技（S3）', AD.ART_ORDER.staff.length === 15 && AD.ART_ORDER.staff.every((k) => AD.ARTS[k] && AD.ARTS[k].w === 'staff'));
// 創角、數值
const c = E.newChar('st', 'st', 'staff'), s0 = E.newChar('sw', 'sw', 'sword');
t('創角拿見習法杖', E.gw(c).t === 'staff' && c.eq.weapon && c.eq.weapon.n === '見習法杖', E.gw(c));
const ps = E.stats(c), pw = E.stats(s0);
t('精神力上限 ×1.2', ps.maxmp === Math.round(pw.maxmp * 1.2), [ps.maxmp, pw.maxmp]);
t('魔法攻擊比拿劍高', ps.matk > pw.matk * 1.15, [ps.matk, pw.matk]);
// 裝備表
const staves = Object.values(D.GEAR).filter((g) => g.sub === 'staff');
t('商店 2 把、訂做 12 把', staves.filter((g) => g.src === 'shop').length === 2 && staves.filter((g) => g.src === 'craft' && !g.form).length === 12); // 另外 R2 補的短杖、長杖在 tests_wform；含無圖 B51–70 的 5 把
t('法杖都有魔法威力、沒有負屬性', staves.every((g) => g.fixed.magPct > 0 && Object.values(g.fixed).every((v) => v > 0)));
const mats = new Set(Object.values(D.DROPS).flat().map((x) => x[0]));
t('訂做素材都掉得到', staves.filter((g) => g.need).every((g) => Object.keys(g.need).every((m) => mats.has(m))), staves.filter((g) => g.need).flatMap((g) => Object.keys(g.need)).filter((m) => !mats.has(m)));
t('越深越強', staves.filter((g) => g.src === 'craft' && !g.form).sort((a, b) => a.b - b.b).every((g, i, A) => !i || g.fixed.magPct >= A[i - 1].fixed.magPct));
t('屬性名稱：魔法威力', I.fmtStat('magPct', .1).includes('魔法威力'));
// 掉落：B1–18 不會掉法杖（紅線：掉落池照舊），B19 起會
let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const subs = (f) => { const n = {}; for (let i = 0; i < 4000; i++) { const it = I.makeItem(R, { slot: 'weapon', band: I.bandOf(f), q: 'plain', f }); n[it.sub] = (n[it.sub] || 0) + 1; } return n; };
t('B10 不掉法杖', !subs(10).staff, subs(10));
t('B18 不掉法杖', !subs(18).staff);
const s25 = subs(25); t('B25 會掉法杖（約 1/7）', s25.staff > 350 && s25.staff < 900, s25);
{ const it = I.makeItem(R, { slot: 'weapon', sub: 'staff', band: 12, q: 'plain', f: 30 }); t('掉落的法杖帶魔法威力、精神力', it.fixed.magPct > .15 && it.fixed.mpPct > .1 && it.n.endsWith('杖'), it); }
// 實戰：魔力彈長魔力、不長力量；武技都放得出來
c.maxFloor = 3; c.potions = 30; c.log = []; c.online = true;
c.arts.mastery.staff = 20000; c.arts.mp = E.stats(c).maxmp; require(ROOT + '/src/arts').setGam(c, [...['t_nova', 't_burst', 't_bolt'].map((k) => ({ c: 'always', x: null, a: 'art:' + k })), ...c.arts.gam]);
const world = { chars: { st: c } }; let now = Date.now(); E.goDungeon(c, 2, 'main');
const str0 = c.pend.str, mag0 = c.pend.mag;
let err = null; try { for (let i = 0; i < 2400; i++) { E.tick(world, Date.now()); } } catch (e) { err = e.stack; }
t('跑 20 分鐘沒有錯誤', !err, err);
t('魔力有長', c.pend.mag - mag0 > 1, c.pend.mag);
t('力量幾乎沒長（普攻不給力量）', c.pend.str - str0 < (c.pend.mag - mag0) * .2, [c.pend.str, c.pend.mag]);
const L = c.log.map((l) => l.s).join('\n');
for (const k of ['魔力箭', '魔力爆發', '星屑']) t(`武技「${k}」放得出來`, L.includes(AD.ARTS[AD.ART_ORDER.staff.find((x) => AD.ARTS[x].n === k)].n) || new RegExp(k === '魔力箭' ? '魔力箭射中' : k === '魔力爆發' ? '魔力打中' : '星屑落下').test(L));
t('熟練度記在法杖', c.arts.mastery.staff > 20000);
console.log(`staff: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
