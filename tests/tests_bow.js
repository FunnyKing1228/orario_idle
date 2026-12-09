'use strict';
// 玩家弓（2026-12-09）：武器種類、連射／飛行、武技、裝備、掉落（B1–18 照舊、B19 起才有弓）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_bow_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), I = require(ROOT + '/src/items'), AD = require(ROOT + '/src/artsdata'), A = require(ROOT + '/src/arts');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('武器種類有弓', D.WTYPE.bow && D.WTYPE.bow.n === '弓' && D.WEAP.bow && D.WEAP_DESC.bow);
t('十五招武技', AD.ART_ORDER.bow.length === 15 && AD.ART_ORDER.bow.every((k) => AD.ARTS[k] && AD.ARTS[k].w === 'bow'));
t('雙手武器', !!D.WTYPE.bow.twoHand && !!I.WEAPON_T.bow.twoHand);
// 創角
const c = E.newChar('bw', 'bw', 'bow'), sp = E.newChar('sp', 'sp', 'spear');
t('創角拿練習用弓', E.gw(c).t === 'bow' && c.eq.weapon && c.eq.weapon.n === '練習用弓' && c.eq.weapon.form === 'bow', c.eq.weapon);
t('起始帶暴擊和命中', c.eq.weapon.fixed.crit > 0 && c.eq.weapon.fixed.dex > 0, c.eq.weapon.fixed);
t('拿弓不能同時拿盾', (() => { const sh = E.fromGear('buckler'); c.inv.push(sh); return E.equip(c, sh.id) === '拿著雙手武器，不能再拿盾。' && !c.eq.shield; })());
// 裝備表
const bows = Object.values(D.GEAR).filter((g) => g.sub === 'bow');
t('商店 2 把、訂做至少 7 把', bows.filter((g) => g.src === 'shop').length === 2 && bows.filter((g) => g.src === 'craft' && !g.form).length >= 7);
t('弓都有攻擊、沒有負屬性', bows.every((g) => g.fixed.atk > 0 && Object.values(g.fixed).every((v) => v > 0)));
const mats = new Set(Object.values(D.DROPS).flat().map((x) => x[0]));
t('訂做素材都掉得到', bows.filter((g) => g.need).every((g) => Object.keys(g.need).every((m) => mats.has(m))), bows.filter((g) => g.need).flatMap((g) => Object.keys(g.need)).filter((m) => !mats.has(m)));
// 掉落：B1–18 不掉弓（紅線），B19 起會
let seed = 11; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const subs = (f) => { const n = {}; for (let i = 0; i < 4000; i++) { const it = I.makeItem(R, { slot: 'weapon', band: I.bandOf(f), q: 'plain', f }); n[it.sub] = (n[it.sub] || 0) + 1; } return n; };
t('B10 不掉弓', !subs(10).bow, subs(10));
t('B18 不掉弓', !subs(18).bow);
const s25 = subs(25); t('B25 會掉弓', s25.bow > 400 && s25.bow < 1200, s25);
t('B25 仍會掉法杖', s25.staff > 400, s25);
{ const it = I.makeItem(R, { slot: 'weapon', sub: 'bow', band: 12, q: 'plain', f: 30 }); t('掉落的弓帶暴擊或命中', (it.fixed.crit > 0 || it.fixed.dex > 0) && /弓$/.test(it.n), it); }
// 飛行：弓不受 mist 懲罰；短刀會
{ const fly = (w) => { const x = E.newChar('f' + w, 'f', w); x.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 }; x.arts = A.init(x).arts; x.mons = [{ id: 1, n: '苔蛾', k: 'moth', hp: 100, maxhp: 100, dex: 70, def: 0, tags: ['flying'], st: {} }]; x.loc = { f: 1, zone: 'main', town: false }; const p = E.stats(x); let miss = 0; for (let i = 0; i < 40; i++) { const m = x.mons[0]; m.hp = 100; A.strike(x, p, m, 1, '試射', false, { basic: 1, noGain: 1 }); if (m.hp >= 100) miss++; } return miss; };
  const mb = fly('bow'), md = fly('dagger');
  t('弓打飛行怪較不易落空', mb < md && mb < 12, [mb, md]);
}
// 實戰：武技放得出來、熟練度記在弓
c.maxFloor = 3; c.potions = 30; c.log = []; c.online = true;
c.arts.mastery.bow = 20000; c.arts.mp = E.stats(c).maxmp;
A.setGam(c, [...['o_rain', 'o_pierce', 'o_shot'].map((k) => ({ c: 'always', x: null, a: 'art:' + k })), ...c.arts.gam]);
const world = { chars: { bw: c } }; let err = null;
try { E.goDungeon(c, 2, 'main'); for (let i = 0; i < 2400; i++) E.tick(world, Date.now()); } catch (e) { err = e.stack; }
t('跑 20 分鐘沒有錯誤', !err, err);
const L = c.log.map((l) => l.s).join('\n');
for (const k of ['瞄準', '箭雨', '貫穿箭']) t(`武技「${k}」放得出來`, L.includes(k));
t('熟練度記在弓', c.arts.mastery.bow > 20000);
t('槍的成長係數沒被動到', D.WTYPE.spear.gk === .8 && D.WTYPE.dagger.gk === .78);
console.log(`bow: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
