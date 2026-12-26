/**
 * Cash & Bank Book: one administrator screen for the Society's cash and bank
 * accounts from 01-10-2026.
 *
 *  - Balances: Cash in Hand, Punjab National Bank and KCC Bank. Each starts
 *    from the Tally closing balance at 30-09-2026 (Tally bridge opening at
 *    01-04-2026 plus vouchers to 30-09-2026) and adds the portal Journal.
 *  - Cash book: every cash entry, to be confirmed (received from whom) or
 *    removed (voided and reversed). Cash deposited into PNB is recorded as a
 *    contra entry: Dr Bank, Cr Cash in Hand.
 *  - PNB statement: rows imported with the existing statement upload
 *    (epfFinanceImportBankStatementBridge) are matched to portal entries of
 *    the same amount. A match is confirmed with one click; nothing new is
 *    posted, so nothing is counted twice. A statement row with no portal
 *    entry is posted by category: member receipts go through the normal
 *    payment intimation and verification route (share count, fee, EMI months
 *    worked out automatically); bank-only items post one journal entry.
 *  - Loan disbursement fund: the Loan Fund Register for PNB is compared with
 *    the PNB book balance and can be set equal to it (memo entry, no journal).
 *
 * Portal account names: receipts by UPI/bank post to "Bank"; loan
 * disbursements post to the fund account ("Punjab National Bank"). Both are
 * the PNB account. "KCC Bank Account" and "Cash in Hand" are kept apart.
 */

const EPF_CB_CUTOVER_ = new Date(2026, 8, 30);          // Tally data ends 30-09-2026
const EPF_CB_BOOK_START_ = new Date(2026, 9, 1);        // portal book starts 01-10-2026
const EPF_CB_LOG_SHEET_ = 'Cash Bank Review Log';
const EPF_CB_LOG_HEADERS_ = ['Log ID', 'Logged At', 'Logged By', 'Action', 'Journal Entry ID', 'Bank Row ID', 'Account', 'Amount', 'Received From / Paid To', 'Note', 'Result Journal ID', 'Result Intimation IDs'];
const EPF_CB_ACCOUNTS_ = [
  { key: 'CASH', name: 'Cash in Hand', journal: ['cashinhand', 'cash'], tally: ['cashinhand', 'cash'] },
  { key: 'PNB', name: 'Punjab National Bank', journal: ['bank', 'punjabnationalbank', 'pnb', 'punjabnationalbankac'], tally: ['punjabnationalbankac', 'punjabnationalbank'] },
  { key: 'KCC', name: 'KCC Bank', journal: ['kccbankaccount', 'kccbanksbaccount', 'kccbank'], tally: ['kccbanksbaccount', 'kccbankaccount'] }
];
const EPF_CB_EXPENSE_HEADS_ = ['Bank Charges', 'Printing and Stationery', 'Postage and Courier', 'Office Expenses', 'Travelling Expenses', 'Meeting Expenses', 'Sitting Fee', 'Honorarium', 'Audit Fee', 'Legal and Professional Fee', 'Computer and Software Expenses', 'Refreshment Expenses', 'Other Expenses'];

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

function epfCbAccountFor_(accountName) {
  const key = epfNormalize_(accountName);
  for (let i = 0; i < EPF_CB_ACCOUNTS_.length; i++) if (EPF_CB_ACCOUNTS_[i].journal.indexOf(key) >= 0) return EPF_CB_ACCOUNTS_[i].key;
  return '';
}

function epfCbDate_(value) {
  return epfFinanceDate_(value) || epfTallyHistoryDate_(value);
}

function epfCbRound_(n) { return Math.round((Number(n) || 0) * 100) / 100; }

// Tally closing balance at 30-09-2026 for each cash/bank account.
function epfCbTallyClosing_() {
  const out = { CASH: 0, PNB: 0, KCC: 0 };
  const which = function (ledger) {
    const key = epfNormalize_(ledger);
    for (let i = 0; i < EPF_CB_ACCOUNTS_.length; i++) if (EPF_CB_ACCOUNTS_[i].tally.indexOf(key) >= 0) return EPF_CB_ACCOUNTS_[i].key;
    return '';
  };
  try {
    epfTallyBridgeRows_('Portal Opening Import').records.forEach(function (row) {
      const k = which(row['Ledger Name']);
      if (k) out[k] += (Number(row['Opening Dr']) || 0) - (Number(row['Opening Cr']) || 0);
    });
    epfTallyBridgeRows_('Portal Voucher Import').records.forEach(function (row) {
      const k = which(row['Ledger Name']);
      if (!k) return;
      const date = epfTallyHistoryDate_(row['Date']);
      if (date && date > EPF_CB_CUTOVER_) return;
      const amount = Math.abs(Number(row['Ledger Amt'] || row['Amount']) || 0);
      out[k] += /^d/i.test(String(row['DrCr'] || '')) ? amount : -amount;
    });
  } catch (error) {
    out.error = String(error && error.message || error);
  }
  ['CASH', 'PNB', 'KCC'].forEach(function (k) { out[k] = epfCbRound_(out[k]); });
  return out;
}

// One entry per journal, with its cash/bank movement. Reversed journals and
// their reversals are left out, so a voided payment simply disappears.
function epfCbJournalEntries_() {
  if (EPF_CB_JOURNAL_CACHE_) return EPF_CB_JOURNAL_CACHE_;
  return (EPF_CB_JOURNAL_CACHE_ = epfCbJournalEntriesUntimed_());
}

function epfCbJournalEntriesUntimed_() {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false);
  const reversed = Object.create(null), reversalIds = Object.create(null);
  table.records.forEach(function (row) {
    const rev = String(epfReadCell_(row, 'Reversal Entry ID') || '').trim();
    if (rev) { reversed[String(epfReadCell_(row, 'Journal Entry ID') || '').trim()] = true; reversalIds[rev] = true; }
  });
  const byId = Object.create(null), order = [];
  table.records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Journal Entry ID') || '').trim();
    if (!id || reversed[id] || reversalIds[id]) return;
    if (epfNormalize_(epfReadCell_(row, 'Posting Status')) !== 'posted') return;
    let e = byId[id];
    if (!e) {
      e = byId[id] = { id: id, date: epfCbDate_(epfReadCell_(row, 'Entry Date')), sourceType: String(epfReadCell_(row, 'Source Type') || '').trim(),
        sourceId: String(epfReadCell_(row, 'Source ID') || '').trim(), memberId: String(epfReadCell_(row, 'Member ID') || '').trim(),
        loanAccountId: String(epfReadCell_(row, 'Loan Account ID') || '').trim(), loanApplicationId: String(epfReadCell_(row, 'Loan Application ID') || '').trim(), reference: String(epfReadCell_(row, 'Bank/UPI Reference') || '').trim(),
        mode: String(epfReadCell_(row, 'Payment Mode') || '').trim(), description: String(epfReadCell_(row, 'Description') || '').trim(),
        move: { CASH: 0, PNB: 0, KCC: 0 }, heads: [] };
      order.push(e);
    }
    const acc = epfCbAccountFor_(epfReadCell_(row, 'Account Name'));
    const dr = Number(epfReadCell_(row, 'Debit')) || 0, cr = Number(epfReadCell_(row, 'Credit')) || 0;
    if (acc) e.move[acc] += dr - cr;
    else e.heads.push({ account: String(epfReadCell_(row, 'Account Name') || '').trim(), amount: dr || cr, side: dr ? 'Dr' : 'Cr' });
  });
  return order.filter(function (e) { return e.date; });
}

function epfCbCategory_(entry) {
  const labels = {
    'sharecapital': 'Share contribution', 'sharefeeincome': 'Share fee', 'membershipfeeincome': 'Membership fee',
    'loansreceivable': 'Loan repayment (principal)', 'interestincome': 'Loan interest', 'penaltyincome': 'Late penalty',
    'loanprocessingfeeincome': 'Loan processing fee', 'loansandadvances': 'Loan', 'loanfundcontrol': 'Loan fund budget',
    'payabletomembers': 'Payable to member', 'suspenseaccount': 'Suspense', 'sharefeereceivable': 'Share fee due'
  };
  const seen = [];
  entry.heads.forEach(function (h) {
    const key = epfNormalize_(h.account);
    let label = labels[key] || (key.indexOf('memberpaymentcredits') === 0 ? 'Member credit' : h.account);
    if (entry.sourceType === 'LOAN_DISBURSEMENT' || /disburse/i.test(entry.sourceType)) label = 'Loan disbursement';
    if (seen.indexOf(label) < 0) seen.push(label);
  });
  if (!seen.length && entry.move.CASH && entry.move.PNB) seen.push(entry.move.PNB > 0 ? 'Cash deposited into PNB' : 'Cash withdrawn from PNB');
  return seen.join(' + ') || entry.sourceType;
}

function epfCbLog_() {
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(EPF_CB_LOG_SHEET_);
  if (!sheet) {
    sheet = ss.insertSheet(EPF_CB_LOG_SHEET_);
    sheet.getRange(1, 1, 1, EPF_CB_LOG_HEADERS_.length).setValues([EPF_CB_LOG_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_CB_LOG_SHEET_, EPF_CB_LOG_HEADERS_);
}

function epfCbWriteLog_(adminId, values) {
  epfCbLog_();
  epfAppendRecordUnlocked_(EPF_CB_LOG_SHEET_, Object.assign({ 'Log ID': epfNewId_('CBL'), 'Logged At': new Date(), 'Logged By': adminId }, values));
}

function epfCbMemberNames_() {
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (id) names[epfNormalize_(id)] = String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Member Name') || '').trim();
  });
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Application ID') || '').trim();
      if (id && !names[epfNormalize_(id)]) names[epfNormalize_(id)] = String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Applicant Name') || '').trim() + ' (applicant)';
    });
  } catch (ignore) {}
  return names;
}

// Pending member payment intimations (not cash): a bank line can verify them.
function epfCbPendingIntimations_() {
  const out = [];
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (row) {
      if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'pending') return;
      if (epfNormalize_(epfReadCell_(row, 'Payment Mode')) === 'cash') return;
      out.push({ id: String(epfReadCell_(row, 'Intimation ID') || '').trim(), memberId: String(epfReadCell_(row, 'Member ID') || '').trim(),
        date: epfCbDate_(epfReadCell_(row, 'Payment Date')), amount: Number(epfReadCell_(row, 'Total Amount')) || 0,
        reference: String(epfReadCell_(row, 'UPI Transaction ID / UTR') || '').trim() });
    });
  } catch (ignore) {}
  return out;
}

function epfCbDigits_(text) { return String(text || '').replace(/\D/g, ''); }

// Proposes one portal entry for each pending statement row: same direction,
// same amount, within 7 days; a matching reference is preferred.
function epfCbMatch_(statementRows, entries, pendingIntimations, usedIds, dir) {
  const candidates = [];
  entries.forEach(function (e) {
    if (usedIds[e.id] || Math.abs(e.move.PNB) < 0.005) return;
    candidates.push({ kind: 'JOURNAL', id: e.id, date: e.date, amount: Math.abs(e.move.PNB), direction: e.move.PNB > 0 ? 'CREDIT' : 'DEBIT', reference: e.reference, memberId: e.memberId || (/^MA-/i.test(e.sourceId) ? e.sourceId : ''), label: e.sourceId });
  });
  pendingIntimations.forEach(function (p) {
    if (usedIds[p.id] || !p.date) return;
    candidates.push({ kind: 'INTIMATION', id: p.id, date: p.date, amount: p.amount, direction: 'CREDIT', reference: p.reference, memberId: p.memberId, label: p.id });
  });
  const pairs = [];
  statementRows.forEach(function (s) {
    if (dir && s.payer === undefined) { const who = epfCbIdentify_(dir, epfCbParseNarration_(s.narration)); s.payer = who ? who.member.id : ''; s.payerHow = who ? who.how : ''; }
    candidates.forEach(function (c) {
      if (c.direction !== s.direction) return;
      const ref = epfCbDigits_(c.reference);
      const refHit = ref.length >= 6 && (epfCbDigits_(s.reference).indexOf(ref) >= 0 || epfCbDigits_(s.narration).indexOf(ref) >= 0);
      // A different payer in the narration rules the entry out.
      if (s.payer && c.memberId && !/^MA-/i.test(c.memberId) && String(c.memberId).toUpperCase() !== String(s.payer).toUpperCase() && !refHit) return;
      if (Math.abs(c.amount - s.amount) > 0.01) {
        if (refHit && !s.refOnly) s.refOnly = { kind: c.kind, id: c.id, label: c.label, memberId: c.memberId, amount: c.amount, date: c.date };
        return;
      }
      const days = Math.abs(c.date - s.date) / 86400000;
      if (days > 7) return;
      // Same amount only, with no reference and no known payer on either side, is
      // too weak when many members pay the same amounts.
      if (!refHit && !(s.payer && c.memberId && String(c.memberId).toUpperCase() === String(s.payer).toUpperCase()) && !(/^MA-/i.test(c.memberId) && days <= 1)) return;
      pairs.push({ s: s, c: c, score: (refHit ? 0 : 100) + days + (c.kind === 'INTIMATION' ? 0.5 : 0), refHit: refHit, days: days });
    });
  });
  pairs.sort(function (a, b) { return a.score - b.score; });
  const takenS = {}, takenC = {};
  pairs.forEach(function (p) {
    if (takenS[p.s.id] || takenC[p.c.id]) return;
    takenS[p.s.id] = true; takenC[p.c.id] = true;
    p.s.match = { kind: p.c.kind, id: p.c.id, label: p.c.label, memberId: p.c.memberId, reference: p.c.reference, date: p.c.date, refHit: p.refHit, days: Math.round(p.days) };
  });
  return takenC;
}

