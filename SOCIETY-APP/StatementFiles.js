/*
 * Uploaded bank statement files (owner, 26-12-2026: "For a small mistake of
 * bank statement upload instead of removing a file data and to allow only one
 * file you are creating and adding too much work").
 *
 * Cash & Bank Book → PNB Statement → Uploaded statement files:
 *  - every file has "Remove this file". Its bank lines go, with everything
 *    that was recorded from them, and its dates can be uploaded again.
 *  - a bank line that another file has too stays, once, with what is recorded.
 *  - what was not made from the file stays in the books (a payment the member
 *    sent, a loan sanctioned in the portal): it joins the statement again when
 *    the right file is uploaded.
 *  - the portal keeps one copy of a bank line by itself (epfSuTidy_).
 * Nothing is deleted: the lines get Status RESET (as after the PNB reset, so
 * no screen counts them) with the decision FILE_REMOVED, entries get their
 * reversal, and the original file stays in the archive.
 * Dry-run scenario: epfDryRunRemoveFile.
 */
const EPF_SU_REMOVED_ = 'REMOVED';
const EPF_SU_PER_CALL_ = 6;
const EPF_SU_MADE_ = /^(BANKROW|CASHSHR)-/; // entries made from a bank line

function epfSuLog_(tables) {
  return tables && tables.archive && tables.archive.spreadsheet ? epfFinanceReadExternalTable_(tables.archive.spreadsheet.getSheetByName('Statement Upload Log')) : { records: [] };
}
function epfSuGone_(row) { return String(epfReadCell_(row, 'Archive Status') || '').trim().toUpperCase() === EPF_SU_REMOVED_; }

// The PNB files uploaded since the last PNB reset that are not removed.
function epfSuUploads_(tables) {
  const resetAt = epfPnbResetAt_();
  return epfSuLog_(tables).records.filter(function (r) {
    if (epfSuGone_(r) || epfCbAccountFor_(epfReadCell_(r, 'Bank Ledger Name')) !== 'PNB' || !String(epfReadCell_(r, 'Import Batch') || '').trim()) return false;
    const v = epfReadCell_(r, 'Uploaded At'), at = v instanceof Date ? v : (v ? new Date(v) : null);
    return !resetAt || (at && !isNaN(at.getTime()) && at >= resetAt);
  }).map(function (r) {
    return { batch: String(epfReadCell_(r, 'Import Batch')).trim(), row: r, file: String(epfReadCell_(r, 'Source File') || ''), from: epfCbDate_(epfReadCell_(r, 'From Date')), to: epfCbDate_(epfReadCell_(r, 'To Date')),
      at: epfReadCell_(r, 'Uploaded At'), by: String(epfReadCell_(r, 'Uploaded By') || ''), skipped: Number(epfReadCell_(r, 'Duplicate Rows Skipped')) || 0, raw: String(epfReadCell_(r, 'Raw Worksheet') || '') };
  });
}

// The files for the screen, the newest first.
function epfSuFiles_(tables, statement) {
  const stamp = function (v, f) { const d = v instanceof Date ? v : (v ? new Date(v) : null); return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, 'Asia/Kolkata', f) : ''; };
  return epfSuUploads_(tables).map(function (u) {
    const mine = statement.filter(function (s) { return s.batch === u.batch; }), done = mine.filter(function (s) { return s.status !== 'PENDING'; });
    return { batch: u.batch, file: u.file, from: stamp(u.from, 'dd-MM-yyyy'), to: stamp(u.to, 'dd-MM-yyyy'), at: stamp(u.at, 'dd-MM-yyyy HH:mm'), by: u.by, lines: mine.length, recorded: done.length, order: (u.at instanceof Date ? u.at : new Date(u.at || 0)).getTime() || 0 };
  }).sort(function (a, b) { return b.order - a.order; });
}

/* ---------- one copy of a bank line ---------- */

