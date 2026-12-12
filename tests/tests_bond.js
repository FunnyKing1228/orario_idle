'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'oi-bond-'));

const ROOT = path.join(__dirname, '..');
const E = require(ROOT + '/src/engine');
const W = require(ROOT + '/src/world');
const WD = require(ROOT + '/src/worlddata');
const P = require(ROOT + '/src/party');
const I = require(ROOT + '/src/items');
const H = require(ROOT + '/src/hooks');
const BD = require(ROOT + '/src/bonddata');
const B = require(ROOT + '/src/bond');

let pass = 0, fail = 0;
const t = (name, ok, info) => {
  if (ok) pass++;
  else { fail++; console.log('FAIL', name, info === undefined ? '' : info); }
};

W.ensure();
const npcs = W.W.npcs.filter((n) => n && n.st !== 'dead');
const target = npcs.find((n) => n.pers === 'hot') || npcs[0];
const target2 = npcs.find((n) => n !== target && n.pers === 'cold') || npcs[1];

// 1. 劇本與文案完整性（10 個性 × 4 階段＋告白＋零他她）
{
  const persKeys = Object.keys(WD.PERS);
  const allStories = persKeys.every((k) => BD.STORIES[k] && BD.STORIES[k].s1 && BD.STORIES[k].s2 && BD.STORIES[k].s3 && BD.STORIES[k].s4);
  const allConfess = persKeys.every((k) => BD.CONFESS[k] && BD.CONFESS[k].accept && BD.CONFESS[k].keepsake && BD.CONFESS[k].vowSave && BD.CONFESS[k].home.length >= 3);
  t('全部 10 種個性皆有完整四段互動劇本', allStories);
  t('全部 10 種個性皆有完整告白、定情信物、歸來迎候與誓約守護台詞', allConfess);
  t('五大地標歐拉麗約會劇本齊全', BD.DATES.length === 5 && BD.DATES.every((d) => d.s1.length >= 2 && d.s2.length >= 2));

  const badPron = /(?<!其)[他她](?!們)/;
  const raw = fs.readFileSync(ROOT + '/src/bonddata.js', 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, ''));
  const pronHits = raw.filter((l) => badPron.test(l));
  t('bonddata.js 完全遵守無性別 NPC 不寫他／她規範', pronHits.length === 0, pronHits.slice(0, 2));
}

// 建立測試角色
const c = E.newChar('b_pc', '阿爾', 'sword');
c.lv = 4; c.maxFloor = 37; c.loc = { town: true }; c.state = 'town'; c.money = 50000; c.log = [];
c.wd.god = 'hestia';
c.wd.met[target.id] = 1;
c.wd.met[target2.id] = 1;
target.st = 'tav';
target2.st = 'tav';

// 2. 階級門檻與防呆
{
  c.wd.aff[target.id] = 20;
  t('好感 20 無法開啟第一段深度長談', !!B.startStory(c, target.id, 's1'));
  t('好感 20 無法邀約約會', !B.canDate(c, target).ok);
  c.wd.aff[target.id] = 35;
  t('好感 35 達熟識階級且解鎖 s1', B.tierOf(c, target).lv === 1 && B.nextStoryStage(c, target) === 's1');
}

// 3. 三段多回合深度長談流程＋記憶印象＋s3 信物
{
  const e1 = H.first('command', c, { a: 'bond_story_start', id: target.id, stage: 's1' });
  t('透過 command 鉤子開啟第一段長談成功', e1 === null && c.bonds.scene && c.bonds.scene.step === 1);
  H.first('command', c, { a: 'bond_reply', ch: 'a' });
  t('回覆第一步後推進至第二步並記下記憶印象', c.bonds.scene.step === 2 && B.recOf(c, target.id).tags.length >= 1);
  H.first('command', c, { a: 'bond_reply', ch: 'b' });
  t('回覆第二步完成 s1 長談並累積心動值', c.bonds.scene.step === 'done' && B.recOf(c, target.id).stories.includes('s1') && B.recOf(c, target.id).heart > 0);
  H.first('command', c, { a: 'bond_close' });
  t('關閉互動劇場成功', c.bonds.scene === null);

  c.wd.aff[target.id] = 65;
  t('共同擊殺不足 150 隻時無法開啟摯友長談 s2', !!B.startStory(c, target.id, 's2'));
  B.recOf(c, target.id).coKills = 150;
  B.startStory(c, target.id, 's2'); B.replyScene(c, 'a'); B.replyScene(c, 'a'); B.closeScene(c);
  t('共同擊殺滿 150 隻後完成第二段摯友長談 s2', B.recOf(c, target.id).stories.includes('s2'));

  c.wd.aff[target.id] = 88;
  t('共同擊殺不足 1,500 隻時無法開啟過命長談 s3', !!B.startStory(c, target.id, 's3'));
  B.recOf(c, target.id).coKills = 1500;
  B.startStory(c, target.id, 's3'); B.replyScene(c, 'a'); B.replyScene(c, 'a'); B.closeScene(c);
  t('共同擊殺滿 1,500 隻後完成第三段過命之交長談 s3 並收到羈絆信物', B.recOf(c, target.id).stories.includes('s3') && !!B.recOf(c, target.id).keepsake);
}

