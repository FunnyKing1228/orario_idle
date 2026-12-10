'use strict';
// 打倒區域之主後回地面：公會門口一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-ecoecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('ec', 'ec', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd = c.wd || {};
const money0 = c.money || 0, exc0 = c.exc || 0, ecoN0 = (c.wd.ecoN || 0);
const day = WM.clock().day;
WM._eco.ecoKill(c, { ecoLord: 1, n: '區域之主・測試' });
t('打倒寫入 ecoEcho', c.ecoEcho && c.ecoEcho.day === day && /B6/.test(c.ecoEcho.zn), c.ecoEcho);
t('餘韻不發錢／不加偉業', (c.money || 0) === money0 && (c.exc || 0) === exc0, [c.money, c.exc]);
t('稱號仍只走既有路徑', (c.wd.ecoN || 0) === ecoN0 + 1, c.wd.ecoN);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面餘韻', !c.ecoEcho && c.log.some((l) => /【生態】/.test(l.s) && /討伐告示|區域之主/.test(l.s)), c.log.map((l) => l.s).slice(-3));
const n0 = c.log.filter((l) => /【生態】/.test(l.s) && /討伐告示|區域之主/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【生態】/.test(l.s) && /討伐告示|區域之主/.test(l.s)).length === n0);

c.ecoEcho = { day: WM.clock().day - 2, zn: 'B6「主路」' }; c.log = [];
WM._eco.ecoEcho(c);
t('過期清掉不唸', !c.ecoEcho && !c.log.some((l) => /【生態】/.test(l.s)));

c.ecoEcho = { day: WM.clock().day, zn: 'B6「主路」' }; c.loc = { f: 6, zone: 'main' }; c.log = [];
WM._eco.ecoEcho(c);
t('地城內不唸', !!c.ecoEcho && !c.log.some((l) => /【生態】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
