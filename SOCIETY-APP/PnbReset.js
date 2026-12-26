/*
 * PNB clean restart (owner, 21-12-2026).
 *
 * "The cleaning one by one is difficult": member payments accepted twice, two
 * statement files with overlapping dates reconciled out of order. The owner
 * chose to clear EVERYTHING that moved the Punjab National Bank account from
 * 01-10-2026 (member payments, office receipts, Cash & Bank entries AND loan
 * payouts) and the uploaded bank statements, then upload the statements again
 * month by month (October 2026 first) and reconcile them as before.
 *
 * Safety:
 *  - prepared by one administrator, carried out when a SECOND administrator
 *    approves it (Member Cleanup Requests, action PNB_RESET), no email;
 *  - before anything changes, a full copy of the Master Database and of the
 *    bank statement archive is made in Google Drive (the reset stops if the
 *    copy cannot be made);
 *  - nothing is deleted: each Journal entry gets a reversal (Source Type
 *    PNB_RESET_REVERSAL, dated like the entry, so the PNB balance at every
 *    date from 01-10-2026 is the Tally closing at 30-09-2026); payments,
 *    receipts, loan / share rows are marked VOIDED / REVERSED; statement
 *    lines get Status RESET; every record is listed in "PNB Reset Register";
 *  - cash-only entries (Cash in Hand, no PNB) are not touched, and neither is
 *    any Tally history (owner: "Dont touch tally related historical data"):
 *    entries before 01-10-2026, Tally imports / openings / snapshots, Tally
 *    mismatch corrections, the Tally bridge, PLAN Loan History.
 *
 * Loan payouts reset here can be put back in one step when their bank line
 * comes again in the re-uploaded statement (Cash & Bank → PNB Statement →
 * "Put back the loan payout…", action RESTORE_PAYOUT).
 */

const EPF_PR_FROM_ = new Date(2026, 9, 1);
// Shown on the Guided restart card so the owner can tell which code is live.
const EPF_CODE_STAMP_ = '26-12-2026 23:48';
const EPF_PR_REGISTER_ = 'PNB Reset Register';
const EPF_PR_REGISTER_HEADERS_ = ['Reset Line ID', 'Request ID', 'Reset At', 'Kind', 'Record ID', 'Journal Entry ID', 'Reversal Journal ID', 'Member ID',
  'Loan Account ID', 'Entry Date', 'Amount', 'What', 'Before', 'After', 'Status', 'Restored By', 'Restored At', 'Restored Journal ID', 'Restored Bank Line'];
const EPF_PR_SETTING_ = 'PNB_RESET_AT';
const EPF_PR_TALLY_SOURCE_ = /TALLY|OPENING|SNAPSHOT|LOAN_ROW|LEGACY|IMPORT|MISMATCH|PNB_RESET|PNB_RESTORED/i;

function epfPrRound_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function epfPrDay_(d) { return d ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; }
function epfPrHash_(text) {
  let h = 5381;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + s.length;
}
function epfPrStatus_(row, field) { return epfNormalize_(epfReadCell_(row, field || 'Verification Status')); }
function epfPrDone_(status) { return /void|revers|reject|cancel|withdraw|duplicate|reset/.test(status); }

// Writes many cells at once: one read and one write per column touched.
function epfPrBulkSet_(table, updates) {
  if (!table || !table.sheet || !updates.length) return 0;
  epfCacheDirty_();
  const cols = Object.create(null);
  updates.forEach(function (u) {
    Object.keys(u.fields).forEach(function (f) {
      const c = epfColumn_(table.headers, f);
      if (c >= 0) (cols[c] = cols[c] || []).push([u.row._rowNumber, u.fields[f]]);
    });
  });
  const last = table.sheet.getLastRow();
  if (last < 2) return 0;
  Object.keys(cols).forEach(function (c) {
    const range = table.sheet.getRange(2, Number(c) + 1, last - 1, 1);
    const values = range.getValues();
    cols[c].forEach(function (p) { if (p[0] >= 2 && p[0] - 2 < values.length) values[p[0] - 2][0] = p[1]; });
    range.setValues(values);
  });
  epfCacheDirty_();
  return updates.length;
}

function epfPrTable_(name, fields) {
  return epfFindSheet_(name) ? epfEnsureColumns_(name, fields) : { sheet: null, headers: [], records: [] };
}