// Portal entries a statement line could be the same money as, for the
// "Already in the portal — link" option: same direction, and the same
// reference or the same amount within 45 days. Nothing is posted by a link.
function epfCbLinkCandidates_(s, entries, pendingIntimations, usedIds) {
  const out = [], sRef = epfCbDigits_(s.reference) + ' ' + epfCbDigits_(s.narration);
  const add = function (c) {
    if (usedIds[c.id] || c.direction !== s.direction || !c.date) return;
    const ref = epfCbDigits_(c.reference), refHit = ref.length >= 6 && sRef.indexOf(ref) >= 0;
    const days = Math.abs(c.date - s.date) / 86400000, same = Math.abs(c.amount - s.amount) < 0.01;
    // The same payer paid more than the payment the portal accepted (e.g. bank
    // ₹14,525, intimation ₹14,000): offer it so the difference can be recorded.
    const samePayer = !!(s.payer && c.memberId && String(c.memberId).toUpperCase() === String(s.payer).toUpperCase());
    const less = c.amount < s.amount - 0.01;
    if (!refHit && !(same && days <= 45) && !(samePayer && less && days <= 45)) return;
    out.push(Object.assign(c, { refHit: refHit, sameAmount: same, samePayer: samePayer, days: Math.round(days), score: (refHit ? 0 : 200) + (same ? 0 : 100) + (samePayer ? 0 : 50) + days }));
  };
  entries.forEach(function (e) {
    if (Math.abs(e.move.PNB) < 0.005) return;
    add({ kind: 'JOURNAL', id: e.id, sourceId: e.sourceId, date: e.date, amount: Math.abs(e.move.PNB), direction: e.move.PNB > 0 ? 'CREDIT' : 'DEBIT',
      reference: e.reference, memberId: e.memberId, category: epfCbCategory_(e) });
  });
  pendingIntimations.forEach(function (p) {
    add({ kind: 'INTIMATION', id: p.id, sourceId: p.id, date: p.date, amount: p.amount, direction: 'CREDIT', reference: p.reference, memberId: p.memberId, category: 'Payment awaiting verification' });
  });
  return out.sort(function (a, b) { return a.score - b.score; }).slice(0, 8);
}

// Current share and loan balances of members, read once for the whole book
// (the screen shows them beside each suggestion). Shares as epfShareBalance_
// counts them; loans: each open portal loan's recorded outstanding, or the
// Tally loan balance at 30-09-2026 when the member has no portal loan.
function epfCbBalanceBook_(dir, entries) {
  let feeDues = null;
  const members = Object.create(null), shareRows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records; }, []) || [];
  const loanRows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records; }, []) || [];
  const memberRows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records; }, []) || [];
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (v) { const d = v instanceof Date ? v : (v ? new Date(v) : null); return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  return function (memberId) {
    const key = String(memberId || '').toUpperCase();
    if (!key) return null;
    if (members[key]) return members[key];
    const member = memberRows.find(function (r) { return String(epfReadCell_(r, 'Member ID') || '').trim().toUpperCase() === key; }) || {};
    const openingValue = epfMemberFieldValue_(member, ['Opening Share Balance', 'Opening Shares', 'Share Opening Balance']);
    const openingDateValue = epfMemberFieldValue_(member, ['Opening Share Balance As Of Date', 'Share Opening Balance Date']);
    const openingDate = openingDateValue instanceof Date ? openingDateValue : (openingDateValue ? new Date(openingDateValue) : null);
    const openingOk = openingValue !== '' && openingValue != null && Number.isInteger(Number(openingValue)) && Number(openingValue) >= 0 && openingDate && !isNaN(openingDate.getTime());
    let shares = openingOk ? Number(openingValue) : 0;
    shareRows.forEach(function (row) {
      if (String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase() !== key) return;
      const d = epfReadCell_(row, 'Transaction Date'), dd = d instanceof Date ? d : (d ? new Date(d) : null);
      if (openingOk && dd && !isNaN(dd.getTime()) && dd.getTime() <= openingDate.getTime()) return;
      const st = epfNormalize_(epfReadCell_(row, 'Verification Status'));
      if (st && ['verified', 'approved', 'posted'].indexOf(st) < 0) return;
      const type = epfNormalize_(epfReadCell_(row, 'Transaction Type')), q = Number(epfReadCell_(row, 'Number of Shares')) || 0;
      shares += (type.indexOf('withdraw') >= 0 || type.indexOf('refund') >= 0 || type.indexOf('redeem') >= 0) ? -q : q;
    });
    const loans = loanRows.filter(function (row) { return String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase() === key && epfLoanIsOpen_(row); }).map(function (row) {
      return { account: String(epfReadCell_(row, 'Loan Account ID') || ''), type: String(epfReadCell_(row, 'Loan Type') || ''),
        principal: epfCbRound_(Number(epfReadCell_(row, 'Outstanding Principal')) || 0), interest: epfCbRound_(Number(epfReadCell_(row, 'Outstanding Interest')) || 0),
        penalty: epfCbRound_(Number(epfReadCell_(row, 'Outstanding Penalty')) || 0), asOf: fmt(epfReadCell_(row, 'Outstanding As Of Date')) };
    });
    const tally = dir && dir.loanBalance ? epfCbRound_(dir.loanBalance[key] || 0) : null;
    if (!feeDues) feeDues = epfSafeCall_(function () { return epfShareFeeDues_(entries); }, {}) || {};
    const feeDue = feeDues[key] ? Math.max(0, feeDues[key].due) : 0;
    return (members[key] = { shares: Math.max(0, shares), shareValue: Math.max(0, shares) * 100, loans: loans, tallyLoan: loans.length ? null : tally, shareFeeDue: feeDue });
  };
}

// The member's latest money received (cash or PNB), newest first, and whether
// each is seen in the bank statement.
function epfCbRecentReceipts_(entries, memberId, inBankFn, count) {
  const key = String(memberId || '').toUpperCase();
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  return (entries || []).filter(function (e) {
    return String(e.memberId || '').toUpperCase() === key && (epfCbRound_(e.move.PNB) + epfCbRound_(e.move.CASH)) > 0.005;
  }).sort(function (a, b) { return b.date - a.date; }).slice(0, count || 5).map(function (e) {
    return { date: e.date ? Utilities.formatDate(e.date, tz, 'dd-MM-yyyy') : '', what: epfCbCategory_(e), amount: epfCbRound_(epfCbRound_(e.move.PNB) + epfCbRound_(e.move.CASH)),
      id: e.sourceId || e.id, reference: e.reference || '', cash: e.move.CASH > 0.005, inBank: inBankFn ? !!inBankFn(e) : null };
  });
}

function epfCbStatementRows_(tables) {
  return tables.records.filter(function (row) {
    // A line set aside as a copy from another upload is not a bank transaction.
    const st = String(epfReadCell_(row, 'Status') || '').trim().toUpperCase();
    return epfCbAccountFor_(epfReadCell_(row, 'Bank Ledger Name')) === 'PNB' && st !== 'DUPLICATE' && st !== 'RESET';
  }).map(function (row) {
    const dir = epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit' ? 'DEBIT' : 'CREDIT';
    const bal = epfReadCell_(row, 'Statement Balance');
    return {
      id: String(epfReadCell_(row, 'Reconciliation ID') || '').trim(), row: row,
      date: epfCbDate_(epfReadCell_(row, 'Transaction Date')), amount: Number(epfReadCell_(row, 'Amount')) || 0, direction: dir,
      reference: String(epfReadCell_(row, 'Reference') || '').trim(), narration: String(epfReadCell_(row, 'Narration') || '').trim(),
      balance: bal === '' || bal == null ? null : Number(bal), statementRow: Number(epfReadCell_(row, 'Statement Row')) || 0,
      status: String(epfReadCell_(row, 'Status') || '').trim().toUpperCase(),
      decision: String(epfReadCell_(row, 'Reconciliation Decision') || '').trim(),
      linked: String(epfReadCell_(row, 'Matched Portal Intimation ID') || '').trim(),
      notes: String(epfReadCell_(row, 'Notes') || '').trim(),
      batch: String(epfReadCell_(row, 'Import Batch') || '').trim(), file: String(epfReadCell_(row, 'Source File') || '').trim(),
      facts: epfBankLineFacts_(epfReadCell_(row, 'Bank Ledger Name'), epfReadCell_(row, 'Transaction Date'), dir, epfReadCell_(row, 'Amount'), bal, epfReadCell_(row, 'Reference'), epfReadCell_(row, 'Narration'))
    };
  }).filter(function (s) { return s.date && s.amount > 0 && s.date >= EPF_CB_BOOK_START_; });
}

// Lines that are in the archive twice because two statement files with
// overlapping dates were uploaded (owner, 20-12-2026). For each copy: the
// line it repeats ("keep"). The line kept is the one already recorded or
// linked, else the one uploaded first. A copy from the same upload is never
// a repeat (two real transactions can look alike inside one statement).
function epfCbStatementRepeats_(statement) {
  const order = statement.slice().sort(function (a, b) {
    const done = (a.status === 'PENDING' ? 1 : 0) - (b.status === 'PENDING' ? 1 : 0);
    return done || ((a.row && a.row._rowNumber) || 0) - ((b.row && b.row._rowNumber) || 0);
  });
  const keepers = {}, repeats = [];
  order.forEach(function (s) {
    const list = keepers[s.facts.bucket] = keepers[s.facts.bucket] || [];
    const keep = list.find(function (k) { return k.batch !== s.batch && !k.taken[s.batch] && epfBankLineSame_(s.facts, k.facts); });
    if (!keep) { list.push({ s: s, batch: s.batch, facts: s.facts, taken: {} }); return; }
    keep.taken[s.batch] = true;
    repeats.push({ copy: s, keep: keep.s, bothRecorded: s.status !== 'PENDING' && keep.s.status !== 'PENDING' });
  });
  return repeats;
}

// Set aside the extra copies: Status DUPLICATE (the row stays in the
// archive), so they no longer show as bank lines. Preview first.
function epfCbSetAsideRepeats_(admin, req) {
  const reason = String(req.reason || '').trim();
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const repeats = epfCbStatementRepeats_(epfCbStatementRows_(tables));
  const wanted = (Array.isArray(req.ids) ? req.ids : []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  const chosen = repeats.filter(function (r) { return !wanted.length || wanted.indexOf(r.copy.id) >= 0; });
  if (!chosen.length) throw new Error('No repeated bank lines were found any more (perhaps already set aside). Reload Cash & Bank.');
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const describe = function (x) { return Utilities.formatDate(x.date, tz, 'dd-MM-yyyy') + ' ' + (x.direction === 'DEBIT' ? 'out' : 'in') + ' ₹' + x.amount + ' · ' + (x.file || 'file') + ' line ' + (x.statementRow || '?') + ' (' + x.id + (x.status !== 'PENDING' ? ', ' + x.status + (x.linked ? ' to ' + x.linked : '') : '') + ')'; };
  const plan = chosen.map(function (r) { return { id: r.copy.id, copy: describe(r.copy), keep: describe(r.keep), bothRecorded: r.bothRecorded, copyLinked: r.copy.linked, keepLinked: r.keep.linked }; });
  if (req.preview) return { success: true, preview: true, plan: plan, message: plan.length + ' repeated line(s) will be set aside. Nothing is deleted and nothing is posted.' };
  if (reason.length < 10) throw new Error('Write a reason of at least 10 characters (for example: "second statement file repeated the same dates").');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    chosen.forEach(function (r) {
      epfFinanceSetBankReconciliationRecord_(tables, r.copy.row, { 'Status': 'DUPLICATE', 'Reviewed By': admin.userId, 'Reviewed At': new Date(),
        'Reconciliation Decision': 'REPEATED_UPLOAD', 'Decision Reason': reason,
        'Notes': (r.copy.notes ? r.copy.notes + ' · ' : '') + 'Same bank line as ' + r.keep.id + ' (' + (r.keep.file || 'earlier upload') + ' line ' + (r.keep.statementRow || '?') + '); set aside, not a second transaction.' });
      epfCbWriteLog_(admin.userId, { 'Action': 'BANK_REPEAT_SET_ASIDE', 'Account': 'PNB', 'Bank Row ID': r.copy.id, 'Amount': r.copy.amount,
        'Note': 'Repeat of ' + r.keep.id + (r.copy.linked ? '; this copy was linked to ' + r.copy.linked : '') + '. ' + reason });
    });
  } finally { lock.releaseLock(); }
  const linkedCopies = chosen.filter(function (r) { return r.copy.linked; });
  return { success: true, doneIds: chosen.map(function (r) { return r.copy.id; }), message: chosen.length + ' repeated bank line(s) set aside.' +
    (linkedCopies.length ? ' ' + linkedCopies.length + ' of them had been recorded or linked (' + linkedCopies.map(function (r) { return r.copy.linked; }).join(', ') + '): if that is a second posting of the same money, it now shows under "In portal, not in bank" to remove.' : '') };
}

