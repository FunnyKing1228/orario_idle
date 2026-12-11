// W3 指揮能力（使用者 12-08）：NPC 多一項「指揮」。眷族裡指揮最高的 NPC 是指揮官（玩家不能當）。
// 指揮＝等級＋性格＋天分＋經驗（帶隊打仗、遠征會長；使用者：「非常希望能看到指揮官的成長」）。
// 0–100 左右；cmdLog 記最近的成長（名冊、人物卡顯示）。W4／W5 的策略、小隊安排都看這個數字。
'use strict';
const H = require('./hooks');
const X = () => require('./world')._api();

const PERS_CMD = { cold: 10, serious: 12, cunning: 15, proud: 6, gentle: 4, friendly: 3, hot: 0, greedy: -2, timid: -8, lazy: -10 };
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
// 經驗換算：前面長得快，後面慢（√）；帶 100 次大約 +30
const XP_K = 3;
const PALLUM = 12;
function cmdOf(n) {
  if (!n) return 0;
  const base = 6 * (n.lv || 1) + (PERS_CMD[n.pers] || 0) + Math.round(hash(n.id + 'cmd') * 16) - 4 + (require('./race').npcRace(n) === 'pallum' ? PALLUM : 0); // 小人族天生會指揮（使用者 12-08：原作設定）
  return Math.max(1, Math.round(base + XP_K * Math.sqrt(n.cmdXp || 0)));
}
const RANKS = [[80, 'S'], [65, 'A'], [50, 'B'], [38, 'C'], [26, 'D'], [15, 'E'], [0, 'F']];
const rankOf = (v) => RANKS.find(([x]) => v >= x)[1];
// 指揮能帶幾人（含指揮官自己，不含玩家）。約 F~8、E~13、D~19、C~25、B~31、A~38、S~46+；再被眷族後援上限卡住。
// （眷族上限已拉到 100；指揮太弱仍帶不動整團。）
function leadCap(cmd, famCap) {
  const v = Math.max(0, Math.round(Number(cmd) || 0));
  const by = Math.min(72, 6 + Math.floor(v / 2));
  if (famCap == null) return Math.max(2, by);
  return Math.max(2, Math.min(Math.max(2, Math.floor(Number(famCap) || 0)), by));
}

// 指揮官：活著、在眷族裡、指揮最高（同分看等級）
function commander(fam) {
  const L = X().npcMembers(fam).filter((n) => n.st !== 'dead');
  if (!L.length) return null;
  return L.sort((a, b) => cmdOf(b) - cmdOf(a) || (b.lv || 1) - (a.lv || 1))[0];
}

// 帶隊的經驗：kind＝war／exp／pexp；ok＝贏了／成功；big＝規模（人數）
const KIND_N = { war: '戰爭遊戲', exp: '遠征', pexp: '遠征', boss: '討伐' };
function lead(fam, kind, ok, big, who) {
  const n = who || commander(fam); if (!n) return null; // who：實際帶隊的人（遠征的小隊指揮官不一定是眷族的指揮官）
  const v0 = cmdOf(n);
  const x = (ok ? 6 : 3) * (1 + Math.min(1, (big || 1) / 10)); // 輸了也學得到東西，只是少一點
  n.cmdXp = (n.cmdXp || 0) + x; n.cmdN = (n.cmdN || 0) + 1;
  const v1 = cmdOf(n);
  const day = X().clock().day;
  n.cmdLog = [...(n.cmdLog || []), { d: day, k: kind, ok: !!ok, v: v1 }].slice(-12);
  if (v1 > v0) {
    // 眷族的人收到一則家書（玩家在這個眷族時）
    for (const c of X().pcMembers(fam)) X().inbox(c, `${n.n}在${KIND_N[kind] || '帶隊'}${ok ? '之後' : '的失敗裡'}又多懂了一點怎麼帶人（指揮 ${v0} → ${v1}）。`);
  }
  return n;
}

function cmdView(n) { const v = cmdOf(n); return { cmd: v, cmdR: rankOf(v), leadN: leadCap(v) }; }
// 眷族頁用：指揮官與成長紀錄
function famCmdView(fam) {
  const n = commander(fam); if (!n) return null;
  return { id: n.id, n: n.n, ...cmdView(n), xp: Math.round(n.cmdXp || 0), led: n.cmdN || 0, log: (n.cmdLog || []).map((e) => ({ d: e.d, k: KIND_N[e.k] || e.k, ok: e.ok, v: e.v })) };
}

module.exports = { cmdOf, rankOf, leadCap, commander, lead, cmdView, famCmdView, PERS_CMD };
