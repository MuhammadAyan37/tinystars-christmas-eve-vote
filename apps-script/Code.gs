/**
 * Tiny Stars – Christmas Eve vote
 * --------------------------------
 * A page for Tiny Stars families. Parents type their child's name and choose:
 *   Yes – a half day works (pick-up between 12:00 and 12:30 p.m.)
 *   No  – the family needs a full day of care on Christmas Eve
 *
 * Every answer is saved in one Google Sheet (owned by the account that deploys this):
 *   Summary  – live totals and the list of children for each choice
 *   Answers  – every answer ever sent, newest at the bottom; nothing is ever deleted
 * If a family answers again for the same child, the earlier answer is marked
 * "Replaced by a later answer" and only the latest one is counted.
 *
 * Files in this Apps Script project:
 *   Code.gs     this file (saves answers)
 *   index.html  the page parents see
 *
 * Deploy: Deploy > New deployment > Web app
 *   Execute as:     Me
 *   Who has access: Anyone   (parents do not need a Google account)
 */

const SHEET_TITLE = 'Christmas Eve 2026 – parent answers (Tiny Stars)';
const DAY_LABEL = 'Christmas Eve · Thursday, December 24, 2026';
const CHOICES = {
  half: 'Yes – half day',
  full: 'No – full day'
};
const CHOICE_DETAIL = {
  half: 'A half day works for our family. We can pick up between 12:00 p.m. and 12:30 p.m.',
  full: 'Our family needs a full day of care on Christmas Eve.'
};
const COUNTED = 'Counted';
const REPLACED = 'Replaced by a later answer';
const HEAD = ['Sent', "Child's name", 'Answer', 'Status', 'Match key'];
const MAX_CHILDREN = 8;
const MAX_NAME = 60;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Christmas Eve at Tiny Stars')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/**
 * Called by the page. form = { children: ["Emma Lee", ...], answer: "half" | "full", test: false, website: "" }
 * Returns { ok, children, answer, replaced }.
 */
function submitAnswer(form) {
  form = form || {};
  if (form.website) return { ok: true, children: [], answer: '', replaced: 0 }; // filled in only by spam robots
  const answer = String(form.answer || '');
  if (!CHOICES[answer]) throw new Error('Please choose Yes or No.');
  const names = cleanNames_(form.children);
  if (!names.length) throw new Error("Please type your child's name.");

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Lots of families are answering right now. Please tap Send again.');
  try {
    const sheet = answersSheet_(!!form.test);
    const keys = names.map(matchKey_);
    const last = sheet.getLastRow();
    let replaced = 0;
    if (last > 1) {
      const old = sheet.getRange(2, 4, last - 1, 2).getValues();   // Status, Match key
      const status = old.map(function (r) { return [r[0]]; });
      let changed = false;
      old.forEach(function (r, i) {
        if (r[0] === COUNTED && keys.indexOf(String(r[1])) >= 0) { status[i][0] = REPLACED; replaced++; changed = true; }
      });
      if (changed) sheet.getRange(2, 4, last - 1, 1).setValues(status);
    }
    const now = new Date();
    const rows = names.map(function (n, i) { return [now, sheetText_(n), CHOICES[answer], COUNTED, keys[i]]; });
    sheet.getRange(last + 1, 1, rows.length, HEAD.length).setValues(rows);
    SpreadsheetApp.flush();
    return { ok: true, children: names, answer: answer, replaced: replaced };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- names ---------- */
function cleanNames_(list) {
  const out = [], seen = {};
  (Array.isArray(list) ? list : [list]).slice(0, MAX_CHILDREN).forEach(function (n) {
    const name = String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    const key = matchKey_(name);
    if (key.replace(/[^a-z]/g, '').length < 2 || seen[key]) return;
    seen[key] = true;
    out.push(name);
  });
  return out;
}
/** "  Émma   O'Neil " and "emma oneil" match the same child. */
function matchKey_(name) {
  return String(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
/** A name that starts with = + - or @ would become a formula in the sheet; keep it as plain text. */
function sheetText_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/* ---------- the sheet ---------- */
function spreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* deleted or moved to trash: make a new one */ }
  }
  const ss = SpreadsheetApp.create(SHEET_TITLE);
  props.setProperty('SHEET_ID', ss.getId());
  buildSheet_(ss);
  return ss;
}
function answersSheet_(test) {
  const ss = spreadsheet_();
  const name = test ? 'Test answers' : 'Answers';
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); formatAnswers_(sh); if (test) sh.hideSheet(); }
  return sh;
}
function formatAnswers_(sh) {
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#1E1A38').setFontColor('#F5C451');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 160); sh.setColumnWidth(2, 220); sh.setColumnWidth(3, 150); sh.setColumnWidth(4, 190);
  sh.getRange('A:A').setNumberFormat('mmm d, h:mm am/pm');
  sh.hideColumns(5);
}
function buildSheet_(ss) {
  const sum = ss.getSheets()[0].setName('Summary');
  const ans = ss.insertSheet('Answers');
  formatAnswers_(ans);
  const counted = 'Answers!D2:D="' + COUNTED + '"';
  sum.getRange('A1').setValue(DAY_LABEL).setFontSize(14).setFontWeight('bold');
  sum.getRange('A2').setValue('Live totals from the parent page. Only the latest answer for each child is counted.').setFontColor('#666666');
  sum.getRange('A4:B7').setValues([
    ['Choice', 'Children'],
    [CHOICES.half + ' (pick-up 12:00–12:30)', ''],
    [CHOICES.full, ''],
    ['Total children answered', '']
  ]);
  sum.getRange('B5').setFormula('=COUNTIFS(Answers!C2:C,"' + CHOICES.half + '",Answers!D2:D,"' + COUNTED + '")');
  sum.getRange('B6').setFormula('=COUNTIFS(Answers!C2:C,"' + CHOICES.full + '",Answers!D2:D,"' + COUNTED + '")');
  sum.getRange('B7').setFormula('=B5+B6');
  sum.getRange('A4:B4').setFontWeight('bold').setBackground('#1E1A38').setFontColor('#F5C451');
  sum.getRange('A7:B7').setFontWeight('bold');
  sum.getRange('A9:B9').setValues([['Half day: children', 'Full day: children']]).setFontWeight('bold').setBackground('#1E1A38').setFontColor('#F5C451');
  sum.getRange('A10').setFormula('=IFERROR(SORT(FILTER(Answers!B2:B,Answers!C2:C="' + CHOICES.half + '",' + counted + ')),"")');
  sum.getRange('B10').setFormula('=IFERROR(SORT(FILTER(Answers!B2:B,Answers!C2:C="' + CHOICES.full + '",' + counted + ')),"")');
  sum.setColumnWidth(1, 320); sum.setColumnWidth(2, 260);
  sum.setFrozenRows(9);
}

