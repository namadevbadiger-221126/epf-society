/**
 * A payment recorded in the name of the wrong member (owner, 26-12-2026: "how to
 * move from one member account to another"; "if it affected member account that
 * is also wrong and it needs to change").
 *
 * One button, "Another member…", on every record of Audit of Accounted Records:
 *  - only a fee (income of the Society, no member account): the member named with
 *    it is changed, nothing is posted (epfAdminAuditFeeMember, AuditNames.js);
 *  - anything else (loan, shares, deposit, money kept): moved. The entry is taken
 *    back through its own routine, so the first member's loan, shares and receipts
 *    are as if it had never been there, and recorded again for the right member
 *    under the same heads, on the same date, in the same bank or cash account. Bank
 *    lines are linked to the new record. Bank and cash balances do not change.
 *
 * Audit Cell: at once. Admin-2: prepared, another person approves (Member Cleanup
 * Requests, action MEMBER_MOVE). Nothing stops it: what the right member's account
 * cannot take (no running loan, more than the loan) goes to Suspense and is named.
 * It is tried on a copy of the books first, so it cannot stop half-way for a known
 * reason. Moving it back is the same button. Sheet: Member Moves.
 * Dry run: epfDryRunMemberMove.
 */
const EPF_MM_SHEET_ = 'Member Moves';
const EPF_MM_HEADERS_ = ['Correction ID', 'Request ID', 'Record Key', 'Record Date', 'Amount', 'From Member ID', 'From Member Name', 'To Member ID', 'To Member Name', 'Was Recorded As', 'Recorded Again As', 'Journal Entry ID', 'New Records', 'Reason', 'Moved By', 'Moved At'];

// The record of the audit list that holds the entry; for money paid out (not in that list) the entry itself.
function epfMmRecord_(admin, target) {
  const id = String(target || '').trim(), rec = epfAuditRecords_(admin).find(function (g) { return g.key === id || g.journalIds.indexOf(id) >= 0; });
  if (rec) return rec;
  const e = epfCbJournalEntries_().find(function (x) { return x.id === id; });
  if (!e) throw new Error('Record ' + id + ' is no longer in the books (it may have been reversed or moved). Reload the list.');
  return { key: e.id, sourceType: e.sourceType, sourceId: e.sourceId, date: e.date, memberId: e.memberId, reference: e.reference, mode: e.move.CASH ? 'Cash' : 'PNB', amount: Math.abs(epfHmMoney_(e)), out: epfHmMoney_(e) < 0,
    journalIds: [e.id], sourceIds: [e.sourceId], heads: e.heads.map(function (h) { return { account: h.account, amount: h.side === 'Cr' ? h.amount : -h.amount }; }), loanAccountId: e.loanAccountId, entries: [e], recordedAs: epfCbCategory_(e) };
}

// Why it cannot be moved ('' = it can).
function epfMmWhy_(rec) {
  const t = rec.sourceType;
  if (rec.date < EPF_CB_BOOK_START_) return 'It is dated before 01-10-2026 and belongs to the Tally history, which is not changed.';
  if (!rec.memberId) return 'No member is named on this entry. Use Reallocate, or Correct the Head, to give it to a member.';
  if (t === 'NEW_MEMBERSHIP_PAYMENT') return 'This is the joining payment of a new member. It is corrected with the membership application.';
  if (rec.entries.some(function (e) { return e.move.KCC; })) return 'This entry is in the KCC Bank account and is corrected from its own screen.';
  if (rec.out) return t === 'CASHBANK_LOAN_PAID' || (t === 'PNB_RESTORED_PAYOUT' && epfMxIsBankLoan_(rec.entries[0])) ? '' : t === 'LOAN_DISBURSEMENT' || t === 'PNB_RESTORED_PAYOUT' ? 'This is the payout of a loan sanctioned in the portal. It belongs to that member’s loan application.' : 'Only a loan paid from the bank can be moved to another member; for other money paid out, correct the head.';
  if (!/^(PAYMENT_INTIMATION|ADMIN_RECEIPT)$|^CASHBANK_/.test(t)) return 'It was made by another routine of the portal (' + t + ') and is corrected there.';
  return '';
}

