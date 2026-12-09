'use strict';
// NPC 結伴（使用者 12-09）：越深越常結伴、同眷族／羈絆優先、獨行的人不結伴、同伴跟著隊長走、結伴比較安全
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_npcpals_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), Wm = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let s = 11; E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
Wm.ensure(); const W = Wm.W, P = Wm._pals;
const live = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos');
// 機率：越深越高；高傲打折；獨行為 0
const norm = live.find((n) => n.pers !== 'proud' && !P.isLone(n)), proud = live.find((n) => n.pers === 'proud' && !P.isLone(n));
t('越深越常結伴', P.palChance(norm, 2) < P.palChance(norm, 12) && P.palChance(norm, 12) < P.palChance(norm, 24), [2, 12, 24].map((f) => P.palChance(norm, f).toFixed(2)));
t('高傲的人比較少找伴', proud && P.palChance(proud, 20) < P.palChance(norm, 20) * .5);
const lones = live.filter((n) => P.isLone(n));
t('有少數獨行的人，而且高傲的佔多數', lones.length > 0 && lones.length < live.length * .3 && lones.filter((n) => n.pers === 'proud').length >= lones.length * .4, [lones.length, live.length]);
t('獨行的人不結伴', lones.every((n) => P.palChance(n, 30) === 0));
t('獨行是固定的（看 id，不耗亂數）', lones.every((n) => P.isLone(n)) && P.isLone(lones[0]) === P.isLone({ ...lones[0] }));
// 實際組隊：所有人先回到街上
const reset = () => { for (const n of W.npcs) if (n.st !== 'dead') { n.st = 'town'; n.grp = null; n.trap = false; } };
reset();
const lead = live.find((n) => !P.isLone(n) && n.lv >= 3 && n.pers !== 'proud' && live.filter((m) => m.fam === n.fam).length >= 3);
let got = [], tries = 0;
while (!got.length && tries++ < 50) { reset(); lead.st = 'dun'; lead.f = 15; lead.left = 5; got = P.formGroup(lead); }
t('深層出發時找到同伴', got.length >= 1, tries);
t('同伴跟隊長同一層、同時收工', got.every((m) => m.st === 'dun' && m.f === lead.f && m.left === lead.left && m.grp === lead.id));
t('看得到彼此是同伴', P.palsOf(lead).length === got.length && P.palsOf(got[0]).includes(lead));
t('一起下去會累積羈絆', got.every((m) => P.bondOf(lead, m) >= 1));
t('名冊寫著跟誰結伴', /結伴/.test(P.palTag(lead)), P.palTag(lead));
// 同眷族比較常一起：統計 200 次
reset(); let same = 0, tot = 0;
for (let i = 0; i < 200; i++) { reset(); lead.st = 'dun'; lead.f = 15; lead.left = 5; for (const m of P.formGroup(lead)) { tot++; if (m.fam === lead.fam) same++; } }
const famShare = live.filter((m) => m.fam === lead.fam).length / live.length;
t('同眷族的人遠比隨便找更常一起', tot > 0 && same / tot > famShare * 2, [(same / tot).toFixed(2), famShare.toFixed(2)]);
// 羈絆：反覆一起下去的人更容易再碰在一起
{ const fav = W.npcs.filter((m) => m !== lead && m.st !== 'dead').map((m) => [m, P.bondOf(lead, m)]).sort((a, b) => b[1] - a[1])[0];
  t('常一起下去的人羈絆最高', fav[1] >= 5, fav[1]); }
// 跟著隊長移動、隊長回去隊員也收工
reset(); lead.st = 'dun'; lead.f = 15; lead.left = 5; got = []; while (!got.length) { reset(); lead.st = 'dun'; lead.f = 15; lead.left = 5; got = P.formGroup(lead); }
lead.f = 16; lead.left = 3; P.palSync();
t('隊長往下走，同伴跟上', got.every((m) => m.f === 16 && m.left === 3));
lead.st = 'town'; P.palSync();
t('隊長回地面，同伴也準備收工', got.every((m) => !m.grp && m.left <= 1) && !lead.grp);
// 世界跑 2 天：深層結伴比例比上層高
reset(); const B = { up: [0, 0], deep: [0, 0] };
for (let h = 0; h < 48; h++) { W.sec += Wm.HOUR; P.npcHour(); for (const n of W.npcs) if (n.st === 'dun') { const b = n.f >= 13 ? 'deep' : n.f <= 6 ? 'up' : null; if (b) { B[b][0]++; if (n.grp) B[b][1]++; } } }
const up = B.up[1] / Math.max(1, B.up[0]), deep = B.deep[1] / Math.max(1, B.deep[0]);
t('世界裡：B13 以下結伴的比例明顯比 B1–6 高', deep > up + .15, [up.toFixed(2), deep.toFixed(2)]);
t('沒有落單的「隊伍」（一個人的 grp 會清掉）', (() => { const c = {}; for (const n of W.npcs) if (n.grp) c[n.grp] = (c[n.grp] || 0) + 1; return Object.values(c).every((x) => x >= 2); })());
console.log(`npcpals: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
