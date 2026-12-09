'use strict';
// 怪物手冊：打倒 5 隻以上（或學了偵查）才寫出特性、弱點、抗性
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_book_tmp';
const E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), AD = require(ROOT + '/src/artsdata');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('bk', 'bk', 'sword'); c.loc = { town: true };
const B = () => Object.fromEntries(E.view(c).book.map((b) => [b.n, b]));
const lz = D.MON.lizman.n, gb = D.MON.goblin.n, dr = D.MON.dragon.n;
t('沒打過：沒有特性', !B()[lz].tags);
c.book = { lizman: 4, goblin: 9, dragon: 5 };
t('打 4 隻：還不知道', !B()[lz].tags);
t('打 5 隻：寫出硬甲、再生', JSON.stringify(B()[dr].tags) === JSON.stringify([AD.TAGS.armored.n]), JSON.stringify(B()[dr]));
t('幼龍弱冰、抗火', B()[dr].weak.join() === AD.ELEM.ice && B()[dr].res.join() === AD.ELEM.fire, JSON.stringify(B()[dr]));
t('哥布林沒有特性：空陣列', B()[gb].tags && !B()[gb].tags.length && !B()[gb].weak.length);
c.book.lizman = 5;
t('蜥蜴人：硬甲、再生、弱雷', B()[lz].tags.length === 2 && B()[lz].weak.join() === AD.ELEM.thunder, JSON.stringify(B()[lz]));
// 偵查：沒打夠也看得到
c.book = {}; c.arts = c.arts || {}; c.arts.sn = { ...(c.arts.sn || {}), r_scout: 1 };
t('學了偵查：沒打過也寫', B()[lz].tags && B()[lz].weak.length === 1);
// 出沒樓層：樓層主寫牠那一層，沒有固定樓層的是空陣列（畫面寫「不定」）
{ const bk = E.view(c).book, by = (k) => bk.find((b) => b.n === D.MON[k].n && (k !== 'mino' || b.fl.length === 0));
  for (const [f, L] of Object.entries(D.LORDS)) t(`樓層主 ${D.MON[L.k].n} 在 B${f}`, by(L.k) && by(L.k).fl.join() === f, by(L.k) && by(L.k).fl);
  t('異端兒沒有固定樓層', by('xenos').fl.length === 0);
  t('其他怪都有樓層', bk.filter((b) => !b.fl.length).length === 1 + 1, bk.filter((b) => !b.fl.length).map((b) => b.n)); }
console.log(`book: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