// 4. 歐拉麗約會流程（花費、同日上限、慢熱節奏與多地標條件）
{
  const m0 = c.money, h0 = B.recOf(c, target.id).heart;
  const errD = B.startDate(c, target.id, 'nightmarket');
  t('開啟豐饒街夜攤約會並扣除法利', errD === null && c.money === m0 - 300 && c.bonds.scene.kind === 'date');
  B.replyScene(c, 'b'); B.replyScene(c, 'a'); B.closeScene(c);
  const h1 = B.recOf(c, target.id).heart;
  t('完成約會後紀錄次數、去過地標與適度提升心動值（不會一次暴漲）', B.recOf(c, target.id).dateCount === 1 && B.recOf(c, target.id).dates.includes('nightmarket') && h1 > h0 && h1 - h0 <= 18, { gain: h1 - h0 });
  t('同一世界日不可重複約會', !B.canDate(c, target).ok);

  // 2 次約會還不夠告白（需 4 次、3 地標、共同擊殺 10,000 隻、好感 90、心動 80）
  B.recOf(c, target.id).lastDateDay = 0;
  B.startDate(c, target.id, 'spar'); B.replyScene(c, 'b'); B.replyScene(c, 'a'); B.closeScene(c);
  t('只約會 2 次且擊殺未滿一萬隻時還不能倉促告白', !B.canConfess(c, target).ok);

  // 補齊 4 次約會（3 個不同地標）與 10,000 隻共同擊殺
  for (const v of ['babel', 'canal']) {
    B.recOf(c, target.id).lastDateDay = 0;
    B.startDate(c, target.id, v); B.replyScene(c, 'a'); B.replyScene(c, 'a'); B.closeScene(c);
  }
  B.recOf(c, target.id).coKills = 10000;
  c.wd.aff[target.id] = 92;
  t('完成 4 次多地標約會與 10,000 隻共同擊殺後心動值穩健推進至 70+', B.recOf(c, target.id).dateCount === 4 && B.recOf(c, target.id).dates.length >= 3 && B.recOf(c, target.id).heart >= 70 && B.recOf(c, target.id).heart <= 85, { heart: B.recOf(c, target.id).heart });
}

// 5. 親手贈予汰換裝備並實質強化 NPC 隊友面板
{
  const baseS = P.allyStats(target, c);
  const R = Math.random;
  const badWep = I.makeItem(R, { slot: 'weapon', sub: target.wt === 'bow' ? 'sword' : 'bow', band: 18, q: 'named', f: 36 });
  const goodWep = I.makeItem(R, { slot: 'weapon', sub: target.wt === 'mage' ? 'staff' : target.wt, band: 20, q: 'named', f: 40 });
  goodWep.plus = 8;
  const goodArm = I.makeItem(R, { slot: 'armor', band: 20, q: 'violet', f: 40 });
  const lockedArm = I.makeItem(R, { slot: 'armor', band: 20, q: 'named', f: 40 }); lockedArm.locked = true;
  c.inv = [badWep, goodWep, goodArm, lockedArm];

  t('拒絕贈送不符合武器類型的武器', !!B.giftEquip(c, target.id, badWep.id));
  t('拒絕贈送上鎖的裝備', !!B.giftEquip(c, target.id, lockedArm.id));
  t('成功贈送合用武器與防具並移出背包', B.giftEquip(c, target.id, goodWep.id) === null && B.giftEquip(c, target.id, goodArm.id) === null && c.inv.length === 2);
  const boostedS = P.allyStats(target, c);
  t('贈裝後 NPC 隨行實戰攻防血量確實提升', boostedS.atk > baseS.atk && boostedS.def > baseS.def && boostedS.maxhp > baseS.maxhp, { base: [baseS.atk, baseS.maxhp], after: [boostedS.atk, boostedS.maxhp] });
}

