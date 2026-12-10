// 隊友的支援招式（12-09 使用者：「支援技能很少，每次都只看到同一招」）：治療的群體治癒、法師的結界與援護。只給防守，不加攻擊。
const path = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(path + 'engine'), D = require(path + 'data');
const P = require(path + 'party'), PD = require(path + 'partydata');
let R = 0.5; E.setRandom(() => R);
let T = 1000; P.setClock(() => T);
let ok = 0, bad = 0;
const t = (name, cond, extra = '') => { if (cond) ok++; else { bad++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } };
const last = (c, n = 4) => c.log.slice(-n).map((l) => l.s).join(' / ');
const has = (c, s) => c.log.some((l) => l.s.includes(s));
const ROSTER = [
  { id: 'f1', n: '盾哥', lv: 3, fam: '測試眷族', wt: 'sword', role: 'front', st: { str: 400, end: 300, dex: 150, agi: 50, mag: 0 } },
  { id: 'm1', n: '法師', lv: 3, fam: '測試眷族', wt: 'staff', role: 'back', st: { str: 50, end: 150, dex: 200, agi: 80, mag: 500 } },
  { id: 'h1', n: '奶媽', lv: 2, fam: '測試眷族', wt: 'staff', role: 'heal', st: { str: 50, end: 200, dex: 150, agi: 50, mag: 450 } },
  { id: 'h0', n: '新人', lv: 1, fam: '測試眷族', wt: 'staff', role: 'heal', st: { str: 50, end: 200, dex: 150, agi: 50, mag: 300 } },
  { id: 'm0', n: '小法師', lv: 1, fam: '測試眷族', wt: 'staff', role: 'back', st: { str: 50, end: 150, dex: 200, agi: 80, mag: 300 } },
];
P.setRoster(() => ROSTER);
let seq = 0;
const mk = (ids) => {
  const c = E.newChar('ps' + (++seq), '測' + seq, 'sword'); c.log = []; c.online = true; c.lv = 3;
  c.base = { str: 900, end: 500, dex: 600, agi: 300, mag: 100 }; c.potions = 20; c.money = 100000; c.maxFloor = 17;
  c.loc = { town: true }; E.command(c, { a: 'p_set', ids }); E.goDungeon(c, 5, 'main');
  c.trip = null; c.loc = { f: 5, zone: 'main' }; c.state = 'hunt'; c.mons = []; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
  const p = E.stats(c); c.hp = p.maxhp; E.spawn(c, 'orc'); const m = c.mons[c.mons.length - 1]; m.hp = m.maxhp = 99999;
  for (const a of c.party.mem) { a.atb = 0; a.cd = {}; }
  return [c, p, m];
};
const who = (c, id) => c.party.mem.find((a) => a.id === id);

// 1. 群體治癒：兩人以上低於 70%，Lv.2 治療放全體回血
{ const [c, p] = mk(['f1', 'h1']); const h = who(c, 'h1'), f = who(c, 'f1');
  c.hp = p.maxhp * .5; f.hp = f.s.maxhp * .5; h.atb = 1; P.tick(c, p);
  t('兩人受傷：Lv.2 治療放群體治癒', has(c, '群體治癒'), last(c));
  t('群體治癒：你和隊友都回血', c.hp > p.maxhp * .5 && f.hp > f.s.maxhp * .5, [c.hp, f.hp]);
  h.atb = 1; h.cd = { mass: 9 }; c.hp = p.maxhp * .5; f.hp = f.s.maxhp * .5; c.log = []; P.tick(c, p);
  t('群體治癒有冷卻：接著改用單體', !has(c, '群體治癒') && has(c, '治癒之光'), last(c)); }
// 2. 只有一人受傷：單體治療照舊
{ const [c, p] = mk(['f1', 'h1']); const h = who(c, 'h1'); c.hp = p.maxhp * .5; h.atb = 1; P.tick(c, p);
  t('只有你受傷：單體治療', has(c, '治癒之光') && !has(c, '群體治癒'), last(c)); }
// 3. Lv.1 治療不會群體治癒
{ const [c, p] = mk(['f1', 'h0']); const h = who(c, 'h0'), f = who(c, 'f1'); c.hp = p.maxhp * .5; f.hp = f.s.maxhp * .5; h.atb = 1; P.tick(c, p);
  t('Lv.1 治療：還不會群體治癒', !has(c, '群體治癒') && has(c, '治癒之光'), last(c)); }
