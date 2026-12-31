/**
 * The bank statement is the record (owner, 26-12-2026: "Ignore the Payment
 * intimation and run based on the bank statements", "after reconciliation the
 * bank statement record only final", "Dont put too much glitches for record").
 *
 * - BANK_AUTO (epfSfRun_): one press records every open statement line. The
 *   portal decides where each one goes and never stops to ask. What it cannot
 *   place goes to the Suspense Account and is marked "to look at later".
 * - A member's payment intimation counts only until its date is reconciled. It
 *   says what a line was paid for; it never stops a line. Same member, same
 *   amount, twice a day = two lines = two payments.
 * - An intimation that no line shows once its date is reconciled falls away
 *   (epfSfSweep_) and the member is told.
 * - What stands on the statement is final: such an entry is not voided or
 *   removed (epfSfRequireNotFinal_). Only its purpose can be changed, by
 *   Admin-2, with a second person's approval (epfSfPurposeOnlyAdmin2_).
 * The one safeguard kept: nothing is recorded twice against one line.
 */
const EPF_SF_LATER_ = 'TO LOOK AT: ';
const EPF_SF_RECORDED_ = 'RECORDED_FROM_BANK';
const EPF_SF_MISSING_ = 'NOT_RECEIVED_IN_BANK';
const EPF_SF_DAYS_ = 7;          // an intimation without its reference on the line
const EPF_SF_PER_CALL_ = 6;
const EPF_SF_MISSING_PER_CALL_ = 20;

/* ---------- payments dated before later loan entries ---------- */

// The loan already has a later verified entry or a later balance date.
function epfSfBackDated_(memberId, loan, realDate) {
  const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  const asOf = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  if (asOf && asOf.getTime() > realDate.getTime()) return true;
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.some(function (row) {
    if (String(epfReadCell_(row, 'Loan Account ID') || '').trim() !== account || !epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return false;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status')), date = epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'));
    return (!status || status === 'verified') && date && date.getTime() > realDate.getTime();
  });
}

// Recording from a statement line: such a payment is put after the loan's
// latest entry as a part payment (the owner's rule of 21-12-2026 for top-ups,
// now for every later entry). Called by epfLoanPaymentAllocation_.
function epfSfPlace_(memberId, loan, details, paymentDate) {
  if (!EPF_BP_LINE_ || details.reviewAfterTopUpBy || details.alreadyPlaced) return;
  if (details.reviewAllocationMode && details.reviewAllocationMode !== 'LOAN_BALANCE') return;
  if (Number(details.reviewExtraInterest) > 0 || !epfSfBackDated_(memberId, loan, paymentDate)) return;
  details.reviewAfterTopUpBy = 'the bank statement';
  if (epfIsFestivalLoan_(loan)) return;
  details.paymentType = 'Part Payment of Loan'; details.emiMonth = ''; details.emiMonths = [];
}

// The same for a plan worked out from a bank line, so that no EMI month is asked.
function epfSfPlacePlan_(memberId, plan, iso) {
  const date = epfCbDate_(iso), loans = epfSafeCall_(function () { return epfGetMemberLoans_(memberId); }, []) || [];
  (plan && plan.parts || []).forEach(function (p) {
    const loan = p.loanRef && loans.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.loanRef); });
    if (!loan || !date || epfIsFestivalLoan_(loan) || !epfSfBackDated_(memberId, loan, date)) return;
    p.paymentType = 'Part Payment of Loan'; p.emiMonths = [];
    p.text = 'Part payment of ' + p.loanRef + ' (paid before later entries of the loan, so it reduces the principal)';
  });
  return plan;
}

/* ---------- one press: every open line ---------- */

