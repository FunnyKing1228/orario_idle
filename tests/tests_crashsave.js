'use strict';
// 伺服器出了沒接住的錯：結束前先存檔（不然最多丟 30 秒的進度）
// 用 --require 預載一段「幾秒後丟錯」的程式模擬崩潰，伺服器本身不加測試專用的程式碼
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WS = require(ROOT + '/node_modules/ws');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orario-crash-')), PORT = Number(process.env.ORARIO_CRASH_TEST_PORT || 8796);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const boom = path.join(DIR, 'boom.cjs'), flag = path.join(DIR, 'go');
// 看到 go 這個檔案就在下一個計時器裡丟錯（不是在任何一個 handler 裡，所以沒有人接得住）
fs.writeFileSync(boom, `const fs=require('fs');const iv=setInterval(()=>{if(fs.existsSync(${JSON.stringify(flag)})){clearInterval(iv);throw new Error('模擬崩潰');}},200);`);
(async () => {
  const srv = spawn('node', ['--require', boom, 'server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
  let out = '', code = null; srv.stdout.on('data', (d) => { out += d; }); srv.stderr.on('data', (d) => { out += d; }); srv.on('exit', (c) => { code = c; });
  try {
    let ws = null, v = null;
    for (let i = 0; i < 40 && !v; i++) {
      await sleep(250);
      v = await new Promise((res) => { const w = new WS(`ws://127.0.0.1:${PORT}/ws`); const to = setTimeout(() => { w.terminate(); res(null); }, 4000);
        w.on('error', () => { clearTimeout(to); res(null); }); w.on('open', () => w.send(JSON.stringify({ t: 'hello', token: 'crash01' })));
        w.on('message', (b) => { const m = JSON.parse(b); if (m.t === 'create') w.send(JSON.stringify({ t: 'create', name: '崩潰測試', weapon: 'sword' })); else if (m.t === 's') { clearTimeout(to); ws = w; res(m.v); } }); });
    }
    t('連上、建好角色', !!v);
    const m0 = v.money; ws.send(JSON.stringify({ t: 'cmd', a: 'buy', n: 3 })); await sleep(800); // 買藥：錢變少（不到 30 秒，還沒定時存檔）
    fs.writeFileSync(flag, '1');
    for (let i = 0; i < 40 && code === null; i++) await sleep(100);
    t('崩潰後程式結束（exit 1）', code === 1, code);
    t('印出了沒接住的錯', /沒接住的錯/.test(out) && /模擬崩潰/.test(out), out.slice(-300));
    const f = fs.readdirSync(DIR).find((x) => /^tok_crash01\.json$/.test(x));
    const c = f && JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    t('崩潰前買藥花的錢有存下來', c && c.money < m0 && c.potions > 5, c && `${m0} → ${c.money}・藥 ${c.potions}`);
  } catch (e) { fail++; console.error(e); }
  try { srv.kill(); } catch (_) {}
  await sleep(300); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