function epfSuSet_(tables, updates) {
  const byTable = [];
  updates.forEach(function (u) {
    const table = tables.tableById[String(epfReadCell_(u.row, 'Reconciliation ID') || '').trim()];
    if (!table) return;
    let g = byTable.find(function (x) { return x.table === table; });
    if (!g) byTable.push(g = { table: table, list: [] });
    g.list.push(u);
    Object.keys(u.fields).forEach(function (f) { const h = table.headers.find(function (x) { return epfNormalize_(x) === epfNormalize_(f); }); if (h) u.row[h] = u.fields[f]; });
  });
  byTable.forEach(function (g) { epfPrBulkSet_(g.table, g.list); });
}

// Extra copies of bank lines from an overlapping file are set aside without
// asking. Only when both copies are recorded as different entries is the
// second recording left for the button (it takes money out of the accounts).
function epfSuTidy_(admin, tables) {
  const free = epfCbStatementRepeats_(epfCbStatementRows_(tables)).filter(function (r) { return !r.bothRecorded || r.copy.linked === r.keep.linked || !epfCbLinkedStillLive_(r.copy.linked); });
  if (!free.length) return 0;
  epfSuSet_(tables, free.map(function (r) { return { row: r.copy.row, fields: epfSuCopyFields_(admin, r) }; }));
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_REPEAT_SET_ASIDE', 'Account': 'PNB', 'Amount': 0, 'Note': free.length + ' bank line(s) that were in two files: one copy kept. ' + free.map(function (r) { return r.copy.id; }).join(', ').slice(0, 900) });
  return free.length;
}
function epfSuCopyFields_(admin, r) {
  return { 'Status': 'DUPLICATE', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Reconciliation Decision': 'REPEATED_UPLOAD', 'Decision Reason': 'The same bank line is in two uploaded files; one copy is kept.',
    'Notes': (r.copy.notes ? r.copy.notes + ' · ' : '') + 'Same bank line as ' + r.keep.id + ' (' + (r.keep.file || 'earlier upload') + '); not a second transaction.' };
}

/* ---------- what was recorded from a line ---------- */

function epfSuBase_(id) { return String(id || '').replace(/-S\d+$/, ''); }

// The entries linked to a line, once per payment: made = from the statement.
function epfSuEntries_(line) {
  const tokens = String(line.linked || '').split(/[,\s]+/).filter(Boolean), seen = Object.create(null), out = [];
  if (!tokens.length) return out;
  const all = epfCbJournalEntries_();
  const fromLine = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Upload Reference') || '').trim() && /Punjab National Bank statement line/i.test(String(epfReadCell_(r, 'Member Note') || ''))) fromLine[String(epfReadCell_(r, 'Intimation ID') || '').trim()] = true;
  });
  const take = function (e) {
    const key = e.sourceType === 'PAYMENT_INTIMATION' ? epfSuBase_(e.sourceId) : e.id;
    if (seen[key]) return;
    seen[key] = true;
    out.push({ key: key, entry: e, made: e.sourceType === 'PAYMENT_INTIMATION' ? !!fromLine[key] : EPF_SU_MADE_.test(e.sourceId || '') });
  };
  all.forEach(function (e) { if (tokens.some(function (t) { return t === e.id || t === e.sourceId || t === epfSuBase_(e.sourceId); })) take(e); });
  // Shares part paid by bank: the cash part was recorded with the line.
  out.slice().forEach(function (x) {
    const pair = /^BANKROW-/.test(x.entry.sourceId || '') ? x.entry.sourceId.replace(/^BANKROW-/, 'CASHSHR-') : '';
    if (pair) all.forEach(function (e) { if (e.sourceId === pair) take(e); });
  });
  return out;
}

