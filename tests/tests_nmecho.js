'use strict';
// 傳聞特別種打倒後回地面：懸賞板一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-nmecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks'), NM = require('../src/named');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, sc = NM.S();
const c = E.newChar('ne', 'ne', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 3, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const N = { id: 'nmEcho1', f: 3, z: 'main', k: 'goblin', n: '「獨眼」測試', up: 1, until: W.sec + 1e6 };
sc.list.push(N);
const exc0 = c.exc || 0, money0 = c.money || 0;
H.run('kill', c, { named: N.id, n: N.n });
t('當場有 settle', c.log.some((l) => /【懸賞】/.test(l.s)));
t('寫入 nmEcho', c.nmEcho && c.nmEcho.n === N.n && c.nmEcho.f === 3, c.nmEcho);
const exc1 = c.exc || 0;
t('當場已給偉業', exc1 > exc0);

c.loc = { town: true }; c.log = [];
const money1 = c.money || 0;
NM.nmEcho(c);
t('回地面餘韻', !c.nmEcho && c.log.some((l) => /【傳聞】/.test(l.s) && /空|板上|醉鹿亭/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加偉業／不加錢', (c.exc || 0) === exc1 && (c.money || 0) === money1, [c.exc, exc1, c.money, money1]);
const n0 = c.log.filter((l) => /【傳聞】/.test(l.s) && /空|板上|醉鹿亭/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【傳聞】/.test(l.s) && /空|板上|醉鹿亭/.test(l.s)).length === n0);

c.nmEcho = { day: WM.clock().day - 2, n: N.n, f: 3 }; c.log = [];
NM.nmEcho(c);
t('過期清掉不唸', !c.nmEcho && !c.log.some((l) => /【傳聞】/.test(l.s)));

c.nmEcho = { day: WM.clock().day, n: N.n, f: 3 }; c.loc = { f: 3, zone: 'main' }; c.log = [];
NM.nmEcho(c);
t('地城內不唸', !!c.nmEcho && !c.log.some((l) => /【傳聞】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
