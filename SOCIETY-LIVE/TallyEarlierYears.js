/**
 * Tally history from 01-04-2020 to 31-03-2026, for administrators only.
 *
 * The Tally bridge workbook holds the opening at 01-04-2026 and the vouchers
 * to 30-09-2026. The six earlier years are kept in a SEPARATE spreadsheet
 * (Settings: TALLY_EARLIER_YEARS_SPREADSHEET_ID), filled once from the
 * Society's own Tally archive workbook ("Tally Opening Import" at 01-04-2020
 * and "Tally Voucher Import"). The bridge and the Master Database books are
 * never changed by this file.
 *
 * Display only: nothing here enters a present balance, interest, a Journal
 * entry or a reconciliation. The file is put in use only when, for every
 * ledger with an opening, 01-04-2020 + earlier vouchers = the bridge's opening at
 * 01-04-2026.
 *
 * Members never see these rows: callers read them only for an administrator's
 * own screens or inside View Member Portal (epfMemberHistoryLimited_()).
 */
const EPF_TEY_SETTING_ = 'TALLY_EARLIER_YEARS_SPREADSHEET_ID';
const EPF_TEY_FROM_ = new Date(2020, 3, 1);      // 01-04-2020
const EPF_TEY_END_ = new Date(2026, 3, 1);       // first day held by the bridge
const EPF_TEY_VOUCHERS_ = 'Vouchers before 01-04-2026';
const EPF_TEY_OPENINGS_ = 'Opening 01-04-2020';
const EPF_TEY_SOURCE_ = 'Tally 2020 to March 2026';
const EPF_TEY_VOUCHER_HEADERS_ = ['Date', 'Voucher Type', 'Voucher Number', 'Ledger Name', 'DrCr', 'Reference', 'Narration', 'Amount'];
const EPF_TEY_OPENING_HEADERS_ = ['Ledger Name', 'Group Name', 'Opening Dr', 'Opening Cr'];
const EPF_TEY_MAX_CHUNK_ = 3000;

let EPF_TEY_CACHE_ = null;   // one read per server call

function epfTeyDate_(text) {
  const m = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

// The spreadsheet, or null when none is set. A set but unreadable one throws.
function epfTeyBook_() {
  const setting = epfSettingRecord_([EPF_TEY_SETTING_]);
  const id = String(setting && setting.value || '').trim();
  return id ? epfOpenById_(id) : null;
}

function epfTeyValues_(sheet, columns) {
  const last = sheet ? sheet.getLastRow() : 0;
  return last > 1 ? sheet.getRange(2, 1, last - 1, columns).getValues() : [];
}

/**
 * Every ledger line before 01-04-2026, in the shape of the bridge rows, with
 * the Member ID and group taken from the bridge's own ledger mapping.
 * { loaded, problem, records, openings: { ledgerKey: { name, group, dr, cr } } }
 */
function epfTallyEarlierYears_() {
  const dryRun = epfDryRunActive_();   // a dry run changes its copy between steps: read it afresh
  if (EPF_TEY_CACHE_ && !dryRun) return EPF_TEY_CACHE_;
  const none = { loaded: false, problem: '', records: [], openings: Object.create(null) };
  let ss = null;
  try { ss = epfTeyBook_(); }
  catch (error) { none.problem = 'The spreadsheet with the Tally years 2020 to March 2026 could not be opened: ' + (error && error.message || error); return none; }
  const sheet = ss && ss.getSheetByName(EPF_TEY_VOUCHERS_), openingSheet = ss && ss.getSheetByName(EPF_TEY_OPENINGS_);
  if (!sheet || !openingSheet) return none;

  const openings = Object.create(null), owner = Object.create(null), group = Object.create(null);
  epfTeyValues_(openingSheet, 4).forEach(function (r) {
    const key = epfNormalize_(r[0]);
    if (key) { openings[key] = { name: String(r[0]), group: String(r[1] || ''), dr: Number(r[2]) || 0, cr: Number(r[3]) || 0 }; group[key] = openings[key].group; }
  });
  epfTallyBridgeRows_('Portal Opening Import').records.forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']);
    if (!key) return;
    owner[key] = owner[key] || String(r['Member ID'] || '').trim();
    group[key] = String(r['Group Name'] || r['Ledger Group'] || r['Tally Group'] || '').trim() || group[key] || '';
  });

  const values = epfTeyValues_(sheet, EPF_TEY_VOUCHER_HEADERS_.length);
  // Before 2024 the monthly interest was posted by Journal: a voucher that also
  // touches an interest ledger is an interest posting.
  const withInterest = Object.create(null);
  const voucherOf = function (r) { return r[0] + '|' + r[1] + '|' + r[2]; };
  values.forEach(function (r) { if (/interest/i.test(String(r[3]))) withInterest[voucherOf(r)] = true; });
  const records = [];
  values.forEach(function (r, i) {
    const date = epfTeyDate_(r[0]), key = epfNormalize_(r[3]);
    if (!date || !key) return;
    records.push({ _rowNumber: i + 2, _sheetName: EPF_TEY_SOURCE_, _key: key, _interest: !!withInterest[voucherOf(r)],
      'Date': date, 'Voucher Type': String(r[1]), 'Invoice Number': String(r[2]), 'Ledger Name': String(r[3]), 'DrCr': String(r[4]),
      'Reference': String(r[5]), 'Narration': String(r[6]), 'Ledger Amt': Number(r[7]) || 0,
      'Ledger Group': group[key] || '', 'Member ID': owner[key] || '' });
  });
  const result = { loaded: true, problem: '', records: records, openings: openings };
  if (!dryRun) EPF_TEY_CACHE_ = result;
  return result;
}