// Takes one entry out through its own routine. Later payments of the loan
// stay; their balances follow.
function epfSuUndo_(token, admin, x, why) {
  epfAuditPutBack_(admin, { journalIds: epfCbJournalEntries_().filter(function (e) { return e.id === x.entry.id || (x.entry.sourceType === 'PAYMENT_INTIMATION' && e.sourceType === 'PAYMENT_INTIMATION' && epfSuBase_(e.sourceId) === x.key); }).map(function (e) { return e.id; }) }, 'FILE');
  let r;
  if (x.entry.sourceType === 'PAYMENT_INTIMATION') {
    EPF_VOID_DUPLICATE_SHIFT_ = x.key; EPF_VOID_SHIFT_WORD_ = 'payment';
    try { r = epfSfFree_(function () { return epfVoidVerifiedPaymentRecord(token, x.key, 'INTIMATION', why); }); } finally { EPF_VOID_DUPLICATE_SHIFT_ = null; EPF_VOID_SHIFT_WORD_ = 'duplicate'; }
  } else {
    const before = EPF_MX_FIXING_;
    if (x.entry.sourceType === 'CASHBANK_LOAN_PAID') EPF_MX_FIXING_ = x.key;
    try { r = epfSfFree_(function () { return epfCbCashRemove_(token, admin, { journalId: x.key, reason: why }); }); } finally { EPF_MX_FIXING_ = before; }
  }
  epfCacheDirty_();
  if (!r || !r.success) throw new Error(r && r.message || 'it could not be taken out');
}

// Everything made from one line, out. What cannot go stays and is named.
function epfSuUndoLine_(token, admin, line, why) {
  const out = { undone: 0, own: 0, kept: [] }, quiet = EPF_SUPPRESS_EMAIL_;
  EPF_SUPPRESS_EMAIL_ = true;
  try {
    epfSuEntries_(line).sort(function (a, b) { return b.entry.date - a.entry.date; }).forEach(function (x) {
      if (!x.made) { out.own++; return; }
      try { epfSuUndo_(token, admin, x, why); out.undone++; }
      catch (error) { epfCacheDirty_(); out.kept.push((x.entry.sourceType === 'PAYMENT_INTIMATION' ? x.key : x.entry.id) + ': ' + (error && error.message || error)); }
    });
  } finally { EPF_SUPPRESS_EMAIL_ = quiet; }
  return out;
}

/* ---------- remove a file ---------- */

// Is this line in the original of another file, which left it out at the
// upload because this file had it already?
function epfSuInRaw_(tables, upload, line, cache) {
  if (!upload.skipped || !upload.raw || !upload.from || !upload.to || line.date < upload.from || line.date > upload.to) return false;
  const rows = cache[upload.batch] || (cache[upload.batch] = (function () {
    const sheet = tables.archive.spreadsheet.getSheetByName(upload.raw);
    return sheet && sheet.getLastRow() ? sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues() : [];
  })());
  const number = function (c) { const t = String(c == null ? '' : c).replace(/[₹,\s]/g, '').replace(/(cr|dr)\.?$/i, ''); return t && isFinite(Number(t)) ? Math.abs(Number(t)) : NaN; };
  const i = rows.findIndex(function (cells) {
    return cells && cells.some(function (c) { return Math.abs(number(c) - line.amount) < 0.01; }) && (line.balance == null || cells.some(function (c) { return Math.abs(number(c) - Math.abs(line.balance)) < 0.01; })) &&
      cells.some(function (c) { const d = c === '' || typeof c === 'number' ? null : epfSafeCall_(function () { return epfFinanceDate_(c); }, null); return d && Math.abs(d - line.date) < 43200000; });
  });
  if (i < 0) return false;
  rows[i] = null; // each line of that file answers for one bank line
  return true;
}