function epfAdminCashBankBook(token, fromValue, toValue) {
  const admin = epfRequireAdmin_(token);
  const step = { name: 'preparing the finance sheets' };
  try {
    return epfCbBook_(admin, fromValue, toValue, step);
  } catch (error) {
    const message = String(error && error.message || error);
    if (/permission|not found|forbidden|access/i.test(message)) {
      throw new Error('While ' + step.name + ', Google said: "' + message + '". The portal runs as the Google account that deployed it, and that account cannot open one of the spreadsheets it needs. In the Apps Script editor run epfCheckSpreadsheetAccess and send the Execution log.');
    }
    throw new Error('While ' + step.name + ': ' + message);
  }
}

// Bank reconciliation statement, as on the date of the last statement
// balance: bank balance, adjusted for items on one side only, must equal the
// book balance on that same date. An entry counts as "in the statement" when
// a statement line up to that date is linked to it by journal ID, payment ID
// (PI-…, also its -S01 parts) or receipt number, or is proposed as its match
// (owner, 21-12-2026: receipts recorded by the guided Accept are linked by
// payment ID and were all shown as "not yet in the statement").
// Every figure comes with its items, and two checks find what is left:
// the statement's own balance at 30-09-2026 against Tally, and statement
// lines whose amount differs from the portal entries linked to them.
// Bank order of statement lines (owner, 22-12-2026: PNB statements list the
// newest transaction first, so the file's line numbers run backwards inside a
// day). Lines are put oldest first: by date, then inside each day in the order
// the running balance follows (balance before a line = balance after the line
// before it). For each day the file order forwards, the file order backwards
// and the order built from the balance chain are tried, and the one where the
// balances follow each other best wins (also checked against the previous
// day's closing). Lines without a balance keep the file's direction.
function epfCbBankOrder_(lines) {
  const list = (lines || []).filter(function (s) { return s && s.date; });
  const dayKey = function (d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const hasBal = function (s) { return s.balance != null && isFinite(s.balance); };
  const before = function (s) { return epfCbRound_(Number(s.balance) + (s.direction === 'DEBIT' ? s.amount : -s.amount)); };
  const near = function (a, b) { return Math.abs(a - b) < 0.5; };
  // Direction of the files: do line numbers run with the dates or against them?
  let forward = 0, backward = 0;
  const byFile = Object.create(null);
  list.forEach(function (s) { const k = (s.batch || '') + '|' + (s.file || ''); (byFile[k] = byFile[k] || []).push(s); });
  Object.keys(byFile).forEach(function (k) {
    const f = byFile[k].slice().sort(function (a, b) { return (a.statementRow || 0) - (b.statementRow || 0); });
    for (let i = 1; i < f.length; i++) {
      if (f[i].date > f[i - 1].date) forward++;
      else if (f[i].date < f[i - 1].date) backward++;
    }
  });
  const newestFirst = backward > forward;
  const rowCmp = function (a, b) { return newestFirst ? (b.statementRow || 0) - (a.statementRow || 0) : (a.statementRow || 0) - (b.statementRow || 0); };
  const days = Object.create(null), keys = [];
  list.forEach(function (s) { const k = dayKey(s.date); if (!days[k]) { days[k] = []; keys.push(k); } days[k].push(s); });
  keys.sort(function (a, b) { return a - b; });
  const out = [];
  let prevClose = null;
  keys.forEach(function (k) {
    const day = days[k];
    const score = function (order) {
      let n = 0, last = prevClose;
      order.forEach(function (s) {
        if (!hasBal(s)) return;
        if (last != null && near(before(s), last)) n++;
        last = Number(s.balance);
      });
      return n;
    };
    const def = day.slice().sort(rowCmp);
    const candidates = [def, def.slice().reverse()];
    if (day.every(hasBal) && day.length > 1) {
      // Build the chain from the balances themselves.
      const left = def.slice(), chain = [];
      let start = null;
      if (prevClose != null) start = left.filter(function (s) { return near(before(s), prevClose); })[0] || null;
      if (!start) start = left.filter(function (s) { return !left.some(function (o) { return o !== s && near(Number(o.balance), before(s)); }); })[0] || left[0];
      let cur = start;
      while (cur) {
        chain.push(cur); left.splice(left.indexOf(cur), 1);
        const c = cur;
        cur = left.filter(function (s) { return near(before(s), Number(c.balance)); })[0] || null;
      }
      candidates.push(chain.concat(left));
    }
    let best = candidates[0], bestScore = score(best);
    candidates.slice(1).forEach(function (c) { const sc = score(c); if (sc > bestScore) { best = c; bestScore = sc; } });
    best.forEach(function (s) { out.push(s); });
    const withBal = best.filter(hasBal);
    if (withBal.length) prevClose = Number(withBal[withBal.length - 1].balance);
  });
  return out;
}

function epfCbReconcile_(statement, pendingRows, entries, tallyPnb, lastWithBalance, proposed, fmt, nameOf) {
  const d = lastWithBalance.date;
  // Oldest first in the bank's own order (statements may list newest first).
  const lines = epfCbBankOrder_(statement);
  const usedOn = Object.create(null);
  lines.forEach(function (s) {
    if (s.status === 'PENDING' || !s.linked || s.date > d) return;
    s.linked.split(/[,\s]+/).forEach(function (id) { if (id) (usedOn[id] = usedOn[id] || []).push(s); });
  });
  const keysOf = function (e) {
    const base = String(e.sourceId || '').replace(/-S\d+$/, '');
    return [e.id, e.sourceId, base].filter(function (k, i, a) { return k && a.indexOf(k) === i; });
  };
  const inStatement = function (e) {
    if (proposed[e.id]) return true;
    return keysOf(e).some(function (k) { return !!usedOn[k]; });
  };
  const money = function (v) { return epfCbRound_(v); };
  const item = function (e, m) {
    return { date: fmt(e.date), journalId: e.id, sourceId: e.sourceId, memberId: e.memberId || '', name: nameOf(e.memberId), reference: e.reference || '', amount: money(Math.abs(m)), category: epfCbCategory_(e) };
  };
  let book = tallyPnb;
  const recItems = [], payItems = [];
  entries.forEach(function (e) {
    const m = epfCbRound_(e.move.PNB);
    if (!m || e.date > d) return;
    book += m;
    if (!inStatement(e)) (m > 0 ? recItems : payItems).push(item(e, m));
  });
  const lineItem = function (s, extra) {
    const o = { id: s.id, date: fmt(s.date), amount: money(s.amount), direction: s.direction, reference: s.reference || '', narration: s.narration || '', file: s.file || '', line: s.statementRow };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    return o;
  };
  const rank = Object.create(null);
  lines.forEach(function (s, i) { rank[s.id] = i; });
  const order = function (a, b) { return a.date - b.date || (rank[a.id] != null && rank[b.id] != null ? rank[a.id] - rank[b.id] : a.statementRow - b.statementRow); };
  const openLines = pendingRows.filter(function (s) { return !s.match && s.date <= d; }).sort(order);
  const creditItems = openLines.filter(function (s) { return s.direction === 'CREDIT'; }).map(function (s) { return lineItem(s); });
  const debitItems = openLines.filter(function (s) { return s.direction === 'DEBIT'; }).map(function (s) { return lineItem(s); });
  const sum = function (list) { return money(list.reduce(function (t, x) { return t + x.amount; }, 0)); };

  // Check 1: the statement's balance on 30-09-2026, worked out from its first
  // line (balance after the line, less the line itself).
  let opening = null;
  const first = lines.filter(function (s) { return s.date >= EPF_CB_BOOK_START_ && s.balance != null && isFinite(s.balance); })[0];
  if (first) {
    const before = money(first.balance - (first.direction === 'CREDIT' ? first.amount : -first.amount));
    opening = { firstDate: fmt(first.date), statement: before, tally: money(tallyPnb), difference: money(before - tallyPnb) };
  }
  // Check 2: recorded / linked statement lines whose amount differs from the
  // portal entries linked to them (entry removed later, wrong amount, or the
  // same entry linked to two lines).
  const byKey = Object.create(null);
  entries.forEach(function (e) {
    if (!epfCbRound_(e.move.PNB)) return;
    keysOf(e).forEach(function (k) { (byKey[k] = byKey[k] || []).push(e); });
  });
  const lineOfEntry = Object.create(null);
  const mismatches = [];
  lines.forEach(function (s) {
    if (s.status === 'PENDING' || s.date > d) return;
    const ids = String(s.linked || '').split(/[,\s]+/).filter(Boolean);
    const seen = Object.create(null);
    let total = 0;
    ids.forEach(function (id) {
      (byKey[id] || []).forEach(function (e) {
        if (seen[e.id]) return;
        seen[e.id] = true;
        total += e.move.PNB;
        (lineOfEntry[e.id] = lineOfEntry[e.id] || []).push(s);
      });
    });
    const signed = s.direction === 'CREDIT' ? s.amount : -s.amount;
    const diff = money(signed - total);
    if (Math.abs(diff) >= 0.01) {
      mismatches.push(lineItem(s, { status: s.status, linked: s.linked || '', portal: money(Math.abs(total)), difference: diff,
        why: !ids.length ? 'marked done with no portal entry named' : (Math.abs(total) < 0.005 ? 'the portal entries named here were removed or reversed later' : 'the portal entries add up to a different amount') }));
    }
  });
  const twice = [];
  Object.keys(lineOfEntry).forEach(function (id) {
    const ls = lineOfEntry[id];
    if (ls.length < 2) return;
    const e = entries.find(function (x) { return x.id === id; });
    twice.push({ entry: e ? item(e, e.move.PNB) : { journalId: id }, lines: ls.map(function (s) { return lineItem(s); }) });
  });

  const brs = { statementBalance: lastWithBalance.balance, statementDate: fmt(d), bookReceiptsNotInBank: sum(recItems), bookPaymentsNotInBank: sum(payItems),
    bankCreditsNotInBook: sum(creditItems), bankDebitsNotInBook: sum(debitItems), bookBalance: money(book),
    items: { receipts: recItems, payments: payItems, credits: creditItems, debits: debitItems }, opening: opening, mismatches: mismatches, twice: twice };
  brs.adjustedBalance = money(brs.statementBalance + brs.bookReceiptsNotInBank - brs.bookPaymentsNotInBank - brs.bankCreditsNotInBook + brs.bankDebitsNotInBook);
  brs.difference = money(brs.adjustedBalance - brs.bookBalance);
  return brs;
}

function epfCbBook_(admin, fromValue, toValue, step) {
  const warnings = [];
  epfFinanceEnsure_();
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const from = epfCbDate_(fromValue) || EPF_CB_BOOK_START_;
  const to = epfCbDate_(toValue) || today;
  if (from > to) throw new Error('The From date cannot be after the To date.');
  step.name = 'reading members';
  const names = epfCbMemberNames_();
  const nameOf = function (id) { return id ? (names[epfNormalize_(id)] || '') : ''; };
  step.name = 'reading the Tally balances at 30-09-2026';
  const tally = epfCbTallyClosing_();
  step.name = 'reading the Journal';
  const entries = epfCbJournalEntries_().filter(function (e) { return e.date >= EPF_CB_BOOK_START_; })
    .sort(function (a, b) { return a.date - b.date; });

  // Review decisions already taken on cash entries.
  const reviewed = Object.create(null);
  try {
    epfReadTable_(EPF_CB_LOG_SHEET_, false).records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Journal Entry ID') || '').trim();
      if (id && String(epfReadCell_(row, 'Action') || '') === 'CASH_CONFIRM') reviewed[id] = { from: String(epfReadCell_(row, 'Received From / Paid To') || ''), note: String(epfReadCell_(row, 'Note') || '') };
    });
  } catch (ignore) {}

  // Statement rows and matching.
  step.name = 'reading the uploaded bank statement lines';
  let tables = null, statement = [], archiveUrl = '', archiveProblem = '';
  try {
    tables = epfFinanceBankQueueTables_(admin.userId, false);
    archiveUrl = tables.archive ? tables.archive.url : '';
    statement = epfCbStatementRows_(tables);
  } catch (error) {
    statement = [];
    archiveProblem = String(error && error.message || error);
    const setting = epfSafeCall_(function () { return epfSettingRecord_([EPF_FINANCE_BANK_ARCHIVE_SETTING_]); }, null);
    warnings.push('The bank statement archive spreadsheet' + (setting && setting.value ? ' (ID ' + String(setting.value).trim() + ')' : '') +
      ' cannot be opened: ' + archiveProblem + '. Uploaded statement lines cannot be shown or uploaded until the owner of that spreadsheet shares it (Editor) with the Google account that deployed the portal, or until you start a new archive below.');
  }
  step.name = 'matching statement lines with the books';
  const used = Object.create(null);
  statement.forEach(function (s) { if (s.status !== 'PENDING' && s.linked) s.linked.split(/[,\s]+/).forEach(function (id) { if (id) used[id] = true; }); });
  const pendingRows = statement.filter(function (s) { return s.status === 'PENDING'; });
  const pendingPi = epfCbPendingIntimations_();
  let dir = null;
  try { dir = epfCbDirectory_(); } catch (ignore) {}
  const proposed = epfCbMatch_(pendingRows, entries, pendingPi, used, dir);
  const inBank = function (id) { return !!(used[id] || proposed[id]); };
  // A statement line may be linked by journal ID, payment ID (PI-…, also its
  // -S01 parts) or receipt number; any of them means the entry is in the bank.
  const inBankEntry = function (e) {
    const base = String(e.sourceId || '').replace(/-S\d+$/, '');
    return inBank(e.id) || !!(e.sourceId && (used[e.sourceId] || used[base]));
  };
  const balanceOf = epfCbBalanceBook_(dir, entries);
  // The member a bank line belongs to (suggested, payer from the narration,
  // matched or linked entry), with current balances and recent receipts.
  const memberBlock = function (memberId) {
    if (!memberId) return null;
    return epfSafeCall_(function () {
      return { id: memberId, name: nameOf(memberId), balances: balanceOf(memberId), recent: epfCbRecentReceipts_(entries, memberId, inBankEntry, 5) };
    }, null);
  };
  // Same bank line uploaded twice (two files with overlapping dates).
  const repeats = epfSafeCall_(function () {
    return epfCbStatementRepeats_(statement).map(function (r) {
      const one = function (x) { return { id: x.id, date: fmt(x.date), direction: x.direction, amount: x.amount, reference: x.reference, narration: x.narration, balance: x.balance, file: x.file, line: x.statementRow, status: x.status, linked: x.linked }; };
      return { copy: one(r.copy), keep: one(r.keep), bothRecorded: r.bothRecorded };
    });
  }, []);
  const repeatIds = {};
  repeats.forEach(function (r) { repeatIds[r.copy.id] = r.keep.id; });
  const lastStatementDate = statement.reduce(function (m, x) { return x.date && (!m || x.date > m) ? x.date : m; }, null);

  // Account books.
  const books = {};
  EPF_CB_ACCOUNTS_.forEach(function (acc) {
    let bal = tally[acc.key], openingAtFrom = bal, receipts = 0, payments = 0;
    const rows = [];
    entries.forEach(function (e) {
      const m = epfCbRound_(e.move[acc.key]);
      if (!m) return;
      bal = epfCbRound_(bal + m);
      if (e.date < from) { openingAtFrom = bal; return; }
      if (e.date > to) return;
      if (m > 0) receipts += m; else payments -= m;
      const row = { journalId: e.id, date: fmt(e.date), iso: Utilities.formatDate(e.date, tz, 'yyyy-MM-dd'), sourceType: e.sourceType, sourceId: e.sourceId,
        memberId: e.memberId || (nameOf(e.sourceId) ? e.sourceId : ''), name: nameOf(e.memberId) || nameOf(e.sourceId), category: epfCbCategory_(e), reference: e.reference,
        receipt: m > 0 ? m : 0, payment: m < 0 ? -m : 0, balance: bal, inBank: inBankEntry(e) };
      if (acc.key === 'PNB' && !row.inBank) {
        // Bank record is final (owner, 20-12-2026): a portal receipt not in the
        // statement can be removed; when the same member's same amount IS in
        // the bank under another date, it is most likely the same money
        // submitted twice by the member.
        row.afterStatement = !lastStatementDate || e.date > lastStatementDate;
        row.canRemove = m > 0 && (e.sourceType === 'PAYMENT_INTIMATION' || e.sourceType === 'ADMIN_RECEIPT' || /^CASHBANK_/i.test(e.sourceType));
        if (m > 0 && e.memberId) {
          const twin = entries.find(function (o) {
            return o.id !== e.id && o.memberId === e.memberId && Math.abs(epfCbRound_(o.move.PNB) - m) < 0.01 &&
              Math.abs(o.date - e.date) <= 62 * 86400000 && inBankEntry(o);
          });
          if (twin) row.twin = { journalId: twin.id, sourceId: twin.sourceId, date: fmt(twin.date), reference: twin.reference };
        }
      }
      if (acc.key === 'CASH') {
        const r = reviewed[e.id];
        row.confirmed = !!r; row.receivedFrom = r ? r.from : ''; row.reviewNote = r ? r.note : '';
        row.looksTest = /test|dummy|trial|sample/i.test(e.reference + ' ' + e.sourceId + ' ' + e.description) || /^LOAN_FUND_/i.test(e.sourceType);
        row.canRemove = e.sourceType === 'PAYMENT_INTIMATION' || /^LOAN_FUND_/i.test(e.sourceType) || /^CASHBANK_/i.test(e.sourceType);
      }
      rows.push(row);
    });
    books[acc.key] = { key: acc.key, name: acc.name, tallyClosing: tally[acc.key], opening: openingAtFrom, receipts: epfCbRound_(receipts), payments: epfCbRound_(payments), closing: epfCbRound_(openingAtFrom + receipts - payments), rows: rows };
  });

  // Statement view and bank reconciliation statement.
  // Closing = the balance after the LAST transaction in the bank's order
  // (PNB files list the newest first, so file line numbers cannot be used).
  const bankOrder = epfCbBankOrder_(statement);
  const lastWithBalance = bankOrder.filter(function (s) { return s.balance != null && isFinite(s.balance) && s.date <= to; }).pop();
  const stmt = bankOrder.filter(function (s) { return s.date >= from && s.date <= to; })
    .map(function (s) {
      return { id: s.id, date: fmt(s.date), iso: Utilities.formatDate(s.date, tz, 'yyyy-MM-dd'), direction: s.direction, amount: s.amount, reference: s.reference, narration: s.narration,
        balance: s.balance, status: s.status, decision: s.decision, linked: s.linked, notes: s.notes, repeatOf: repeatIds[s.id] || '', file: s.file, line: s.statementRow,
        payer: s.payer || '', payerName: s.payer ? nameOf(s.payer) : '',
        refOnly: s.refOnly ? { id: s.refOnly.id, label: s.refOnly.label, amount: s.refOnly.amount, date: fmt(s.refOnly.date), name: nameOf(s.refOnly.memberId) } : null,
        suggestion: (s.status === 'PENDING' && !s.match && dir) ? epfSafeCall_(function () { const g = epfCbSuggest_(dir, s); if (g && g.memberId) g.balances = epfSafeCall_(function () { return balanceOf(g.memberId); }, null); return g; }, null) : null,
        links: s.status === 'PENDING' ? epfCbLinkCandidates_(s, entries, pendingPi, used).map(function (c) {
          return { kind: c.kind, id: c.id, sourceId: c.sourceId, date: fmt(c.date), amount: c.amount, reference: c.reference, memberId: c.memberId,
            name: nameOf(c.memberId), category: c.category, refHit: c.refHit, sameAmount: c.sameAmount, samePayer: c.samePayer, days: c.days };
        }) : [],
        match: s.match ? { kind: s.match.kind, id: s.match.id, label: s.match.label, memberId: s.match.memberId, name: nameOf(s.match.memberId), refHit: s.match.refHit, days: s.match.days, date: fmt(s.match.date) } : null };
    });
  stmt.forEach(function (x) {
    if (x.status !== 'PENDING') { x.loanLine = epfMxLineState_(x, entries); x.moveMember = epfSlLineMember_(x, entries); return; }
    const link = (x.links || []).find(function (l) { return l.memberId && (l.refHit || l.samePayer || l.sameAmount); });
    x.member = memberBlock((x.suggestion && x.suggestion.memberId) || x.payer || (x.match && x.match.memberId) || (link && link.memberId) || '');
  });
  // One bank amount recorded in the portal as two or more payments (owner,
  // 20-12-2026: shares + loan EMI as separate payments; neither part equals
  // the bank line, so they showed as "not in bank" with Remove). Find the
  // member's unmatched receipts within 7 days whose total equals the line.
  const partOf = Object.create(null);
  const lineDate = function (x) { return epfCbDate_(x.iso); };
  stmt.forEach(function (x) {
    if (x.status !== 'PENDING' || x.match || x.direction !== 'CREDIT') return;
    if ((x.links || []).some(function (l) { return l.sameAmount; })) return;
    const d = lineDate(x); if (!d) return;
    const lineRef = epfCbDigits_(x.reference) + ' ' + epfCbDigits_(x.narration);
    const who = String((x.member && x.member.id) || x.payer || '').toUpperCase();
    const pool = entries.filter(function (e) {
      if (!(e.move.PNB > 0.005) || inBankEntry(e) || partOf[e.id] || Math.abs(e.date - d) > 7 * 86400000) return false;
      const ref = epfCbDigits_(e.reference);
      return (ref.length >= 6 && lineRef.indexOf(ref) >= 0) || (who && String(e.memberId || '').toUpperCase() === who);
    }).slice(0, 10);
    if (pool.length < 2) return;
    let best = null;
    for (let mask = 1; mask < (1 << pool.length); mask++) {
      const pick = pool.filter(function (e, i) { return mask & (1 << i); });
      if (pick.length < 2) continue;
      const members = pick.map(function (e) { return String(e.memberId || '').toUpperCase(); });
      if (members.some(function (m) { return m !== members[0]; })) continue;
      const total = epfCbRound_(pick.reduce(function (t, e) { return t + e.move.PNB; }, 0));
      if (Math.abs(total - x.amount) < 0.01 && (!best || pick.length < best.length)) best = pick;
    }
    if (!best) return;
    x.parts = best.map(function (e) { return { id: e.id, sourceId: e.sourceId, date: fmt(e.date), amount: epfCbRound_(e.move.PNB), category: epfCbCategory_(e), reference: e.reference }; });
    best.forEach(function (e) {
      partOf[e.id] = { lineId: x.id, date: x.date, amount: x.amount, narration: x.narration, others: x.parts.filter(function (p) { return p.id !== e.id; }) };
      if (!(x.links || []).some(function (l) { return l.id === e.id; })) (x.links = x.links || []).unshift({ kind: 'JOURNAL', id: e.id, sourceId: e.sourceId, date: fmt(e.date), amount: epfCbRound_(e.move.PNB),
        reference: e.reference, memberId: e.memberId, name: nameOf(e.memberId), category: epfCbCategory_(e), refHit: false, sameAmount: false, samePayer: true, days: Math.round(Math.abs(e.date - d) / 86400000), part: true });
      else (x.links || []).forEach(function (l) { if (l.id === e.id) l.part = true; });
    });
  });
  books.PNB.rows.forEach(function (row) {
    const p = partOf[row.journalId];
    if (p) { row.partOf = p; row.canRemove = false; row.twin = null; }
  });
  // Bank reconciliation statement, as on the date of the last statement
  // balance: bank balance, adjusted for items on one side only, must equal
  // the book balance on that same date.
  let brs = null;
  if (lastWithBalance) brs = epfSafeCall_(function () {
    return epfCbReconcile_(statement, pendingRows, entries, tally.PNB, lastWithBalance, proposed, fmt, nameOf);
  }, null);

  step.name = 'reading the loan fund register';
  // Loan disbursement fund against the book balances.
  let fund = [];
  try {
    fund = epfLoanFundBalances_().filter(function (f) { return epfNormalize_(f.account) !== epfNormalize_('Transfer of Loan Account'); }).map(function (f) {
      const key = epfCbAccountFor_(f.account) || (/kcc/i.test(f.account) ? 'KCC' : '');
      const book = key ? books[key].closing : null;
      return { account: f.account, key: key, fund: epfCbRound_(f.amountIn - f.amountOut), book: book, difference: book == null ? null : epfCbRound_(book - (f.amountIn - f.amountOut)) };
    });
  } catch (ignore) {}

  const members = [];
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (id && !members.some(function (m) { return m.id === id; })) members.push({ id: id, name: String(epfReadCell_(row, 'Full Name') || '').trim() });
  });
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  return {
    success: true, from: fmt(from), to: fmt(to), tallyNote: tally.error ? 'Tally balances could not be read: ' + tally.error : 'Opening balances are Tally closing balances at 30-09-2026.',
    accounts: EPF_CB_ACCOUNTS_.map(function (a) { const b = books[a.key]; return { key: a.key, name: a.name, tallyClosing: b.tallyClosing, opening: b.opening, receipts: b.receipts, payments: b.payments, closing: b.closing }; }),
    cash: books.CASH, pnb: books.PNB, kcc: books.KCC, statement: stmt, brs: brs, fund: fund, repeats: repeats,
    counts: { suggested: stmt.filter(function (s) { return s.status === 'PENDING' && !s.match && s.suggestion && s.suggestion.kind && s.suggestion.kind !== 'OWN_ACCOUNT'; }).length, pending: stmt.filter(function (s) { return s.status === 'PENDING'; }).length, matched: stmt.filter(function (s) { return s.status === 'PENDING' && s.match; }).length, cashToReview: books.CASH.rows.filter(function (r) { return !r.confirmed && r.receipt; }).length },
    members: members, expenseHeads: EPF_CB_EXPENSE_HEADS_, inLedgers: EPF_CB_IN_LEDGERS_, outLedgers: epfCbOutLedgers_(), archiveUrl: archiveUrl,
    months: epfSafeCall_(function () { return epfPnbStatementMonths_(tables); }, null),
    resetPayouts: epfSafeCall_(epfPnbResetPayouts_, []), guide: (function () { try { return epfPnbGuideState_(admin); } catch (e) { return { stage: 'ERROR', message: String((e && e.message) || e) }; } })(), pnbLoginUrl: epfSafeCall_(epfPnbLoginUrl_, 'https://ibanking.pnb.bank.in/'), codeStamp: typeof EPF_CODE_STAMP_ === 'string' ? EPF_CODE_STAMP_ : '', resetAt: epfSafeCall_(function () { const d = epfPnbResetAt_(); return d ? fmt(d) : ''; }, ''),
    archiveProblem: archiveProblem, warnings: warnings.concat(tally.error ? ['Tally balances could not be read: ' + tally.error] : [])
  };
}

