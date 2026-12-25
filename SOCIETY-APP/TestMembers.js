/*
 * Test members (owner, 25-12-2026: "I dont want to type"): three made-up
 * members, two administrators and an Audit Cell sign-in, made in one press and
 * removed in one press (Member Records → Test Members).
 *
 * They are NEVER in the Society's own books. "Create" makes separate Google
 * Sheets (same tabs and column headings as the Master Database, the Tally bridge
 * and the bank statement archive, without their rows) in a Drive folder of
 * their own. The test page (…/exec?epfTest=<key>) sends every call through
 * epfTestCall, and while such a call runs:
 *   - every spreadsheet the portal opens is the test copy (epfTestId_, called
 *     by epfOpenById_ in DryRun.js), so no member, loan, payment, Journal,
 *     Tally or bank record of the Society is read or written;
 *   - every email goes to the sheet "Test Emails", nothing is sent
 *     (epfSendSocietyEmail_), and SMS is off;
 *   - passwords, codes and sign-ins are kept under names of their own
 *     (epfCache_, epfUserCache_, epfProps_);
 *   - Drive files go into the test folder and are shared with nobody.
 * "Remove" puts that folder in the Drive bin and forgets the names. Real rows
 * read: the column headings, the settings and the Tally ledger map.
 *
 * New code: use epfOpenById_, epfCache_, epfProps_, epfAddViewer_ and the Drive
 * helpers of DryRun.js, never the Google services directly.
 */
let EPF_TEST_ = null;                       // set only while a test call runs
const EPF_TEST_STATE_ = 'EPF_TEST_BOOK';     // script property: key, folder, books
const EPF_TEST_FOLDER_ = 'EPF TEST RECORDS (made-up, can be deleted)';
const EPF_TEST_MAILS_ = 'Test Emails';
const EPF_TEST_KEEP_ROWS_ = ['Society Settings', 'Tally Export Ledger Map'];

const EPF_TEST_PEOPLE_ = [
  { code: 'TEST001', id: 'CS9000000001', name: 'Suresh Kamble', mobile: '9000000001', email: 'suresh.test@example.com', post: 'Senior Assistant', gender: 'Male', marital: 'Married', birth: [1988, 6, 14], joined: [2018, 6, 12], admitted: [2018, 9, 1], retires: [2048, 6, 30], shares: 1000, basic: 36500, level: '6', cell: 2,
    note: 'has a running loan (Girija Hegde is the surety)',
    nominees: [['Lata Kamble', 'Spouse', 'Female', [1990, 3, 8], 70], ['Rohan Kamble', 'Son', 'Male', [2004, 8, 21], 30]] },
  { code: 'TEST002', id: 'CS9000000002', name: 'Girija Hegde', mobile: '9000000002', email: 'girija.test@example.com', post: 'Section Officer', gender: 'Female', marital: 'Married', birth: [1991, 1, 27], joined: [2021, 2, 3], admitted: [2021, 4, 1], retires: [2051, 1, 31], shares: 1000, basic: 46200, level: '7', cell: 2,
    note: 'surety of Suresh Kamble, has a fixed deposit',
    nominees: [['Ravi Hegde', 'Spouse', 'Male', [1989, 11, 5], 100]] },
  { code: 'TEST003', id: 'CS9000000003', name: 'Manjunath Patil', mobile: '9000000003', email: 'manjunath.test@example.com', post: 'Junior Assistant', gender: 'Male', marital: 'Single', birth: [1999, 9, 9], joined: [2024, 11, 25], admitted: [2025, 1, 10], retires: [2059, 9, 30], shares: 100, basic: 26300, level: '4', cell: 2,
    note: 'junior member, for the two-year service rule',
    nominees: [['Shakuntala Patil', 'Mother', 'Female', [1972, 5, 17], 100]] }
];
const EPF_TEST_OFFICE_ = [
  { code: 'ADMIN1', id: 'TEST-ADMIN-1', name: 'Test Administrator 1', mobile: '9000000011', email: 'admin1.test@example.com', role: 'Admin', level: 'Admin' },
  { code: 'ADMIN2', id: 'TEST-ADMIN-2', name: 'Test Administrator 2', mobile: '9000000012', email: 'admin2.test@example.com', role: 'Admin', level: 'Admin' },
  { code: 'AUDIT', id: 'TEST-AUDIT-CELL', name: 'Test Audit Cell', mobile: '9000000013', email: 'audit.test@example.com', role: 'Auditor', level: 'Audit' }
];

