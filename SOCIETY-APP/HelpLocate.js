/**
 * Help box for administrators (owner, 20-12-2026): from an error message, open
 * the exact spreadsheet row of each record it names, to check it. Read-only:
 * this only finds the row and returns a link; nothing is changed. Members
 * cannot call it (administrator session required).
 */

// Where each kind of number lives: sheet and the column that holds it.
const EPF_HELP_LOCATE_PLACES_ = [
  { re: /^PI-/i, places: [['PAYMENT_INTIMATIONS', 'Intimation ID'], ['PAYMENT_ALLOCATIONS', 'Intimation ID'], ['JOURNAL', 'Source ID']] },
  { re: /^LTX-/i, places: [['LOAN_TRANSACTIONS', 'Transaction ID'], ['LOAN_ACCOUNT_LEDGER', 'Ledger Entry ID']] },
  { re: /^RCP-/i, places: [['RECEIPTS', 'Receipt Number'], ['JOURNAL', 'Source ID']] },
  { re: /^(JRN|JE)-/i, places: [['JOURNAL', 'Journal Entry ID']] },
  { re: /^(LA|PLAN|FLAN)-/i, places: [['LOANS', 'Loan Account ID'], ['LOAN_APPLICATIONS', 'Application ID']] },
  { re: /^CS\d{10}$|^CLM-?\d+/i, places: [['MEMBERS', 'Member ID']] }
];

function epfAdminLocateRecord(token, recordId) {
  try {
    epfRequireAdmin_(token);
    const id = String(recordId || '').trim();
    if (!/^[A-Za-z]{2,6}-?[A-Za-z0-9-]{2,40}$/.test(id)) throw new Error('That does not look like a record number.');
    const base = id.replace(/-S\d+$/i, '');
    const rule = EPF_HELP_LOCATE_PLACES_.find(function (r) { return r.re.test(id); });
    if (!rule) throw new Error('The portal does not know which sheet holds ' + id + '.');
    const ss = epfGetSpreadsheet_();
    const found = [];
    rule.places.forEach(function (place) {
      if (found.length >= 3) return;
      const sheetName = EPF_PORTAL_SHEETS[place[0]];
      const table = epfSafeCall_(function () { return epfReadTable_(sheetName, false); }, null);
      if (!table || !table.sheet) return;
      const rows = table.records.filter(function (row) {
        const v = String(epfReadCell_(row, place[1]) || '').trim();
        return v === id || v === base || v.replace(/-S\d+$/i, '') === base;
      });
      rows.slice(0, 3).forEach(function (row) {
        found.push({ sheet: sheetName, row: row._rowNumber, column: place[1],
          url: ss.getUrl() + '#gid=' + table.sheet.getSheetId() + '&range=A' + row._rowNumber + ':' + epfHelpColumnLetter_(table.headers.length) + row._rowNumber });
      });
    });
    if (!found.length) return { success: false, message: id + ' was not found in ' + rule.places.map(function (p) { return EPF_PORTAL_SHEETS[p[0]]; }).join(', ') + '.' };
    return { success: true, id: id, rows: found };
  } catch (error) { return { success: false, message: error.message || 'The record could not be located.' }; }
}

function epfHelpColumnLetter_(n) {
  let s = '', x = Math.max(1, Number(n) || 1);
  while (x > 0) { const m = (x - 1) % 26; s = String.fromCharCode(65 + m) + s; x = Math.floor((x - 1) / 26); }
  return s;
}
