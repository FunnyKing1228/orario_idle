// 流派樹擴充（agent S）的測試：node tests_style.js
const path = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(path + 'engine'), A = require(path + 'arts'), AD = require(path + 'artsdata'), D = require(path + 'data');
const P = require(path + 'party');
let R = 0.5; E.setRandom(() => R);
let ok = 0, bad = 0;
const t = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const FULLM = () => Object.fromEntries(Object.keys(require('../src/artsdata').NODE).map((k) => [k, 1e9])); // 測試預設：節點熟練度全滿（V）
const mk = (w = 'sword') => { const c = E.newChar('s' + Math.random(), 'tester', w); c.log = []; E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.hunt = false; c.sess = { start: 0, secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; c.arts.nm = FULLM(); return c; };
const spawn = (c, k) => { E.spawn(c, k); return c.mons[c.mons.length - 1]; };
const last = (c, n = 4) => c.log.slice(-n).map((l) => l.s).join(' / ');
const learn = (c, ...ks) => ks.map((k) => E.learnTalent(c, k));
const SN = (c, ...ks) => { c.arts.sn = Object.fromEntries(ks.map((k) => [k, 1])); };

// ---------- 資料完整 ----------
{ const bad = [];
  for (const [k, N] of Object.entries(AD.NODE)) {
    for (const r of N.req || []) if (!AD.NODE[r]) bad.push(k + '→' + r);
    if (N.s !== 'combo' && !(N.t >= 1 && N.t <= 5)) bad.push(k + ' tier');
    if (N.s !== 'combo' && !['a', 'b', 'c'].includes(N.col)) bad.push(k + ' col');
    if (!N.k || !N.d || !N.n) bad.push(k + ' text');
  }
  for (const [s, S] of Object.entries(AD.STYLES)) { const n = Object.keys(S.nodes).length, br = (S.brs || []).length; if (n !== 13 * (1 + br)) bad.push(s + ' 有 ' + n + ' 個'); } // S2：本流 13＋每條分支 13
  for (const x of Object.values(AD.COMBOS)) if (!(x.ss.length >= 2) || !x.ss.every((s) => AD.STYLES[s]) || new Set(x.ss).size !== x.ss.length) bad.push('combo ' + x.n);
  t('組合技：15 個雙流派（每一對都有）＋4 個三流派', Object.values(AD.COMBOS).filter((x) => !x.bn).filter((x) => x.ss.length === 2).length === 15 && new Set(Object.values(AD.COMBOS).filter((x) => !x.bn).filter((x) => x.ss.length === 2).map((x) => [...x.ss].sort().join())).size === 15 && Object.values(AD.COMBOS).filter((x) => !x.bn).filter((x) => x.ss.length === 3).length === 4);
  t('資料：每個流派 13 個節點、前置都存在、組合指向不同流派', !bad.length, bad.join(','));
  t('舊的 54 個節點 key 都還在', ['g_block', 'g_wall', 'g_brace', 'g_bash', 'g_auto', 'g_vigor', 'g_stagger', 'g_grudge', 'g_last', 'a_slip', 'a_ambush', 'a_rend', 'a_exec', 'a_shadow', 'a_venom', 'a_chain', 'a_mark', 'a_vanish', 'b_thick', 'b_cleave', 'b_frenzy', 'b_rage', 'b_lust', 'b_roar', 'b_undying', 'b_storm', 'b_numb', 's_infuse', 's_quick', 's_flow', 's_edge', 's_ward', 's_echo', 's_double', 's_rune', 's_burn', 'c_focus', 'c_well', 'c_short', 'c_parallel', 'c_crit', 'c_amp', 'c_over', 'c_chain', 'c_ward', 'r_scout', 'r_trap', 'r_herb', 'r_kite', 'r_eye', 'r_pin', 'r_tempo', 'r_prey', 'r_hunt'].every((k) => AD.NODE[k])); }

// ---------- 學習規則 ----------
{ const c = mk('sword'); c.tp = 30;
  t('T2 要 2 點', E.learnTalent(c, 'g_bash') !== null);
  learn(c, 'g_wall', 'g_brace');
  t('T2 要前置：盾牌猛擊要先學盾反', /盾反/.test(E.learnTalent(c, 'g_bash') || ''));
  t('T2 前置任一個就可以（鐵壁之軀：不動如山或硬撐）', E.learnTalent(c, 'g_vigor') === null);
  t('二選一：學了鐵壁之軀就不能學掩護', /只能選一個/.test(E.learnTalent(c, 'g_cover') || ''));
  learn(c, 'g_auto');
  t('T3 要 Lv.2', /Lv\.2/.test(E.learnTalent(c, 'g_stagger') || ''), E.learnTalent(c, 'g_stagger'));
  c.lv = 2; learn(c, 'g_stagger', 'g_last');
  t('關鍵節點要 Lv.3', /Lv\.3/.test(E.learnTalent(c, 'g_ks_fort') || ''));
  c.lv = 3; t('Lv.3、6 點後可以學關鍵節點', E.learnTalent(c, 'g_ks_fort') === null);
  t('關鍵節點二選一', E.learnTalent(c, 'g_ks_venge') !== null);
  learn(c, 'g_block');
  t('頂點要 Lv.4', /Lv\.4/.test(E.learnTalent(c, 'g_cap') || ''), E.learnTalent(c, 'g_cap'));
  c.lv = 4; t('Lv.4、8 點 → 頂點', E.learnTalent(c, 'g_cap') === null);
  t('組合：另一個流派不到 3 點不行', /各投入 3 點/.test(E.learnTalent(c, 'x_gb') || ''));
  learn(c, 'b_thick', 'b_cleave', 'b_frenzy');
  t('組合：兩邊各 3 點 → 可以學', E.learnTalent(c, 'x_gb') === null);
  t('組合不算進流派點數', A.has(c, 'x_gb') && Object.keys(c.arts.sn).filter((k) => k.startsWith('b_')).length === 3);
  t('party.meK 照盾衛節點數算（組合不算）', Math.abs(P.meK(c) - (1 + .25 * 9)) < 1e-9, P.meK(c));
  t('三流派組合：第三個流派不到 3 點不行', /各投入 3 點/.test(E.learnTalent(c, 't_gbc') || ''));
  learn(c, 'c_focus', 'c_short', 'c_well');
  t('三流派組合：三邊各 3 點、Lv.3 → 可以學', E.learnTalent(c, 't_gbc') === null);
  { const d = mk('sword'); d.tp = 30; d.lv = 1; learn(d, 'g_wall', 'g_brace', 'g_vigor', 'b_thick', 'b_cleave', 'b_frenzy');
    t('組合技要 Lv.2', /Lv\.2/.test(E.learnTalent(d, 'x_gb') || '')); d.lv = 2; t('Lv.2 → 組合技可以學', E.learnTalent(d, 'x_gb') === null); }
  c.money = 99999; c.loc = { town: true };
  t('重置：全部退回', E.command(c, { a: 'styreset' }) === null && !Object.keys(c.arts.sn).length); }

// ---------- 舊存檔遷移 ----------
{ const c = mk('heavy'); c.tp = 9; c.lv = 2;
  // 舊版：b_storm 是第 3 層、只要求狂戰士 5 點；新版要先學怒吼或衝鋒
  c.arts.sn = { b_thick: 1, b_frenzy: 1, b_cleave: 1, b_rage: 1, b_lust: 1, b_storm: 1, b_numb: 1, zz_gone: 1 };
  const s = JSON.parse(JSON.stringify(c)); s.log = []; E.migrate(s);
  t('遷移：前置不成立的退回、不存在的刪掉、其他保留', !s.arts.sn.b_storm && !s.arts.sn.zz_gone && s.arts.sn.b_numb && s.arts.sn.b_rage && Object.keys(s.arts.sn).length === 6, Object.keys(s.arts.sn).join(','));
  t('遷移：紀錄裡說明退回了哪些', s.log.filter((l) => l.s.includes('暴風')).length === 1, s.log.map((l) => l.s).join('|'));
  E.migrate(s); E.migrate(s);
  t('遷移可以重複呼叫（不重複退、不重複寫紀錄）', Object.keys(s.arts.sn).length === 6 && s.log.filter((l) => l.s.includes('流派樹改版')).length === 1);
  // 舊 sim 的盾衛順序整組都還成立
  const g = mk('sword'); g.tp = 9; g.lv = 2; g.arts.sn = Object.fromEntries(['g_block', 'g_brace', 'g_auto', 'g_vigor', 'g_wall', 'g_last', 'g_grudge', 'g_bash', 'g_stagger'].map((k) => [k, 1]));
  const g2 = JSON.parse(JSON.stringify(g)); g2.log = []; E.migrate(g2);
  t('遷移：舊的盾衛 9 點全部保留', Object.keys(g2.arts.sn).length === 9 && !g2.log.some((l) => l.s.includes('流派樹改版')));
  // 壞掉的：兩個二選一都在
  const x = mk('dagger'); x.arts.sn = { a_rend: 1, a_ambush: 1, a_exec: 1, a_feint: 1 }; const x2 = JSON.parse(JSON.stringify(x)); x2.log = []; E.migrate(x2);
  t('遷移：二選一兩個都在 → 留一個', !!x2.arts.sn.a_exec !== !!x2.arts.sn.a_feint, Object.keys(x2.arts.sn).join(','));
  // 等級門檻：Lv1 的存檔拿著第 3 層以上的節點 → 退回；熟練度留著
  const y = mk('sword'); y.tp = 20; y.lv = 1; y.arts.nm = { g_stagger: 55 };
  y.arts.sn = Object.fromEntries(['g_wall', 'g_brace', 'g_vigor', 'g_auto', 'g_stagger', 'g_last', 'g_ks_fort'].map((k) => [k, 1]));
  const y2 = JSON.parse(JSON.stringify(y)); y2.log = []; E.migrate(y2);
  t('遷移：Lv.1 拿著第 3 層、關鍵節點 → 退回', Object.keys(y2.arts.sn).sort().join() === 'g_auto,g_brace,g_vigor,g_wall' && y2.log.filter((l) => l.s.includes('流派樹改版')).length === 1, Object.keys(y2.arts.sn).join());
  t('遷移：熟練度留著', y2.arts.nm.g_stagger === 55);
  E.migrate(y2); t('遷移：等級門檻退回也只退一次', Object.keys(y2.arts.sn).length === 4 && y2.log.filter((l) => l.s.includes('流派樹改版')).length === 1); }

// ---------- 機制 ----------
const p0 = (c) => E.stats(c);
// 要塞：不閃，迴避變格擋
{ const c = mk('sword'); SN(c, 'g_ks_fort'); const m = spawn(c, 'goblin'); m.atk = 50; m.spd = 0; m.dex = 0;
  R = 0.03; const hp0 = c.hp; E.monAct(c, m);
  t('要塞：本來會閃開的一下，變成格擋（受傷 ×0.15）', c.hp < hp0 && c.log.some((l) => l.s.includes('用盾擋下')), last(c, 2)); }
// 死之舞：閃避加行動條
{ const c = mk('dagger'); SN(c, 'a_ks_dance'); const m = spawn(c, 'goblin'); c.atb = 0; R = 0.01; E.monAct(c, m);
  t('死之舞：閃避後行動條 +15%', c.atb >= .15 - 1e-9, c.atb); }
// 無影：殺了隱身，怪打不到，下一擊 ×1.8 暴擊
{ const c = mk('dagger'); SN(c, 'a_cap'); R = 0.5; const m = spawn(c, 'goblin'); m.hp = 1; m.dex = 0; E.strike(c, p0(c), m, 1, '測試');
  t('無影：打倒怪物後隱身', A.has(c, 'a_cap') && c.arts.st.hide && c.arts.st.hide.t === 3);
  const m2 = spawn(c, 'orc'); m2.hp = m2.maxhp = 9999; const hp0 = c.hp; E.monAct(c, m2);
  t('隱身中怪物打不到', c.hp === hp0, last(c, 1));
  E.strike(c, p0(c), m2, 1, '測試'); t('隱身的下一擊暴擊、隱身解除', /暴擊/.test(last(c, 1)) && !c.arts.st.hide, last(c, 1)); }
// 虛招：還沒出手的怪必定暴擊
{ const c = mk('dagger'); SN(c, 'a_feint'); R = 0.9; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.dex = 0; E.strike(c, p0(c), m, 1, '測試');
  const a1 = /暴擊/.test(last(c, 1)); E.monAct(c, m); E.strike(c, p0(c), m, 1, '測試');
  t('虛招：第一下必暴、怪出手後就沒有', a1 && !/暴擊/.test(last(c, 1)), last(c, 3)); }
// 毒師：5 層流血
{ const c = mk('dagger'); SN(c, 'a_ks_toxin'); const m = spawn(c, 'orc'); for (let i = 0; i < 7; i++) A.applyM(c, p0(c), m, 'bleed', 6);
  t('毒師：流血疊到 5 層', m.st.bleed.n === 5); }
// 復仇：累積傷害、武技打出去
{ const c = mk('sword'); SN(c, 'g_ks_venge'); c.arts.mastery.sword = 200; R = 0.9; const m = spawn(c, 'orc'); m.hp = m.maxhp = 99999; m.atk = 8; m.def = 0;
  E.monAct(c, m); const v = c.arts.venge; t('復仇：被打會累積', v > 0, v);
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'art:s_iron' }] }); R = 0.5; E.playerAct(c);
  t('復仇：武技把累積的打出去', c.arts.venge === 0 && /復仇 \+/.test(c.log.slice(-3).map((l) => l.s).join()), last(c, 2)); }
