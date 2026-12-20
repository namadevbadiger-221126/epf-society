/**
 * Move money taken as late penalty back to the member's loan (EMI).
 *
 * Owner's request (20-12-2026): the late penalty is not yet decided by the
 * Society meeting, so any amount already recorded as "Penalty Income" for a
 * member can be moved to that member's loan EMI / principal. The penalty
 * itself goes back to "pending" (the Society later collects or waives it).
 *
 * Nothing is deleted. A new Journal entry (source type PENALTY_TO_LOAN,
 * source ID "<original journal ID>-PM") debits Penalty Income and credits
 * Loans Receivable; the loan records are adjusted and every change is
 * listed in a preview first and written to the Payment Reverification Log.
 */

const EPF_PENALTY_MOVE_SOURCE_ = 'PENALTY_TO_LOAN';

function epfPenaltyMoveEntries_() {
  const entries = epfCbJournalEntries_();
  const moved = Object.create(null);
  entries.forEach(function (e) {
    if (e.sourceType !== EPF_PENALTY_MOVE_SOURCE_) return;
    const key = e.sourceId.replace(/-PM\d*$/, '');
    const m = moved[key] || (moved[key] = { ids: [], amount: 0 });
    m.ids.push(e.id);
    m.amount += e.heads.filter(function (h) { return epfNormalize_(h.account) === 'penaltyincome' && h.side === 'Dr'; }).reduce(function (t, h) { return t + h.amount; }, 0);
  });
  return entries.filter(function (e) {
    return e.memberId && e.sourceType !== EPF_PENALTY_MOVE_SOURCE_ && e.sourceType !== 'LOAN_PENALTY_WAIVER';
  }).map(function (e) {
    const penalty = e.heads.filter(function (h) { return epfNormalize_(h.account) === 'penaltyincome' && h.side === 'Cr'; })
      .reduce(function (s, h) { return s + h.amount; }, 0);
    const m = moved[e.id] || { ids: [], amount: 0 };
    const left = Math.round((penalty - m.amount) * 100) / 100;
    return penalty > 0.005 ? { entry: e, penalty: Math.max(0, left), taken: Math.round(penalty * 100) / 100, moves: m.ids.length,
      movedBy: left <= 0.005 ? m.ids.join(', ') : '', movedPart: left > 0.005 && m.ids.length ? m.ids.join(', ') : '' } : null;
  }).filter(function (x) { return !!x; });
}