// Purposes and dues for a member, so the screen can show what a receipt
// will be recorded as before it is posted.
function epfAdminCashBankMemberOptions(token, memberId, dateValue) {
  epfRequireAdmin_(token);
  const id = epfRequired_(memberId, 'Member ID');
  if (!epfGetMemberRecord_(id)) throw new Error('No member was found with Member ID ' + id + '.');
  const date = epfCbDate_(dateValue) || new Date();
  const options = epfSmartPaymentOptions_(id, Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'));
  return { success: true, memberId: id, loans: options.loans.map(function (l) { return { ref: l.ref, label: l.label, emi: l.emi, payoff: l.payoff, principal: l.principal, festival: l.festival, bulk: !!l.bulk, bulkText: l.quote ? l.quote.text : '' }; }),
    fees: options.fees, shares: options.shares, shareFeeDue: epfSafeCall_(function () { return epfShareFeeDueOf_(id); }, 0),
    held: epfSafeCall_(function () { return epfPpList_(id); }, []),
    recent: epfSafeCall_(function () { return epfCbRecentReceipts_(epfCbJournalEntries_(), id, null, 5); }, []) };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function epfAdminCashBankAction(token, input) {
  epfProfileStart_();
  const res = epfAdminCashBankActionInner_(token, input);
  const timing = epfProfileSummary_();
  if (res && typeof res === 'object' && timing) res.timing = timing.text;
  return res;
}

function epfAdminCashBankActionInner_(token, input) {
  const admin = epfRequireAdmin_(token);
  const req = input && typeof input === 'object' ? input : {};
  const action = String(req.action || '').trim().toUpperCase();
  if (action === 'MATCH_CONFIRM') return epfCbConfirmMatches_(token, admin, req);
  if (action === 'BANK_POST') {
    const kind = String(req.kind || '').trim().toUpperCase();
    if (kind === 'MEMBER_LEDGER') return epfCbPostMemberLedger_(admin, req, epfCbFindStatementRow_(admin, req.bankRowId), {});
    if (kind === 'SPLIT_MEMBERS') return epfCbPostSplit_(token, admin, req);
    if (kind === 'LOAN_PAID') return epfCbPostLoanPaid_(admin, req, epfCbFindStatementRow_(admin, req.bankRowId));
    if (kind === 'OWN_ACCOUNT') return epfCbPostOwnAccount_(admin, req, epfCbFindStatementRow_(admin, req.bankRowId));
    if (kind === 'LINK_EXISTING') return epfCbLinkExisting_(token, admin, req);
    return epfCbPostBankRow_(token, admin, req);
  }
  if (action === 'BANK_BULK') return epfCbBulkPost_(token, admin, req);
  if (action === 'BANK_BATCH') return epfCbBatchPost_(token, admin, req);
  if (action === 'CASH_CONFIRM') return epfCbCashConfirm_(admin, req);
  if (action === 'HELD_CASH') return epfPpCashComplete_(admin, req);
  if (action === 'PAYOUT_TO_LOAN') return epfLpPutOnLoan_(admin, req);
  if (action === 'CASH_REMOVE' || action === 'BOOK_REMOVE') return epfCbCashRemove_(token, admin, req);
  if (action === 'CASH_DEPOSIT') return epfCbContra_(admin, req, null);
  if (action === 'FUND_TALLY') return epfCbFundTally_(token, admin, req);
  if (action === 'NEW_ARCHIVE') return epfCbNewArchive_(admin, req);
  if (action === 'BANK_REPEATS') return epfCbSetAsideRepeats_(admin, req);
  if (action === 'RESTORE_PAYOUT') return epfPnbRestorePayout_(admin, req);
  if (action === 'PAYOUT_TO_EXPENSE') return epfMxChangeToExpense_(token, admin, req);
  if (action === 'LOAN_DATE_FIX') return epfPnbLoanDateFix_(admin, req);
  throw new Error('Choose a valid action.');
}

function epfCbFindStatementRow_(admin, id) {
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === String(id || '').trim(); });
  if (!row) throw new Error('The statement line was not found. Reload the screen.');
  if (epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('This statement line is already reconciled. Reload the screen.');
  const copy = epfCbOtherCopyProblem_(tables, row);
  if (copy) throw new Error(copy);
  return { tables: tables, row: row };
}

// For a portal receipt not in the bank: the same member's same amount that IS
// in the bank (a statement line is linked to it) within 62 days, else null.
let EPF_VOID_DUPLICATE_SHIFT_ = null;
function epfCbBankTwin_(admin, entry) {
  const amount = epfCbRound_(entry.move.PNB), member = String(entry.memberId || '').toUpperCase();
  if (!member || !(amount > 0)) return null;
  const base = function (x) { return String(x || '').replace(/-S\d+$/, ''); };
  const linked = Object.create(null);
  epfSafeCall_(function () {
    epfFinanceBankQueueTables_(admin.userId, false).records.forEach(function (r) {
      const st = String(epfReadCell_(r, 'Status') || '').trim().toUpperCase();
      if (st === 'PENDING' || st === 'DUPLICATE' || st === 'RESET') return;
      String(epfReadCell_(r, 'Matched Portal Intimation ID') || '').split(/[,\s]+/).forEach(function (id) { if (id) linked[id] = true; });
    });
  }, null);
  // A payment split across heads has one entry per part: compare whole payments.
  const totals = Object.create(null);
  epfCbJournalEntries_().forEach(function (e) {
    if (String(e.memberId || '').toUpperCase() !== member || !(e.move.PNB > 0)) return;
    const k = base(e.sourceId) || e.id;
    const t = totals[k] = totals[k] || { id: e.id, sourceId: base(e.sourceId), date: e.date, amount: 0, inBank: false };
    t.amount = epfCbRound_(t.amount + e.move.PNB);
    if (linked[e.id] || linked[e.sourceId] || linked[base(e.sourceId)]) t.inBank = true;
  });
  const mine = totals[base(entry.sourceId) || entry.id];
  const want = mine ? mine.amount : amount;
  return Object.keys(totals).map(function (k) { return totals[k]; }).find(function (t) {
    return t.sourceId !== base(entry.sourceId) && t.inBank && Math.abs(t.amount - want) < 0.01 && Math.abs(t.date - entry.date) <= 62 * 86400000;
  }) || null;
}

// The same bank line from another upload (two statement files with
// overlapping dates) that is already recorded or linked: recording this copy
// would put the same money in the books twice. Checked by every recording
// route (single, suggested, ticked suggestions, Quick entry, split, link).
function epfCbOtherCopyProblem_(tables, row) {
  const facts = function (r) { return epfBankLineFacts_(epfReadCell_(r, 'Bank Ledger Name'), epfReadCell_(r, 'Transaction Date'), epfReadCell_(r, 'Statement Debit/Credit'), epfReadCell_(r, 'Amount'), epfReadCell_(r, 'Statement Balance'), epfReadCell_(r, 'Reference'), epfReadCell_(r, 'Narration')); };
  const id = String(epfReadCell_(row, 'Reconciliation ID') || '').trim(), batch = String(epfReadCell_(row, 'Import Batch') || '').trim(), mine = facts(row);
  const other = (tables.records || []).find(function (r) {
    if (String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === id || String(epfReadCell_(r, 'Import Batch') || '').trim() === batch) return false;
    const st = String(epfReadCell_(r, 'Status') || '').trim().toUpperCase();
    // Lines set aside by the PNB reset are no longer bank lines (their entries are reversed).
    return st !== 'PENDING' && st !== 'DUPLICATE' && st !== 'RESET' && epfBankLineSame_(mine, facts(r));
  });
  if (!other) return '';
  const linked = String(epfReadCell_(other, 'Matched Portal Intimation ID') || '').trim();
  // The other copy no longer counts when everything it was recorded as has
  // been reversed (e.g. by the PNB reset): a line is blocked only by live money.
  if (linked && !epfCbLinkedStillLive_(linked)) return '';
  return 'This bank line was uploaded twice and the other copy (' + String(epfReadCell_(other, 'Reconciliation ID') || '') + ', ' + String(epfReadCell_(other, 'Source File') || 'earlier upload') +
    ') is already recorded' + (linked ? ' as ' + linked : '') + '. Recording it again would count the same money twice. Set this copy aside: PNB Statement → "Same bank line uploaded twice" → Preview → Set aside the copies.';
}

// True when at least one of the linked numbers (PI-, RCP-, JRN-, source IDs)
// still has a Journal entry that moves PNB and is not reversed.
function epfCbLinkedStillLive_(linked) {
  const ids = String(linked || '').split(/[,\s;]+/).map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean);
  if (!ids.length) return false;
  const base = function (x) { return String(x || '').toUpperCase().replace(/-(S\d+|M\d+|L|PM\d*)$/, ''); };
  return epfCbJournalEntries_().some(function (e) {
    if (!(Math.abs(e.move.PNB || 0) > 0.005)) return false;
    const keys = [String(e.id || '').toUpperCase(), String(e.sourceId || '').toUpperCase(), base(e.sourceId)];
    return ids.some(function (id) { return keys.indexOf(id) >= 0 || keys.indexOf(base(id)) >= 0; });
  });
}

