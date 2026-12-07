// 跑全部測試：node tests/run.js        （含多人連線 tests_mp，約 150 秒）
//             node tests/run.js --quick（跳過 tests_mp）
//             node tests/run.js nat pvp（只跑指定的）
// 失敗的完整輸出會附加到 tests/fail.log（不進版控），偶發失敗事後可以查。
// 每個測試的暫存資料夾（P_*_tmp）自動建立；失敗的會自動重跑一次（有幾個是機率性的），重跑才過的會標出來。
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const DIR = __dirname, args = process.argv.slice(2), quick = args.includes('--quick');
const only = args.filter((a) => !a.startsWith('--'));
let files = fs.readdirSync(DIR).filter((f) => /^tests_\w+\.js$/.test(f)).sort();
if (only.length) files = files.filter((f) => only.some((o) => f === `tests_${o}.js` || f === o));
else if (quick) files = files.filter((f) => f !== 'tests_mp.js');
// tests_mp 最慢，放最後
files.sort((a, b) => (a === 'tests_mp.js') - (b === 'tests_mp.js'));

const COUNT = /(\d+)\s*(?:通過|pass)[，,\s]*(\d+)\s*(?:失敗|fail)/g;
function once(f) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  for (const d of new Set(src.match(/P_[a-z0-9_]*tmp/g) || [])) fs.mkdirSync(path.join(DIR, d), { recursive: true });
  const r = spawnSync(process.execPath, [f], { cwd: DIR, encoding: 'utf8', timeout: 600e3, maxBuffer: 64 << 20 });
  const out = (r.stdout || '') + (r.stderr || '');
  let m, last = null; COUNT.lastIndex = 0; while ((m = COUNT.exec(out))) last = m;
  const pass = last ? +last[1] : 0, fail = last ? +last[2] : 0;
  const ok = r.status === 0 && !!last && fail === 0;
  const fails = out.split('\n').filter((l) => /^FAIL\b/.test(l)).slice(0, 8);
  const err = !last ? out.split('\n').filter((l) => /Error|at /.test(l)).slice(0, 4) : [];
  if (!ok) fs.appendFileSync(path.join(DIR, 'fail.log'), `\n===== ${new Date().toISOString()} ${f}（exit ${r.status}）\n${out}`); // 偶發失敗留證據
  return { ok, pass, fail, fails, err };
}
let bad = 0, total = 0, flaky = [];
for (const f of files) {
  const t0 = Date.now();
  let r = once(f), retried = false;
  if (!r.ok) { retried = true; const r2 = once(f); if (r2.ok) { flaky.push(f); for (const l of r.fails) console.log('    （第一次）' + l.slice(0, 200)); r = r2; } }
  total += r.pass;
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.ok) console.log(`✓ ${f.padEnd(22)} ${String(r.pass).padStart(3)} 通過  ${sec}s${retried ? '（重跑才過）' : ''}`);
  else { bad++; console.log(`✗ ${f.padEnd(22)} ${r.pass} 通過，${r.fail} 失敗  ${sec}s`); for (const l of [...r.fails, ...r.err]) console.log('    ' + l.slice(0, 200)); }
}
console.log(`\n${files.length} 個檔案、${total} 項通過${bad ? `，${bad} 個檔案失敗` : '，全部通過'}${flaky.length ? `；重跑才過：${flaky.join('、')}` : ''}`);
process.exit(bad ? 1 : 0);