// Loans paid out before 01-04-2026 (Pay Advance or Payment on a loan ledger).
function epfTeyIsLoanPaid_(row) {
  return /^d/i.test(row['DrCr']) && epfIsLoanAdvanceVoucher_(row['Voucher Type']) && epfIsLoansAndAdvancesGroup_(row['Ledger Group']);
}

// The older loan archive joined with these years, for the "latest loan" summaries only.
function epfTeyWithLoansPaid_(historicalArchive, earlier) {
  if (!earlier || !earlier.loaded) return historicalArchive;
  return { sheet: null, headers: [], missing: false, records: historicalArchive.records.concat(earlier.records.filter(epfTeyIsLoanPaid_)) };
}

// Rows for the "Tally Ledger & Voucher History" screens, filtered like the bridge rows.
function epfTeyHistoryRows_(filters, earlier) {
  if (!earlier || !earlier.loaded) return [];
  const out = [], fields = ['Voucher Type', 'Date', 'Invoice Number', 'Ledger Name', 'Ledger Amt', 'DrCr', 'Reference', 'Narration', 'Ledger Group', 'Member ID'];
  const fits = function (row) {
    return (!filters.memberId || epfTallyBridgeMemberMatches_(row, filters.memberId)) &&
      (!filters.group || epfNormalize_(row['Ledger Group']) === filters.group) &&
      (!filters.ledger || epfNormalize_(row['Ledger Name']) === filters.ledger);
  };
  const push = function (row, names) { const r = epfTallyBridgeClientRow_(row, names); r.readOnly = true; out.push(r); };
  // The opening at 01-04-2020 of the chosen member's or ledger's accounts.
  if ((filters.memberId || filters.ledger) && !filters.voucherType && (!filters.from || filters.from <= EPF_TEY_FROM_)) {
    const owner = Object.create(null);
    earlier.records.forEach(function (r) { owner[r._key] = r['Member ID']; });
    epfTallyBridgeRows_('Portal Opening Import').records.forEach(function (r) { owner[epfNormalize_(r['Ledger Name'])] = String(r['Member ID'] || '').trim(); });
    Object.keys(earlier.openings).forEach(function (key, i) {
      const o = earlier.openings[key], net = o.dr - o.cr;
      const row = { _rowNumber: 'opening ' + (i + 2), _sheetName: EPF_TEY_SOURCE_, 'Date': EPF_TEY_FROM_, 'Voucher Type': 'Opening balance', 'Ledger Name': o.name,
        'Ledger Amt': Math.abs(net), 'DrCr': net < 0 ? 'Cr' : 'Dr', 'Ledger Group': o.group, 'Member ID': owner[key] || '' };
      if (fits(row)) push(row, fields);
    });
  }
  earlier.records.forEach(function (row) {
    if (!fits(row)) return;
    if (filters.voucherType && epfNormalize_(row['Voucher Type']) !== filters.voucherType) return;
    if (!epfTallyHistoryDateInRange_(row['Date'], filters.from, filters.to)) return;
    push(row, fields);
  });
  return out;
}

