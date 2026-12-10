'use strict';
// 眷族遠征回來：公會門口一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-expecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('ex', 'ex', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { town: true }; c.log = [];
c.wd.god = 'hestia';
const W = WM.W;
const who = W.npcs.filter((n) => n.fam === 'hestia' && n.st !== 'dead').slice(0, 3).map((n) => n.id);
W.exp.hestia = { st: 'away', target: 20, who, g17: true, at: 999, id: 'eEcho' };
const rnd0 = H.api.rnd; let i = 0; H.api.rnd = () => { i++; return i % 7 === 0 ? 0.2 : 0.5; };
WM._exp.expReturn('hestia', W.exp.hestia);
H.api.rnd = rnd0;
t('寫入 last.echo', W.exp.hestia.last && W.exp.hestia.last.echo === 1 && W.exp.hestia.last.day != null, W.exp.hestia.last);
t('地面當下餘韻', c.expEchoSaw === W.exp.hestia.last.day && c.log.some((l) => /【遠征】/.test(l.s) && /公會門口|補給車/.test(l.s)), c.log.map((l) => l.s).filter((s) => /遠征/.test(s)).slice(-2));
const n0 = c.log.filter((l) => /【遠征】/.test(l.s) && /公會門口|補給車/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【遠征】/.test(l.s) && /公會門口|補給車/.test(l.s)).length === n0);
W.exp.hestia.last.day = WM.clock().day - 2; delete c.expEchoSaw; c.log = [];
WM._exp.expEcho(c);
t('過期不唸', !c.expEchoSaw && !c.log.some((l) => /【遠征】/.test(l.s)));
const o = E.newChar('ox', 'ox', 'sword'); world.chars[o.id] = o; o.online = true; o.loc = { town: true }; o.wd.god = 'miach'; o.log = [];
W.exp.hestia.last.day = WM.clock().day; W.exp.hestia.last.echo = 1;
WM._exp.expEcho(o);
t('別家不唸', !o.expEchoSaw && !o.log.some((l) => /【遠征】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