// Heads as they stand now, corrections of the head included: { account: credit }.
function epfMmHeads_(rec) {
  const net = Object.create(null), add = function (account, amount) { net[account] = epfCbRound_((net[account] || 0) + amount); }, all = epfCbJournalEntries_();
  rec.heads.forEach(function (h) { add(h.account, h.amount); });
  rec.journalIds.forEach(function (id) {
    const st = epfHmStandings_()(id), c = st && all.find(function (e) { return e.id === String(epfReadCell_(st.row, 'Journal Entry ID') || '').trim(); });
    if (c) c.heads.forEach(function (h) { add(h.account, h.side === 'Cr' ? h.amount : -h.amount); });
  });
  return net;
}

// The same heads for the right member, as lines of epfCbPostLines_. notes: what could not follow.
function epfMmLines_(rec, to) {
  const r2 = epfCbRound_, m = epfAuditMoney_, id = to.id, out = [], notes = [], net = epfMmHeads_(rec);
  const put = function (purpose, amount, more) { if (amount > 0.004) out.push(Object.assign({ type: 'MEMBER', memberId: id, purpose: purpose, amount: r2(amount) }, more || {})); };
  let loose = 0;
  const suspense = function (amount, why) { if (amount > 0.004) { loose = r2(loose + amount); notes.push(m(amount) + ' ' + why + ', so it stands in Suspense. Correct its head there when it is clear.'); } };
  if (rec.out) { put('LOAN_PAID', rec.amount); return { lines: out, notes: notes }; }
  const take = function () { let s = 0; Array.prototype.forEach.call(arguments, function (a) { s += net[a] || 0; delete net[a]; }); return r2(s); };
  const o = epfSmartPaymentOptions_(id, Utilities.formatDate(rec.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'));
  const loan = take('Loans Receivable', 'Interest Income', 'Loan Principal', 'Interest on Loan', 'Penalty Income'), feeDue = take(EPF_SHARE_FEE_DUE_ACCOUNT_), shares = take('Share Capital', 'Share Contribution'), fee = r2(take('Share Fee Income', 'Share Fee') + feeDue);
  if (loan > 0) {
    const was = rec.loanAccountId && epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), rec.loanAccountId); }), festival = !!was && epfIsFestivalLoan_(was);
    const mine = o.loans.find(function (l) { return !!l.festival === festival; }) || o.loans[0];
    if (mine) {
      const now = Math.min(loan, r2(mine.payoff));
      put('LOAN', now, { loanRef: mine.ref });
      suspense(r2(loan - now), 'is more than the loan ' + mine.ref + ' of ' + to.name + ' owes');
    } else if (epfSafeCall_(function () { return epfCbLedgerPrepare_(id, [{ purpose: 'LOAN', amount: loan }], null); }, null)) put('TALLY_LOAN', loan);
    else suspense(loan, 'was for a loan and ' + to.name + ' has no running loan');
  }
  if (shares > 0) {
    // ₹5 of fee on every share it was paid for; the other shares have their fee due.
    const n = shares / 100, paid = Math.min(n, Math.floor(fee / 5 + 1e-6)), odd = r2(fee - paid * 5);
    if (Math.abs(n - Math.round(n)) > 1e-6 || paid % 5 || (n - paid) % 5) put('PART_HOLD', shares + Math.max(0, fee), { holdFor: 'SHARES' });
    else { put('SHARES', paid * 105); put('SHARES_NOFEE', (n - paid) * 100); put('SHARE_FEE', odd); }
  } else if (fee > 0) {
    const due = Math.min(fee, epfShareFeeDueOf_(id));
    put('SHARE_FEE_DUE', due); put('SHARE_FEE', r2(fee - due));
  }
  const pf = take('Loan Processing Fee Income'), app = o.fees.find(function (f) { return !f.alreadySubmitted && Math.abs(f.amount - pf) < 0.01; });
  if (app && out.filter(function (x) { return x.purpose === 'LOAN' || x.purpose === 'SHARES'; }).length < 2 && !out.some(function (x) { return x.purpose === 'TALLY_LOAN'; })) put('FEE', pf, { applicationId: app.applicationId }); else put('PROCFEE', pf);
  const mf = take('Membership Fee Income'); put('MEMBERSHIP_FEE', Math.min(100, mf)); suspense(r2(mf - 100), 'is more than a membership fee of ₹100');
  put('DEPOSIT', take('Member Fixed Deposits'));
  Object.keys(net).forEach(function (a) {
    const kept = Object.keys(EPF_PP_HEADS_).find(function (k) { return a === 'Member Payment Credits - ' + EPF_PP_HEADS_[k].category; });
    if (!(net[a] > 0.004)) return;
    if (kept) put('PART_HOLD', net[a], { holdFor: kept });
    else if (EPF_CB_IN_LEDGERS_.indexOf(a) >= 0) out.push({ type: 'LEDGER', ledger: a, amount: r2(net[a]) });
    else suspense(net[a], 'was recorded as ' + a + ', which is decided for one member only');
  });
  // The lines always make the amount received (a payment that used money kept earlier is less than its heads).
  const total = r2(out.reduce(function (t, x) { return t + x.amount; }, 0) + loose);
  if (total > rec.amount + 0.005) return { lines: [Object.assign({ type: 'MEMBER', memberId: id, purpose: 'PART_HOLD', holdFor: 'SHARES', amount: rec.amount })], notes: ['This payment completed money kept earlier for the first member. That kept money is there again; the ' + m(rec.amount) + ' is kept for ' + to.name + ' as a part payment.'] };
  loose = r2(loose + rec.amount - total);
  if (loose > 0.004) out.push({ type: 'LEDGER', ledger: 'Suspense Account', amount: loose });
  return { lines: out, notes: notes };
}