// Payments members sent that a statement line may still explain.
function epfSfHints_() {
  const by = epfPvAllocations_(), out = [];
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (['pending', 'correctionrequested', epfNormalize_(EPF_SF_MISSING_)].indexOf(status) < 0 || epfNormalize_(epfReadCell_(row, 'Payment Mode')) === 'cash') return;
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim(), mine = epfPnAllocations_(row, by[id]);
    out.push({ id: id, row: row, status: status, memberId: String(epfReadCell_(row, 'Member ID') || '').trim(), date: epfCbDate_(epfReadCell_(row, 'Payment Date')),
      amount: epfCbRound_(Number(epfReadCell_(row, 'Total Amount')) || 0), ref: epfCbDigits_(epfReadCell_(row, 'UPI Transaction ID / UTR')),
      parts: mine.map(function (a) {
        return { kind: epfPvKind_(a), amount: epfCbRound_(Number(epfReadCell_(a, 'Component Amount')) || 0), loan: String(epfReadCell_(a, 'Loan Account ID') || '').trim(), application: String(epfReadCell_(a, 'Loan Application ID') || '').trim() };
      }) });
  });
  return out;
}

function epfSfRefHit_(ref, s) { return ref.length >= 8 && (epfCbDigits_(s.reference).indexOf(ref) >= 0 || epfCbDigits_(s.narration).indexOf(ref) >= 0); }
function epfSfSame_(a, b) { return !!a && String(a).toUpperCase() === String(b || '').toUpperCase(); }

// The member's message about this very line: same bank reference, else the
// payer's own amount within a week when its reference is on no other line.
function epfSfHintFor_(s, hints, lines) {
  if (s.direction !== 'CREDIT') return null;
  const byRef = hints.filter(function (h) { return epfSfRefHit_(h.ref, s); });
  const best = byRef.find(function (h) { return Math.abs(h.amount - s.amount) < 0.01; }) || byRef[0];
  if (best) return best;
  return hints.filter(function (h) {
    return h.date && epfSfSame_(h.memberId, s.payer) && Math.abs(h.amount - s.amount) < 0.01 && Math.abs(h.date - s.date) <= EPF_SF_DAYS_ * 86400000 &&
      !lines.some(function (l) { return l.id !== s.id && epfSfRefHit_(h.ref, l); });
  }).sort(function (a, b) { return Math.abs(a.date - s.date) - Math.abs(b.date - s.date); })[0] || null;
}

// What the hint says the money was for, as lines of epfCbPostLines_.
function epfSfHintLines_(h, amount) {
  const one = function (p, value) {
    const line = { type: 'MEMBER', memberId: h.memberId, amount: value };
    if (p.kind === 'LOAN') return Object.assign(line, { purpose: 'LOAN', loanRef: p.loan });
    if (p.kind === 'SHARES') return Object.assign(line, value % 525 === 0 ? { purpose: 'SHARES' } : { purpose: 'PART_HOLD', holdFor: 'SHARES' });
    if (p.kind === 'SHAREFEE') return Object.assign(line, { purpose: 'SHARE_FEE_DUE' });
    if (p.kind === 'FEE') return Object.assign(line, { purpose: 'FEE', applicationId: p.application });
    return null;
  };
  const known = h.parts.filter(function (p) { return p.kind; });
  if (!known.length || known.length !== h.parts.length) return null;
  const total = epfCbRound_(known.reduce(function (t, p) { return t + p.amount; }, 0));
  const lines = Math.abs(total - amount) < 0.01 ? known.map(function (p) { return one(p, p.amount); }) : known.length === 1 ? [one(known[0], amount)] : [];
  return lines.length && lines.every(Boolean) ? lines : null;
}

