'use strict';
// NPC 戰爭遊戲開盤：有眷族的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-wardececho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const P = WM._pvp, NW = WM._nw, W = WM.W, WD = require('../src/worlddata');
const c = E.newChar('wd', 'wd', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 9, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 800;
c.wd.inbox = []; c.warDecEcho = null;
const money0 = c.money;
const w = NW.declareWar('loki', 'freya', false);
t('NPC 宣戰進 bet', w && w.phase === 'bet' && !w.pc, w);
t('開盤 inbox', (c.wd.inbox || []).some((m) => /【戰爭遊戲】/.test(m.s) && /開放下注/.test(m.s) && m.s.includes(WD.FAMS.loki.n) && m.s.includes(WD.FAMS.freya.n)));
t('地城寫入 warDecEcho', c.warDecEcho && c.warDecEcho.a === WD.FAMS.loki.n && c.warDecEcho.b === WD.FAMS.freya.n, c.warDecEcho);
t('開盤不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
P.warDecEcho(c);
t('回地面餘韻', !c.warDecEcho && c.log.some((l) => /【戰爭遊戲】/.test(l.s) && /鬥技場外|賠率/.test(l.s) && l.s.includes(WD.FAMS.loki.n)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【戰爭遊戲】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【戰爭遊戲】/.test(l.s)).length === n0);

{ const o = E.newChar('we', 'we', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.warDecEcho = null;
  NW.declareWar('apollo', 'soma', false);
  t('地面當下不寫 warDecEcho', !o.warDecEcho, o.warDecEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /開放下注/.test(m.s)));
}

{ const o = E.newChar('wf', 'wf', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.warDecEcho = null;
  const nWars = W.wars.length;
  P.warDecNotify({ a: 'loki', b: 'freya', cause: '測', ruleN: '代表戰' });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.warDecEcho && W.wars.length === nWars);
}

{ const o = E.newChar('wg', 'wg', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.warDecEcho = null;
  const before = (o.wd.inbox || []).length;
  NW.declareWar('loki', 'freya', true);
  t('PC 宣戰不走 warDecNotify', (o.wd.inbox || []).length === before && !o.warDecEcho);
}

c.warDecEcho = { day: WM.clock().day - 2, a: '甲', b: '乙', rule: '測', cause: '因' }; c.log = [];
P.warDecEcho(c);
t('過期清掉不唸', !c.warDecEcho && !c.log.some((l) => /【戰爭遊戲】/.test(l.s)));

c.warDecEcho = { day: WM.clock().day, a: '甲', b: '乙', rule: '測', cause: '因' }; c.loc = { f: 2, zone: 'main' }; c.log = [];
P.warDecEcho(c);
t('地城內不唸', !!c.warDecEcho && !c.log.some((l) => /【戰爭遊戲】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
