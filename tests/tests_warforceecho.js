'use strict';
// 神會強行通過／戰爭遊戲開戰：雙方補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-warforceecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const P = WM._pvp, W = WM.W, WD = require('../src/worlddata');
const aN = WD.FAMS.apollo.n, bN = WD.FAMS.hestia.n, aG = WD.FAMS.apollo.god;

const def = E.newChar('wf', 'wf', 'sword'); world.chars[def.id] = def; def.online = true;
def.loc = { f: 7, zone: 'main' }; def.log = []; def.wd.god = 'hestia'; def.money = 700;
def.wd.inbox = []; def.warForceEcho = null; def.warFightEcho = null;
const atk = E.newChar('wa', 'wa', 'sword'); world.chars[atk.id] = atk; atk.online = true;
atk.loc = { f: 5, zone: 'main' }; atk.log = []; atk.wd.god = 'apollo'; atk.money = 700;
atk.wd.inbox = []; atk.warForceEcho = null;
const by = E.newChar('wb', 'wb', 'sword'); world.chars[by.id] = by; by.online = true;
by.loc = { f: 4, zone: 'main' }; by.wd.god = 'loki'; by.wd.inbox = []; by.warForceEcho = null;
const money0 = def.money;

const w = { id: 'wf1', a: 'apollo', b: 'hestia', pc: true, pvp: false, phase: 'ask', until: W.sec - 1, prize: 1000 };
W.wars = [w];
P.warHour();
t('強行通過進 prep', w.phase === 'prep', w.phase);
t('守方 inbox', (def.wd.inbox || []).some((m) => /神會強行通過/.test(m.s) && m.s.includes(aG)));
t('攻方也有 inbox', (atk.wd.inbox || []).some((m) => /神會強行通過/.test(m.s) && m.s.includes(bN)));
t('路人不通知', !(by.wd.inbox || []).length && !by.warForceEcho);
t('地城寫 warForceEcho', def.warForceEcho && def.warForceEcho.side === 'b' && atk.warForceEcho && atk.warForceEcho.side === 'a', [def.warForceEcho, atk.warForceEcho]);
t('強行通過不加錢', def.money === money0 && atk.money === 700);

def.loc = { town: true }; def.log = [];
P.warForceEcho(def);
t('守方回地面餘韻', !def.warForceEcho && def.log.some((l) => /【戰爭遊戲】/.test(l.s) && /神會/.test(l.s) && /強行通過/.test(l.s)), def.log.map((l) => l.s));
t('餘韻不加錢', def.money === money0);
const n0 = def.log.filter((l) => /神會/.test(l.s)).length;
H.run('town', def, false);
t('餘韻不重複', def.log.filter((l) => /神會/.test(l.s)).length === n0);

atk.loc = { town: true }; atk.log = [];
P.warForceEcho(atk);
t('攻方回地面餘韻', !atk.warForceEcho && atk.log.some((l) => /【戰爭遊戲】/.test(l.s) && /沒回應|神會通過/.test(l.s)), atk.log.map((l) => l.s));

{ const o = E.newChar('wg', 'wg', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.warForceEcho = null;
  const w2 = { id: 'wf2', a: 'loki', b: 'hestia', pc: true, phase: 'ask', until: W.sec - 1 };
  W.wars = [w2]; P.warHour();
  t('地面當下不寫 forceEcho', !o.warForceEcho, o.warForceEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /神會強行通過/.test(m.s)));
}

// 開戰
def.loc = { f: 6, zone: 'main' }; def.wd.inbox = []; def.warFightEcho = null; def.money = 700;
atk.loc = { f: 3, zone: 'main' }; atk.wd.inbox = []; atk.warFightEcho = null;
const w3 = { id: 'wf3', a: 'apollo', b: 'hestia', pc: true, pvp: false, phase: 'prep', until: W.sec - 1, prize: 1000 };
W.wars = [w3];
P.warHour();
t('開戰進 fight', w3.phase === 'fight', w3.phase);
t('開戰雙方 inbox', (def.wd.inbox || []).some((m) => /開戰了/.test(m.s)) && (atk.wd.inbox || []).some((m) => /開戰了/.test(m.s)));
t('地城寫 warFightEcho', def.warFightEcho && !def.warFightEcho.pvp && atk.warFightEcho, [def.warFightEcho, atk.warFightEcho]);
t('開戰不加錢', def.money === 700);

def.loc = { town: true }; def.log = [];
P.warFightEcho(def);
t('開戰回地面餘韻', !def.warFightEcho && def.log.some((l) => /【戰爭遊戲】/.test(l.s) && /開打了|棄權/.test(l.s)), def.log.map((l) => l.s));

{ const o = E.newChar('wh', 'wh', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.warFightEcho = null;
  P.warFightNotify({ a: 'apollo', b: 'hestia', pvp: true });
  t('PvP 開戰也寫 echo', o.warFightEcho && o.warFightEcho.pvp, o.warFightEcho);
  o.loc = { town: true }; o.log = [];
  P.warFightEcho(o);
  t('PvP 回地面餘韻', !o.warFightEcho && o.log.some((l) => /鬥技場門口|出陣一次/.test(l.s)), o.log.map((l) => l.s));
}

def.warForceEcho = { day: WM.clock().day - 2, a: '甲', b: '乙', side: 'b', godA: '丙' }; def.log = [];
P.warForceEcho(def);
t('force 過期清掉', !def.warForceEcho && !def.log.some((l) => /神會/.test(l.s)));

def.warFightEcho = { day: WM.clock().day, a: '甲', b: '乙', pvp: false }; def.loc = { f: 2, zone: 'main' }; def.log = [];
P.warFightEcho(def);
t('fight 地城內不唸', !!def.warFightEcho && !def.log.some((l) => /開打/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