// 不落：姿態中被蓄力打 → −80% 反擊＋暈
{ const c = mk('sword'); SN(c, 'g_cap'); R = 0.9; const m = spawn(c, 'lizard'); m.hp = m.maxhp = 9999; m.atk = 30; c.arts.st.guard = { t: 3 }; m.ch = { ...D.MON.lizard.tele };
  E.monAct(c, m); t('不落：彈反蓄力並暈牠', /彈開/.test(c.log.map((l) => l.s).join()) && m.st.stun, last(c, 3)); }
// 掩護：替殘血隊友挨打
{ const c = mk('sword'); SN(c, 'g_cover'); P.setRoster(() => [{ id: 'q1', n: '槍妹', lv: 1, fam: 'x', wt: 'spear', role: 'back', st: { str: 100, end: 100, dex: 100, agi: 50, mag: 0 } }]);
  c.loc = { town: true }; E.command(c, { a: 'p_set', ids: ['q1'] }); E.goDungeon(c, 1, 'main'); c.trip = null; c.loc = { f: 3, zone: 'main' }; c.state = 'hunt'; c.mons = [];
  const al = c.party.mem[0]; t('（隊友編進來）', !!al);
  if (al) { al.hp = al.s.maxhp * .3; const m = spawn(c, 'orc'); m.ag = { _c: c.id, me: 0, q1: 9999 }; m.taunt = 9; const ah = al.hp, hp0 = c.hp; R = 0.9; E.monAct(c, m);
    t('掩護：怪物要打殘血隊友 → 你替他挨', al.hp === ah && c.hp < hp0, last(c, 2)); }
  P.setRoster(() => []); c.party.mem = []; }
