'use strict';
// 改宗隔日：本部一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-convecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('cv', 'cv', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { town: true }; c.log = [];
c.lv = 2; c.maxFloor = 12; c.money = 1e6;
E.command(c, { a: 'w_pick', fam: 'hestia' });
// 強制可改宗：清冷卻、給聲望
c.wd.convAt = 0; c.wd.rep = c.wd.rep || {}; c.wd.rep.miach = 80; c.wd.trial = c.wd.trial || {}; c.wd.trial.miach = true;
c.log = [];
const r = E.command(c, { a: 'w_convert', fam: 'miach' });
t('改宗成功', r === null && c.wd.god === 'miach', r);
t('記下 convEcho 日', c.wd.convEcho === WM.clock().day, c.wd.convEcho);
// 當天不唸
c.log = []; WM._help.convEcho(c);
t('當天不唸', !c.convEchoSaw && !c.log.some((l) => /安頓好了嗎/.test(l.s)));
// 隔天
c.wd.convEcho = WM.clock().day - 1; delete c.convEchoSaw; c.log = [];
const rep0 = (c.wd.rep && c.wd.rep.miach) || 0;
H.run('town', c, false);
t('隔日餘韻', c.convEchoSaw === c.wd.convEcho && c.log.some((l) => /【改宗】/.test(l.s) && /安頓好了嗎|你的家/.test(l.s)), c.log.map((l) => l.s).slice(-3));
t('餘韻不加聲望', ((c.wd.rep && c.wd.rep.miach) || 0) === rep0, [rep0, c.wd.rep && c.wd.rep.miach]);
const n0 = c.log.filter((l) => /【改宗】/.test(l.s) && /安頓好了嗎/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【改宗】/.test(l.s) && /安頓好了嗎/.test(l.s)).length === n0);

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
