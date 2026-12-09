'use strict';
// 深層浸泡：sim 8 小時只到 B7，深層的系統（異端兒、深層營地、遠征、飾品詞條、樓層之主、各種走進樓層的日誌）
// 平常跑不到。這裡用練好的角色在 B19–B50 各打一陣子，檢查不丟錯、紀錄和畫面沒有壞字串、數值是有限數。
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_deepsoak_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const I = require(ROOT + '/src/items'), E = require(ROOT + '/src/engine'), D = require(ROOT + '/src/data'), Wm = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const H = require(ROOT + '/src/hooks');
let s = 7; E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
Wm.ensure();
const BAD = /undefined|NaN|\[object|null(?![a-z])|Infinity/;
const scan = (o, path, d, out) => { if (d > 7 || o == null || out.length > 3) return; if (typeof o === 'number') { if (!isFinite(o)) out.push(path + '=' + o); return; } if (typeof o === 'string') { if (BADTXT(o)) out.push(path + ':' + o.slice(0, 60)); return; } if (typeof o === 'object') for (const [k, v] of Object.entries(o)) scan(v, path + '.' + k, d + 1, out); };
const BADTXT = (x) => BAD.test(x);
const CASES = [[19, 'main', 'sword', 4], [25, 'falls', 'staff', 4], [37, 'lair', 'heavy', 5], [44, 'den', 'dagger', 5], [50, 'edge', 'spear', 6]];
for (const [f, zone, wt, lv] of CASES) {
  const c = E.newChar('ds' + f, 'ds' + f, wt); c.online = true; c.lastSeen = Date.now(); c.log = [];
  c.lv = lv; c.maxFloor = f; for (const k of Object.keys(c.st)) { c.st[k] = 950; if (c.base) c.base[k] = 900 * (lv - 1); } c.potions = 30; c.money = 5e6;
  { let g = f; const R = () => ((g = (g * 16807) % 2147483647) / 2147483647); // 那一段的極品裝備（重武器不拿盾）
    for (const slot of ['weapon', 'shield', 'armor', 'head', 'hands', 'feet', 'neck', 'ear', 'ring']) { if (slot === 'shield' && wt === 'heavy') continue; const it = I.makeItem(R, { slot, sub: slot === 'weapon' ? wt : undefined, band: I.bandOf(f), q: 'rare', f }); it.plus = 9; c.eq[slot] = it; } }
  E.topUp(c);
  const world = { chars: { [c.id]: c } };
  // 直接放到那一層（從地面走下去一小時到不了），走進樓層的掛勾照樣跑
  const place = () => { E.topUp(c); c.potions = Math.max(c.potions, 20); c.loc = { f, zone }; c.state = 'hunt'; c.hunt = true; c.trip = null; c.mons = []; c.sess = c.sess || { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 }; H.run('enterFloor', c, f, zone); };
  let go = null; try { place(); } catch (e) { go = e.stack.split('\n').slice(0, 3).join(' | '); } t(`B${f}：走進這一層不丟錯`, go == null, go);
  let err = null; const n0 = 0;
  try { for (let i = 0; i < 3600; i++) { E.tick(world, Date.now()); if (c.loc && c.loc.town && !c.trip && i % 200 === 0) place(); } } catch (e) { err = e.stack.split('\n').slice(0, 4).join(' | '); }
  t(`B${f}（${wt}）：打一小時不丟錯`, !err, err);
  const badLog = c.log.slice(n0).map((l) => l.s).filter((x) => BADTXT(x)).slice(0, 3);
  t(`B${f}：紀錄沒有壞字串`, !badLog.length, badLog);
  const out = []; try { scan(E.view(c), 'view', 0, out); scan(Wm._pvp.heavyView(c), 'heavy', 0, out); } catch (e) { out.push('view 丟錯 ' + e.message); }
  t(`B${f}：畫面資料沒有壞值`, !out.length, out);
  if (process.env.DS_DBG) console.log(f, 'kills', JSON.stringify(c.cnt), c.log.filter((l) => /擊倒/.test(l.s)).length, 'faints', c.faintN, c.state, JSON.stringify(c.loc), c.trip && JSON.stringify(c.trip).slice(0,120), c.log.slice(-4).map((l) => l.s));
  t(`B${f}：真的交手過`, ((c.cnt || {}).kill || 0) + ((c.cnt || {}).hit || 0) > 0, c.cnt);
}
E.setRandom(Math.random);
console.log(`deepsoak: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
