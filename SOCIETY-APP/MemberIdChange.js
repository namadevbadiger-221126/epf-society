/*
 * Member ID corrected by the Audit Cell (owner, 23-12-2026: "everything can be
 * done by audit cell"). Same file in both apps; used by StatusFlag.js.
 *
 * The Member ID links every record of a member, so it is changed in every
 * "... Member ID" column of the Master Database and of the bank statement
 * archive in one go, and each change is a row of the sheet "Member ID Changes".
 *
 * Not written, on purpose:
 *  - Tally: the Tally bridge, the earlier Tally years and the "Finance Tally ..."
 *    sheets keep the old ID. They are read with the present one (epfMidRead_).
 *  - SPAN / PLAN / FIXD / FLAN numbers: loans and Tally ledgers carry them.
 *  - Old letters, PDFs, remarks and the text inside older requests.
 */

const EPF_MID_SHEET_ = 'Member ID Changes';
const EPF_MID_HEADERS_ = ['Change ID', 'Changed At', 'Changed By', 'Old ID', 'New ID', 'Member Name', 'Records Changed', 'Where', 'Reason', 'Status', 'Finished At'];

function epfMidIsTally_(sheetName) { return /^finance\s*tally/i.test(String(sheetName || '').trim()); }

// Changes in the order they were made. A started one counts: its rows are moving.
function epfMidChanges_() {
  return epfSafeCall_(function () {
    if (!epfFindSheet_(EPF_MID_SHEET_)) return [];
    return epfReadTable_(EPF_MID_SHEET_, false).records.filter(function (r) { return ['DONE', 'STARTED'].indexOf(String(epfReadCell_(r, 'Status'))) >= 0; })
      .map(function (r) { return { from: String(epfReadCell_(r, 'Old ID')).trim(), to: String(epfReadCell_(r, 'New ID')).trim() }; });
  }, []);
}

// Rows read from a Tally source: the old Member ID is shown as the present one.
function epfMidRead_(records) {
  const changes = records.length ? epfMidChanges_() : [];
  if (!changes.length) return records;
  const seen = Object.create(null), columns = Object.keys(records[0]).filter(function (k) { return /memberid$/.test(epfNormalize_(k)); });
  const now = function (value) {
    const id = String(value).trim();
    if (!(id in seen)) seen[id] = changes.reduce(function (v, c) { return epfMemberIdMatches_(v, c.from) ? c.to : v; }, id);
    return seen[id] === id ? value : seen[id];
  };
  records.forEach(function (r) { columns.forEach(function (c) { if (r[c] !== '' && r[c] != null) r[c] = now(r[c]); }); });
  return records;
}

// Every cell that holds `id`, as [{ book, sheet, name, column, cells: [{ row, old, now }] }].
function epfMidCells_(id, to) {
  const out = [], swap = function (value) {
    const text = String(value == null ? '' : value).trim();
    if (!text || value instanceof Date) return null;
    if (epfMemberIdMatches_(text, id)) return to;
    if (!/[,;\n]/.test(text)) return null;
    let hit = false;
    const list = text.split(/([,;\n]\s*)/).map(function (p) { if (!epfMemberIdMatches_(p, id)) return p; hit = true; return to; }).join('');
    return hit ? list : null;
  };
  const archive = epfFinanceExistingBankArchive_();
  [epfGetSpreadsheet_()].concat(archive ? [archive.spreadsheet] : []).forEach(function (book, n) {
    book.getSheets().forEach(function (sheet) {
      const name = sheet.getName(), last = sheet.getLastRow(), width = sheet.getLastColumn();
      if (last < 2 || !width || name === EPF_MID_SHEET_ || epfMidIsTally_(name)) return;
      sheet.getRange(1, 1, 1, width).getValues()[0].forEach(function (header, i) {
        const norm = epfNormalize_(header), key = norm === 'historykey';
        if (!key && !/memberids?$/.test(norm)) return;
        const cells = [];
        sheet.getRange(2, i + 1, last - 1, 1).getValues().forEach(function (r, k) {
          const text = String(r[0]), cut = text.indexOf('|');
          const now = key ? (cut > 0 && epfMemberIdMatches_(text.slice(0, cut), id) ? to + text.slice(cut) : null) : swap(r[0]);
          if (now != null) cells.push({ row: k + 2, old: r[0], now: now });
        });
        if (cells.length) out.push({ sheet: sheet, name: (n ? 'Bank statements: ' : '') + name, column: i + 1, cells: cells });
      });
    });
  });
  return out;
}

function epfMidWrite_(groups, which) {
  groups.forEach(function (g) {
    const formulas = g.sheet.getRange(2, g.column, g.sheet.getLastRow() - 1, 1).getFormulas();
    let run = [];
    const flush = function () { if (run.length) g.sheet.getRange(run[0].row, g.column, run.length, 1).setValues(run.map(function (c) { return [c[which]]; })); run = []; };
    g.cells.forEach(function (c) {
      if (formulas[c.row - 2] && formulas[c.row - 2][0]) return; // follows its own source
      if (run.length && run[run.length - 1].row !== c.row - 1) flush();
      run.push(c);
    });
    flush();
  });
  epfCacheDirty_();
  EPF_FINANCE_ARCHIVE_CACHE_ = null;
}