function epfAdminListPenaltyTaken(token) {
  try {
    epfRequireAdmin_(token);
    const rows = epfPenaltyMoveEntries_().map(function (x) {
      const e = x.entry;
      return { journalId: e.id, date: e.date ? Utilities.formatDate(e.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : '',
        memberId: e.memberId, memberName: epfPenaltyMoveMemberName_(e.memberId), source: e.sourceId, sourceType: e.sourceType,
        loanAccountId: e.loanAccountId, reference: e.reference, penalty: x.penalty, taken: x.taken, movedJournal: x.movedBy, movedPart: x.movedPart };
    }).sort(function (a, b) { return (a.movedJournal ? 1 : 0) - (b.movedJournal ? 1 : 0) || String(b.date).split('-').reverse().join('').localeCompare(String(a.date).split('-').reverse().join('')); });
    return { success: true, rows: rows };
  } catch (error) { return { success: false, message: error.message || 'The penalty list could not be loaded.' }; }
}

let epfPenaltyMoveMembers_ = null;
function epfPenaltyMoveMemberName_(memberId) {
  try {
    const members = epfPenaltyMoveMembers_ || (epfPenaltyMoveMembers_ = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records);
    const m = members.find(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
    return m ? String(epfReadCell_(m, 'Full Name') || epfReadCell_(m, 'Member Name') || '').trim() : '';
  } catch (ignore) { return ''; }
}

// Loan Transactions row of a portal loan payment that took this penalty.
function epfPenaltyMoveLoanTx_(txTable, sourceId) {
  const base = String(sourceId || '').trim();
  if (!base) return null;
  return txTable.records.find(function (r) {
    const rem = String(epfReadCell_(r, 'Remarks') || '');
    const i = rem.indexOf('Payment Intimation: ' + base);
    if (i < 0) return false;
    const next = rem.charAt(i + 20 + base.length);
    return (!next || /[\s|,.]/.test(next)) && (Number(epfReadCell_(r, 'Penalty Amount')) || 0) > 0.005 &&
      epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified';
  }) || null;
}

function epfPenaltyMoveMonths_(text, emi, extra) {
  let parsed = {};
  try { parsed = JSON.parse(String(text || '{}')) || {}; } catch (ignore) { parsed = {}; }
  const keys = Object.keys(parsed).filter(function (k) { return /^\d{4}-\d{2}$/.test(k); }).sort();
  let left = extra;
  keys.forEach(function (k) {
    const room = emi > 0 ? Math.max(0, emi - (Number(parsed[k]) || 0)) : left;
    const add = Math.min(room, left);
    if (add > 0) { parsed[k] = Math.round(((Number(parsed[k]) || 0) + add) * 100) / 100; left -= add; }
  });
  return { json: JSON.stringify(parsed), months: keys, unplaced: Math.round(left * 100) / 100 };
}

/**
 * journalId: the Journal entry that credited Penalty Income.
 * amount: optional, at most the penalty in that entry (default all of it).
 * emiMonth: optional yyyy-mm, used only when the payment is not a portal loan
 *           payment (a new loan repayment row is written for it).
 * apply: false = preview only.
 */
function epfAdminMovePenaltyToLoan(token, journalId, amountValue, emiMonth, reasonValue, apply) {
  try {
    const admin = epfRequireAdmin_(token);
    const id = String(epfRequired_(journalId, 'Journal entry')).trim();
    const reason = String(reasonValue || '').trim();
    if (reason.length < 10) throw new Error('Enter a reason of at least 10 characters.');
    const month = String(emiMonth || '').trim();
    if (month && !/^\d{4}-\d{2}$/.test(month)) throw new Error('Enter the EMI month as yyyy-mm (for example 2026-10), or leave it blank.');
    const item = epfPenaltyMoveEntries_().find(function (x) { return x.entry.id === id; });
    if (!item) throw new Error('No late penalty was found in Journal entry ' + id + ' (or that entry was reversed).');
    if (item.movedBy) throw new Error('The penalty in ' + id + ' was already moved to the loan (Journal ' + item.movedBy + ').');
    const e = item.entry;
    const amount = amountValue === '' || amountValue == null ? item.penalty : Math.round(Number(amountValue) * 100) / 100;
    if (!(amount > 0) || amount > item.penalty + 0.005) throw new Error('The amount must be more than 0 and at most the penalty still to move, ₹' + item.penalty.toLocaleString('en-IN') + '.');
    const money = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };

    const txTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
    const tx = epfPenaltyMoveLoanTx_(txTable, e.sourceId);
    const accountId = String(tx ? epfReadCell_(tx, 'Loan Account ID') : e.loanAccountId || '').trim();
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    let loan = accountId ? epfFindOpenMemberLoanByAccount_(loanTable.records, e.memberId, accountId) : null;
    if (!loan && !tx) {
      loan = loanTable.records.find(function (r) {
        return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), e.memberId) && !epfIsFestivalLoan_(r) &&
          ['active', 'open', 'disbursed'].indexOf(epfNormalize_(epfReadCell_(r, 'Loan Status'))) >= 0;
      }) || null;
    }
    if (tx && !loan) loan = loanTable.records.find(function (r) { return String(epfReadCell_(r, 'Loan Account ID') || '').trim() === accountId; }) || null;
    const loanId = loan ? String(epfReadCell_(loan, 'Loan Account ID') || '').trim() : '';
    const principalNow = loan ? Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0 : 0;
    if (loan && amount > principalNow + 0.005) throw new Error('Loan ' + loanId + ' has only ' + money(principalNow) + ' principal outstanding; move at most that amount.');
    const penaltyNow = loan ? Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0 : 0;
    const emi = loan ? Number(epfReadCell_(loan, 'EMI Amount')) || 0 : 0;

    const plan = [];
    plan.push('Journal: new entry ' + EPF_PENALTY_MOVE_SOURCE_ + ' ' + id + '-PM' + (item.moves ? item.moves + 1 : '') + ' · Dr Penalty Income ' + money(amount) + ' · Cr Loans Receivable ' + money(amount) + ' (member ' + e.memberId + ').');
    let months = null;
    if (tx) {
      months = epfPenaltyMoveMonths_(epfReadCell_(tx, 'EMI Month Allocation Details'), emi, amount);
      plan.push('Loan payment ' + epfReadCell_(tx, 'Transaction ID') + ' (' + (epfReadCell_(tx, 'Transaction Type') || 'repayment') + ', payment ' + e.sourceId + '): principal ' +
        money(epfReadCell_(tx, 'Principal Amount')) + ' → ' + money((Number(epfReadCell_(tx, 'Principal Amount')) || 0) + amount) + ', penalty ' +
        money(epfReadCell_(tx, 'Penalty Amount')) + ' → ' + money(Math.max(0, (Number(epfReadCell_(tx, 'Penalty Amount')) || 0) - amount)) +
        (months.months.length ? '; EMI month(s) ' + months.months.join(', ') + ' get the money first' : '') + '.');
    } else if (loan) {
      plan.push('Loan ' + loanId + ': new repayment row dated ' + Utilities.formatDate(e.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + ' for ' + money(amount) + ' principal' + (month ? ' (EMI ' + month + ')' : ' (part payment)') + '.');
    } else {
      plan.push('The member has no open loan in the portal: only the Journal entry above is made (the money goes to the member\'s loan account in the books, Tally-style).');
    }
    if (loan) {
      plan.push('Loan ' + loanId + ': principal outstanding ' + money(principalNow) + ' → ' + money(principalNow - amount) +
        (tx ? '; late penalty pending ' + money(penaltyNow) + ' → ' + money(penaltyNow + amount) + ' (Society to decide: collect or waive)' : '') + '.');
    }
    plan.push('Receipts and the original Journal entry are kept as they are; a note is added to the penalty receipt.');
    const summary = 'Move ' + money(amount) + ' of late penalty (' + e.memberId + (e.sourceId ? ', ' + e.sourceId : '') + ') to the loan' + (loanId ? ' ' + loanId : '') + '.';
    if (!apply) return { success: true, preview: true, summary: summary, changes: plan, needsMonth: !tx && !!loan, penalty: item.penalty };

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const again = epfPenaltyMoveEntries_().find(function (x) { return x.entry.id === id; });
      if (!again || again.moves !== item.moves) throw new Error('Another administrator changed this penalty just now. Reload the list.');
      const today = new Date();
      const note = 'Penalty ' + money(amount) + ' moved to loan EMI by ' + admin.userId + ' on ' + Utilities.formatDate(today, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + ' · ' + reason;
      const newJournal = epfJournalPost_({
        sourceType: EPF_PENALTY_MOVE_SOURCE_, sourceId: id + '-PM' + (item.moves ? item.moves + 1 : ''), date: today, memberId: e.memberId, loanAccountId: loanId,
        description: 'Late penalty moved to loan EMI (from ' + id + (e.sourceId ? ', ' + e.sourceId : '') + ')', preparedBy: admin.userId,
        paymentMode: 'Administrator adjustment', reference: e.reference,
        lines: [
          { accountName: 'Penalty Income', debit: amount, credit: 0, description: 'Penalty not yet decided by the Society; moved to the loan · ' + reason.slice(0, 120) },
          { accountName: 'Loans Receivable', debit: 0, credit: amount, description: 'Loan EMI / principal of ' + e.memberId + (loanId ? ' (' + loanId + ')' : '') }
        ]
      }, true);
      let txId = '';
      if (tx) {
        txId = String(epfReadCell_(tx, 'Transaction ID') || '').trim();
        const num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; };
        epfSetRecordFields_(txTable, tx, {
          'Principal Amount': Math.round((num(tx, 'Principal Amount') + amount) * 100) / 100,
          'Penalty Amount': Math.max(0, Math.round((num(tx, 'Penalty Amount') - amount) * 100) / 100),
          'New Outstanding Principal': Math.round((num(tx, 'New Outstanding Principal') - amount) * 100) / 100,
          'New Outstanding Penalty': Math.round((num(tx, 'New Outstanding Penalty') + amount) * 100) / 100,
          'EMI Month Allocation Details': months.json,
          'Remarks': String(epfReadCell_(tx, 'Remarks') || '') + ' | ' + note + ' · Journal ' + newJournal
        });
        const ledger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, true);
        const lrow = ledger.records.find(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim() === txId; });
        if (lrow) epfSetRecordFields_(ledger, lrow, {
          'Principal Repaid': Math.round((num(lrow, 'Principal Repaid') + amount) * 100) / 100,
          'Penalty Paid': Math.max(0, Math.round((num(lrow, 'Penalty Paid') - amount) * 100) / 100),
          'Outstanding Principal After': Math.round((num(lrow, 'Outstanding Principal After') - amount) * 100) / 100,
          'Outstanding Penalty After': Math.round((num(lrow, 'Outstanding Penalty After') + amount) * 100) / 100,
          'Remarks': String(epfReadCell_(lrow, 'Remarks') || '') + ' | ' + note
        });
        const piBase = e.sourceId.replace(/-S\d+$/, '');
        const alloc = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
        const arow = alloc.sheet ? alloc.records.find(function (r) { return [e.sourceId, piBase].indexOf(String(epfReadCell_(r, 'Intimation ID') || '').trim()) >= 0 && num(r, 'Penalty Amount') > 0.005; }) : null;
        if (arow) epfSetRecordFields_(alloc, arow, {
          'Principal Amount': Math.round((num(arow, 'Principal Amount') + amount) * 100) / 100,
          'Penalty Amount': Math.max(0, Math.round((num(arow, 'Penalty Amount') - amount) * 100) / 100)
        });
      } else if (loan) {
        txId = epfNewId_('LTX');
        epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['EMI Months', 'EMI Month Allocation Details']);
        const monthJson = month ? JSON.stringify((function () { const o = {}; o[month] = amount; return o; })()) : '{}';
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, {
          'Transaction ID': txId, 'Loan Account ID': loanId, 'Member ID': e.memberId, 'Transaction Date': e.date,
          'Transaction Type': month ? 'EMI Payment' : 'Part Payment', 'EMI Month': month, 'EMI Months': month,
          'EMI Month Allocation Details': monthJson, 'Principal Amount': amount, 'Interest Amount': 0, 'Penalty Amount': 0,
          'Penalty Due': 0, 'Total Amount': amount, 'Receipt Number': '', 'Payment Mode': 'Moved from penalty',
          'Bank/UPI Reference': e.reference, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
          'Accounting Status': 'POSTED', 'Accounting Reference': newJournal,
          'New Outstanding Principal': Math.round((principalNow - amount) * 100) / 100,
          'New Outstanding Interest': Number(epfReadCell_(loan, 'Outstanding Interest')) || 0, 'New Outstanding Penalty': penaltyNow,
          'Remarks': note + ' · from Journal ' + id + (e.sourceId ? ' (' + e.sourceId + ')' : '')
        });
        epfWriteLoanAccountLedgerEntry_({
          'Ledger Entry ID': txId, 'Loan Account ID': loanId, 'Application ID': epfReadCell_(loan, 'Application ID') || '',
          'Member ID': e.memberId, 'Loan Type': epfReadCell_(loan, 'Loan Type') || '', 'Entry Type': 'REPAYMENT',
          'Transaction Date': e.date, 'Principal Disbursed': 0, 'Principal Repaid': amount, 'Interest Paid': 0,
          'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': amount,
          'Outstanding Principal After': Math.round((principalNow - amount) * 100) / 100,
          'Outstanding Interest After': Number(epfReadCell_(loan, 'Outstanding Interest')) || 0, 'Outstanding Penalty After': penaltyNow,
          'Receipt Number': '', 'Payment Mode': 'Moved from penalty', 'Bank/UPI Reference': e.reference,
          'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': note
        }, true);
      }
      if (loan) {
        const fresh = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
        const row = fresh.records.find(function (r) { return r._rowNumber === loan._rowNumber; });
        const upd = {};
        const col = epfReadCell_(row, 'Outstanding Principal') !== '' && epfReadCell_(row, 'Outstanding Principal') != null ? 'Outstanding Principal' : 'Principal Outstanding';
        upd[col] = Math.round(((Number(epfReadCell_(row, col)) || 0) - amount) * 100) / 100;
        if (tx) upd['Outstanding Penalty'] = Math.round(((Number(epfReadCell_(row, 'Outstanding Penalty')) || 0) + amount) * 100) / 100;
        epfSetRecordFields_(fresh, row, upd);
      }
      const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, true);
      receipts.records.forEach(function (r) {
        if (String(epfReadCell_(r, 'Account Head') || '').trim() !== 'Late Payment Penalty') return;
        const rem = String(epfReadCell_(r, 'Remarks') || '');
        if (!e.sourceId || rem.indexOf(e.sourceId) < 0) return;
        epfSetRecordFields_(receipts, r, { 'Remarks': rem + ' | ' + note + ' · Journal ' + newJournal });
      });
      epfEnsurePaymentReverificationLog_();
      epfAppendRecordUnlocked_('Payment Reverification Log', { 'Log ID': epfNewId_('PRV'), 'Record ID': e.sourceId || id, 'Record Source': 'JOURNAL',
        'Member ID': e.memberId, 'Payment Purpose': 'Late penalty moved to loan EMI',
        'Reverification Decision': 'PENALTY MOVED TO LOAN', 'Administrator Remarks': money(amount) + ' from Journal ' + id + ' to ' + (loanId || 'loan account') + ' · Journal ' + newJournal + (txId ? ' · ' + txId : '') + ' · ' + reason,
        'Reviewed By': admin.userId, 'Reviewed At': today });
      SpreadsheetApp.flush();
      return { success: true, message: summary.replace(/^Move/, 'Moved') + ' Journal ' + newJournal + (txId ? ', loan record ' + txId : '') + '.' + (tx ? ' The penalty is pending again until the Society decides.' : '') };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error.message || 'The penalty could not be moved.' }; }
}
