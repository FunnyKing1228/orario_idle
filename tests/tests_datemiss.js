'use strict';
// 約好一起下地城卻過期：回地面一句餘韻（不扣好感）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-datemiss-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('dm', 'dm', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { town: true }; c.log = [];
E.command(c, { a: 'w_pick', fam: 'hestia' });
const W = WM.W;
let n = W.npcs.find((x) => x.fam === 'hestia' && x.st !== 'dead');
if (!n) { n = W.npcs.find((y) => y.st !== 'dead'); n.fam = 'hestia'; }
const d = c.wd; d.date = { id: n.id, day: WM.clock().day - 2 }; c.log = [];
const aff0 = (d.aff && d.aff[n.id]) || 0;
H.run('town', c, false);
t('過期約會清掉', !d.date, d.date);
t('失約日誌', c.log.some((l) => /等過你|下次再說/.test(l.s)), c.log.map((l) => l.s).slice(-3));
t('不扣好感', ((d.aff && d.aff[n.id]) || 0) === aff0, [aff0, d.aff && d.aff[n.id]]);

// 還在期限內：不清
d.date = { id: n.id, day: WM.clock().day }; c.log = [];
WM._help.dateMiss(c);
t('期限內保留', !!d.date && d.date.id === n.id, d.date);
t('期限內無日誌', !c.log.some((l) => /等過你|下次再說/.test(l.s)), c.log.map((l) => l.s));

// 對方已不在：另一句
d.date = { id: n.id, day: WM.clock().day - 2 }; n.st = 'dead'; c.log = [];
WM._help.dateMiss(c);
t('殉職後失約日誌', !d.date && c.log.some((l) => /來不及了/.test(l.s)), c.log.map((l) => l.s).slice(-2));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
