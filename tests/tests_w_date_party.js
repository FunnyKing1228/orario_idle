'use strict';
// 酒館「約一起下地城」應自動編進隊伍，出發看得到人
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-wdate-'));
const E = require('../src/engine'), WM = require('../src/world'), P = require('../src/party');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('wd', 'wd', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { town: true }; c.log = [];
E.command(c, { a: 'w_pick', fam: 'hestia' });
c.lv = 5; // 避免被「前輩不帶新人」擋
const W = WM.W;
let n = W.npcs.find((x) => x.fam === 'miach' && x.st !== 'dead' && (x.lv || 1) <= c.lv + 1);
if (!n) { n = W.npcs.find((x) => x.fam !== 'hestia' && x.st !== 'dead'); n.fam = 'miach'; n.lv = 2; }
n.st = 'idle'; n.trap = false;
c.wd.aff = c.wd.aff || {}; c.wd.aff[n.id] = 40;
c.party.ids = [];
c.log = [];

const err = E.command(c, { a: 'w_date', id: n.id });
t('約成功', err === null, err);
t('記了約會', !!(c.wd.date && c.wd.date.id === n.id), c.wd.date);
t('自動編進隊伍', (c.party.ids || []).includes(n.id), c.party.ids);
t('有編隊日誌', c.log.some((l) => /編進隊伍|加入了隊伍/.test(l.s)), c.log.map((x) => x.s).slice(-4));

// 出發：mem 裡看得到
c.loc = { town: false, f: 1, zone: 0 };
P.depart(c);
t('出發有隊友', (c.party.mem || []).some((a) => a.id === n.id), c.party.mem);
t('出發清約會', !c.wd.date, c.wd.date);

// 隊伍已滿：只約、不擠掉別人（赫士佳沒有預設家人，借三個進來）
c.loc = { town: true }; c.party.mem = []; c.party.ids = []; c.wd.date = null;
const fam = W.npcs.filter((x) => x.st !== 'dead' && x.id !== n.id).slice(0, 3);
for (const m of fam) { m.fam = 'hestia'; m.st = 'town'; m.trap = false; m.lv = Math.min(m.lv || 1, c.lv + 1); }
t('有滿隊素材', fam.length >= 3, fam.length);
const se = P.setParty(c, fam.map((x) => x.id));
t('編滿三人', !se && c.party.ids.length === 3, se || c.party.ids);
let n2 = W.npcs.find((x) => x.st !== 'dead' && !fam.some((y) => y.id === x.id) && x.id !== n.id);
n2.fam = 'hermes'; n2.st = 'town'; n2.trap = false; n2.lv = Math.min(n2.lv || 1, c.lv + 1); c.wd.aff[n2.id] = 40; c.log = [];
E.command(c, { a: 'w_date', id: n2.id });
t('滿隊仍記約會', !!(c.wd.date && c.wd.date.id === n2.id), c.wd.date);
t('滿隊不擠人', !c.party.ids.includes(n2.id) && c.party.ids.length === 3, c.party.ids);
t('滿隊有提示', c.log.some((l) => /隊伍已滿|地城會合/.test(l.s)), c.log.map((x) => x.s).slice(-3));

// 連續約兩人：舊隊友不能因約會被蓋掉而從名單消失（否則介面顯示 n08、再約失敗）
c.party.ids = []; c.wd.date = null; c.loc = { town: true };
const a = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'hestia');
const b = W.npcs.find((x) => x.st !== 'dead' && x.fam !== 'hestia' && x.id !== a.id);
a.st = 'town'; a.trap = false; a.lv = Math.min(a.lv || 1, c.lv + 1); c.wd.aff[a.id] = 50;
b.st = 'town'; b.trap = false; b.lv = Math.min(b.lv || 1, c.lv + 1); c.wd.aff[b.id] = 50;
E.command(c, { a: 'w_date', id: a.id });
t('先約 A 進隊', c.party.ids.includes(String(a.id)), c.party.ids);
E.command(c, { a: 'w_date', id: b.id });
t('再約 B 也進隊', c.party.ids.includes(String(a.id)) && c.party.ids.includes(String(b.id)), c.party.ids);
const R = P.roster(c);
t('名單仍有 A 名字', !!(R.find((x) => x.id === String(a.id)) || {}).n, R.map((x) => x.id + ':' + x.n));
t('名單有 B', !!(R.find((x) => x.id === String(b.id)) || {}).n, R.map((x) => x.id + ':' + x.n));

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
