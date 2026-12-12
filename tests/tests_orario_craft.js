'use strict';
// 歐拉麗精緻體驗合集測試：
// 1. 巴別塔 70 層迷宮垂直斷面圖（dmapView）
// 2. 歐拉麗年代記（全城編年史＋個人軌跡＋存檔重載）
// 3. 眷族據點戰利品陳列牆（跨眷族參觀）＋主神客廳日常
// 4. 地城短篇抉擇奇遇（8 種奇遇＋伏筆回城謝禮＋逾時不卡掛機）
// 5. 引路人契約（邀約、見面禮、Lv.2 雙邊畢業獎賞與年代記寫入）
// 6. 前端掛點與零他／她檢查
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
process.env.DATA_DIR = __dirname + '/P_orario_craft_tmp';
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
for (const f of fs.readdirSync(process.env.DATA_DIR)) fs.unlinkSync(path.join(process.env.DATA_DIR, f));

const E = require(ROOT + '/src/engine');
const H = require(ROOT + '/src/hooks');
const CH = require(ROOT + '/src/chronicle');
const MN = require(ROOT + '/src/mentor');
const CU = require(ROOT + '/src/curio');

let ok = 0, bad = 0;
const t = (name, cond, info = '') => {
  if (cond) ok++;
  else { bad++; console.log('FAIL:', name, info); }
};

const world = { chars: {} };
const mk = (id, name, wep = 'sword') => {
  const c = E.newChar(id, name || id, wep);
  c.online = true; c.lastSeen = Date.now(); c.log = [];
  world.chars[id] = c;
  return c;
};

const vet = mk('vet1', '前輩阿爾', 'sword');
vet.lv = 5; vet.maxFloor = 55; vet.loc = { f: 52, zone: 'main' };
Object.assign(vet.wd, { fam: 'hestia', alias: '白兔' });

const rook = mk('rook1', '新星小明', 'dagger');
rook.lv = 1; rook.maxFloor = 3; rook.loc = { town: true };
Object.assign(rook.wd, { fam: 'loki' });

H.run('worldLoad', process.env.DATA_DIR, world);

// 1. 70 層迷宮垂直斷面圖
{
  const dm = CH.dmapView(vet);
  t('斷面圖涵蓋 14 個樓層帶（B0–B70）', dm.bands.length === 14 && dm.bands[0].lo === 0 && dm.bands.at(-1).hi === 70);
  const cry = dm.bands.find((b) => b.id === 'crystal');
  const town = dm.bands.find((b) => b.id === 'town');
  t('斷面圖正確標示玩家與朋友即時位置', cry && cry.here && cry.ppl.some((p) => p.me) && town && town.ppl.some((p) => p.n === '新星小明'));
  t('斷面圖標示樓層主狀態', dm.bands.filter((b) => b.bossF).every((b) => b.boss && typeof b.boss.alive === 'boolean'));
  const star = dm.bands.find((b) => b.id === 'starfall');
  t('未抵達深層顯示未解鎖', star && !star.unlocked);
}

// 2. 歐拉麗年代記＋持久化
{
  H.run('enterFloor', vet, 60, 'main');
  H.run('bossDown', 17);
  E.command(vet, { a: 'chron_open' });
  const v = E.view(vet);
  t('全城年代記收錄首達與討伐里程碑', v.chron && v.chron.world.some((x) => x.k === 'wf_60') && v.chron.world.some((x) => x.k === 'wboss_17'));
  t('個人冒險軌跡收錄樓層與等級紀錄', v.chron && v.chron.mine.some((x) => x.k === 'f_60') && v.chron.mine.some((x) => x.k === 'lv_5'));
  H.run('worldSave', process.env.DATA_DIR, world, false);
  t('chronicle.json 存檔落地', fs.existsSync(path.join(process.env.DATA_DIR, 'chronicle.json')));
}

// 3. 據點戰利品陳列牆＋主神客廳日常
{
  t('討伐獲得歌利亞戰利品', CH.awardTrophy(vet, 'gol_horn') === true);
  t('重複獲得同一戰利品不重發', CH.awardTrophy(vet, 'gol_horn') === false);
  const hvVet = CH.trophiesView(vet);
  const hvRook = CH.trophiesView(rook);
  t('自己眷族陳列牆顯示已收藏戰利品', hvVet.gotN >= 1 && hvVet.list.find((x) => x.k === 'gol_horn').got);
  t('其他眷族可以串門子參觀我方陳列牆', hvRook.others.some((o) => o.k === 'hestia' && o.items.some((x) => x.n.includes('歌利亞'))));
  vet.sess = { kills: 10, secs: 60, val: 50000 };
  H.run('town', vet, false);
  t('回城觸發主神客廳日常台詞', !!(vet.godSay && vet.godSay.god && vet.godSay.text.length > 5), JSON.stringify(vet.godSay));
}

