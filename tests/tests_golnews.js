'use strict';
// 遠征隊在嘆息大廳過不去：同一支遠征同一種原因只上一次新聞、原因要寫對（以前每三小時發一則「裡面有冒險者在打」，
// 但多數其實是打不過或在重生窗口裡，48 小時洗了近 300 則）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_golnews_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
require(ROOT + '/src/engine'); const H = require(ROOT + '/src/hooks'), Wm = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
Wm.ensure(); const W = Wm.W;
let why = 'lose', calls = 0;
const real = H.api.boss;
H.api.boss = { alive: () => true, killByNpc() { calls++; this.npcNo = why; return why === 'win'; } };
const news = () => W.news.filter((n) => /遠征隊在嘆息大廳/.test(n.s)).map((n) => n.s);
W.exp = { loki: { st: 'away', g17: false, passAt: 0, at: 999 } };
const n0 = news().length;
for (let i = 0; i < 4; i++) { W.exp.loki.passAt = 0; Wm._exp.expHour(); }
t('打不過：重試了好幾次', calls === 4, calls);
t('打不過：只上一則新聞', news().length - n0 === 1, news().slice(n0));
t('打不過：寫的是被逼退，不是「裡面有人在打」', /被歌利亞逼退/.test(news().slice(-1)[0] || ''), news().slice(-1));
why = 'busy'; W.exp.loki.passAt = 0; Wm._exp.expHour(); W.exp.loki.passAt = 0; Wm._exp.expHour();
t('有冒險者在打：另一種原因，再上一則（也只一則）', news().length - n0 === 2 && /裡面有冒險者正在跟歌利亞打/.test(news().slice(-1)[0]), news().slice(n0));
why = 'grace'; const g0 = news().length; W.exp.loki.passAt = 0; Wm._exp.expHour();
t('剛重生的窗口：不發新聞', news().length === g0);
// 下一支遠征重新算
W.exp.loki = { st: 'away', g17: false, passAt: 0, at: 999 }; why = 'lose'; const x0 = news().length; Wm._exp.expHour();
t('下一支遠征：又可以發一次', news().length - x0 === 1);
t('出發時會清掉紀錄', /e\.g17 = false; e\.golNews = null;/.test(fs.readFileSync(ROOT + '/src/world.js', 'utf8')));
H.api.boss = real;
console.log(`golnews: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