/* ---------------- names kept apart (used by the whole portal) ---------------- */

function epfTestOn_() { return !!EPF_TEST_; }
function epfTestPrefix_(state) { return 'T~' + String((state || EPF_TEST_).key).slice(0, 12) + '~'; }
function epfTestCacheFor_(cache) {
  if (!EPF_TEST_) return cache;
  const p = epfTestPrefix_();
  return {
    get: function (k) { return cache.get(p + k); },
    put: function (k, v, s) { return s == null ? cache.put(p + k, v) : cache.put(p + k, v, s); },
    remove: function (k) { return cache.remove(p + k); }
  };
}
function epfCache_() { return epfTestCacheFor_(CacheService.getScriptCache()); }
function epfUserCache_() { return epfTestCacheFor_(CacheService.getUserCache()); }
function epfProps_() {
  const props = PropertiesService.getScriptProperties();
  if (!EPF_TEST_) return props;
  const p = epfTestPrefix_();
  const mine = {
    getProperty: function (k) { return props.getProperty(p + k); },
    setProperty: function (k, v) { props.setProperty(p + k, v); return mine; },
    deleteProperty: function (k) { props.deleteProperty(p + k); return mine; },
    getProperties: function () {
      const all = props.getProperties(), out = {};
      Object.keys(all).forEach(function (k) { if (k.indexOf(p) === 0) out[k.slice(p.length)] = all[k]; });
      return out;
    }
  };
  return mine;
}
// A test record's papers are shared with nobody (Google would write to the address).
function epfAddViewer_(file, email) { if (!EPF_TEST_) file.addViewer(email); }

/* ---------------- the test copies ---------------- */

function epfTestState_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(EPF_TEST_STATE_) || 'null'); } catch (ignore) { return null; }
}
function epfTestSaveState_(state) { PropertiesService.getScriptProperties().setProperty(EPF_TEST_STATE_, JSON.stringify(state)); }

function epfTestRun_(state, fn) {
  const before = EPF_TEST_;
  EPF_TEST_ = state; epfDryResetCaches_();
  try { return fn(); }
  finally { EPF_TEST_ = before; epfDryResetCaches_(); }
}

// The test copy that stands for a spreadsheet; made at the first use when missing.
function epfTestId_(id) {
  const wanted = String(id || '').trim(), state = EPF_TEST_;
  if (!wanted || state.own.indexOf(wanted) >= 0) return wanted;
  if (state.books[wanted]) return state.books[wanted];
  const lock = LockService.getUserLock();
  lock.waitLock(30000);
  try {
    const saved = epfTestState_();
    if (saved && saved.key === state.key && saved.books[wanted]) return (state.books[wanted] = saved.books[wanted]);
    epfTestCopy_(state, wanted);
    if (saved && saved.key === state.key) epfTestSaveState_(state);
    return state.books[wanted];
  } finally { lock.releaseLock(); }
}

function epfTestRegister_(state, realId, book) {
  const id = book.getId();
  state.own.push(id);
  if (realId) state.books[realId] = id;
  if (!epfDryRunActive_()) DriveApp.getFileById(id).moveTo(DriveApp.getFolderById(state.folder));
  return id;
}