const EPF_MM_WORDS_ = { LOAN: 'loan', TALLY_LOAN: 'loan', LOAN_PAID: 'loan paid out', SHARES: 'shares with share fee', SHARES_NOFEE: 'shares, share fee due', SHARE_FEE: 'share fee', SHARE_FEE_DUE: 'share fee', FEE: 'loan processing fee', PROCFEE: 'loan processing fee', MEMBERSHIP_FEE: 'membership fee', DEPOSIT: 'fixed deposit', PART_HOLD: 'part payment kept' };
function epfMmText_(lines) { return lines.map(function (x) { return epfAuditMoney_(x.amount) + ' ' + (x.type === 'LEDGER' ? x.ledger : EPF_MM_WORDS_[x.purpose] || x.purpose) + (x.loanRef ? ' ' + x.loanRef : ''); }).join(' + '); }

// input: { target, member }
function epfMmPlan_(admin, input) {
  const rec = epfMmRecord_(admin, input.target), why = epfMmWhy_(rec), to = epfAnFindMember_(input.member);
  if (why) throw new Error(why);
  if (epfMemberIdMatches_(rec.memberId, to.id)) throw new Error('This record is already in the name of ' + to.name + ' (' + to.id + ').');
  const old = epfGetMemberRecord_(rec.memberId), from = { id: rec.memberId, name: String(old && epfReadCell_(old, 'Full Name') || '').trim() || rec.memberId };
  const x = epfMmLines_(rec, to), was = Object.keys(epfMmHeads_(rec)).join(' + ');
  return { rec: rec, from: from, to: to, lines: x.lines, notes: x.notes, was: rec.recordedAs || was, key: JSON.stringify([rec.key, rec.journalIds.slice().sort(), rec.amount, from.id, to.id]),
    text: epfAuditMoney_(rec.amount) + (rec.out ? ' paid' : ' received') + ' on ' + epfRsDay_(rec.date) + (rec.mode === 'Cash' ? ' in cash' : ' through the bank') + ' (' + (rec.recordedAs || was) + ', ' + rec.key + ') moves from ' + from.name + ' (' + from.id + ') to ' + to.name + ' (' + to.id + '). For ' + to.name + ': ' + epfMmText_(x.lines) +
      '. It is taken off the account of ' + from.name + '. The date, bank and cash do not change.' + (x.notes.length ? ' Note: ' + x.notes.join(' ') : '') };
}

