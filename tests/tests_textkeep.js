'use strict';
// 網頁端：字沒變就不重寫 textContent（側欄選起來的字不會每秒被清掉）；有變、或原本是多個節點時照常重寫
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
const block = (src.match(/if \(typeof Node !== 'undefined'\) \{ const d = Object\.getOwnPropertyDescriptor\(Node\.prototype, 'textContent'\);[\s\S]*?\} \}\); \}/) || [])[0];
let pass = 0, fail = 0; const t = (n, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL', n, info === undefined ? '' : info); } };
t('app.js 裡有這段', !!block);
// 假的 DOM：只要 textContent 相關的行為
class Node { constructor(type) { this.nodeType = type; this.kids = []; this.writes = 0; } get firstChild() { return this.kids[0] || null; } get lastChild() { return this.kids[this.kids.length - 1] || null; } }
Object.defineProperty(Node.prototype, 'textContent', { configurable: true, enumerable: true,
  get() { return this.nodeType === 3 ? this.data : this.kids.map((k) => k.textContent).join(''); },
  set(v) { this.writes++; if (this.nodeType === 3) { this.data = v; return; } const s = v == null ? '' : String(v); this.kids = s ? [Object.assign(new Node(3), { data: s })] : []; } });
if (block) new Function('Node', block)(Node);
const el = new Node(1);
el.textContent = '新手測試'; const tn = el.firstChild; t('第一次寫入', el.writes === 1 && el.textContent === '新手測試');
el.textContent = '新手測試'; t('同樣的字：不重寫，文字節點還是同一個', el.writes === 1 && el.firstChild === tn, el.writes);
el.textContent = '新手'; t('字變了：照常寫入', el.writes === 2 && el.textContent === '新手');
el.textContent = 15; el.textContent = 15; t('數字也一樣處理', el.writes === 3 && el.textContent === '15', el.writes);
el.textContent = null; t('null 寫成空字串', el.textContent === '' && el.kids.length === 0);
el.textContent = ''; t('空的再寫空的：照常（沒有節點可保留）', el.textContent === '');
const m = new Node(1); m.kids = [Object.assign(new Node(3), { data: 'Lv' }), Object.assign(new Node(3), { data: '.1' })]; const w0 = m.writes;
m.textContent = 'Lv.1'; t('原本是多個節點、字一樣：還是重寫成一個', m.writes === w0 + 1 && m.kids.length === 1, m.kids.length);
// 每秒都會跑到的位置標題、時鐘：先比對再寫（不然整塊每秒拆掉重建）
const wsrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'world_ui.js'), 'utf8');
t('位置標題用 setH', /setH\(\$\('where'\)/.test(src) && !/\$\('where'\)\.innerHTML =/.test(src));
t('世界時鐘用 setH', /setH\(clk,/.test(wsrc) && !/clk\.innerHTML =/.test(wsrc));
console.log(`textkeep: ${pass} 通過，${fail} 失敗`); if (fail) process.exit(1);
