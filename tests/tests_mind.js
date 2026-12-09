'use strict';
// 2026-12-10：精神力／咒文消耗成長／施法 CD／魔法池加深
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_mind_tmp';
const fs = require('fs');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), A = require(ROOT + '/src/arts'), AD = require(ROOT + '/src/artsdata');
let ok = 0, bad = 0;
const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FAIL', n, x); } };

const N = Object.keys(AD.SPELLS).length;
t('魔法種類 ≥ 55', N >= 55, N);
t('每招都有稀有度', Object.keys(AD.SPELLS).every((k) => AD.SPELL_R[k] >= 1));
t('普通池夠深', Object.values(AD.SPELL_R).filter((r) => r === 1).length >= 20);
t('稀有＋傳說夠深', Object.values(AD.SPELL_R).filter((r) => r >= 2).length >= 30);

const mk = (w = 'staff', lv = 1) => {
  const c = E.newChar('m' + Math.random(), 'mind', w);
  c.log = []; c.lv = lv; A.init(c);
  E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = true;
  c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  c.arts.spells = ['spark', 'lance', 'blaze'].filter((k) => AD.SPELLS[k]);
  c.arts.book = [...c.arts.spells];
  return c;
};
const spawn = (c) => { E.spawn(c, 'orc'); const m = c.mons[c.mons.length - 1]; m.hp = m.maxhp = 99999; m.def = 0; return m; };

{ const c1 = mk('staff', 1), c5 = mk('staff', 5);
  const early = A.spMp(c1, 'spark'), late = A.spMp(c5, 'blaze'), mid = A.spMp(c5, 'lance');
  t('初期火花仍便宜', early <= 5, early);
  t('後期強咒比初期火花貴很多', late >= early * 4, [early, late]);
  t('焰槍隨等級變貴', A.spMp(c1, 'lance') < mid, [A.spMp(c1, 'lance'), mid]);
  t('傳說倍率高於同表價普通', A.spMpMul(c5, 'blaze') > A.spMpMul(c5, 'spark'));
}

{ const c = mk('staff', 2); const m = spawn(c), p = E.stats(c);
  c.arts.mp = p.maxmp; c.arts.cd = {};
  t('施放前可用', A.spellReady(c, p, 'spark'));
  A.cast(c, p, 'spark', m);
  t('施放後單咒進冷卻', c.arts.cd.spark > 0, c.arts.cd.spark);
  t('施放後有共用軟冷卻', c.arts.cd._mgcd > 0, c.arts.cd._mgcd);
  t('冷卻中不能再放', !A.spellReady(c, p, 'spark'));
  t('共用冷卻也擋其他咒', !A.spellReady(c, p, 'lance'));
}

{ const c = mk('sword', 1); c.st.mag = 400;
  const p = E.stats(c);
  t('精神池不再跟魔力 0.3 線性爆', p.maxmp < Math.round(20 + 400 * .3), p.maxmp);
  t('精神池仍隨魔力長', p.maxmp > Math.round(18 + 50 * .18), p.maxmp);
}

{ const c = mk('staff', 1); const p = E.stats(c);
  c.arts.mp = 0; c.mons = [{}];
  A.fightTick(c, p);
  const gained = c.arts.mp;
  t('戰鬥回魔收斂', gained > 0 && gained <= p.maxmp * .0035 * E.TICK * 1.01 + 1e-9, gained);
}

{ const sw = E.newChar('sw', 'sw', 'sword'), st = E.newChar('st', 'st', 'staff');
  t('法杖精神力上限 ×1.2', E.stats(st).maxmp === Math.round(E.stats(sw).maxmp * 1.2), [E.stats(st).maxmp, E.stats(sw).maxmp]);
}

{ const c = mk('staff', 1); const base = A.spMp(c, 'lance');
  c.arts.mxp = { lance: 1000 }; const v = A.spMp(c, 'lance');
  const expect = Math.round(AD.SPELLS.lance.mp * A.spMpMul(c, 'lance') * .8);
  t('熟練仍略減耗', v < base && v === expect, [base, v, expect]);
}

console.log(`mind: ${ok} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