// Closes the intimations a recorded line answers. Found by their row, so a
// shared number or another member's message is no obstacle.
function epfSfCover_(admin, s, hint, linked) {
  const close = epfSfHints_().filter(function (h) { return (hint && h.row === hint.row) || (hint && h.id === hint.id && epfSfSame_(h.memberId, hint.memberId) && h.ref === hint.ref && h.amount === hint.amount) || epfSfRefHit_(h.ref, s); });
  if (!close.length) return;
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Verification Status', 'Verified By', 'Verification Date', 'Verification Remarks', 'Bank Line']);
  table.records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim(), member = String(epfReadCell_(row, 'Member ID') || '').trim(), ref = epfCbDigits_(epfReadCell_(row, 'UPI Transaction ID / UTR')), amount = epfCbRound_(Number(epfReadCell_(row, 'Total Amount')) || 0);
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (['pending', 'correctionrequested', epfNormalize_(EPF_SF_MISSING_)].indexOf(status) < 0) return;
    if (!close.some(function (h) { return h.id === id && h.memberId === member && h.ref === ref && h.amount === amount; })) return;
    epfSetRecordFields_(table, row, { 'Verification Status': EPF_SF_RECORDED_, 'Verified By': admin.userId, 'Verification Date': new Date(), 'Bank Line': s.id,
      'Verification Remarks': 'Recorded from the bank statement (line ' + s.id + (linked ? ', ' + linked : '') + '). The statement is the record.' });
  });
}

// Entries of the books that are this very line (same reference; else what the
// existing matching finds; else the payer's entries adding up to the amount).
function epfSfBooks_(ctx, s) {
  const live = function (e) { return Math.abs(e.move.PNB) > 0.005 && !ctx.used[e.id] && !ctx.used[e.sourceId] && !ctx.used[String(e.sourceId || '').replace(/-S\d+$/, '')] && (e.move.PNB > 0) === (s.direction === 'CREDIT'); };
  const near = function (e, days) { return Math.abs(e.date - s.date) <= days * 86400000; };
  const byRef = ctx.entries.filter(function (e) { return live(e) && near(e, 45) && epfSfRefHit_(epfCbDigits_(e.reference), s); });
  if (byRef.length) return { list: byRef, sure: true };
  const reserved = function (e) { const ref = epfCbDigits_(e.reference); return ref.length >= 8 && ctx.lines.some(function (l) { return l.id !== s.id && epfSfRefHit_(ref, l); }); };
  if (s.match) {
    const e = ctx.entries.find(function (x) { return x.id === s.match.id; });
    if (e && live(e) && !reserved(e)) return { list: [e], sure: true };
  }
  if (s.direction !== 'CREDIT' || !s.payer) return null;
  const pool = ctx.entries.filter(function (e) { return live(e) && near(e, EPF_SF_DAYS_) && epfSfSame_(e.memberId, s.payer) && !reserved(e) && !ctx.taken[e.id]; }).slice(0, 8);
  let best = null;
  for (let mask = 1; mask < (1 << pool.length); mask++) {
    const pick = pool.filter(function (e, i) { return mask & (1 << i); });
    if (pick.length > 1 && (!best || pick.length < best.length) && Math.abs(pick.reduce(function (t, e) { return t + e.move.PNB; }, 0) - s.amount) < 0.01) best = pick;
  }
  return best ? { list: best, sure: true } : null;
}

// Reads everything again: each recorded line changes the books.
function epfSfContext_(token, admin, dir) {
  const tables = epfFinanceBankQueueTables_(admin.userId, false), lines = epfCbStatementRows_(tables), used = Object.create(null);
  lines.forEach(function (l) { if (l.status !== 'PENDING' && l.linked) l.linked.split(/[,\s]+/).forEach(function (id) { if (id) used[id] = true; }); });
  const open = lines.filter(function (l) { return l.status === 'PENDING'; }).sort(function (a, b) { return a.date - b.date || a.statementRow - b.statementRow; });
  const entries = epfCbJournalEntries_().filter(function (e) { return e.date >= EPF_CB_BOOK_START_; });
  const taken = epfCbMatch_(open, entries, [], used, dir);
  return { token: token, admin: admin, dir: dir, tables: tables, lines: lines, open: open, used: used, entries: entries, taken: taken, hints: epfSfHints_() };
}

