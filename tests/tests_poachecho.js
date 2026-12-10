'use strict';
// 外國挖角歸來：回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-poachecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks'), WD = require('../src/worlddata');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, N2 = WM._nat2;
const c = E.newChar('pe', 'pe', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 5, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
c.wd.aff = c.wd.aff || {};

// 挑一個非玩家眷族的人當 abroad
const n = W.npcs.find((x) => x.lv >= 3 && x.st !== 'dead' && x.fam !== 'hestia' && x.fam !== 'thanatos');
t('有可測 NPC', !!n, n && n.n);
n.st = 'abroad'; n.abroad = { k: 'altena', back: WM.clock().day, from: WM.clock().day - 10 };
c.wd.aff[n.id] = 40; c.wd.inbox = [];
const lv0 = n.lv, e0 = n.exc || 0;
N2.poachBack(n);
t('回來 inbox', (c.wd.inbox || []).some((m) => /回來了/.test(m.s) && m.s.includes(n.n)));
t('寫入 poachEcho', c.poachEcho && c.poachEcho.n === n.n && c.poachEcho.nat === WD.NATIONS.altena.n, c.poachEcho);
t('偉業已當場加', (n.exc || 0) > e0 || n.lv > lv0, [e0, n.exc, lv0, n.lv]);
const e1 = n.exc || 0, lv1 = n.lv;

c.loc = { town: true }; c.log = [];
N2.poachEcho(c);
t('回地面餘韻', !c.poachEcho && c.log.some((l) => /【世界】/.test(l.s) && /回來了|港口/.test(l.s) && l.s.includes(n.n)), c.log.map((l) => l.s));
t('餘韻不再加偉業', (n.exc || 0) === e1 && n.lv === lv1);
const n0 = c.log.filter((l) => /【世界】/.test(l.s) && /回來了|港口/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【世界】/.test(l.s) && /回來了|港口/.test(l.s)).length === n0);

// 地面當下就結
{ const o = W.npcs.find((x) => x !== n && x.lv >= 3 && x.st !== 'dead' && x.fam !== 'hestia');
  o.st = 'abroad'; o.abroad = { k: 'kaios', back: WM.clock().day, from: WM.clock().day - 5 };
  c.wd.aff[o.id] = 50; c.loc = { town: true }; c.log = []; c.poachEcho = null;
  N2.poachBack(o);
  t('地面當下餘韻', !c.poachEcho && c.log.some((l) => /【世界】/.test(l.s) && l.s.includes(o.n)), c.log.map((l) => l.s));
}

c.poachEcho = { day: WM.clock().day - 2, n: '測', nat: '拉基亞王國', mine: false }; c.log = [];
N2.poachEcho(c);
t('過期清掉不唸', !c.poachEcho && !c.log.some((l) => /【世界】/.test(l.s)));

c.poachEcho = { day: WM.clock().day, n: '測', nat: '拉基亞王國', mine: false }; c.loc = { f: 3, zone: 'main' }; c.log = [];
N2.poachEcho(c);
t('地城內不唸', !!c.poachEcho && !c.log.some((l) => /【世界】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