function epfCbMarkRow_(tables, row, admin, decision, linked, notes, extra) {
  epfFinanceSetBankReconciliationRecord_(tables, row, Object.assign({
    'Status': 'RECONCILED', 'Reviewed By': admin.userId, 'Reviewed At': new Date(),
    'Reconciliation Decision': decision, 'Matched Portal Intimation ID': linked || '', 'Notes': notes || ''
  }, extra || {}));
}

// Links a statement line to money already recorded in the portal (the member
// sent a payment intimation, or the office entered a receipt). Nothing new is
// posted. The chosen entries must add up to the bank amount; an entry already
// linked to another statement line cannot be used again.
function epfCbLinkExisting_(token, admin, req) {
  const found = epfCbFindStatementRow_(admin, req.bankRowId), tables = found.tables;
  // Only receipt / payment / journal numbers count (words, names and dates
  // pasted along with them are ignored), each once.
  const ids = (Array.isArray(req.linkIds) ? req.linkIds : String(req.linkIds || '').split(/[,\s]+/))
    .map(function (x) { return String(x || '').trim().replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''); })
    .filter(function (x, i, a) { return /^[A-Za-z]+[A-Za-z0-9]*-[A-Za-z0-9-]*\d/.test(x) && !/^\d{2}-\d{2}-\d{4}$/.test(x) && a.indexOf(x) === i; }).slice(0, 6);
  if (!ids.length) throw new Error('Choose the portal entry this bank line is, or type its receipt / payment / journal number.');
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  const statement = epfCbStatementRows_(tables);
  const s = statement.find(function (x) { return x.id === String(req.bankRowId).trim(); });
  if (!s) throw new Error('The statement line was not found. Reload the screen.');
  const used = Object.create(null);
  statement.forEach(function (x) { if (x.status !== 'PENDING' && x.linked) x.linked.split(/[,\s]+/).forEach(function (id) { if (id) used[id] = true; }); });
  const entries = epfCbJournalEntries_().filter(function (e) { return e.date >= EPF_CB_BOOK_START_; });
  const pending = epfCbPendingIntimations_();
  const chosen = [];
  ids.forEach(function (raw) {
    const key = raw.toUpperCase();
    // A journal number picks that entry; a receipt / payment number picks every
    // Journal entry made for it (a split payment has one per part: PI-…-S01, -S02).
    const byId = entries.filter(function (x) { return x.id.toUpperCase() === key; });
    const group = (byId.length ? byId : entries.filter(function (x) {
      const src = x.sourceId.toUpperCase();
      return src === key || src.indexOf(key + '-S') === 0;
    })).filter(function (x) { return Math.abs(x.move.PNB) >= 0.005; });
    if (group.length) {
      group.forEach(function (g) {
        if (chosen.some(function (c) { return c.id === g.id; })) return;
        if (used[g.id] || used[g.sourceId]) throw new Error(raw + ' is already linked to another bank statement line.');
        const dirn = g.move.PNB > 0 ? 'CREDIT' : 'DEBIT';
        if (dirn !== s.direction) throw new Error(raw + ' is money ' + (dirn === 'CREDIT' ? 'received' : 'paid') + ', but this bank line is money ' + (s.direction === 'CREDIT' ? 'received' : 'paid') + '.');
        chosen.push({ kind: 'JOURNAL', id: g.id, amount: Math.abs(g.move.PNB), memberId: g.memberId, label: g.sourceId || g.id });
      });
      return;
    }
    const p = pending.find(function (x) { return x.id.toUpperCase() === key; });
    if (p) {
      if (used[p.id]) throw new Error(raw + ' is already linked to another bank statement line.');
      if (s.direction !== 'CREDIT') throw new Error(raw + ' is a member payment, but this bank line is money paid out.');
      chosen.push({ kind: 'INTIMATION', id: p.id, amount: p.amount, memberId: p.memberId, label: p.id });
      return;
    }
    throw new Error(raw + ' was not found among the portal entries that touch the Punjab National Bank account (a cancelled or reversed entry cannot be linked).');
  });
  const total = epfCbRound_(chosen.reduce(function (t, c) { return t + c.amount; }, 0));
  const diff = epfCbRound_(s.amount - total);
  const rest = Array.isArray(req.restLines) ? req.restLines : [];
  if (diff < -0.01) throw new Error('The chosen entries add up to ₹' + total.toLocaleString('en-IN') + ', more than the bank line of ₹' + s.amount.toLocaleString('en-IN') + '. Untick one, or void the payment that was accepted for too much in Payment Verification.');
  if (diff > 0.01 && !rest.length) throw new Error('The chosen entries add up to ₹' + total.toLocaleString('en-IN') + '; the bank line is ₹' + s.amount.toLocaleString('en-IN') + '. Say what the difference of ₹' + diff.toLocaleString('en-IN') + ' is for (shares, loan, fee or a ledger).');
  if (diff <= 0.01 && rest.length) throw new Error('The chosen entries already add up to the bank amount; remove the difference lines.');
  const labels = chosen.map(function (c) { return c.label; }).join(', ');
  const restOpts = { alreadyTotal: total, alreadyIds: chosen.map(function (c) { return c.id; }), alreadyText: labels };
  if (req.preview) {
    if (diff > 0.01) {
      const pv = epfCbPostLines_(token, admin, found, rest, note, true, null, restOpts);
      return Object.assign(pv, { message: 'Link ' + labels + ' (₹' + total.toLocaleString('en-IN') + ', not posted again) and record the difference of ₹' + diff.toLocaleString('en-IN') + '.' });
    }
    return { success: true, preview: true, message: 'Ready to link to ' + labels + '. Nothing new will be posted.' };
  }
  if (diff > 0.01) epfCbPostLines_(token, admin, found, rest, note, true, null, restOpts); // check the difference lines before anything is changed
  chosen.forEach(function (c) {
    if (c.kind !== 'INTIMATION') return;
    const r = epfBpFrom_(s.id, function () { return epfReviewPaymentIntimation(token, c.id, 'VERIFIED', 'Verified against the Punjab National Bank statement line ' + s.id + ' (linked by ' + admin.userId + ').', 'INTIMATION'); });
    if (!r || !r.success) throw new Error('Payment ' + c.id + ' could not be verified: ' + (r && r.message || 'unknown error'));
  });
  if (diff > 0.01) {
    const res = epfCbPostLines_(token, admin, found, rest, note, false, null, restOpts);
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINK', 'Bank Row ID': s.id, 'Journal Entry ID': restOpts.alreadyIds.join(', '), 'Amount': total, 'Note': 'Linked ₹' + total + ' already in the portal; difference ₹' + diff + ' recorded: ' + res.linked });
    return Object.assign(res, { decision: 'POSTED_FROM_BANK', message: 'Linked ' + labels + ' (₹' + total.toLocaleString('en-IN') + ', not posted again) and recorded the difference of ₹' + diff.toLocaleString('en-IN') + '. ' + res.message });
  }
  const linked = chosen.map(function (c) { return c.id; }).join(', ');
  const members = chosen.map(function (c) { return c.memberId; }).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
  const notes = 'Linked to the entry already in the portal: ' + chosen.map(function (c) { return c.label; }).join(', ') + '. Nothing new posted.' + (note ? ' ' + note : '');
  epfCbMarkRow_(tables, s.row, admin, 'MATCHED_BOOK', linked, notes, { 'Member ID': members.join(', ') });
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINK', 'Bank Row ID': s.id, 'Journal Entry ID': linked, 'Amount': s.amount, 'Note': notes });
  try { epfFinanceRefreshBankUploadLog_(tables.archive, [String(epfReadCell_(s.row, 'Import Batch') || '')]); } catch (ignore) {}
  return { success: true, linked: linked, notes: notes, decision: 'MATCHED_BOOK', message: 'Bank line linked to ' + chosen.map(function (c) { return c.label; }).join(', ') + '. Nothing new was posted.' };
}

