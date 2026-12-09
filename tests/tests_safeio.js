'use strict';
// 存檔壞掉時用 .bak；兩個都壞就把壞檔改名留著，不會在下次存檔時蓋掉備份
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), { readJSON } = require(ROOT + '/src/safeio'), WS = require(ROOT + '/node_modules/ws');
let pass = 0, fail = 0;
const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.error('FAIL', n, info === undefined ? '' : info); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orario-safeio-'));
const quiet = (fn) => { const e = console.error; console.error = () => {}; try { return fn(); } finally { console.error = e; } };
const broken = (d) => fs.readdirSync(d).filter((f) => f.includes('.broken-'));
{ const d = tmp(), f = path.join(d, 'a.json'); t('沒有存檔：回 null', readJSON(f, 'a') === null && !broken(d).length); }
{ const d = tmp(), f = path.join(d, 'a.json'); fs.writeFileSync(f, '{"x":1}'); fs.writeFileSync(f + '.bak', '{"x":0}'); t('主檔好：用主檔', readJSON(f, 'a').x === 1); }
{ const d = tmp(), f = path.join(d, 'a.json'); fs.writeFileSync(f, '{"x":1, 寫到一半'); fs.writeFileSync(f + '.bak', '{"x":0}');
  const v = quiet(() => readJSON(f, 'a')); t('主檔壞了：用 .bak', v && v.x === 0); t('壞掉的主檔改名留著、.bak 還在', !fs.existsSync(f) && broken(d).length === 1 && fs.existsSync(f + '.bak')); }
{ const d = tmp(), f = path.join(d, 'a.json'); fs.writeFileSync(f, '{}'); fs.writeFileSync(f + '.bak', '{"ok":1}');
  const v = quiet(() => readJSON(f, 'a', (x) => { if (!x.ok) throw new Error('不完整'); })); t('主檔讀得到但內容不完整：也用 .bak', v && v.ok === 1); }
{ const d = tmp(), f = path.join(d, 'a.json'); fs.writeFileSync(f, 'xx'); fs.writeFileSync(f + '.bak', 'yy');
  t('兩個都壞：回 null、壞檔改名、.bak 不動', quiet(() => readJSON(f, 'a')) === null && !fs.existsSync(f) && broken(d).length === 1 && fs.readFileSync(f + '.bak', 'utf8') === 'yy'); }

// 伺服器：角色主檔壞了，玩家連上來還是原本的角色（不是被叫去重新建角）
(async () => {
  const DIR = tmp(), PORT = Number(process.env.ORARIO_SAFEIO_TEST_PORT || 8799);
  { process.env.DATA_DIR = DIR; const E = require(ROOT + '/src/engine'); const c = E.newChar('tok_safeio01', '老玩家', 'sword'); c.money = 123456;
    fs.writeFileSync(path.join(DIR, 'tok_safeio01.json.bak'), JSON.stringify(c)); fs.writeFileSync(path.join(DIR, 'tok_safeio01.json'), '{"id":"tok_safeio01","na'); }
  fs.writeFileSync(path.join(DIR, 'world.json'), '{"壞掉'); // 世界也壞了、沒有備份：重新建立世界，伺服器照樣開得起來
  const srv = spawn('node', ['server.js', String(PORT)], { cwd: ROOT, env: { ...process.env, DATA_DIR: DIR, HOST: '127.0.0.1' } });
  let out = ''; srv.stderr.on('data', (d) => { out += d; }); srv.stdout.on('data', (d) => { out += d; });
  try {
    let got = null;
    for (let i = 0; i < 40 && !got; i++) {
      await sleep(250);
      got = await new Promise((res) => { const w = new WS(`ws://127.0.0.1:${PORT}/ws`); const to = setTimeout(() => { w.terminate(); res(null); }, 3000);
        w.on('error', () => { clearTimeout(to); res(null); }); w.on('open', () => w.send(JSON.stringify({ t: 'hello', token: 'safeio01' })));
        w.on('message', (b) => { const m = JSON.parse(b); if (m.t === 'create' || m.t === 's') { clearTimeout(to); w.close(); res(m); } }); });
    }
    t('主檔壞了：連上來直接是原本的角色', got && got.t === 's' && got.v.name === '老玩家' && got.v.money === 123456, got && (got.t + ' ' + (got.v && got.v.name)));
    t('伺服器說了改用備份', /tok_safeio01\.json 讀不到.*改用備份/.test(out), out.slice(-300));
    t('世界壞了也開得起來（重新建立世界）', /world\.json/.test(out) && got && got.t === 's');
  } catch (e) { fail++; console.error(e); }
  srv.kill(); await sleep(300); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
