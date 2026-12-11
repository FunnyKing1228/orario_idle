'use strict';
// 神會：玩家拿到二つ名時同眷族補 inbox；回地面 denEcho 能點到同眷族（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-dennameecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const X = WM._alias, W = WM.W;
const a = E.newChar('dn', 'dn', 'sword'); world.chars[a.id] = a; a.online = true;
a.loc = { town: true }; a.log = []; a.wd.god = 'hestia'; a.money = 500; a.lv = 2;
a.wd.inbox = []; a.wd.alias = ''; a.wd.titles = a.wd.titles || [];
const b = E.newChar('dm', 'dm', 'dagger'); world.chars[b.id] = b; b.online = true;
b.loc = { f: 6, zone: 'main' }; b.log = []; b.wd.god = 'hestia'; b.money = 500; b.lv = 2;
b.wd.inbox = []; b.wd.alias = ''; b.wd.titles = b.wd.titles || []; b.denEchoDay = 0;
const by = E.newChar('dx', 'dx', 'bow'); world.chars[by.id] = by; by.online = true;
by.loc = { f: 3, zone: 'main' }; by.wd.god = 'loki'; by.wd.inbox = []; by.money = 500;

W.denQ = [{ t: 'pc', id: a.id, lv: a.lv }];
const money0 = a.money, moneyB = b.money;
X.denatus();
t('自己有二つ名', !!(a.wd.alias), a.wd.alias);
t('同眷族地城有 inbox', (b.wd.inbox || []).some((m) => /【神會】/.test(m.s) && m.s.includes(a.name) && /二つ名/.test(m.s) && m.s.includes(a.wd.alias)));
t('別眷族不通知', !(by.wd.inbox || []).length);
t('命名不加錢', a.money === money0 && b.money === moneyB);

b.loc = { town: true }; b.log = []; b.denEchoDay = 0;
X.denEcho(b);
t('同眷族回地面餘韻點名', b.denEchoDay === WM.clock().day && b.log.some((l) => /【神會】/.test(l.s) && /同眷族/.test(l.s) && l.s.includes(a.name) && l.s.includes(a.wd.alias)), b.log.map((l) => l.s));
t('餘韻不加錢', b.money === moneyB);
const n0 = b.log.filter((l) => /同眷族/.test(l.s)).length;
H.run('town', b, false);
t('餘韻不重複', b.log.filter((l) => /同眷族/.test(l.s)).length === n0);

{ const day = WM.clock().day;
  const o = E.newChar('dy', 'dy', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.denEchoDay = 0; o.log = [];
  W.denEcho = { day, n: 1, named: [a.id] };
  X.denEcho(o);
  t('同眷族街景含別名', o.log.some((l) => /同眷族/.test(l.s) && l.s.includes(a.wd.alias)));
}

{ const day = WM.clock().day;
  a.denEchoDay = 0; a.log = [];
  W.denEcho = { day, n: 1, named: [a.id] };
  X.denEcho(a);
  t('自己被命名仍走原句', a.log.some((l) => /念你的二つ名/.test(l.s)));
}

{ const day = WM.clock().day;
  const o = E.newChar('dz', 'dz', 'axe'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'apollo'; o.denEchoDay = 0; o.log = [];
  W.denEcho = { day, n: 1, named: [a.id] };
  X.denEcho(o);
  t('別眷族仍走路過句', o.log.some((l) => /窗還亮著|街上有人在傳/.test(l.s)));
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
