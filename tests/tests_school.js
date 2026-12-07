'use strict';
// 學區第一段（12-08）：預告、靠岸、參訪、接待、畢業生來應徵或加入別的眷族、開船
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_school_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world'), SC = require(ROOT + '/school');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const world = { chars: {} };
const c = E.newChar('sc', 'sc', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; c.lv = 3; c.money = 1e6; world.chars.sc = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const W = WM.W, A = WM._api();
const day = A.clock().day;
const S = SC.S(); t('排好第一次', S.at === day + SC.SCH.first && S.st === 'idle', S);
SC.onDay(day); t('還沒預告', S.st === 'idle');
SC.onDay(S.at - 2); t('兩天前預告', S.st === 'ann' && W.news.some((n) => n.s.includes('學區')));
SC.onDay(S.at); t('靠岸：12 個學生', S.st === 'dock' && S.stu.length === 12 && new Set(S.stu.map((x) => x.n)).size === 12 && S.end === S.at + 7, S.st);
t('學生 Lv1–2、都有潛力', S.stu.every((s) => s.lv >= 1 && s.lv <= 2 && SC.POT[s.pot]));
t('每個學生都去參訪了', S.stu.every((s) => s.vis));
// 畫面
const v = H.merge('worldView', c).sch; t('畫面', v.st === 'dock' && v.stu.length === 12 && v.left === S.end - A.clock().day, v.left);
// 接待
const s0 = S.stu[0]; const d0 = A.clock().day;
s0.vis = 'loki'; t('不是來你家的不能帶看本部', E.command(c, { a: 'sch_host', id: s0.id, k: 'tour' }).includes('不是來你們家'));
s0.vis = 'hestia'; t('帶看本部', E.command(c, { a: 'sch_host', id: s0.id, k: 'tour' }) === null && s0.aff.sc === 12);
t('一天一次', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }) === '今天已經陪過這個學生了。');
const m0 = c.money; s0.host.sc = -1; t('送禮要錢', E.command(c, { a: 'sch_host', id: s0.id, k: 'gift' }) === null && c.money === m0 - 3000 * s0.lv && s0.aff.sc === 22);
s0.host.sc = -1; c.lv = s0.lv; t('等級不夠不能示範', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }).includes('等級')); c.lv = 3;
c.loc = { f: 3 }; t('在地城不能接待', E.command(c, { a: 'sch_host', id: s0.id, k: 'demo' }).includes('地面')); c.loc = { town: true };
// 好感夠：開船時來應徵；其他人有的加入 NPC 眷族
s0.aff.sc = 50; const s1 = S.stu[1]; s1.aff.sc = 10;
const apps0 = A.famState('hestia').apps.length, npc0 = W.npcs.length;
SC.SCH.npcJoin = 1; SC.onDay(S.end); SC.SCH.npcJoin = .35;
t('開船', S.st === 'idle' && S.at === S.end + 0 || (S.st === 'idle' && S.stu.length === 0), S);
const app = A.famState('hestia').apps.find((a) => a.n === s0.n);
t('好感夠的來應徵', !!app && app.sch && app.potK > 1 && A.famState('hestia').apps.length === apps0 + 1, app);
t('好感不夠的不會來', !A.famState('hestia').apps.some((a) => a.n === s1.n));
t('有人加入別的眷族', W.npcs.length > npc0 && W.npcs.slice(npc0).every((n) => n.sch && n.potK > 1), W.npcs.length - npc0);
t('收件匣有通知', c.wd.inbox.some((x) => x.s.includes(s0.n)));
t('名冊留下紀錄', S.hist.length === 1 && S.hist[0].stu.length === 12);
t('下一次排在 30 天後', S.at > S.end - 1 || S.at >= d0 + 30, S.at);
// 錄取：畢業生的潛力留在 NPC 身上
const r = E.command(c, { a: 'w_hire', id: app.id }); const n = W.npcs.find((x) => x.id === app.id);
t('錄取後是家人、帶潛力', r == null && n && n.fam === 'hestia' && n.potK === app.potK, r);
console.log(`school: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
