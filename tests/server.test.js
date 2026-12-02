// Runs Code.gs in Node with a small pretend Google Sheet, so the saving logic can be tested without Google.
// node tests/server.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* ---------- a pretend Google Sheets ---------- */
function colNum(a1) { let n = 0; for (const ch of a1) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
function parseA1(a1) {
  const m = /^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(a1);
  const c1 = colNum(m[1]), r1 = m[2] ? +m[2] : 1;
  const c2 = m[3] ? colNum(m[3]) : c1, r2 = m[4] ? +m[4] : (m[2] ? r1 : 1000);
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}
class Sheet {
  constructor(name, book) { this.name = name; this.book = book; this.data = []; this.formulas = {}; this.hidden = false; }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getLastRow() { for (let r = this.data.length; r > 0; r--) if ((this.data[r - 1] || []).some(v => v !== '' && v != null)) return r; return 0; }
  getRange(a, b, c, d) {
    const [r, col, nr, nc] = typeof a === 'string' ? parseA1(a) : [a, b, c || 1, d || 1];
    const sh = this, chain = new Proxy({}, { get: (t, k) => k in api ? api[k] : () => chain });
    const api = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((sh.data[r - 1 + i] || [])[col - 1 + j]) ?? '')),
      setValues: (vals) => {
        if (vals.length !== nr || vals.some(v => v.length !== nc)) throw new Error('setValues size mismatch');
        vals.forEach((rowv, i) => rowv.forEach((v, j) => {
          sh.data[r - 1 + i] = sh.data[r - 1 + i] || [];
          if (typeof v === 'string' && v.startsWith('=')) throw new Error('A name became a formula: ' + v);
          sh.data[r - 1 + i][col - 1 + j] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
        }));
        return chain;
      },
      setValue: (v) => api.setValues([[v]]),
      setFormula: (f) => { sh.formulas[r + ':' + col] = f; return chain; }
    };
    return chain;
  }
  getDataRange() { const n = this.getLastRow(); return this.getRange(1, 1, Math.max(n, 1), 5); }
  hideSheet() { this.hidden = true; return this; }
  setFrozenRows() { return this; } setColumnWidth() { return this; } hideColumns() { return this; }
}
class Book {
  constructor(title) { this.title = title; this.id = 'sheet' + (++Book.n); this.sheets = [new Sheet('Sheet1', this)]; Book.all[this.id] = this; }
  getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getSheets() { return this.sheets; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n, this); this.sheets.push(s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
}
Book.n = 0; Book.all = {};

const logs = [];
let lockFree = true, flushes = 0;
const props = {};
const ctx = {
  SpreadsheetApp: {
    create: t => new Book(t),
    openById: id => { if (!Book.all[id]) throw new Error('not found'); return Book.all[id]; },
    flush: () => { flushes++; }
  },
  LockService: { getScriptLock: () => ({ tryLock: () => { if (!lockFree) return false; lockFree = false; return true; }, releaseLock: () => { lockFree = true; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  Logger: { log: s => logs.push(String(s)) },
  HtmlService: {},
  Date
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'), ctx);

/* ---------- tests ---------- */
let fails = 0;
function check(name, cond, extra) { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) fails++; }
function throws(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
const submit = f => vm.runInContext('submitAnswer', ctx)(f);

// first answer creates the sheet with Summary + Answers
const r1 = submit({ children: ['Emma Singh'], answer: 'half' });
const book = Book.all[props.SHEET_ID];
check('sheet made with Summary and Answers tabs', book && book.sheets.map(s => s.name).join(',') === 'Summary,Answers');
check('first answer saved', r1.ok && book.getSheetByName('Answers').getLastRow() === 2);
check('summary has live formulas', Object.keys(book.getSheetByName('Summary').formulas).length === 5);

// same child again (different spelling) replaces the earlier answer
const r2 = submit({ children: ['  emma   SINGH '], answer: 'full' });
const ans = () => book.getSheetByName('Answers').getDataRange().getValues().slice(1);
check('answering again replaces the old answer', r2.replaced === 1 && ans().filter(r => r[3] === 'Counted').length === 1 && ans()[1][2] === 'No – full day');

// siblings in one go, duplicates in the same answer, too many children
const r3 = submit({ children: ['Liam Brown', 'Ava Brown', 'liam brown', '', 'x'], answer: 'half' });
check('siblings saved once each, blanks and 1-letter names skipped', r3.children.join('|') === 'Liam Brown|Ava Brown');
const many = Array.from({ length: 12 }, (_, i) => 'Kid Number ' + (i + 1));
check('at most 8 children per answer', submit({ children: many, answer: 'half' }).children.length === 8);

// accents and apostrophes match
submit({ children: ["Zoë O'Neil"], answer: 'half' });
const r5 = submit({ children: ['Zoe ONeil'], answer: 'full' });
check('accents and apostrophes still match the same child', r5.replaced === 1);

// a name that looks like a formula stays text
submit({ children: ['=HYPERLINK("x","y")'], answer: 'full' });
check('formula-looking name kept as plain text', ans().some(r => r[1] === '=HYPERLINK("x","y")'));

// problems the page should show
check('no answer chosen is refused', /choose Yes or No/.test(throws(() => submit({ children: ['Mia Chen'] }))));
check('a made-up answer is refused', /choose Yes or No/.test(throws(() => submit({ children: ['Mia Chen'], answer: 'maybe' }))));
check('no name is refused', /child's name/.test(throws(() => submit({ children: ['  '], answer: 'half' }))));
check('missing form is refused', /choose Yes or No/.test(throws(() => submit(null))));
const before = ans().length;
check('spam robot answer is ignored', submit({ children: ['Bot Bot'], answer: 'half', website: 'http://spam' }).ok && ans().length === before);

// busy: when the lock is taken the page gets a "tap Send again" message (the page retries by itself)
lockFree = false;
check('busy moment gives a friendly retry message', /tap Send again/.test(throws(() => submit({ children: ['Noah Park'], answer: 'half' }))));
lockFree = true;

// lock is always released, even after an error inside
const sh = book.getSheetByName('Answers'); const orig = sh.getRange.bind(sh);
sh.getRange = () => { throw new Error('Google hiccup'); };
throws(() => submit({ children: ['Ella Ray'], answer: 'half' }));
sh.getRange = orig;
check('lock released after an error', lockFree === true);

// the built-in 150-answer load test
vm.runInContext('loadTest()', ctx);
const line = logs.find(l => /PASSED|FAILED/.test(l)) || '';
check('load test (150 answers, repeats, siblings, odd names)', /^PASSED/.test(line), line);
check('load test removed its test tab', !book.getSheetByName('Test answers'));

// 1,000 more answers to make sure nothing slows down or breaks
const t0 = Date.now();
for (let i = 0; i < 1000; i++) submit({ children: ['Bulk Child ' + (i % 400)], answer: i % 2 ? 'half' : 'full' });
const counted = ans().filter(r => r[3] === 'Counted').length;
const expected = new Set(ans().map(r => String(r[4]))).size;
check('1,000 more answers: one counted answer per child', counted === expected, counted + ' children, ' + (Date.now() - t0) + ' ms');

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