// 箭雨：普攻打全體
{ const c = mk('spear'); SN(c, 'r_ks_volley'); R = 0.5; for (let i = 0; i < 3; i++) { const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.dex = 0; }
  const hp = c.mons.map((m) => m.hp); E.command(c, { a: 'gam', list: [{ c: 'always', a: 'attack' }] }); E.playerAct(c);
  t('箭雨：普攻打到全部的怪', c.mons.every((m, i) => m.hp < hp[i]), last(c, 3)); }
// 狙擊：普攻打斷蓄力、行動條慢
{ const c = mk('spear'); SN(c, 'r_ks_snipe'); R = 0.95; const m = spawn(c, 'lizard'); m.hp = m.maxhp = 9999; m.dex = 9999; m.ch = { ...D.MON.lizard.tele };
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'attack' }] }); E.playerAct(c);
  t('狙擊：必中、普攻打斷蓄力', !m.ch && m.hp < 9999, last(c, 3)); t('狙擊：行動條 ×0.8', Math.abs(A.speedK(c) - .8) < 1e-9); }
// 魔劍：普攻變魔法，無視硬甲，照樣長力量
{ const c = mk('sword'); R = 0.5; const m = spawn(c, 'armored'); m.hp = m.maxhp = 99999; m.def = 0;
  c.st.mag = 300; const d0 = E.strike(c, p0(c), m, 1, '測試', false, { basic: 1 });
  SN(c, 's_ks_magic'); const s0 = c.pend.str; const d1 = E.strike(c, p0(c), m, 1, '測試', false, { basic: 1 });
  t('魔劍：普攻用魔法攻擊算、不吃硬甲', d1 !== d0 && !/（硬甲）/.test(last(c, 1)), `${d0} → ${d1} / ${last(c, 1)}`);
  t('魔劍：普攻照樣長力量', c.pend.str > s0); }