// What the person sees before pressing: nothing is changed.
function epfAdminMemberMovePreview(token, input) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const rec = epfMmRecord_(admin, (input || {}).target);
    if (epfAnFeeOnly_(rec)) { const to = epfAnFindMember_(input.member); const text = 'This is a fee, income of the Society. Only the member named with it changes, to ' + to.name + ' (' + to.id + '), in the narration, on the receipt and on the bank line. No amount and no member account changes.'; const old = rec.memberId ? epfGetMemberRecord_(rec.memberId) : null; return { success: true, rows: [['Member', rec.memberId ? String(old && epfReadCell_(old, 'Full Name') || '') + ' (' + rec.memberId + ')' : 'No member', to.name + ' (' + to.id + ')'], ['Recorded as', rec.recordedAs, rec.recordedAs], ['Amount received', epfAuditMoney_(rec.amount), epfAuditMoney_(rec.amount)]], notes: [text], text: text }; }
    const p = epfMmPlan_(admin, input);
    return { success: true, rows: [['Recorded for', p.from.name + ' (' + p.from.id + ')', p.to.name + ' (' + p.to.id + ')'], ['Recorded as', p.was, epfMmText_(p.lines)], [p.rec.out ? 'Amount paid' : 'Amount received', epfAuditMoney_(p.rec.amount), epfAuditMoney_(p.rec.amount)], ['Date', epfAuditFmt_(p.rec.date), epfAuditFmt_(p.rec.date)]], notes: p.notes, text: p.text };
  }); } catch (error) { return { success: false, message: error.message || 'The effect could not be worked out.' }; }
}

// The button "Another member…": the fee is named again, everything else moves.
function epfAdminMemberMove(token, input) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const d = input || {}, rec = epfMmRecord_(admin, d.target), said = String(d.reason || '').trim();
    if (epfAnFeeOnly_(rec)) return epfAdminAuditFeeMember(token, rec.key, d.member);
    const why = epfMmWhy_(rec);
    if (why) throw new Error(why);
    const to = epfAnFindMember_(d.member);
    return epfAdminPrepareCleanup(token, { action: 'MEMBER_MOVE', target: rec.key, member: to.id, reason: said.length >= 10 ? said : ('Recorded for the wrong member; it belongs to ' + to.name + ' (' + to.id + '). ' + said).trim() });
  }); } catch (error) { return { success: false, message: error.message || 'The payment could not be moved.' }; }
}

function epfMmQueue_(admin, rec) {
  const mine = Object.create(null); [rec.key].concat(rec.journalIds, rec.sourceIds).forEach(function (t) { mine[t] = true; });
  const isMine = function (t) { return !!mine[t] || !!mine[epfAuditBase_(t)]; }, KEEP = ['Status', 'Reviewed By', 'Reviewed At', 'Reconciliation Decision', 'Notes', 'Member ID'];
  return epfFinanceBankQueueTables_(admin.userId, false).records.map(function (r) {
    if (/^(pending|duplicate|reset)$/.test(epfNormalize_(epfReadCell_(r, 'Status')))) return null;
    const tokens = String(epfReadCell_(r, 'Matched Portal Intimation ID') || '').split(/[,\s]+/).filter(Boolean);
    return tokens.some(isMine) ? { id: String(epfReadCell_(r, 'Reconciliation ID') || '').trim(), narration: String(epfReadCell_(r, 'Narration') || ''), others: tokens.filter(function (t) { return !isMine(t); }), alone: (Number(epfReadCell_(r, 'Amount')) || 0) - rec.amount < 0.01, was: KEEP.reduce(function (o, k) { o[k] = epfReadCell_(r, k); return o; }, {}) } : null;
  }).filter(Boolean);
}

