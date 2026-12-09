'use strict';
// 地面的戰鬥（怪物祭、鬥技場、戰爭遊戲）不是地城：不掉裝備、倒下不丟背包；高品質裝備一鍵賣（防呆）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_surface_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), I = require(ROOT + '/src/items');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sf', 'sf', 'sword'); c.online = true; c.loc = { town: true }; world.chars.sf = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
// 怪物祭：打 600 隻
c.loc = { f: 0, zone: 'philia' }; c.state = 'hunt'; c.hunt = true;
const inv0 = c.inv.length;
for (let i = 0; i < 600; i++) { const m = E.spawn(c, 'w_ph1'); m.hp = 0; E.kill(c, m); }
t('地面打怪不掉裝備', c.inv.length === inv0, c.inv.length - inv0);
t('地面打怪有魔石', c.stones > 0 && c.sess.kills === 600, [c.stones, c.sess.kills]);
t('不算樓層擊倒數', !c.floorKills[0]);
t('沒有稀有石', !(c.ws && (c.ws.star || c.ws.bless || c.ws.enh)), c.ws);
// 地面倒下：背包和魔石保住，回到城裡
c.bag = { 測試素材: 3 }; const st = c.stones;
E.faint(c, { n: '逃走的銀背猩猩' });
t('倒下後回城', c.loc.town);
t('魔石沒丟', c.stones === st, [c.stones, st]);
t('素材進倉庫', c.mats['測試素材'] === 3, c.mats);
t('倒下的紀錄沒寫成 B0', !c.log.some((l) => /B0/.test(l.s || l.t || JSON.stringify(l))));
// 地城照舊會掉
c.loc = { f: 5, zone: D_first(5) }; let got = 0; const n0 = c.inv.length;
function D_first(f) { return require(ROOT + '/src/data').FLOORS[f].areas[0].k; }
for (let i = 0; i < 2000; i++) { const m = E.spawn(c, 'goblin') || E.spawn(c, Object.keys(require(ROOT + '/src/data').MON)[0]); m.hp = 0; E.kill(c, m); }
t('地城照樣掉裝備', c.inv.length > n0, c.inv.length - n0);
// 一鍵賣高品質
c.loc = { town: true }; c.inv = [];
let seed = 3; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const mk = (q, extra) => Object.assign(I.makeItem(R, { slot: 'weapon', band: 3, q, f: 5 }), extra || {});
const r1 = mk('rare'), r2 = mk('rare'), r3 = mk('rare', { lock: true }), r4 = mk('rare', { plus: 2 }), n1 = mk('named'), m1 = mk('myth');
c.inv.push(r1, r2, r3, r4, n1, m1);
t('沒有清單不給賣', typeof E.sellJunk(c, ['rare']) === 'string' && c.inv.length === 6);
const money = c.money;
t('只賣確認過的那幾件', E.sellJunk(c, ['rare'], [r1.id, r3.id, r4.id, n1.id]) === null);
t('上鎖、強化過、別的品質都留著', c.inv.length === 5 && !c.inv.includes(r1) && c.inv.includes(r2) && c.inv.includes(r3) && c.inv.includes(r4) && c.inv.includes(n1), c.inv.map((x) => x.q));
t('拿到錢', c.money > money);
t('紅色要單獨賣', E.sellJunk(c, ['myth'], [m1.id]) === null && !c.inv.includes(m1) && c.inv.includes(n1));
t('正品照舊不用清單', (c.inv.push(mk('plain')), E.sellJunk(c, ['plain']) === null));
// 紫裝一鍵賣（與極品同防呆：要 ids；強化／上鎖不賣）
const v1 = mk('violet'), v2 = mk('violet', { lock: true }), v3 = mk('violet', { plus: 1 });
c.inv.push(v1, v2, v3);
const moneyV = c.money;
t('紫裝沒有清單不給賣', typeof E.sellJunk(c, ['violet']) === 'string');
t('紫裝只賣確認過且沒強化的', E.sellJunk(c, ['violet'], [v1.id, v2.id, v3.id]) === null);
t('紫裝上鎖與強化過留著', !c.inv.includes(v1) && c.inv.includes(v2) && c.inv.includes(v3));
t('紫裝賣掉有拿到錢', c.money > moneyV);
console.log(`surface: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