// 無盡詠唱：不花精神力、改冷卻
{ const c = mk('sword'); SN(c, 'c_ks_free'); c.arts.spells = ['spark']; c.arts.mp = 0; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:spark' }] }); E.playerAct(c);
  t('無盡詠唱：精神力 0 也能放，放完進冷卻、不 Mind Down', c.arts.cd.spark >= 4 && c.arts.md === 0 && c.arts.mp === 0 && /火花/.test(c.log.map((l) => l.s).join()), last(c, 2)); }
// 魔力傾注
{ const c = mk('sword'); SN(c, 'c_ks_flood'); c.st.mag = 200; c.arts.spells = ['spark']; const p = p0(c); c.arts.mp = p.maxmp; E.command(c, { a: 'mpres', v: 30 }); R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 99999;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:spark' }] }); E.playerAct(c);
  t('魔力傾注：灌到剩保留量', c.arts.mp >= p.maxmp * .3 - 1 && c.arts.mp < p.maxmp * .65 + 1 && /灌進/.test(c.log.map((l) => l.s).join()), `${c.arts.mp}/${p.maxmp} ${last(c, 2)}`); }
// 超短文：2 秒內的詠唱瞬發
{ const c = mk('sword'); SN(c, 'c_ultra', 'c_short'); c.arts.spells = ['lance']; c.arts.mp = 50; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:lance' }] }); E.playerAct(c);
  t('超短文＋縮詠：焰槍（2.5×0.75 秒）瞬發', !c.arts.chant && m.hp < 9999, last(c, 2)); }