// The line as it stands now (the routines that record it read the statement themselves).
function epfSfRow_(ctx, id) {
  const tables = epfFinanceBankQueueTables_(ctx.admin.userId, false), line = epfCbStatementRows_(tables).find(function (x) { return x.id === id; });
  return line ? Object.assign(line, { tables: tables }) : {};
}
function epfSfLater_(now, text) {
  if (now.row) epfFinanceSetBankReconciliationRecord_(now.tables, now.row, { 'Decision Reason': (EPF_SF_LATER_ + text).slice(0, 480) });
}

// One line. Returns { how, later }. Each way that is refused gives way to the next.
function epfSfOne_(ctx, s) {
  const token = ctx.token, admin = ctx.admin, found = { tables: ctx.tables, row: s.row }, why = [];
  const attempt = function (fn) {
    try { return fn() || true; }
    catch (error) {
      const text = String(error && error.message || error);
      // Part of the money is already posted: going on would record it twice.
      if (/Already recorded:|saved plan|left unverified|Not recorded completely/.test(text)) { const stop = new Error(text); stop.partWay = true; throw stop; }
      if (why.indexOf(text) < 0) why.push(text);
      return null;
    }
  };
  // 1. The same line from another upload.
  if (epfCbOtherCopyProblem_(ctx.tables, s.row)) {
    epfFinanceSetBankReconciliationRecord_(ctx.tables, s.row, { 'Status': 'DUPLICATE', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Reconciliation Decision': 'REPEATED_UPLOAD', 'Decision Reason': 'Uploaded twice; the other copy is recorded', 'Notes': 'Same bank line as one already recorded; set aside, not a second transaction.' });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_REPEAT_SET_ASIDE', 'Account': 'PNB', 'Bank Row ID': s.id, 'Amount': s.amount, 'Note': 'Set aside while recording all open lines.' });
    return { how: 'COPY' };
  }
  const g = epfSafeCall_(function () { return epfCbSuggest_(ctx.dir, s); }, null) || {};
  const hint = epfSfHintFor_(s, ctx.hints, ctx.lines);
  const small = s.direction === 'CREDIT' && s.amount <= EPF_CB_TEST_MAX_;
  let later = '';

  // 2. Already in the books: link it; the statement's amount counts.
  const have = epfSfBooks_(ctx, s);
  if (have) {
    const total = epfCbRound_(have.list.reduce(function (t, e) { return t + Math.abs(e.move.PNB); }, 0)), diff = epfCbRound_(s.amount - total), ids = have.list.map(function (e) { return e.id; });
    const owner = (have.list.find(function (e) { return e.memberId; }) || {}).memberId;
    if (s.payer && owner && !epfSfSame_(owner, s.payer) && !/^MA-/i.test(owner)) later = 'the bank names ' + s.payer + ', the books have it for ' + owner;
    if (Math.abs(diff) < 0.01) { if (attempt(function () { return epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: ids }); })) return { how: 'LINKED', later: later, hint: hint }; }
    else if (diff > 0 && s.direction === 'CREDIT') {
      const rest = owner && diff % 525 === 0 ? [{ type: 'MEMBER', memberId: owner, purpose: 'SHARES', amount: diff }] : null;
      if (rest && attempt(function () { return epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: ids, restLines: rest, note: 'Difference between the bank and the portal' }); })) return { how: 'LINKED', later: 'the bank has ₹' + diff + ' more than the portal had; taken as shares', hint: hint };
      if (attempt(function () { return epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: ids, restLines: [{ type: 'LEDGER', ledger: 'Suspense Account', amount: diff }], note: 'Difference between the bank and the portal' }); })) return { how: 'LINKED', later: 'the bank has ₹' + diff + ' more than the portal had; that part is in Suspense', hint: hint };
    } else if (diff < 0) {
      // The portal had more than the bank received: that entry is taken out, the line is recorded.
      const quiet = EPF_SUPPRESS_EMAIL_; EPF_SUPPRESS_EMAIL_ = true;
      let out = true;
      try { have.list.filter(function (e, k, a) { return a.findIndex(function (x) { return String(x.sourceId).replace(/-S\d+$/, '') === String(e.sourceId).replace(/-S\d+$/, ''); }) === k; }).forEach(function (e) { if (out) out = !!attempt(function () { return epfSfFree_(function () { return epfCbCashRemove_(token, admin, { journalId: e.id, reason: 'The bank statement shows ₹' + s.amount + ' for this payment (line ' + s.id + '), not ₹' + total + '. The statement is the record.' }); }); }); }); }
      finally { EPF_SUPPRESS_EMAIL_ = quiet; }
      if (!out) later = 'the books already have ' + have.list.map(function (e) { return e.sourceId || e.id; }).join(', ') + ' for more than the bank received; that entry has to come out';
    }
  }
  const done = function (how, note) { return { how: how, later: [later, note].filter(Boolean).join('; '), hint: hint }; };

  // Paid from another member's account: taken for the member who told us, and shown afterwards.
  if (hint && s.payer && !epfSfSame_(hint.memberId, s.payer)) later = [later, 'the bank names ' + s.payer + ', but ' + hint.memberId + ' told us about this payment'].filter(Boolean).join('; ');

  // The joining payment of a member that the PNB reset took out: put back, its shares count once.
  let back = null;
  attempt(function () { back = epfScRestore_(admin, ctx.tables, s); });
  if (back) return done('MEMBER');

  // 3. The member's own message fits: accept it, so that its receipt stays with it.
  if (hint && !small && hint.status === 'pending' && Math.abs(hint.amount - s.amount) < 0.01 && epfPnRows_(hint.id).length === 1) {
    if (attempt(function () { return epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: [hint.id] }); })) return done('MEMBER');
    const posted = epfCbJournalEntries_().some(function (e) { return String(e.sourceId || '').replace(/-S\d+$/, '') === hint.id; }) ||
      epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.some(function (r) { return String(epfReadCell_(r, 'Remarks') || '').indexOf('Intimation ID: ' + hint.id) >= 0; });
    if (posted) { const stop = new Error('The acceptance of ' + hint.id + ' stopped part-way: ' + why[why.length - 1]); stop.partWay = true; throw stop; }
  }
  // A new member's joining payment.
  const join = s.direction === 'CREDIT' && !hint && epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.find(function (a) {
    return epfNormalize_(epfReadCell_(a, 'Final Approval Status')) === 'acceptedpendingpayment' && epfNormalize_(epfReadCell_(a, 'Payment Intimation Status')) === 'pending' && epfSfRefHit_(epfCbDigits_(epfReadCell_(a, 'Payment Reference')), s);
  }); }, null);
  if (join) {
    const id = String(epfReadCell_(join, 'Application ID') || '').trim();
    if (attempt(function () { const r = epfReviewNewMemberPayment(token, id, 'verify', 'Received in the bank statement (line ' + s.id + ')', '', '', s.id); if (!r || !r.success) throw new Error(r && r.message || 'not accepted'); return r; })) {
      if (epfSfRow_(ctx, s.id).status === 'PENDING') epfCbMarkRow_(ctx.tables, s.row, admin, 'MATCHED_BOOK', id, 'Joining payment of a new member', {});
      return done('MEMBER');
    }
    throw new Error('Joining payment of ' + id + ': ' + why[why.length - 1]);
  }
  // 4. From the statement alone, for the purpose the member gave.
  const lines = hint && !small ? epfSfHintLines_(hint, s.amount) : null;
  if (lines && attempt(function () { return epfCbPostLines_(token, admin, found, lines, 'Purpose as the member wrote (' + hint.id + ')', false, ctx.dir); })) return done('RECORDED');
  // A loan payout taken out by the PNB reset is put back.
  if (s.direction === 'DEBIT' && g.kind !== 'EXPENSE') {
    const back = (epfSafeCall_(epfPnbResetPayouts_, []) || []).filter(function (p) { return Math.abs(p.amount - s.amount) < 0.01 && Math.abs(epfCbDate_(p.iso) - s.date) <= 15 * 86400000 && (!s.payer || epfSfSame_(p.memberId, s.payer)); });
    if (back.length === 1 && attempt(function () { return epfPnbRestorePayout_(admin, { bankRowId: s.id, resetId: back[0].id }); })) return done('RECORDED');
  }
  // What the narration and the member's history say.
  if (g.kind === 'OWN_ACCOUNT' && attempt(function () { return epfCbPostOwnAccount_(admin, { bankRowId: s.id, account: g.account, note: 'Recorded as suggested' }, found); })) return done('RECORDED', 'transfer to another Society account, taken as ' + g.account);
  if (g.kind && g.kind !== 'LOAN_PAID' && g.kind !== 'OWN_ACCOUNT' && attempt(function () { return epfCbRecordSuggestion_(token, admin, found, s.id, g, ctx.dir); })) return done('RECORDED', g.confidence === 'low' ? 'purpose taken from the member’s earlier payments' : '');
  // 5. Not clear: Suspense, to be looked at afterwards.
  const who = g.memberName ? g.memberName + ' (' + g.memberId + ')' : (g.payer || '');
  const text = s.direction === 'DEBIT' ? (who ? 'paid to ' + who + ': a loan or an expense?' : 'paid out, the payee is not clear') : (who ? 'received from ' + who + ', purpose not clear' : 'received, the payer is not clear');
  if (attempt(function () { return epfCbPostBankRow_(token, admin, { bankRowId: s.id, kind: 'SUSPENSE', note: ('To look at later: ' + text).slice(0, 290) }); })) return done('LATER', text + (why.length > 0 && !/^Choose/.test(why[0]) ? ' (' + why[0].slice(0, 160) + ')' : ''));
  throw new Error(why[why.length - 1] || 'not recorded');
}

