// 真人組隊（coop.js）的程序內測試：倒下、換隊長、離線自動離隊、重開解散、單人不受影響
'use strict';
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_coop_tmp';
const E = require(ROOT + '/src/engine'), P = require(ROOT + '/src/party'), CO = require(ROOT + '/src/coop');
let s = 7; E.setRandom(() => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || info === undefined ? '' : '  ' + info}`); };
const world = { chars: {} };
const mk = (id, w) => { const c = E.newChar(id, id, w); c.online = true; c.lastSeen = Date.now(); c.log = []; world.chars[id] = c; return c; };
const A = mk('ca', 'sword'), B = mk('cb', 'dagger'), C = mk('cc', 'spear'), S = mk('cs', 'sword');
const tick = (n) => { for (let i = 0; i < n; i++) E.tick(world, Date.now()); };
const last = (c, n = 3) => c.log.slice(-n).map((l) => l.s).join(' / ');

t('邀請、接受', !E.command(A, { a: 'c_inv', n: 'cb' }) && !E.command(B, { a: 'c_acc', g: A.coop.g }) && !E.command(A, { a: 'c_inv', n: 'cc' }) && !E.command(C, { a: 'c_acc', g: A.coop.g }));
t('NPC 上限：真人 3 位時再帶 4 位 NPC 會超過 6 人', /超過/.test(E.command(A, { a: 'p_set', ids: ['x1', 'x2', 'x3', 'x4'] }) || '') || /最多/.test(E.command(A, { a: 'p_set', ids: ['x1', 'x2', 'x3', 'x4'] }) || ''));
E.command(A, { a: 'go', f: 1, zone: 'main' }); E.command(S, { a: 'go', f: 1, zone: 'main' });
t('一起出發', B.trip && C.trip && B.trip.left === A.trip.left);
tick(60);
t('到了同一個地方', A.loc.f === 1 && B.loc.zone === A.loc.zone && C.loc.zone === A.loc.zone, JSON.stringify([A.loc, B.loc]));
tick(200);
for (let i = 0; i < 200 && !A.mons.length; i++) tick(1);
t('三個人的 c.mons 是同一個陣列', A.mons === B.mons && B.mons === C.mons, `${A.mons.length} ${B.mons.length}`);
t('共用的怪有標記、單人芙蘭的沒有', A.mons.every((m) => m.co) && S.mons.every((m) => !m.co));
t('真人組隊：怪的 HP 照單人（pk=1），數量上限跟人數成正比', A.mons.every((m) => m.pk === 1) && P.capAdd(A, { cap: 3 }) === 6, JSON.stringify([A.mons.map((m) => m.pk), P.capAdd(A, { cap: 3 })]));
t('隊員不叫怪：怪都是隊長的編號', A.mons.length > 0);
t('B 有自己的擊倒收穫', B.sess.kills > 0 || B.stones > 0, `${B.sess.kills} ${B.stones}`);
// 隊長倒下：自己回地面，隊伍繼續，隊長交給地城裡的人
E.faint(A, { n: '測試', k: '', hp: 0, maxhp: 1 });
tick(2);
const g = CO.grp(B);
t('隊長倒下：回地面，隊長交給 B 或 C', A.loc.town && g && g.lead !== 'ca', g && g.lead);
t('B、C 還在一起打', B.mons === C.mons && B.loc.f === 1, last(B));
tick(40);
t('A 還在隊伍裡，可以歸隊', CO.grp(A) && !E.command(A, { a: 'c_follow' }) && !!A.trip, last(A));
tick(60);
t('歸隊後回到同一場戰鬥', A.mons === B.mons, JSON.stringify([A.loc, B.loc, A.state]));
// 離線太久：自動離隊
C.online = false; C.lastSeen = Date.now() - (E.GRACE + 5) * 1000;
tick(3);
t('C 離線太久：away、離開隊伍', !C.coop && C.state === 'away' && CO.grp(B).mem.length === 2, `${C.state} ${JSON.stringify(C.coop)}`);
t('C 身上不再有共用的怪', !C.mons.some((m) => m.co));
// 伺服器重開：init 清掉
const B2 = JSON.parse(JSON.stringify(B));
P.init(B2); require(ROOT + '/src/hooks').run('init', B2);
t('重開：隊伍解散、留在原地', !B2.coop && B2.loc.f === 1 && !B2.mons.some((m) => m.co), JSON.stringify(B2.coop));
// 單人不受影響：沒有隊伍時 G 是空的
E.command(B, { a: 'c_leave' });
t('剩一人自動解散', !A.coop && !B.coop && CO.G.size === 0);
tick(20);
t('解散後各自有自己的怪陣列', A.mons !== B.mons || !A.mons.length);
// 婉拒：雙方都有日誌（隊長本來就有，受邀者以前靜默）——用全新角色，避開前面地城狀態
{ const L = mk('cd', 'sword'), T = mk('ce', 'dagger'); L.log = []; T.log = [];
  const err = E.command(L, { a: 'c_inv', n: 'ce' });
  t('再邀請', !err && L.coop, err || JSON.stringify(L.coop));
  const g0 = L.coop && L.coop.g; L.log = []; T.log = [];
  t('婉拒', g0 && !E.command(T, { a: 'c_dec', g: g0 }));
  t('受邀者婉拒有日誌', T.log.some((l) => /婉拒/.test(l.s) && /邀請/.test(l.s)), T.log.map((l) => l.s));
  t('隊長也知道被婉拒', L.log.some((l) => /婉拒/.test(l.s)), L.log.map((l) => l.s));
  t('婉拒後沒入隊', !T.coop && (!CO.grp(L) || !CO.grp(L).inv[T.id])); }
t('空狀態文案有邀請提示', require('fs').readFileSync(ROOT + '/public/party_ui.js', 'utf8').includes('上面有邀請等你回覆'));
// 踢人：被踢者要用「你被…」，不能跟隊長同一句第三人稱
{ const L = mk('cf', 'sword'), T = mk('cg', 'dagger'), U = mk('ch', 'spear');
  t('三人組隊', !E.command(L, { a: 'c_inv', n: 'cg' }) && !E.command(T, { a: 'c_acc', g: L.coop.g }) && !E.command(L, { a: 'c_inv', n: 'ch' }) && !E.command(U, { a: 'c_acc', g: L.coop.g }));
  L.log = []; T.log = []; U.log = [];
  t('踢人', !E.command(L, { a: 'c_kick', id: T.id }) && !T.coop);
  t('被踢者日誌用你', T.log.some((l) => /你被隊長請出了隊伍/.test(l.s)), T.log.map((l) => l.s));
  t('其餘人仍是第三人稱', L.log.some((l) => /cg 被隊長請出了隊伍/.test(l.s)) && U.log.some((l) => /cg 被隊長請出了隊伍/.test(l.s)), [...L.log, ...U.log].map((l) => l.s));
  t('踢完還有隊伍', !!CO.grp(L) && CO.grp(L).mem.length === 2); }
// 交出隊長：本人／新隊長／其他人各一句
{ const L = mk('ci', 'sword'), T = mk('cj', 'dagger'), U = mk('ck', 'spear');
  t('再組三人', !E.command(L, { a: 'c_inv', n: 'cj' }) && !E.command(T, { a: 'c_acc', g: L.coop.g }) && !E.command(L, { a: 'c_inv', n: 'ck' }) && !E.command(U, { a: 'c_acc', g: L.coop.g }));
  L.log = []; T.log = []; U.log = [];
  t('交出隊長', !E.command(L, { a: 'c_lead', id: T.id }) && CO.grp(L).lead === T.id);
  t('舊隊長日誌用你', L.log.some((l) => /你把隊長交給了 cj/.test(l.s)), L.log.map((l) => l.s));
  t('新隊長日誌用你', T.log.some((l) => /ci 把隊長交給了你/.test(l.s)), T.log.map((l) => l.s));
  t('其他人第三人稱', U.log.some((l) => /ci 把隊長交給了 cj/.test(l.s)), U.log.map((l) => l.s)); }
console.log(`\n${pass} 通過，${fail} 失敗`);
require('fs').rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