function epfPrRegisterTable_() {
  if (!epfFindSheet_(EPF_PR_REGISTER_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_PR_REGISTER_);
    sheet.getRange(1, 1, 1, EPF_PR_REGISTER_HEADERS_.length).setValues([EPF_PR_REGISTER_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_PR_REGISTER_, EPF_PR_REGISTER_HEADERS_);
}

// When the last reset was carried out (uploads before it do not count).
// PNB corporate internet banking login, opened from the statement upload step
// (owner, 21-12-2026). Settings row PNB_LOGIN_URL may give another https address.
const EPF_PNB_LOGIN_DEFAULT_ = 'https://ibanking.pnb.bank.in/';
function epfPnbLoginUrl_() {
  const s = epfSafeCall_(function () { return epfSettingRecord_(['PNB_LOGIN_URL']); }, null);
  const v = s && s.value ? String(s.value).trim() : '';
  return /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : EPF_PNB_LOGIN_DEFAULT_;
}

function epfPnbResetAt_() {
  const s = epfSafeCall_(function () { return epfSettingRecord_([EPF_PR_SETTING_]); }, null);
  const v = s && s.value ? new Date(s.value) : null;
  return v && !isNaN(v.getTime()) ? v : null;
}

/* ------------------------------------------------------------------ */
/* What the reset would do                                             */
/* ------------------------------------------------------------------ */
function epfPnbResetPlan_(adminUserId) {
  const FROM = EPF_PR_FROM_;
  const all = epfCbJournalEntries_();
  // Tally history is never touched (owner, 21-12-2026): only portal entries
  // dated 01-10-2026 or later, and nothing that came from Tally (openings,
  // imports, snapshots, Tally mismatch corrections).
  const tallyLike = function (e) { return EPF_PR_TALLY_SOURCE_.test(e.sourceType || '') || /^TALLY-/i.test(e.sourceId || ''); };
  const entries = all.filter(function (e) { return e.date >= FROM && Math.abs(epfCbRound_(e.move.PNB)) > 0.005 && !tallyLike(e); });
  const entryIds = Object.create(null);
  entries.forEach(function (e) { entryIds[e.id] = e; });
  // Penalty moved to a loan from a payment that is reset goes with it.
  const penaltyMoves = all.filter(function (e) { return e.sourceType === 'PENALTY_TO_LOAN' && entryIds[String(e.sourceId || '').replace(/-PM\d*$/, '')]; });
  penaltyMoves.forEach(function (e) { entryIds[e.id] = e; });
  // So does a part of it that was moved from the loan to shares.
  // (or to the loan, or to any other head).
  const shareMoves = epfLsEntriesOf_(all, entryIds).concat(epfSlEntriesOf_(all, entryIds), epfHmEntriesOf_(all, entryIds));
  shareMoves.forEach(function (e) { entryIds[e.id] = e; });
  const reverse = entries.concat(penaltyMoves, shareMoves);

  const piIds = Object.create(null), receiptIds = Object.create(null), ltxFromDisb = Object.create(null), cbJournal = Object.create(null);
  reverse.forEach(function (e) {
    if (e.sourceType === 'PAYMENT_INTIMATION') piIds[String(e.sourceId).replace(/-S\d+$/, '')] = e;
    else if (e.sourceType === 'ADMIN_RECEIPT') receiptIds[e.sourceId] = e;
    else if (e.sourceType === 'LOAN_DISBURSEMENT') ltxFromDisb[e.sourceId] = e;
    else cbJournal[e.id] = e;
  });
  // A new member's joining payment: its shares and receipts carry the application,
  // not the entry, and go with it (26-12-2026: they stayed and counted twice).
  const joinApps = Object.create(null);
  reverse.forEach(function (e) { if (e.sourceType === 'NEW_MEMBERSHIP_PAYMENT') joinApps[epfScBase_(e.sourceId)] = e; });
  const piMarker = function (text) {
    const m = String(text || '').match(/(?:Payment Intimation|Intimation ID):\s*(PI-[A-Za-z0-9-]+)/i);
    return m ? m[1].replace(/-S\d+$/, '') : '';
  };

  // Member payments still waiting for verification (bank, not cash), from 01-10-2026.
  const piTable = epfPrTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Intimation ID', 'Verification Status', 'Verification Remarks', 'Voided By', 'Voided At', 'Void Reason']);
  const pendingPi = [], verifiedPi = [];
  piTable.records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
    if (!id) return;
    const st = epfPrStatus_(row);
    if (piIds[id]) { verifiedPi.push(row); return; }
    if (!/pending|submitted|review|awaiting/.test(st) || epfPrDone_(st)) return;
    if (/cash/i.test(String(epfReadCell_(row, 'Payment Mode') || ''))) return;
    const d = epfCbDate_(epfReadCell_(row, 'Payment Date')) || epfCbDate_(epfReadCell_(row, 'Submitted At')) || epfCbDate_(epfReadCell_(row, 'Intimation Date'));
    if (d && d < FROM) return;
    pendingPi.push(row);
  });

  const receiptTable = epfPrTable_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Verification Status', 'Accounting Status', 'Accounting Reference', 'Remarks', 'Voided By', 'Voided At', 'Void Reason']);
  const receipts = receiptTable.records.filter(function (row) {
    if (epfPrDone_(epfPrStatus_(row))) return false;
    return !!(receiptIds[String(epfReadCell_(row, 'Receipt Number') || '').trim()] || piIds[piMarker(epfReadCell_(row, 'Remarks'))] || joinApps[epfScReceiptApp_(epfReadCell_(row, 'Remarks'))]);
  });

  const ltxTable = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Verification Status', 'Accounting Status', 'Accounting Reference', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  const ltx = ltxTable.records.filter(function (row) {
    const st = epfPrStatus_(row);
    if (epfPrDone_(st)) return false;
    const id = String(epfReadCell_(row, 'Transaction ID') || '').trim();
    const ref = String(epfReadCell_(row, 'Accounting Reference') || '').trim();
    return !!(ltxFromDisb[id] || piIds[piMarker(epfReadCell_(row, 'Remarks'))] || (ref && entryIds[ref]));
  });
  const ltxIds = Object.create(null);
  ltx.forEach(function (row) { ltxIds[String(epfReadCell_(row, 'Transaction ID') || '').trim()] = row; });

  const ledgerTable = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, ['Ledger Entry ID', 'Verification Status', 'Accounting Status', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  const ledger = ledgerTable.records.filter(function (row) {
    if (epfPrDone_(epfPrStatus_(row))) return false;
    return !!(ltxIds[String(epfReadCell_(row, 'Ledger Entry ID') || '').trim()] || entryIds[String(epfReadCell_(row, 'Receipt Number') || '').trim()]);
  });

  const shareTable = epfPrTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID', 'Verification Status', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  const shares = shareTable.records.filter(function (row) {
    if (epfPrDone_(epfPrStatus_(row))) return false;
    const rn = String(epfReadCell_(row, 'Receipt Number') || '').trim();
    return !!(entryIds[rn] || receiptIds[rn] || piIds[piMarker(epfReadCell_(row, 'Remarks'))] || joinApps[epfScApp_(epfReadCell_(row, 'Remarks'))]);
  });

  const allocTable = epfPrTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, ['Intimation ID', 'Accounting Status', 'Accounting Reference', 'Remarks', 'Voided By', 'Voided At', 'Void Reason']);
  const allocs = allocTable.records.filter(function (row) { return piIds[String(epfReadCell_(row, 'Intimation ID') || '').trim()] && !epfPrDone_(epfPrStatus_(row, 'Accounting Status')); });

  const credits = epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS) ? epfEnsurePaymentCreditSheet_() : { sheet: null, headers: [], records: [] };
  const creditRows = credits.records.filter(function (row) { return piIds[String(epfReadCell_(row, 'Source Intimation ID') || '').trim()] && !/void/i.test(String(epfReadCell_(row, 'Credit Status') || '')); });

  const warnings = [];
  // Loans: balances go back by what the reset entries did.
  const loanTable = epfPrTable_(EPF_PORTAL_SHEETS.LOANS, ['Loan Account ID', 'Member ID', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding Penalty', 'Loan Status', 'Loan Closure Date', 'Loan Closure Transaction ID', 'Loan Closure Reason', 'Loan Closed By']);
  const delta = Object.create(null);
  ltx.forEach(function (row) {
    const acc = String(epfReadCell_(row, 'Loan Account ID') || '').trim(), mem = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!acc) return;
    const key = acc.toUpperCase() + '|' + epfNormalize_(mem);
    const d = delta[key] = delta[key] || { account: acc, member: mem, p: 0, i: 0, pen: 0, payouts: [], repayments: 0, earliest: null, ids: [] };
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
    const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
    if (date && (!d.earliest || date < d.earliest)) d.earliest = date;
    d.ids.push(String(epfReadCell_(row, 'Transaction ID') || '').trim());
    const principal = Number(epfReadCell_(row, 'Principal Amount')) || 0;
    if (type.indexOf('disbursement') >= 0) { d.p -= principal; d.payouts.push({ id: String(epfReadCell_(row, 'Transaction ID') || '').trim(), amount: principal, app: '' }); return; }
    d.repayments++;
    d.p += principal;
    d.i += epfLoanTxInterestTaken_(row);
    d.pen += (Number(epfReadCell_(row, 'Penalty Amount')) || 0) - (Number(epfReadCell_(row, 'Penalty Due')) || 0);
  });
  const disbApp = Object.create(null);
  Object.keys(ltxFromDisb).forEach(function (id) { disbApp[id] = String(ltxFromDisb[id].loanApplicationId || '').trim(); });
  const loans = [];
  Object.keys(delta).forEach(function (key) {
    const d = delta[key];
    const row = loanTable.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), d.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), d.member); });
    if (!row) { warnings.push('Loan ' + d.account + ' (' + d.member + ') has reset entries but no row in Loans; nothing changed there.'); return; }
    const before = { principal: epfPrRound_(epfReadCell_(row, 'Outstanding Principal')), interest: epfPrRound_(epfReadCell_(row, 'Outstanding Interest')),
      penalty: epfPrRound_(epfReadCell_(row, 'Outstanding Penalty')), status: String(epfReadCell_(row, 'Loan Status') || ''),
      closureDate: epfReadCell_(row, 'Loan Closure Date'), closureTx: String(epfReadCell_(row, 'Loan Closure Transaction ID') || ''), closureReason: String(epfReadCell_(row, 'Loan Closure Reason') || ''),
      closedBy: String(epfReadCell_(row, 'Loan Closed By') || ''), application: String(epfReadCell_(row, 'Application ID') || ''), previousApps: String(epfReadCell_(row, 'Previous Application IDs') || '') };
    let p = epfPrRound_(before.principal + d.p), i = epfPrRound_(before.interest + d.i), pen = Math.max(0, epfPrRound_(before.penalty + d.pen));
    if (p < -0.01) { warnings.push(d.account + ': principal would go below zero (' + p + '); set to 0, check this loan.'); p = 0; }
    if (i < -0.01) i = 0;
    // A loan row opened by a payout that is reset (not a top-up of an older loan).
    const createdByReset = d.payouts.some(function (x) { return disbApp[x.id] && disbApp[x.id] === before.application; }) && !before.previousApps &&
      (function () { const f = epfCbDate_(epfReadCell_(row, 'First Disbursement Date')); return !f || f >= FROM; })();
    const topUp = d.payouts.some(function (x) { return disbApp[x.id] && disbApp[x.id] === before.application; }) && !!before.previousApps;
    let status = before.status, cancel = false, reopen = false;
    if (createdByReset && p <= 0.01) { status = 'CANCELLED'; cancel = true; p = 0; i = 0; pen = 0; }
    else if (/closed/i.test(before.status) && p > 0.01) { status = 'ACTIVE'; reopen = true; }
    if (topUp) warnings.push(d.account + ' (' + d.member + '): its EMI, rate and period were set by the reset payout ' + before.application + '; they stay as they are. Check them after the payout is put back.');
    const later = ltxTable.records.filter(function (r) {
      return !ltxIds[String(epfReadCell_(r, 'Transaction ID') || '').trim()] && epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), d.account) &&
        epfPrStatus_(r) === 'verified' && d.earliest && (epfCbDate_(epfReadCell_(r, 'Transaction Date')) || 0) >= d.earliest;
    }).length;
    if (later) warnings.push(d.account + ': ' + later + ' kept loan entr' + (later === 1 ? 'y' : 'ies') + ' (cash or adjustment) dated after the first reset entry keep their own "balance after" figures.');
    // Balance date and interest back to the loan's state before its first reset entry.
    let asOf = null;
    if (!cancel && d.earliest) {
      const b = epfPnbLoanBefore_(row, ltxTable.records, function (r) { return !!ltxIds[String(epfReadCell_(r, 'Transaction ID') || '').trim()] || epfPrDone_(epfPrStatus_(r)); }, d.earliest);
      if (!b.skip && Math.abs(b.principal - p) <= 1) { asOf = b.date; i = b.interest; pen = b.penalty; }
      else warnings.push(d.account + ' (' + d.member + '): balance date not set back (' + (b.skip || 'principal ₹' + p + ' differs from ₹' + b.principal + ' before ' + epfPrDay_(d.earliest)) + ').');
    }
    loans.push({ row: row, account: d.account, member: d.member, before: before, after: { principal: p, interest: i, penalty: pen, status: status, asOf: asOf }, cancel: cancel, reopen: reopen,
      payouts: d.payouts, repayments: d.repayments, ltxIds: d.ids });
  });

  // Fee applications brought back to "processing fee pending".
  const appTable = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID', 'Application Status', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Receipt Number', 'Processing Fee Received Date', 'Processing Fee Verified By', 'PNB Reset Note']);
  const feeApps = [];
  allocs.forEach(function (a) {
    if (epfNormalize_(epfReadCell_(a, 'Payment Category')) !== 'loanprocessingfee') return;
    const appId = String(epfReadCell_(a, 'Loan Application ID') || '').trim();
    const app = appTable.records.find(function (r) { return String(epfReadCell_(r, 'Application ID') || '').trim() === appId; });
    if (!app) return;
    const st = epfNormalize_(epfReadCell_(app, 'Application Status'));
    const fee = receipts.filter(function (r) { return piMarker(epfReadCell_(r, 'Remarks')) === String(epfReadCell_(a, 'Intimation ID') || '').trim() && epfNormalize_(epfReadCell_(r, 'Account Head')) === 'loanprocessingfee'; })
      .reduce(function (t, r) { return t + (Number(epfReadCell_(r, 'Amount')) || 0); }, 0);
    if (['sanctionedpendingprocessingfee', 'processingfeereceived'].indexOf(st) >= 0) feeApps.push({ row: app, id: appId, fee: epfPrRound_(fee) });
    else warnings.push('Application ' + appId + ' is ' + epfReadCell_(a, 'Application Status') + '; its processing fee payment is reset but the application status is kept. Record the fee again from the bank line.');
  });
  const payoutApps = [];
  Object.keys(disbApp).forEach(function (ltxId) {
    const app = appTable.records.find(function (r) { return disbApp[ltxId] && String(epfReadCell_(r, 'Application ID') || '').trim() === disbApp[ltxId]; });
    if (app) payoutApps.push({ row: app, ltxId: ltxId, amount: Math.abs(epfCbRound_(ltxFromDisb[ltxId].move.PNB)) });
  });

  // Uploaded statement lines (PNB) from 01-10-2026.
  let tables = null, lines = [];
  try {
    tables = epfFinanceBankQueueTables_(adminUserId, false);
    lines = tables.records.filter(function (row) {
      if (epfCbAccountFor_(epfReadCell_(row, 'Bank Ledger Name')) !== 'PNB') return false;
      const st = String(epfReadCell_(row, 'Status') || '').trim().toUpperCase();
      if (st === 'RESET') return false;
      const d = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
      return d && d >= FROM;
    });
  } catch (error) { warnings.push('The bank statement archive could not be read (' + (error.message || error) + '); its lines are not reset.'); }

  const oldFinance = lines.filter(function (row) { return /ACCEPTED_FINANCE/i.test(String(epfReadCell_(row, 'Status') || '')); }).length;
  if (oldFinance) warnings.push(oldFinance + ' statement line(s) were accepted in the older Finance bank screen; their rows in "Finance Tally Voucher Import" are left as they are (that sheet is not changed), but they no longer stop the same lines being uploaded again.');
  const fund = reverse.filter(function (e) { return /^LOAN_FUND_/i.test(e.sourceType); });
  const pnbIn = epfPrRound_(entries.reduce(function (t, e) { return t + Math.max(0, epfCbRound_(e.move.PNB)); }, 0));
  const pnbOut = epfPrRound_(entries.reduce(function (t, e) { return t + Math.max(0, -epfCbRound_(e.move.PNB)); }, 0));
  const key = epfPrHash_(reverse.map(function (e) { return e.id; }).sort().join(',') + '|' + pendingPi.map(function (r) { return epfReadCell_(r, 'Intimation ID'); }).sort().join(',') + '|' + lines.length);
  return { entries: entries, reverse: reverse, penaltyMoves: penaltyMoves, piIds: piIds, receiptIds: receiptIds, ltxFromDisb: ltxFromDisb, cbJournal: cbJournal,
    piTable: piTable, verifiedPi: verifiedPi, pendingPi: pendingPi, receiptTable: receiptTable, receipts: receipts, ltxTable: ltxTable, ltx: ltx,
    ledgerTable: ledgerTable, ledger: ledger, shareTable: shareTable, shares: shares, allocTable: allocTable, allocs: allocs, credits: credits, creditRows: creditRows,
    loanTable: loanTable, loans: loans, appTable: appTable, feeApps: feeApps, payoutApps: payoutApps, tables: tables, lines: lines, fund: fund,
    pnbIn: pnbIn, pnbOut: pnbOut, warnings: warnings, key: key };
}

