'use strict';
// 受困求救（12-08 使用者：NPC 倒下不一定真死、可以救；別的眷族求救時可以跨眷族招募）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_sos_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), PA = require(ROOT + '/src/party');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sos', 'sos', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; c.lv = 3; c.maxFloor = 20; c.log = []; world.chars.sos = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, S = WM._sos;
const fams = Object.keys(W.fam).filter((k) => k !== 'thanatos' && W.npcs.filter((n) => n.fam === k && n.st !== 'dead').length >= 4);
const mine = fams[0], other = fams[1]; c.wd.god = mine;
const pickN = (k) => W.npcs.find((n) => n.fam === k && n.st !== 'dead' && n.st !== 'sos');
// 1. 受困：不是死
{ const n = pickN(other); S.sosStart(n, 7, '怪物群'); t('受困狀態、記下樓層', n.st === 'sos' && n.sosF === 7);
  t('求救單看得到', S.sosView(c).some((s) => s.n === n.n && s.f === 7 && s.help));
  // 跨眷族：受困者眷族的人出現在名單
  const R = H.run('partyRoster', c) || [];
  t('受困者眷族的人可以招募', R.some((r) => r.src === 'sos' && r.famK === other), R.map((r) => r.src));
  t('受困者本人不在名單', !R.some((r) => r.id === n.id));
  t('跨眷族最多 2 位', R.filter((r) => r.src === 'sos').length <= 2);
  // 找到：回地面養傷，好感、聲望上升
  const a0 = (c.wd.aff || {})[n.id] || 0;
  S.sosFound(c, n); t('救到了：養傷，不是死', n.st === 'hurt' && !n.sosF);
  t('好感上升', ((c.wd.aff || {})[n.id] || 0) > a0);
  t('求救單撤掉', !S.sosView(c).some((s) => s.n === n.n)); }
// 2. 沒人救：一半自己回來，一半死
{ let back = 0, dead = 0;
  for (let i = 0; i < 200; i++) { const n = pickN(other); if (!n) break; S.sosStart(n, 5, '強化種'); for (let h = 0; h < S.SOS.hours; h++) S.sosHour(n); if (n.st === 'hurt') back++; if (n.st === 'dead') { dead++; n.st = 'town'; } else n.st = 'town'; }
  t('20 小時後有回來的也有沒回來的', back > 60 && dead > 60, [back, dead]); }
// 3. 在那一層狩獵會找到
{ const n = pickN(other); S.sosStart(n, 9, '怪物群'); c.loc = { f: 9, zone: 'main' }; c.mons = [];
  for (let i = 0; i < 2000 && n.st === 'sos'; i++) S.sosTick(c, {});
  t('在 B9 待一陣子就找到', n.st === 'hurt'); }
{ const n = pickN(other); S.sosStart(n, 9, '怪物群'); c.loc = { f: 8, zone: 'main' };
  for (let i = 0; i < 2000; i++) S.sosTick(c, {});
  t('別層找不到', n.st === 'sos'); n.st = 'town'; n.sosF = null; }
// 4. 自家人受困：不算跨眷族招募
{ const n = pickN(mine); S.sosStart(n, 4, '崩落'); const R = H.run('partyRoster', c) || [];
  t('自家人受困：不出現 sos 招募', !R.some((r) => r.src === 'sos' && r.famK === mine)); t('受困的家人不能編隊', !R.some((r) => r.id === n.id)); n.st = 'town'; n.sosF = null; }
// 5. 編組可以選跨眷族的人
{ c.loc = { town: true }; const n = pickN(other); S.sosStart(n, 6, '怪物群'); PA.init && PA.init(c);
  const R = (H.run('partyRoster', c) || []).filter((r) => r.src === 'sos');
  const err = H.first('command', c, { a: 'p_set', ids: R.map((r) => r.id) });
  t('跨眷族的人編得進隊伍', !err && c.party.ids.length === R.length && R.length > 0, err); }
// 6. 走進求救樓層給氣氛；同人同層不重複；回地面清旗；別層不唸
{ const n = pickN(other); S.sosStart(n, 11, '怪物群');
  c.sosMoodId = 0; c.sosMoodF = 0; c.loc = { f: 11, zone: 'main' }; c.log = [];
  S.sosFloorMood(c);
  t('求救樓層氣氛', c.sosMoodId === n.id && c.sosMoodF === 11 && c.log.some((l) => /求救/.test(l.s)), c.log.map((l) => l.s));
  const nMood = c.log.length; S.sosFloorMood(c);
  t('氣氛不重複', c.log.length === nMood);
  c.loc = { f: 10, zone: 'main' }; c.log = []; S.sosFloorMood(c);
  t('別層不唸', !c.log.length);
  H.run('town', c, false);
  t('回地面清求救氣氛旗', !c.sosMoodId && !c.sosMoodF);
  n.st = 'town'; n.sosF = null;
}
{ const n = pickN(mine); S.sosStart(n, 12, '崩落');
  c.sosMoodId = 0; c.sosMoodF = 0; c.loc = { f: 12, zone: 'main' }; c.log = [];
  S.sosFloorMood(c);
  t('自家人求救氣氛', c.log.some((l) => /家人/.test(l.s)), c.log.map((l) => l.s));
  n.st = 'town'; n.sosF = null;
}
console.log(`${pass} 通過，${fail} 失敗`);
