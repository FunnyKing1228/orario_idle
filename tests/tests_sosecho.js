'use strict';
// 公會求救救援後回地面：公會門口一句餘韻（只敘事）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-sosecho-'));
const E = require('../src/engine'), WM = require('../src/world'), H = require('../src/hooks');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };

const S = WM._sos, W = WM.W;
const c = E.newChar('se', 'se', 'sword'); world.chars[c.id] = c; c.online = true;
c.loc = { f: 7, zone: 'main' }; c.log = [];
const fams = Object.keys(W.fam).filter((k) => k !== 'thanatos' && W.npcs.some((n) => n.fam === k && n.st !== 'dead'));
const mine = fams[0], other = fams[1]; c.wd.god = mine;
const pickN = (k) => W.npcs.find((n) => n.fam === k && n.st !== 'dead' && n.st !== 'sos');

{ const n = pickN(other); S.sosStart(n, 7, '怪物群');
  const aff0 = (c.wd.aff || {})[n.id] || 0, g0 = (c.wd.guild || 0);
  S.sosFound(c, n);
  t('寫入 sosEcho', c.sosEcho && c.sosEcho.n === n.n && c.sosEcho.f === 7 && !c.sosEcho.mine, c.sosEcho);
  const aff1 = (c.wd.aff || {})[n.id] || 0, g1 = (c.wd.guild || 0);
  t('當場已加好感／公會', aff1 > aff0 && g1 > g0, [aff0, aff1, g0, g1]);
  c.loc = { town: true }; c.log = [];
  S.sosEcho(c);
  t('回地面餘韻', !c.sosEcho && c.log.some((l) => /【求救】/.test(l.s) && /劃掉|找到/.test(l.s)), c.log.map((l) => l.s).filter((s) => /求救|救援/.test(s)));
  t('餘韻不再加好感／公會', ((c.wd.aff || {})[n.id] || 0) === aff1 && (c.wd.guild || 0) === g1);
  const n0 = c.log.filter((l) => /【求救】/.test(l.s) && /劃掉|找到/.test(l.s)).length;
  H.run('town', c, false);
  t('餘韻不重複', c.log.filter((l) => /【求救】/.test(l.s) && /劃掉|找到/.test(l.s)).length === n0);
}

{ const n = pickN(mine); S.sosStart(n, 5, '崩落'); c.loc = { f: 5, zone: 'main' }; c.log = [];
  S.sosFound(c, n);
  t('家人寫入 mine', c.sosEcho && c.sosEcho.mine, c.sosEcho);
  c.loc = { town: true }; c.log = [];
  S.sosEcho(c);
  t('家人回地面餘韻', !c.sosEcho && c.log.some((l) => /家人/.test(l.s) && /回來了/.test(l.s)), c.log.map((l) => l.s));
}

{ c.sosEcho = { day: WM.clock().day - 2, n: '測', f: 3, mine: false }; c.log = [];
  S.sosEcho(c);
  t('過期清掉不唸', !c.sosEcho && !c.log.some((l) => /【求救】/.test(l.s)));
}
{ c.sosEcho = { day: WM.clock().day, n: '測', f: 3, mine: false }; c.loc = { f: 3, zone: 'main' }; c.log = [];
  S.sosEcho(c);
  t('地城內不唸', !!c.sosEcho && !c.log.some((l) => /【求救】/.test(l.s)));
}

console.log(`${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
