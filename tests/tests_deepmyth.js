process.env.DATA_DIR = __dirname + '/P_dm_tmp';
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine'), I = require(R + 'items'), AR = require(R + 'arts');
let ok = 0, bad = 0; const t = (n, v, x = '') => { if (v) ok++; else { bad++; console.log('FAIL', n, x); } };
const rnd = Math.random;
require(R + 'hooks').run('worldLoad', process.env.DATA_DIR, { chars: {} }); require(R + 'world').ensure();
const FS = I.NAMED.filter((x) => x.f >= 19).map((x) => x.f);
t('深層神匠至少 20 件', FS.length >= 20, FS.length);
for (const f of FS) { const it = I.makeNamed(rnd, f); t('B' + f + ' 有神匠', it && it.q === 'myth' && it.f === f && I.PASSIVE[it.pas] && Object.values(it.fixed).every((v) => v >= 0) && it.lines.length === 5, JSON.stringify(it && { n: it.n, lines: it.lines })); }
t('B1–18 空隙仍無神匠', [13, 14, 15, 16, 17, 18].every((f) => !I.makeNamed(rnd, f)));
t('B30 本層是翼盾', I.mythDef(30).n === '石像鬼的翼盾');
t('B19 本層是根鬚纏足', I.makeNamed(rnd, 19).n === '根鬚纏足');
t('B50 本層有神匠', I.makeNamed(rnd, 50).f === 50);
const mk = (k, f = 30) => { const c = E.newChar('d' + k, 'd' + k, 'sword'); c.lv = 4; c.maxFloor = 50; c.loc = { f, zone: 'main' }; c.state = 'hunt'; c.sess = { val: 0, dealt: 0, taken: 0, secs: 0, faints: 0, kills: 0 }; c.online = true; return c; };
const equipN = (c, f) => { const it = I.makeNamed(rnd, f); c.inv.push(it); E.equip(c, it.id); return it; };
const avgHit = (c, m, n = 400) => { const p = E.stats(c); let s = 0; for (let i = 0; i < n; i++) { const h = m.hp = m.maxhp = 1e9; AR.strike(c, p, m, 1, '砍', false, { noGain: 1 }); s += h - m.hp; } return s / n; };
// 同一個種子、同一件裝備，比較有沒有被動（拿掉 pas）
const seeded = (k) => { let x = k * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); };
const cmp = (c, it0, m, n = 200) => { const it = Object.values(c.eq).find((x) => x && x.pas === it0.pas); const p = E.stats(c); let s1 = 0, s0 = 0; const pas = it.pas;
  for (let i = 0; i < n; i++) for (const on of [1, 0]) { it.pas = on ? pas : null; E.setRandom(seeded(i)); m.def = 0; m.hp = m.maxhp = 1e9; AR.strike(c, p, m, 1, '砍', false, { noGain: 1 }); if (on) s1 += 1e9 - m.hp; else s0 += 1e9 - m.hp; }
  it.pas = pas; E.setRandom(Math.random); return s1 / s0; };
{ const c = mk('gi'); const it = equipN(c, 49); E.spawn(c); const m = c.mons[0]; m.elite = 1; const r = cmp(c, it, m); t('巨眼：強化種 ×1.4', Math.abs(r - 1.4) < .02, r.toFixed(3)); m.elite = 0; const r2 = cmp(c, it, m); t('巨眼：普通怪不變', Math.abs(r2 - 1) < .01, r2.toFixed(3)); }
{ const c = mk('sw'); const it = equipN(c, 22); E.spawn(c); while (c.mons.length < 4) E.spawn(c); const m = c.mons[0]; const r = cmp(c, it, m); t('蟲群：4 隻時 ×1.24', Math.abs(r - 1.24) < .02, r.toFixed(3)); }
// 潮汐：被打中後下一擊變強
{ const c = mk('td'); equipN(c, 27); E.spawn(c); const m = c.mons[0]; const p = E.stats(c); c.hp = p.maxhp; m.atk = p.maxhp * .01; E.setRandom(() => .99);
  // 強制單段：B20+ 敏怪會拆成連擊，潮汐每段疊一次，會把「打兩下＝2 層」的斷言打歪
  AR.hitPlayer(c, m, p, null, { segs: 1, si: 0 }); AR.hitPlayer(c, m, p, null, { segs: 1, si: 0 }); E.setRandom(Math.random); t('潮汐：疊層', c.arts.tide === 2, c.arts.tide); for (let i = 0; i < 20 && c.arts.tide; i++) { m.hp = m.maxhp = 1e9; AR.strike(c, p, m, 1, '砍', false, { noGain: 1 }); } t('潮汐：出手就用掉', !c.arts.tide); }
// 鏡晶：反彈
{ const c = mk('mr'); equipN(c, 33); E.spawn(c); const m = c.mons[0]; const p = E.stats(c); c.hp = p.maxhp; m.hp = m.maxhp = 1e6; m.atk = 1e7; for (let i = 0; i < 20 && m.hp >= 1e6; i++) { c.hp = p.maxhp; AR.hitPlayer(c, m, p); } t('鏡晶：彈回', m.hp < 1e6); }
// 收割：打倒時波及
{ const c = mk('rp'); equipN(c, 37); E.spawn(c); E.spawn(c); const [m, o] = c.mons; o.hp = o.maxhp = 1e6; const p = E.stats(c); for (let i = 0; i < 20 && o.hp >= 1e6; i++) { m.hp = 1; if (!c.mons.includes(m)) c.mons.unshift(m); AR.strike(c, p, m, 1, '砍', false, { noGain: 1 }); } t('收割：其他怪受傷', o.hp < 1e6 && o.hp > 0, o.hp); }
// 餘燼：暴擊時波及
{ const c = mk('em'); equipN(c, 43); E.spawn(c); E.spawn(c); const [m, o] = c.mons; o.hp = o.maxhp = 1e9; m.hp = m.maxhp = 1e9; const p = E.stats(c); for (let i = 0; i < 20 && o.hp >= 1e9; i++) AR.strike(c, p, m, 1, '砍', false, { noGain: 1, autoCrit: 1 }); t('餘燼：暴擊燒到旁邊', o.hp < 1e9); }
console.log(`deepmyth: ${ok} 通過，${bad} 失敗`); if (bad) process.exit(1);
