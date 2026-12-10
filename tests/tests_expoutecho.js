'use strict';
// 遠征隊出發送行：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-expoutecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const X = WM._exp, W = WM.W, day = WM.clock().day;
const c = E.newChar('eo', 'eo', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 11, zone: 'main' }; c.log = []; c.wd.god = 'loki';
c.wd.inbox = []; c.expOutEcho = null; c.money = 0;
// 湊齊可出征的人
for (const n of W.npcs.filter((x) => x.fam === 'loki' && x.st !== 'dead').slice(0, 8)) {
  n.lv = Math.max(n.lv || 1, 3); n.st = 'town'; n.trap = false; n.abroad = null;
}
W.exp.loki = { st: 'gather', at: day, target: 55, id: 'eOut', sup: [] };
X.expDaily();
t('進入 away', W.exp.loki.st === 'away' && (W.exp.loki.who || []).length > 0, W.exp.loki);
t('出發 inbox', (c.wd.inbox || []).some((m) => /【遠征】/.test(m.s) && /巴別塔出發/.test(m.s)));
t('地城寫入 expOutEcho', c.expOutEcho && c.expOutEcho.n === W.exp.loki.who.length && c.expOutEcho.target === 55, c.expOutEcho);

c.loc = { town: true }; c.log = [];
X.expOutEcho(c);
t('回地面餘韻', !c.expOutEcho && c.log.some((l) => /【遠征】/.test(l.s) && /巴別塔廣場/.test(l.s) && /靴印|揮手/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === 0);
const n0 = c.log.filter((l) => /巴別塔廣場/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /巴別塔廣場/.test(l.s)).length === n0);

{ const o = E.newChar('ep', 'ep', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'freya'; o.wd.inbox = []; o.expOutEcho = null;
  for (const n of W.npcs.filter((x) => x.fam === 'freya' && x.st !== 'dead').slice(0, 6)) {
    n.lv = Math.max(n.lv || 1, 3); n.st = 'town'; n.trap = false;
  }
  W.exp.freya = { st: 'gather', at: day, target: 48, id: 'eOut2', sup: [] };
  X.expDaily();
  t('地面當下不寫 expOutEcho', !o.expOutEcho, o.expOutEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /巴別塔出發/.test(m.s)));
}

c.expOutEcho = { day: day - 2, fam: '測試', n: 3, target: 40 }; c.log = [];
X.expOutEcho(c);
t('過期清掉不唸', !c.expOutEcho && !c.log.some((l) => /巴別塔廣場/.test(l.s)));

c.expOutEcho = { day, fam: '測試', n: 3, target: 40 }; c.loc = { f: 2, zone: 'main' }; c.log = [];
X.expOutEcho(c);
t('地城內不唸', !!c.expOutEcho && !c.log.some((l) => /巴別塔廣場/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
