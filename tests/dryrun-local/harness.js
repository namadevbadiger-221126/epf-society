/*
 * Local runner for the dry-run scenarios (SOCIETY-APP/DryRunTests.js).
 *
 * Loads every SOCIETY-APP/*.js file into one Node "Apps Script" global scope
 * with small stand-ins for SpreadsheetApp, Utilities, CacheService … and runs
 * the scenarios against made-up spreadsheets (no Google account, nothing
 * real). Used by Claude in cloud sessions to check the scenarios before the
 * owner runs them in the Apps Script editor.
 *
 *   TZ=Asia/Kolkata node tests/dryrun-local/harness.js [scenarioFunction …] [--app=SOCIETY-LIVE]
 *
 * Local only: the made-up "real" Master Database starts with empty sheets and
 * columns are added as the code writes them (the real file has its own
 * columns; the Apps Script run reports any that are missing).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const args = process.argv.slice(2);
const appArg = args.find(a => a.startsWith('--app='));
const appDir = path.resolve(__dirname, '..', '..', appArg ? appArg.slice(6) : 'SOCIETY-APP');
const wanted = args.filter(a => !a.startsWith('--'));

/* ---------- Utilities.formatDate ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function pad(n, w) { return String(n).padStart(w, '0'); }
function formatDate(d, tz, pattern) {
  if (Object.prototype.toString.call(d) !== '[object Date]' || isNaN(d.getTime())) { const e = new Error('formatDate: not a date (' + String(d) + ')'); if (process.env.STACK) console.log(e.stack.split('\n').slice(1, 6).join('\n')); throw e; }
  let out = '', i = 0;
  const p = String(pattern);
  while (i < p.length) {
    const ch = p[i];
    if (ch === "'") { const j = p.indexOf("'", i + 1); out += p.slice(i + 1, j < 0 ? p.length : j); i = j < 0 ? p.length : j + 1; continue; }
    let j = i; while (j < p.length && p[j] === ch) j++;
    const n = j - i;
    switch (ch) {
      case 'y': out += n === 2 ? pad(d.getFullYear() % 100, 2) : d.getFullYear(); break;
      case 'M': out += n >= 4 ? MONTHS_LONG[d.getMonth()] : n === 3 ? MONTHS[d.getMonth()] : pad(d.getMonth() + 1, n); break;
      case 'd': out += pad(d.getDate(), n); break;
      case 'H': out += pad(d.getHours(), n); break;
      case 'h': out += pad(((d.getHours() + 11) % 12) + 1, n); break;
      case 'm': out += pad(d.getMinutes(), n); break;
      case 's': out += pad(d.getSeconds(), n); break;
      case 'S': out += pad(d.getMilliseconds(), 3).slice(0, n); break;
      case 'a': out += d.getHours() < 12 ? 'AM' : 'PM'; break;
      case 'E': out += n >= 4 ? DAYS_LONG[d.getDay()] : DAYS[d.getDay()]; break;
      case 'Z': out += '+0530'; break;
      case 'X': out += '+05:30'; break;
      default: out += p.slice(i, j);
    }
    i = j;
  }
  return out;
}

/* ---------- made-up "real" spreadsheets ---------- */
// id → { name, sheets: { sheetName: [[header…], [row…]] } }
const REAL = Object.create(null);
function realBook(id) {
  const b = REAL[id];
  if (!b) throw new Error('Local: no made-up spreadsheet ' + id + ' (the portal would get "not found").');
  const sheetApi = name => ({
    getName: () => name,
    getDataRange: () => ({
      getValues: () => b.sheets[name].map(r => r.slice()),
      getDisplayValues: () => b.sheets[name].map(r => r.map(v => Object.prototype.toString.call(v) === '[object Date]' ? formatDate(v, '', 'dd-MM-yyyy') : String(v)))
    })
  });
  return { getName: () => b.name, getSheets: () => Object.keys(b.sheets).map(sheetApi) };
}