// What happens to each line of the file.
function epfSuPlan_(tables, batch) {
  const lines = epfCbStatementRows_(tables), mine = lines.filter(function (s) { return s.batch === batch; }), others = lines.filter(function (s) { return s.batch !== batch; });
  const uploads = epfSuUploads_(tables).filter(function (u) { return u.batch !== batch; }), live = Object.create(null), used = Object.create(null), cache = {};
  uploads.forEach(function (u) { live[u.batch] = true; });
  // Copies that were set aside because this file had the line.
  const aside = tables.records.filter(function (r) { return String(epfReadCell_(r, 'Status') || '').trim().toUpperCase() === 'DUPLICATE' && live[String(epfReadCell_(r, 'Import Batch') || '').trim()]; }).map(function (r) {
    return { id: String(epfReadCell_(r, 'Reconciliation ID')), row: r, aside: true, facts: epfBankLineFacts_(epfReadCell_(r, 'Bank Ledger Name'), epfReadCell_(r, 'Transaction Date'), epfReadCell_(r, 'Statement Debit/Credit'), epfReadCell_(r, 'Amount'), epfReadCell_(r, 'Statement Balance'), epfReadCell_(r, 'Reference'), epfReadCell_(r, 'Narration')) };
  });
  const plan = { move: [], stay: [], open: [], recorded: [] };
  mine.forEach(function (s) {
    const copy = others.concat(aside).find(function (o) { return !used[o.id] && epfBankLineSame_(o.facts, s.facts); });
    if (copy) { used[copy.id] = true; plan.move.push({ line: s, copy: copy }); if (!copy.aside && copy.status !== 'PENDING' && s.status !== 'PENDING' && copy.linked !== s.linked && epfCbLinkedStillLive_(s.linked)) plan.recorded.push(s); return; }
    const other = uploads.find(function (u) { return epfSuInRaw_(tables, u, s, cache); });
    if (other) { plan.stay.push({ line: s, upload: other }); return; }
    if (s.status === 'PENDING') plan.open.push(s); else plan.recorded.push(s);
  });
  return plan;
}