// Records the oldest open lines. The screen calls again until none is left.
function epfSfRun_(token, admin, req) {
  const skip = (Array.isArray(req.skip) ? req.skip : []).map(String), only = req.only ? String(req.only) : '', started = Date.now(), done = [], left = [];
  const dir = epfCbDirectory_();
  let ctx = null, i = 0;
  const limit = only ? 1 : EPF_SF_PER_CALL_;
  while (i < limit && Date.now() - started < 150000) {
    ctx = epfSfContext_(token, admin, dir);
    const s = ctx.open.find(function (l) { return only ? l.id === only : skip.indexOf(l.id) < 0; });
    if (!s) break;
    i++; skip.push(s.id);
    try {
      const r = epfSfOne_(ctx, s), now = epfSfRow_(ctx, s.id);
      if (r.later) epfSfLater_(now, r.later);
      if (r.how !== 'COPY') epfSfCover_(admin, s, r.hint, now.linked);
      done.push({ id: s.id, how: r.how, later: r.later || '', linked: now.linked || '', notes: now.notes || '', decision: now.decision || '' });
    } catch (error) {
      left.push({ id: s.id, message: String(error && error.message || error).slice(0, 400) });
    }
  }
  ctx = epfSfContext_(token, admin, dir);
  const remaining = only ? 0 : ctx.open.filter(function (l) { return skip.indexOf(l.id) < 0; }).length;
  const gone = remaining ? { count: 0, more: false } : epfSfSweep_(admin);
  if (!remaining) epfSafeCall_(function () { epfFinanceRefreshBankUploadLog_(ctx.tables.archive, ctx.lines.map(function (l) { return l.batch; }).filter(function (b, k, a) { return b && a.indexOf(b) === k; })); }, null);
  return epfClientSafe_({ success: true, done: done, left: left, remaining: remaining, missing: gone.count, moreMissing: gone.more,
    message: done.length + ' line' + (done.length === 1 ? '' : 's') + ' recorded.' + (left.length ? ' Not recorded: ' + left.map(function (x) { return x.message; }).join('; ') : '') });
}

