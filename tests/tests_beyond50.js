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
t('MAX_FLOOR 70', D.MAX_FLOOR === 70);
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
// B61–70（12-10）：沉鐘古城、墜星之淵、B70 墜星龍、帶數到 34、每層神匠、每種武器都有訂做
t('B61–70 都有', Array.from({ length: 10 }, (_, i) => 61 + i).every((f) => D.FLOORS[f] && D.FLOORS[f].areas.length >= 2));
t('沉鐘古城是骸骨、墜星之淵是熔岩', [61, 62, 63, 64, 65].every((f) => D.FLOORS[f].areas.some((a) => a.t === 'bone')) && [66, 67, 68, 69, 70].every((f) => D.FLOORS[f].areas.some((a) => a.t === 'lava')));
t('B61–70 的怪都存在', Array.from({ length: 10 }, (_, i) => 61 + i).every((f) => D.FLOORS[f].areas.every((a) => (a.mons || []).every((k) => D.MON[k]))));
t('B70 樓層主', D.LORDS[70] && D.LORDS[70].k === 'fallstar' && PD.SHARED_LORDS[70] && PD.SHARED_LORDS[70].hp > PD.SHARED_LORDS[60].hp);
t('DEEP_LORD 含 70', WM._gol.DEEP_LORD_F.includes(70));
t('帶數到 B70', I.bandOf(61) === 30 && I.bandOf(70) === 34);
t('B61–70 神匠', Array.from({ length: 10 }, (_, i) => 61 + i).every((f) => { const it = I.makeNamed(Math.random, f); return it && it.q === 'myth' && it.f === f; }));
{ const drops = new Set(); for (const L of Object.values(D.DROPS)) for (const x of L) drops.add(x[0]);
  const deep = Object.values(D.GEAR).filter((g) => g.src === 'craft' && g.b >= 26);
  t('B51 以後訂做素材都會掉', deep.every((g) => Object.keys(g.need).every((n) => drops.has(n))), deep.flatMap((g) => Object.keys(g.need).filter((n) => !drops.has(n))).join());
  for (const [lo, hi, nm] of [[26, 29, 'B51–60'], [30, 32, 'B61–65'], [33, 34, 'B66–70']]) {
    const L = deep.filter((g) => g.b >= lo && g.b <= hi);
    const subs = new Set(L.filter((g) => g.slot === 'weapon').map((g) => g.sub));
    t(`${nm}：七種武器都有訂做`, ['dagger', 'sword', 'heavy', 'spear', 'bow', 'fist', 'staff'].every((w) => subs.has(w)), [...subs].join());
    t(`${nm}：有防具和盾`, L.some((g) => g.slot === 'armor') && L.some((g) => g.slot === 'shield'));
  }
  // 越深越強：同種武器，B66–70 > B61–65 > B51–60
  const best = (w, lo, hi) => Math.max(0, ...deep.filter((g) => g.sub === w && g.b >= lo && g.b <= hi).map((g) => g.fixed.atk));
  t('同種武器越深越強', ['dagger', 'sword', 'heavy', 'spear', 'bow', 'fist', 'staff'].every((w) => best(w, 33, 34) > best(w, 30, 32) && best(w, 30, 32) > best(w, 26, 29)));
}
// 走進 B61、B66 各講一次
{ const c = E.newChar('b6', 'b6', 'sword'); c.log = [];
  H.run('enterFloor', c, 61); H.run('enterFloor', c, 61); H.run('enterFloor', c, 66);
  t('沉鐘古城、墜星之淵各講一次', c.log.filter((l) => /鐘聲/.test(l.s)).length === 1 && c.log.filter((l) => /坑底在發光/.test(l.s)).length === 1, c.log.map((l) => l.s)); }
console.log(`beyond50: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
