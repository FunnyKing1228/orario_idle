'use strict';
// 聊天室的廣播分類（冒險者／神會／世界）、神會的 NPC 二つ名合成一句、戰報的組合技開關
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_chatf_tmp';
const fs = require('fs'); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/engine'), H = require(ROOT + '/hooks'), WM = require(ROOT + '/world');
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
t('新聞欄仍然一人一則', W.news.length - nNews === 1 + 9, W.news.length - nNews);
// 只有 1 位：不寫「等」
W.denQ = [{ t: 'npc', id: ns[0].id, lv: ns[0].lv }]; ns[0].alias = null; out.length = 0; WM._alias.denatus();
t('只有 1 位：一句、沒有「等」', out.length === 2 && !out[1].s.includes('等'), out.map((o) => o.s));
// 前端：開關都在
const html = fs.readFileSync(ROOT + '/public/index.html', 'utf8'), app = fs.readFileSync(ROOT + '/public/app.js', 'utf8'), css = fs.readFileSync(ROOT + '/public/style.css', 'utf8');
for (const k of ['chat', 'adv', 'den', 'w']) t(`聊天室開關 ${k}`, html.includes(`data-cf="${k}"`) && css.includes(`#chat.no-${k} .cf-${k}`));
t('戰報的組合技開關', html.includes('data-f="combo"') && css.includes('#log.no-combo .combo') && /'combo', 'ally'/.test(app));
const srv = fs.readFileSync(ROOT + '/server.js', 'utf8');
t('server：廣播帶分類，預設 adv', /c: c \|\| 'adv'/.test(srv) && /setEmit\(\(s, c\) => say\('news', '', s, c\)\)/.test(srv));
console.log(`chatf: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