function epfPnbResetSummary_(plan) {
  const money = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
  const count = function (type) { return plan.reverse.filter(type).length; };
  const payouts = count(function (e) { return e.move.PNB < 0 && (e.sourceType === 'LOAN_DISBURSEMENT' || e.sourceType === 'CASHBANK_LOAN_PAID'); });
  const members = Object.create(null);
  plan.reverse.forEach(function (e) { if (e.memberId) members[epfNormalize_(e.memberId)] = true; });
  plan.pendingPi.forEach(function (r) { const m = String(epfReadCell_(r, 'Member ID') || '').trim(); if (m) members[epfNormalize_(m)] = true; });
  const parts = [
    plan.entries.length + ' PNB entr' + (plan.entries.length === 1 ? 'y' : 'ies') + ' from 01-10-2026 reversed (money in ' + money(plan.pnbIn) + ', money out ' + money(plan.pnbOut) + '): ' +
      Object.keys(plan.piIds).length + ' member payment(s), ' + Object.keys(plan.receiptIds).length + ' office receipt(s), ' + payouts + ' loan payout(s), ' +
      (plan.entries.length - Object.keys(plan.piIds).length - Object.keys(plan.receiptIds).length - payouts) + ' other Cash & Bank entr(ies)',
    plan.pendingPi.length + ' member payment(s) still waiting for verification closed (no email)',
    plan.loans.length + ' loan account(s) set back (' + plan.loans.filter(function (l) { return l.cancel; }).length + ' loan(s) opened by a reset payout cancelled)',
    plan.shares.length + ' share register row(s) and ' + plan.ledger.length + ' loan ledger row(s) reversed',
    plan.lines.length + ' uploaded PNB statement line(s) set aside (Status RESET) so the statements can be uploaded again month by month',
    'PNB book balance from 01-10-2026 = Tally closing at 30-09-2026 until the statements are recorded again; cash-only entries are not touched',
    'A copy of the Master Database and of the bank statement archive is made in Google Drive first'
  ];
  if (plan.penaltyMoves.length) parts.splice(1, 0, plan.penaltyMoves.length + ' penalty move(s) to loan EMI from those payments reversed too');
  return { text: parts.join('. ') + '.', members: Object.keys(members).length };
}

// Preview for the screen (any administrator).
function epfAdminPnbResetPreview(token) {
  try {
    const admin = epfRequireAdmin_(token);
    const plan = epfPnbResetPlan_(admin.userId);
    const s = epfPnbResetSummary_(plan);
    // Both apps share one Master Database: a reset done from either app is done for both.
    const last = epfPnbResetAt_();
    if (last) plan.warnings.unshift('A PNB reset was already carried out on ' + epfPrDay_(last) + ' (from either app: both use the same records). Running it again also clears everything recorded since then from the re-uploaded statements. Prepare it again only if that is what you want.');
    const sample = plan.entries.slice(0, 40).map(function (e) {
      return { date: epfPrDay_(e.date), id: e.sourceId || e.id, journal: e.id, what: epfCbCategory_(e), member: e.memberId, amount: epfCbRound_(e.move.PNB) };
    });
    return { success: true, text: s.text, members: s.members, entries: plan.entries.length, pending: plan.pendingPi.length, loans: plan.loans.length, lines: plan.lines.length,
      pnbIn: plan.pnbIn, pnbOut: plan.pnbOut, warnings: plan.warnings, sample: sample, key: plan.key, resetAt: epfPrDay_(epfPnbResetAt_()) };
  } catch (error) { return { success: false, message: error.message || 'The reset could not be previewed.' }; }
}

/* ------------------------------------------------------------------ */
/* Carrying it out (only inside a second administrator's approval)     */
/* ------------------------------------------------------------------ */
function epfPrBackup_(tables) {
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd HH-mm');
  if (typeof epfDryRunActive_ === 'function' && epfDryRunActive_()) return { text: 'dry run: no Drive copy made', urls: [] };
  if (EPF_TEST_) return { text: 'test records: no Drive copy made', urls: [] };
  const out = [];
  const master = epfGetSpreadsheet_();
  const copy = DriveApp.getFileById(master.getId()).makeCopy('Backup before PNB reset ' + stamp + ' – ' + master.getName());
  out.push(copy.getUrl());
  if (tables && tables.archive && tables.archive.id) {
    const a = DriveApp.getFileById(tables.archive.id).makeCopy('Backup before PNB reset ' + stamp + ' – ' + tables.archive.name);
    out.push(a.getUrl());
  }
  return { text: out.join(' · '), urls: out };
}