// Takes the record back and records it again, on whatever books are open (real, or the copy it is tried on).
function epfMmCore_(token, admin, p, lines, requestId) {
  const id = 'MOVE-' + requestId, why = 'Moved to ' + p.to.name + ' (' + p.to.id + '), to whom this payment belongs (' + requestId + ')';
  let rec = p.rec, undo;
  const bank = epfMmQueue_(admin, rec);
  try {
    if (epfAuditPutBack_(admin, rec, requestId)) rec = epfMmRecord_(admin, rec.key);
    if (rec.sourceType === 'PAYMENT_INTIMATION') {
      EPF_VOID_DUPLICATE_SHIFT_ = rec.key; EPF_VOID_SHIFT_WORD_ = 'payment';
      try { undo = epfSfFree_(function () { return epfVoidVerifiedPaymentRecord(token, rec.key, 'INTIMATION', why); }); } finally { EPF_VOID_DUPLICATE_SHIFT_ = null; EPF_VOID_SHIFT_WORD_ = 'duplicate'; }
    } else if (rec.sourceType === 'ADMIN_RECEIPT') undo = epfSfFree_(function () { return epfVoidStandaloneReceipt(token, rec.sourceId, why); });
    else {
      const before = EPF_MX_FIXING_;
      if (rec.out) EPF_MX_FIXING_ = rec.key; // a payout with later loan entries: their balances follow
      try { undo = epfSfFree_(function () { return epfCbCashRemove_(token, admin, { journalId: rec.key, reason: why }); }); } finally { EPF_MX_FIXING_ = before; }
    }
    if (!undo || !undo.success) throw new Error(undo && undo.message || 'unknown reason');
  } catch (error) { const stop = new Error('It could not be taken off the account of ' + p.from.name + ': ' + (error.message || error)); stop.first = true; throw stop; }
  epfCacheDirty_();
  // The same money once more: a line that says where it is (bank or cash) and when.
  const row = { 'Reconciliation ID': id, 'Status': 'PENDING', 'Statement Debit/Credit': rec.out ? 'Debit' : 'Credit', 'Amount': rec.amount, 'Transaction Date': rec.date, 'Reference': rec.reference || rec.sourceId, 'Narration': bank.length ? bank[0].narration : '' };
  const cash = rec.mode === 'Cash', before = EPF_CB_PLACE_;
  let res;
  EPF_CB_PLACE_ = { account: cash ? 'Cash in Hand' : 'Bank', mode: cash ? 'Cash' : 'Bank transfer', by: cash ? 'Cash' : 'Bank', where: cash ? 'in cash' : 'in PNB', from: 'Moved from ' + p.from.name + ' (' + p.from.id + '), ' + rec.key + ' (' + requestId + ')', line: bank.length ? bank[0].id : '' };
  try { res = epfCbPostLines_(token, admin, { tables: null, row: row }, lines, 'Recorded before for ' + p.from.name + ' (' + p.from.id + '), ' + rec.key + ' (' + requestId + ')', false, null, { moved: true }); }
  finally { EPF_CB_PLACE_ = before; }
  epfCacheDirty_();
  const ids = String(res.linked || '').split(/[,\s]+/).filter(Boolean);
  if (bank.length) {
    const queue = epfFinanceBankQueueTables_(admin.userId, false);
    bank.forEach(function (b) {
      const r = queue.records.find(function (x) { return String(epfReadCell_(x, 'Reconciliation ID') || '').trim() === b.id; });
      if (r) epfFinanceSetBankReconciliationRecord_(queue, r, Object.assign({}, b.was, { 'Matched Portal Intimation ID': b.others.concat(ids).join(', '), 'Notes': (b.was.Notes ? b.was.Notes + ' | ' : '') + 'Moved from ' + p.from.id + ' to ' + p.to.id + ' (' + requestId + ')' }, b.alone ? { 'Member ID': p.to.id } : {}));
    });
    epfCacheDirty_();
  }
  return { ids: ids, undo: undo };
}

