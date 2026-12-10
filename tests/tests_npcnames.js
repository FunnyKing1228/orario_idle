'use strict';
// 眷族／全城 NPC 登錄名不撞名；舊存檔撞名會改登
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcnames_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), WD = require(ROOT + '/src/worlddata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('nn', '測試', 'sword'); c.online = true; c.lastSeen = Date.now(); c.loc = { town: true }; world.chars.nn = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W, N = WM._name, A = WM._api();
c.wd.god = 'hestia';

t('東方姓×名池夠大', WD.EAST_FAM.length >= 50 && WD.EAST_GIVEN.length >= 50 && WD.EAST_FAM.length * WD.EAST_GIVEN.length >= 2500, [WD.EAST_FAM.length, WD.EAST_GIVEN.length]);
t('西式名・姓池夠大', WD.GIVEN.length >= 80 && WD.FAMILY.length >= 50, [WD.GIVEN.length, WD.FAMILY.length]);
t('二つ名武器名詞夠多', Object.values(WD.TITLE.noun).every((a) => a.length >= 18), Object.fromEntries(Object.entries(WD.TITLE.noun).map(([k, a]) => [k, a.length])));
t('二つ名形容／中二夠多', Object.values(WD.TITLE.adj).every((a) => a.length >= 6) && WD.TITLE.chuuni.length >= 28, [WD.TITLE.chuuni.length, Object.fromEntries(Object.entries(WD.TITLE.adj).map(([k, a]) => [k, a.length]))]);
{
  const alive = W.npcs.filter((n) => n && n.n && n.st !== 'dead');
  const names = alive.map((n) => n.n);
  t('世界種完活人名不重複', new Set(names).size === names.length, `${names.length} vs ${new Set(names).size}`);
}
{
  const used = N.usedNpcNames();
  const got = new Set();
  for (let i = 0; i < 200; i++) {
    const name = N.uniqueNpcName({ east: i % 3 === 0, used });
    got.add(name);
  }
  t('連抽 200 個仍全唯一', got.size === 200, got.size);
}
{
  const dup = '測試撞名甲';
  const a = A.mkNpc([`r_dup1`, dup, 'hestia', 4, 'spear', 'proud', '槍尖對喉', '……', null, null]);
  const b = A.mkNpc([`r_dup2`, dup, 'hestia', 4, 'heavy', 'lazy', '大劍拖地', '……', null, null]);
  a.born = 1; b.born = 2;
  W.npcs.push(a, b);
  N.nameDedupMig();
  t('撞名改登後不同', a.n !== b.n, `${a.n} / ${b.n}`);
  t('較早登錄者保留原名', a.n === dup && b.n !== dup, `${a.n} / ${b.n}`);
  const famNames = W.npcs.filter((n) => n.fam === 'hestia' && n.st !== 'dead').map((n) => n.n);
  t('自家活人仍全唯一', new Set(famNames).size === famNames.length, famNames.filter((x, i) => famNames.indexOf(x) !== i));
  t('有名冊改登日誌', c.log.some((l) => /名冊/.test(l.s) && new RegExp(dup).test(l.s)), c.log.map((l) => l.s).filter((s) => /名冊/.test(s)));
}
{
  const s = W.fam.takemikazuchi || (W.fam.takemikazuchi = { apps: [] });
  s.apps = s.apps || [];
  const apps = [];
  for (let i = 0; i < 40; i++) { const a = A.makeApplicant('takemikazuchi'); s.apps.push(a); apps.push(a); }
  const ns = apps.map((x) => x.n);
  t('武甕槌應徵偏東名且不撞', ns.every((n) => /\s/.test(n) || n.includes('・')) && new Set(ns).size === ns.length, ns.slice(0, 8));
}

console.log(`npcnames: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