// Confirms the proposed matches again on the server, so only rows that still
// match exactly are marked. Pending member intimations are verified first.
function epfCbConfirmMatches_(token, admin, req) {
  const ids = (Array.isArray(req.bankRowIds) ? req.bankRowIds : []).map(String).slice(0, 300);
  if (!ids.length) throw new Error('Select at least one matched statement line.');
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const statement = epfCbStatementRows_(tables);
  const used = Object.create(null);
  statement.forEach(function (s) { if (s.status !== 'PENDING' && s.linked) s.linked.split(/[,\s]+/).forEach(function (id) { if (id) used[id] = true; }); });
  const pending = statement.filter(function (s) { return s.status === 'PENDING'; });
  const entries = epfCbJournalEntries_().filter(function (e) { return e.date >= EPF_CB_BOOK_START_; });
  epfCbMatch_(pending, entries, epfCbPendingIntimations_(), used);
  let done = 0, verified = 0;
  const problems = [], doneIds = [];
  pending.forEach(function (s) {
    if (ids.indexOf(s.id) < 0) return;
    if (!s.match) { problems.push(s.id + ': no longer matches'); return; }
    try {
      if (s.match.kind === 'INTIMATION') {
        const r = epfBpFrom_(s.id, function () { return epfReviewPaymentIntimation(token, s.match.id, 'VERIFIED', 'Verified against the Punjab National Bank statement line ' + s.id + ' (same amount and date).', 'INTIMATION'); });
        if (!r || !r.success) throw new Error(r && r.message || 'verification failed');
        verified++;
      }
      epfCbMarkRow_(tables, s.row, admin, 'MATCHED_BOOK', s.match.id, 'Matched to portal ' + (s.match.kind === 'INTIMATION' ? 'payment ' : 'entry ') + s.match.id + '. Nothing new posted.', { 'Member ID': s.match.memberId || '' });
      done++; doneIds.push(s.id);
    } catch (error) { problems.push(s.id + ': ' + (error && error.message || error)); }
  });
  try { epfFinanceRefreshBankUploadLog_(tables.archive, Array.from(new Set(pending.map(function (s) { return String(epfReadCell_(s.row, 'Import Batch') || ''); })))); } catch (ignore) {}
  return { success: done > 0, doneIds: doneIds, problems: problems, message: done + ' statement line(s) reconciled' + (verified ? ', ' + verified + ' member payment(s) verified' : '') + '.' + (problems.length ? ' Not done: ' + problems.join('; ') : '') };
}

// Posts a statement line that has no portal entry.
// Records one member's share of a bank line through payment intimations
// (verified at once), so loan EMIs, shares and fees follow the usual rules.
// The same member's money with the same bank reference is already in the
// books: recording it again from the bank line would count it twice.
function epfCbAlreadyRecorded_(memberId, ref) {
  const digits = epfCbDigits_(ref);
  if (digits.length < 6 || !memberId) return null;
  return epfCbJournalEntries_().find(function (e) {
    return e.move.PNB > 0.005 && String(e.memberId || '').toUpperCase() === String(memberId).toUpperCase() && epfCbDigits_(e.reference) === digits;
  }) || null;
}

// Loan payments must go in date order. Checked before anything is created, so
// a bank line dated before a later verified loan entry stops cleanly with the
// reason and what to do, instead of leaving an unverified payment behind.
function epfCbLoanOrderProblem_(memberId, plan, iso) {
  const date = epfCbDate_(iso);
  if (!date) return '';
  const refs = (plan && plan.parts || []).map(function (p) { return String(p.loanRef || '').trim(); }).filter(Boolean);
  if (!refs.length) return '';
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return Utilities.formatDate(d, tz, 'dd-MM-yyyy'); };
  const rows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records;
  const problems = [];
  refs.filter(function (r, i, a) { return a.indexOf(r) === i; }).forEach(function (loanRef) {
    const later = rows.filter(function (row) {
      if (String(epfReadCell_(row, 'Loan Account ID') || '').trim() !== loanRef) return false;
      if (String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase() !== String(memberId).toUpperCase()) return false;
      const st = epfNormalize_(epfReadCell_(row, 'Verification Status'));
      const d = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
      return (!st || st === 'verified') && d && d > date;
    });
    if (!later.length) return;
    problems.push('loan ' + loanRef + ' already has ' + later.length + ' verified entr' + (later.length === 1 ? 'y' : 'ies') + ' after ' + fmt(date) + ': ' +
      later.slice(0, 3).map(function (row) {
        const pi = (String(epfReadCell_(row, 'Remarks') || '').match(/Payment Intimation: (\S+?)(?:\s|\||$)/) || [])[1];
        return fmt(epfCbDate_(epfReadCell_(row, 'Transaction Date'))) + ' ' + (epfReadCell_(row, 'Transaction Type') || 'entry') + ' ₹' + (Number(epfReadCell_(row, 'Total Amount')) || 0).toLocaleString('en-IN') + (pi ? ' (' + pi + ')' : '');
      }).join('; '));
  });
  if (!problems.length) return '';
  return 'Nothing was recorded: ' + problems.join('; ') + '. A loan payment cannot be put in before later loan entries. What to do: ' +
    '(1) if a later payment is this same money submitted again by the member with another date, remove it in Payment Verification (the bank record is final), then record this line; ' +
    '(2) if the later payments are real, ask the Society how this older money should be placed (for example record it as a part payment on the date it is applied, or keep it in Suspense until decided).';
}

