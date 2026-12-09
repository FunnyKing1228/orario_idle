'use strict';
// 加入眷族那一刻，主神說的是迎新的話（不是「回來啦」那種日常台詞）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-famhi-'));
const E = require('../src/engine'), WM = require('../src/world'), WD = require('../src/worlddata');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const F = Object.entries(WD.FAMS);
const W = WM.W;
t('每個眷族都有迎新的話', F.every(([, f]) => typeof f.hi === 'string' && f.hi.length > 5), F.filter(([, f]) => !f.hi).map(([k]) => k).join());
t('迎新的話不在日常台詞裡', F.every(([, f]) => !(f.lines || []).includes(f.hi)));
for (const k of WD.START_FAMS) {
  const c = E.newChar('hi_' + k, 'hi_' + k, 'sword'); world.chars[c.id] = c; c.online = true;
  const r = E.command(c, { a: 'w_pick', fam: k });
  const L = c.log.map((l) => l.s).join('\n');
  t(`加入${WD.FAMS[k].n}：說迎新的話`, r === null && L.includes(WD.FAMS[k].hi), r || L.slice(-200));
}
// 家人養傷結束：自家一句（受傷上新聞、回來卻沒感覺）
{ const c = E.newChar('hurtb', 'hurtb', 'sword'); world.chars[c.id] = c; c.online = true; c.loc = { town: true }; c.log = [];
  E.command(c, { a: 'w_pick', fam: 'hestia' });
  let n = W.npcs.find((x) => x.fam === 'hestia' && x.st !== 'dead');
  if (!n) { n = W.npcs.find((y) => y.st !== 'dead'); n.fam = 'hestia'; }
  n.st = 'hurt'; n.rest = 1; n.trap = 0; c.log = [];
  WM._pals.npcHour();
  t('養傷結束回本部', n.st === 'town' && n.rest <= 0, [n.st, n.rest]);
  t('養傷回來日誌', c.log.some((l) => /傷養好了|我回來了/.test(l.s)), c.log.map((l) => l.s).filter((s) => /家人/.test(s)).slice(-2));
  // 隊伍裡養傷好：回 party，另一句（inParty 要人在地城且 mem 有他）
  require('../src/party');
  n.st = 'hurt'; n.rest = 1; c.loc = { f: 3, zone: 'main' };
  c.party = { ids: [String(n.id)], mem: [{ id: String(n.id), n: n.n, ko: false }] }; c.log = [];
  WM._pals.npcHour();
  t('隊伍養傷結束', n.st === 'party', n.st);
  t('隊伍養傷回來日誌', c.log.some((l) => /還能打/.test(l.s)), c.log.map((l) => l.s).filter((s) => /家人/.test(s)).slice(-2));
}
console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