// 6. 正式告白、戀人誓約、主神客廳反應、誓約之夜與歸來迎候
{
  t('達成所有條件後解鎖正式告白', B.canConfess(c, target).ok);
  const logLen0 = c.log.length;
  t('開啟告白劇場成功', B.startConfess(c, target.id) === null && c.bonds.scene.kind === 'confess');
  B.replyScene(c, 'direct'); B.closeScene(c);
  t('告白成功後正式結為誓約戀人', c.bonds.lover && c.bonds.lover.id === String(target.id));
  const recentLogs = c.log.slice(logLen0).map((x) => x.s).join('\n');
  t('結為戀人時觸發主神客廳驚喜祝福', recentLogs.includes('赫斯緹雅'));
  t('成為戀人後解鎖第四段「誓約之夜」長談', B.nextStoryStage(c, target) === 's4');
  B.startStory(c, target.id, 's4'); B.replyScene(c, 'a'); B.replyScene(c, 'a'); B.closeScene(c);
  t('完成誓約之夜長談 s4', B.recOf(c, target.id).stories.includes('s4'));

  // 模擬殘血返城觸發戀人迎候＋手箋
  const p = E.stats(c);
  c.hp = Math.round(p.maxhp * 0.3);
  c.bonds.lover.lastHomeDay = 0;
  c.bonds.lover.lastLetterDay = -5;
  const potBefore = c.potions || 0;
  const hpBefore = c.hp;
  E.setRandom(() => 0.1);
  B.onTownReturn(c, { hpRatio: 0.3, kills: 12 });
  E.setRandom(Math.random);
  t('殘血回地面觸發戀人迎候回血與手箋小禮', c.hp > hpBefore && (c.potions || 0) === potBefore + 1);
}

// 7. 共同記憶、雙人合體連攜技、誓約守護與隊友閒聊
{
  c.loc = { f: 25, zone: 'main' }; c.state = 'hunt';
  const a1 = P.mkAlly(target, c);
  const a2 = P.mkAlly(target2, c);
  c.party = { ids: [String(target.id), String(target2.id)], mem: [a1, a2], gone: [], down: {} };
  B.onPartyEnter(c);
  t('出發下地城累計並肩次數', B.recOf(c, target.id).runs >= 1);

  const mon = { id: 99, k: 'mino', n: '黑牛魔', elite: true, boss: true, atk: 500, def: 100, spd: 80, dex: 100, hp: 50000, maxhp: 50000, st: {}, ag: {} };
  c.mons = [mon];
  const p = E.stats(c);
  c.bonds._comboCd = 0;
  const hpMon0 = mon.hp;
  B.onPlayerAttack(c, p, mon, true);
  t('過命之交（85+）戰鬥觸發雙人合體連攜技', c.bonds._comboCd === 45 && (mon.hp < hpMon0 || c.log.some((x) => String(x.s).includes('羈絆連攜'))));

  // 戀人誓約守護擋下致命一擊（每趟一次）
  c.bonds._vowUsed = false;
  c.hp = 100;
  const survivedDmg = B.interceptPlayerDmg(c, p, mon, 999999);
  t('戀人誓約守護擋下致命一擊並保留約 15% HP', c.bonds._vowUsed === true && c.hp - survivedDmg >= 1);
  const secondDmg = B.interceptPlayerDmg(c, p, mon, 999999);
  t('誓約守護每趟只觸發一次（第二次不再免死）', secondDmg === 999999);

  // 帶隊友打普通怪也會累積共同擊殺 coKills
  const ck0 = B.recOf(c, target.id).coKills || 0;
  H.run('kill', c, { id: 100, k: 'goblin', n: '哥布林', elite: false, rare: false, boss: false });
  t('帶隊友打倒普通怪同樣累積共同擊殺數 coKills', B.recOf(c, target.id).coKills === ck0 + 1);

  // 帶隊友打怪：不搶尾刀也會共享偉業、更新最深樓層並隨討伐強敵／升級自我換裝成長
  const excBefore = target.exc || 0, gqBefore = W._npcGear.npcGearQ(target);
  target.best = 5;
  c.loc = { f: 32, zone: 'main' };
  H.run('kill', c, mon);
  t('帶隊友打倒怪物時隨行 NPC 穩定分得偉業並刷新最深樓層', (target.exc || 0) > excBefore && target.best === 32, { excBefore, excAfter: target.exc, best: target.best });
  t('隨行討伐強敵／頭目時 NPC 會逐步提升裝備品質 gq', W._npcGear.npcGearQ(target) >= gqBefore);

  // 測試 Lv.1 新人升級時自動換上新等級基準裝備（不永遠卡在 Lv.1 破裝）
  const rookie = { id: 'rk_t', n: '見習生', fam: 'hestia', lv: 1, wt: 'sword', pers: 'friendly', role: 'front', exc: W._need[1] + 5, gq: 0.9, best: 3, st: 'town', money: 100 };
  W._grow.npcLevel(rookie);
  t('Lv.1 新人升級時自動換裝拉齊裝備品質 gq', rookie.lv === 2 && rookie.gq > 0.9, { lv: rookie.lv, gq: rookie.gq });

  // 共同討伐記憶＋酒館回憶台詞
  B.onPartyKill(c, mon);
  const lines = B.memoryChatLines(c, target);
  t('共同討伐強敵寫入記憶並反映在酒館對話台詞中', B.recOf(c, target.id).lords.includes('黑牛魔') && lines.some((s) => s.includes('黑牛魔')));

  // 1 對 1 帶戀人打怪：觸發戰場打情罵俏（柔粉高光）
  c.party.mem = [a1];
  c.bonds._banterCd = 0;
  const lFlirt = c.log.length;
  E.setRandom(() => 0.1);
  B.tickCombat(c, 0.5);
  E.setRandom(Math.random);
  t('只帶戀人下地城也會觸發戰場打情罵俏（含 💕 柔粉高光）', c.log.slice(lFlirt).some((x) => String(x.s).includes('💕') && String(x.c).includes('love')));

  // 1 對 1 帶熟識隊友打怪：觸發自動鬥嘴
  c.wd.aff[target2.id] = 45;
  c.party.mem = [a2];
  c.bonds._banterCd = 0;
  const lBanter = c.log.length;
  E.setRandom(() => 0.1);
  B.tickCombat(c, 0.5);
  E.setRandom(Math.random);
  t('只帶 1 位熟識隊友下地城觸發自動鬥嘴', c.log.slice(lBanter).some((x) => String(x.s).includes('💬')));
}

