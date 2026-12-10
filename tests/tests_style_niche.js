'use strict';
// 流派／武器「一片天」平衡檢查（2026-03-10）：定位文案、偏弱線強化、雙持／重武／槍／拳／祈禱
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_style_niche_tmp';
const fs = require('fs');
if (!fs.existsSync(process.env.DATA_DIR)) fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);

const D = require(ROOT + '/src/data');
const E = require(ROOT + '/src/engine');
const AD = require(ROOT + '/src/artsdata');
const A = require(ROOT + '/src/arts');
const I = require(ROOT + '/src/items');
const fsApp = fs.readFileSync(ROOT + '/public/app.js', 'utf8');

let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

// —— 定位：每個流派說明都寫了「一片天」——
for (const [k, S] of Object.entries(AD.STYLES)) {
  t(`流派「${S.n}」有一片天定位`, /一片天/.test(S.d), S.d);
}
t('手冊有「流派定位」條目', /\[\'流派定位\'/.test(fsApp) || /\"流派定位\"/.test(fsApp));
t('手冊有「雙持」條目', /\[\'雙持\'/.test(fsApp));

// —— 武器數值：偏弱線加、短刀不動刀鋒——
t('短刀 gap／dmg 未削', D.WTYPE.dagger.gap === .78 && D.WTYPE.dagger.dmg === 1.1);
t('重武 gap 略快於舊 1.4', D.WTYPE.heavy.gap === 1.28 && D.WTYPE.heavy.gap < 1.4);
t('法杖 mag／mp 略抬', D.WTYPE.staff.magK === 1.28 && D.WTYPE.staff.mpK === 1.25);
t('各武器 WEAP_DESC 有定位關鍵字', ['磨殼', '清場', '群戰', '控場', '連射', '連打', '咒文'].every((w) => Object.values(D.WEAP_DESC).some((d) => d.includes(w))));

// —— 雙持（engine 常數透過實戰行為驗）——
{
  const c = E.newChar('dw', 'dw', 'dagger'); A.init(c);
  c.loc = { f: 1, zone: 'main', town: false }; c.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 };
  const off = E.fromGear('steeldagger'); c.inv.push(off);
  const main = c.eq.weapon;
  t('雙持可裝副手短刀', E.equipOff(c, off.id) === null && c.eq.shield && c.eq.shield.slot === 'weapon');
  // 副手詞條係數：裝上後 atk 應明顯高於只算一半時（目測 > 主手 alone 的加值）
  const atkOff = E.stats(c).atk;
  delete c.eq.shield; c.inv.push(off);
  const atkSolo = E.stats(c).atk;
  t('雙持副手有攻擊加成', atkOff > atkSolo, [atkOff, atkSolo]);
  c.eq.shield = off; c.eq.weapon = main;
  c.mons = [{ id: 1, n: '哥布林', k: 'goblin', hp: 1e9, maxhp: 1e9, dex: 1, def: 0, st: {}, atb: 0, tags: [] }];
  let chase = 0;
  const R = require(ROOT + '/src/engine');
  // 用固定隨機：多打幾下看追擊有沒有出現
  let seed = 7; E.setRandom(() => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  for (let i = 0; i < 80; i++) {
    const m = c.mons[0]; m.hp = 1e9;
    const before = c.log ? c.log.length : 0;
    c.log = c.log || [];
    E.basicAttack(c, E.stats(c), m);
    if (c.log.slice(before).some((l) => /反手/.test(l.s))) chase++;
  }
  t('雙持追擊會觸發', chase >= 20, chase);
  E.setRandom(() => .5);
}

// —— 重武戰斧拆段、槍推條、拳穿甲——
{
  const c = E.newChar('ax', 'ax', 'heavy'); A.init(c);
  c.eq.weapon.form = 'axe';
  c.loc = { f: 1, zone: 'main' }; c.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 }; c.log = [];
  c.mons = [{ id: 1, n: '哥布林', k: 'goblin', hp: 1e9, maxhp: 1e9, dex: 1, def: 0, st: {}, atb: 0, tags: [] }];
  c.combo = 0;
  E.basicAttack(c, E.stats(c), c.mons[0]);
  t('戰斧普攻會拆段（日誌有補上一記）', c.log.some((l) => /斧刃補上/.test(l.s)), c.log.map((l) => l.s).join('|'));
}
{
  const c = E.newChar('sp', 'sp', 'spear'); A.init(c);
  c.loc = { f: 1, zone: 'main' }; c.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 };
  const m = { id: 1, n: '哥布林', k: 'goblin', hp: 1e9, maxhp: 1e9, dex: 1, def: 0, st: {}, atb: .9, tags: [] };
  c.mons = [m];
  E.basicAttack(c, E.stats(c), m);
  t('長槍推條至少 0.2', m.atb <= .7 + 1e-9, m.atb);
}
{
  const fist = E.newChar('fs', 'fs', 'fist'), dag = E.newChar('dg', 'dg', 'dagger');
  A.init(fist); A.init(dag);
  for (const x of [fist, dag]) { x.loc = { f: 1, zone: 'main' }; x.sess = { dealt: 0, taken: 0, kills: 0, faints: 0 }; x.log = []; }
  const armored = () => ({ id: 1, n: '硬甲', k: 'armored', hp: 1e9, maxhp: 1e9, dex: 1, def: 0, st: {}, tags: ['armored'] });
  fist.mons = [armored()]; dag.mons = [armored()];
  const dmg = (c) => { const m = c.mons[0]; const h0 = m.hp; A.strike(c, E.stats(c), m, 1, '試', false, { basic: 1, noGain: 1 }); return h0 - m.hp; };
  const df = dmg(fist), dd = dmg(dag);
  t('拳打硬甲比短刀痛（硬甲懲罰較輕）', df > dd * 1.05, [df, dd]);
}

// —— 流派節點數值（資料面）——
t('以牙還牙說明是 +20%', /\{20\}%/.test(AD.NODE.g_grudge.d));
t('復仇上限 80%', /\{80\}%/.test(AD.NODE.g_ks_venge.d));
t('血怒 +9%', /\{9\}%/.test(AD.NODE.b_rage.d));
t('豪砍 40%', /\{40\}%/.test(AD.NODE.b_cleave.d));
t('陷阱 45%', /\{45\}%/.test(AD.NODE.r_trap.d));
t('狙擊 +90%／慢 20%', /\{90\}%/.test(AD.NODE.r_ks_snipe.d) && /20%/.test(AD.NODE.r_ks_snipe.d));
t('先讀冷卻 10 秒級', /\{\/10\}/.test(AD.NODE.r_cap.d));
t('法陣減傷 50%', /\{50\}%/.test(AD.NODE.c_ward.d));
t('祈癒 15%', /\{15\}%/.test(AD.NODE.p_mend.d));
t('審判 ×0.18', /\{0\.18\}/.test(AD.NODE.p_judg.d));
t('聖域 1%', /\{1\}%/.test(AD.NODE.p_sanct.d));

// —— 神匠被動仍齊——
t('神匠被動表有硬殼／處刑／逆鱗', I.PASSIVE.shell && I.PASSIVE.exec && I.PASSIVE.scale);

console.log(`style_niche: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