function epfMmApply_(token, admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second person.');
  const p = epfMmPlan_(admin, input), notes = p.notes.slice();
  if (p.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
  let lines = p.lines;
  // Tried on a copy first. What the right member's account cannot take goes to Suspense, named.
  const test = function (l) { const t = epfAuditSandbox_(function () { return epfMmCore_(token, admin, p, l, requestId); }); return t.error; };
  let stop = test(lines);
  if (stop && !stop.first && lines.some(function (x) { return x.purpose === 'FEE'; })) {
    // The loan application cannot take the fee: it is recorded as the member’s processing fee all the same.
    lines = lines.map(function (x) { return x.purpose === 'FEE' ? { type: 'MEMBER', memberId: x.memberId, purpose: 'PROCFEE', amount: x.amount } : x; });
    stop = test(lines);
  }
  if (stop && !stop.first && !p.rec.out) { notes.push('It could not be recorded on the account of ' + p.to.name + ' (' + (stop.message || stop) + '), so it stands in Suspense. Correct its head there.'); lines = [{ type: 'LEDGER', ledger: 'Suspense Account', amount: p.rec.amount }]; stop = test(lines); }
  if (stop) throw new Error('Nothing was changed. ' + (stop.message || stop));
  const a = epfAuditLoanBalances_(p.from.id), b = epfAuditLoanBalances_(p.to.id), out = epfMmCore_(token, admin, p, lines, requestId);
  if (!epfFindSheet_(EPF_MM_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_MM_SHEET_);
    sheet.getRange(1, 1, 1, EPF_MM_HEADERS_.length).setValues([EPF_MM_HEADERS_]).setFontWeight('bold'); sheet.setFrozenRows(1);
  }
  epfEnsureColumns_(EPF_MM_SHEET_, EPF_MM_HEADERS_);
  const id = epfNewId_('MMV'), entry = epfCbJournalEntries_().find(function (e) { return out.ids.indexOf(e.id) >= 0 || out.ids.indexOf(epfAuditBase_(e.sourceId)) >= 0; });
  epfAppendRecord_(EPF_MM_SHEET_, { 'Correction ID': id, 'Request ID': requestId, 'Record Key': p.rec.key, 'Record Date': p.rec.date, 'Amount': p.rec.amount, 'From Member ID': p.from.id, 'From Member Name': p.from.name, 'To Member ID': p.to.id, 'To Member Name': p.to.name,
    'Was Recorded As': p.was, 'Recorded Again As': epfMmText_(lines), 'Journal Entry ID': entry ? entry.id : out.ids.join(', '), 'New Records': out.ids.join(', '), 'Reason': reason, 'Moved By': admin.userId, 'Moved At': new Date() });
  const words = 'Moved from ' + p.from.name + ' (' + p.from.id + ') to ' + p.to.name + ' (' + p.to.id + ')';
  epfAuditWrite_(admin, p.rec, { 'Decision': 'MEMBER_MOVED', 'Remark': words, 'New Allocation': epfMmText_(lines), 'Request ID': requestId, 'Related Record': out.ids.join(', '), 'Justification': reason });
  out.ids.forEach(function (nid) { epfAuditWrite_(admin, { key: nid, date: p.rec.date, memberId: p.to.id, amount: '', recordedAs: '', journalIds: [], bankLines: p.rec.bankLines }, { 'Decision': 'NEW_FROM_REALLOCATION', 'Remark': words, 'Request ID': requestId, 'Related Record': p.rec.key, 'New Allocation': epfMmText_(lines) }); });
  EPF_AL_MOVED_ = out.ids.slice(); // for the table of the screen (AuditLevels.js)
  epfCacheDirty_();
  const say = function (who, x, y) { const t = epfAuditLoanText_(x, y); return t ? ' ' + who + ': ' + t : ''; };
  return { success: true, message: words + ': ' + epfAuditMoney_(p.rec.amount) + ' as ' + epfMmText_(lines) + ' (' + out.ids.join(', ') + '). Bank and cash did not change.' + say(p.from.name, a, epfAuditLoanBalances_(p.from.id)) + say(p.to.name, b, epfAuditLoanBalances_(p.to.id)) + (notes.length ? ' Note: ' + notes.join(' ') : '') };
}
