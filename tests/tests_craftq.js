process.env.DATA_DIR = __dirname + '/cqdata'; require('fs').mkdirSync(process.env.DATA_DIR, { recursive: true });
const R = (require('path').join(__dirname, '..', 'src') + '/');
const E = require(R + 'engine'), D = require(R + 'data'), I = require(R + 'items');
let ok = 0, bad = 0; const t = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const c = E.newChar('cq1', '鐵匠客', 'dagger'); c.loc = { town: true }; c.money = 1e7; c.maxFloor = 3;
const g = D.GEAR.fangknife;
const n2 = E.craftNeed(g, 'rare'); t('極品要蒼晶 2 個', n2.need['蒼晶'] === 2 && n2.need['哥布林的牙'] === 12 && n2.cost === g.cost * 4);
const n3 = E.craftNeed(D.GEAR.orcblade, 'named'); t('B5 帶的名匠要金核 3、蒼晶 9', n3.need['金核'] === 3 && n3.need['蒼晶'] === 9);
c.mats = { '哥布林的牙': 100 };
t('沒有蒼晶做不了極品', /蒼晶/.test(E.craftGear(c, 'fangknife', 'rare') || ''));
t('上品做得出來', E.craftGear(c, 'fangknife', 'fine') === null);
let it = c.inv[c.inv.length - 1]; t('上品 1–2 條、可強化 6 次', it.q === 'fine' && it.lines.length >= 1 && it.lines.length <= 2 && I.enhLimit(it) === 6);
c.mats['蒼晶'] = 5; c.mats['金核'] = 1;
t('極品做得出來', E.craftGear(c, 'fangknife', 'rare') === null && c.inv[c.inv.length - 1].lines.length >= 3);
t('名匠做得出來', E.craftGear(c, 'fangknife', 'named') === null);
it = c.inv[c.inv.length - 1]; t('名匠：4 條、名字、基本 ×1.4', it.q === 'named' && it.lines.length === 4 && /^名匠・/.test(it.n) && I.itemStats(it).atk > D.GEAR.fangknife.fixed.atk * 1.39);
t('名匠可強化 10 次', I.enhLimit(it) === 10);
t('正品照舊', E.craftGear(c, 'fangknife') === null && c.inv[c.inv.length - 1].q === 'plain');
// 全部賣：蒼晶、金核留著
c.mats = { '哥布林的牙': 3, '蒼晶': 2 }; c.bag = { '金核': 1, '哥布林的牙': 1 }; c.stones = 5; c.stoneN = 1;
c.log = [];
E.sellAll(c, 'all'); t('全部賣不賣蒼晶金核', c.mats['蒼晶'] === 2 && c.bag['金核'] === 1 && c.mats['哥布林的牙'] === 3 && !c.bag['哥布林的牙']); // 牙是訂做要用的，留著
t('換貨日誌帶【公會】', c.log.some((l) => /【公會】/.test(l.s) && /換掉/.test(l.s)), c.log.map((l) => l.s));
c.log = []; E.sellMat(c, '蒼晶'); t('單獨賣可以', !c.mats['蒼晶']);
t('單賣日誌帶【公會】', c.log.some((l) => /【公會】/.test(l.s) && /賣掉/.test(l.s)), c.log.map((l) => l.s));
{ const sk = Object.keys(D.GEAR).find((k) => D.GEAR[k].src === 'shop'); c.log = [];
  t('商店買得到', sk && E.buyGear(c, sk) == null);
  t('商店日誌帶【商店】', c.log.some((l) => /【商店】/.test(l.s) && /買了/.test(l.s)), c.log.map((l) => l.s));
  c.log = []; t('藥水日誌帶【商店】', E.buyPotions(c, 1) == null && c.log.some((l) => /【商店】/.test(l.s) && /藥水|瓶/.test(l.s)), c.log.map((l) => l.s)); }
// 掉落：強化種很常掉、一般怪不掉
c.loc = { f: 6, zone: 'main' }; c.bag = {}; c.sess = c.sess || { val: 0, dealt: 0, secs: 0, faints: 0 };
console.log(`${ok} 通過，${bad} 失敗`);
{ const D2 = require(R + "data"); const b = { '二級蒼晶': 2, '一級蒼晶': 1, '三級金核': 1, '牙': 4 }; D2.rmatFix(b); console.log(JSON.stringify(b) === JSON.stringify({ '牙': 4, '蒼晶': 5, '金核': 3 }) ? 'migrate ok' : 'migrate FAIL ' + JSON.stringify(b)); }