function epfPnbResetApply_(token, admin, reason, requestId, expectedKey) {
  if (!EPF_MT_APPROVING_) throw new Error('This reset needs a second administrator: prepare it, then another administrator approves it.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    epfCacheDirty_();
    const plan = epfPnbResetPlan_(admin.userId);
    if (expectedKey && plan.key !== expectedKey) throw new Error('The PNB records changed since the reset was prepared. Reject it and prepare it again.');
    if (!plan.reverse.length && !plan.pendingPi.length && !plan.lines.length) return { success: true, message: 'There was nothing left to reset.' };
    // 1. Backup first; nothing changes if it fails.
    let backup;
    try { backup = epfPrBackup_(plan.tables); }
    catch (error) { throw new Error('The backup copy could not be made in Google Drive (' + (error.message || error) + '). Nothing was changed.'); }
    const now = new Date(), note = 'PNB reset ' + requestId + ': ' + reason;
    const tag = function (row) { return String(epfReadCell_(row, 'Remarks') || '') + ' | PNB RESET ' + Utilities.formatDate(now, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + ' (' + requestId + ')'; };

    // 2. Journal reversals, one per entry, dated like the entry.
    const journal = epfEnsureJournalSheet_();
    const original = Object.create(null);
    journal.records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Journal Entry ID') || '').trim();
      if (id && plan.reverse.some(function (e) { return e.id === id; })) (original[id] = original[id] || []).push(row);
    });
    const newRows = [], revOf = Object.create(null), markRows = [];
    plan.reverse.forEach(function (e) {
      const rows = original[e.id] || [];
      if (!rows.length) return;
      const rid = epfNewId_('JRN');
      revOf[e.id] = rid;
      rows.forEach(function (row, i) {
        const values = { 'Journal Entry ID': rid, 'Line Number': i + 1, 'Entry Date': e.date, 'Source Type': 'PNB_RESET_REVERSAL', 'Source ID': e.id,
          'Member ID': epfReadCell_(row, 'Member ID'), 'Loan Account ID': epfReadCell_(row, 'Loan Account ID'), 'Loan Application ID': epfReadCell_(row, 'Loan Application ID'),
          'Account Name': epfReadCell_(row, 'Account Name'), 'Description': 'Reversal of ' + e.id + ' · ' + note,
          'Debit': Number(epfReadCell_(row, 'Credit')) || 0, 'Credit': Number(epfReadCell_(row, 'Debit')) || 0,
          'Payment Mode': epfReadCell_(row, 'Payment Mode'), 'Bank/UPI Reference': epfReadCell_(row, 'Bank/UPI Reference'), 'Prepared By': admin.userId,
          'Posting Status': 'POSTED', 'Reversal Entry ID': '' };
        newRows.push(journal.headers.map(function (h) { const k = Object.keys(values).find(function (c) { return epfNormalize_(c) === epfNormalize_(h); }); return k ? values[k] : ''; }));
        markRows.push({ row: row, fields: { 'Reversal Entry ID': rid } });
      });
    });
    if (newRows.length) journal.sheet.getRange(journal.sheet.getLastRow() + 1, 1, newRows.length, journal.headers.length).setValues(newRows);
    epfPrBulkSet_(journal, markRows);

    // 3. Linked records.
    const voidF = function (row, extra) { return Object.assign({ 'Void Reason': note, 'Voided By': admin.userId, 'Voided At': now, 'Remarks': tag(row) }, extra || {}); };
    epfPrBulkSet_(plan.piTable, plan.verifiedPi.map(function (row) { return { row: row, fields: { 'Verification Status': 'VOIDED_AFTER_VERIFICATION', 'Verification Remarks': 'VOIDED: ' + note, 'Voided By': admin.userId, 'Voided At': now, 'Void Reason': note } }; })
      .concat(plan.pendingPi.map(function (row) { return { row: row, fields: { 'Verification Status': 'REJECTED', 'Verification Remarks': 'Closed by the PNB reset of ' + epfPrDay_(now) + ': the Society records this payment again from the bank statement. Do not submit it again.', 'Voided By': admin.userId, 'Voided At': now, 'Void Reason': note } }; })));
    epfPrBulkSet_(plan.receiptTable, plan.receipts.map(function (row) { return { row: row, fields: voidF(row, { 'Verification Status': 'VOIDED', 'Accounting Status': 'REVERSED' }) }; }));
    epfPrBulkSet_(plan.ltxTable, plan.ltx.map(function (row) { return { row: row, fields: voidF(row, { 'Verification Status': 'VOIDED_AFTER_VERIFICATION', 'Accounting Status': 'REVERSED' }) }; }));
    epfPrBulkSet_(plan.ledgerTable, plan.ledger.map(function (row) { return { row: row, fields: voidF(row, { 'Verification Status': 'VOIDED_AFTER_VERIFICATION', 'Accounting Status': 'REVERSED' }) }; }));
    epfPrBulkSet_(plan.shareTable, plan.shares.map(function (row) { return { row: row, fields: voidF(row, { 'Verification Status': 'VOIDED_AFTER_VERIFICATION' }) }; }));
    epfPrBulkSet_(plan.allocTable, plan.allocs.map(function (row) { return { row: row, fields: voidF(row, { 'Accounting Status': 'REVERSED' }) }; }));
    epfPrBulkSet_(plan.credits, plan.creditRows.map(function (row) { return { row: row, fields: { 'Remaining Credit Amount': 0, 'Credit Status': 'VOIDED', 'Remarks': tag(row) } }; }));
    epfPrBulkSet_(plan.loanTable, plan.loans.map(function (l) {
      const f = { 'Outstanding Principal': l.after.principal, 'Outstanding Interest': l.after.interest, 'Outstanding Penalty': l.after.penalty, 'Loan Status': l.after.status };
      if (l.after.asOf) f['Outstanding As Of Date'] = l.after.asOf;
      if (l.cancel) Object.assign(f, { 'Loan Closure Date': now, 'Loan Closure Reason': 'Cancelled by the PNB reset (' + requestId + '): its payout is to be recorded again from the bank statement', 'Loan Closed By': admin.userId });
      if (l.reopen) Object.assign(f, { 'Loan Closure Date': '', 'Loan Closure Transaction ID': '', 'Loan Closure Reason': '', 'Loan Closed By': '' });
      return { row: l.row, fields: f };
    }));
    epfPrBulkSet_(plan.appTable, plan.feeApps.map(function (a) {
      return { row: a.row, fields: { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Due': epfPrRound_((Number(epfReadCell_(a.row, 'Processing Fee Due')) || 0) + a.fee),
        'Processing Fee Status': 'PENDING', 'Processing Fee Receipt Number': '', 'Processing Fee Received Date': '', 'Processing Fee Verified By': '', 'PNB Reset Note': 'Processing fee payment reset (' + requestId + ')' } };
    }).concat(plan.payoutApps.map(function (a) { return { row: a.row, fields: { 'PNB Reset Note': 'Payout ' + a.ltxId + ' of ₹' + a.amount + ' reset (' + requestId + '); put it back from its bank line.' } }; })));
    plan.fund.forEach(function (e) {
      epfSafeCall_(function () {
        const fund = epfEnsureLoanFundRegister_();
        const src = fund.records.find(function (r) { return String(epfReadCell_(r, 'Fund Entry ID') || '').trim() === e.sourceId; });
        if (!src) return;
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': epfNewId_('FND'), 'Entry Date': e.date, 'Fund Account': epfReadCell_(src, 'Fund Account'),
          'Entry Type': 'Reversal', 'Amount In': Number(epfReadCell_(src, 'Amount Out')) || 0, 'Amount Out': Number(epfReadCell_(src, 'Amount In')) || 0,
          'Receipt / Transfer Reference': 'REVERSAL-' + e.sourceId, 'Particulars': 'PNB reset ' + requestId, 'Recorded By': admin.userId, 'Remarks': reason,
          'Accounting Status': 'POSTED', 'Accounting Reference': revOf[e.id] || '' });
      }, null);
    });

    // 4. Statement lines set aside.
    if (plan.tables) {
      const byTable = new Map();
      plan.lines.forEach(function (row) {
        const t = plan.tables.tableById[String(epfReadCell_(row, 'Reconciliation ID') || '').trim()];
        if (!t) return;
        if (!byTable.has(t)) byTable.set(t, []);
        byTable.get(t).push({ row: row, fields: { 'Status': 'RESET', 'Reconciliation Decision': 'PNB_RESET', 'Reviewed By': admin.userId, 'Reviewed At': now,
          'Notes': String(epfReadCell_(row, 'Notes') || '') + ' | Set aside by the PNB reset ' + requestId + (epfReadCell_(row, 'Matched Portal Intimation ID') ? ' (was ' + epfReadCell_(row, 'Status') + ' to ' + epfReadCell_(row, 'Matched Portal Intimation ID') + ')' : '') } });
      });
      byTable.forEach(function (list, t) { epfPrBulkSet_(t, list); });
    }

    // 5. Register: one line per reset record (payout lines keep what is needed to put them back).
    const reg = epfPrRegisterTable_();
    const regRows = [];
    const add = function (v) { regRows.push(reg.headers.map(function (h) { const k = Object.keys(v).find(function (c) { return epfNormalize_(c) === epfNormalize_(h); }); return k ? v[k] : ''; })); };
    plan.reverse.forEach(function (e) {
      const payout = e.move.PNB < 0 && (e.sourceType === 'LOAN_DISBURSEMENT' || e.sourceType === 'CASHBANK_LOAN_PAID');
      const lines = (original[e.id] || []).map(function (r) { return { a: String(epfReadCell_(r, 'Account Name') || ''), d: Number(epfReadCell_(r, 'Debit')) || 0, c: Number(epfReadCell_(r, 'Credit')) || 0, t: String(epfReadCell_(r, 'Description') || '') }; });
      const ltxIds = e.sourceType === 'LOAN_DISBURSEMENT' ? [e.sourceId] : [];
      const ledgerIds = plan.ledger.filter(function (r) { return String(epfReadCell_(r, 'Receipt Number') || '').trim() === e.id || ltxIds.indexOf(String(epfReadCell_(r, 'Ledger Entry ID') || '').trim()) >= 0; })
        .map(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim(); });
      add({ 'Reset Line ID': epfNewId_('PRS'), 'Request ID': requestId, 'Reset At': now, 'Kind': payout ? 'LOAN_PAYOUT' : (e.sourceType === 'PENALTY_TO_LOAN' ? 'PENALTY_MOVE' : e.sourceType === EPF_LS_SOURCE_ || e.sourceType === EPF_SL_SOURCE_ || e.sourceType === EPF_HM_SOURCE_ ? 'SHARE_MOVE' : (e.move.PNB > 0 ? 'MONEY_IN' : 'MONEY_OUT')),
        'Record ID': e.sourceId || e.id, 'Journal Entry ID': e.id, 'Reversal Journal ID': revOf[e.id] || '', 'Member ID': e.memberId, 'Loan Account ID': e.loanAccountId,
        'Entry Date': e.date, 'Amount': epfCbRound_(e.move.PNB), 'What': epfCbCategory_(e) + (e.reference ? ' · ref ' + e.reference : ''),
        'Before': payout ? JSON.stringify({ sourceType: e.sourceType, sourceId: e.sourceId, application: e.loanApplicationId || '', reference: e.reference, lines: lines, ltx: ltxIds, ledger: ledgerIds }) : '',
        'Status': payout ? 'RESET' : 'DONE' });
    });
    plan.pendingPi.forEach(function (row) {
      add({ 'Reset Line ID': epfNewId_('PRS'), 'Request ID': requestId, 'Reset At': now, 'Kind': 'WAITING_PAYMENT_CLOSED', 'Record ID': epfReadCell_(row, 'Intimation ID'),
        'Member ID': epfReadCell_(row, 'Member ID'), 'Entry Date': epfReadCell_(row, 'Payment Date'), 'Amount': Number(epfReadCell_(row, 'Total Amount')) || 0,
        'What': String(epfReadCell_(row, 'Payment Category') || 'Payment') + ' waiting for verification', 'Status': 'DONE' });
    });
    plan.loans.forEach(function (l) {
      add({ 'Reset Line ID': epfNewId_('PRS'), 'Request ID': requestId, 'Reset At': now, 'Kind': 'LOAN_BALANCE', 'Record ID': l.account, 'Member ID': l.member, 'Loan Account ID': l.account,
        'Amount': epfPrRound_(l.after.principal - l.before.principal), 'What': 'Principal ' + l.before.principal + ' → ' + l.after.principal + ', interest ' + l.before.interest + ' → ' + l.after.interest + (l.cancel ? ', loan cancelled' : l.reopen ? ', loan reopened' : ''),
        'Before': JSON.stringify(l.before), 'After': JSON.stringify(l.after), 'Status': 'DONE' });
    });
    add({ 'Reset Line ID': epfNewId_('PRS'), 'Request ID': requestId, 'Reset At': now, 'Kind': 'STATEMENT_LINES', 'Record ID': 'PNB', 'Amount': plan.lines.length,
      'What': plan.lines.length + ' uploaded statement line(s) set aside', 'Status': 'DONE' });
    add({ 'Reset Line ID': epfNewId_('PRS'), 'Request ID': requestId, 'Reset At': now, 'Kind': 'BACKUP', 'Record ID': 'Drive copy', 'What': backup.text, 'Status': 'DONE' });
    if (regRows.length) reg.sheet.getRange(reg.sheet.getLastRow() + 1, 1, regRows.length, reg.headers.length).setValues(regRows);

    // 6. Remember when, so only uploads after the reset count as done months.
    const settings = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, ['Setting ID', 'Setting Name', 'Setting Value', 'Description', 'Effective From', 'Effective To', 'Status', 'Last Updated By', 'Last Updated Date']);
    const existing = settings.records.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Setting Name')) === epfNormalize_(EPF_PR_SETTING_); });
    const sf = { 'Setting Value': Utilities.formatDate(now, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ssXXX"), 'Status': 'ACTIVE', 'Last Updated By': admin.userId, 'Last Updated Date': now,
      'Description': 'PNB records from 01-10-2026 were reset by ' + requestId + '; statements uploaded before this time do not count. Backup: ' + backup.text };
    if (existing) epfSetRecordFields_(settings, existing, sf);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID': epfNewId_('SET'), 'Setting Name': EPF_PR_SETTING_, 'Effective From': now }, sf));
    epfCbWriteLog_(admin.userId, { 'Action': 'PNB_RESET', 'Account': 'Punjab National Bank', 'Amount': epfPrRound_(plan.pnbIn - plan.pnbOut), 'Note': epfPnbResetSummary_(plan).text.slice(0, 1500) + ' · ' + requestId });
    epfCacheDirty_();
    return { success: true, backup: backup.urls,
      message: 'PNB records from 01-10-2026 reset: ' + plan.reverse.length + ' journal entr(ies) reversed, ' + plan.pendingPi.length + ' waiting payment(s) closed, ' + plan.loans.length + ' loan account(s) set back, ' +
        plan.lines.length + ' statement line(s) set aside. Backup: ' + backup.text + '. Now upload the PNB statement for October 2026 (Cash & Bank → PNB Statement).' +
        (plan.warnings.length ? ' To check: ' + plan.warnings.slice(0, 10).join(' ') : '') };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Putting a reset loan payout back from its bank line                 */
/* ------------------------------------------------------------------ */
function epfPnbResetPayouts_() {
  if (!epfFindSheet_(EPF_PR_REGISTER_)) return [];
  return epfReadTable_(EPF_PR_REGISTER_, false).records.filter(function (r) {
    return String(epfReadCell_(r, 'Kind')) === 'LOAN_PAYOUT' && String(epfReadCell_(r, 'Status')) === 'RESET';
  }).map(function (r) {
    const d = epfCbDate_(epfReadCell_(r, 'Entry Date'));
    return { id: String(epfReadCell_(r, 'Reset Line ID')), date: epfPrDay_(d), iso: d ? Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd') : '', amount: Math.abs(Number(epfReadCell_(r, 'Amount')) || 0),
      memberId: String(epfReadCell_(r, 'Member ID') || ''), loan: String(epfReadCell_(r, 'Loan Account ID') || ''), what: String(epfReadCell_(r, 'What') || ''), record: String(epfReadCell_(r, 'Record ID') || '') };
  });
}

function epfPnbRestorePayout_(admin, req) {
  const found = epfCbFindStatementRow_(admin, req.bankRowId), row = found.row;
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) !== 'debit') throw new Error('A loan payout is money paid from the bank (debit).');
  const amount = epfPrRound_(epfReadCell_(row, 'Amount'));
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const reg = epfPrRegisterTable_();
    const line = reg.records.find(function (r) { return String(epfReadCell_(r, 'Reset Line ID')) === String(req.resetId || '').trim(); });
    if (!line || String(epfReadCell_(line, 'Status')) !== 'RESET' || String(epfReadCell_(line, 'Kind')) !== 'LOAN_PAYOUT') throw new Error('This reset payout was not found or is already put back. Reload the screen.');
    const was = Math.abs(Number(epfReadCell_(line, 'Amount')) || 0);
    if (Math.abs(was - amount) > 0.01) throw new Error('The bank line is ₹' + amount + ' but the reset payout was ₹' + was + '. Record it with "Loan paid to a member…" instead.');
    const info = JSON.parse(String(epfReadCell_(line, 'Before') || '{}'));
    const memberId = String(epfReadCell_(line, 'Member ID') || '').trim(), loan = String(epfReadCell_(line, 'Loan Account ID') || '').trim();
    const ref = String(epfReadCell_(row, 'Reference') || '').trim() || info.reference || String(req.bankRowId);
    const journalId = epfJournalPost_({ sourceType: 'PNB_RESTORED_PAYOUT', sourceId: String(epfReadCell_(line, 'Reset Line ID')), date: date, memberId: memberId, loanAccountId: loan,
      loanApplicationId: info.application || '', description: 'Loan payout put back after the PNB reset (was ' + (info.sourceId || '') + ')', paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId,
      lines: (info.lines || []).map(function (l) { return { accountName: l.a, debit: l.d, credit: l.c, description: l.t }; }) }, true);
    const back = function (r) { return { 'Verification Status': 'VERIFIED', 'Accounting Status': 'POSTED', 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' | Put back after the PNB reset: ' + journalId }; };
    const ltx = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Accounting Reference']);
    epfPrBulkSet_(ltx, ltx.records.filter(function (r) { return (info.ltx || []).indexOf(String(epfReadCell_(r, 'Transaction ID') || '').trim()) >= 0; })
      .map(function (r) { return { row: r, fields: Object.assign(back(r), { 'Accounting Reference': journalId }) }; }));
    const ledger = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, ['Ledger Entry ID']);
    epfPrBulkSet_(ledger, ledger.records.filter(function (r) { return (info.ledger || []).indexOf(String(epfReadCell_(r, 'Ledger Entry ID') || '').trim()) >= 0; })
      .map(function (r) { const f = back(r); if (info.sourceType === 'CASHBANK_LOAN_PAID') f['Receipt Number'] = journalId; return { row: r, fields: f }; }));
    // Portal loan: the payout goes back on the loan row.
    let loanText = '';
    if (info.sourceType === 'LOAN_DISBURSEMENT' && loan) {
      const loans = epfPrTable_(EPF_PORTAL_SHEETS.LOANS, ['Loan Account ID', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding As Of Date', 'Loan Status', 'Loan Closure Date', 'Loan Closure Reason', 'Loan Closed By']);
      const lr = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), loan) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
      if (lr) {
        const f = { 'Outstanding Principal': epfPrRound_((Number(epfReadCell_(lr, 'Outstanding Principal')) || 0) + amount) };
        // The balance moves to the payout date: interest on the old principal
        // up to that day is added first, so nothing is charged twice or missed.
        const asOf = epfCbDate_(epfReadCell_(lr, 'Outstanding As Of Date'));
        if (date && (!asOf || asOf.getTime() < date.getTime())) {
          const days = asOf ? Math.round((date.getTime() - asOf.getTime()) / 86400000) : 0;
          const rate = Number(epfReadCell_(lr, 'Annual Interest Rate')) || 0;
          f['Outstanding Interest'] = epfPrRound_((Number(epfReadCell_(lr, 'Outstanding Interest')) || 0) + (Number(epfReadCell_(lr, 'Outstanding Principal')) || 0) * rate / 100 / 365 * days);
          f['Outstanding As Of Date'] = date;
        }
        if (/cancel/i.test(String(epfReadCell_(lr, 'Loan Status') || ''))) Object.assign(f, { 'Loan Status': 'ACTIVE', 'Loan Closure Date': '', 'Loan Closure Reason': '', 'Loan Closed By': '' });
        epfSetRecordFields_(loans, lr, f);
        loanText = ' Loan ' + loan + ' principal is ₹' + f['Outstanding Principal'].toLocaleString('en-IN') + ' again' + (f['Loan Status'] ? ' and the loan is active' : '') + '.';
      }
    }
    // A loan paid from PNB (Tally-style) joins the member's open portal loan too.
    if (info.sourceType === 'CASHBANK_LOAN_PAID' && memberId) {
      const lp = epfLpPlan_(memberId, amount, date);
      loanText = ' ' + (lp.loan ? epfLpApply_(admin, memberId, lp, journalId, ref, 'put back after the PNB reset') : (lp.problem || ''));
    }
    epfCbMarkRow_(found.tables, row, admin, 'POSTED_FROM_BANK', journalId, 'Loan payout put back after the PNB reset (' + (info.sourceId || '') + ')', { 'Member ID': memberId, 'Receipt / Payment': 'Payment' });
    epfSetRecordFields_(reg, line, { 'Status': 'RESTORED', 'Restored By': admin.userId, 'Restored At': new Date(), 'Restored Journal ID': journalId, 'Restored Bank Line': String(req.bankRowId) });
    epfCbWriteLog_(admin.userId, { 'Action': 'PNB_RESET_PAYOUT_BACK', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': -amount, 'Received From / Paid To': memberId, 'Result Journal ID': journalId });
    return { success: true, message: 'Loan payout of ₹' + amount.toLocaleString('en-IN') + ' to ' + memberId + ' put back (' + journalId + ').' + loanText };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Loan balance date after the reset (owner, 21-12-2026: Accept on the */
/* 01-10-2026 line was refused "payment date is earlier than this loan */
/* account's recorded balance date"). The reset put the balances back  */
/* but left "Outstanding As Of Date" at the date of the last reset      */
/* payment (e.g. 27-10-2026), with October's interest still in          */
/* Outstanding Interest. A loan's state just before its first reset     */
/* entry is: the last kept verified loan entry before that date (its    */
/* "New Outstanding …" figures), else the loan's opening (Opening       */
/* Balance Date / Opening Principal / Opening Interest). Tally history  */
/* is only read, never changed.                                         */
/* ------------------------------------------------------------------ */
// Legacy interest balance of a loan opened from Tally (owner, 21-12-2026:
// "it is only legacy interest balance"): interest from the day after the last
// Tally interest entry up to the Tally closing (the day before the Opening
// Balance Date), worked out by the portal's own Tally calculation
// (epfLegacyLoanTallyInterestCalculation_), on top of any amount already
// carried on the loan. Tally is only read, never changed.
function epfPnbLegacyInterest_(loanRow) {
  const num = function (f) { const v = epfReadCell_(loanRow, f); return v === '' || v == null || !isFinite(Number(v)) ? null : Number(v); };
  const open = epfCbDate_(epfReadCell_(loanRow, 'Opening Balance Date'));
  const closing = open ? new Date(open.getFullYear(), open.getMonth(), open.getDate() - 1) : null;
  const through = epfCbDate_(epfReadCell_(loanRow, 'Legacy Interest Through Date'));
  const addition = num('Legacy Interest Calculated Addition'), base = num('Legacy Interest Base Amount');
  const stored = epfPrRound_(Math.max(0, num('Opening Interest') || 0, num('Legacy Interest Balance at Opening') || 0, addition != null ? (base || 0) + addition : 0));
  const out = { amount: stored, stored: stored, through: through, closing: closing, computed: null, error: '' };
  if (addition != null || !through || !closing || through.getTime() >= closing.getTime()) return out;
  const rate = num('Annual Interest Rate'), principal = num('Opening Principal') == null ? null : epfPrRound_(num('Opening Principal') - (num('Opening Correction Amount') || 0)); // legacy interest: on Tally's own balance
  if (!(rate > 0) || principal == null) { out.error = 'the loan has no interest rate or opening principal'; return out; }
  try {
    const calc = epfLegacyLoanTallyInterestCalculation_({ memberId: String(epfReadCell_(loanRow, 'Member ID') || '').trim(), loanType: String(epfReadCell_(loanRow, 'Loan Type') || '').trim(),
      sourceType: 'LOAN_ROW', sourceRowNumber: Number(loanRow._rowNumber) || 0, legacyInterestThroughDate: through, outstandingAsOfDate: closing,
      outstandingPrincipal: principal, annualInterestRate: rate, legacyInterestBaseAmount: stored });
    out.computed = calc; out.amount = epfPrRound_(calc.total);
  } catch (e) { out.error = String(e && e.message || e); }
  return out;
}

// Tally bridge tabs are read once while a plan is worked out (one calculation
// per loan would otherwise read the whole voucher tab each time).
function epfPrWithBridgeMemo_(fn) {
  const origRows = epfTallyBridgeRows_, rows = Object.create(null);
  const origMaps = typeof epfLegacyLoanReferenceMaps_ === 'function' ? epfLegacyLoanReferenceMaps_ : null;
  let maps = null;
  epfTallyBridgeRows_ = function (name) { return rows[name] || (rows[name] = origRows(name)); };
  if (origMaps) epfLegacyLoanReferenceMaps_ = function () { return maps || (maps = origMaps()); };
  try { return fn(); } finally { epfTallyBridgeRows_ = origRows; if (origMaps) epfLegacyLoanReferenceMaps_ = origMaps; }
}

function epfPnbLoanBefore_(loanRow, ltxRecords, isReset, firstDate) {
  const acc = epfReadCell_(loanRow, 'Loan Account ID'), mem = epfReadCell_(loanRow, 'Member ID');
  const kept = ltxRecords.filter(function (r) {
    if (isReset(r)) return false;
    const st = epfPrStatus_(r);
    return (!st || st === 'verified') && epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), acc) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), mem);
  });
  const dayOf = function (r) { return epfCbDate_(epfReadCell_(r, 'Transaction Date')); };
  const later = kept.filter(function (r) { const d = dayOf(r); return d && d.getTime() >= firstDate.getTime(); });
  if (later.length) return { skip: later.length + ' kept loan entr' + (later.length === 1 ? 'y' : 'ies') + ' dated on or after ' + epfPrDay_(firstDate) + ' (' + later.slice(0, 3).map(function (r) { return epfReadCell_(r, 'Transaction ID'); }).join(', ') + ')', later: later, kept: kept };
  let best = null, bestDate = null;
  kept.forEach(function (r) {
    const d = dayOf(r);
    if (!d || d.getTime() >= firstDate.getTime() || String(epfReadCell_(r, 'New Outstanding Principal')) === '') return;
    if (!bestDate || d.getTime() >= bestDate.getTime()) { best = r; bestDate = d; }
  });
  if (best) return { date: bestDate, principal: epfPrRound_(epfReadCell_(best, 'New Outstanding Principal')), interest: epfPrRound_(epfReadCell_(best, 'New Outstanding Interest')),
    penalty: epfPrRound_(epfReadCell_(best, 'New Outstanding Penalty')), from: 'loan entry ' + epfReadCell_(best, 'Transaction ID') };
  const open = epfCbDate_(epfReadCell_(loanRow, 'Opening Balance Date'));
  if (open && open.getTime() <= firstDate.getTime() && String(epfReadCell_(loanRow, 'Opening Principal')) !== '') {
    // The opening balance is the Tally closing of the day before (30-09-2026):
    // October's interest is charged from 01-10-2026 itself.
    const leg = epfPnbLegacyInterest_(loanRow);
    return { date: new Date(open.getFullYear(), open.getMonth(), open.getDate() - 1), principal: epfPrRound_(epfReadCell_(loanRow, 'Opening Principal')), interest: leg.amount,
      penalty: epfPrRound_(epfReadCell_(loanRow, 'Opening Penalty')), from: 'opening balance', legacy: leg };
  }
  return { skip: 'no balance before ' + epfPrDay_(firstDate) + ' was found' };
}