// 戰吟：詠唱中普攻推進詠唱
{ const c = mk('sword'); SN(c, 's_ks_chant'); c.arts.spells = ['lance']; c.arts.mp = 50; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.dex = 0;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:lance' }, { c: 'always', a: 'attack' }] }); E.playerAct(c);
  t('戰吟：詠唱中還能出手', !!c.arts.chant && A.canAct(c));
  const t0 = c.arts.chant.t; E.playerAct(c); t('戰吟：普攻讓詠唱 −1 秒', c.arts.chant && Math.abs(c.arts.chant.t - (t0 - 1)) < 1e-9);
  A.fightTick(c,p0(c)); E.playerAct(c); A.fightTick(c,p0(c)); E.playerAct(c);
  t('戰吟：砍夠了、對手也有打斷時間才放出來', !c.arts.chant && /焰槍/.test(c.log.map((l) => l.s).join()), last(c, 2)); }
// 殘響法陣
{ const c = mk('sword'); SN(c, 'c_cap'); c.arts.spells = ['lance']; c.arts.mp = 50; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.atb = -99;
  A.cast(c, p0(c), 'lance', m); const h = m.hp; E.tickChar(c, 0); t('殘響法陣：放完留下法陣，每秒扣血', c.arts.st.circle && m.hp < h, `${h} → ${m.hp}`); }
// 先讀：怪物開始蓄力就自動打斷
{ const c = mk('spear'); SN(c, 'r_cap'); R = 0.9; const m = spawn(c, 'lizard'); m.hp = m.maxhp = 9999; m.atb = 0; m.acts = D.MON.lizard.tele.every - 1;
  E.monAct(c, m); t('（蜥蜴開始蓄力）', !!m.ch); E.tickChar(c, 0);
  t('先讀：下一個 tick 自動打斷、進冷卻', !m.ch && c.arts.cd._read > 0, last(c, 3)); }
// 連環陷阱＋伏擊＋元素陷阱
{ const c = mk('dagger'); SN(c, 'r_snare', 'x_ar', 'x_sr'); c.arts.spells = ['spark']; c.atb = 0; R = 0.5; const m = spawn(c, 'goblin');
  t('連環陷阱：每隻都踩到、緩速（不暈）', m.st.slow && !m.st.stun);
  t('伏擊：踩到陷阱 → 行動條滿、下一擊必暴', c.atb >= 1 && c.arts.nc === 1);
  t('元素陷阱：追加魔法傷害', /陷阱裡的火之力/.test(c.log.map((l) => l.s).join()) || !c.mons.includes(m), last(c, 3)); }
// 狂戰之盾
{ const c = mk('sword'); SN(c, 'x_gb'); const m = spawn(c, 'orc'); E.command(c, { a: 'gam', list: [{ c: 'always', a: 'guard' }] }); E.playerAct(c);
  t('狂戰之盾：防禦姿態＋怒吼 2 次 ×1.4', c.arts.st.guard && c.arts.st.roar && c.arts.st.roar.n === 2 && Math.abs(c.arts.st.roar.k - 1.4) < 1e-9);
  t('組合技：觸發時寫「◆ 組合技・」（combo 類別）、計次', c.log.some((l) => l.c === 'combo' && l.s.includes('◆ 組合技・狂戰之盾')) && c.arts.cc.x_gb === 1 && E.view(c).ax.cc.x_gb === 1); }
