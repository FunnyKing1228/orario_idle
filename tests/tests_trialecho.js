'use strict';
// 入團考驗結束後回地面：鬥技場外一句（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-trialecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('tr', 'tr', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { f: 0, zone: 'arena' }; c.log = [];
c.wd.god = 'hestia'; c.wd.trial = {};
const x = WM._ml.wx(c);
x.arena = { mode: 'trial', fam: 'takemikazuchi', list: [{ n: '測', lv: 2 }], i: 0, win: true };
const rep0 = (c.wd.rep && c.wd.rep.takemikazuchi) || 0;
WM._pvp.arenaEnd(c, true);
t('通過寫入 trialEcho', c.wd.trialEcho && c.wd.trialEcho.how === 'win' && c.wd.trial.takemikazuchi, c.wd.trialEcho);
t('通過當場有 feat', c.log.some((l) => /通過了/.test(l.s)));
// arenaEnd 勝可能 toTown；確保在地面再結
c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('通過回地面餘韻', !c.wd.trialEcho && c.log.some((l) => /【入團考驗】/.test(l.s) && /門.*開|找/.test(l.s)), c.log.map((l) => l.s).slice(-3));
t('餘韻不加聲望', ((c.wd.rep && c.wd.rep.takemikazuchi) || 0) === rep0 + 10, [rep0, c.wd.rep && c.wd.rep.takemikazuchi]);
const n0 = c.log.filter((l) => /【入團考驗】/.test(l.s) && /門/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【入團考驗】/.test(l.s) && /門/.test(l.s)).length === n0);

c.loc = { f: 0, zone: 'arena' }; c.log = [];
x.arena = { mode: 'trial', fam: 'takemikazuchi', list: [{ n: '測', lv: 2 }], i: 0 };
WM._pvp.arenaEnd(c, false, '倒下了');
t('失敗寫入 trialEcho', c.wd.trialEcho && c.wd.trialEcho.how === 'lose', c.wd.trialEcho);
c.loc = { town: true }; c.log = [];
WM._pvp.trialEcho(c);
t('失敗回地面餘韻', !c.wd.trialEcho && c.log.some((l) => /門關上|再敲門/.test(l.s)), c.log.map((l) => l.s));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