/* ---------- loading the archive workbook (once) ---------- */

function epfAdminTallyEarlierStatus(token) {
  epfRequireAdmin_(token);
  const e = epfTallyEarlierYears_();
  if (!e.loaded) return { success: true, loaded: false, problem: e.problem };
  let first = null, last = null;
  e.records.forEach(function (r) { if (!first || r['Date'] < first) first = r['Date']; if (!last || r['Date'] > last) last = r['Date']; });
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  return { success: true, loaded: true, rows: e.records.length, first: first ? Utilities.formatDate(first, tz, 'dd-MM-yyyy') : '', last: last ? Utilities.formatDate(last, tz, 'dd-MM-yyyy') : '' };
}

function epfTeyStage_(uploadId) {
  const id = String(uploadId || '');
  if (!/^TEY-[A-Za-z0-9-]+$/.test(id)) throw new Error('This upload is not valid. Choose the file again.');
  const ss = epfTeyBook_(), sheet = ss && ss.getSheetByName(id);
  if (!sheet) throw new Error('This upload was not found. Choose the file again.');
  return { ss: ss, sheet: sheet };
}

// Step 1: a waiting sheet in the separate spreadsheet (made on the first use).
function epfAdminTallyEarlierBegin(token) {
  const admin = epfRequireAdmin_(token);
  let ss = epfTeyBook_();
  if (!ss) {
    ss = epfCreateSpreadsheet_('EPF Society - Tally 2020 to March 2026 (administrators, view only)');
    const table = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true);
    const row = table.records.find(function (r) { return epfNormalize_(epfReadCell_(r, 'Setting Name')) === epfNormalize_(EPF_TEY_SETTING_); });
    const fields = { 'Setting Value': ss.getId(), 'Description': 'Separate spreadsheet with the Tally vouchers from 01-04-2020 to 31-03-2026, shown to administrators only.',
      'Status': 'ACTIVE', 'Last Updated By': admin.userId || '', 'Last Updated Date': new Date() };
    if (row) epfSetRecordFields_(table, row, fields);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID': epfNewId_('SET'), 'Setting Name': EPF_TEY_SETTING_, 'Effective From': new Date() }, fields));
  }
  // Leftovers of an upload that was interrupted.
  ss.getSheets().forEach(function (s) { if (/^TEY-/.test(s.getName()) && ss.getSheets().length > 1) ss.deleteSheet(s); });
  const uploadId = epfNewId_('TEY');
  ss.insertSheet(uploadId).getRange(1, 1, 1, EPF_TEY_VOUCHER_HEADERS_.length).setValues([EPF_TEY_VOUCHER_HEADERS_]);
  return { success: true, uploadId: uploadId };
}

// Step 2: the vouchers, some thousand lines at a time; sending a part again is harmless.
function epfAdminTallyEarlierChunk(token, uploadId, start, rows) {
  epfRequireAdmin_(token);
  const at = Number(start), list = Array.isArray(rows) ? rows : [];
  if (!Number.isInteger(at) || at < 0 || !list.length || list.length > EPF_TEY_MAX_CHUNK_) throw new Error('This part of the file is not valid. Choose the file again.');
  const stage = epfTeyStage_(uploadId);
  const clean = list.map(function (r, i) {
    const line = at + i + 1, date = epfTeyDate_(r && r[0]), amount = Number(r && r[7]), side = String(r && r[4] || '');
    if (!date || date < EPF_TEY_FROM_ || date >= EPF_TEY_END_) throw new Error('Voucher line ' + line + ' has no valid date between 01-04-2020 and 31-03-2026.');
    if (!String(r[3] || '').trim() || !(amount >= 0) || (side !== 'Dr' && side !== 'Cr')) throw new Error('Voucher line ' + line + ' needs a ledger name, an amount and Dr or Cr.');
    return r.slice(0, 7).map(function (v) { return String(v == null ? '' : v).slice(0, 2000); }).concat([amount]);
  });
  // Plain text, so dates and numbers stay as written and no text becomes a formula.
  stage.sheet.getRange(at + 2, 1, clean.length, 7).setNumberFormat('@');
  stage.sheet.getRange(at + 2, 1, clean.length, 8).setValues(clean);
  return { success: true, saved: clean.length };
}