// 4. 地城偶發短篇抉擇奇遇＋伏筆回收
{
  t('奇遇共有 8 種', Object.keys(CU.CURIOS).length === 8);
  const c = mk('cur1', '探險者');
  c.lv = 4; c.maxFloor = 45; c.loc = { f: 42, zone: 'main' }; c.state = 'hunt'; c.hunt = true; c.potions = 10; Object.assign(c.wd, { fam: 'hestia' });
  t('觸發受傷冒險者奇遇', CU.trigger(c, 'wounded') && c.curio.ask && c.curio.ask.k === 'wounded');
  t('選擇分藥護送消耗 3 瓶並埋下伏筆', E.command(c, { a: 'curio_act', ch: 'aid' }) === null && c.potions === 7 && !!(c.curio.mem && c.curio.mem.saved));
  // 模擬過了 15 秒後回地面觸發伏筆謝禮
  c.curio.mem.saved.at = Date.now() - 15000;
  const m0 = c.money, b0 = (c.stonesBag && c.stonesBag.bless) || 0;
  H.run('town', c, false);
  t('回城自動觸發伏筆後續謝禮（法利＋祝福石）', c.money > m0 && (c.stonesBag.bless || 0) === b0 + 1 && !c.curio.mem.saved);

  // 異端兒暗號 → 羽毛戰利品
  c.loc = { f: 20, zone: 'main' }; c.potions = 5;
  CU.trigger(c, 'xenos_sig');
  t('異端兒奇遇贈送無名羽飾戰利品', E.command(c, { a: 'curio_act', ch: 'share' }) === null && !!(c.trophies && c.trophies.xenos_plume));

  // 白霧鐘聲 → 深淵靜心 Buff
  c.loc = { f: 45, zone: 'main' };
  CU.trigger(c, 'bell_echo');
  t('遠古鐘聲奇遇給深淵靜心狀態抗性 Buff', E.command(c, { a: 'curio_act', ch: 'listen' }) === null && c.curioBuff && c.curioBuff.k === 'abyss_calm');

  // 逾時不卡掛機
  CU.trigger(c, 'mural');
  c.curio.ask.left = 0.2;
  H.run('dungeonTick', c, E.stats(c));
  t('奇遇逾時自動安全略過不卡掛機', !c.curio.ask);
}

// 5. 引路人契約＋Lv.2 畢業雙邊領獎
{
  const trBefore = E.stats(rook).travel;
  const potBefore = rook.potions;
  t('前輩遞出引路單成功', E.command(vet, { a: 'mentor_offer', to: '新星小明' }) === null);
  t('Lv.1 不能當引路前輩', typeof E.command(rook, { a: 'mentor_offer', to: '前輩阿爾' }) === 'string');
  const mvR = MN.viewOf(rook);
  t('新星收到待簽引路單', mvR.incoming.length === 1);
  t('新星接受引路單並獲得見面禮', E.command(rook, { a: 'mentor_accept', id: mvR.incoming[0].id }) === null && rook.potions >= potBefore + 8);
  t('上層探路筆錄加速移動 +15%', E.stats(rook).travel > trBefore);
  // 升上 Lv.2 觸發雙邊畢業賀禮
  const rb0 = (rook.stonesBag && rook.stonesBag.bless) || 0;
  const vb0 = (vet.stonesBag && vet.stonesBag.bless) || 0;
  const vs0 = (vet.stonesBag && vet.stonesBag.star) || 0;
  rook.lv = 2;
  H.run('update', rook);
  t('門徒升 Lv.2 自動領取畢業賀禮與稱號',
    rook.mentor && rook.mentor.grad && (rook.stonesBag.bless || 0) === rb0 + 3 && rook.mentorTitles.includes('新星門徒'));
  t('前輩同步領取祝福石×5、天石×1、稱號與引路人徽章',
    (vet.stonesBag.bless || 0) === vb0 + 5 && (vet.stonesBag.star || 0) === vs0 + 1
    && vet.mentorTitles.includes('歐拉麗引路人') && !!(vet.trophies && vet.trophies.mentor_crest));
  t('引路畢業寫入全城歐拉麗年代記', CH._state().world.some((x) => x.cat === 'mentor'));
}

// 6. 前端整合與文案淨度（無他／她）
{
  const badPron = (s) => /(?<!其)[他她](?!們)/.test(s.replace(/\/\/.*$/gm, ''));
  for (const f of ['src/chronicle.js', 'src/mentor.js', 'src/curio.js', 'public/orario_craft_ui.js']) {
    t(`${f} 零他／她人稱違規`, !badPron(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  }
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const ui = fs.readFileSync(path.join(ROOT, 'public/orario_craft_ui.js'), 'utf8');
  const wui = fs.readFileSync(path.join(ROOT, 'public/world_ui.js'), 'utf8');
  t('index.html 掛載音效鈕、掉寶高光與 orario_craft_ui.js', html.includes('id="sfxBtn"') && html.includes('id="lootFlash"') && html.includes('orario_craft_ui.js'));
  t('orario_craft_ui.js 具備斷面圖／年代記／引路人／奇遇／新手導覽／音效', ui.includes("OI.tab('dmap'") && ui.includes("OI.tab('chron'") && ui.includes("OI.tab('mentor'") && ui.includes('curioBox') && ui.includes('rookieGuide') && ui.includes('OI.sfx'));
  t('world_ui.js 呈現戰利品陳列牆與主神客廳日常', wui.includes('trophy-wall') && wui.includes('god-say'));
}

console.log(`orario_craft: ${ok} 通過，${bad} 失敗`);
if (bad) process.exit(1);