// "It is right": takes a line off the list to look at.
function epfSfSeen_(admin, req) {
  const tables = epfFinanceBankQueueTables_(admin.userId, false), row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === String(req.bankRowId || '').trim(); });
  if (!row) throw new Error('The statement line was not found. Reload the screen.');
  epfFinanceSetBankReconciliationRecord_(tables, row, { 'Decision Reason': 'Looked at by ' + admin.userId });
  return { success: true, message: 'Taken off the list.' };
}

// Why a recorded line stands on the list to look at ('' = it does not).
function epfSfLaterText_(s, moved) {
  const text = String(epfReadCell_(s.row, 'Decision Reason') || '');
  if (text.indexOf(EPF_SF_LATER_) !== 0) return '';
  if (moved && s.linked && s.linked.split(/[,\s]+/).some(function (id) { return moved[id]; })) return '';
  return text.slice(EPF_SF_LATER_.length);
}

/* ---------- a payment that never reached the bank ---------- */

// Once every line around its date is reconciled, a waiting payment without a
// line falls away and the member is told.
function epfSfSweep_(admin) {
  const out = { count: 0, more: false };
  const waiting = epfSfHints_().filter(function (h) { return h.status === 'pending' && h.date && h.date >= EPF_CB_BOOK_START_; });
  if (!waiting.length) return out;
  const tables = epfFinanceBankQueueTables_(admin.userId, false), info = epfPnbStatementMonths_(tables), covered = info.coveredToIso ? epfCbDate_(info.coveredToIso) : null;
  if (!covered) return out;
  const span = EPF_PAY_MATCH_DAYS_ * 86400000, open = epfCbStatementRows_(tables).filter(function (l) { return l.status === 'PENDING' && l.direction === 'CREDIT'; });
  const gone = waiting.filter(function (h) { return covered.getTime() >= h.date.getTime() + span && !open.some(function (l) { return Math.abs(l.date - h.date) <= span + 3600000 || epfSfRefHit_(h.ref, l); }); });
  // A copy with a star (sent again): the first payment is recorded and the bank has no second line.
  const all = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records;
  const copyOf = function (h) {
    const star = epfPayStar_(h.row);
    return star && star.of && all.some(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === star.of && ['verified', 'posted', epfNormalize_(EPF_SF_RECORDED_)].indexOf(epfNormalize_(epfReadCell_(r, 'Verification Status'))) >= 0; }) ? star.of : '';
  };
  waiting.forEach(function (h) {
    const star = gone.indexOf(h) < 0 && epfPayStar_(h.row);
    if (star && star.same && copyOf(h) && !open.some(function (l) { return epfSfRefHit_(h.ref, l); })) gone.push(h);
  });
  if (!gone.length) return out;
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Verification Status', 'Verified By', 'Verification Date', 'Verification Remarks', 'Bank Check', 'Bank Check At']);
  gone.slice(0, EPF_SF_MISSING_PER_CALL_).forEach(function (h) {
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === h.id && String(epfReadCell_(r, 'Member ID') || '').trim() === h.memberId && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'pending' &&
      epfCbRound_(Number(epfReadCell_(r, 'Total Amount')) || 0) === h.amount && epfCbDigits_(epfReadCell_(r, 'UPI Transaction ID / UTR')) === h.ref; });
    if (!row) return;
    const first = copyOf(h);
    if (first) {
      epfSetRecordFields_(table, row, { 'Verification Status': EPF_SF_RECORDED_, 'Verified By': admin.userId, 'Verification Date': new Date(),
        'Verification Remarks': '★ Sent again: the same payment as ' + first + '. The bank statement shows it once, so it is counted once, as ' + first + '.' });
      return;
    }
    epfSetRecordFields_(table, row, { 'Verification Status': EPF_SF_MISSING_, 'Verified By': admin.userId, 'Verification Date': new Date(), 'Bank Check': 'NOT_FOUND', 'Bank Check At': new Date(),
      'Verification Remarks': 'Not in the bank statement up to ' + info.coveredTo + '. It is no longer counted.' });
    out.count++;
    epfSafeCall_(function () { return epfSfTellMissing_(h, info.coveredTo); }, null);
  });
  out.more = gone.length > EPF_SF_MISSING_PER_CALL_;
  return out;
}