// Step 3: compare every ledger with the bridge's opening at 01-04-2026, then put it in use.
function epfAdminTallyEarlierFinish(token, uploadId, total, openingRows, fileName) {
  const admin = epfRequireAdmin_(token);
  const stage = epfTeyStage_(uploadId), values = epfTeyValues_(stage.sheet, EPF_TEY_VOUCHER_HEADERS_.length);
  if (!values.length || values.length !== Number(total) || values.some(function (r) { return !r[0]; })) throw new Error('Only ' + values.length + ' of ' + total + ' voucher lines arrived. Choose the file again.');
  const balance = Object.create(null), names = Object.create(null), openings = [];
  (Array.isArray(openingRows) ? openingRows : []).forEach(function (r) {
    const name = String(r && r[0] || '').trim(), key = epfNormalize_(name), dr = Number(r && r[2]) || 0, cr = Number(r && r[3]) || 0;
    if (!key) return;
    if (names[key]) throw new Error('The opening balances list the ledger "' + name + '" twice.');
    names[key] = name; balance[key] = dr - cr;
    openings.push([name, String(r[1] || ''), dr, cr]);
  });
  if (!openings.length) throw new Error('The file has no opening balances at 01-04-2020 (worksheet "Tally Opening Import").');
  values.forEach(function (r) {
    const key = epfNormalize_(r[3]);
    names[key] = names[key] || String(r[3]);
    balance[key] = (balance[key] || 0) + (r[4] === 'Dr' ? 1 : -1) * Number(r[7]);
  });
  const bridge = Object.create(null);
  epfTallyBridgeRows_('Portal Opening Import').records.forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']);
    if (!key || bridge[key] !== undefined) return;
    names[key] = names[key] || String(r['Ledger Name']);
    bridge[key] = epfPortfolioNumber_(r['Opening Dr']) - epfPortfolioNumber_(r['Opening Cr']);
  });
  // A ledger with an opening in neither list (Tally's own "Profit & Loss A/c") cannot be compared; it is named in the result.
  const listed = Object.create(null), notCompared = [];
  openings.forEach(function (o) { listed[epfNormalize_(o[0])] = true; });
  Object.keys(names).forEach(function (key) { if (!listed[key] && bridge[key] === undefined) notCompared.push(key); });
  const wrong = Object.keys(names).filter(function (key) { return notCompared.indexOf(key) < 0 && Math.abs((balance[key] || 0) - (bridge[key] || 0)) > 0.01; });
  if (wrong.length) {
    stage.ss.deleteSheet(stage.sheet);
    return { success: false, message: 'Not put in use: ' + wrong.length + ' ledger(s) do not come to the Tally opening of 01-04-2026. ' + wrong.slice(0, 5).map(function (key) {
      return names[key] + ': this file ' + epfTeyDrCr_(balance[key]) + ', portal ' + epfTeyDrCr_(bridge[key]);
    }).join('; ') + '. Nothing was changed.' };
  }
  // Openings first, then swap the vouchers in: an interruption leaves the earlier load usable.
  let openingSheet = stage.ss.getSheetByName(EPF_TEY_OPENINGS_);
  if (openingSheet) openingSheet.clearContents(); else openingSheet = stage.ss.insertSheet(EPF_TEY_OPENINGS_);
  openingSheet.getRange(1, 1, openings.length + 1, 2).setNumberFormat('@');
  openingSheet.getRange(1, 1, openings.length + 1, 4).setValues([EPF_TEY_OPENING_HEADERS_].concat(openings));
  const old = stage.ss.getSheetByName(EPF_TEY_VOUCHERS_);
  if (old) stage.ss.deleteSheet(old);
  stage.sheet.setName(EPF_TEY_VOUCHERS_);
  EPF_TEY_CACHE_ = null;
  return { success: true, ledgers: openings.length, rows: values.length,
    message: values.length + ' voucher lines from 01-04-2020 to 31-03-2026 are in use (' + String(fileName || 'file').slice(0, 120) + '). All ' + openings.length + ' ledgers with an opening come exactly to the Tally opening of 01-04-2026.' +
      (notCompared.length ? ' Not compared (no opening in Tally\'s list): ' + notCompared.slice(0, 5).map(function (key) { return names[key]; }).join(', ') + '.' : '') + ' Present balances are unchanged.' };
}

function epfTeyDrCr_(net) {
  const n = Math.round((net || 0) * 100) / 100;
  return '₹' + Math.abs(n).toFixed(2) + (n < 0 ? ' Cr' : ' Dr');
}