function epfPrLegacyText_(leg) {
  if (!leg || !(leg.amount > 0.005)) return '';
  return 'legacy interest balance ₹' + leg.amount.toLocaleString('en-IN') + (leg.computed ? ' (Tally interest last posted ' + epfPrDay_(leg.through) + ', worked out to ' + epfPrDay_(leg.closing) +
    (leg.stored > 0.005 ? ' on top of ₹' + leg.stored.toLocaleString('en-IN') + ' carried' : '') + ')' : '');
}
function epfPrLegacyFields_(leg) {
  const f = {};
  if (!leg) return f;
  f['Legacy Interest Balance at Opening'] = leg.amount;
  if (leg.computed) {
    f['Legacy Interest Base Amount'] = leg.stored; f['Legacy Interest Calculated Addition'] = leg.computed.addition;
    f['Legacy Interest Calculation Basis'] = leg.computed.formula; f['Legacy Interest Tally Voucher Count'] = leg.computed.voucherCount;
    f['Legacy Interest EMI Receipt Months'] = (leg.computed.emiReceiptMonths || []).join(', '); f['Legacy Interest No-Recovery Months'] = leg.computed.skippedMonths;
  }
  return f;
}

// Every open loan opened at 01-10-2026, and every loan with reset entries:
//  SET     – no payment recorded since: balance date, interest (with the
//            legacy interest balance) and penalty as they stood before;
//  CATCHUP – payments already recorded again without the legacy interest
//            balance (or without 01-10-2026's interest): what was left out
//            is added to the interest now due, once.
function epfPnbLoanDatePlan_() {
  return epfPrWithBridgeMemo_(epfPnbLoanDatePlanRun_);
}
function epfPnbLoanDatePlanRun_() {
  const out = { items: [], skipped: [], key: '' };
  if (!epfPnbResetAt_()) return out;
  const ltx = epfPrTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Verification Status', 'Remarks']);
  const isReset = function (r) { return /PNB RESET/i.test(String(epfReadCell_(r, 'Remarks') || '')) && epfPrDone_(epfPrStatus_(r)); };
  const groups = Object.create(null);
  ltx.records.filter(isReset).forEach(function (r) {
    const acc = String(epfReadCell_(r, 'Loan Account ID') || '').trim(), mem = String(epfReadCell_(r, 'Member ID') || '').trim(), d = epfCbDate_(epfReadCell_(r, 'Transaction Date'));
    if (!acc || !d) return;
    const k = acc.toUpperCase() + '|' + epfNormalize_(mem);
    const g = groups[k] = groups[k] || { account: acc, member: mem, first: d };
    if (d < g.first) g.first = d;
  });
  const loans = epfPrTable_(EPF_PORTAL_SHEETS.LOANS, ['Loan Account ID', 'Member ID', 'Outstanding Principal', 'Outstanding Interest', 'Outstanding Penalty', 'Outstanding As Of Date', 'Loan Status',
    'Opening Balance Date', 'Opening Principal', 'Opening Interest', 'Legacy Interest Through Date', 'Legacy Interest Base Amount', 'Legacy Interest Calculated Addition', 'Legacy Interest Balance at Opening']);
  loans.records.forEach(function (row) {
    const acc = String(epfReadCell_(row, 'Loan Account ID') || '').trim(), mem = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!acc || /cancel/i.test(String(epfReadCell_(row, 'Loan Status') || '')) || epfIsFestivalLoan_(row)) return;
    const k = acc.toUpperCase() + '|' + epfNormalize_(mem);
    const open = epfCbDate_(epfReadCell_(row, 'Opening Balance Date'));
    const fromOpening = open && open.getTime() === EPF_PR_FROM_.getTime();
    if (!groups[k] && !(fromOpening && epfLoanIsOpen_(row))) return;
    if (!groups[k]) groups[k] = { account: acc, member: mem, first: new Date(EPF_PR_FROM_.getTime()) };
  });
  const reg = epfSafeCall_(function () { return epfReadTable_(EPF_PR_REGISTER_, false).records; }, []) || [];
  const regFor = function (kind, acc) { return reg.filter(function (r) { return String(epfReadCell_(r, 'Kind')) === kind && epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), acc); }); };
  Object.keys(groups).sort().forEach(function (k) {
    const g = groups[k];
    const row = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), g.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), g.member); });
    if (!row || /cancel/i.test(String(epfReadCell_(row, 'Loan Status') || ''))) return;
    const asOf = epfCbDate_(epfReadCell_(row, 'Outstanding As Of Date'));
    const now = { principal: epfPrRound_(epfReadCell_(row, 'Outstanding Principal')), interest: epfPrRound_(epfReadCell_(row, 'Outstanding Interest')), penalty: epfPrRound_(epfReadCell_(row, 'Outstanding Penalty')) };
    const label = g.account + ' (' + g.member + ')';
    const b = epfPnbLoanBefore_(row, ltx.records, isReset, g.first);
    if (b.skip && b.later) {
      // Payments already recorded again: catch up what they left out, once.
      const open = epfCbDate_(epfReadCell_(row, 'Opening Balance Date'));
      if (!open || open.getTime() !== EPF_PR_FROM_.getTime() || regFor('LEGACY_INTEREST_CATCHUP', g.account).length) return;
      if (b.kept.some(function (r) { const d = epfCbDate_(epfReadCell_(r, 'Transaction Date')); return d && d.getTime() < open.getTime(); })) return;
      const leg = epfPnbLegacyInterest_(row);
      const fix = regFor('LOAN_DATE_FIX', g.account).pop();
      const num = function (f) { const v = epfReadCell_(row, f); return v === '' || v == null || !isFinite(Number(v)) ? null : Number(v); };
      let startInterest, startDay = '', startPrincipal = now.principal;
      if (fix) { const a = epfSafeCall_(function () { return JSON.parse(String(epfReadCell_(fix, 'After') || '{}')); }, {}) || {}; startInterest = Number(a.interest) || 0; startDay = String(a.asOf || ''); startPrincipal = Number(a.principal) || now.principal; }
      else startInterest = num('Legacy Interest Balance at Opening') != null ? num('Legacy Interest Balance at Opening') : (num('Legacy Interest Calculated Addition') != null ? leg.stored : (num('Opening Interest') || 0));
      const rate = Number(epfReadCell_(row, 'Annual Interest Rate')) || 0;
      const dayLost = startDay === epfPrDay_(open) ? epfPrRound_(startPrincipal * rate / 100 / 365) : 0;
      const missing = epfPrRound_(Math.max(0, leg.amount - startInterest) + dayLost);
      if (leg.error && !(missing > 0.5)) { out.skipped.push(label + ': legacy interest balance could not be worked out (' + leg.error + '); check by hand.'); return; }
      if (!(missing > 0.5)) return;
      out.items.push({ kind: 'CATCHUP', row: row, account: g.account, member: g.member, legacy: leg, missing: missing,
        before: { asOf: asOf ? epfPrDay_(asOf) : '', principal: now.principal, interest: now.interest, penalty: now.penalty },
        after: { asOf: asOf ? epfPrDay_(asOf) : '', date: asOf, principal: now.principal, interest: epfPrRound_(now.interest + missing), penalty: now.penalty },
        text: label + ': payments already recorded left out ₹' + missing.toLocaleString('en-IN') + ' (' + [epfPrLegacyText_(leg), dayLost ? 'interest for ' + epfPrDay_(open) + ' ₹' + dayLost : ''].filter(String).join('; ') +
          '). Added to the interest now due: ₹' + now.interest + ' → ₹' + epfPrRound_(now.interest + missing) + '.' + (leg.error ? ' (Legacy interest not worked out: ' + leg.error + ')' : '') });
      return;
    }
    if (b.skip) { if (asOf && asOf >= g.first) out.skipped.push(label + ': ' + b.skip + '; left as it is, check by hand.'); return; }
    if (b.legacy && b.legacy.error) out.skipped.push(label + ': legacy interest balance could not be worked out (' + b.legacy.error + '); only ₹' + b.legacy.amount + ' already on the loan is used. Check it in Existing loan details.');
    if (asOf && asOf.getTime() === b.date.getTime() && Math.abs(now.interest - b.interest) < 0.01 && Math.abs(now.penalty - b.penalty) < 0.01) return;   // already right
    if (Math.abs(now.principal - b.principal) > 1) { out.skipped.push(label + ': principal now ₹' + now.principal + ' but ₹' + b.principal + ' before ' + epfPrDay_(g.first) + ' (' + b.from + '); left as it is, check by hand.'); return; }
    const legText = epfPrLegacyText_(b.legacy);
    out.items.push({ kind: 'SET', row: row, account: g.account, member: g.member, from: b.from, legacy: b.legacy || null,
      before: { asOf: asOf ? epfPrDay_(asOf) : '', principal: now.principal, interest: now.interest, penalty: now.penalty },
      after: { asOf: epfPrDay_(b.date), date: b.date, principal: now.principal, interest: b.interest, penalty: b.penalty },
      text: label + ': balance date ' + (asOf ? epfPrDay_(asOf) : 'blank') + ' → ' + epfPrDay_(b.date) + ', interest ₹' + now.interest + ' → ₹' + b.interest +
        (Math.abs(now.penalty - b.penalty) > 0.005 ? ', penalty ₹' + now.penalty + ' → ₹' + b.penalty : '') + (legText ? ' (' + legText + ')' : ' (from ' + b.from + ')') });
  });
  out.key = epfPrHash_(out.items.map(function (i) { return i.kind + i.account + i.member + i.before.asOf + i.after.asOf + i.after.interest + i.after.penalty; }).join('|'));
  return out;
}

