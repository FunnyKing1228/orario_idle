'use strict';
// 魔導書店（M1）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_grim_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), AR = require(ROOT + '/src/arts'), AD = require(ROOT + '/src/artsdata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info || ''); } };
const mk = (id) => { const c = E.newChar(id, id, 'sword'); c.log = []; c.loc = { town: true }; AR.init(c); return c; };
const cmd = (c, m) => H.first('command', c, m);
const A = mk('ga');
t('書架有初始', Array.isArray(A.arts.book));
A.money = 1e9;
t('Lv1 三格', AD.SPELL_SLOTS(1) === 3 && AD.SPELL_SLOTS(3) === 4 && AD.SPELL_SLOTS(4) === 5);
// 普通元素書：只會出元素
for (let i = 0; i < 40; i++) t('抽', cmd(A, { a: 'grimdraw', cat: 'elem', tier: 'plain' }) === null);
t('只有元素', A.arts.book.every((k) => ['fire', 'thunder', 'ice', 'wind'].includes(AD.SPELLS[k].el)), A.arts.book);
t('帶的不超過三格', A.arts.spells.length <= 3, A.arts.spells.length);
t('重複變熟練', Object.values(A.arts.mxp).some((x) => x > 0));
t('花了錢', A.money === 1e9 - 40 * 50000, A.money);
// 換魔法
const on = A.arts.spells[0], off = A.arts.book.find((k) => !A.arts.spells.includes(k));
if (A.arts.spells.length >= 3 && off) {
  t('滿了不能帶', typeof cmd(A, { a: 'spequip', k: off }) === 'string');
  t('收回書架', cmd(A, { a: 'forget', k: on }) === null && !A.arts.spells.includes(on) && A.arts.book.includes(on));
  t('帶上', cmd(A, { a: 'spequip', k: off }) === null && A.arts.spells.includes(off));
}
A.loc = { f: 3, zone: 'main' };
t('地城裡不能買', typeof cmd(A, { a: 'grimdraw', cat: 'all', tier: 'plain' }) === 'string');
t('地城裡不能換', typeof cmd(A, { a: 'spequip', k: on }) === 'string');
A.loc = { town: true };
// 古代保底
const B = mk('gb'); B.money = 1e10; let got3 = 0, maxGap = 0, gap = 0;
for (let i = 0; i < 200; i++) { const n0 = B.log.length; cmd(B, { a: 'grimdraw', cat: 'all', tier: 'ancient' }); const s = B.log.slice(n0).map((l) => l.s || l.t || JSON.stringify(l)).join(''); gap++; if (s.includes('【傳說】')) { got3++; maxGap = Math.max(maxGap, gap); gap = 0; } }
t('古代十本保底', maxGap <= 10 && got3 >= 20, `${got3} ${maxGap}`);
t('古代沒有普通', !B.log.some((l) => JSON.stringify(l).includes('【普通】')));
t('雜學打八折', (() => { const m0 = B.money; cmd(B, { a: 'grimdraw', cat: 'all', tier: 'plain' }); return m0 - B.money === 40000; })());
// 光之書：沒有傳說 → 往下找
const C = mk('gc'); C.money = 1e9; for (let i = 0; i < 15; i++) cmd(C, { a: 'grimdraw', cat: 'light', tier: 'ancient' });
t('光之書只出光', C.arts.book.every((k) => AD.SPELLS[k].el === 'light'), C.arts.book);
t('錢不夠', (() => { const D = mk('gd'); D.money = 10; return typeof cmd(D, { a: 'grimdraw', cat: 'elem', tier: 'plain' }) === 'string'; })());
// 怪掉的魔導書：已會 → 熟練
const v = H.merge ? null : null;
// 升級 → 欄位變多
const F = mk('gf'); F.money = 1e10; for (let i = 0; i < 60; i++) cmd(F, { a: 'grimdraw', cat: 'all', tier: 'fine' });
F.lv = 4; const off2 = F.arts.book.filter((k) => !F.arts.spells.includes(k));
t('Lv4 可以帶到五個', off2.length >= 2 && cmd(F, { a: 'spequip', k: off2[0] }) === null && cmd(F, { a: 'spequip', k: off2[1] }) === null && F.arts.spells.length === 5, F.arts.spells.length);
// 舊存檔：spells 轉書架
const G = E.newChar('gg', 'gg', 'sword'); G.log = []; G.arts = { spells: ['bolt', 'heal'] }; AR.init(G);
t('舊存檔', G.arts.book.includes('bolt') && G.arts.book.includes('heal') && G.arts.spells.length === 2, JSON.stringify(G.arts.book));
console.log(`grim: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
