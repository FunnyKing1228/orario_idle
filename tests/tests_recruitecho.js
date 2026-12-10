'use strict';
// 招募應徵上門：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-recruitecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, R = WM._recruit;
const c = E.newChar('re', 're', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const s = W.fam.hestia; s.apps = []; s.rec = { at: W.sec - 1, q: 3 };
c.wd.inbox = []; c.recruitEcho = null;
R.recruitHour();
t('應徵 inbox', (c.wd.inbox || []).some((m) => /【招募】/.test(m.s) && /3 個人/.test(m.s)), c.wd.inbox);
t('地城寫入 recruitEcho', c.recruitEcho && c.recruitEcho.q === 3, c.recruitEcho);
t('apps 已進佇列', s.apps.length === 3, s.apps.length);

c.loc = { town: true }; c.log = [];
R.recruitEcho(c);
t('回地面餘韻', !c.recruitEcho && c.log.some((l) => /【招募】/.test(l.s) && /本部門口/.test(l.s) && /3 個人/.test(l.s)), c.log.map((l) => l.s));
const n0 = c.log.filter((l) => /【招募】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【招募】/.test(l.s)).length === n0);

{ const o = E.newChar('ro', 'ro', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.recruitEcho = null; o.log = [];
  s.apps = []; s.rec = { at: W.sec - 1, q: 2 };
  R.recruitHour();
  t('地面當下不寫 recruitEcho', !o.recruitEcho, o.recruitEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /【招募】/.test(m.s)));
}

c.recruitEcho = { day: WM.clock().day - 2, q: 1 }; c.log = [];
R.recruitEcho(c);
t('過期清掉不唸', !c.recruitEcho && !c.log.some((l) => /【招募】/.test(l.s)));

c.recruitEcho = { day: WM.clock().day, q: 1 }; c.loc = { f: 3, zone: 'main' }; c.log = [];
R.recruitEcho(c);
t('地城內不唸', !!c.recruitEcho && !c.log.some((l) => /【招募】/.test(l.s)));

c.recruitEcho = { day: WM.clock().day, q: 1 }; c.loc = { town: true }; c.log = [];
R.recruitEcho(c);
t('一人應徵文案', c.log.some((l) => /抱履歷/.test(l.s)), c.log.map((l) => l.s));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
