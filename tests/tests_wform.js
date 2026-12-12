'use strict';
// R2 武器的型（2026-12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_wform_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), I = require(ROOT + '/src/items'), WF = require(ROOT + '/src/wforms');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('每種武器至少有四型', Object.keys(D.WTYPE).every((k) => I.WFORM[k] && I.WFORM[k].length >= 4));
t('非基本型都有特色、沒有負數', Object.values(I.WFORM).flatMap((L) => L.slice(1)).every((F) => F.atkK > .8 && F.atkK < 1 && Object.values(F.fx).every((v) => v > 0)));
let seed = 11; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// B1–18：數值照舊、只換名字；不多吃亂數
const early = []; for (let i = 0; i < 600; i++) early.push(I.makeItem(R, { slot: 'weapon', band: I.bandOf(12), q: 'plain', f: 12 }));
t('B12 的掉落數值和基本一樣', early.every((it) => JSON.stringify(it.fixed) === JSON.stringify(I.baseStats('weapon', it.sub, it.band))));
t('B12 的掉落有各種型的名字', new Set(early.filter((it) => it.sub === 'sword').map((it) => it.form)).size >= 4, [...new Set(early.map((it) => it.n))].slice(0, 8));
t('名字照型', early.every((it) => it.n.endsWith(I.formOf(it).n)));
{ let s1 = 5, s2 = 5; const r1 = () => ((s1 = (s1 * 16807) % 2147483647) / 2147483647), r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
  I.makeItem(r1, { slot: 'weapon', band: 3, q: 'fine', f: 5 }); I.makeItem(r2, { slot: 'armor', band: 3, q: 'fine', f: 5 });
  t('B1–18 的型不吃亂數（亂數順序照舊）', r1() === r2()); }
// B19 起：型有差異
const deep = []; for (let i = 0; i < 900; i++) deep.push(I.makeItem(R, { slot: 'weapon', band: I.bandOf(30), q: 'plain', f: 30 }));
const base = (it) => I.baseStats('weapon', it.sub, it.band);
const alt = deep.filter((it) => it.form !== I.formsOf(it.sub)[0].k), plain = deep.filter((it) => it.form === I.formsOf(it.sub)[0].k);
t('深層：三型都會掉', alt.length > 450 && plain.length > 200, [alt.length, plain.length]);
t('深層基本型數值照舊', plain.every((it) => JSON.stringify(it.fixed) === JSON.stringify(base(it))));
t('深層非基本型：攻擊打折、多一個特色', alt.every((it) => it.fixed.atk < base(it).atk && Object.keys(I.formOf(it).fx).every((k) => it.fixed[k] > (base(it)[k] || 0))), alt.find((it) => !(it.fixed.atk < base(it).atk)));
const rap = deep.find((it) => it.form === 'rapier'); t('細劍：命中照階加', rap && rap.fixed.dex === 3 * rap.band && rap.n.endsWith('細劍'), rap);
// 訂做款
t('補了 42 把訂做（每種武器 3 非基本型各 2）', WF.ADDED.length === 42, WF.ADDED.length);
const G = WF.ADDED.map((k) => D.GEAR[k]);
t('訂做款都有型、素材、沒有負屬性', G.every((g) => g.form && g.need && g.src === 'craft' && Object.values(g.fixed).every((v) => v > 0)));
const mats = new Set(Object.values(D.DROPS).flat().map((x) => x[0]));
t('素材都掉得到', G.every((g) => Object.keys(g.need).every((m) => mats.has(m))));
t('不動既有的裝備', !Object.values(D.GEAR).some((g) => !WF.ADDED.includes(g.k) && g.form));
// 商店／訂做做出來的有型；畫面有型
const c = E.newChar('wf', 'wf', 'sword'); c.money = 1e7; c.loc = { town: true };
const one = WF.ADDED.find((k) => D.GEAR[k].sub === 'sword' && D.GEAR[k].form === 'rapier');
c.mats = c.mats || {}; for (const [m, n] of Object.entries(D.GEAR[one].need)) c.mats[m] = (c.mats[m] || 0) + n * 5;
const r = E.craftGear(c, one, 'plain', null);
const got = c.inv.find((x) => x.gk === one);
t('訂做細劍做得出來、帶型', got && got.form === 'rapier', r);
t('起始武器是基本型', c.eq.weapon.form === 'blade', c.eq.weapon.form);
console.log(`wform: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
