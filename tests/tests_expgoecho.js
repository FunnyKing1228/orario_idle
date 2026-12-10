'use strict';
// 遠征出發預告：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-expgoecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const X = WM._exp, W = WM.W, day = WM.clock().day;
const c = E.newChar('eg', 'eg', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 9, zone: 'main' }; c.log = []; c.wd.god = 'loki'; // 大眷族才會宣布遠征
c.wd.inbox = []; c.expGoEcho = null; c.money = 0;
W.exp.loki = { st: 'idle', at: day };
X.expDaily();
t('進入募集', W.exp.loki.st === 'gather' && W.exp.loki.target > 0, W.exp.loki);
t('預告 inbox', (c.wd.inbox || []).some((m) => /【遠征】/.test(m.s) && /明天出發/.test(m.s)));
t('地城寫入 expGoEcho', c.expGoEcho && c.expGoEcho.fam && c.expGoEcho.target === W.exp.loki.target, c.expGoEcho);

c.loc = { town: true }; c.log = [];
X.expGoEcho(c);
t('回地面餘韻', !c.expGoEcho && c.log.some((l) => /【遠征】/.test(l.s) && /本部門口/.test(l.s) && /明天出發/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === 0);
const n0 = c.log.filter((l) => /【遠征】/.test(l.s) && /本部門口/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【遠征】/.test(l.s) && /本部門口/.test(l.s)).length === n0);

{ const o = E.newChar('eh', 'eh', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'freya'; o.wd.inbox = []; o.expGoEcho = null;
  W.exp.freya = { st: 'idle', at: day };
  X.expDaily();
  t('地面當下不寫 expGoEcho', !o.expGoEcho, o.expGoEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /明天出發/.test(m.s)));
}

c.expGoEcho = { day: day - 2, fam: '測試', target: 30 }; c.log = [];
X.expGoEcho(c);
t('過期清掉不唸', !c.expGoEcho && !c.log.some((l) => /本部門口/.test(l.s)));

c.expGoEcho = { day, fam: '測試', target: 30 }; c.loc = { f: 2, zone: 'main' }; c.log = [];
X.expGoEcho(c);
t('地城內不唸', !!c.expGoEcho && !c.log.some((l) => /本部門口/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
