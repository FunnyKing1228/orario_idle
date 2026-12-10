'use strict';
// 接受宣戰：雙方補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-waracceptecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const P = WM._pvp, W = WM.W, WD = require('../src/worlddata');
const bN = WD.FAMS.hestia.n;

const def = E.newChar('ac', 'ac', 'sword'); world.chars[def.id] = def; def.online = true;
def.loc = { f: 8, zone: 'main' }; def.log = []; def.wd.god = 'hestia'; def.money = 900;
def.wd.inbox = []; def.warAcceptEcho = null;
const atk = E.newChar('aa', 'aa', 'sword'); world.chars[atk.id] = atk; atk.online = true;
atk.loc = { f: 4, zone: 'main' }; atk.log = []; atk.wd.god = 'apollo'; atk.money = 900;
atk.wd.inbox = []; atk.warAcceptEcho = null;
const by = E.newChar('ab', 'ab', 'sword'); world.chars[by.id] = by; by.online = true;
by.loc = { f: 3, zone: 'main' }; by.wd.god = 'loki'; by.wd.inbox = []; by.warAcceptEcho = null;
const money0 = def.money;

const w = { id: 'wa1', a: 'apollo', b: 'hestia', pc: true, pvp: false, phase: 'ask', prize: 1000 };
P.warAcceptNotify(w, '測試守將');
t('守方 inbox', (def.wd.inbox || []).some((m) => /接受了挑戰/.test(m.s) && /測試守將/.test(m.s)));
t('攻方也有 inbox', (atk.wd.inbox || []).some((m) => /接受了挑戰/.test(m.s) && m.s.includes(bN)));
t('路人不通知', !(by.wd.inbox || []).length && !by.warAcceptEcho);
t('地城寫 warAcceptEcho', def.warAcceptEcho && def.warAcceptEcho.side === 'b' && def.warAcceptEcho.who === '測試守將'
  && atk.warAcceptEcho && atk.warAcceptEcho.side === 'a', [def.warAcceptEcho, atk.warAcceptEcho]);
t('接受不加錢', def.money === money0 && atk.money === 900);

def.loc = { town: true }; def.log = [];
P.warAcceptEcho(def);
t('守方回地面餘韻', !def.warAcceptEcho && def.log.some((l) => /【戰爭遊戲】/.test(l.s) && /接了戰帖|鬥技場見/.test(l.s) && /測試守將/.test(l.s)), def.log.map((l) => l.s));
t('餘韻不加錢', def.money === money0);
const n0 = def.log.filter((l) => /接了戰帖|鬥技場見/.test(l.s)).length;
H.run('town', def, false);
t('餘韻不重複', def.log.filter((l) => /接了戰帖|鬥技場見/.test(l.s)).length === n0);

atk.loc = { town: true }; atk.log = [];
P.warAcceptEcho(atk);
t('攻方回地面餘韻', !atk.warAcceptEcho && atk.log.some((l) => /【戰爭遊戲】/.test(l.s) && /接了/.test(l.s) && l.s.includes(bN)), atk.log.map((l) => l.s));

{ const o = E.newChar('ad', 'ad', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.warAcceptEcho = null; o.money = 500;
  const w2 = { id: 'wa2', a: 'loki', b: 'hestia', pc: true, pvp: true, phase: 'ask', until: W.sec + 999, prize: 2000 };
  W.wars = [w2];
  P.warAcceptNotify(w2, o.name);
  t('地面當下不寫 acceptEcho', !o.warAcceptEcho, o.warAcceptEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /接受了挑戰/.test(m.s) && m.s.includes(o.name)));
  t('接受不加錢', o.money === 500);
}

def.warAcceptEcho = { day: WM.clock().day - 2, a: '甲', b: '乙', who: '丙', side: 'b' }; def.log = [];
P.warAcceptEcho(def);
t('過期清掉不唸', !def.warAcceptEcho && !def.log.some((l) => /接了戰帖/.test(l.s)));

def.warAcceptEcho = { day: WM.clock().day, a: '甲', b: '乙', who: '丙', side: 'b' }; def.loc = { f: 2, zone: 'main' }; def.log = [];
P.warAcceptEcho(def);
t('地城內不唸', !!def.warAcceptEcho && !def.log.some((l) => /接了戰帖/.test(l.s)));


console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
