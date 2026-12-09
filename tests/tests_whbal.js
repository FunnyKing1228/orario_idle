'use strict';
// 野外大討伐的平衡（12-08）：冒險者戰果平方根遞減、各國輸了更拚（heat），歐拉麗不再穩贏；外國戰爭、切磋大會門檻放寬
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_whbal_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), WM = require(ROOT + '/src/world');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
let seed = 11; E.setRandom(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)); // 固定亂數（以前 60 場的取樣偶爾翻盤）
const world = { chars: {} };
const c = E.newChar('wb', 'wb', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.wb = c;
H.run('worldLoad', process.env.DATA_DIR, world); WM.ensure(); c.wd = c.wd || {}; WM._pvp.lightView(c); c.wd.god = 'hestia';
const W = WM.W, Y = WM._wh, Z = WM._nw, X = WM._nat;
// 打怪記在 pp，不直接加到歐拉麗
const Ev = Y.whW(); Ev.st = 'ann'; Ev.at = W.sec - 1; Y.whHour(); t('開始', Ev.st === 'on' && Ev.pp === 0);
t('開打當下各國就有分數（不會一開始全是 0）', Object.keys(Ev.sc).filter((k) => k !== 'orario').every((k) => Ev.sc[k] > 0) && Ev.sc.orario > 0, Ev.sc);
const base0 = Ev.sc.orario;
c.loc = { f: 20, zone: 'x' }; for (let i = 0; i < 100; i++) Y.whKill(c);
t('戰果記在冒險者那邊', Ev.pp === 300 && Ev.sc.orario === base0, [Ev.pp, Ev.sc.orario]);
const r = Y.whView(c).rank.find((x) => x.k === 'orario'); t('排名照平方根算（基本盤＋冒險者）', Math.abs(r.v - Math.round(base0 + Y.WHT.ppK * Math.sqrt(300))) <= 1, r.v);
t('個人排行照原本的數', Y.whView(c).me.v === 300);
// 長期勝率：不打 0、少量偶爾贏、大量約一半
const rate = (pph) => { const E_ = Y.whW(); E_.heat = 1; E_.lax = 1; seed = 11; let win = 0; const N = 60; for (let i = 0; i < N; i++) { E_.st = 'ann'; E_.at = W.sec - 1; Y.whHour(); for (let h = 0; h < 60 && E_.st === 'on'; h++) { W.sec += WM.HOUR; E_.pp += pph / 48; Y.whHour(); } if (E_.last.pos === 1) win++; } return win / N; };
const r0 = rate(0), r1 = rate(1500), r2 = rate(60000);
t('沒人打：外國有真的國力（12-09），歐拉麗贏不到六成', r0 > .15 && r0 < .6, r0);
t('有人打比沒人打更常贏', r1 >= r0 && r2 > r0, [r0, r1, r2]);
{ // 贏太多：下一次出城的人變少；輸了慢慢回來（使用者 12-09）
  const E2 = Y.whW(); E2.lax = 1; E2.heat = 1; E2.st = 'ann'; E2.at = W.sec - 1; Y.whHour();
  E2.sc.orario = 1e6; W.sec = E2.at; Y.whHour();
  t('大勝之後懶散了（只是小小拉回，最低五成）', E2.lax < 1 && E2.lax >= .5 && E2.last.pos === 1, E2.lax);
  const l0 = E2.lax; E2.st = 'ann'; E2.at = W.sec - 1; Y.whHour(); for (const k of Object.keys(E2.sc)) if (k !== 'orario') E2.sc[k] = 1e7; W.sec = E2.at; Y.whHour();
  t('輸了以後回流一點', E2.last.pos > 1 && E2.lax > l0, [E2.lax, l0]);
  t('懶散有下限', E2.lax >= Y.WH_LAX.min); }
t('少量：有輸有贏', r1 > .1 && r1 < .8, r1);
t('冒險者拚命刷，歐拉麗明顯更常贏', r2 >= r0 + .2, [r0, r2]);
const E_ = Y.whW(); t('heat 在範圍內', E_.heat >= Y.WHT.heatMin && E_.heat <= Y.WHT.heatMax, E_.heat);
// 贏了 heat 上升、輸了下降
{ const e = Y.whW(); e.heat = 1; e.st = 'ann'; e.at = W.sec - 1; Y.whHour(); e.sc.orario = 1e9; Y.whEnd(e); t('贏了各國更拚', e.heat > 1, e.heat);
  t('新聞寫各國不服氣', W.news.slice(-3).some((n) => n.s.includes('不服氣')));
  const h = e.heat; e.st = 'ann'; e.at = W.sec - 1; Y.whHour(); e.sc.rakia = 1e9; Y.whEnd(e); t('輸了各國鬆懈', e.heat < h, [h, e.heat]); }
// 外國戰爭、切磋大會：一般的關係也會發生
const S = X.natW(); S.rakia.rel = -30; S.altena.rel = 20; S.telskyura.rel = 0; S.kaios.rel = 0;
let war = 0, cup = 0; for (let i = 0; i < 300; i++) { W.nw = null; W.nwLast = 0; Z.nwCheck(); if (W.nw) { if (W.nw.kind === 'war') war++; else cup++; } }
t('拉基亞 -30 會宣戰', war > 60, war);
t('阿爾提納 +20 會辦切磋', cup > 30, cup);
console.log(`whbal: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
