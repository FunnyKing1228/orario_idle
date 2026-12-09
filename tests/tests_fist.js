'use strict';
// 玩家拳套（2026-12-09）：武器種類、重拳暈眩、武技、裝備、掉落（B1–18 照舊、B19 起才有拳）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_fist_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), I = require(ROOT + '/src/items'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('武器種類有拳套', D.WTYPE.fist && D.WTYPE.fist.n === '拳套' && D.WEAP.fist && D.WEAP_DESC.fist);
t('十五招武技', AD.ART_ORDER.fist.length === 15 && AD.ART_ORDER.fist.every((k) => AD.ARTS[k] && AD.ARTS[k].w === 'fist'));
t('雙手武器', !!D.WTYPE.fist.twoHand && !!I.WEAPON_T.fist.twoHand);
const c = E.newChar('fs', 'fs', 'fist');
t('創角拿練習用拳套', E.gw(c).t === 'fist' && c.eq.weapon && c.eq.weapon.n === '練習用拳套' && c.eq.weapon.form === 'glove', c.eq.weapon);
t('拿拳不能同時拿盾', (() => { const sh = E.fromGear('buckler'); c.inv.push(sh); return E.equip(c, sh.id) === '拿著雙手武器，不能再拿盾。' && !c.eq.shield; })());
const fists = Object.values(D.GEAR).filter((g) => g.sub === 'fist');
t('商店 2 把、訂做至少 7 把', fists.filter((g) => g.src === 'shop').length === 2 && fists.filter((g) => g.src === 'craft' && !g.form).length >= 7);
t('拳套都有攻擊、沒有負屬性', fists.every((g) => g.fixed.atk > 0 && Object.values(g.fixed).every((v) => v > 0)));
const mats = new Set(Object.values(D.DROPS).flat().map((x) => x[0]));
t('訂做素材都掉得到', fists.filter((g) => g.need).every((g) => Object.keys(g.need).every((m) => mats.has(m))), fists.filter((g) => g.need).flatMap((g) => Object.keys(g.need)).filter((m) => !mats.has(m)));
let seed = 13; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const subs = (f) => { const n = {}; for (let i = 0; i < 4000; i++) { const it = I.makeItem(R, { slot: 'weapon', band: I.bandOf(f), q: 'plain', f }); n[it.sub] = (n[it.sub] || 0) + 1; } return n; };
t('B10 不掉拳', !subs(10).fist);
t('B18 不掉拳', !subs(18).fist);
const s25 = subs(25); t('B25 會掉拳', s25.fist > 300 && s25.fist < 1000, s25);
// 第三下重拳會暈
{ const x = E.newChar('fz', 'fz', 'fist'); x.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 }; A.init(x); x.loc = { f: 1, zone: 'main', town: false };
  x.mons = [{ id: 1, n: '哥布林', k: 'gob', hp: 1e6, maxhp: 1e6, dex: 1, def: 0, st: {}, atb: 0 }];
  x.combo = 2; // 下一拳是第三下
  let stun = 0; for (let i = 0; i < 40; i++) { const m = x.mons[0]; m.st = {}; delete m.sti; m.hp = 1e6; x.combo = 2; E.basicAttack(x, E.stats(x), m); if (m.st.stun) stun++; }
  t('第三下重拳約一半會暈', stun > 10 && stun < 35, stun);
}
c.maxFloor = 3; c.potions = 30; c.log = []; c.online = true;
c.arts.mastery.fist = 20000; c.arts.mp = E.stats(c).maxmp;
A.setGam(c, [...['f_flurry', 'f_kick', 'f_jab'].map((k) => ({ c: 'always', x: null, a: 'art:' + k })), ...c.arts.gam]);
const world = { chars: { fs: c } }; let err = null;
try { E.goDungeon(c, 2, 'main'); for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
t('跑 20 分鐘沒有錯誤', !err, err);
const L = c.log.map((l) => l.s).join('\n');
for (const k of ['直拳', '亂拳', '迴旋踢']) t(`武技「${k}」放得出來`, L.includes(k));
t('熟練度記在拳', c.arts.mastery.fist > 20000);
t('其他武器 gk 沒被動到', D.WTYPE.bow.gk === .63 && D.WTYPE.spear.gk === .8);
console.log(`fist: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