function epfPnbLoanDateSummary_() {
  const p = epfPnbLoanDatePlan_();
  return { count: p.items.length, key: p.key, skipped: p.skipped,
    legacy: p.items.filter(function (i) { return i.legacy && i.legacy.amount > 0.005; }).length,
    catchup: p.items.filter(function (i) { return i.kind === 'CATCHUP'; }).length,
    items: p.items.map(function (i) { return { account: i.account, member: i.member, kind: i.kind, text: i.text }; }) };
}

function epfPnbLoanDateFix_(admin, req) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    epfCacheDirty_();
    const p = epfPnbLoanDatePlan_();
    if (!p.items.length) return { success: true, message: 'Every loan balance is already right.' };
    if (req.key && req.key !== p.key) throw new Error('The loans changed since this list was shown. Reload Cash & Bank and accept again.');
    const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Outstanding As Of Date', 'Legacy Interest Balance at Opening', 'Legacy Interest Base Amount', 'Legacy Interest Calculated Addition',
      'Legacy Interest Calculation Basis', 'Legacy Interest Tally Voucher Count', 'Legacy Interest EMI Receipt Months', 'Legacy Interest No-Recovery Months']);
    epfPrBulkSet_(loans, p.items.map(function (i) {
      const f = Object.assign(epfPrLegacyFields_(i.legacy), { 'Outstanding Interest': i.after.interest });
      if (i.kind === 'SET') Object.assign(f, { 'Outstanding As Of Date': i.after.date, 'Outstanding Penalty': i.after.penalty });
      return { row: i.row, fields: f };
    }));
    const reg = epfPrRegisterTable_(), now = new Date();
    const rows = p.items.map(function (i) {
      const v = { 'Reset Line ID': epfNewId_('PRS'), 'Reset At': now, 'Kind': i.kind === 'SET' ? 'LOAN_DATE_FIX' : 'LEGACY_INTEREST_CATCHUP', 'Record ID': i.account, 'Member ID': i.member, 'Loan Account ID': i.account,
        'Amount': i.kind === 'CATCHUP' ? i.missing : (i.legacy ? i.legacy.amount : ''), 'What': i.text.slice(0, 900) + ' · by ' + admin.userId,
        'Before': JSON.stringify(i.before), 'After': JSON.stringify({ asOf: i.after.asOf, principal: i.after.principal, interest: i.after.interest, penalty: i.after.penalty }), 'Status': 'DONE' };
      return reg.headers.map(function (h) { const k = Object.keys(v).find(function (c) { return epfNormalize_(c) === epfNormalize_(h); }); return k ? v[k] : ''; });
    });
    reg.sheet.getRange(reg.sheet.getLastRow() + 1, 1, rows.length, reg.headers.length).setValues(rows);
    epfCbWriteLog_(admin.userId, { 'Action': 'PNB_RESET_LOAN_BALANCES', 'Account': 'Loans', 'Amount': p.items.length, 'Note': p.items.map(function (i) { return i.account + ' ' + i.kind + ' interest ' + i.before.interest + '→' + i.after.interest; }).join('; ').slice(0, 1500) });
    epfCacheDirty_();
    const set = p.items.filter(function (i) { return i.kind === 'SET'; }).length, catchup = p.items.length - set;
    return { success: true, message: (set ? set + ' loan balance(s) set back to before the reset, with the legacy interest balance' : '') + (set && catchup ? '; ' : '') +
      (catchup ? catchup + ' loan(s) already re-recorded got the interest they left out added to the interest now due' : '') + '. Bank lines can now be recorded from 01-10-2026.' +
      (p.skipped.length ? ' Left for checking: ' + p.skipped.join(' ') : '') };
  } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Month-by-month statement upload (from October 2026)                 */
