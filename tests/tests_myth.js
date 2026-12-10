process.env.DATA_DIR = __dirname + '/mythdata'; require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine'), I = require(R + 'items'), AR = require(R + 'arts');
let ok = 0, bad = 0; const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };
const rnd = Math.random;
// 品質倍率
const a = I.makeItem(rnd, { slot: 'weapon', sub: 'sword', band: 3, q: 'plain', f: 5 }), b = { ...a, q: 'rare' }, g = { ...a, q: 'named' };
t('藍色基本 ×1.25', Math.abs(I.itemStats(b).atk - I.itemStats(a).atk * 1.25) < 1e-9);
t('金色基本 ×1.4', Math.abs(I.fixedOf(g).atk - a.fixed.atk * 1.4) < 1e-9);
const gn = I.makeItem(rnd, { slot: 'ring', band: 3, q: 'named', f: 5 });
t('金色 4 條、可以洗', gn.lines.length === 4 && I.stoneBlock(gn) === null);
const my = I.makeNamed(rnd, 1);
t('名品升神匠、有被動', my.q === 'myth' && my.pas === 'exec' && I.PASSIVE.exec);
t('神匠不能洗', /神匠/.test(I.stoneBlock(my) || ''));
t('神匠基本 ×1.5', Math.abs(I.fixedOf(my).atkPct - my.fixed.atkPct * 1.5) < 1e-9);
t('神匠出廠 5 條詞條', my.lines.length === 5 && my.lines.every((l) => l.tier === 1), JSON.stringify(my.lines));
t('處刑流派偏暴擊／攻擊', my.lines.some((l) => /crit|atk/i.test(l.s)), my.lines.map((l) => l.s));
{ const old = I.makeNamed(rnd, 37); old.lines = []; t('舊神匠補詞條', I.mythFix(old) === 1 && old.lines.length === 5);
  const st = I.itemStats(old); t('收割指骨有暴傷或攻擊詞條', (st.critDmg || 0) > 0 || (st.atkPct || 0) > .12, st); }
// 被動
const mk = (k) => { const c = E.newChar('m' + k, 'm' + k, 'dagger'); c.loc = { f: 1, zone: 'main' }; c.state = 'hunt'; c.sess = { val: 0, dealt: 0, taken: 0, secs: 0, faints: 0, kills: 0 }; c.online = true; return c; };
const equipN = (c, f) => { const it = I.makeNamed(rnd, f); c.inv.push(it); E.equip(c, it.id); return it; };
{ const c = mk('ex'); equipN(c, 1); E.spawn(c); const m = c.mons[0]; m.hp = m.maxhp * .25; m.maxhp = m.maxhp; const p = E.stats(c);
  E.setRandom(() => .02); AR.strike(c, p, m, .01, '輕輕碰', false, { noGain: 1 }); E.setRandom(Math.random); t('處刑：殘血直接收掉', !c.mons.includes(m)); t('處刑後下一刀立刻出手', c.atb >= 1); }
{ const c = mk('fs'); equipN(c, 2); c.atb = 0; E.spawn(c); t('踏光：新怪出現先手', c.atb >= 1); }
{ const c = mk('sh'); equipN(c, 8); E.spawn(c); const m = c.mons[0]; m.atk = 9999; const p = E.stats(c); c.hp = p.maxhp; AR.hitPlayer(c, m, p);
  t('硬殼：一下最多 12%', p.maxhp - c.hp <= Math.ceil(p.maxhp * .12) + 1, `${p.maxhp - c.hp}/${p.maxhp}`); }
{ const c = mk('shb'); equipN(c, 8); const p = E.stats(c); c.hp = p.maxhp; c.loc = { f: 17, zone: 'hall' }; c.state = 'hunt';
  const m = { id: -1, k: 'goliath', n: '歌利亞', ext: 'boss', boss: 1, atk: 9999, hp: 1e9, maxhp: 1e9, st: {}, ag: {}, dex: 1, spd: 1, hitCap: .12 };
  c.mons = [m]; E.setRandom(() => .99); AR.hitPlayer(c, m, p, null, { segs: 1, si: 0 });
  t('硬殼也擋樓層主單段', c.sess.taken <= Math.ceil(p.maxhp * .12) + 1, c.sess.taken);
  c.hp = p.maxhp; c.sess.taken = 0; c.log = [];
  for (let i = 0; i < 3; i++) AR.hitPlayer(c, m, p, null, { segs: 3, si: i });
  E.setRandom(Math.random);
  t('樓層主連擊可磨過單段硬殼額', c.sess.taken > Math.ceil(p.maxhp * .12) + 1, c.sess.taken); }
{ const c = mk('tl'); equipN(c, 3); E.spawn(c); const m = c.mons[0]; m.atk = 99999; const p = E.stats(c); c.hp = 1; AR.hitPlayer(c, m, p);
  t('斷尾：致命傷撐回 40%', c.hp > 0 && c.loc.f === 1, `${c.hp}`); }
{ const c = mk('kg'); equipN(c, 9); const p0 = E.stats(c).atk; c.arts.king = 20; t('不退之王 20 層 +30%', Math.abs(E.stats(c).atk / p0 - 1.3) < .01); E.toTown(c); t('回地面歸零', c.arts.king === 0); }
{ const c = mk('rg'); equipN(c, 11); const p = E.stats(c); c.hp = p.maxhp; const s1 = E.stats(c).spd; c.hp = p.maxhp * .3; t('狂暴：殘血加速', E.stats(c).spd > s1 * 1.3); }
console.log(`${ok} 通過，${bad} 失敗`);
