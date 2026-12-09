'use strict';
// W2 種族（使用者 12-08）：開局選、舊角色補選一次；成長偏重總和不變；小幅固定加成只有加；NPC 有固定種族
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_race_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), R = require(ROOT + '/src/race'), H = require(ROOT + '/src/hooks');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('七個種族', R.ORDER.length === 7 && R.ORDER.every((k) => R.RACE[k]));
for (const k of R.ORDER) { const g = R.RACE[k].g, s = Object.values(g).reduce((a, b) => a + b, 0); t(`${k} 成長偏重加起來是 5`, Math.abs(s - 5) < 1e-9, s); t(`${k} 偏重在 ±15% 內`, Object.values(g).every((v) => v >= .85 && v <= 1.15)); t(`${k} 固定加成沒有負的`, Object.values(R.RACE[k].s).every((v) => v > 0)); }
const c = E.newChar('rc', 'rc', 'sword'); c.log = [];
t('新角色還沒有種族（等開局指令）', !c.race);
t('view 有種族清單', Array.isArray(E.view ? (E.view(c).races) : H.merge('view', c).races));
t('選錯的種族', E.command(c, { a: 'race', k: 'orc' }) === '沒有這個種族。');
t('選精靈', E.command(c, { a: 'race', k: 'elf' }) === null && c.race === 'elf');
t('不能再換', typeof E.command(c, { a: 'race', k: 'dwarf' }) === 'string' && c.race === 'elf');
t('精靈魔力長得快', H.mul('gainK', c, 'mag') === 1.15 && H.mul('gainK', c, 'end') === .85);
const mp0 = (() => { const x = E.newChar('rc2', 'rc2', 'sword'); return E.stats(x).maxmp; })();
t('精靈精神力 +10%', E.stats(c).maxmp > mp0, [E.stats(c).maxmp, mp0]);
const d = E.newChar('rc3', 'rc3', 'sword'); E.command(d, { a: 'race', k: 'dwarf' });
const h0 = E.stats(E.newChar('rc4', 'rc4', 'sword')).maxhp; t('矮人 HP 比較多', E.stats(d).maxhp > h0, [E.stats(d).maxhp, h0]);
t('view 顯示種族名', H.merge('view', d).raceN === '矮人' && H.merge('view', d).races === null);
// NPC
const n1 = { id: 'n47', fam: 'ishtar', wt: 'sword', role: 'atk' };
const r1 = R.npcRace(n1); t('NPC 有種族而且固定', R.RACE[r1] && R.npcRace({ ...n1, race: undefined }) === r1, r1);
let am = 0; for (let i = 0; i < 200; i++) if (R.npcRace({ id: 'x' + i, fam: 'ishtar', wt: 'sword' }) === 'amazon') am++;
t('伊絲塔眷族大多是亞馬遜', am > 100, am);
let el = 0; for (let i = 0; i < 200; i++) if (['elf', 'halfelf'].includes(R.npcRace({ id: 'y' + i, fam: 'hermes', wt: 'staff', role: 'heal' }))) el++;
t('法杖治療者多半是精靈或半精靈', el > 80, el);
console.log(`race: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
