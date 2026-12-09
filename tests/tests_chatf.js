'use strict';
// 聊天室的廣播分類（冒險者／神會／世界）、神會的 NPC 二つ名合成一句、戰報的組合技開關
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_chatf_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const out = []; E.setEmit((s, c) => out.push({ s, c }));
const world = { chars: {} };
const c = E.newChar('cf', 'cf', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.cf = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure();
const W = WM.W;
// 世界和城市的事件 → w
out.length = 0; H.api.news('【測試】某件城裡的大事', 'nat');
t('世界新聞分類 w', out.length === 1 && out[0].c === 'w', out);
// 冒險者動態（引擎的 emit 沒帶分類）→ 伺服器當 adv；這裡看呼叫端沒亂帶
out.length = 0; H.api.emit(`${c.name} 升到了 Lv.2！`);
t('冒險者動態不帶分類（server 補 adv）', out.length === 1 && out[0].c === undefined, out);
// 神會：五個 NPC 一起命名 → 聊天室只有「召開」＋一句合併
const ns = W.npcs.filter((n) => n.st !== 'dead' && n.fam !== 'thanatos').slice(0, 9);
W.denQ = ns.map((n) => ({ t: 'npc', id: n.id, lv: n.lv }));
const nNews = W.news.length; out.length = 0; WM._alias.denatus();
const den = out.filter((o) => o.c === 'den');
t('神會的廣播都是 den', den.length === out.length, out.map((o) => o.c));
t('聊天室只有 2 句（開會＋合併的名單）', out.length === 2, out.map((o) => o.s));
t('合併那句列出前 6 位、寫總數', out[1] && out[1].s.includes(ns[0].n) && out[1].s.includes('等 9 位') && !out[1].s.includes(ns[8].n), out[1] && out[1].s);
{ const star = ns.filter((n) => n.lv >= 4 || n.boss).length; // 12-09：有名的一人一則，其他合成一則（tests_dennews）
  t('新聞欄：有名的一人一則、其他合成一則', W.news.length - nNews === 1 + star + (star < 9 ? 1 : 0), [W.news.length - nNews, star]); }
// 只有 1 位：不寫「等」
W.denQ = [{ t: 'npc', id: ns[0].id, lv: ns[0].lv }]; ns[0].alias = null; out.length = 0; WM._alias.denatus();
t('只有 1 位：一句、沒有「等」', out.length === 2 && !out[1].s.includes('等'), out.map((o) => o.s));
// 前端：開關都在
const html = fs.readFileSync(ROOT + '/public/index.html', 'utf8'), app = fs.readFileSync(ROOT + '/public/app.js', 'utf8'), css = fs.readFileSync(ROOT + '/public/style.css', 'utf8');
for (const k of ['chat', 'adv', 'den', 'w']) t(`聊天室開關 ${k}`, html.includes(`data-cf="${k}"`) && css.includes(`#chat.no-${k} .cf-${k}`));
t('戰報的組合技開關', html.includes('data-f="combo"') && css.includes('#log.no-combo .combo') && /'combo', 'ally'/.test(app));
const srv = fs.readFileSync(ROOT + '/server.js', 'utf8');
t('server：廣播帶分類，預設 adv', /c: c \|\| 'adv'/.test(srv) && /setEmit\(\(s, c\) => say\('news', '', s, c\)\)/.test(srv));
// 戰報：組合技同一招一分鐘內合併成一行（×N），內容不同也合併、顯示最新的
{ const d = E.newChar('cb', 'cb', 'sword'); d.log = []; d.logSeq = 0;
  E.log(d, 'combo', '◆ 組合技・血宴！樹精 流乾了血，你吸回 41 HP', 'combo:x');
  E.log(d, 'combo', '◆ 組合技・修羅道！修羅道 10 層', 'combo:y');
  E.log(d, 'loot', '擊倒 樹精');
  E.log(d, 'combo', '◆ 組合技・血宴！曼陀羅草 流乾了血，你吸回 38 HP', 'combo:x');
  const L = d.log.filter((l) => l.c === 'combo');
  t('同一招合併：只剩 2 行組合技', L.length === 2, L.map((l) => l.s));
  t('合併後寫最新內容和 ×2', L.some((l) => l.s.includes('曼陀羅草') && l.s.endsWith('（×2）')), L.map((l) => l.s));
  t('合併的那行帶 rep（前端拿掉舊行）', d.log.at(-1).rep > 0);
  d.log.at(-1).t -= 61000; E.log(d, 'combo', '◆ 組合技・血宴！樹精', 'combo:x');
  t('超過一分鐘：另起一行', d.log.filter((l) => l.c === 'combo').length === 3);
  const arts = fs.readFileSync(ROOT + '/src/arts.js', 'utf8');
  t('組合技用招式當合併鍵', /'combo:' \+ k/.test(arts) && /const log = \(c, cls, s, merge\) => E\.log\(c, cls, s, merge\)/.test(arts)); }
console.log(`chatf: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