// 聖壁
{ const c = mk('sword'); SN(c, 'x_cg'); c.arts.spells = ['lance']; c.arts.mp = 50; const m = spawn(c, 'orc'); m.hp = 9999;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:lance' }] }); E.playerAct(c);
  t('聖壁：詠唱時自動防禦姿態、詠唱不變慢', c.arts.chant && c.arts.st.guard && Math.abs(c.arts.chant.t - 2.5) < 1e-9); }
// 狂化：撤退無效、喝藥要 25% 以下
{ const c = mk('heavy'); SN(c, 'b_ks_mad'); const p = p0(c); c.hp = p.maxhp * .4; c.potions = 3;
  t('狂化：HP 40% 不能撤退、不喝藥', !A.usable(c, p, 'flee') && !A.usable(c, p, 'potion'));
  c.hp = p.maxhp * .2; t('狂化：HP 20% 會喝藥', A.usable(c, p, 'potion'));
  t('狂化：行動條 ×1.3', Math.abs(A.speedK(c) - 1.3) < 1e-9);
  const v = E.view(c); t('狂化顯示在狀態列', v.ax.st.some((s) => s.k === 'mad')); }
// 血之渴望：吸血、不能防禦
{ const c = mk('heavy'); SN(c, 'b_ks_thirst'); const p = p0(c); c.hp = 10; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.dex = 0;
  const d = E.strike(c, p, m, 1, '測試'); t('血之渴望：傷害的 8% 回血', Math.abs(c.hp - 10 - d * .08) < 1e-6, `${d} ${c.hp}`);
  t('血之渴望：不能擺防禦姿態', !A.usable(c, p, 'guard')); }
// 修羅：殘血時普攻多一下
{ const c = mk('heavy'); SN(c, 'b_cap'); const p = p0(c); c.hp = p.maxhp * .2; c.tactic.potAt = 0; R = 0.5; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.dex = 0;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'attack' }] }); E.playerAct(c);
  t('修羅：HP 30% 以下普攻後多補一刀', /補一刀/.test(last(c, 2)), last(c, 3)); }
// 屬性看破＋元素共鳴
{ const c = mk('sword'); SN(c, 's_arc', 's_cap'); c.arts.spells = ['spark', 'bolt']; R = 0.5; const m = spawn(c, 'armored'); m.hp = m.maxhp = 99999; m.dex = 0;
  c.arts.st.infuse = { t: 30, v: 'fire', n: 5 }; E.strike(c, p0(c), m, 1, '測試', false, { basic: 1 });
  const L = c.log.slice(-3).map((l) => l.s).join(' / ');
  t('屬性看破：附魔換成目標弱的雷', /雷・弱點/.test(L), L);
  t('元素共鳴：打中弱點追擊、不扣附魔次數', /共鳴/.test(L) && c.arts.st.infuse.n === 5, L); }
// 魔力格擋：格擋後下一個魔法瞬發
{ const c = mk('sword'); SN(c, 'x_gs'); c.arts.spells = ['lance']; c.eq.shield = E.fromGear('buckler'); c.arts.st.stance = { t: 5 }; const m = spawn(c, 'orc'); m.hp = 9999; R = 0.9; E.monAct(c, m);
  t('魔力格擋：架式擋下 → 瞬發', c.arts.st.qcast);
  c.arts.spells = ['lance']; c.arts.mp = 50; E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:lance' }] }); R = 0.5; E.playerAct(c);
  t('魔力格擋：焰槍不用詠唱', !c.arts.chant && !c.arts.st.qcast, last(c, 2)); }
// 存檔來回：新欄位沒壞
{ const c = mk('sword'); c.tp = 20; c.lv = 4; learn(c, 'g_wall', 'g_brace', 'g_vigor', 'g_auto', 'g_stagger', 'g_last', 'g_ks_venge', 'g_block', 'g_cap');
  const s = JSON.parse(JSON.stringify(c)); s.log = []; E.migrate(s);
  t('存檔來回：9 點都在、沒有被退', Object.keys(s.arts.sn).length === 9 && !s.log.length, Object.keys(s.arts.sn).join()); }