/* ------------------------------------------------------------------ */
function epfPnbMonthKey_(d) { return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM'); }

// Each month from October 2026 to this month: uploaded (whole month), part
// (up to a date) or missing. Only uploads after the last reset count.
function epfPnbStatementMonths_(tables) {
  const resetAt = epfPnbResetAt_();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  // A day is uploaded only when it is over (owner, 23-12-2026): up to yesterday.
  const lastDay = epfPnbLastDay_();
  const ranges = [];
  if (tables && tables.archive && tables.archive.spreadsheet) {
    const log = epfFinanceReadExternalTable_(tables.archive.spreadsheet.getSheetByName('Statement Upload Log'));
    log.records.forEach(function (r) {
      if (epfSuGone_(r)) return; // a removed file covers no dates
      if (epfCbAccountFor_(epfReadCell_(r, 'Bank Ledger Name')) !== 'PNB') return;
      const at = epfReadCell_(r, 'Uploaded At'), atD = at instanceof Date ? at : (at ? new Date(at) : null);
      if (resetAt && (!atD || isNaN(atD.getTime()) || atD < resetAt)) return;
      if (!(Number(epfReadCell_(r, 'Staged Rows')) >= 0)) return;
      const f = epfCbDate_(epfReadCell_(r, 'From Date')), t = epfCbDate_(epfReadCell_(r, 'To Date'));
      if (f && t) ranges.push({ from: f, to: t, at: atD && !isNaN(atD.getTime()) ? atD : null });
    });
  }
  epfBankOpenDayOut_(ranges);
  const months = [];
  for (let d = new Date(2026, 9, 1); d <= lastDay; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const need = end > lastDay ? lastDay : end;
    // Covered up to: walk the ranges from the 1st.
    let upto = new Date(d.getTime() - 86400000), moved = true;
    while (moved) {
      moved = false;
      ranges.forEach(function (r) {
        if (r.from <= new Date(upto.getTime() + 86400000) && r.to > upto) { upto = r.to; moved = true; }
      });
    }
    const coveredTo = upto >= d ? (upto > end ? end : upto) : null;
    const state = coveredTo && coveredTo >= end ? 'DONE' : coveredTo && coveredTo >= need ? 'TO_DATE' : coveredTo ? 'PART' : 'MISSING';
    months.push({ key: epfPnbMonthKey_(d), label: Utilities.formatDate(d, 'Asia/Kolkata', 'MMMM yyyy'), from: Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'),
      to: Utilities.formatDate(need, 'Asia/Kolkata', 'yyyy-MM-dd'), monthEnd: Utilities.formatDate(end, 'Asia/Kolkata', 'yyyy-MM-dd'), current: end > lastDay,
      state: state, coveredTo: coveredTo ? epfPrDay_(coveredTo) : '' });
  }
  const next = months.find(function (m) { return m.state !== 'DONE' && m.state !== 'TO_DATE'; }) || null;
  // Covered without a gap from 01-10-2026 (for the upload by dates).
  let all = new Date(EPF_PR_FROM_.getTime() - 86400000), grew = true;
  while (grew) { grew = false; ranges.forEach(function (r) { if (r.from <= new Date(all.getTime() + 86400000) && r.to > all) { all = r.to; grew = true; } }); }
  const coveredAll = all >= EPF_PR_FROM_ ? all : null;
  const nextFrom = new Date((coveredAll || new Date(EPF_PR_FROM_.getTime() - 86400000)).getTime() + 86400000);
  // A file that ended before its To date leaves days with no bank line at the
  // end of what is saved: a statement may start again from there.
  let earliest = nextFrom;
  if (coveredAll) {
    const lines = epfCbStatementRows_(tables).filter(function (s) { return s.date && s.date >= EPF_PR_FROM_ && s.date <= coveredAll; });
    const lastLine = lines.reduce(function (m, s) { return s.date > m ? s.date : m; }, new Date(EPF_PR_FROM_.getTime() - 86400000));
    earliest = new Date(Math.min(nextFrom.getTime(), lastLine.getTime() + 86400000));
  }
  const iso = function (d) { return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'); };
  return { months: months, earliestFrom: iso(earliest), lastDay: iso(lastDay), next: next ? next.key : '', resetAt: resetAt ? epfPrDay_(resetAt) : '', ready: !!resetAt,
    coveredTo: coveredAll ? epfPrDay_(coveredAll) : '', coveredToIso: coveredAll ? Utilities.formatDate(coveredAll, 'Asia/Kolkata', 'yyyy-MM-dd') : '',
    nextFrom: Utilities.formatDate(nextFrom, 'Asia/Kolkata', 'yyyy-MM-dd'), today: Utilities.formatDate(today, 'Asia/Kolkata', 'yyyy-MM-dd') };
}

// The last day a bank statement may be uploaded for: yesterday. Today is not
// over, so its later bank lines would be left out (owner, 23-12-2026).
function epfPnbLastDay_() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
}

// Uploads made before this rule could include the day they were made on. When
// nothing was uploaded after it, that day is not complete: it is asked again
// (its lines already saved are skipped).
function epfBankOpenDayOut_(ranges) {
  const last = ranges.reduce(function (m, r) { return Math.max(m, r.to.getTime()); }, 0);
  ranges.forEach(function (r) {
    if (r.to.getTime() !== last || !r.at) return;
    const day = new Date(r.at.getFullYear(), r.at.getMonth(), r.at.getDate());
    if (r.to >= day) r.to = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1);
  });
  return ranges;
}

