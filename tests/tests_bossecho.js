'use strict';
// 樓層主打倒後回地面：公會門口一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-bossecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const B = require('../src/boss'), RB = require('../src/raidboss'), D = require('../src/data');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('be', 'be', 'sword'); world.chars[c.id] = c; c.online = true;
c.lv = 5; c.maxFloor = 28; c.hp = 8000; c.log = [];

// 歌利亞：參戰結算寫入 bossEcho
B._reset(); const Sg = B._state(); Sg.alive = true; Sg.hp = 1; Sg.fight = { t: 30, dmg: { ['p:' + c.id]: { d: 100, cid: c.id, owner: c.name, n: c.name } }, who: { [c.id]: c.name } };
c.loc = { f: D.BOSS_FLOOR, zone: 'hall' }; c.state = 'hunt'; c.mons = []; c.party = c.party || {};
B.defeat(c, null);
t('歌利亞寫入 bossEcho', c.bossEcho && c.bossEcho.kind === 'gol' && c.bossEcho.n, c.bossEcho);
const money1 = c.money || 0, exc1 = c.exc || 0;
c.loc = { town: true }; c.log = [];
WM._gol.bossEcho(c);
t('歌利亞回地面餘韻', !c.bossEcho && c.log.some((l) => /【討伐】/.test(l.s) && /嘆息大廳|歌利亞/.test(l.s)), c.log.map((l) => l.s).slice(-4));
t('餘韻不加錢／不加偉業', (c.money || 0) === money1 && (c.exc || 0) === exc1, [c.money, c.exc, money1, exc1]);
const n0 = c.log.filter((l) => /【討伐】/.test(l.s) && /嘆息大廳|歌利亞/.test(l.s)).length;
H.run('town', c, false);
t('餘韻不重複', c.log.filter((l) => /【討伐】/.test(l.s) && /嘆息大廳|歌利亞/.test(l.s)).length === n0);

// 深層 raid
RB._reset(27); const bag = RB._bag(27); bag.S.alive = true; bag.S.hp = 1;
bag.S.fight = { t: 20, dmg: { ['p:' + c.id]: { d: 50, cid: c.id, owner: c.name, n: c.name } }, who: { [c.id]: c.name } };
c.loc = { f: 27, zone: D.LORDS[27].zone }; c.state = 'hunt'; c.log = [];
c.mons = [{ ext: 'boss', bf: 27, lord: 27, hp: 1, n: bag.G.n }];
B.defeat(c, null);
t('深層 raid 寫入 bossEcho', c.bossEcho && c.bossEcho.kind === 'raid' && c.bossEcho.f === 27, c.bossEcho);
c.loc = { town: true }; c.log = [];
WM._gol.bossEcho(c);
t('深層回地面餘韻', !c.bossEcho && c.log.some((l) => /【討伐】/.test(l.s) && /往下的路|B27/.test(l.s)), c.log.map((l) => l.s));

// 個人巢：直接設旗測餘韻句（lordDown 未 export）
c.bossEcho = { day: WM.clock().day, n: '測試主', f: 12, kind: 'solo' };
const soloMoney = c.money || 0;
c.loc = { town: true }; c.log = [];
WM._gol.bossEcho(c);
t('個人巢回地面餘韻', !c.bossEcho && c.log.some((l) => /【討伐】/.test(l.s) && /B12/.test(l.s)), c.log.map((l) => l.s));
t('個人餘韻不加錢', (c.money || 0) === soloMoney);

c.bossEcho = { day: WM.clock().day - 2, n: '測試主', f: 12, kind: 'solo' }; c.log = [];
WM._gol.bossEcho(c);
t('過期清掉不唸', !c.bossEcho && !c.log.some((l) => /【討伐】/.test(l.s)));

c.bossEcho = { day: WM.clock().day, n: '測試主', f: 12, kind: 'solo' }; c.loc = { f: 12, zone: 'main' }; c.log = [];
WM._gol.bossEcho(c);
t('地城內不唸', !!c.bossEcho && !c.log.some((l) => /【討伐】/.test(l.s)));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