function epfCbPortalReceipt_(token, bankRowId, memberId, plan, iso, ref, note, label, skipTwinCheck) {
  const twin = skipTwinCheck ? null : epfCbAlreadyRecorded_(memberId, ref);
  if (twin) throw new Error('This money is already in the portal for ' + memberId + ' with the same bank reference (' + (twin.sourceId || twin.id) + '). Use "Already in the portal – link…" on this bank line instead of recording it again.');
  const orderProblem = epfCbLoanOrderProblem_(memberId, plan, iso);
  if (orderProblem) throw new Error(orderProblem);
  const created = [];
  plan.parts.forEach(function (part, index) {
    const piId = epfNewId_('PI');
    const payload = {
      paymentIntent: 'Already paid — submit payment details', paymentDate: iso, amount: part.amount, paymentMode: 'Bank transfer',
      reference: ref, numberOfShares: part.numberOfShares || '', loanApplicationId: part.applicationId || '',
      loanAccountId: part.loanRef || '', emiMonths: part.emiMonths || []
    };
    const result = epfSubmitPaymentIntimation_({ memberId: memberId }, payload, part.paymentType, {
      intimationId: piId, memberNote: 'Recorded by the office from the Punjab National Bank statement line ' + bankRowId + (label ? ' (' + label + ')' : '') + (plan.parts.length > 1 ? ' (part ' + (index + 1) + ' of ' + plan.parts.length + ')' : '') + (note ? ' · ' + note : ''),
      uploadReference: String(bankRowId), accountNumber: part.account || ''
    });
    if (!result || !result.success) throw new Error(result && result.message || 'The payment could not be recorded.');
    const id = result.recordId || piId;
    const verifiedResult = epfBpFrom_(bankRowId, function () { return epfReviewPaymentIntimation(token, id, 'VERIFIED', 'Received in the Punjab National Bank statement (line ' + bankRowId + ').', 'INTIMATION'); });
    if (!verifiedResult || !verifiedResult.success) {
      // Do not leave an unverified payment behind: withdraw it (kept in history
      // as REJECTED) and say why, so the bank line can be recorded correctly.
      const why = verifiedResult && verifiedResult.message || 'unknown error';
      const undo = epfSafeCall_(function () { return epfReviewPaymentIntimation(token, id, 'REJECTED', 'Withdrawn automatically: it could not be verified when recording PNB statement line ' + bankRowId + '. ' + String(why).slice(0, 300), 'INTIMATION'); }, null);
      throw new Error('Not recorded: ' + why + (undo && undo.success ? ' (The payment ' + id + ' that was started has been withdrawn; nothing is left to clean up.)' : ' Payment ' + id + ' was left unverified: reject it in Payment Verification.'));
    }
    created.push(id);
  });
  return created;
}

function epfCbPostBankRow_(token, admin, req) {
  const found = epfCbFindStatementRow_(admin, req.bankRowId);
  const row = found.row, tables = found.tables;
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const direction = epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit' ? 'DEBIT' : 'CREDIT';
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(epfReadCell_(row, 'Narration') || '').trim().slice(0, 60) || String(req.bankRowId);
  const kind = String(req.kind || '').trim().toUpperCase();
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  if (!(amount > 0) || !date) throw new Error('The statement line has no valid amount or date.');

  if (kind === 'MEMBER_RECEIPT') {
    if (direction !== 'CREDIT') throw new Error('A member receipt must be money received into the bank (credit).');
    const memberId = epfRequired_(req.memberId, 'Member');
    const member = epfGetMemberRecord_(memberId);
    if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
    const iso = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
    const options = epfSmartPaymentOptions_(memberId, iso);
    const plan = epfCbSplitLeftover_(epfSmartPaymentPlan_(options, { amount: amount, primary: req.primary || {}, secondary: req.secondary || null }));
    if (plan.parts.some(function (p) { return p.purpose === 'OFFICE'; })) throw new Error('Choose a purpose for the whole amount.');
    if (req.preview) return { success: true, preview: true, parts: plan.parts.map(function (p) { return { amount: p.amount, text: p.text, paymentType: p.paymentType }; }) };
    const created = epfCbPortalReceipt_(token, req.bankRowId, memberId, plan, iso, ref, note, '');
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', created.join(', '), plan.parts.map(function (p) { return p.text; }).join(' + '), { 'Member ID': memberId, 'Receipt / Payment': 'Receipt' });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_MEMBER_RECEIPT', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberId, 'Note': note, 'Result Intimation IDs': created.join(', ') });
    return { success: true, message: 'Recorded and verified: ' + created.join(', ') + '.' };
  }

  if (kind === 'CASH_DEPOSIT' || kind === 'CASH_WITHDRAWAL') {
    if ((kind === 'CASH_DEPOSIT') !== (direction === 'CREDIT')) throw new Error(kind === 'CASH_DEPOSIT' ? 'Cash deposited is money received into the bank (credit).' : 'Cash withdrawn is money paid out of the bank (debit).');
    return epfCbContra_(admin, { date: date, amount: amount, reference: ref, direction: kind === 'CASH_DEPOSIT' ? 'TO_BANK' : 'TO_CASH', note: note }, { tables: tables, row: row, id: req.bankRowId });
  }

  // Bank-only items: one journal entry.
  let lines, label, sourceType, paidTo = '';
  if (kind === 'EXPENSE') {
    if (direction !== 'DEBIT') throw new Error('An expense is money paid out of the bank (debit).');
    const head = epfRequired_(req.expenseHead, 'Expense head');
    if (EPF_CB_EXPENSE_HEADS_.indexOf(head) < 0) throw new Error('Choose an expense head from the list.');
    lines = [{ accountName: head, debit: amount, credit: 0 }, { accountName: 'Bank', debit: 0, credit: amount }];
    paidTo = epfMxPaidTo_(req.paidTo);
    label = head + (paidTo ? ' · ' + paidTo : ''); sourceType = 'CASHBANK_EXPENSE';
  } else if (kind === 'BANK_INTEREST') {
    if (direction !== 'CREDIT') throw new Error('Interest from the bank is money received (credit).');
    lines = [{ accountName: 'Bank', debit: amount, credit: 0 }, { accountName: 'Interest on Bank Deposits', debit: 0, credit: amount }];
    label = 'Interest on Bank Deposits'; sourceType = 'CASHBANK_RECEIPT';
  } else if (kind === 'TEST_PAYMENT') {
    // A trial of the Society's QR or UPI app (owner, 26-12-2026). The money is in
    // the bank, so it stays in the books, but on no member's loan or shares.
    if (direction !== 'CREDIT' || amount > EPF_CB_TEST_MAX_) throw new Error('Only money received of up to ₹' + EPF_CB_TEST_MAX_ + ' can be set aside as a test payment. For another amount choose “Other / not known yet (hold in Suspense)”.');
    lines = [{ accountName: 'Bank', debit: amount, credit: 0 }, { accountName: 'Suspense Account', debit: 0, credit: amount }];
    label = 'Test payment (Suspense Account)'; sourceType = 'CASHBANK_RECEIPT';
  } else if (kind === 'SUSPENSE') {
    if (note.length < 10) throw new Error('Explain in at least 10 characters what this amount is, so it can be cleared from Suspense later.');
    lines = direction === 'CREDIT'
      ? [{ accountName: 'Bank', debit: amount, credit: 0 }, { accountName: 'Suspense Account', debit: 0, credit: amount }]
      : [{ accountName: 'Suspense Account', debit: amount, credit: 0 }, { accountName: 'Bank', debit: 0, credit: amount }];
    label = 'Suspense Account'; sourceType = direction === 'CREDIT' ? 'CASHBANK_RECEIPT' : 'CASHBANK_PAYMENT';
  } else {
    throw new Error('Choose what this statement line is.');
  }
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const journalId = epfJournalPost_({ sourceType: sourceType, sourceId: 'BANKROW-' + req.bankRowId, date: date, description: label + ' · PNB statement' + (note ? ' · ' + note : ''),
      paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId,
      lines: lines.map(function (l) { return Object.assign({ description: label }, l); }) }, true);
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', journalId, label + (note ? ' · ' + note : ''), { 'Receipt / Payment': direction === 'CREDIT' ? 'Receipt' : 'Payment', 'Counterparty Ledger Name': label });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_' + kind, 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': label, 'Note': note, 'Result Journal ID': journalId });
    return { success: true, message: label + ' posted (' + journalId + ').', journalId: journalId };
  } finally { lock.releaseLock(); }
}

// Contra entry between Cash in Hand and PNB.
function epfCbContra_(admin, req, bank) {
  const amount = epfCbRound_(req.amount);
  const date = req.date instanceof Date ? req.date : epfCbDate_(req.date);
  if (!(amount > 0)) throw new Error('Enter the amount.');
  if (!date || date < EPF_CB_BOOK_START_) throw new Error('Enter a date on or after 01-10-2026.');
  const toBank = String(req.direction || 'TO_BANK').toUpperCase() !== 'TO_CASH';
  const reference = epfRequired_(req.reference, 'Deposit slip / reference');
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const sourceId = bank ? 'BANKROW-' + bank.id : epfNewId_('CDP');
    const journalId = epfJournalPost_({ sourceType: toBank ? 'CASHBANK_CASH_DEPOSIT' : 'CASHBANK_CASH_WITHDRAWAL', sourceId: sourceId, date: date,
      description: toBank ? 'Cash deposited into Punjab National Bank' : 'Cash withdrawn from Punjab National Bank', paymentMode: 'Cash', reference: reference, preparedBy: admin.userId,
      lines: toBank
        ? [{ accountName: 'Bank', debit: amount, credit: 0, description: 'Cash deposited' }, { accountName: 'Cash in Hand', debit: 0, credit: amount, description: 'Cash deposited into PNB' }]
        : [{ accountName: 'Cash in Hand', debit: amount, credit: 0, description: 'Cash withdrawn from PNB' }, { accountName: 'Bank', debit: 0, credit: amount, description: 'Cash withdrawn' }] }, true);
    if (bank) epfCbMarkRow_(bank.tables, bank.row, admin, 'POSTED_FROM_BANK', journalId, toBank ? 'Cash deposited into PNB' : 'Cash withdrawn from PNB', { 'Receipt / Payment': toBank ? 'Receipt' : 'Payment', 'Counterparty Ledger Name': 'Cash in Hand' });
    epfCbWriteLog_(admin.userId, { 'Action': toBank ? 'CASH_DEPOSIT' : 'CASH_WITHDRAWAL', 'Bank Row ID': bank ? bank.id : '', 'Account': 'Cash in Hand', 'Amount': amount, 'Note': String(req.note || ''), 'Result Journal ID': journalId });
    return { success: true, message: (toBank ? 'Cash deposit' : 'Cash withdrawal') + ' of ₹' + amount.toLocaleString('en-IN') + ' recorded (' + journalId + ').' };
  } finally { lock.releaseLock(); }
}

function epfCbCashConfirm_(admin, req) {
  const journalId = epfRequired_(req.journalId, 'Journal entry');
  const from = epfLimit_(epfRequired_(req.receivedFrom, 'Received from whom'), 120, 'Received from');
  const entry = epfCbJournalEntries_().find(function (e) { return e.id === journalId; });
  if (!entry || !entry.move.CASH) throw new Error('This cash entry was not found. Reload the screen.');
  epfCbWriteLog_(admin.userId, { 'Action': 'CASH_CONFIRM', 'Journal Entry ID': journalId, 'Account': 'Cash in Hand', 'Amount': epfCbRound_(entry.move.CASH), 'Received From / Paid To': from, 'Note': epfLimit_(req.note, 300, 'Note') });
  return { success: true, message: 'Cash entry confirmed as received from ' + from + '.' };
}