// ---------- 熟練度 ----------
{ const c = mk('dagger'); SN(c, 'a_shadow'); c.arts.nm = {}; const N = AD.NODE.a_shadow;
  const ev0 = (() => { const x = mk('dagger'); x.arts.sn = {}; return E.stats(x).ev; })();
  t('熟練度 I：效果 40%', Math.abs(E.stats(c).ev - ev0 - .06 * .4) < 1e-9, E.stats(c).ev - ev0);
  t('熟練度 I 的說明文字用 40% 的數字', /迴避 \+2\.4%/.test(AD.fmtD(N.d, .4)), AD.fmtD(N.d, .4));
  c.arts.nm.a_shadow = N.mx * AD.RANK_AT[1] - 1;
  // 觸發一次閃避 → 升到 II
  const m = spawn(c, 'goblin'); m.spd = 0; m.dex = 0; R = 0.001; E.monAct(c, m);
  t('熟練度：觸發累積、升階寫紀錄', c.log.some((l) => /影步|殘影|閃/.test(l.s) && /越用越順手/.test(l.s)), last(c, 3));
  t('熟練度 II：效果 55%', Math.abs(E.stats(c).ev - ev0 - .06 * .55) < 1e-9);
  const v = E.view(c).ax; t('介面資料：nr 階級、nx 經驗', v.nr.a_shadow === 1 && v.nx.a_shadow >= N.mx * AD.RANK_AT[1]);
  c.money = 99999; c.loc = { town: true }; E.command(c, { a: 'styreset' });
  t('重置流派：熟練度留著', c.arts.nm.a_shadow >= N.mx * AD.RANK_AT[1] && !Object.keys(c.arts.sn).length);
  t('目錄有 Lv 門檻、熟練度表', (() => { E.command(c, { a: 'artscat' }); const cat = E.view(c).artsCat; return cat && cat.lv.g_cap === 4 && cat.lv.x_gb === 2 && cat.lv.t_gbc === 3 && cat.rankK.length === 5 && cat.mx.a_shadow > 0; })()); }
// 升級：列出解鎖的節點
{ const c = mk('sword'); c.tp = 9; learn(c, 'g_wall', 'g_brace'); c.lv = 2; require('../src/hooks').run('levelUp', c);
  t('升級：「新的流派節點解鎖了」列出有投點流派的節點', c.log.some((l) => /新的流派節點解鎖了：.*最後防線/.test(l.s)), last(c, 1)); }
// 影盾：格擋 → 背刺必暴
{ const c = mk('sword'); SN(c, 'x_ga'); c.eq.shield = E.fromGear('buckler'); const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.spd = 999; m.dex = 0;
  const p = p0(c); R = 0.5; A.hitPlayer(c, m, Object.assign({}, p, { block: 1 }), null);
  t('影盾：格擋 → 閃到背後刺一刀（必暴）', /背後刺進去.*暴擊/.test(c.log.map((l) => l.s).join('|')) && c.arts.cc.x_ga === 1, last(c, 3)); }
// 無聲詠唱：閃避後下一個魔法瞬發、必暴
{ const c = mk('dagger'); SN(c, 'x_ac'); c.arts.spells = ['lance']; c.arts.mp = 50; const m = spawn(c, 'orc'); m.hp = m.maxhp = 9999; m.spd = 0; m.dex = 0;
  R = 0.001; E.monAct(c, m); t('無聲詠唱：閃避 → 準備好', c.arts.st.silent);
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:lance' }] }); R = 0.5; E.playerAct(c);
  t('無聲詠唱：焰槍瞬發、必暴', !c.arts.chant && /焰槍.*暴擊/.test(last(c, 2)) && c.arts.cc.x_ac === 1, last(c, 3)); }
// 雙重詠唱：施放屬性魔法 → 下一次普攻追擊；普攻 3 次 → 下一個魔法不花精神力
{ const c = mk('sword'); SN(c, 'x_sc'); c.arts.spells = ['spark']; c.arts.mp = 50; const m = spawn(c, 'orc'); m.hp = m.maxhp = 99999; m.dex = 0; R = 0.5;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:spark' }] }); E.playerAct(c);
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'attack' }] }); E.playerAct(c);
  t('雙重詠唱：魔法後的普攻帶同屬性追擊', /火追擊/.test(last(c, 3)), last(c, 3));
  E.playerAct(c); E.playerAct(c); const mp = c.arts.mp;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'spell:spark' }] }); E.playerAct(c);
  t('雙重詠唱：普攻 3 次 → 下一個魔法不花精神力', c.arts.mp >= mp, `${mp} → ${c.arts.mp}`); }
// 爆炎刃：殘血時附魔普攻炸開
{ const c = mk('heavy'); SN(c, 'x_bs'); const p = p0(c); c.hp = p.maxhp * .3; const m = spawn(c, 'orc'); const m2 = spawn(c, 'orc'); m.hp = m.maxhp = m2.hp = m2.maxhp = 9999; m.dex = m2.dex = 0; R = 0.5;
  c.arts.st.infuse = { t: 30, v: 'fire', n: 3 }; E.strike(c, p, m, 1, '測試', false, { basic: 1 });
  t('爆炎刃：HP 50% 以下附魔普攻 → 波及其他怪', m2.hp < 9999 && c.arts.cc.x_bs === 1, last(c, 3)); }
