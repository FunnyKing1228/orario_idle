'use strict';
// 深層訂做武器（2026-12-07）：四種武器各四階、素材是那幾層真的會掉的、沒有負屬性、越深越強、做得出來
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_deepgear_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const D = require(ROOT + '/data'), E = require(ROOT + '/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const DEEP = { dagger: ['crabknife', 'cwolfknife', 'hellknife', 'stalkblade'], sword: ['mermsword', 'bonekingsw', 'iwyrmsword', 'fomorsword'],
  heavy: ['salamblade', 'ghoulaxe', 'udaeusblade', 'behemhammer'], spear: ['serpspear', 'amphispear', 'fwyrmspear', 'wyvernspear'] };
const drops = new Set(); for (const m of Object.values(D.DROPS)) for (const x of (Array.isArray(m) ? m : Object.keys(m))) drops.add(x.n || x[0] || x);
for (const [w, L] of Object.entries(DEEP)) {
  const G = L.map((k) => D.GEAR[k]);
  t(`${w}：四把都在`, G.every((g) => g && g.slot === 'weapon' && g.sub === w && g.src === 'craft'), L.filter((k) => !D.GEAR[k]).join());
  t(`${w}：越深越強、越貴、階越高`, G.every((g, i) => !i || (g.fixed.atk > G[i - 1].fixed.atk && g.cost > G[i - 1].cost && g.b > G[i - 1].b)));
  t(`${w}：比巨人牙系列強`, G[0].fixed.atk > Math.max(...Object.values(D.GEAR).filter((g) => g.sub === w && /^gol/.test(g.k)).map((g) => g.fixed.atk)));
  t(`${w}：沒有負屬性`, G.every((g) => Object.values(g.fixed).every((x) => x > 0)));
  t(`${w}：素材都是會掉的`, G.every((g) => Object.keys(g.need).every((n) => drops.has(n))), G.map((g) => Object.keys(g.need).filter((n) => !drops.has(n))).flat().join());
}
t('深層武器的階照樓層（10 以上）', Object.values(DEEP).flat().every((k) => D.GEAR[k].b >= 10));
// 真的做一把（極品）：素材、蒼晶夠就做得出來，附加 3–4 條
const c = E.newChar('dg', 'dg', 'heavy'); c.loc = { town: true }; c.money = 1e9; c.maxFloor = 37;
const { need } = E.craftNeed(D.GEAR.udaeusblade, 'rare'); c.mats = { ...need };
const err = E.craftGear(c, 'udaeusblade', 'rare');
const it = c.inv.find((x) => x.n && x.n.includes('黑骸骨大劍'));
t('做得出來', !err && !!it, err);
t('極品附加 3–4 條', it && it.lines && it.lines.length >= 3 && it.lines.length <= 4, it && it.lines && it.lines.length);
t('素材扣掉了', Object.keys(c.mats).length === 0, JSON.stringify(c.mats));
console.log(`deepgear: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