// Removes a cash entry from the accounts: a member payment is voided through
// the normal route; other entries are reversed with a mirror journal.
function epfCbCashRemove_(token, admin, req) {
  const journalId = epfRequired_(req.journalId, 'Journal entry');
  const reason = epfLimit_(epfRequired_(req.reason, 'Reason'), 500, 'Reason');
  if (reason.length < 10) throw new Error('Enter at least 10 characters explaining why this entry is removed.');
  const entry = epfCbJournalEntries_().find(function (e) { return e.id === journalId; });
  if (!entry || !(entry.move.CASH || entry.move.PNB)) throw new Error('This entry was not found or is already removed. Reload the screen.');
  epfLsRequireNotMoved_([entry.id, entry.sourceId]);
  const accountName = entry.move.CASH ? 'Cash in Hand' : 'Punjab National Bank';
  const where = entry.move.CASH ? 'the cash book' : 'the bank book (not in the PNB statement)';
  if (entry.sourceType === 'ADMIN_RECEIPT') {
    const rr = epfVoidStandaloneReceipt(token, entry.sourceId, 'Removed from ' + where + ': ' + reason);
    if (!rr || !rr.success) throw new Error(rr && rr.message || 'The receipt could not be removed.');
    epfCbWriteLog_(admin.userId, { 'Action': 'BOOK_REMOVE', 'Journal Entry ID': journalId, 'Account': accountName, 'Amount': epfCbRound_(entry.move.CASH || entry.move.PNB), 'Note': reason });
    return { success: true, message: rr.message || 'Receipt ' + entry.sourceId + ' removed.' };
  }
  if (entry.sourceType === 'PAYMENT_INTIMATION') {
    const piId = entry.sourceId.replace(/-S\d+$/, '');
    // Same member, same amount, already in the bank under another payment:
    // this one is the duplicate, so it may be taken out from between later
    // loan entries (their balances are moved up; see epfVoidVerifiedPaymentRecord).
    const twin = entry.move.PNB > 0 ? epfCbBankTwin_(admin, entry) : null;
    let r;
    EPF_VOID_DUPLICATE_SHIFT_ = twin ? piId : null;
    try { r = epfVoidVerifiedPaymentRecord(token, piId, 'INTIMATION', 'Removed from ' + where + ': ' + reason + (twin ? ' (same money is in the bank as ' + (twin.sourceId || twin.id) + ')' : '')); }
    finally { EPF_VOID_DUPLICATE_SHIFT_ = null; }
    if (!r || !r.success) throw new Error(r && r.message || 'The payment could not be voided.');
    epfCbWriteLog_(admin.userId, { 'Action': entry.move.CASH ? 'CASH_REMOVE' : 'BOOK_REMOVE', 'Journal Entry ID': journalId, 'Account': accountName, 'Amount': epfCbRound_(entry.move.CASH || entry.move.PNB), 'Note': reason, 'Result Journal ID': r.reversalJournalId || '', 'Result Intimation IDs': piId });
    return { success: true, message: 'Payment ' + piId + ' voided and its entries reversed.' + (r.message ? ' ' + r.message : '') };
  }
  if (!/^LOAN_FUND_|^CASHBANK_/i.test(entry.sourceType) && EPF_MX_FIXING_ !== journalId) throw new Error('This entry comes from ' + entry.sourceType + '. Remove it from its own screen.');
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const journal = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true);
    const rows = journal.records.filter(function (r) { return String(epfReadCell_(r, 'Journal Entry ID') || '').trim() === journalId; });
    if (rows.some(function (r) { return String(epfReadCell_(r, 'Reversal Entry ID') || '').trim(); })) throw new Error('This entry is already reversed.');
    epfPpBeforeRemove_(journalId);
    epfLpBeforeRemove_(journalId);
    const reversalId = epfJournalPost_({ sourceType: 'CASHBANK_REVERSAL', sourceId: journalId, date: entry.date, description: 'Removed from ' + where + ' · ' + reason, preparedBy: admin.userId,
      lines: rows.map(function (r) { return { accountName: String(epfReadCell_(r, 'Account Name') || '').trim(), debit: Number(epfReadCell_(r, 'Credit')) || 0, credit: Number(epfReadCell_(r, 'Debit')) || 0, description: 'Reversal of ' + journalId }; }) }, true);
    rows.forEach(function (r) { epfSetRecordFields_(journal, r, { 'Reversal Entry ID': reversalId }); });
    // Part payments kept / completed (PartPayment.js).
    epfPpAfterRemove_(journalId, reversalId);
    // A loan payout taken back off the member's portal loan (LoanPayoutPlan.js).
    epfLpAfterRemove_(journalId, reversalId);
    // Share register and loan ledger rows written with this entry (their
    // Receipt Number is the journal ID) stop counting too (20-12-2026: they
    // stayed counted after a remove before).
    [EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER].forEach(function (sheetName) {
      epfSafeCall_(function () {
        const t = epfReadTable_(sheetName, false);
        t.records.filter(function (r) { return String(epfReadCell_(r, 'Receipt Number') || '').trim() === journalId; }).forEach(function (r) {
          epfSetRecordFields_(t, r, { 'Verification Status': 'REVERSED', 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' · Reversed by ' + reversalId + ': ' + reason });
        });
      }, null);
    });
    if (/^LOAN_FUND_/i.test(entry.sourceType)) {
      // Take the same amount out of the loan fund register (memo, no journal).
      const fund = epfEnsureLoanFundRegister_();
      const source = fund.records.find(function (r) { return String(epfReadCell_(r, 'Fund Entry ID') || '').trim() === entry.sourceId; });
      if (source) {
        const amountIn = Number(epfReadCell_(source, 'Amount In')) || 0, amountOut = Number(epfReadCell_(source, 'Amount Out')) || 0;
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': epfNewId_('FND'), 'Entry Date': new Date(), 'Fund Account': epfReadCell_(source, 'Fund Account'),
          'Entry Type': 'Reversal', 'Amount In': amountOut, 'Amount Out': amountIn, 'Receipt / Transfer Reference': 'REVERSAL-' + entry.sourceId,
          'Particulars': 'Reversal of ' + entry.sourceId + ' removed from the cash book', 'Recorded By': admin.userId, 'Remarks': reason, 'Accounting Status': 'POSTED', 'Accounting Reference': reversalId });
      }
    }
    epfCbWriteLog_(admin.userId, { 'Action': entry.move.CASH ? 'CASH_REMOVE' : 'BOOK_REMOVE', 'Journal Entry ID': journalId, 'Account': accountName, 'Amount': epfCbRound_(entry.move.CASH || entry.move.PNB), 'Note': reason, 'Result Journal ID': reversalId });
    return { success: true, message: 'Entry ' + journalId + ' reversed (' + reversalId + ').' };
  } finally { lock.releaseLock(); }
}

// Sets the loan disbursement fund for an account equal to its book balance.
// The register is a memo of money set aside for loans, so this adds a register
// line only; no journal entry is posted and no bank balance changes.
function epfCbFundTally_(token, admin, req) {
  const account = epfRequired_(req.account, 'Fund account');
  const reason = epfLimit_(epfRequired_(req.reason, 'Reason'), 500, 'Reason');
  if (reason.length < 10) throw new Error('Enter at least 10 characters for the reason.');
  const book = epfAdminCashBankBook(token, '', '');
  const line = book.fund.find(function (f) { return epfNormalize_(f.account) === epfNormalize_(account); });
  if (!line || line.book == null) throw new Error('No book balance is available for ' + account + '.');
  const diff = epfCbRound_(line.book - line.fund);
  if (Math.abs(diff) < 0.01) return { success: true, message: account + ' fund already equals the book balance.' };
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    epfEnsureLoanFundRegister_();
    const id = epfNewId_('FND');
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_FUND_REGISTER, { 'Fund Entry ID': id, 'Entry Date': new Date(), 'Fund Account': line.account,
      'Entry Type': 'Tally to Book Balance', 'Amount In': diff > 0 ? diff : 0, 'Amount Out': diff < 0 ? -diff : 0, 'Receipt / Transfer Reference': 'TALLY-' + id,
      'Particulars': 'Fund set equal to the ' + line.account + ' book balance of ₹' + line.book.toLocaleString('en-IN'), 'Recorded By': admin.userId, 'Remarks': reason,
      'Accounting Status': 'MEMO', 'Accounting Reference': 'No journal: memo of funds available for loans' });
    epfCbWriteLog_(admin.userId, { 'Action': 'FUND_TALLY', 'Account': line.account, 'Amount': diff, 'Note': reason });
  } finally { lock.releaseLock(); }
  return { success: true, message: line.account + ' loan fund adjusted by ₹' + diff.toLocaleString('en-IN') + ' to equal the book balance.' };
}

// Starts a new bank statement archive when the one in Settings cannot be
// opened by the portal account. Only allowed while the old one really fails
// to open; its ID is kept in the Settings description and the review log.
function epfCbNewArchive_(admin, req) {
  const reason = String(req.reason || '').trim();
  if (reason.length < 10) throw new Error('Give a reason of at least 10 characters.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let oldId = '';
  try {
    const setting = epfSettingRecord_([EPF_FINANCE_BANK_ARCHIVE_SETTING_]);
    oldId = String(setting && setting.value || '').trim();
    if (oldId) {
      let opens = false;
      try { epfOpenById_(oldId).getName(); opens = true; } catch (ignore) {}
      if (opens) throw new Error('The present archive opens normally, so a new one is not needed. Reload the screen.');
      epfSetRecordFields_(setting.table, setting.record, { 'Setting Value': '', 'Description': 'Previous archive ' + oldId + ' could not be opened by the portal account; replaced on ' +
        Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MM-yyyy') + ' by ' + admin.userId + '. Reason: ' + reason.slice(0, 200), 'Last Updated By': admin.userId, 'Last Updated Date': new Date() });
    }
  } finally { lock.releaseLock(); }
  const info = epfFinanceGetOrCreateBankArchive_(admin.userId);
  epfCbWriteLog_(admin.userId, { 'Action': 'NEW_BANK_ARCHIVE', 'Account': 'Punjab National Bank', 'Note': 'Old archive ' + (oldId || '(none)') + ' → new ' + info.id + '. ' + reason.slice(0, 200) });
  return { success: true, message: 'A new bank statement archive was created (' + info.name + '). Upload the PNB statement again; lines already recorded in the portal will match their entries.' };
}

// Run from the Apps Script editor: shows, in the Execution log, which
// spreadsheets the portal account can and cannot open.
function epfCheckSpreadsheetAccess() {
  const me = epfSafeCall_(function () { return Session.getEffectiveUser().getEmail(); }, '') || '(unknown)';
  Logger.log('Portal runs as: ' + me);
  const check = function (label, id) {
    id = String(id || '').trim();
    if (!id) { Logger.log(label + ': no ID set'); return; }
    try {
      const ss = epfOpenById_(id);
      let owner = '';
      try { owner = DriveApp.getFileById(id).getOwner().getEmail(); } catch (ignore) {}
      Logger.log(label + ': OK · "' + ss.getName() + '"' + (owner ? ' · owner ' + owner : '') + ' · ' + id);
    } catch (error) {
      Logger.log(label + ': CANNOT OPEN · ' + id + ' · ' + (error && error.message || error));
    }
  };
  try { Logger.log('Master Database: OK · "' + epfGetSpreadsheet_().getName() + '"'); } catch (error) {
    Logger.log('Master Database: CANNOT OPEN · ' + (error && error.message || error));
  }
  check('Tally bridge (Config.js)', APP_CONFIG.TALLY_BRIDGE_SPREADSHEET_ID);
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, true).records.forEach(function (row) {
      const name = String(epfReadCell_(row, 'Setting Name') || '').trim();
      const value = String(epfReadCell_(row, 'Setting Value') || '').trim();
      if (/SPREADSHEET_ID$|_SHEET_ID$/i.test(name) && value) check('Setting ' + name, value);
    });
  } catch (error) { Logger.log('Settings sheet: ' + (error && error.message || error)); }
}

// Payment Verification asks: are these member payments in the PNB statement?
// The bank record is final (owner, 20-12-2026). A payment is "in the bank"
// when a statement line is already linked to it, or when a money-in line has
// the same reference digits; otherwise a same-amount line within 5 days of
// its date is reported as "possible".
function epfAdminPaymentBankCheck(token, ids) {
  try {
    const admin = epfRequireAdmin_(token);
    const want = (Array.isArray(ids) ? ids : [ids]).map(function (x) { return String(x || '').trim(); }).filter(Boolean).slice(0, 10);
    const tables = epfFinanceBankQueueTables_(admin.userId, false);
    const statement = epfCbStatementRows_(tables).filter(function (s) { return s.direction === 'CREDIT'; });
    if (!statement.length) return { success: true, noStatement: true, results: {} };
    const last = statement.reduce(function (m, s) { return s.date && (!m || s.date > m) ? s.date : m; }, null);
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
    const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
    const pis = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
    const digits = function (v) { return String(v || '').replace(/\D/g, ''); };
    const results = {};
    want.forEach(function (id) {
      const pi = pis.find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === id; });
      if (!pi) { results[id] = { found: false }; return; }
      const amount = Number(epfReadCell_(pi, 'Total Amount')) || 0, date = epfCbDate_(epfReadCell_(pi, 'Payment Date'));
      const ref = digits(epfReadCell_(pi, 'UPI Transaction ID / UTR'));
      const line = function (s) { return fmt(s.date) + ' · ₹' + Number(s.amount).toLocaleString('en-IN') + ' · ' + String(s.narration || '').slice(0, 70); };
      const linked = statement.find(function (s) { return s.linked && s.linked.split(/[,\s]+/).some(function (x) { return x === id || x.replace(/-S\d+$/, '') === id; }); });
      const byRef = ref.length >= 6 ? statement.find(function (s) { return (digits(s.reference) + ' ' + digits(s.narration)).indexOf(ref) >= 0; }) : null;
      const near = date ? statement.find(function (s) { return Math.abs(s.amount - amount) < 0.01 && Math.abs(s.date - date) <= 5 * 86400000; }) : null;
      const hit = linked || byRef;
      results[id] = { found: true, amount: amount, date: fmt(date), reference: String(epfReadCell_(pi, 'UPI Transaction ID / UTR') || ''),
        status: String(epfReadCell_(pi, 'Verification Status') || ''), inBank: !!hit, how: linked ? 'linked to statement line' : byRef ? 'same reference in the statement' : '',
        line: hit ? line(hit) : '', possible: !hit && near ? line(near) : '', afterStatement: !!(date && last && date > last), statementTo: fmt(last) };
    });
    return { success: true, results: results };
  } catch (error) { return { success: false, message: error.message || 'The bank statement could not be checked.' }; }
}
