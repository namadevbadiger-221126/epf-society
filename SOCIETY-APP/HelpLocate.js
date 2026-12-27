/**
 * Help box for administrators (owner, 20-12-2026): from an error message, open
 * the exact spreadsheet row of each record it names, to check it. Read-only:
 * this only finds the row and returns a link; nothing is changed. Members
 * cannot call it (administrator session required).
 */

// Where each kind of number lives: sheet (EPF_PORTAL_SHEETS key or the sheet's
// own name) and the column that holds it. prefix: true also finds values that
// start with the number (BANKROW-<line>-M1, PI-…-S01).
// 22-12-2026 (owner: every entry and error should open its spreadsheet row):
// bank statement lines (BANKREC-, in the bank statement archive), Cash & Bank
// postings (BANKROW-, CBL-), share rows (SHR-), clean-up requests (MCR-) and
// the PNB Reset Register (PRS-) added.
const EPF_HELP_LOCATE_PLACES_ = [
  { re: /^PI-/i, places: [['PAYMENT_INTIMATIONS', 'Intimation ID'], ['PAYMENT_ALLOCATIONS', 'Intimation ID'], ['JOURNAL', 'Source ID', true]] },
  { re: /^LTX-/i, places: [['LOAN_TRANSACTIONS', 'Transaction ID'], ['LOAN_ACCOUNT_LEDGER', 'Ledger Entry ID']] },
  { re: /^RCP-/i, places: [['RECEIPTS', 'Receipt Number'], ['JOURNAL', 'Source ID']] },
  { re: /^(JRN|JE)-/i, places: [['JOURNAL', 'Journal Entry ID']] },
  { re: /^(LA|PLAN|FLAN)-/i, places: [['LOANS', 'Loan Account ID'], ['LOAN_APPLICATIONS', 'Application ID']] },
  { re: /^CS\d{10}$|^CLM-?\d+/i, places: [['MEMBERS', 'Member ID']] },
  { re: /^BANKREC-/i, archive: true, places: [['JOURNAL', 'Source ID', true]] },
  { re: /^(BANKROW|CBL)-/i, places: [['JOURNAL', 'Source ID', true]] },
  { re: /^SHR-/i, places: [['SHARE_TRANSACTIONS', 'Transaction ID'], ['JOURNAL', 'Source ID', true]] },
  { re: /^STL-/i, places: [['Shares To Loan Corrections', 'Correction ID'], ['JOURNAL', 'Source ID']] },
  { re: /^HDC-/i, places: [['Head Corrections', 'Correction ID'], ['JOURNAL', 'Source ID']] },
  { re: /^LTS-/i, places: [['Loan To Shares Corrections', 'Correction ID'], ['JOURNAL', 'Source ID']] },
  { re: /^TSC-/i, places: [['Tally Split Corrections', 'Correction ID'], ['JOURNAL', 'Source ID']] },
  { re: /^MCR-/i, places: [['Member Cleanup Requests', 'Request ID']] },
  { re: /^PRS-/i, places: [['PNB Reset Register', 'Reset Line ID']] }
];

function epfAdminLocateRecord(token, recordId) {
  try {
    epfRequireAdmin_(token);
    const id = String(recordId || '').trim();
    if (!/^[A-Za-z]{2,8}-?[A-Za-z0-9-]{2,60}$/.test(id)) throw new Error('That does not look like a record number.');
    const base = id.replace(/-S\d+$/i, '');
    // Unknown kind of number: try the bank statement lines and the Journal.
    const rule = EPF_HELP_LOCATE_PLACES_.find(function (r) { return r.re.test(id); }) || { archive: true, places: [['JOURNAL', 'Source ID', true]] };
    const found = [], looked = [];
    const rowUrl = function (ss, table, rowNumber) {
      return ss.getUrl() + '#gid=' + table.sheet.getSheetId() + '&range=A' + rowNumber + ':' + epfHelpColumnLetter_(table.headers.length) + rowNumber;
    };
    // A bank statement line lives in the bank statement archive spreadsheet.
    if (rule.archive) {
      looked.push('bank statement archive (Reconciliation Queue)');
      epfSafeCall_(function () {
        const archive = epfFinanceExistingBankArchive_();
        if (!archive) return;
        const table = epfFinanceReadExternalTable_(archive.spreadsheet.getSheetByName('Reconciliation Queue'));
        table.records.filter(function (row) { return String(row['Reconciliation ID'] || '').trim() === id; }).slice(0, 1).forEach(function (row) {
          found.push({ sheet: 'Bank statement archive · Reconciliation Queue', row: row._rowNumber, column: 'Reconciliation ID', url: rowUrl(archive.spreadsheet, table, row._rowNumber) });
        });
      }, null);
    }
    const ss = epfGetSpreadsheet_();
    rule.places.forEach(function (place) {
      if (found.length >= 4) return;
      const sheetName = EPF_PORTAL_SHEETS[place[0]] || place[0];
      looked.push(sheetName);
      const table = epfSafeCall_(function () { return epfReadTable_(sheetName, false); }, null);
      if (!table || !table.sheet) return;
      const rows = table.records.filter(function (row) {
        const v = String(epfReadCell_(row, place[1]) || '').trim();
        if (!v) return false;
        if (v === id || v === base || v.replace(/-S\d+$/i, '') === base) return true;
        return !!place[2] && (v.indexOf(id + '-') === 0 || v.indexOf('-' + id) >= 0);
      });
      rows.slice(0, 3).forEach(function (row) {
        found.push({ sheet: sheetName, row: row._rowNumber, column: place[1], url: rowUrl(ss, table, row._rowNumber) });
      });
    });
    if (!found.length) return { success: false, message: id + ' was not found in ' + looked.join(', ') + '.' };
    return { success: true, id: id, rows: found };
  } catch (error) { return { success: false, message: error.message || 'The record could not be located.' }; }
}

function epfHelpColumnLetter_(n) {
  let s = '', x = Math.max(1, Number(n) || 1);
  while (x > 0) { const m = (x - 1) % 26; s = String.fromCharCode(65 + m) + s; x = Math.floor((x - 1) / 26); }
  return s;
}
