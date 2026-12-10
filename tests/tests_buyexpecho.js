'use strict';
// 外國收購到期：有貨／在追的人補 inbox，地城錯過則回地面一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-buyexpecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const Eco = WM._eco, W = WM.W, WD = require('../src/worlddata');
const natN = WD.NATIONS.kaios.n;
const c = E.newChar('bx', 'bx', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 6, zone: 'main' }; c.log = []; c.wd.god = 'hestia'; c.money = 500;
c.wd.inbox = []; c.buyExpEcho = null; c.mats = { '測試素材': 3 };
const b = { id: 'nb1', kind: 'mat', nat: 'kaios', m: '測試素材', goal: `交出「測試素材」6 個（${natN}收購）`, prog: {} };
Eco.bountyBuyExpire(b);
t('到期 inbox', (c.wd.inbox || []).some((m) => /【收購】/.test(m.s) && /到期/.test(m.s) && m.s.includes(natN)));
t('地城寫入 buyExpEcho', c.buyExpEcho && c.buyExpEcho.nat === natN && c.buyExpEcho.m === '測試素材', c.buyExpEcho);
t('到期不加錢不加聲望', c.money === 500);

c.loc = { town: true }; c.log = [];
Eco.buyExpEcho(c);
t('回地面餘韻', !c.buyExpEcho && c.log.some((l) => /【收購】/.test(l.s) && /撕下來|商隊/.test(l.s) && /測試素材/.test(l.s)), c.log.map((l) => l.s));
t('餘韻不加錢', c.money === 500);
const n0 = c.log.filter((l) => /【收購】/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【收購】/.test(l.s)).length === n0);

{ const o = E.newChar('by', 'by', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { town: true }; o.wd.god = 'hestia'; o.wd.inbox = []; o.buyExpEcho = null;
  o.mats = { '測試素材': 1 };
  Eco.bountyBuyExpire({ id: 'nb2', kind: 'mat', nat: 'kaios', m: '測試素材', goal: '地面測試收購', prog: {} });
  t('地面當下不寫 buyExpEcho', !o.buyExpEcho, o.buyExpEcho);
  t('地面當下有 inbox', (o.wd.inbox || []).some((m) => /到期/.test(m.s)));
}

{ const o = E.newChar('bz', 'bz', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 4, zone: 'main' }; o.wd.inbox = []; o.buyExpEcho = null; o.mats = {};
  Eco.bountyBuyExpire({ id: 'nb3', kind: 'mat', nat: 'kaios', m: '測試素材', goal: '沒貨', prog: { [o.id]: 2 } });
  t('有 prog 也通知', o.buyExpEcho && (o.wd.inbox || []).some((m) => /到期/.test(m.s)), o.buyExpEcho);
}

{ const o = E.newChar('ba', 'ba', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 3, zone: 'main' }; o.wd.inbox = []; o.buyExpEcho = null; o.mats = {};
  Eco.bountyBuyExpire({ id: 'nb4', kind: 'mat', nat: 'kaios', m: '測試素材', goal: '無關', prog: {} });
  t('沒貨沒追不通知', !(o.wd.inbox || []).length && !o.buyExpEcho);
}

c.buyExpEcho = { day: WM.clock().day - 2, goal: '測', nat: '甲', m: '乙' }; c.log = [];
Eco.buyExpEcho(c);
t('過期清掉不唸', !c.buyExpEcho && !c.log.some((l) => /【收購】/.test(l.s)));

c.buyExpEcho = { day: WM.clock().day, goal: '測', nat: '甲', m: '乙' }; c.loc = { f: 2, zone: 'main' }; c.log = [];
Eco.buyExpEcho(c);
t('地城內不唸', !!c.buyExpEcho && !c.log.some((l) => /【收購】/.test(l.s)));

// bountyHour 整合：到期走新聞＋個人通知
{ const o = E.newChar('bb', 'bb', 'sword'); world.chars[o.id] = o; o.online = true;
  o.loc = { f: 5, zone: 'main' }; o.wd.inbox = []; o.buyExpEcho = null; o.mats = { '整合素材': 2 }; o.money = 100;
  W.bounties = [{ id: 'nb5', kind: 'mat', nat: 'kaios', m: '整合素材', goal: '交出「整合素材」', n: 6, prog: {}, done: null, until: W.sec - 1, fam: 'guild', who: natN, f: 5, v2: 1, rew: 100 }];
  const news0 = W.news.length;
  Eco.bountyHour();
  t('bountyHour 到期新聞', W.news.slice(news0).some((x) => /收購單到期/.test(x.s)));
  t('bountyHour 寫 echo', o.buyExpEcho && o.buyExpEcho.m === '整合素材', o.buyExpEcho);
  t('bountyHour 不加錢', o.money === 100);
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