// The new ID typed by the Audit Cell, checked. Nothing is written.
function epfMidPlan_(member, typed) {
  const from = String(epfReadCell_(member, 'Member ID')).trim(), closed = !!epfClmKey_(from);
  const to = String(typed || '').toUpperCase().replace(/\s/g, '');
  if (!(closed ? /^CLM-\d{4,}$/ : /^CS[6-9]\d{9}$/).test(to)) throw new Error(closed ? 'The Member ID of a closed member is CLM- and a number, for example CLM-0001.' : 'A Member ID is CS and a 10-digit mobile number, for example CS9000000001.');
  const others = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.filter(function (m) { return Number(m._rowNumber) !== Number(member._rowNumber); });
  if (others.some(function (m) { return epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), to); }) || intakeMatches_(others, to).length) throw new Error('This Member ID, or its mobile number, already belongs to another member.');
  const digits = epfMemberIdKey_(to);
  if (digits && others.some(function (m) { return EPF_ACCOUNT_KINDS_.some(function (k) { return String(epfReadCell_(m, k[0]) || '').replace(/^[A-Z]+-/i, '') === digits; }); })) throw new Error('Another member’s account numbers use this number.');
  if (epfFindSheet_(EPF_MT_REQ_SHEET_) && epfReadTable_(EPF_MT_REQ_SHEET_, false).records.some(function (r) { return String(epfReadCell_(r, 'Status')) === 'PENDING_APPROVAL' && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), from); })) throw new Error('A correction of this member is waiting for approval (Member-wise Transactions). Approve or reject it first.');
  // The same member written another way (CS-900…): nothing to join, only spelled right.
  if (!epfMemberIdMatches_(from, to)) {
    const there = epfMidCells_(to, to).map(function (g) { return g.name; });
    if (['Portal Opening Import', 'Portal Voucher Import', 'Member FD Register'].some(function (s) { return epfTallyBridgeRowsOptional_(s).records.some(function (r) { return epfMemberIdMatches_(r['Member ID'], to); }); })) there.push('Tally');
    if (there.length) throw new Error('Some records already carry ' + to + ' (' + there.filter(function (n, i) { return there.indexOf(n) === i; }).join(', ') + '). They would be mixed with this member’s records, so the ID is not changed. Ask the office whose records they are.');
  }
  const groups = epfMidCells_(from, to), count = Object.create(null);
  groups.forEach(function (g) { count[g.name] = (count[g.name] || 0) + g.cells.length; });
  return { from: from, to: to, groups: groups, total: Object.keys(count).reduce(function (s, n) { return s + count[n]; }, 0), where: Object.keys(count).map(function (n) { return n + ' ' + count[n]; }).join(', ') };
}

function epfMidMovePassword_(from, to) {
  const props = PropertiesService.getScriptProperties(), a = epfMemberPasswordPropertyKey_(from), b = epfMemberPasswordPropertyKey_(to), saved = props.getProperty(a);
  if (!saved || a === b) return;
  props.setProperty(b, saved); props.deleteProperty(a);
}

// Inside the lock. Returns { undo }.
function epfMidApply_(plan, who, name, reason) {
  epfSafeCall_(function () { epfMemberAccountNumbers_(plan.from); }, null); // fixed before the ID they come from changes
  if (!epfFindSheet_(EPF_MID_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_MID_SHEET_);
    sheet.getRange(1, 1, 1, EPF_MID_HEADERS_.length).setValues([EPF_MID_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  const id = epfNewId_('MID');
  epfAppendRecordUnlocked_(EPF_MID_SHEET_, { 'Change ID': id, 'Changed At': new Date(), 'Changed By': who, 'Old ID': plan.from, 'New ID': plan.to, 'Member Name': name, 'Records Changed': plan.total, 'Where': plan.where, 'Reason': reason, 'Status': 'STARTED' });
  SpreadsheetApp.flush();
  const undo = function () { epfMidWrite_(plan.groups, 'old'); epfMidMovePassword_(plan.to, plan.from); epfMidStatus_(id, 'TAKEN BACK'); };
  try { epfMidWrite_(plan.groups, 'now'); epfMidMovePassword_(plan.from, plan.to); epfMidStatus_(id, 'DONE'); }
  catch (error) { undo(); throw error; }
  return { undo: undo };
}
function epfMidStatus_(id, status) {
  const table = epfReadTable_(EPF_MID_SHEET_, true), row = table.records.find(function (r) { return String(epfReadCell_(r, 'Change ID')) === id; });
  epfSetRecordFields_(table, row, { 'Status': status, 'Finished At': new Date() });
  SpreadsheetApp.flush();
}

// Inside the lock: a change that Google stopped part-way is completed.
function epfMidFinish_() {
  if (!epfFindSheet_(EPF_MID_SHEET_)) return;
  epfReadTable_(EPF_MID_SHEET_, false).records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Status')) !== 'STARTED') return;
    const from = String(epfReadCell_(r, 'Old ID')).trim(), to = String(epfReadCell_(r, 'New ID')).trim();
    epfMidWrite_(epfMidCells_(from, to), 'now');
    epfMidMovePassword_(from, to);
    epfPuSignOut_(from, 0);
    epfMidStatus_(String(epfReadCell_(r, 'Change ID')), 'DONE');
  });
}
function epfMidWaiting_() {
  return !!epfFindSheet_(EPF_MID_SHEET_) && epfReadTable_(EPF_MID_SHEET_, false).records.some(function (r) { return String(epfReadCell_(r, 'Status')) === 'STARTED'; });
}