/* ---------- Apps Script stand-ins ---------- */
const logLines = [];
const cacheStore = new Map(), propStore = new Map();
const cacheApi = {
  get: k => cacheStore.has(k) ? cacheStore.get(k) : null,
  put: (k, v) => { cacheStore.set(k, String(v)); },
  remove: k => { cacheStore.delete(k); },
  getAll: ks => Object.fromEntries(ks.filter(k => cacheStore.has(k)).map(k => [k, cacheStore.get(k)])),
  putAll: o => Object.keys(o).forEach(k => cacheStore.set(k, String(o[k]))),
  removeAll: ks => ks.forEach(k => cacheStore.delete(k))
};
const propsApi = {
  getProperty: k => propStore.has(k) ? propStore.get(k) : null,
  setProperty: (k, v) => { propStore.set(k, String(v)); return propsApi; },
  deleteProperty: k => { propStore.delete(k); return propsApi; },
  getProperties: () => Object.fromEntries(propStore)
};
const lock = { waitLock() {}, tryLock() { return true; }, releaseLock() {}, hasLock() { return true; } };
const refuse = name => new Proxy({}, { get: (t, p) => (typeof p === 'string' && p !== 'then') ? () => { throw new Error('Local: ' + name + '.' + p + ' was called during a dry run (it would act for real).'); } : undefined });

function blob(bytes, type, name) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(typeof bytes === 'string' ? bytes : bytes || []);
  return { getBytes: () => Array.from(buf), getDataAsString: () => buf.toString('utf8'), getContentType: () => type || 'text/plain', getName: () => name || '', setName(n) { name = n; return this; }, getAs() { return this; }, copyBlob() { return this; } };
}

const context = {
  console,
  Logger: { log: (...a) => { const t = a.length > 1 ? String(a[0]).replace(/%s/g, () => a.splice(1, 1)[0]) : String(a[0]); logLines.push(t); if (process.env.SHOWLOG) console.log(t); }, clear() {} },
  SpreadsheetApp: { openById: id => realBook(id), create: () => { throw new Error('Local: SpreadsheetApp.create called outside the sandbox.'); }, flush() {}, getActiveSpreadsheet: () => null },
  Utilities: {
    formatDate, parseDate: s => new Date(String(s) + 'T00:00:00'), getUuid: () => crypto.randomUUID(),
    newBlob: blob, sleep() {},
    base64Encode: b => Buffer.from(Array.isArray(b) ? b : String(b)).toString('base64'),
    base64EncodeWebSafe: b => Buffer.from(Array.isArray(b) ? b : String(b)).toString('base64url'),
    base64Decode: s => Array.from(Buffer.from(String(s), 'base64')),
    base64DecodeWebSafe: s => Array.from(Buffer.from(String(s), 'base64url')),
    computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(Array.isArray(s) ? Buffer.from(s) : String(s)).digest()).map(x => x > 127 ? x - 256 : x),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', Array.isArray(k) ? Buffer.from(k) : String(k)).update(Array.isArray(v) ? Buffer.from(v) : String(v)).digest()).map(x => x > 127 ? x - 256 : x),
    parseCsv: s => String(s).split(/\r?\n/).filter(Boolean).map(l => l.split(',')),
    DigestAlgorithm: { SHA_256: 'SHA_256', MD5: 'MD5' }, Charset: { UTF_8: 'UTF-8' }
  },
  Session: { getScriptTimeZone: () => 'Asia/Kolkata', getEffectiveUser: () => ({ getEmail: () => 'dryrun@example.invalid' }), getActiveUser: () => ({ getEmail: () => 'dryrun@example.invalid' }), getTemporaryActiveUserKey: () => 'local' },
  LockService: { getScriptLock: () => lock, getDocumentLock: () => lock, getUserLock: () => lock },
  CacheService: { getScriptCache: () => cacheApi, getUserCache: () => cacheApi, getDocumentCache: () => cacheApi },
  PropertiesService: { getScriptProperties: () => propsApi, getUserProperties: () => propsApi },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/LOCAL/exec' }), getProjectTriggers: () => [] },
  HtmlService: refuse('HtmlService'),
  MailApp: Object.assign(refuse('MailApp'), {}),
  GmailApp: refuse('GmailApp'),
  DriveApp: refuse('DriveApp'),
  DocumentApp: refuse('DocumentApp'),
  Drive: refuse('Drive'),
  Sheets: refuse('Sheets'),
  UrlFetchApp: refuse('UrlFetchApp'),
  XmlService: refuse('XmlService')
};
context.MailApp = { getRemainingDailyQuota: () => 100, sendEmail: () => { throw new Error('Local: MailApp.sendEmail called during a dry run.'); } };
vm.createContext(context);