// 困獸：打踩過陷阱的怪 +30%
{ const c = mk('heavy'); const p = p0(c); const m = spawn(c, 'orc'); m.hp = m.maxhp = 99999; m.dex = 0; m.def = 0; R = 0.5;
  const d0 = E.strike(c, p, m, 20, '測試', false, { basic: 1 }); SN(c, 'x_br'); m.trapped = 1; const d1 = E.strike(c, p, m, 20, '測試', false, { basic: 1 });
  t('困獸：打踩過陷阱的怪 +30%', Math.abs(d1 / d0 - 1.3) < .05 && c.arts.cc.x_br === 1, `${d0} ${d1}`); }
// 不滅聖戰：HP 歸零 → 聖戰（無敵、瞬發），每趟一次
{ const c = mk('sword'); SN(c, 't_gbc'); const p = p0(c); const m = spawn(c, 'orc'); m.atk = 9999; m.dex = 0; m.spd = 0; R = 0.9; E.monAct(c, m);
  t('不滅聖戰：致命一擊 → 1 HP、聖戰', c.hp >= 1 && c.arts.st.holy && c.arts.cc.t_gbc === 1, last(c, 3));
  const h = c.hp; E.monAct(c, m); t('不滅聖戰：聖戰中無敵', c.hp === h);
  for (let i = 0; i < 12; i++) A.fightTick(c, p);
  t('不滅聖戰：結束回 30% HP', !c.arts.st.holy && c.hp >= p.maxhp * .3 - 1e-6, c.hp);
  c.hp = 1; E.monAct(c, m); t('不滅聖戰：同一趟只有一次', c.arts.cc.t_gbc === 1 && !c.arts.st.holy, `${c.hp} ${c.state} ${last(c, 3)}`); }
// 三重奏：陷阱＋弱點＋暴擊 → 處決
{ const c = mk('dagger'); SN(c, 't_arb'); const p = p0(c); const m = spawn(c, 'frog'); m.hp = m.maxhp = 99999; m.dex = 0; m.trapped = 1; R = 0.001;
  E.strike(c, p, m, 1, '測試', false, { mag: 1, el: 'ice', autoCrit: 1 });
  t('三重奏：瞬發處決對滿血目標只能重創', m.hp > 0 && c.arts.cc.t_arb === 1, last(c, 3));
  E.strike(c, p, m, 1, '測試', false, { mag: 1, el: 'ice', autoCrit: 1 });
  t('三重奏：下一次出手仍能處決受傷目標', m.hp <= 0 && c.arts.cc.t_arb === 2, last(c, 3)); }
// 要塞術陣：防禦姿態 → 術陣、怪物緩速
{ const c = mk('sword'); SN(c, 't_grc'); const p = p0(c); const m = spawn(c, 'orc'); m.hp = 9999;
  E.command(c, { a: 'gam', list: [{ c: 'always', a: 'guard' }] }); E.playerAct(c); A.fightTick(c, p);
  t('要塞術陣：防禦姿態 → 術陣 6 秒、怪物緩速', c.arts.st.fortc && m.st.slow && c.arts.cc.t_grc === 1, last(c, 2)); }
// 修羅道：打倒怪 +1 層，被打中掉一半
{ const c = mk('heavy'); SN(c, 't_bab'); const p = p0(c);
  for (let i = 0; i < 4; i++) { const m = spawn(c, 'goblin'); m.hp = 1; m.dex = 0; R = 0.5; E.strike(c, p, m, 1, '測試', false, { basic: 1 }); }
  t('修羅道：打倒 4 隻 → 4 層、行動條 ×1.12', c.arts.st.shura && c.arts.st.shura.n === 4 && Math.abs(A.speedK(c) - 1.12) < 1e-9, JSON.stringify(c.arts.st.shura));
  const m = spawn(c, 'orc'); m.dex = 0; m.spd = 0; m.atk = 10; R = 0.9; E.monAct(c, m);
  t('修羅道：被打中層數掉一半', c.arts.st.shura && c.arts.st.shura.n === 2); }

console.log(`\n${ok} 通過，${bad} 失敗`);
process.exit(bad ? 1 : 0);
