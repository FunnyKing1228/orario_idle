'use strict';
// 強化放祝福石：「放到 100%」只放剛好需要的顆數，多送的伺服器也不收（使用者 12-08：全放應該是放到 100%，不是全部放進去浪費）
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_bless_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), I = require(ROOT + '/src/items');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('bl', 'bl', 'sword'); c.loc = { town: true }; c.money = 1e9;
let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const it = I.makeItem(R, { slot: 'weapon', band: 3, q: 'rare', f: 5 }); it.plus = 3; c.inv.push(it);
const need = (n) => { let b = 0; while (I.enhRate(it, n, b) < 1 - 1e-9) b++; return b; };
const nb = need(10);
t('10 顆強化石時，要幾顆祝福石才 100%', nb > 0 && nb < 25 && I.enhRate(it, 10, nb) >= 1 - 1e-9 && I.enhRate(it, 10, nb - 1) < 1, nb);
// 前端的算法跟伺服器一樣
{ const src = fs.readFileSync(ROOT + '/public/app.js', 'utf8'); const f = new Function(src.match(/function enhRateC[\s\S]*?\n}\n/)[0] + src.match(/function needB[^\n]*\n/)[0] + 'return needB;')();
  t('前端「放到 100%」的顆數一樣', f(it, 10) === nb, [f(it, 10), nb]);
  t('前端：強化石少放，祝福石要多放', f(it, 1) > nb); }
// 送 25 顆，只收需要的
c.ws.enh = 100; c.ws.bless = 58;
const dir = I.dirsOf(it.slot)[0];
c.log = [];
t('強化成功（100%）', E.enhance(c, it.id, dir, 10, 25) == null && it.plus === 4);
t('強化日誌帶【工坊】', c.log.some((l) => /【工坊】/.test(l.s) && /強化成功/.test(l.s)), c.log.map((l) => l.s));
t('只收需要的祝福石', c.ws.bless === 58 - nb, [c.ws.bless, nb]);
// 不夠 100% 時照送的收
{ const b0 = c.ws.bless; E.enhance(c, it.id, dir, 1, 2); t('不到 100%：照放的收', c.ws.bless === b0 - 2, [b0, c.ws.bless]); }
c.log = []; t('買強化石日誌帶【工坊】', E.buyStone(c, 'enh', 2) == null && c.log.some((l) => /【工坊】/.test(l.s) && /強化石/.test(l.s)), c.log.map((l) => l.s));
console.log(`bless: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
