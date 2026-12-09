'use strict';
// 稱號總表：各系統存在 c.wd 的稱號，眷族頁一次列出來（不加能力，只是名字）
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-titles-'));
const E = require('../src/engine'), WM = require('../src/world');
const world = { chars: {} }; E.H.run('worldLoad', dir, world); WM.ensure();
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const c = E.newChar('tt', '稱號測', 'sword'); c.online = true; c.lastSeen = Date.now(); world.chars.tt = c;
E.command(c, { a: 'w_join', k: 'hestia' });
const hv = () => WM._pvp.heavyView(c);
t('沒有稱號時是空清單', Array.isArray(hv().allT) && hv().allT.length === 0, hv().allT);
const d = c.wd;
d.b50T = ['深層營地的旅人']; d.escT = ['可靠的護衛']; d.xenT = ['地下的朋友', '帶禮物下來的人']; d.rivalT = ['黑角的對手'];
d.whimDT = ['聽懂神意的人']; d.whimT = ['爐火的孩子']; d.acT = ['阿爾提納的客座講師']; d.schT = ['學區教官認可']; d.rvT = ['守過里維拉的人']; d.pexpT = ['遠征的腳印']; d.nmT = ['追傳聞的人']; d.packT = ['找回背包的人']; d.odT = ['接過委託的鍛冶']; d.ecoT = ['趕走過區域之主的人']; d.mixT = ['調過藥的人']; d.warT = ['走過鬥技場的人']; d.ver++;
const L = hv().allT;
t('十六個欄位的稱號全部列出', L.length === 17, L);
t('每個都有來源', L.every((x) => x.t && x.n));
t('來源對得上', L.find((x) => x.t === '黑角的對手').n === '黑角' && L.find((x) => x.t === '走過鬥技場的人').n === '戰爭' && L.find((x) => x.t === '守過里維拉的人').n === '里維拉', L);
{ const P = E.H.api.plate(c); t('名牌：Lv 和全部稱號', /^Lv\.1/.test(P) && P.includes('黑角的對手') && P.includes('爐火的孩子') && P.includes('學區教官認可'), P);
  d.alias = '白兔'; t('名牌：有二つ名時寫出來', E.H.api.plate(c).includes('『白兔』'), E.H.api.plate(c)); d.alias = '';
  const c2 = E.newChar('tt2', '沒稱號', 'spear'); t('名牌：沒稱號就只有 Lv', E.H.api.plate(c2) === 'Lv.1', E.H.api.plate(c2)); }
t('伺服器「這裡的人」帶名牌', /tip: E\.H\.api\.plate/.test(fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8')));
t('畫面：名牌放在 title', /p\.tip \? ` title=/.test(fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8')));
t('二つ名不混進來', !L.some((x) => x.t === (d.alias || '__')));
// 防呆：程式裡所有「d.xxxT = d.xxxT || []」的稱號欄位都要在總表裡
const ROOT = path.join(__dirname, '..'), src = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
const fields = [...new Set([...src.matchAll(/d\.(\w+T) = d\.\1 \|\| \[\]/g)].map((m) => m[1]))];
const listed = (fs.readFileSync(path.join(ROOT, 'src', 'world.js'), 'utf8').match(/const ALL_T = \[(.*)\];/) || ['', ''])[1];
t('找得到稱號欄位', fields.length >= 6, fields);
for (const f of fields) t(`稱號欄位 ${f} 有在總表裡`, listed.includes(`'${f}'`), listed);
t('手冊有「稱號」', /\['稱號', '/.test(fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8')));
fs.rmSync(dir, { recursive: true, force: true });
console.log(`titles: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