/* ---------- for staff, run from the editor ---------- */

/** Run once after pasting the code: makes the answers sheet and prints its link. */
function setup() {
  const ss = spreadsheet_();
  Logger.log('Answers sheet: ' + ss.getUrl());
}

/** Prints the totals and the answers sheet link. */
function showTotals() {
  const ss = spreadsheet_();
  const rows = ss.getSheetByName('Answers').getDataRange().getValues().slice(1).filter(function (r) { return r[3] === COUNTED; });
  const half = rows.filter(function (r) { return r[2] === CHOICES.half; }).length;
  Logger.log('Half day: ' + half + ' · Full day: ' + (rows.length - half) + ' · Total: ' + rows.length);
  Logger.log(ss.getUrl());
}

/**
 * Load test: sends 150 answers (with repeats and odd names) into the hidden "Test answers" tab,
 * checks the counts, then removes that tab again. The real Answers tab is not touched.
 */
function loadTest() {
  const t0 = Date.now();
  const kids = [];
  for (let i = 1; i <= 120; i++) kids.push('Test Child ' + i);
  let sent = 0;
  kids.forEach(function (k, i) { submitAnswer({ children: [k], answer: i % 3 ? 'half' : 'full', test: true }); sent++; });
  // 20 families change their mind, 10 send two children at once, a few odd names
  for (let i = 1; i <= 20; i++) { submitAnswer({ children: ['test child ' + i], answer: 'full', test: true }); sent++; }
  for (let i = 121; i <= 140; i += 2) { submitAnswer({ children: ['Test Child ' + i, 'Test Child ' + (i + 1)], answer: 'half', test: true }); sent++; }
  submitAnswer({ children: ['=SUM(1,1)', '  Émilie   O’Neil '], answer: 'half', test: true }); sent++;
  // what the sheet should say: the latest answer per child
  const expect = {};
  kids.forEach(function (k, i) { expect[k.toLowerCase()] = i % 3 ? 'half' : 'full'; });
  for (let i = 1; i <= 20; i++) expect['test child ' + i] = 'full';
  for (let i = 121; i <= 140; i++) expect['test child ' + i] = 'half';
  expect.formula = 'half'; expect.emilie = 'half';
  const keys = Object.keys(expect);
  const expectFull = keys.filter(function (k) { return expect[k] === 'full'; }).length;

  const ss = spreadsheet_(), sh = ss.getSheetByName('Test answers');
  const rows = sh.getDataRange().getValues().slice(1);
  const counted = rows.filter(function (r) { return r[3] === COUNTED; });
  const full = counted.filter(function (r) { return r[2] === CHOICES.full; }).length;
  const ok = counted.length === keys.length && full === expectFull;
  Logger.log((ok ? 'PASSED' : 'FAILED') + ': sent ' + sent + ' answers, ' + rows.length + ' rows, counted children ' + counted.length +
    ' (expected ' + keys.length + '), full day ' + full + ' (expected ' + expectFull + '), formula kept as text: ' +
    (String(rows[rows.length - 2][1]) === '=SUM(1,1)') + ', ' + Math.round((Date.now() - t0) / 100) / 10 + ' s');
  ss.deleteSheet(sh);
}
