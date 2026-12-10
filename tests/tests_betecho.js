'use strict';
// 戰爭遊戲下注：地城裡錯過的人回地面一句餘韻（只敘事；錢已當場結清）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-betecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const P = WM._pvp, A = WM._api();
const c = E.newChar('be', 'be', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 8, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 1000;
c.wd.bets = [{ w: 'w_test', side: 'a', n: 500, odds: 2 }];
c.wd.inbox = []; c.betEcho = null;
const w = { id: 'w_test', a: 'loki', b: 'freya' };
const money0 = c.money;
P.settleBets(w, 'loki');
t('押中加錢', c.money === money0 + 1000, [c.money, money0]);
t('下注 inbox', (c.wd.inbox || []).some((m) => /【下注】/.test(m.s) && /押中了/.test(m.s)));
t('地城寫入 betEcho', c.betEcho && c.betEcho.k === 'win' && c.betEcho.got === 1000, c.betEcho);
const money1 = c.money;

c.loc = { town: true }; c.log = [];
P.betEcho(c);
t('回地面餘韻', !c.betEcho && c.log.some((l) => /【下注】/.test(l.s) && /鬥技場外/.test(l.s) && /押中了/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不再加減錢', c.money === money1);
const n0 = c.log.filter((l) => /【下注】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【下注】/.test(l.s)).length === n0);

{ const o = E.newChar('bf', 'bf', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.money = 2000; o.wd.bets = [{ w: 'w2', side: 'b', n: 200, odds: 1.5 }];
  o.wd.inbox = []; o.betEcho = null; o.log = [];
  P.settleBets({ id: 'w2', a: 'loki', b: 'freya' }, 'loki');
  t('地面當下不寫 betEcho', !o.betEcho, o.betEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /沒了/.test(m.s)));
  t('輸了不加錢', o.money === 2000);
}

{ const o = E.newChar('bg', 'bg', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.money = 300; o.wd.bets = [{ w: 'w3', side: 'a', n: 100, odds: 2 }];
  o.wd.inbox = []; o.betEcho = null;
  P.settleBets({ id: 'w3', a: 'loki', b: 'freya' }, null);
  t('平手退本', o.money === 400 && o.betEcho && o.betEcho.k === 'draw', [o.money, o.betEcho]);
  o.loc = { town: true }; o.log = [];
  P.betEcho(o);
  t('平手回地面餘韻', !o.betEcho && o.log.some((l) => /不分勝負|本金退了/.test(l.s)), o.log.map((l) => l.s));
}

c.betEcho = { day: WM.clock().day - 2, k: 'win', a: 'A', b: 'B', win: 'A', n: 1, got: 2 }; c.log = [];
P.betEcho(c);
t('過期清掉不唸', !c.betEcho && !c.log.some((l) => /【下注】/.test(l.s)));

c.betEcho = { day: WM.clock().day, k: 'win', a: 'A', b: 'B', win: 'A', n: 1, got: 2 }; c.loc = { f: 2, zone: 'main' }; c.log = [];
P.betEcho(c);
t('地城內不唸', !!c.betEcho && !c.log.some((l) => /【下注】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
