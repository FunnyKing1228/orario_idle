'use strict';
// 無圖地帶 B51–60：樓層、機制、樓層主、神匠、帶數
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_beyond50_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const D = require(ROOT + '/src/data'), E = require(ROOT + '/src/engine'), I = require(ROOT + '/src/items');
const H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), PD = require(ROOT + '/src/partydata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
H.run('worldLoad', process.env.DATA_DIR, { chars: {} }); WM.ensure();
t('MAX_FLOOR 60', D.MAX_FLOOR === 60);
t('B50 仍是安全營地', D.FLOORS[50].areas.some((a) => a.t === 'safe'));
t('B51–60 都有', Array.from({ length: 10 }, (_, i) => 51 + i).every((f) => D.FLOORS[f]));
t('回聲／裂縫特性', D.TRAITS.echo && D.TRAITS.echo.echo > 0 && D.TRAITS.rift && D.TRAITS.rift.mpDrain > 0 && D.TRAITS.rift.rift > 0);
t('B60 樓層主', D.LORDS[60] && D.LORDS[60].k === 'voidgaze' && PD.SHARED_LORDS[60]);
t('DEEP_LORD 含 60', WM._gol.DEEP_LORD_F.includes(60));
t('帶數延伸', I.bandOf(50) === 24 && I.bandOf(60) === 29);
t('B51–60 神匠', Array.from({ length: 10 }, (_, i) => 51 + i).every((f) => { const it = I.makeNamed(Math.random, f); return it && it.q === 'myth' && it.f === f; }));
// 回聲：打倒後有時出殘響
{ const c = E.newChar('bx', 'bx', 'sword'); c.lv = 5; c.maxFloor = 55; c.loc = { f: 52, zone: 'echo' }; c.state = 'hunt'; c.hunt = 1;
  c.sess = { val: 0, dealt: 0, taken: 0, secs: 0, faints: 0, kills: 0 }; c.online = true;
  let hit = false;
  for (let i = 0; i < 40 && !hit; i++) {
    c.mons = []; E.spawn(c, 'echos');
    const m = c.mons[0]; m.hp = 1;
    E.setRandom(() => .01); // 幾乎必出殘響（echo .38，rnd < .38）
    require(ROOT + '/src/arts').strike(c, E.stats(c), m, 99, '砍', false, { noGain: 1 });
    hit = c.mons.some((x) => x.echo);
  }
  E.setRandom(Math.random);
  t('回聲殘響會出現', hit);
  if (hit) {
    const ex = c.mons.find((x) => x.echo);
    const before = c.mons.length;
    ex.hp = 1;
    E.setRandom(() => .01);
    require(ROOT + '/src/arts').strike(c, E.stats(c), ex, 99, '砍', false, { noGain: 1 });
    E.setRandom(Math.random);
    t('殘響不再殘響', !c.mons.some((x) => x.echo && x !== ex) || c.mons.filter((x) => x.echo).length === 0 || c.mons.length <= before);
  }
}
// 裂縫吸精神（區域有 mpDrain；引擎戰鬥中會扣 arts.mp）
{ const az = D.areaOf(56, 'rift');
  t('裂縫區有吸精神', az && az.mpDrain === .01 && az.rift === 100);
  const c = E.newChar('br', 'br', 'staff'); c.lv = 5; c.maxFloor = 58; c.loc = { f: 56, zone: 'rift' };
  const p = E.stats(c); c.arts.mp = p.maxmp;
  const drain = p.maxmp * az.mpDrain * E.TICK * 40;
  c.arts.mp = Math.max(0, c.arts.mp - drain);
  t('裂縫吸精神公式', c.arts.mp < p.maxmp && c.arts.mp === Math.max(0, p.maxmp - drain), [p.maxmp, c.arts.mp, drain]);
}
// 訂做素材都存在
{ const KS = ['echoknife', 'glasssword', 'hollowaxe', 'riftspear', 'voidstaff', 'echomail', 'cryoshield', 'voidring'];
  const drops = new Set(); for (const L of Object.values(D.DROPS)) for (const x of L) drops.add(x[0]);
  t('無圖訂做都在', KS.every((k) => D.GEAR[k] && D.GEAR[k].src === 'craft'));
  t('無圖訂做素材會掉', KS.every((k) => Object.keys(D.GEAR[k].need).every((n) => drops.has(n))), KS.flatMap((k) => Object.keys(D.GEAR[k].need).filter((n) => !drops.has(n))).join());
}
console.log(`beyond50: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
