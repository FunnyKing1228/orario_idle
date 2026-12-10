'use strict';
// 深層壓迫（2026-03-10）：B1–15 幾乎不動；B30+／B40+ 血量、出怪、出手明顯變兇
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_deeppress_tmp';
const fs = require('fs');
if (!fs.existsSync(process.env.DATA_DIR)) fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const D = require(ROOT + '/src/data'), E = require(ROOT + '/src/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
const c = E.newChar('dp', 'dp', 'sword'); c.log = [];
H.run('worldLoad', process.env.DATA_DIR, { chars: { dp: c } }); WM.ensure();

const areaMain = (f) => {
  const a = D.FLOORS[f].areas.find((x) => { const tr = D.TRAITS[x.t || ''] || {}; return !tr.noSpawn && !tr.den; }) || D.FLOORS[f].areas[0];
  return D.areaOf(f, a.k);
};
const spawnAt = (f) => {
  const z = areaMain(f);
  c.loc = { f, zone: z.k }; c.mons = [];
  // 抽普通怪（避開 rare／fixed）
  const pool = (z.mons || []).filter((k) => D.MON[k] && !D.MON[k].rare && !D.MON[k].fixed);
  E.spawn(c, pool[0] || z.mons[0]);
  return c.mons[0];
};

// B1–15：出怪上限／間隔與 BASE 一致（未被 deepPack 推）
for (const f of [1, 10, 15]) {
  const a = areaMain(f);
  t(`B${f}：cap 未加深層加碼`, a.cap === 3 || a.cap === 1, a);
  t(`B${f}：every 未加深層加速`, Math.abs(a.every - 4.5 * (D.TRAITS[a.t || '']?.every || 1)) < 1e-9 || a.cap === 1, a.every);
  t(`B${f}：deepPack 為 0`, D.deepPack(f).cap === 0 && D.deepPack(f).every === 1);
}

t('B10 HP 低於 B30／B47', D.MON_HP(10) < D.MON_HP(30) && D.MON_HP(30) < D.MON_HP(47));
// B30 目標與舊曲線同階（B19–30 仍 ×1.08，含 B25 strata）
{ const old30 = 34 * Math.pow(1.3, 17) * Math.pow(1.08, 12) * 1.15; t('B30 MON_HP ≈ 舊值', Math.abs(D.MON_HP(30) / old30 - 1) < 1e-9, [D.MON_HP(30), old30]); }

const hp10 = D.MON_HP(10), hp47 = D.MON_HP(47);
t('B47 HP 遠高於 B10（≥80×）', hp47 / hp10 >= 80, [hp10, hp47, hp47 / hp10]);
t('B47 相對 B30 HP 明顯變厚（≥2.5×）', D.MON_HP(47) / D.MON_HP(30) >= 2.5, D.MON_HP(47) / D.MON_HP(30));

const a30 = areaMain(30), a47 = areaMain(47), a10 = areaMain(10);
t('B30 出怪 cap ≥ B10+1', a30.cap >= a10.cap + 1, [a10.cap, a30.cap]);
t('B47 出怪 cap ≥ B30+1', a47.cap >= a30.cap + 1, [a30.cap, a47.cap]);
t('B47 出怪間隔短於 B10', a47.every < a10.every, [a10.every, a47.every]);

t('B47 怪速倍率 > B30 > B19', D.MON_SPD_K(47) > D.MON_SPD_K(30) && D.MON_SPD_K(30) > D.MON_SPD_K(19));
t('B47 ATB gap 壓迫 < 1', D.deepGapK(47) < 1 && D.deepGapK(30) === 1);
t('B47 防禦壓迫 > 1', D.deepDefK(47) > D.deepDefK(30) && D.deepDefK(15) === 1);
t('B47 蓄力較勤', D.deepTeleK(47) < D.deepTeleK(30) && D.deepTeleK(15) === 1);

// B60 > B47 > B30：主曲線與次級壓迫都不該在中深層貼平
t('B60 > B47 > B30：HP', D.MON_HP(60) > D.MON_HP(47) && D.MON_HP(47) > D.MON_HP(30));
t('B60 > B47 > B30：ATK', D.MON_ATK(60) > D.MON_ATK(47) && D.MON_ATK(47) > D.MON_ATK(30));
t('B60 > B47 > B30：SPD', D.MON_SPD_K(60) > D.MON_SPD_K(47) && D.MON_SPD_K(47) > D.MON_SPD_K(30));
t('B60 HP 明顯厚於 B47（≥8×）', D.MON_HP(60) / D.MON_HP(47) >= 8, D.MON_HP(60) / D.MON_HP(47));
t('B60 ATB gap 嚴於 B47', D.deepGapK(60) < D.deepGapK(47));
t('B60 防禦壓迫 > B47 > B30', D.deepDefK(60) > D.deepDefK(47) && D.deepDefK(47) > D.deepDefK(30));
t('B60 蓄力較 B47 更勤', D.deepTeleK(60) < D.deepTeleK(47));
t('B60 pack cap > B47 > B30', D.deepPack(60).cap > D.deepPack(47).cap && D.deepPack(47).cap > D.deepPack(30).cap);
t('B60 pack every < B47', D.deepPack(60).every < D.deepPack(47).every);
t('B53 不加 cap（與 B47 同階）', D.deepPack(53).cap === D.deepPack(47).cap, [D.deepPack(53), D.deepPack(47)]);
t('B55 才再 +cap', D.deepPack(55).cap > D.deepPack(53).cap, [D.deepPack(55), D.deepPack(53)]);
{ const a53 = areaMain(53), a47 = areaMain(47);
  t('B53 場上 cap 不大於 B47+1', a53.cap <= a47.cap + 1, [a47.cap, a53.cap]); }

const m10 = spawnAt(10), m47 = spawnAt(47);
t('實刷：B47 單隻 HP 遠高於 B10', m47.maxhp > m10.maxhp * 40, [m10.n, m10.maxhp, m47.n, m47.maxhp]);
t('實刷：B47 有防禦加碼', m47.def > D.MON[m47.k].def * D.floorK(47) * 1.2, [m47.def, D.MON[m47.k].def * D.floorK(47)]);
if (D.MON[m47.k].tele) t('實刷：B47 蓄力 every 縮短', m47.tele && m47.tele.every < D.MON[m47.k].tele.every, [m47.tele && m47.tele.every, D.MON[m47.k].tele.every]);

// 恩惠回饋：B1–29 仍全脫鉤；B30+ 略放寬，深層壓迫後能力成長不會被完全剝光
t('growStripK：B10／B25 全脫鉤', D.growStripK(10) === 1 && D.growStripK(25) === 1);
t('growStripK：B30+ 放寬', D.growStripK(30) < 1 && D.growStripK(47) < D.growStripK(30) && D.growStripK(50) < D.growStripK(47));
{
  const fullOf = (m, f) => {
    const b = D.MON[m.k], fk = D.floorK(f), mk = D.monK(f), ag = b.fixed || b.rare ? 1 : D.monAge(m.k, f);
    return (mk.hp * ag) / fk;
  };
  const full10 = fullOf(m10, 10), full47 = fullOf(m47, 47), soft47 = Math.pow(full47, D.growStripK(47));
  t('B10 ghk 仍全脫鉤', Math.abs(m10.ghk - full10) < 1e-6, [m10.ghk, full10]);
  t('B47 ghk 低於全脫鉤（有回饋）', m47.ghk < full47 * .99 && Math.abs(m47.ghk - soft47) < 1e-6, [m47.ghk, full47, soft47]);
  t('B47 成長用 HP > 全脫鉤底', (m47.maxhp / m47.ghk) > (m47.maxhp / full47) * 1.2, [m47.maxhp / m47.ghk, m47.maxhp / full47]);
  // 2026-12-10：B47 回饋要夠強，秒殺最高層時 ratio 才不會貼成長地板
  t('B47 成長用 HP ≥ 全脫鉤底 ×3', (m47.maxhp / m47.ghk) >= (m47.maxhp / full47) * 3, [m47.maxhp / m47.ghk, m47.maxhp / full47]);
  t('growStripK：B47 明顯低於舊 .82', D.growStripK(47) <= .55);
}

console.log(`deeppress: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
