process.env.DATA_DIR = __dirname + '/b5data'; require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const E = require('../src/engine'), H = require('../src/hooks'), I = require('../src/items');
let ok = 0, bad = 0; const t = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const c = E.newChar ? E.newChar('b5t', '測試', 'dagger') : null;
t('能建角色', !!c);
c.loc = { town: true }; c.maxFloor = 9; c.money = 1e6;
c._bt = Date.now();
const v = H.merge('view', c); t('精品櫃有 4 件', v.bt && v.bt.L.length === 4);
t('武器是短刀', c.btq.L[0].it.sub === 'dagger' && c.btq.L[0].it.slot === 'weapon');
t('有一件極品', c.btq.L.some((x) => x.it.q === 'rare'));
const id = c.btq.L[0].it.id, pr = c.btq.L[0].price, n0 = c.inv.length;
c.log = [];
t('買得到', H.first('command', c, { a: 'bt_buy', id }) === null && c.inv.length === n0 + 1 && c.money === 1e6 - pr);
t('購買日誌帶【二手攤】', c.log.some((l) => /【二手攤】/.test(l.s) && /買了/.test(l.s)), c.log.map((l) => l.s));
t('買的可以強化', I.enhLimit(c.inv[c.inv.length - 1]) > 0);
t('買過就沒了', c.btq.L.length === 3);
const m0 = c.money; c.log = [];
t('換一批', H.first('command', c, { a: 'bt_reroll' }) === null && c.btq.L.length === 4 && c.money < m0);
t('換貨日誌帶【二手攤】', c.log.some((l) => /【二手攤】/.test(l.s) && /新貨/.test(l.s)), c.log.map((l) => l.s));
c.loc = { f: 1 }; t('地下城買不了', typeof H.first('command', c, { a: 'bt_buy', id: c.btq.L[0].it.id }) === 'string');
// 強化費用越後面越貴
const it = I.makeItem(Math.random, { slot: 'weapon', band: 3, q: 'rare', f: 5 }); const a = I.enhCost(it); it.plus = 6; t('+6 工錢 > 15 倍', I.enhCost(it) > a * 15);
// 紀錄合併
c.log = []; for (let i = 0; i < 5; i++) { E.log(c, 'enemy', '殺人蟻 叫來了同伴！', 1); E.log(c, 'me', '你揮刀。'); }
t('合併成一行（×5）', c.log.filter((l) => /叫來了同伴/.test(l.s)).length === 1 && c.log.some((l) => /（×5）/.test(l.s)));
t('合併的那行有 rep', c.log.find((l) => /×5/.test(l.s)).rep > 0);
console.log(`${ok} 通過，${bad} 失敗`);
