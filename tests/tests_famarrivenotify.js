'use strict';
// 眷族移入／新成立：有眷族的人補 inbox；地城錯過回地面一句（只敘事；人口／關係照舊）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-famarrive-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const POP = WM._pop;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const day = WM.clock().day;
const Fimm = { god: '測試神', n: '測試眷族', loc: '東區巷口' };
const Fnew = { god: '新神', n: '新掛牌眷族', loc: '西大街' };

const c = E.newChar('fa', 'fa', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 8, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 260;
c.wd.inbox = []; c.famArriveEcho = null;
const money0 = c.money;

POP.famArriveNotify('imm', Fimm, { from: '拉基亞王國', m: 6 });
t('地城有移入 inbox', (c.wd.inbox || []).some((m) => /【移入】/.test(m.s) && /測試神|拉基亞|東區巷口/.test(m.s)));
t('地城設 echo', c.famArriveEcho && c.famArriveEcho.kind === 'imm');
t('移入不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面移入餘韻', !c.famArriveEcho && c.log.some((l) => /【移入】/.test(l.s) && /廣場|本部/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /【移入】/.test(l.s) && /廣場/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【移入】/.test(l.s) && /廣場/.test(l.s)).length === n0);

{ const o = E.newChar('fb', 'fb', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.famArriveEcho = null; o.log = []; o.money = 70;
  POP.famArriveNotify('new', Fnew, {});
  t('地面有新眷族 inbox', (o.wd.inbox || []).some((m) => /【新眷族】/.test(m.s) && /新神|新掛牌/.test(m.s)));
  t('地面不設 echo', !o.famArriveEcho);
  t('地面不加錢', o.money === 70);
}

{ const o = E.newChar('fc', 'fc', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.famArriveEcho = null; o.log = []; o.money = 45;
  POP.famArriveNotify('new', Fnew, {});
  t('地城有新眷族 inbox', (o.wd.inbox || []).some((m) => /【新眷族】/.test(m.s)));
  t('地城設新眷族 echo', o.famArriveEcho && o.famArriveEcho.kind === 'new');
  o.loc = { town: true }; o.log = [];
  H.run('town', o, false);
  t('回地面新眷族餘韻', !o.famArriveEcho && o.log.some((l) => /【新眷族】/.test(l.s) && /酒館|牌子/.test(l.s)), o.log.map((l) => l.s));
  t('新眷族不加錢', o.money === 45);
}

{ const o = E.newChar('fd', 'fd', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = []; o.famArriveEcho = null;
  POP.famArriveNotify('imm', Fimm, { from: '某处', m: 3 });
  t('無眷族不通知', !(o.wd.inbox || []).length && !o.famArriveEcho);
}

{ const o = E.newChar('fe', 'fe', 'axe'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.famArriveEcho = { day: day - 2, kind: 'imm', god: '舊', n: '舊族', loc: '某處', from: '遠方' }; o.log = [];
  H.run('town', o, false);
  t('過期清掉不唸', !o.famArriveEcho && !o.log.some((l) => /【移入】|【新眷族】/.test(l.s) && /廣場|酒館/.test(l.s)));
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