// Only the heading row of every tab is copied (some bridge tabs have it lower
// down), and all rows of the settings and the ledger map.
function epfTestCopy_(state, realId) {
  const outside = EPF_TEST_; EPF_TEST_ = null;   // the real file is opened here, to read only
  try {
    const real = epfOpenById_(realId), tabs = [];
    const sheets = real.getSheets().filter(function (s) { return String(s.getType()) === 'GRID'; });
    epfTestTopRows_(realId, sheets).forEach(function (rows, i) {
      const full = function (r) { return (r || []).filter(function (v) { return v !== '' && v != null; }).length; };
      let at = 0;
      if (full(rows[0]) < 2) { const lower = rows.findIndex(function (r) { return full(r) >= 3; }); if (lower > 0) at = lower; }
      const heads = (rows[at] || []).map(function (v) { return v == null ? '' : v; });
      while (heads.length && heads[heads.length - 1] === '') heads.pop();
      const name = sheets[i].getName();
      tabs.push({ name: name, at: at + 1, rows: EPF_TEST_KEEP_ROWS_.indexOf(name) >= 0 && heads.length ? sheets[i].getDataRange().getValues() : heads.length ? [heads] : [] });
    });
    const title = 'EPF TEST – copy without records of ' + real.getName();
    const book = epfTestNewBook_(title, tabs, real);
    epfTestRegister_(state, realId, book);
    tabs.forEach(function (t) {
      if (t.done || !t.rows.length) return;
      const sheet = book.getSheetByName(t.name), wide = t.rows[0].length;
      if (sheet.getMaxColumns() < wide) sheet.insertColumnsAfter(sheet.getMaxColumns(), wide - sheet.getMaxColumns());
      if (sheet.getMaxRows() < t.at + t.rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), t.at + t.rows.length - sheet.getMaxRows());
      sheet.getRange(t.at, 1, t.rows.length, wide).setValues(t.rows);
    });
    if (!epfDryRunActive_()) SpreadsheetApp.flush();
    return book;
  } finally { EPF_TEST_ = outside; }
}

