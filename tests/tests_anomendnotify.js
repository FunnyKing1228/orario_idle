'use strict';
// 地城現象平息：有眷族的人補 inbox；地面當場／地城錯過回地面再走 anomEcho（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-anomend-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
const W = WM.W, AN = WM._anom;
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('ae', 'ae', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 170;
c.wd.inbox = []; c.anomSaw = 'papilio'; c.anomMood = 'papilio'; c.anomEchoDay = 0; c.anomEchoK = '';
const money0 = c.money;

W.anom = { k: 'papilio', st: 'on', until: W.sec - 1 };
AN.anomHour();
t('平息', !W.anom && W.anomEcho && W.anomEcho.k === 'papilio');
t('地城有 inbox', (c.wd.inbox || []).some((m) => /【地城現象】/.test(m.s) && /平息|藍蝶/.test(m.s)));
t('地城不當場餘韻', c.anomEchoDay !== W.anomEcho.day && !c.log.some((l) => /公會門口有人在聊|廣場上有人說/.test(l.s)));
t('平息不加錢', c.money === money0);

c.loc = { town: true }; c.log = [];
H.run('town', c, false);
t('回地面平息餘韻', c.anomEchoDay === W.anomEcho.day && c.log.some((l) => /平息|腳上還沾著|公會門口/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === money0);

{ const o = E.newChar('af', 'af', 'dagger'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.anomSaw = 0; o.anomMood = 0; o.anomEchoDay = 0; o.log = []; o.money = 55;
  W.anom = { k: 'dragon', st: 'on', until: W.sec - 1 };
  AN.anomHour();
  t('地面有 inbox', (o.wd.inbox || []).some((m) => /平息|幼龍/.test(m.s)));
  t('地面當場餘韻', o.anomEchoDay === W.anomEcho.day && o.log.some((l) => /廣場上有人說|平息/.test(l.s)));
  t('地面不加錢', o.money === 55);
}

{ const o = E.newChar('ag', 'ag', 'bow'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 2, zone: 'main' }; o.wd.god = null; o.wd.inbox = [];
  AN.anomEndNotify({ n: '藍蝶大量出沒' });
  t('無眷族不通知', !(o.wd.inbox || []).length);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
