'use strict';
// 醉鹿亭活人酒館（請全場乾杯 w_round、吧台近況閒聊 w_chat）、傳奇名片資料 legend、光影與前端語法檢查
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tavern-alive-t-'));
const ROOT = path.join(__dirname, '..');
const E = require(ROOT + '/src/engine');
const WM = require(ROOT + '/src/world');
const H = require(ROOT + '/src/hooks');

let ok = 0, bad = 0;
const t = (n, cond, info) => { if (cond) ok++; else { bad++; console.error('FAIL', n, info === undefined ? '' : info); } };

const world = { chars: {} };
H.run('worldLoad', process.env.DATA_DIR, world);
WM.ensure();

const c = E.newChar('tv1', '歐拉麗旅人', 'sword');
world.chars[c.id] = c;
c.online = true; c.loc = { town: true }; c.money = 50000; c.maxFloor = 55;
c.floorKills = { 1: 500, 50: 1200 };
c.rival = { n: 6, w: 6, l: 0, k: 2.5, log: [] };
E.command(c, { a: 'w_pick', fam: 'hestia' });

// 放 6 位 NPC 進酒館
const guests = WM.W.npcs.filter((n) => !n.dead).slice(0, 6);
for (const n of guests) n.st = 'tav';
const m0 = c.money;
const affBeforeAll = Object.fromEntries(guests.map((n) => [n.id, c.wd.aff[n.id]]));

// 1. 豪爽請全場乾杯（w_round）
const err1 = E.command(c, { a: 'w_round' });
t('請全場乾杯成功', err1 === null, err1);
t('扣款正確（6×80 = 480）', c.money === m0 - 480, { m0, now: c.money });
t('全場客人都認識且好感已更新', guests.every((n) => c.wd.met[n.id] && c.wd.aff[n.id] != null));
const hv1 = E.view(c).wh;
t('畫面有乾杯卡且含 3 位回應', hv1.tavToast && hv1.tavToast.n === 6 && hv1.tavToast.lines.length === 3, hv1.tavToast);
t('乾杯台詞零「他／她」', hv1.tavToast.lines.every((x) => !/[他她]/.test(x.text)), hv1.tavToast.lines);
t('≥5 人包場上全城新聞', WM.W.news.some((x) => /包下了全場 6 人/.test(x.s)), WM.W.news.slice(-3));
t('同一世界日不能重複請全場', typeof E.command(c, { a: 'w_round' }) === 'string');

// 2. 坐下來聊兩句近況（w_chat）
const g0 = guests[0];
const affBefore = c.wd.aff[g0.id] || 0;
const mBeforeChat = c.money;
const errChat = E.command(c, { a: 'w_chat', id: g0.id });
t('跟熟人聊近況成功且免費', errChat === null && c.money === mBeforeChat, { errChat, mBeforeChat, now: c.money });
t('聊天提升好感度', (c.wd.aff[g0.id] || 0) > affBefore, { before: affBefore, after: c.wd.aff[g0.id] });
const hv2 = E.view(c).wh;
t('畫面有吧台閒聊泡泡且無「他／她」', hv2.tavChat && hv2.tavChat.n === g0.n && !/[他她]/.test(hv2.tavChat.text), hv2.tavChat);
t('同一天不能跟同一個人重複聊', typeof E.command(c, { a: 'w_chat', id: g0.id }) === 'string');

// 3. 傳奇名片資料（legend）
t('legend 傳回完整冒險者生涯摘要',
  hv2.legend && hv2.legend.kills === 1700 && hv2.legend.maxF === 55 && hv2.legend.rivalW === 6 && hv2.legend.famN,
  hv2.legend);

// 4. 前端光影與名片掛點檢查
const html = fs.readFileSync(ROOT + '/public/index.html', 'utf8');
const css = fs.readFileSync(ROOT + '/public/style.css', 'utf8');
const wui = fs.readFileSync(ROOT + '/public/world_ui.js', 'utf8');
t('index.html 含傳奇名片鈕與彈窗', html.includes('id="legendBtn"') && html.includes('id="legendModal"'));
t('style.css 含日夜與十層區氛圍規則', css.includes('data-tod="dusk"') && css.includes('data-band="rivira"') && css.includes('data-band="starfall"'));
t('world_ui.js 含請全場／聊兩句／複製名片', wui.includes('w_round') && wui.includes('w_chat') && wui.includes('lgCopy'));

console.log(`tavern_alive: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