// The dates of a statement upload, for every upload screen: from the day after
// the last uploaded date up to yesterday. Returns the closing balance the file
// must follow, and whether a file with nothing new still completes its days.
function epfBankCheckUploadDates_(tables, ledger, from, to) {
  const lastDay = epfPnbLastDay_(), day = 86400000;
  if (to > lastDay) throw new Error('A bank statement can be uploaded only up to yesterday (' + epfPrDay_(lastDay) + '). Today is not over, so its later bank lines would be left out. Choose a To date up to ' + epfPrDay_(lastDay) + '. Nothing was saved.');
  if (from > to) throw new Error('The From date cannot be after the To date.');
  const pnb = epfCbAccountFor_(ledger) === 'PNB';
  if (pnb && !epfPnbResetAt_()) return { prevClosing: null, completes: false };
  let expected, earliest, covered, saved = '';
  if (pnb) {
    if (from < EPF_PR_FROM_) throw new Error('Statements are uploaded from 01-10-2026. Choose a From date on or after 01-10-2026.');
    const info = epfPnbStatementMonths_(tables);
    expected = epfCbDate_(info.nextFrom); earliest = epfCbDate_(info.earliestFrom);
    covered = info.coveredToIso ? epfCbDate_(info.coveredToIso) : null; saved = info.coveredTo;
  } else {
    const ranges = [];
    epfFinanceReadExternalTable_(tables.archive.spreadsheet.getSheetByName('Statement Upload Log')).records.forEach(function (r) {
      if (epfSuGone_(r) || epfNormalize_(epfReadCell_(r, 'Bank Ledger Name')) !== epfNormalize_(ledger)) return;
      const at = epfReadCell_(r, 'Uploaded At'), atD = at instanceof Date ? at : (at ? new Date(at) : null);
      const t = epfCbDate_(epfReadCell_(r, 'To Date'));
      if (t) ranges.push({ to: t, at: atD && !isNaN(atD.getTime()) ? atD : null });
    });
    if (!ranges.length) return { prevClosing: null, completes: false };
    covered = epfBankOpenDayOut_(ranges).reduce(function (m, r) { return r.to > m ? r.to : m; }, ranges[0].to);
    expected = earliest = new Date(covered.getTime() + day); saved = epfPrDay_(covered);
  }
  if (from > expected) {
    const lastMissing = new Date(from.getTime() - day);
    throw new Error('Dates missing: ' + epfPrDay_(expected) + (lastMissing > expected ? ' to ' + epfPrDay_(lastMissing) : '') + ' are not uploaded. ' +
      (saved ? 'The statement saved so far goes up to ' + saved + '. ' : 'Nothing is uploaded yet after the reset. ') +
      'Upload a statement that starts on ' + epfPrDay_(expected) + ' (From ' + epfPrDay_(expected) + '), so no bank line is left out.');
  }
  if (covered && (from < earliest || to <= covered)) {
    throw new Error('These dates are already uploaded (saved up to ' + saved + '). Was the wrong file uploaded? Press "Remove this file" beside it (Uploaded statement files), then upload the right one. Otherwise: ' + (expected > lastDay
      ? 'Nothing more can be uploaded today: the statement of ' + epfPrDay_(expected) + ' can be uploaded from the next day.'
      : 'Choose From ' + epfPrDay_(expected) + ' and a To date from ' + epfPrDay_(expected) + ' up to yesterday (' + epfPrDay_(lastDay) + ').'));
  }
  return { prevClosing: pnb && covered ? epfPnbClosingBefore_(tables, Utilities.formatDate(covered, 'Asia/Kolkata', 'yyyy-MM-dd')) : null, completes: true };
}

// Upload one month's statement. A month can be uploaded only when every
// month before it (from October 2026) is uploaded in full.
function epfCbUploadMonth(token, encoded, fileName, sheetName, monthKey) {
  const admin = epfRequireAdmin_(token);
  const key = String(monthKey || '').trim();
  if (!/^\d{4}-\d{2}$/.test(key)) throw new Error('Choose the month of the statement.');
  epfPnbUploadReady_();
  const tables = epfFinanceBankQueueTables_(admin.userId, true);
  const info = epfPnbStatementMonths_(tables);
  const month = info.months.find(function (m) { return m.key === key; });
  if (!month) throw new Error('Statements are uploaded from October 2026 up to yesterday. Choose one of those months.');
  const missing = info.months.filter(function (m) { return m.key < key && m.state !== 'DONE'; });
  if (missing.length) throw new Error('Upload ' + missing[0].label + ' first' + (missing[0].coveredTo ? ' (uploaded only up to ' + missing[0].coveredTo + ')' : '') + '. Statements go month by month from October 2026, so every line is reconciled in date order.');
  if (month.state === 'DONE' || month.state === 'TO_DATE') throw new Error('These dates are already uploaded (' + month.label + ' is saved up to ' + month.coveredTo + '). Was the wrong file uploaded? Press "Remove this file" beside it (Uploaded statement files), then upload the right one. Otherwise: ' + (info.next ? 'Upload from ' + epfPrDay_(epfCbDate_(info.nextFrom)) + ' next.' : 'Nothing more can be uploaded today: the statement of ' + epfPrDay_(epfCbDate_(info.nextFrom)) + ' can be uploaded from the next day.'));
  // Only the days not uploaded yet are taken from the file.
  const from = info.earliestFrom > month.from ? info.earliestFrom : month.from;
  const res = epfFinanceImportBankStatementBridge(token, encoded, fileName, sheetName, 'Bank', { fromDate: from, toDate: month.to });
  if (res && res.success) res.message = month.label + ': ' + res.message + (month.current ? ' This month is still running: next time upload from ' + epfPrDay_(new Date(epfCbDate_(month.to).getTime() + 86400000)) + ', up to the day before you upload.' : '');
  return epfPayAfterUpload_(token, res);
}

// Statements are uploaded only after the PNB reset is carried out (owner,
// 21-12-2026: "after cleaning data only the statement be uploaded").
function epfPnbUploadReady_() {
  if (!epfPnbResetAt_()) throw new Error('Statements can be uploaded only after the PNB reset is carried out. Open Cash & Bank → PNB Statement → Start again (or the Guided restart card), prepare the reset and let a second administrator approve it; then upload from October 2026.');
}

// The bank balance at the end of the last saved day (only when it can be
// told without doubt), to check that a new file carries straight on.
function epfPnbClosingBefore_(tables, uptoIso) {
  const upto = epfCbDate_(uptoIso);
  // The first upload has nothing saved to compare with (the Tally book balance
  // is not the bank's statement balance), so only the date rule applies.
  if (!upto) return null;
  const rows = epfCbStatementRows_(tables).filter(function (s) { return s.date <= upto && s.balance != null && isFinite(s.balance); });
  if (!rows.length) return null;
  // Bank order, oldest first (PNB lists the newest first); the closing is the
  // balance after the last line, used only when that day's balances follow
  // each other line by line (otherwise the order cannot be told).
  const ordered = epfCbBankOrder_(rows);
  const last = ordered[ordered.length - 1];
  const lastDay = last.date;
  const day = ordered.filter(function (s) { return s.date.getTime() === lastDay.getTime(); });
  const before = function (s) { return epfCbRound_(s.balance + (s.direction === 'DEBIT' ? s.amount : -s.amount)); };
  for (let i = 1; i < day.length; i++) if (Math.abs(before(day[i]) - day[i - 1].balance) >= 0.5) return null;
  return { balance: epfCbRound_(last.balance), date: epfPrDay_(lastDay) };
}

// Upload by dates (owner, 21-12-2026): From must carry straight on from the
// last saved date; a gap is refused and the missing dates are named.
function epfCbUploadRange(token, encoded, fileName, sheetName, fromIso, toIso) {
  const admin = epfRequireAdmin_(token);
  epfPnbUploadReady_();
  const from = epfCbDate_(fromIso), to = epfCbDate_(toIso);
  if (!from || !to) throw new Error('Choose both the From date and the To date of the statement.');
  if (from > to) throw new Error('The From date cannot be after the To date.');
  if (from < EPF_PR_FROM_) throw new Error('Statements are uploaded from 01-10-2026. Choose a From date on or after 01-10-2026.');
  // Checked before the file is read; the import checks the same dates again.
  epfBankCheckUploadDates_(epfFinanceBankQueueTables_(admin.userId, true), 'Bank', from, to);
  const opts = { fromDate: Utilities.formatDate(from, 'Asia/Kolkata', 'yyyy-MM-dd'), toDate: Utilities.formatDate(to, 'Asia/Kolkata', 'yyyy-MM-dd') };
  const res = epfFinanceImportBankStatementBridge(token, encoded, fileName, sheetName, 'Bank', opts);
  if (res && res.success) res.message = epfPrDay_(from) + ' to ' + epfPrDay_(to) + ': ' + res.message;
  return epfPayAfterUpload_(token, res);
}

/* ------------------------------------------------------------------ */
/* Guide (owner, 21-12-2026: "make it automatic navigation in the app  */
/* and only for accept or deny be allowed me")                         */
/* ------------------------------------------------------------------ */
// Where the PNB restart stands, so Cash & Bank can open on the next step:
// START (no reset yet) → WAITING (prepared by me) / APPROVE (prepared by
// another administrator) → DONE (reset carried out; then months and lines).
function epfPnbGuideState_(admin) {
  const reqs = epfFindSheet_(EPF_MT_REQ_SHEET_) ? epfReadTable_(EPF_MT_REQ_SHEET_, false).records.filter(function (r) { return String(epfReadCell_(r, 'Action')) === 'PNB_RESET'; }) : [];
  const open = reqs.filter(function (r) { return String(epfReadCell_(r, 'Status')) === 'PENDING_APPROVAL'; }).pop();
  const done = reqs.filter(function (r) { return String(epfReadCell_(r, 'Status')) === 'DONE'; }).pop();
  const out = function (r) { return r ? { id: String(epfReadCell_(r, 'Request ID')), by: String(epfReadCell_(r, 'Prepared By') || ''), at: epfPrDay_(epfCbDate_(epfReadCell_(r, 'Prepared At'))),
    change: String(epfReadCell_(r, 'What Will Change') || ''), reason: String(epfReadCell_(r, 'Reason') || ''), result: String(epfReadCell_(r, 'Result') || ''),
    approvedBy: String(epfReadCell_(r, 'Reviewed By') || ''), approvedAt: epfPrDay_(epfCbDate_(epfReadCell_(r, 'Reviewed At'))) } : null; };
  if (open) {
    const mine = String(epfReadCell_(open, 'Prepared By') || '').toUpperCase() === String(admin.userId || '').toUpperCase();
    return { stage: mine ? 'WAITING' : 'APPROVE', request: out(open), last: out(done) };
  }
  if (!done || !epfPnbResetAt_()) return { stage: 'START', last: out(done) };
  let backup = [];
  epfSafeCall_(function () {
    const b = epfReadTable_(EPF_PR_REGISTER_, false).records.filter(function (r) { return String(epfReadCell_(r, 'Kind')) === 'BACKUP'; }).pop();
    if (b) backup = String(epfReadCell_(b, 'What') || '').split(' · ').filter(function (u) { return /^https:\/\//.test(u); });
  }, null);
  const loanFix = epfSafeCall_(epfPnbLoanDateSummary_, null);
  return { stage: 'DONE', request: out(done), backup: backup, loanFix: loanFix };
}