// 4. 結界：你很危險時，Lv.3 法師替你張護盾
{ const [c, p] = mk(['f1', 'm1']); const m = who(c, 'm1'); c.hp = p.maxhp * .3; m.atb = 1; P.tick(c, p);
  t('你低於 45%：法師替你張結界（護盾）', c.arts.st.shield && c.arts.st.shield.v > 0 && has(c, '結界'), last(c));
  m.atb = 1; m.cd = {}; c.log = []; P.tick(c, p);
  t('已經有護盾：不會重複張給你', !has(c, '結界 你') && !(c.log.some((l) => /結界」——你面前/.test(l.s))), last(c)); }
// 5. 結界給隊友：受傷減四成
{ const [c, p, mon] = mk(['f1', 'm1']); mon.atk *= 4; const m = who(c, 'm1'), f = who(c, 'f1'); f.hp = f.s.maxhp * .3; m.atb = 1; P.tick(c, p);
  t('隊友低於 45%：結界給他', f.fx.ward && f.fx.ward.t > 0, last(c));
  R = .99; f.hp = f.s.maxhp; const h0 = f.hp; P.hitAlly(c, mon, f); const dW = h0 - f.hp;
  delete f.fx.ward; delete f.fx.guard; f.hp = h0; P.hitAlly(c, mon, f); const d0 = h0 - f.hp; R = .5;
  t('結界期間受的傷比較少', dW < d0 && dW > 0, [dW, d0]); }
// 6. 援護：Lv.2 以上法師替你和隊友加護，不加攻擊
{ const [c, p, mon] = mk(['f1', 'm1']); mon.atk *= 4; const m = who(c, 'm1'), f = who(c, 'f1'); const atk0 = f.s.atk; m.atb = 1; P.tick(c, p);
  t('開戰沒人危險：法師放援護', has(c, '援護') && f.fx.guard && f.fx.guard.t > 0 && c.arts.st.cover && c.arts.st.cover.t > 0, last(c));
  t('援護不加攻擊', f.s.atk === atk0);
  t('援護不加你的能力（不動成長）', E.stats(c).atk === p.atk);
  R = .99; f.hp = f.s.maxhp; const h0 = f.hp; P.hitAlly(c, mon, f); const dG = h0 - f.hp; delete f.fx.guard; f.hp = h0; P.hitAlly(c, mon, f); const d0 = h0 - f.hp; R = .5;
  t('援護期間受的傷比較少', dG < d0, [dG, d0]);
  const A = require(path + 'arts');
  const p2 = Object.assign(E.stats(c), { def: 0, block: 0, dr: 0, ev: 0 });
  mon.atk = 80; c.arts.md = 1; c.state = 'hunt'; c.loc = { f: 5, zone: 'main' };
  c.arts.st = { cover: { t: 10 } }; c.hp = p2.maxhp;
  R = .99; A.hitPlayer(c, mon, p2); const dMe = p2.maxhp - c.hp;
  c.arts.st = {}; c.hp = p2.maxhp; c.state = 'hunt'; A.hitPlayer(c, mon, p2); const dMe0 = p2.maxhp - c.hp; R = .5;
  t('援護也罩你', dMe < dMe0 && dMe > 0 && Math.abs(dMe / dMe0 - .8) < .05, [dMe, dMe0]); }
// 6b. 你掉到 78% 以下：奶媽就該補（以前要到 60%）
{ const [c, p] = mk(['f1', 'h1']); const h = who(c, 'h1'); c.hp = p.maxhp * .7; h.atb = 1; c.log = []; P.tick(c, p);
  t('你 70%：奶媽會補', has(c, '治癒之光') && c.hp > p.maxhp * .7, last(c)); }
// 7. Lv.1 法師：只攻擊
{ const [c, p] = mk(['f1', 'm0']); const m = who(c, 'm0'); c.hp = p.maxhp * .3; m.atb = 1; P.tick(c, p);
  t('Lv.1 法師：不會結界和援護', !has(c, '結界') && !has(c, '援護'), last(c)); }
console.log(`partysup: ${ok} 通過，${bad} 失敗`); if (bad) process.exit(1);