// Action FILE_REMOVE { batch }. The page calls again until nothing is left.
function epfSuRemove_(token, admin, req) {
  const batch = String(req.batch || '').trim(), started = Date.now(), done = { undone: 0, own: 0, kept: [] };
  let tables = epfFinanceBankQueueTables_(admin.userId, false);
  const upload = epfSuUploads_(tables).find(function (u) { return u.batch === batch; });
  if (!upload) return { success: true, finished: true, undone: 0, own: 0, kept: [], message: 'This file is already removed.' };
  const name = upload.file || 'the statement file', gone = function (note) {
    return { 'Status': 'RESET', 'Reconciliation Decision': 'FILE_REMOVED', 'Matched Portal Intimation ID': '', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Decision Reason': 'File removed: ' + name, 'Notes': note };
  };
  const note = function (s, text) { return (s.notes ? s.notes + ' · ' : '') + text; };
  // 1. Recorded lines, the newest first, a few in each call.
  let plan = epfSuPlan_(tables, batch), left = plan.recorded.slice().sort(function (a, b) { return b.date - a.date || b.statementRow - a.statementRow; });
  let n = 0;
  while (left.length && n < EPF_SU_PER_CALL_ && Date.now() - started < 150000) {
    const s = left.shift(), r = epfSuUndoLine_(token, admin, s, 'The statement file ' + name + ' was removed; this was recorded from its line ' + s.id + '.');
    done.undone += r.undone; done.own += r.own; done.kept = done.kept.concat(r.kept);
    tables = epfFinanceBankQueueTables_(admin.userId, false); // the routine may have opened the line again
    const row = tables.records.find(function (x) { return String(epfReadCell_(x, 'Reconciliation ID') || '').trim() === s.id; });
    if (row) epfSuSet_(tables, [{ row: row, fields: gone(note(s, 'File removed' + (s.linked ? '; it was recorded as ' + s.linked : '') + '.')) }]);
    epfSuMessagesBack_(s.id);
    n++;
  }
  if (left.length) return { success: true, finished: false, remaining: left.length, undone: done.undone, own: done.own, kept: done.kept, message: left.length + ' recorded line(s) still to take out.' };
  // 2. Lines another file has too: that copy goes on with what is recorded.
  tables = epfFinanceBankQueueTables_(admin.userId, false);
  plan = epfSuPlan_(tables, batch);
  const updates = [], keep = ['Status', 'Reviewed By', 'Reviewed At', 'Reconciliation Decision', 'Decision Reason', 'Matched Portal Intimation ID', 'Member ID', 'Notes'];
  plan.move.forEach(function (m) {
    if (m.copy.aside || (m.copy.status === 'PENDING' && m.line.status !== 'PENDING')) {
      const f = {}; keep.forEach(function (k) { const v = epfReadCell_(m.line.row, k); f[k] = v == null ? '' : v; });
      updates.push({ row: m.copy.row, fields: f });
    }
    updates.push({ row: m.line.row, fields: gone(note(m.line, 'File removed; the same bank line stays as ' + m.copy.id + '.')) });
  });
  plan.stay.forEach(function (x) { updates.push({ row: x.line.row, fields: { 'Import Batch': x.upload.batch, 'Source File': x.upload.file, 'Notes': note(x.line, 'Also in ' + (x.upload.file || 'another file') + ', which stays (' + name + ' was removed).') } }); });
  plan.open.forEach(function (s) { updates.push({ row: s.row, fields: gone(note(s, 'File removed; nothing was recorded from this line.')) }); });
  epfSuSet_(tables, updates);
  // 3. Its dates can be uploaded again.
  const log = epfSuLog_(tables), entry = log.records.find(function (r) { return String(epfReadCell_(r, 'Import Batch') || '').trim() === batch; });
  if (entry) epfSetRecordFields_(log, entry, { 'Archive Status': EPF_SU_REMOVED_ });
  epfCbWriteLog_(admin.userId, { 'Action': 'STATEMENT_FILE_REMOVED', 'Account': 'PNB', 'Amount': 0, 'Note': name + ' (' + batch + ') removed. Lines kept because another file has them: ' + (plan.move.length + plan.stay.length) + '.' });
  epfCacheDirty_();
  const both = plan.move.length + plan.stay.length;
  return { success: true, finished: true, undone: done.undone, own: done.own, kept: done.kept, shared: both, message: name + ' is removed.' };
}

// A member's message that a removed line had answered waits again, so that the
// right file finds what the payment was for.
function epfSuMessagesBack_(lineId) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
  table.records.forEach(function (r) {
    if (String(epfReadCell_(r, 'Bank Line') || '').trim() !== lineId || String(epfReadCell_(r, 'Verification Status') || '').trim() !== EPF_SF_RECORDED_) return;
    epfSetRecordFields_(table, r, { 'Verification Status': 'PENDING', 'Bank Line': '', 'Verified By': '', 'Verification Date': '', 'Verification Remarks': 'The statement file it was found in was removed; it waits for the right one.' });
  });
}

// Action COPIES_OUT: bank lines recorded from two files. The second recording goes.
function epfSuCopiesOut_(token, admin) {
  const started = Date.now(), done = { undone: 0, own: 0, kept: [] };
  let n = 0, list = [];
  epfSuTidy_(admin, epfFinanceBankQueueTables_(admin.userId, false));
  while (true) {
    const tables = epfFinanceBankQueueTables_(admin.userId, false);
    list = epfCbStatementRepeats_(epfCbStatementRows_(tables)).sort(function (a, b) { return b.copy.date - a.copy.date; });
    if (!list.length || n >= EPF_SU_PER_CALL_ || Date.now() - started > 150000) break;
    const r = list[0], u = epfSuUndoLine_(token, admin, r.copy, 'The same bank line was recorded from two statement files; it stays recorded once (line ' + r.keep.id + ').');
    done.undone += u.undone; done.own += u.own; done.kept = done.kept.concat(u.kept);
    const now = epfFinanceBankQueueTables_(admin.userId, false), row = now.records.find(function (x) { return String(epfReadCell_(x, 'Reconciliation ID') || '').trim() === r.copy.id; });
    epfSuSet_(now, [{ row: row, fields: epfSuCopyFields_(admin, r) }]);
    n++;
  }
  return { success: true, finished: !list.length, remaining: list.length, undone: done.undone, own: done.own, kept: done.kept, message: 'Each bank line is recorded once.' };
}
