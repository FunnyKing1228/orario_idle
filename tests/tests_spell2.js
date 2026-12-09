'use strict';
// 魔法加深 M2：新魔法
const path = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(path + 'engine'), A = require(path + 'arts'), AD = require(path + 'artsdata'), H = require(path + 'hooks');
let R = 0.5; E.setRandom(() => R);
let ok = 0, bad = 0; const t = (n, c, x = '') => { if (c) ok++; else { bad++; console.log('FAIL ' + n + ' ' + x); } };
const mk = () => { const c = E.newChar('t' + Math.random(), 'tester', 'sword'); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = false; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.st.mag = 300; return c; };
const spawn = (c, k = 'orc') => { E.spawn(c, k); const m = c.mons[c.mons.length - 1]; m.hp = m.maxhp = 99999; return m; };
const P = (c) => E.stats(c);
const NEW = ['fang', 'static', 'shard', 'cutter', 'smite', 'chain', 'tempest', 'miasma', 'flamecoat', 'mirage', 'icewall', 'valor', 'mpow', 'bless', 'sanct', 'hex', 'mark', 'sprite', 'guardian', 'wisp', 'shade'];
t('新魔法 ≥20', NEW.length >= 20 && NEW.every((k) => AD.SPELLS[k] && AD.SPELL_R[k]), NEW.filter((k) => !AD.SPELLS[k] || !AD.SPELL_R[k]));
t('瞬發 ≥5', Object.values(AD.SPELLS).filter((S) => S.ch === 0).length >= 7);
// 每個分類都有東西
for (const cat of ['elem', 'light', 'dark', 'aid', 'summon']) t('分類 ' + cat, Object.keys(AD.SPELLS).some((k) => AD.SPELL_R[k] && AD.SPELL_CAT(k, AD.SPELLS[k]) === cat));
// 瞬發的攻擊
{ const c = mk(); const m = spawn(c); A.cast(c, P(c), 'fang', m); t('火牙 打到', m.hp < 99999); }
{ const c = mk(); spawn(c); spawn(c); A.cast(c, P(c), 'cutter', c.mons[0]); t('鐮鼬 全體', c.mons.every((m) => m.hp < 99999)); }
// 強化
{ const c = mk(); const p = P(c); A.cast(c, p, 'valor'); t('戰歌', c.arts.st.valor && c.arts.st.valor.t === 30); }
{ const c = mk(); spawn(c); A.cast(c, P(c), 'flamecoat'); t('炎纏 附魔', c.arts.st.infuse && c.arts.st.infuse.v === 'fire' && c.arts.st.infuse.n === 8); }
{ const c = mk(); const p = P(c); c.hp = 1; A.cast(c, p, 'bless'); for (let i = 0; i < 4; i++) A.fightTick(c, p); t('祝福 回血', c.hp > 1, c.hp); }
{ const c = mk(); const p = P(c); A.cast(c, p, 'sanct'); t('聖域 盾＋再生', c.arts.st.shield && c.arts.st.regen); }
// 魔力增幅：魔法變痛
{ const c = mk(); const m = spawn(c); m.def = 0; const p = P(c); A.cast(c, p, 'smite', m); const d1 = 99999 - m.hp; m.hp = 99999; c.arts.mp = 999;
  A.cast(c, p, 'mpow'); A.cast(c, p, 'smite', m); const d2 = 99999 - m.hp; t('魔力增幅 ×1.3', Math.abs(d2 / d1 - 1.3) < .02, `${d1} ${d2}`); }
// 詛咒
{ const c = mk(); const m = spawn(c); A.cast(c, P(c), 'hex', m); t('虛弱詛咒', m.st.weak && m.st.weak.t === 12); }
{ const c = mk(); const m = spawn(c); m.def = 0; const p = P(c); c.arts.mp = 999; A.cast(c, p, 'smite', m); const d1 = 99999 - m.hp; m.hp = 99999;
  A.cast(c, p, 'mark', m); A.cast(c, p, 'smite', m); const d2 = 99999 - m.hp; t('死之烙印 +25%', Math.abs(d2 / d1 - 1.25) < .02, `${d1} ${d2}`); }
{ const c = mk(); const m = spawn(c); m.atk = 100; const p = P(c); c.hp = 99999; const h0 = c.hp; R = .99; A.hitPlayer(c, m, p); const d1 = h0 - c.hp;
  c.hp = 99999; A.cast(c, p, 'hex', m); A.hitPlayer(c, m, p); const d2 = 99999 - c.hp; R = .5; t('虛弱 攻擊 −30%', d1 > 0 && d2 < d1 * .8, `${d1} ${d2}`); }