function epfSfTellMissing_(h, upto) {
  const member = epfGetMemberRecord_(h.memberId), email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
  if (!email) return null;
  return epfSendSocietyEmail_({ to: email, subject: 'Payment not received – ' + h.id + ' – ' + epfPayRupees_(h.amount),
    body: ['Dear ' + (String(epfReadCell_(member, 'Full Name') || '').trim() || 'Member') + ',', '',
      'You told the Society about this payment: ' + epfPayRupees_(h.amount) + ', paid on ' + epfPayDay_(h.date) + ', number ' + h.id + (h.ref ? ', bank reference ' + h.ref : '') + '.',
      'The Society’s bank statement up to ' + upto + ' does not show it. It is therefore not counted in your account any more, and the amount is still to be paid.', '',
      'If your bank account was debited, please send the bank’s proof through Write to the Society. If the money reaches the Society’s account later, it is recorded from the bank statement by itself.', '',
      'The Employees’ Provident Fund Staff Co-operative Credit Society Limited'].join('\n') });
}

/* ---------- final after reconciliation; purpose by Admin-2 ---------- */

let EPF_SF_FREE_ = 0;
function epfSfFree_(fn) { EPF_SF_FREE_++; try { return fn(); } finally { EPF_SF_FREE_--; } }

// An entry the bank statement shows is not voided or removed. A line uploaded
// twice and recorded twice is the exception: one of the two has to go.
function epfSfRequireNotFinal_(ids) {
  if (EPF_SF_FREE_) return;
  const base = function (x) { return String(x || '').trim().replace(/-S\d+$/, ''); }, want = [].concat(ids).map(base).filter(Boolean);
  const lines = epfSafeCall_(function () { return epfCbStatementRows_(epfFinanceBankQueueTables_('', false)); }, []) || [];
  const mine = lines.find(function (l) { return l.status !== 'PENDING' && l.linked && l.linked.split(/[,\s]+/).some(function (id) { return id && want.indexOf(base(id)) >= 0; }); });
  if (!mine || lines.some(function (l) { return l.id !== mine.id && l.batch !== mine.batch && l.status !== 'PENDING' && epfBankLineSame_(l.facts, mine.facts); })) return;
  throw new Error('This money is on the bank statement (line ' + mine.id + '), so the entry stays. Only what it was paid for can be changed: Admin-2 → Change the Purpose of a Payment.');
}

const EPF_SF_PURPOSE_ACTIONS_ = ['HEAD_MOVE', 'LOAN_TO_SHARES', 'SHARES_TO_LOAN', 'MEMBER_MOVE'];
function epfSfPurposeOnlyAdmin2_(admin, action) {
  if (EPF_SF_PURPOSE_ACTIONS_.indexOf(action) < 0 || epfLvSecond_(admin)) return;
  // Without any Admin-2 sign-in nobody could correct a purpose at all.
  const any = epfAdminRows_().records.some(function (r) { return epfSafeCall_(function () { return epfLvMe_(epfOfficeRowId_(r), 'ADMIN').level === 2; }, false); });
  if (any) throw new Error('What a payment was for is changed by Admin-2. Sign in as Admin-2; another person then approves it.');
}
