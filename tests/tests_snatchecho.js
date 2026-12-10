'use strict';
// NPC 搶懸賞：地城裡錯過的人回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-snatchecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const Eco = WM._eco, W = WM.W;
const c = E.newChar('sn', 'sn', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 7, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 0;
c.wd.inbox = []; c.snatchEcho = null;
const npc = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'thanatos');
const b = { id: 'b1', kind: 'kill', goal: '打倒測試怪 3 隻', prog: { [c.id]: 2 }, m: null };
Eco.bountyNpcSnatch(b, npc);
t('搶先 inbox', (c.wd.inbox || []).some((m) => /【懸賞】/.test(m.s) && /搶先完成/.test(m.s) && m.s.includes(npc.n)));
t('地城寫入 snatchEcho', c.snatchEcho && c.snatchEcho.who === npc.n && c.snatchEcho.goal === b.goal, c.snatchEcho);

c.loc = { town: true }; c.log = [];
Eco.snatchEcho(c);
t('回地面餘韻', !c.snatchEcho && c.log.some((l) => /【懸賞】/.test(l.s) && /懸賞板/.test(l.s) && /劃掉/.test(l.s) && l.s.includes(npc.n)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === 0);
const n0 = c.log.filter((l) => /懸賞板/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /懸賞板/.test(l.s)).length === n0);

{ const o = E.newChar('so', 'so', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.snatchEcho = null;
  const b2 = { id: 'b2', kind: 'kill', goal: '地面測試', prog: { [o.id]: 1 } };
  Eco.bountyNpcSnatch(b2, npc);
  t('地面當下不寫 snatchEcho', !o.snatchEcho, o.snatchEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /搶先完成/.test(m.s)));
}

{ const o = E.newChar('sp', 'sp', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.god = 'hestia'; o.wd.inbox = []; o.snatchEcho = null;
  o.mats = { '測試素材': 2 };
  const b3 = { id: 'b3', kind: 'mat', goal: '交出測試素材', m: '測試素材', prog: {} };
  Eco.bountyNpcSnatch(b3, npc);
  t('素材有貨也寫 echo', o.snatchEcho && o.snatchEcho.goal === b3.goal, o.snatchEcho);
}

{ const o = E.newChar('sq', 'sq', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.inbox = []; o.snatchEcho = null;
  Eco.bountyNpcSnatch({ id: 'b4', kind: 'kill', goal: '沒追', prog: {} }, npc);
  t('沒追過不通知', !(o.wd.inbox || []).length && !o.snatchEcho);
}

c.snatchEcho = { day: WM.clock().day - 2, goal: '測', who: '甲', fam: '乙' }; c.log = [];
Eco.snatchEcho(c);
t('過期清掉不唸', !c.snatchEcho && !c.log.some((l) => /懸賞板/.test(l.s)));

c.snatchEcho = { day: WM.clock().day, goal: '測', who: '甲', fam: '乙' }; c.loc = { f: 2, zone: 'main' }; c.log = [];
Eco.snatchEcho(c);
t('地城內不唸', !!c.snatchEcho && !c.log.some((l) => /懸賞板/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