function epfTestRangeName_(name, cells) { return "'" + String(name).replace(/'/g, "''") + "'!" + cells; }

// First six rows of every tab: in one request, or tab by tab when that is refused.
function epfTestTopRows_(realId, sheets) {
  if (!epfDryRunActive_()) try {
    const got = Sheets.Spreadsheets.Values.batchGet(realId, { ranges: sheets.map(function (s) { return epfTestRangeName_(s.getName(), '1:6'); }), valueRenderOption: 'UNFORMATTED_VALUE' }).valueRanges || [];
    if (got.length === sheets.length) return got.map(function (x) { return x.values || []; });
  } catch (ignore) {}
  return sheets.map(function (s) {
    const rows = Math.min(6, s.getLastRow()), wide = s.getLastColumn();
    return rows && wide ? s.getRange(1, 1, rows, wide).getValues() : [];
  });
}

// All tabs with their headings in two requests, or tab by tab. t.done: already written.
function epfTestNewBook_(title, tabs, real) {
  if (!epfDryRunActive_()) {
    let id = '';
    try {
      const plain = tabs.filter(function (t) { return t.rows.length === 1; });
      id = Sheets.Spreadsheets.create({
        properties: { title: title, timeZone: 'Asia/Kolkata', locale: real.getSpreadsheetLocale() },
        sheets: tabs.map(function (t) { return { properties: { title: t.name, gridProperties: { rowCount: Math.max(200, t.rows.length + 100), columnCount: Math.max(26, (t.rows[0] || []).length + 15) } } }; })
      }).spreadsheetId;
      if (plain.length) Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW', data: plain.map(function (t) { return { range: epfTestRangeName_(t.name, 'A' + t.at), values: t.rows }; }) }, id);
      const book = SpreadsheetApp.openById(id);
      plain.forEach(function (t) { t.done = true; });
      return book;
    } catch (ignore) { if (id) epfSafeCall_(function () { DriveApp.getFileById(id).setTrashed(true); }, null); }
  }
  const made = epfCreateSpreadsheet_(title);
  if (!epfDryRunActive_()) { made.setSpreadsheetTimeZone('Asia/Kolkata'); epfSafeCall_(function () { made.setSpreadsheetLocale(real.getSpreadsheetLocale()); }, null); }
  const first = made.getSheets()[0];
  tabs.forEach(function (t, i) {
    if (!i && first) first.setName(t.name); else made.insertSheet(t.name);
  });
  return made;
}

function epfTestFolder_() { return DriveApp.getFolderById(EPF_TEST_.folder); }
function epfTestFolders_() { let given = false; return { hasNext: function () { return !given; }, next: function () { given = true; return epfTestFolder_(); } }; }

/* ---------------- the made-up records ---------------- */

function epfTestPut_(sheetName, record) {
  epfEnsureColumns_(sheetName, Object.keys(record));
  epfAppendRecordUnlocked_(sheetName, record);
}
function epfTestDay_(d) { return new Date(d[0], d[1] - 1, d[2]); }

function epfTestFill_() {
  const S = EPF_PORTAL_SHEETS, now = new Date(), start = new Date(2026, 8, 30);
  const mails = epfGetSpreadsheet_().getSheetByName(EPF_TEST_MAILS_) || epfGetSpreadsheet_().insertSheet(EPF_TEST_MAILS_);
  mails.getRange(1, 1, 1, 5).setValues([['Written At', 'To', 'Subject', 'Message', 'Link']]);
  EPF_TEST_OFFICE_.forEach(function (o) {
    epfTestPut_(S.USERS, { 'User ID': o.id, 'Email ID': o.email, 'Mobile Number': o.mobile, 'User Name': o.name, 'Full Name': o.name, 'User Role': o.role, 'Login Status': 'Active', 'Session Status': 'Active', 'Access Level': o.level });
  });
  const bridge = epfTallyBridgeSpreadsheet_(), openings = [
    ['Punjab National Bank A/c', 'Bank Accounts', '', 500000, 0], ['Cash', 'Cash-in-Hand', '', 5000, 0]];
  EPF_TEST_PEOPLE_.forEach(function (p) {
    const digits = p.mobile;
    epfTestPut_(S.MEMBERS, {
      'Member ID': p.id, 'Full Name': p.name, 'Mobile Number': digits, 'Email ID': p.email, 'Employee ID': p.code, 'Designation': p.post,
      'Gender': p.gender, 'Marital Status': p.marital, 'Date of Birth': epfTestDay_(p.birth), 'Date of Joining': epfTestDay_(p.joined),
      'Date of Admission': epfTestDay_(p.admitted), 'Date of Retirement': epfTestDay_(p.retires), 'Membership Status': 'Active',
      'SPAN Number': 'SPAN-' + digits, 'PLAN Number': 'PLAN-' + digits, 'FIXD Number': 'FIXD-' + digits, 'FLAN Number': 'FLAN-' + digits,
      'Opening Share Balance': p.shares, 'Opening Share Balance As Of Date': start, 'Loan Outstanding Balance': 0, 'Loan Outstanding As Of Date': start,
      'Bank Name': 'Test Bank', 'Bank Account Number': '10000' + digits, 'IFSC Code': 'TEST0000001', 'Basic Salary': p.basic, '7th CPC Pay Level': p.level, '7th CPC Pay Cell': p.cell,
      'Address': 'TEST RECORD, made-up address, Hubballi 580025'
    });
    openings.push(['S ' + p.name, 'Capital Account', p.id, 0, p.shares * 100]);
    p.nominees.forEach(function (n, i) {
      epfTestPut_(S.NOMINEES, { 'Member ID': p.id, 'Nominee ID': 'NOM-' + p.code + '-' + (i + 1), 'Nominee Name': n[0], 'Relationship': n[1], 'Gender': n[2], 'Date of Birth': epfTestDay_(n[3]),
        'Mobile Number': '90000000' + p.code.slice(-1) + (i + 4), 'Email ID': n[0].split(' ')[0].toLowerCase() + '.test@example.com', 'Address': 'TEST RECORD, made-up address, Hubballi 580025',
        'Nominee Share Percentage': n[4], 'Nominee Status': 'ACTIVE', 'Nominee Terms Accepted': 'TRUE', 'Nomination Accepted Date': epfTestDay_(p.admitted), 'Remarks': 'Test record' });
    });
  });
  // Suresh's running loan: ₹1,00,000 at 01-10-2026, EMI ₹3,000, Girija is the surety.
  const a = EPF_TEST_PEOPLE_[0], b = EPF_TEST_PEOPLE_[1], paid = new Date(2026, 2, 5), plan = 'PLAN-' + a.mobile;
  epfTestPut_(S.LOAN_APPLICATIONS, { 'Application ID': 'LA-TEST0001', 'Member ID': a.id, 'Loan Type': 'Regular Loan', 'Application Status': 'DISBURSED', 'Application Date': new Date(2026, 1, 20), 'Requested Loan Amount': 120000, 'Sanctioned Amount': 120000,
    'Repayment Period (Months)': 48, 'Loan Account ID': plan, 'Disbursement Status': 'DISBURSED', 'Surety Member ID': b.id, 'Surety Name': b.name });
  epfTestPut_(S.LOANS, { 'Loan Account ID': plan, 'Application ID': 'LA-TEST0001', 'Member ID': a.id, 'Loan Type': 'Regular Loan', 'Loan Amount Sanctioned': 120000, 'Loan Amount Disbursed': 120000, 'Disbursement Spell': 1,
    'First Disbursement Date': paid, 'Last Disbursement Date': paid, 'Disbursement Date': paid, 'Annual Interest Rate': 8, 'Repayment Period (Months)': 48, 'EMI Amount': 3000, 'Loan Status': 'Active',
    'Outstanding Principal': 100000, 'Outstanding Interest': 0, 'Outstanding Penalty': 0, 'Outstanding As Of Date': start, 'Opening Balance Date': new Date(2026, 9, 1), 'Opening Principal': 100000, 'First EMI Date': new Date(2026, 9, 10) });
  openings.push(['L ' + a.name, 'Loans & Advances (Asset)', a.id, 100000, 0]);
  openings.push(['FD ' + b.name, 'Fixed Deposits', b.id, 0, 100000]);
  epfTestPut_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-TEST-1', 'Entry Date': new Date(2026, 9, 1), 'Fund Account': 'Punjab National Bank', 'Entry Type': 'Opening', 'Amount In': 500000, 'Amount Out': 0, 'Particulars': 'Test loan fund', 'Accounting Status': 'MEMO' });
  epfTestPut_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': 'FND-TEST-2', 'Entry Date': new Date(2026, 9, 1), 'Fund Account': 'KCC Bank Account', 'Entry Type': 'Opening', 'Amount In': 200000, 'Amount Out': 0, 'Particulars': 'Test loan fund', 'Accounting Status': 'MEMO' });
  const book = bridge.getSheetByName('Portal Opening Import');
  if (book && book.getLastColumn()) {
    const heads = book.getRange(1, 1, 1, book.getLastColumn()).getValues()[0].map(epfNormalize_), keys = ['Ledger Name', 'Group Name', 'Member ID', 'Opening Dr', 'Opening Cr'].map(epfNormalize_);
    openings.forEach(function (x) { book.appendRow(heads.map(function (h) { const i = keys.indexOf(h); return i < 0 ? '' : x[i]; })); });
  }
  epfCacheDirty_();
  return now;
}

/* ---------------- Member Records → Test Members ---------------- */

function epfTestUrl_(key, more) {
  let url = String(ScriptApp.getService().getUrl() || '');
  url = url.replace(/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\//, 'https://script.google.com/macros/s/');
  return url + '?epfTest=' + key + (more || '');
}

function epfTestView_(state) {
  const day = function (d) { return ('0' + d[2]).slice(-2) + '-' + ('0' + d[1]).slice(-2) + '-' + d[0]; };
  return {
    success: true, exists: !!state, createdAt: state ? state.at : '', createdBy: state ? state.by : '',
    members: EPF_TEST_PEOPLE_.map(function (p) {
      return { code: p.code, id: p.id, name: p.name, mobile: p.mobile, email: p.email, post: p.post, joined: day(p.joined), note: p.note,
        nominees: p.nominees.map(function (n) { return n[0] + ' (' + n[1].toLowerCase() + ', ' + n[4] + '%)'; }).join(', '), url: state ? epfTestUrl_(state.key, '&as=' + p.code) : '' };
    }),
    office: EPF_TEST_OFFICE_.map(function (o) { return { code: o.code, name: o.name, url: state ? epfTestUrl_(state.key, '&as=' + o.code) : '' }; }),
    loginUrl: state ? epfTestUrl_(state.key, '&as=LOGIN') : ''
  };
}

function epfAdminTestMembers(token) {
  try { epfRequireAdmin_(token); return epfTestView_(epfTestState_()); }
  catch (error) { return { success: false, message: error.message || 'The test members could not be shown.' }; }
}

function epfAdminTestMembersCreate(token) {
  let folder = '', lock = null;
  try {
    const admin = epfRequireAdmin_(token);
    if (EPF_TEST_) throw new Error('You are already on the test page.');
    lock = LockService.getUserLock();
    if (!lock.tryLock(3000)) { lock = null; throw new Error('The test members are being made just now. Wait a minute and open this page again.'); }
    const there = epfTestState_();
    if (there) return Object.assign(epfTestView_(there), { message: 'The test members are already there.' });
    folder = epfDryRunActive_() ? 'DRYRUN-FOLDER' : DriveApp.createFolder(EPF_TEST_FOLDER_).getId();
    const state = { key: (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), folder: folder, own: [], books: {}, by: admin.userId, at: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') };
    const master = epfGetSpreadsheet_().getId(), archive = epfSettingRecord_([EPF_FINANCE_BANK_ARCHIVE_SETTING_]);
    [master, APP_CONFIG.TALLY_BRIDGE_SPREADSHEET_ID].forEach(function (id) { epfTestCopy_(state, String(id).trim()); });
    if (archive && archive.value) epfSafeCall_(function () { epfTestCopy_(state, String(archive.value).trim()); }, null);
    epfTestRun_(state, epfTestFill_);
    epfTestSaveState_(state);
    return Object.assign(epfTestView_(state), { message: 'The three test members are ready.' });
  } catch (error) {
    if (folder) epfTestBin_(folder);
    return { success: false, message: (error.message || 'The test members could not be made.') + (folder ? ' Nothing was left behind.' : '') };
  } finally { if (lock) lock.releaseLock(); }
}

// Only the folder made by "Create" can go into the bin; anything else is refused.
function epfTestBin_(folderId) {
  if (epfDryRunActive_()) return '';
  let folder;
  try { folder = DriveApp.getFolderById(folderId); } catch (gone) { return ''; }
  if (folder.getName() !== EPF_TEST_FOLDER_) return 'The Drive folder "' + folder.getName() + '" has another name now, so it was left alone.';
  try { folder.setTrashed(true); return ''; } catch (error) { return 'The Drive folder "' + EPF_TEST_FOLDER_ + '" could not be put in the bin; delete it by hand.'; }
}

function epfAdminTestMembersRemove(token) {
  try {
    epfRequireAdmin_(token);
    if (EPF_TEST_) throw new Error('Remove the test members from the ordinary administrator page, not from the test page.');
    const state = epfTestState_();
    if (!state) return Object.assign(epfTestView_(null), { message: 'There are no test members.' });
    const props = PropertiesService.getScriptProperties(), p = epfTestPrefix_(state);
    props.deleteProperty(EPF_TEST_STATE_);   // from here the test page is closed
    Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf(p) === 0) props.deleteProperty(k); });
    const left = epfTestBin_(state.folder);
    return Object.assign(epfTestView_(null), { message: 'The test members and everything done with them are removed. The Society’s records were not touched.' + (left ? ' ' + left : '') });
  } catch (error) { return { success: false, message: error.message || 'The test members could not be removed.' }; }
}

/* ---------------- the test page ---------------- */

function epfTestOpen_(key) {
  const state = epfTestState_();
  if (!state || !/^[0-9a-f]{64}$/.test(String(key || '')) || state.key !== key) throw new Error('This test page is closed: the test members were removed. Nothing was saved.');
  return state;
}

// Every call of the test page. Never falls through to the Society's records.
function epfTestCall(key, functionName, args) {
  const state = epfTestOpen_(key), name = String(functionName || ''), fn = globalThis[name];
  if (!/^[A-Za-z]\w*[A-Za-z0-9]$/.test(name) || typeof fn !== 'function' || /\[native code\]/.test(Function.prototype.toString.call(fn)) ||
      /^(doGet|doPost|epfTest|epfDryRun|epfCheck|epfAdminTestMembers|epfInstall)/.test(name)) throw new Error('"' + name + '" is not available on the test page.');
  return epfTestRun_(state, function () { return fn.apply(null, Array.isArray(args) ? args : []); });
}

// Signs in as one of the test people, without code or password.
function epfTestSignIn(key, code) {
  try {
    return epfTestRun_(epfTestOpen_(key), function () {
      const token = Utilities.getUuid(), member = EPF_TEST_PEOPLE_.find(function (p) { return p.code === code; }), office = EPF_TEST_OFFICE_.find(function (o) { return o.code === code; });
      if (member) {
        // The Audit Cell may have corrected the Member ID or the mobile number during the test.
        const row = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.find(function (r) { return String(epfReadCell_(r, 'Employee ID')).trim() === code || epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), member.id); });
        if (!row) throw new Error(member.name + ' is no longer in the test records.');
        const id = String(epfReadCell_(row, 'Member ID')).trim();
        epfCache_().put('MEMBER_SESSION_' + token, id, 21600);
        epfPuSessionStart_(token); epfRememberMemberSessionRow_(token, row);
        return { success: true, portal: 'MEMBER', token: token, memberId: id, displayName: epfMemberDisplayName_(row) };
      }
      if (!office) throw new Error('Choose who to sign in as.');
      epfCache_().put('EPF_ADMIN_SESSION_' + token, JSON.stringify({ userId: office.id }), 21600);
      return { success: true, portal: 'ADMIN', token: token, role: office.role === 'Auditor' ? 'AUDITOR' : 'ADMIN', userId: office.id, displayName: office.name };
    });
  } catch (error) { return { success: false, message: error.message || 'The test sign-in did not work.' }; }
}