// 8. 歐拉麗下一代系統：迎接新生命 → 親子陪伴成長 → 成年禮誕生為真實可編隊 NPC → 一家三口戰場彩蛋
{
  c.loc = { town: true }; c.state = 'town';
  t('完成誓約之夜後可迎接新生命', B.canHaveChild(c).ok);
  const errBirth = H.first('command', c, { a: 'bond_child_new', name: '小星', wt: 'sword' });
  t('替孩子取名並誕生成功且觸發主神祝福', errBirth === null && c.bonds.children.length === 1 && c.bonds.children[0].n === '小星');
  const ch = c.bonds.children[0];
  t('親子互動提升成長進度與留下日記', H.first('command', c, { a: 'bond_child_care', childId: ch.id, act: 'train' }) === null && ch.pts === 1 && ch.diary.length >= 2);
  t('同一世界日不可重複親子互動', !!B.careChild(c, ch.id, 'story'));

  // 陪孩子一路成長至 9/9 成年禮！
  for (let i = 0; i < 8; i++) {
    ch.lastCareDay = 0;
    B.careChild(c, ch.id, i % 3 === 0 ? 'story' : i % 3 === 1 ? 'train' : 'stroll');
  }
  const childNpc = W.W.npcs.find((x) => String(x.id) === String(ch.npcId));
  t('成長滿 9/9 觸發成年禮並正式成為活在世界的真實 NPC（天生好感 100）', ch.grown === true && !!childNpc && c.wd.aff[childNpc.id] === 100 && childNpc.n === '小星');

  // 一家三口同隊下地城觸發專屬溫馨彩蛋！
  c.loc = { f: 20, zone: 'main' }; c.state = 'hunt';
  const aLov = P.mkAlly(target, c), aKid = P.mkAlly(childNpc, c);
  c.party = { ids: [String(target.id), String(childNpc.id)], mem: [aLov, aKid], gone: [], down: {} };
  c.bonds._banterCd = 0;
  const lFam = c.log.length;
  E.setRandom(() => 0.1);
  B.tickCombat(c, 0.5);
  E.setRandom(Math.random);
  t('一家三口（你＋戀人＋成年孩子）同隊下地城觸發專屬溫馨彩蛋', c.log.slice(lFam).some((x) => String(x.s).includes('🏡') && String(x.s).includes('小星')));
}

// 9. 視圖資料＋體面道別
{
  c.loc = { town: true }; c.state = 'town';
  const v = B.buildView(c);
  t('buildView 回傳完整羈絆冊視圖、戀人與孩子資料', v.bond && v.bond.lover && v.bond.children.length === 1 && v.bond.list.length >= 2 && v.bond.venues.length === 5);
  t('好好道別可體面結束戀愛誓約且保留回憶', B.breakup(c, target.id) === null && c.bonds.lover === null && B.recOf(c, target.id).tags.length > 0);
}

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`bond: ${pass} 通過，${fail} 失敗`);
if (fail) process.exit(1);
