'use strict';
// 祝福石掉落：普通怪不掉；稀有／強化種有機率；公式寫在 reward
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_blessdrop_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const src = fs.readFileSync(ROOT + '/src/engine.js', 'utf8');
t('普通怪（非凶地）機率 0', /m\.boss \? \.12 : m\.elite \? \.08 : m\.rare \? \.05 : az\.den \? \.008 : 0/.test(src));
t('手冊寫一般怪不掉', fs.readFileSync(ROOT + '/public/app.js', 'utf8').includes('一般怪不會掉'));

const c = E.newChar('bd', 'b', 'sword');
c.loc = { f: 5, zone: 'main' }; c.state = 'hunt'; c.ws = {};
c.sess = { kills: 0, val: 0, dealt: 0, taken: 0, faints: 0, secs: 0, start: 0 };
c.floorKills = {}; c.bag = {}; c.book = {};
let s = 1; E.setRandom(() => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; });

const killN = (n, o) => {
  c.ws.bless = 0;
  for (let i = 0; i < n; i++) {
    const m = E.spawn(c, 'goblin'); Object.assign(m, o); m.hp = 0; c.mons = [m]; E.reward(c, m);
  }
  return c.ws.bless || 0;
};

t('普通怪 800 隻不掉', killN(800, {}) === 0);
const rare = killN(800, { rare: true });
t('稀有 800 隻大約 5%（20–70）', rare >= 20 && rare <= 70, rare);
const elite = killN(800, { elite: true });
t('強化種 800 隻大約 8%（40–100）', elite >= 40 && elite <= 100, elite);
t('強化種比稀有多', elite > rare, [elite, rare]);

console.log(`blessdrop: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
