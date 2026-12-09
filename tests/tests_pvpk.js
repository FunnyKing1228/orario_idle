'use strict';
// 跟冒險者打（決鬥、鬥技場、戰爭遊戲）：雙方更耐打、等級差拉開（使用者 12-08）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_pvpk_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world'), F = WM._foe;
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
H.run('worldLoad', process.env.DATA_DIR, { chars: {} }); WM.ensure();
const c = E.newChar('pk', 'pk', 'sword'); c.log = []; c.online = true; c.lv = 2; c.maxFloor = 12; for (const k of ['str', 'end', 'dex', 'agi']) c.st[k] = 700; c.hp = E.stats(c).maxhp;
c.loc = { f: 12, zone: 'main' }; c.state = 'hunt'; c.sess = { start: Date.now(), secs: 0, kills: 0, val: 0, dealt: 0, taken: 0, faints: 0 };
const foe = (lv, adv = true) => { c.mons = []; H.api.spawnK(c, 'w_foe'); const m = c.mons.at(-1); F.scaleFoe(c, m, { n: 'X', lv, mult: 1, adv }); return m; };
const [h2, h3, h4, h1] = [foe(2), foe(3), foe(4), foe(1)];
t('高一級：血量 ×1.7、攻擊 ×1.35', Math.abs(h3.maxhp / h2.maxhp - 1.7) < .01 && Math.abs(h3.atk / h2.atk - 1.35) < .01, [h3.maxhp / h2.maxhp, h3.atk / h2.atk]);
t('高兩級：血量 ×2.89', Math.abs(h4.maxhp / h2.maxhp - 2.89) < .02, h4.maxhp / h2.maxhp);
t('低一級：血量 ×0.7、攻擊 ×0.8', Math.abs(h1.maxhp / h2.maxhp - .7) < .01 && Math.abs(h1.atk / h2.atk - .8) < .01);
t('最多算 4 級', Math.abs(F.advLv(9)[0] - F.advLv(4)[0]) < 1e-9);
const o2 = foe(2, false); t('非冒險者的照舊（怪物祭不受影響）', Math.abs(o2.maxhp - h2.maxhp) < 1 && !o2.pvp);
const m = foe(2), hp0 = m.maxhp, g0 = m.ghk; F.pvpBuff(m);
t('冒險者血量 ×4、成長係數一起 ×4', m.maxhp === Math.round(hp0 * 4) && Math.abs(m.ghk - g0 * 4) < 1e-9 && m.pvp);
F.pvpBuff(m); t('不會疊兩次', m.maxhp === Math.round(hp0 * 4));
t('被冒險者打：傷害 ×0.25', H.mul('takenK', c, m, {}) === .25);
t('被怪物打：照舊', H.mul('takenK', c, o2, {}) === 1);
t('再生照原本的量', m.regK === .25);
// 實際打一場：同等級要打一陣子，不會一兩下就結束
c.mons = [m]; c.potions = 0; c.hp = E.stats(c).maxhp; const world = { chars: { pk: c } }; let n = 0;
for (; n < 600 && m.hp > 0 && c.mons.includes(m) && c.hp > 0; n++) { c.spawnIn = 1e9; E.tick(world, Date.now()); }
t('同等級：打超過 15 秒', n / 2 > 15, n / 2);
console.log(`pvpk: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