const files = fs.readdirSync(appDir).filter(f => f.endsWith('.js')).sort();
// Apps Script puts every file in one global scope; const/let at top level are
// shared too, so the files are joined into one script.
const source = files.map(f => '/* ==== ' + f + ' ==== */\n' + fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n;\n');
vm.runInContext(source, context, { filename: path.basename(appDir) + '.bundle.js' });

/* ---------- local-only column growth ---------- */
// The made-up file starts with bare sheets; add the columns the code writes.
vm.runInContext(`
(function () {
  const addColumns = function (name, keys) {
    const sheet = epfFindSheet_(name) || epfGetSpreadsheet_().insertSheet(name);
    const last = sheet.getLastColumn();
    const headers = last ? sheet.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    const missing = keys.filter(function (k) { return k && k.charAt(0) !== '_' && headers.map(epfNormalize_).indexOf(epfNormalize_(k)) < 0; });
    if (missing.length) { sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]); epfCacheDirty_(); }
  };
  const origAppend = epfAppendRecordUnlocked_;
  epfAppendRecordUnlocked_ = function (name, values) { addColumns(name, Object.keys(values)); return origAppend(name, values); };
  const origSet = epfSetRecordFields_;
  epfSetRecordFields_ = function (table, record, updates) {
    const missing = Object.keys(updates).filter(function (k) { return epfColumn_(table.headers, k) < 0; });
    if (missing.length && table.sheet) {
      addColumns(table.sheet.getName(), missing);
      const last = table.sheet.getLastColumn();
      table.headers = table.sheet.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); });
    }
    return origSet(table, record, updates);
  };
  const origAssert = epfAssertColumns_;
  epfAssertColumns_ = function (name, fields) { addColumns(name, fields); return origAssert(name, fields); };
})();
`, context);

/* ---------- made-up workbooks ---------- */
const MASTER = '18ysWWxadLCcOMO9DqyK-BIwGrcZJvQiY61HVW-v3k7Q';
const BRIDGE = vm.runInContext('APP_CONFIG.TALLY_BRIDGE_SPREADSHEET_ID', context);
const ARCHIVE = 'LOCAL-BANK-ARCHIVE';
const fixture = require('./fixture.js');
const CtxDate = vm.runInContext('Date', context);
REAL[MASTER] = { name: 'Made-up Master Database', sheets: fixture.master(ARCHIVE, CtxDate) };
REAL[BRIDGE] = { name: 'Made-up Tally bridge', sheets: fixture.bridge() };
REAL[ARCHIVE] = { name: 'Made-up bank archive', sheets: fixture.archive(vm.runInContext('EPF_FINANCE_BANK_RECON_HEADERS_', context), vm.runInContext('EPF_FINANCE_BANK_UPLOAD_LOG_HEADERS_', context)) };

context.EPF_DRY_LOCAL_ = { opener: realBook };

const all = vm.runInContext('typeof EPF_DRY_SCENARIOS_ !== "undefined" ? EPF_DRY_SCENARIOS_.map(function (s) { return s.fn; }) : []', context);
const run = wanted.length ? wanted : ['epfDryRunAll'];
let failed = 0;
run.forEach(name => {
  logLines.length = 0;
  let result;
  try { result = vm.runInContext(name + '()', context); }
  catch (e) { console.log(logLines.join('\n')); console.log('THREW: ' + (e && e.stack || e)); failed++; return; }
  console.log(logLines.join('\n'));
  if (result && result.failed) failed += result.failed;
});
if (!all.length) console.log('(no scenarios registered)');
process.exitCode = failed ? 1 : 0;
