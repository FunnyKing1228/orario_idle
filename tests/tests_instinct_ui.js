'use strict';
// 在隔離的 VM 載入兩支正式腳本；只替換 DOM、localStorage 與傳輸，不啟動遊戲或讀取玩家資料。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const D = require('../src/artsdata');
const scripts = ['app.js', 'arts_ui.js'].map((name) => new vm.Script(fs.readFileSync(path.join(__dirname, '../public', name), 'utf8'), { filename: name }));
const catalog = () => ({
  arts: D.ARTS, order: D.ART_ORDER, spells: D.SPELLS, wtype: { dagger: '短刀', sword: '劍' },
  conds: D.CONDS, acts: Object.fromEntries(Object.entries(D.ACTS).map(([k, v]) => [k, v.n])),
  gmin: D.GAM_MIN, gmax: D.GAM_MAX,
});
const view = () => ({
  lv: 2, loc: { town: true }, ax: {
    wt: 'dagger', mastery: { dagger: 1500 }, sn: [], spells: [], cd: {}, slots: 4, res: 0,
    gam: [{ c: 'always', a: 'guard', x: null }, { c: 'always', a: 'attack', x: null }],
    instinct: { supported: true, active: true, favorite: null, savedCustom: false },
  },
  sess: { secs: 40, kills: 1, val: 4, dealt: 30, taken: 3, faints: 0 },
});
const noop = () => {};
function element() {
  let html = '';
  return {
    children: [], events: {}, details: [], dataset: {}, style: {}, classList: { toggle: noop }, scrollTop: 0, writes: 0,
    addEventListener(type, cb) { (this.events[type] ||= []).push(cb); },
    get innerHTML() { return html; }, set innerHTML(s) {
      html = s; this.writes++;
      this.body = s.includes('class="ax-body"') ? element() : null;
      this.details = Array.from(s.matchAll(/<details([^>]*)><summary>([^<]*)<\/summary>/g), ([, attrs, text]) => ({
        open: /\bopen\b/.test(attrs), dataset: { dk: /data-dk="([^"]+)"/.exec(attrs)?.[1] },
        querySelector: () => ({ textContent: text }),
      }));
    },
    querySelector(sel) {
      if (sel === '.ax-body') return this.body;
      const tab = /^\[data-tab=(\w+)\]$/.exec(sel);
      return tab ? this.children.find(b => b.dataset.tab === tab[1]) : null;
    },
    querySelectorAll(sel) { return sel === 'details' ? this.details : []; },
    insertBefore(child) { this.children.push(child); },
  };
}
// 從真正渲染出的標記挑選控件，再讓正式事件委派找它（不直接呼叫命令處理函式）。
function target(html, attr, value, index) {
  for (const [tag] of html.matchAll(/<(?:select|button)\b[^>]*>/g)) {
    const dataset = Object.fromEntries(Array.from(tag.matchAll(/\bdata-([\w-]+)(?:="([^"]*)")?/g), ([, k, v]) => [k, v || '']));
    if (!(attr in dataset) || (value !== undefined && dataset[attr] !== value) || (index !== undefined && dataset.i !== String(index))) continue;
    return { dataset, disabled: /\sdisabled\b/.test(tag), closest(sel) {
      return sel.split(',').some(s => { const m = /^\[data-([\w-]+)\]$/.exec(s); return m && m[1] in dataset; }) ? this : null;
    } };
  }
  assert.fail('畫面沒有這個控件：' + attr + '=' + value);
}
function fixture(remember = 'gam') {
  const ids = {}, local = new Map([['oi_axsub', remember]]), sent = [];
  const get = k => ids[k] ||= element();
  get('tab-act').parentNode = { appendChild(pg) { ids[pg.id] = pg; } };
  for (const tab of ['act', 'sess', 'forge', 'book']) { const b = element(); b.dataset.tab = tab; get('tabs').children.push(b); get('tab-' + tab); }
  const document = { body: element(), createElement: element, getElementById: get, addEventListener: noop,
    querySelectorAll: sel => sel === '.tabpage' ? Object.entries(ids).filter(([k]) => k.startsWith('tab-')).map(([, pg]) => pg) : [] };
  const env = vm.createContext({ document, location: { search: '' }, URLSearchParams, setTimeout: noop, addEventListener: noop,
    localStorage: { getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, v) },
    transmit: s => sent.push(JSON.parse(s)), console: { error(e) { throw e; } },
  });
  env.window = env;
  for (const script of scripts) script.runInContext(env);
  const run = s => vm.runInContext(s, env);
  run('ws = { readyState: 1, send: transmit }');
  const v = env.snap = view();
  function open(k) {
    const b = get('tabs').children.find(b => b.dataset.tab === k);
    b.closest = () => b; get('tabs').onclick({ target: b });
  }
  // 與 render(m) 相同：先畫目前分頁，再通知目錄等常駐處理器。
  function tick(cat) {
    if (cat) v.artsCat = cat; else delete v.artsCat;
    run('V = snap; renderTab(V); for (const f of EXT.always) f(V, {})');
  }
  const pg = get('tab-arts'), html = () => pg.body.innerHTML;
  function event(type, attr, value, input, index) {
    const b = target(pg.innerHTML + html(), attr, value, index); b.value = input;
    for (const f of document.body.events[type]) f({ target: b });
  }
  return { v, sent, pg, html, get, open, tick, event, run };
}
let pass = 0, fail = 0;
function test(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.error('FAIL', name, e.stack); } }
test('短刀首次進戰技，不被舊的子頁偏好帶走；沒學招也能不指定', () => {
  const f = fixture('sty'); f.v.ax.mastery.dagger = 0;
  f.open('arts'); f.tick(); assert.match(f.pg.innerHTML, /讀取中/);
  f.tick(catalog()); assert.match(f.html(), /短刀自動出招/); assert.match(f.html(), /現在還沒有短刀招式/);
  assert.match(f.html(), /value="" selected>不指定/); assert.doesNotMatch(f.html(), /data-gx|連刺/);
  assert.deepEqual(f.sent, [{ t: 'cmd', a: 'artscat' }]);
});
test('只列主手已學的短刀招式；熟練變更即更新，冷卻倒數不重建選單', () => {
  const f = fixture(); f.v.ax.sn = ['g_bash']; f.v.ax.spells = ['spark']; f.v.ax.mastery.sword = 5000;
  f.open('arts'); f.tick(catalog());
  assert.match(f.html(), /連刺/); assert.match(f.html(), /影縫/);
  assert.doesNotMatch(f.html().split('magbox')[0], /背刺|盾牌猛擊|火花|斬鐵/);
  const writes = f.pg.body.writes;
  f.v.ax.cd.d_pin = 4; f.tick(); assert.equal(f.pg.body.writes, writes);
  f.v.ax.mastery.dagger = 4000; f.tick(); assert.match(f.html(), /背刺/);
});
test('選與清除拿手技各只送一條命令，以回傳狀態為準', () => {
  const f = fixture(); f.open('arts'); f.tick(catalog());
  f.event('change', 'axfavorite', undefined, 'd_pin'); f.v.ax.instinct.favorite = 'd_pin'; f.tick();
  assert.match(f.html(), /value="d_pin" selected>影縫/);
  f.event('change', 'axfavorite', undefined, 's_iron'); // 不是下拉選項
  f.event('change', 'axfavorite', undefined, ''); f.v.ax.instinct.favorite = ''; f.tick();
  assert.match(f.html(), /value="" selected>不指定/);
  assert.deepEqual(f.sent, [
    { t: 'cmd', a: 'instinctFavorite', k: 'd_pin', wt: 'dagger' },
    { t: 'cmd', a: 'instinctFavorite', k: '', wt: 'dagger' },
  ]);
});
test('舊手排直接顯示原順序；來回切模式都不送清單，進階能調順序', () => {
  const f = fixture(); Object.assign(f.v.ax.instinct, { active: false, savedCustom: true });
  const old = JSON.stringify(f.v.ax.gam); f.open('arts'); f.tick(catalog());
  assert.match(f.html(), /正在照你手排的清單/);
  f.event('click', 'axmode', 'auto'); f.v.ax.instinct.active = true; f.tick();
  assert.match(f.html(), /已保留你手排的清單/); assert.doesNotMatch(f.html(), /data-gx/);
  f.event('click', 'axmode', 'advanced'); f.v.ax.instinct.active = false; f.tick();
  assert.deepEqual(f.sent, [
    { t: 'cmd', a: 'instinctMode', on: true, wt: 'dagger' },
    { t: 'cmd', a: 'instinctMode', on: false, wt: 'dagger' },
  ]);
  assert.match(f.html(), /value="guard" selected/); assert.match(f.html(), /value="attack" selected/);
  f.event('click', 'axg', 'up', undefined, 1);
  assert.deepEqual(f.sent[2], { t: 'cmd', a: 'gam', list: [f.v.ax.gam[1], f.v.ax.gam[0]] });
  assert.equal(JSON.stringify(f.v.ax.gam), old);
});
test('短刀仍能開武技子頁，再進戰技回到戰術', () => {
  const f = fixture(); f.open('arts'); f.tick(catalog()); f.event('click', 'axtop', 'study'); f.event('click', 'axsub', 'art'); // Z：武技、魔法、流派收進「研究」
  assert.match(f.html(), /短刀的武技/); f.tick(); assert.match(f.html(), /短刀的武技/);
  f.open('sess'); f.open('arts'); assert.match(f.html(), /我的拿手技/);
});
test('恢復預設與切換分開：重設要確認；取消不會送指令', () => {
  const f = fixture(); f.v.ax.instinct.active = false;
  f.open('arts'); f.tick(catalog());
  f.run('var question; window.confirm = text => { question = text; return false; }');
  f.event('click', 'axg', 'reset'); assert.match(f.run('question'), /取代手排清單、清除短刀的拿手技/);
  assert.deepEqual(f.sent, []);
  f.run('window.confirm = () => true'); f.event('click', 'axg', 'reset');
  assert.deepEqual(f.sent, [{ t: 'cmd', a: 'gamreset' }]);
});
test('長劍也走自動出招；進階清單可編排，子頁記憶仍在', () => {
  const f = fixture('art'); f.v.ax.wt = 'sword';
  f.v.ax.instinct = { supported: true, active: true, favorite: null, savedCustom: false };
  f.v.ax.mastery = { sword: 1500, dagger: 0 };
  f.open('arts'); f.tick(catalog()); assert.match(f.html(), /劍自動出招|我的拿手技/);
  f.event('click', 'axtop', 'study'); f.event('click', 'axsub', 'art'); assert.match(f.html(), /劍的武技/);
  f.event('click', 'axtop', 'gam'); assert.match(f.html(), /我的拿手技/);
  f.event('click', 'axmode', 'advanced'); f.v.ax.instinct.active = false; f.tick();
  assert.match(f.html(), /data-gx/);
  f.event('change', 'gx', 'a', 'flee', 0); assert.equal(f.sent.at(-1).list[0].a, 'flee');
});
test('無戰況、無正數紀錄不加區塊；戰況單獨出現也顯示並轉義', () => {
  const f = fixture(); f.open('sess'); f.tick(catalog()); const pg = f.get('tab-sess');
  assert.doesNotMatch(pg.innerHTML, /本趟戰技/);
  Object.assign(f.v.sess, { artsMoment: '  ', artUses: { d_pin: 0 } }); f.tick(); assert.doesNotMatch(pg.innerHTML, /本趟戰技/);
  f.v.sess.artsMoment = '<影縫>打斷了「突擊」'; f.tick();
  assert.match(pg.innerHTML, /&lt;影縫&gt;打斷了「突擊」/); assert.doesNotMatch(pg.innerHTML, /出招次數|<影縫>/);
  f.v.sess = null; f.tick(); assert.match(pg.innerHTML, /還沒下過地下城/); assert.doesNotMatch(pg.innerHTML, /本趟戰技/);
});
test('本趟先到、目錄後到：次數用招式名，無原始 ID，更新後保留展開', () => {
  const f = fixture(); f.v.sess.artUses = { d_twin: 2, d_pin: 1, d_back: 0, '<舊招>': 3 };
  f.open('sess'); f.tick(); const pg = f.get('tab-sess');
  assert.doesNotMatch(pg.innerHTML, /d_pin|本趟戰技/);
  const cat = catalog(); cat.arts = { ...cat.arts, d_pin: { ...cat.arts.d_pin, n: '影縫<&>' } }; f.tick(cat);
  assert.match(pg.innerHTML, /連刺<\/span><span>2 次/); assert.match(pg.innerHTML, /影縫&lt;&amp;&gt;<\/span><span>1 次/);
  assert.doesNotMatch(pg.innerHTML, /d_pin|d_twin|背刺|舊招/); assert.equal(pg.details.length, 1); assert.equal(pg.details[0].open, false);
  pg.details[0].open = true; f.v.sess.artUses.d_twin++; f.tick();
  assert.match(pg.innerHTML, /連刺<\/span><span>3 次/); assert.equal(pg.details[0].open, true);
  f.v.sess.artUses = {}; f.tick(); assert.doesNotMatch(pg.innerHTML, /本趟戰技|出招次數/);
});
test('手冊保留原戰術條目並說明自動出招、拿手技和進階規則', () => {
  const f = fixture(), manual = f.run('RULES');
  assert.match(manual, /<summary>戰術清單<\/summary>/); assert.match(manual, /<summary>自動出招<\/summary>/);
  assert.match(manual, /我的拿手技/); assert.match(manual, /各自記住/);
  assert.match(manual, /七種主武器/); assert.match(manual, /弓、拳套/);
  assert.match(manual, /<summary>魔劍武器<\/summary>/); assert.match(manual, /七種武器（含弓、拳套、法杖）/);
});
process.exitCode = fail ? 1 : 0;
console.log(`${pass} 通過，${fail} 失敗`);
