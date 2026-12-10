'use strict';
// 高 SPD 出手條：戰鬥仍照舊，畫面用 gap／atbLock 判斷要不要脈衝（避免永遠 100%）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_atbui_tmp';
const fs = require('fs');
if (!fs.existsSync(process.env.DATA_DIR)) fs.mkdirSync(process.env.DATA_DIR);
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(require('path').join(process.env.DATA_DIR, f));
const E = require(ROOT + '/src/engine');
const AR = require(ROOT + '/src/arts');
const src = fs.readFileSync(require('path').join(ROOT, 'public/app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const c = E.newChar('atbui', 'atbui', 'sword');
c.st.agi = 2000; // 推高 SPD
c.loc = { f: 1, zone: 'passage' }; c.state = 'hunt'; c.hunt = true;
c.mons = [{ id: 1, n: '測', k: 'goblin', hp: 1e9, maxhp: 1e9, atk: 1, def: 0, spd: 10, dex: 1, atb: 0, st: {} }];
const p = E.stats(c);
t('高 SPD 角色', p.spd > 200, p.spd);
const itv = p.gap * 100 / p.spd;
t('理論出手間隔 ≤ tick', itv <= 0.55, { itv, gap: p.gap, spd: p.spd });

c.atb = 0;
for (let i = 0; i < 4; i++) {
  c.atb += p.spd / 100 * E.TICK / p.gap;
  if (c.atb >= 1) c.atb -= 1;
}
t('高 SPD 幾 tick 後引擎 atb 仍 ≥1（畫面會永遠滿）', c.atb >= 1, c.atb);

const v = E.view(c);
t('view 有 gap', typeof v.gap === 'number' && v.gap > 0, v.gap);
t('view atbLock 可行動時為 false', v.atbLock === false, v.atbLock);
t('view atb 顯示夾在 1', v.atb === 1, v.atb);

c.arts.md = 2;
t('Mind Down 時 atbLock', E.view(c).atbLock === true);
c.arts.md = 0;

t('前端有 atbNeedsPulse', /function atbNeedsPulse\(v\)/.test(src));
t('前端有 paintAtb 脈衝', /function paintAtb\(/.test(src) && /style\.width = '0%'/.test(src));
t('標籤顯示出手間隔 ms', /普攻 \$\{ms\}ms/.test(src));

// 純函式決策：跟 app.js 同一套條件
const ATB_TICK = 0.5;
const atbItv = (x) => (x.gap || 1) * 100 / Math.max(1, x.spd || 1);
const needs = (x) => !x.atbLock && x.state === 'hunt' && (x.mons || []).length > 0 && x.atb >= 0.95 && atbItv(x) <= ATB_TICK + 0.05;
t('高 SPD 戰鬥中要脈衝', needs({ ...v, spd: p.spd, gap: p.gap, atb: 1, atbLock: false, state: 'hunt', mons: [{}] }));
t('鎖住時不脈衝', !needs({ ...v, spd: p.spd, gap: p.gap, atb: 1, atbLock: true, state: 'hunt', mons: [{}] }));
t('沒怪時不脈衝（蓄滿待命）', !needs({ ...v, spd: p.spd, gap: p.gap, atb: 1, atbLock: false, state: 'hunt', mons: [] }));
t('慢速用伺服器 atb', !needs({ spd: 40, gap: 1, atb: 0.4, atbLock: false, state: 'hunt', mons: [{}] }));

t('canAct 匯出仍可用', typeof AR.canAct === 'function' && AR.canAct(c) === true);

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`atbui: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