// In place of sending (epfSendSocietyEmail_).
function epfTestEmailSent_(options) {
  const text = String(options.body || '') || String(options.htmlBody || '').replace(/<[^>]+>/g, ' ');
  epfGetSpreadsheet_().getSheetByName(EPF_TEST_MAILS_).appendRow([new Date(), String(options.to || ''), String(options.subject || ''), "'" + text.slice(0, 40000), String(options.actionLink && options.actionLink.url || '')]);
  return { test: true };
}

function epfTestEmails(key) {
  const state = epfTestOpen_(key);
  return epfTestRun_(state, function () {
    const own = epfTestUrl_('').replace(/\?.*$/, ''), raw = String(ScriptApp.getService().getUrl() || '');
    const rows = epfGetSpreadsheet_().getSheetByName(EPF_TEST_MAILS_).getDataRange().getValues().slice(1).slice(-40).reverse();
    return { success: true, emails: rows.map(function (r) {
      const body = String(r[3] || '').replace(/^'/, ''), links = [];
      (body.match(/https:\/\/[^\s<>"']+/g) || []).concat(String(r[4] || '')).forEach(function (u) {
        const clean = u.replace(/[.,;)]+$/, '');
        if (!raw || (clean.indexOf(raw) !== 0 && clean.indexOf(own) !== 0)) return;
        const cut = clean.split('#'), open = cut[0] + (cut[0].indexOf('?') < 0 ? '?' : '&') + 'epfTest=' + state.key + (cut[1] ? '#' + cut[1] : '');
        if (links.indexOf(open) < 0) links.push(open);
      });
      const code = body.match(/(?:code|otp)\b[^0-9]{0,60}(\d{6})(?!\d)/i) || body.match(/(?:^|\D)(\d{6})(?=\D{0,40}(?:code|otp))/i);
      return { at: epfTestTime_(r[0]), to: String(r[1]), subject: String(r[2]), body: body, code: code ? code[1] : '', links: links };
    }) };
  });
}
function epfTestTime_(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') : String(v || ''); }

// What "Fill this page" needs for a made-up receipt.
function epfTestPayee(key) {
  return epfTestRun_(epfTestOpen_(key), function () {
    const s = epfSafeCall_(function () { return epfSettingRecord_(['PAYMENT_UPI_ID', 'SOCIETY_UPI_ID', 'UPI_ID', 'SOCIETY UPI ID']); }, null);
    return { success: true, upi: s ? String(s.value || '').trim() : '' };
  });
}

// Manjunath Patil joined on 25-11-2024, so his two years are over since
// 25-11-2026. This makes him join half a year ago, to see the rule refuse.
function epfTestMakeJunior(key) {
  try {
    return epfTestRun_(epfTestOpen_(key), function () {
      const now = new Date(), day = new Date(now.getFullYear(), now.getMonth() - 6, 1), table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
      const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Employee ID')).trim() === 'TEST003'; });
      if (!row) throw new Error('Manjunath Patil is no longer in the test records.');
      epfSetRecordFields_(table, row, { 'Date of Joining': day });
      return { success: true, message: 'Manjunath Patil now joined on ' + Utilities.formatDate(day, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + '.' };
    });
  } catch (error) { return { success: false, message: error.message || 'The date could not be changed.' }; }
}

// doGet with ?epfTest=<key>: the ordinary page, on the test records, with the test bar.
function epfTestPage_(e) {
  const key = String(e.parameter.epfTest || '');
  let state;
  try { state = epfTestOpen_(key); }
  catch (error) { return HtmlService.createHtmlOutput('<p style="font:18px/1.5 sans-serif;margin:32px">' + error.message + '</p>').setTitle('Test page closed'); }
  const asked = Object.assign({}, e.parameter), as = String(asked.as || '').replace(/[^A-Z0-9]/g, '');
  delete asked.epfTest; delete asked.as;
  const page = epfTestRun_(state, function () { return doGet(Object.assign({}, e, { parameter: asked })); });
  const people = EPF_TEST_PEOPLE_.concat(EPF_TEST_OFFICE_).map(function (p) { return { code: p.code, name: p.name, mobile: p.mobile, post: p.post || '', basic: p.basic || 0, level: p.level || '', cell: p.cell || '' }; });
  const setup = '<script>window.EPF_TEST_PAGE = ' + JSON.stringify({ key: key, as: as, people: people }).replace(/</g, '\\u003c') + ';</script>' + include('TestPageUI');
  const html = page.getContent(), head = html.search(/<head[^>]*>/i);
  const at = head < 0 ? 0 : head + html.slice(head).indexOf('>') + 1;
  return page.setContent(html.slice(0, at) + setup + html.slice(at)).setTitle('TEST – Society portal');
}
