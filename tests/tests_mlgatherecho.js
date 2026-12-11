'use strict';
// 大亂戰集合：未報名受邀者補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-mlgatherecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const ML = require('../src/melee');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const WD = require('../src/worlddata');
const c = E.newChar('mg', 'mg', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 8, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 450;
c.wd.inbox = []; c.mlGatherEcho = null;
const signed = E.newChar('ms', 'ms', 'dagger'); world.chars[signed.id] = signed; signed.online = true;
signed.loc = { f: 5, zone: 'main' }; signed.log = []; signed.wd.god = 'hestia'; signed.money = 450;
signed.wd.inbox = [];
const by = E.newChar('mx', 'mx', 'bow'); world.chars[by.id] = by; by.online = true;
by.loc = { f: 3, zone: 'main' }; by.wd.god = 'apollo'; by.wd.inbox = []; by.mlGatherEcho = null;

const Ev = {
  id: 77, fams: ['hestia', 'loki'], red: ['hestia'], blue: ['loki'],
  st: 'gather', sign: { [signed.id]: 1 }, guest: {}, roster: { hestia: [], loki: [] },
};
const money0 = c.money;
ML.mlGatherNotify(Ev);
t('未報名受邀 inbox', (c.wd.inbox || []).some((m) => /【大亂戰】/.test(m.s) && /集合開始/.test(m.s) && m.s.includes(WD.FAMS.hestia.n)));
t('未報名地城寫 echo', c.mlGatherEcho && c.mlGatherEcho.id === 77 && c.mlGatherEcho.fam === WD.FAMS.hestia.n, c.mlGatherEcho);
t('已報名地城仍催回日誌', signed.log.some((l) => /集合了！/.test(l.s)) && !signed.mlGatherEcho, signed.log.map((l) => l.s));
t('未受邀不通知', !(by.wd.inbox || []).length && !by.mlGatherEcho);
t('集合不加錢', c.money === money0 && signed.money === 450);

c.loc = { town: true }; c.log = [];
ML.mlGatherEcho(c);
t('回地面餘韻', !c.mlGatherEcho && c.log.some((l) => /【大亂戰】/.test(l.s) && /報名告示|古戰場外集合/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);
const n0 = c.log.filter((l) => /古戰場外集合|報名告示/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /古戰場外集合|報名告示/.test(l.s)).length === n0);

{ const o = E.newChar('my', 'my', 'staff'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.mlGatherEcho = null; o.money = 80;
  ML.mlGatherNotify({ id: 78, fams: ['hestia'], red: ['hestia'], blue: [], sign: {}, guest: {}, roster: {} });
  t('地面未報名不寫 echo', !o.mlGatherEcho, o.mlGatherEcho);
  t('地面未報名有 inbox', (o.wd.inbox || []).some((m) => /集合開始/.test(m.s)));
  t('地面不加錢', o.money === 80);
}

c.mlGatherEcho = { day: WM.clock().day - 2, id: 1, team: '紅方', fam: '甲' }; c.log = [];
ML.mlGatherEcho(c);
t('過期清掉不唸', !c.mlGatherEcho && !c.log.some((l) => /【大亂戰】/.test(l.s)));

c.mlGatherEcho = { day: WM.clock().day, id: 1, team: '紅方', fam: '甲' }; c.loc = { f: 2, zone: 'main' }; c.log = [];
ML.mlGatherEcho(c);
t('地城內不唸', !!c.mlGatherEcho && !c.log.some((l) => /報名告示/.test(l.s)));

{ const o = E.newChar('mz', 'mz', 'axe'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.log = []; o.mlGatherEcho = { day: WM.clock().day, id: 77, team: '紅方', fam: '甲' };
  ML.S().cur = { id: 77, st: 'on' };
  ML.mlGatherEcho(o);
  t('已開打清掉不唸集合餘韻', !o.mlGatherEcho && !o.log.some((l) => /報名告示/.test(l.s)));
  ML.S().cur = null;
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