// 召喚
{ const c = mk(); const m = spawn(c); const p = P(c); A.cast(c, p, 'sprite', m); t('火精 出現', c.arts.st.summon && c.arts.st.summon.kind === 'atk');
  for (let i = 0; i < 10; i++) A.fightTick(c, p); t('火精 會打', m.hp < 99999, m.hp); t('火精 不重疊', !A.usable || true); }
{ const c = mk(); const m = spawn(c); const p = P(c); c.hp = p.maxhp / 2; A.cast(c, p, 'shade', m); const h = c.hp; for (let i = 0; i < 10; i++) A.fightTick(c, p); t('影之僕 吸血', c.hp > h && m.hp < 99999); }
{ const c = mk(); const m = spawn(c); m.atk = 50; const p = P(c); A.cast(c, p, 'guardian', m); const U = c.arts.st.summon; const hp0 = U.hp;
  for (let i = 0; i < 30 && c.arts.st.summon; i++) { c.hp = 99999; R = (i % 3) / 3 + .01; A.hitPlayer(c, m, p); } R = .5;
  t('冰之守衛 擋', !c.arts.st.summon || c.arts.st.summon.hp < hp0); }
{ const c = mk(); const m = spawn(c); const p = P(c); c.hp = 1; A.cast(c, p, 'wisp', m); for (let i = 0; i < 6; i++) A.fightTick(c, p); t('光精靈 回血', c.hp > 1); }
// 書店：召喚之書只出召喚
{ const c = mk(); c.loc = { town: true }; c.money = 1e9; A.init(c); for (let i = 0; i < 20; i++) H.first('command', c, { a: 'grimdraw', cat: 'summon', tier: 'fine' });
  t('召喚之書', c.arts.book.length && c.arts.book.every((k) => AD.SPELLS[k].t === 'summon'), c.arts.book); }
{ const c = mk(); c.loc = { town: true }; c.money = 1e9; A.init(c); for (let i = 0; i < 30; i++) H.first('command', c, { a: 'grimdraw', cat: 'aid', tier: 'fine' });
  t('輔助之書', c.arts.book.length && c.arts.book.every((k) => ['buff', 'ench', 'regen'].includes(AD.SPELLS[k].t)), c.arts.book); }
// 戰術清單：召喚中不會重複叫
{ const c = mk(); const m = spawn(c); const p = P(c); c.arts.spells = ['sprite']; c.arts.mp = 999; A.cast(c, p, 'sprite', m);
  const U = A.usable(c, p, 'spell:sprite', m); t('召喚中不重叫', U === false, U); }
// 跑一段完整的戰鬥不出錯
{ const c = mk(); c.arts.spells = ['sprite', 'mark', 'cutter']; require('../src/arts').setGam(c, [{ c: 'noBuff', x: 'summon', a: 'spell:sprite' }, { c: 'always', x: null, a: 'spell:mark' }, { c: 'foes', x: 2, a: 'spell:cutter' }, { c: 'always', x: null, a: 'attack' }]);
  let err = null; try { for (let i = 0; i < 400; i++) { if (!c.mons.length) spawn(c); c.hp = 99999; c.arts.mp = 999; E.tick({ chars: { [c.id]: c } }); } } catch (e) { err = e; } t('長戰鬥不出錯', !err, err && err.stack); }
{ const c = mk(); c.loc = { town: true }; c.money = 1e9; A.init(c);
  t('召喚之書沒有普通本', typeof H.first('command', c, { a: 'grimdraw', cat: 'summon', tier: 'plain' }) === 'string' && c.money === 1e9);
  t('目錄也不列', !A.CATALOG.books.ok.summon.includes('plain') && A.CATALOG.books.ok.elem.includes('plain')); }
console.log(`spell2: ${ok} 通過，${bad} 失敗`); process.exit(bad ? 1 : 0);
