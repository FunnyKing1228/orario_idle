'use strict';
// 本部被鬧：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-harassecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const W = WM.W, X = WM._harass;
const c = E.newChar('he', 'he', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 8, zone: 'main' }; c.log = []; c.wd.god = 'hestia';
const s = W.fam.hestia; s.pts = 8000; s.fund = 50000; s.today = s.today || {};
const ms = W.npcs.filter((n) => n.fam === 'hestia' && n.st !== 'dead').slice(0, 6);
while (ms.length < 4) {
  const n = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'hestia' && x.fam !== 'thanatos' && !ms.includes(x));
  if (!n) break;
  n.fam = 'hestia'; n.st = 'town'; ms.push(n);
}
for (const n of ms) { n.job = 'dun'; n.st = 'town'; }

function forceHarass(who) {
  let i = 0;
  const bag = [0.01, 0.5, 0.2, 0.3, 0.4, 0.5];
  E.setRandom(() => (i < bag.length ? bag[i++] : 0.5));
  who.forEach((o) => { o.wd.inbox = []; o.harassEcho = null; });
  s.today.harass = null; s.fund = 50000;
  X.harassDaily('hestia', s, ms);
  E.setRandom(Math.random);
}

forceHarass([c]);
t('被鬧寫 inbox', (c.wd.inbox || []).some((m) => /【本部】/.test(m.s)), c.wd.inbox);
t('地城寫入 harassEcho', !!(s.today.harass && s.today.harass.ok === false && c.harassEcho && c.harassEcho.s), { harass: s.today.harass, echo: c.harassEcho });

c.loc = { town: true }; c.log = [];
X.harassEcho(c);
t('回地面餘韻', !c.harassEcho && c.log.some((l) => /【本部】/.test(l.s) && /北大街|公會門口/.test(l.s)), c.log.map((l) => l.s));
const n0 = c.log.filter((l) => /【本部】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【本部】/.test(l.s)).length === n0);

{ const o = E.newChar('ho', 'ho', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.log = [];
  forceHarass([o]);
  t('地面當下不寫 harassEcho', !o.harassEcho, o.harassEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /【本部】/.test(m.s)));
}

c.harassEcho = { day: WM.clock().day - 2, s: '測試。' }; c.log = [];
X.harassEcho(c);
t('過期清掉不唸', !c.harassEcho && !c.log.some((l) => /【本部】/.test(l.s)));

c.harassEcho = { day: WM.clock().day, s: '測試。' }; c.loc = { f: 4, zone: 'main' }; c.log = [];
X.harassEcho(c);
t('地城內不唸', !!c.harassEcho && !c.log.some((l) => /【本部】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
