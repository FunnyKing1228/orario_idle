'use strict';
// 殊勳銘刻：額外流派點最多 +5
const ROOT = require('path').join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_feattp_tmp';
const fs = require('fs'); fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(process.env.DATA_DIR + '/' + f);
const E = require(ROOT + '/src/engine'), H = require(ROOT + '/src/hooks'), Q = require(ROOT + '/src/quest');
const FT = require(ROOT + '/src/feattp');
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };

const world = { chars: {} };
const c = E.newChar('ft', 'ft', 'sword'); c.online = true; c.log = []; c.loc = { town: true }; world.chars.ft = c;
H.run('worldLoad', process.env.DATA_DIR, world);

t('初始沒有殊勳點', (c.tpFeat || 0) === 0 && Q.tpAll(c) === (c.tp || 0));
t('單挑判定：只有自己', FT.isSoloFight(c, { who: { [c.id]: c.name }, dmg: { ['p:' + c.id]: { cid: c.id, d: 10, ally: null } } }));
t('單挑判定：第二人進場不算', !FT.isSoloFight(c, { who: { [c.id]: c.name, x: '別人' }, dmg: {} }));
t('單挑判定：隊友有傷害不算', !FT.isSoloFight(c, { who: { [c.id]: c.name }, dmg: { a: { cid: c.id, d: 5, ally: 'a1' } } }));

FT.onGoliathTop(c);
t('歌利亞第一貢獻 +1', c.tpFeat === 1 && c.featTpGot.golTop && (c.wd.featT || []).includes('嘆息大廳的破壁者'));
t('重複不給', !FT.onGoliathTop(c) && c.tpFeat === 1);
t('tpAll 含殊勳', Q.tpAll(c) === (c.tp || 0) + 2 * ((c.lv || 1) - 1) + 1);

c.b50Arr = 1; FT.catchup(c);
t('補發 B50', c.featTpGot.b50 && c.tpFeat === 2);

c.rival = { n: 5, w: 5, l: 0, k: 1, on: 0 }; FT.catchup(c);
t('補發黑角 5 勝', c.featTpGot.rival5 && c.tpFeat === 3);

FT.onDeepSolo(c, 27);
t('單挑深層王', c.featTpGot.deepSolo && !c.featTpGot.voidSolo && c.tpFeat === 4);
FT.onDeepSolo(c, 60);
t('單挑深淵疊加兩格', c.featTpGot.voidSolo && c.tpFeat === 5);
t('上限 5', Q.tpAll(c) === (c.tp || 0) + 2 * ((c.lv || 1) - 1) + 5);

const V = FT.view(c);
t('畫面五格全亮', V.n === 5 && V.list.every((x) => x.got), V);

console.log(`feattp: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
