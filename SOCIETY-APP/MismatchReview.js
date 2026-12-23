/*
 * Mismatch & Duplicate Review (administrators).
 *
 * Compares each member's opening balances in the Members tab with the Tally
 * closing balances held in "Finance Tally Opening Import", finds loans counted
 * twice (a Tally opening that is not linked to the open portal loan) and
 * duplicate receipts, and lets an administrator resolve each case with one of:
 *   EDIT      type the correct opening value
 *   TRANSFER  move an amount to another account (journal entry, and a
 *             "payable to member" credit for an overpaid loan)
 *   REMOVE    take out a value that is not in Tally, or void a duplicate
 *             receipt through the existing "Void accepted payment" routine
 *   LINK      link the Tally loan opening to the open portal loan account
 *   KEEP      accept the difference as it is
 * Loans counted twice whose amounts are exactly equal can be linked together
 * (epfAdminLinkEqualLoans); each one is logged like a single LINK.
 * Every action needs a reason and is written to "Mismatch Resolution Log".
 *
 * Sign rules of "Finance Tally Opening Import" (Source Balance):
 *   SHARE  positive = share capital held by the member
 *   LOAN   negative = amount the member owes; positive = member overpaid
 *   FD     negative = deposit payable to the member
 * A share in the Members tab is a count of Rs 100 shares.
 */

const EPF_MISMATCH_LOG_ = 'Mismatch Resolution Log';
const EPF_MISMATCH_LOG_HEADERS_ = ['Resolution ID', 'Case Key', 'Fingerprint', 'Member ID', 'Item', 'Action', 'Field Changed',
  'Old Value', 'New Value', 'Transfer To', 'Amount', 'Journal Entry ID', 'Credit ID', 'Voided Intimation ID', 'Reason',
  'Resolved By', 'Resolved At'];
const EPF_MISMATCH_SHARE_VALUE_ = 100;
const EPF_MISMATCH_TARGETS_ = {
  'PAYABLE': 'Payable to Members',
  'SHARE_FEE': 'Share Fee Income',
  'MEMBERSHIP_FEE': 'Membership Fee Income',
  'PROCESSING_FEE': 'Loan Processing Fee Income',
  'INTEREST': 'Interest on Loan Income',
  'SUSPENSE': 'Suspense Account'
};


// Set only while the Duplicate Review voids a payment: lets the void go ahead when the duplicate
// never reached the Journal (nothing to reverse). Always cleared straight after.
var EPF_VOID_ALLOW_MISSING_JOURNAL_ = ''; // also lets a rejected/withdrawn payment's leftover receipts be voided

function epfMismatchNum_(value) {
  if (value === '' || value == null) return null;
  const n = Number(String(value).replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : null;
}

function epfMismatchRound_(value) { return Math.round((Number(value) || 0) * 100) / 100; }

function epfEnsureMismatchLog_() {
  const spreadsheet = epfGetSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(EPF_MISMATCH_LOG_);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(EPF_MISMATCH_LOG_);
    sheet.getRange(1, 1, 1, EPF_MISMATCH_LOG_HEADERS_.length).setValues([EPF_MISMATCH_LOG_HEADERS_]).setFontWeight('bold').setBackground('#0B3B70').setFontColor('#FFFFFF').setWrap(true);
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_MISMATCH_LOG_, EPF_MISMATCH_LOG_HEADERS_);
}

// Tally balances by member, read from the portal's own Tally opening import.
function epfMismatchTallyBalances_() {
  const out = {};
  let table = { records: [] };
  try { table = epfReadTable_('Finance Tally Opening Import', false); } catch (ignore) {}
  table.records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    const type = String(epfReadCell_(row, 'Account Type') || '').trim().toUpperCase();
    const source = epfMismatchNum_(epfReadCell_(row, 'Source Balance'));
    if (!id || source == null || ['SHARE', 'LOAN', 'FD'].indexOf(type) < 0) return;
    const entry = out[id] || (out[id] = { share: 0, loan: 0, fd: 0, ledgers: { SHARE: [], LOAN: [], FD: [] } });
    if (type === 'SHARE') entry.share += source;
    if (type === 'LOAN') entry.loan += -source;
    if (type === 'FD') entry.fd += -source;
    entry.ledgers[type].push(String(epfReadCell_(row, 'Ledger Name') || '').trim());
  });
  return out;
}

function epfMismatchResolvedKeys_() {
  const resolved = {};
  let table = { records: [] };
  try { table = epfReadTable_(EPF_MISMATCH_LOG_, false); } catch (ignore) {}
  table.records.forEach(function (row) {
    const key = String(epfReadCell_(row, 'Case Key') || '').trim();
    const print = String(epfReadCell_(row, 'Fingerprint') || '').trim();
    if (key) resolved[key + '|' + print] = true;
  });
  return resolved;
}

// Builds the open case list. Every case carries the actions allowed for it.
function epfMismatchCases_() {
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const tally = epfMismatchTallyBalances_();
  const resolved = epfMismatchResolvedKeys_();
  const cases = [];
  const add = function (c) {
    c.fingerprint = [c.portalValue, c.tallyValue].map(function (v) { return v == null ? '' : epfMismatchRound_(v).toFixed(2); }).join('/');
    if (resolved[c.key + '|' + c.fingerprint]) return;
    cases.push(c);
  };
  members.forEach(function (m) {
    const id = String(epfReadCell_(m, 'Member ID') || '').trim();
    if (!id) return;
    const status = epfNormalize_(epfReadCell_(m, 'Membership Status'));
    if (status === 'notamember') return;
    const name = String(epfReadCell_(m, 'Full Name') || '').trim();
    const t = tally[id] || { share: 0, loan: 0, fd: 0, ledgers: { SHARE: [], LOAN: [], FD: [] } };
    const shareCount = epfMismatchNum_(epfReadCell_(m, 'Opening Share Balance'));
    const loanOpening = epfMismatchNum_(epfReadCell_(m, 'Loan Outstanding Balance'));
    const shareValue = shareCount == null ? null : shareCount * EPF_MISMATCH_SHARE_VALUE_;
    const tShare = epfMismatchRound_(t.share), tLoan = epfMismatchRound_(t.loan);

    if (shareValue != null && Math.abs(shareValue - tShare) > 0.5) {
      const notInTally = Math.abs(tShare) < 0.005;
      add({ key: 'SHARE|' + id, type: 'SHARE', memberId: id, name: name, item: 'Share opening',
        portalValue: shareValue, tallyValue: tShare, ledgers: t.ledgers.SHARE.join(', '),
        meaning: notInTally ? 'The portal has shares that are not in Tally.' :
          'Portal ' + shareCount + ' shares of Rs 100; the Tally share ledger differs by Rs ' + epfMismatchRound_(tShare - shareValue).toFixed(2) + '.',
        proposed: notInTally ? 'REMOVE' : (Math.abs(tShare - shareValue) < EPF_MISMATCH_SHARE_VALUE_ && tShare > shareValue ? 'TRANSFER' : 'EDIT'),
        proposedTarget: 'SHARE_FEE', proposedAmount: epfMismatchRound_(Math.abs(tShare - shareValue)),
        actions: notInTally ? ['REMOVE', 'EDIT', 'KEEP'] : ['TRANSFER', 'EDIT', 'KEEP'] });
    }
    if (loanOpening != null && Math.abs(loanOpening - tLoan) > 0.5) {
      const overpaid = tLoan < -0.005;
      const notInTally = Math.abs(tLoan) < 0.005;
      add({ key: 'LOAN|' + id, type: 'LOAN', memberId: id, name: name, item: 'Loan opening',
        portalValue: loanOpening, tallyValue: tLoan, ledgers: t.ledgers.LOAN.join(', '),
        meaning: overpaid ? 'Tally loan ledger is in credit by Rs ' + (-tLoan).toFixed(2) + ': the member overpaid. The portal shows it as an amount owed.' :
          (notInTally ? 'The portal has a loan opening that is not in Tally.' : 'The portal loan opening differs from Tally.'),
        proposed: overpaid ? 'TRANSFER' : (notInTally ? 'REMOVE' : 'EDIT'),
        proposedTarget: 'PAYABLE', proposedAmount: overpaid ? epfMismatchRound_(-tLoan) : null,
        actions: overpaid ? ['TRANSFER', 'EDIT', 'KEEP'] : (notInTally ? ['REMOVE', 'EDIT', 'KEEP'] : ['EDIT', 'KEEP']) });
    }
    const link = String(epfReadCell_(m, 'Regular Loan Snapshot Transferred To') || '').trim();
    const open = loans.filter(function (l) {
      return epfMemberIdMatches_(epfReadCell_(l, 'Member ID'), id) && typeof epfLoanIsOpen_ === 'function' && epfLoanIsOpen_(l) &&
        !(typeof epfIsFestivalLoan_ === 'function' && epfIsFestivalLoan_(l));
    });
    if (!link && loanOpening != null && loanOpening > 0 && open.length) {
      const ids = open.map(function (l) { return String(epfReadCell_(l, 'Loan Account ID') || '').trim(); }).filter(Boolean);
      const opening = open.length === 1 ? epfMismatchLoanOpening_(open[0]) : null;
      const linkNote = epfMismatchLinkNote_(ids, loanOpening, t.ledgers.LOAN.length ? t.loan : null, opening);
      add({ linkReady: !linkNote, linkNote: linkNote, accountOpening: opening ? opening.amount : null,  key: 'TWICE|' + id, type: 'TWICE', memberId: id, name: name, item: 'Loan counted twice',
        portalValue: loanOpening, tallyValue: tLoan, ledgers: t.ledgers.LOAN.join(', '), loanAccounts: ids,
        meaning: 'The Tally opening and portal loan ' + ids.join(', ') + ' are not linked, so the summary counts two loans.',
        proposed: 'LINK', actions: ['LINK', 'KEEP'] });
    }
  });
  epfMismatchDuplicateReceipts_().forEach(add);
  return cases;
}

// What a loan account was opened with, on Tally's own figure: a later correction of a Tally receipt is taken out again.
function epfMismatchLoanOpening_(loan) {
  const amount = epfMismatchNum_(epfReadCell_(loan, 'Opening Principal'));
  return { amount: amount == null ? null : epfMismatchRound_(amount - (epfMismatchNum_(epfReadCell_(loan, 'Opening Correction Amount')) || 0)),
    date: epfParseLoanDate_(epfReadCell_(loan, 'Opening Balance Date')) };
}

// Why a loan counted twice may not be linked together with the others ('' = it may). The Members opening,
// the Tally ledger and the opening of the only open loan account must be equal to the paisa.
function epfMismatchLinkNote_(ids, memberOpening, tallyLoan, opening) {
  if (ids.length !== 1 || !opening) return 'The member has more than one open loan account: choose the one to link.';
  if (tallyLoan == null) return 'No Tally loan ledger was found for this member.';
  if (epfMismatchRound_(memberOpening) !== epfMismatchRound_(tallyLoan)) return 'The portal opening and Tally are not equal.';
  if (opening.amount == null || !opening.date) return 'The opening balance is not recorded on ' + ids[0] + ', so the amounts cannot be compared.';
  if (opening.date.getTime() > new Date(2026, 9, 1).getTime()) return ids[0] + ' has an opening balance dated after 01-10-2026: check that it is the same loan.';
  if (opening.amount !== epfMismatchRound_(tallyLoan)) return ids[0] + ' was opened with Rs ' + opening.amount.toFixed(2) + ', which is not equal to Tally.';
  return '';
}

// Receipts posted more than once for the same member and bank reference: one case per payment pair,
// listing every head (share fee, share contribution, ...) and the status of each payment intimation.
function epfMismatchDuplicateReceipts_() {
  const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (r) {
    const st = epfNormalize_(epfReadCell_(r, 'Verification Status'));
    const acc = epfNormalize_(epfReadCell_(r, 'Accounting Status'));
    return st.indexOf('void') < 0 && acc.indexOf('revers') < 0 && acc.indexOf('void') < 0;
  });
  const piTable = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
  const piInfo = {};
  (piTable.records || []).forEach(function (r) {
    const id = String(epfReadCell_(r, 'Intimation ID') || '').trim();
    if (id) piInfo[id] = { status: String(epfReadCell_(r, 'Verification Status') || '').trim(), notice: String(epfReadCell_(r, 'Member Notice Status') || (String(epfReadCell_(r, 'Member Correction Closure Status') || '').trim().toUpperCase() === 'CLOSED_CORRECTED_SEPARATELY' ? 'CLOSED_BY_MEMBER' : '')).trim() };
  });
  const piOf = function (r) {
    const m = String(epfReadCell_(r, 'Remarks') || '').match(/Intimation ID:\s*([A-Za-z0-9-]+)/);
    return m ? m[1].replace(/-S\d+$/, '') : '';
  };
  const groups = {};
  receipts.forEach(function (r) {
    const ref = String(epfReadCell_(r, 'Bank/UPI Reference') || '').trim();
    const head = String(epfReadCell_(r, 'Account Head') || '').trim();
    const id = String(epfReadCell_(r, 'Member ID') || '').trim();
    if (!ref || !head || !id || /^member payment credit/i.test(head)) return;
    const k = id + '|' + ref;
    (groups[k] || (groups[k] = [])).push(r);
  });
  const out = [];
  Object.keys(groups).forEach(function (k) {
    const rows = groups[k];
    const heads = {};
    rows.forEach(function (r) { const h = epfNormalize_(epfReadCell_(r, 'Account Head')); heads[h] = (heads[h] || 0) + 1; });
    if (!Object.keys(heads).some(function (h) { return heads[h] > 1; })) return; // each head once: not a duplicate
    const parts = k.split('|'), id = parts[0], ref = parts[1];
    const pis = [];
    rows.forEach(function (r) { const pi = piOf(r); if (pi && pis.indexOf(pi) < 0) pis.push(pi); });
    const inactive = function (pi) {
      const info = piInfo[pi] || {};
      return /reject|withdraw|cancel|delet|return|correction/i.test(info.status || '') || epfNormalize_(info.notice || '') === 'closedbymember';
    };
    const statusText = function (pi) {
      const info = piInfo[pi];
      if (!info) return 'not found in Payment Intimations';
      return (info.status || 'no status') + (epfNormalize_(info.notice || '') === 'closedbymember' ? ', closed by the member' : '');
    };
    const rejected = pis.filter(inactive);
    const latestDate = function (pi) {
      return rows.filter(function (r) { return piOf(r) === pi; }).reduce(function (m, r) { const d = new Date(epfReadCell_(r, 'Transaction Date')); return isNaN(d) ? m : Math.max(m, d.getTime()); }, 0);
    };
    const later = pis.slice().sort(function (a, b) { return latestDate(b) - latestDate(a) || (a < b ? 1 : -1); })[0] || '';
    const target = rejected[0] || (pis.length > 1 ? later : '');
    const member = epfGetMemberRecord_(id) || {};
    const total = rows.reduce(function (s, r) { return s + (Number(epfReadCell_(r, 'Amount')) || 0); }, 0);
    let meaning;
    if (pis.length < 2) meaning = 'The same bank reference ' + ref + ' appears on ' + rows.length + ' receipts' + (pis.length ? ' that all come from one payment (' + pis[0] + ')' : ' with no linked payment') + '. Voiding that payment would also remove the genuine receipt, so correct the extra receipt in the Receipts sheet, then Keep.';
    else if (rejected.length) meaning = 'Payment ' + rejected.join(', ') + ' is ' + statusText(rejected[0]) + ', but its receipts are still counted in the Society books. Remove it to finish the rejection; the other payment stays.';
    else meaning = 'Bank reference ' + ref + ' was accepted ' + pis.length + ' times (' + pis.join(', ') + '). Remove the later duplicate; the first payment stays.';
    out.push({ key: 'DUP|' + k, type: 'DUPLICATE', memberId: id, name: String(epfReadCell_(member, 'Full Name') || ''),
      item: 'Duplicate payment, bank reference ' + ref,
      portalValue: total, tallyValue: null,
      receipts: rows.map(function (r) { return { number: String(epfReadCell_(r, 'Receipt Number') || ''), date: epfToClientValue_(epfReadCell_(r, 'Transaction Date')), head: String(epfReadCell_(r, 'Account Head') || ''), intimation: piOf(r), amount: Number(epfReadCell_(r, 'Amount')) || 0 }; }),
      intimations: pis.length > 1 ? pis : [],
      intimationInfo: pis.map(function (pi) { return { id: pi, status: statusText(pi), rejected: inactive(pi) }; }),
      proposedIntimation: target,
      meaning: meaning,
      proposed: pis.length > 1 ? 'REMOVE' : 'KEEP', actions: pis.length > 1 ? ['REMOVE', 'KEEP'] : ['KEEP'] });
  });
  return out;
}

function epfAdminGetMismatchReview(token) {
  try {
    epfRequireAdmin_(token);
    const cases = epfMismatchCases_();
    const targets = Object.keys(EPF_MISMATCH_TARGETS_).map(function (k) { return { value: k, label: EPF_MISMATCH_TARGETS_[k] }; });
    return { success: true, cases: JSON.parse(JSON.stringify(cases)), targets: targets };
  } catch (error) {
    return { success: false, message: error.message || 'The mismatch review could not be loaded.' };
  }
}

/*
 * input: { key, fingerprint, action, value, target, amount, intimationId, reason }
 */
function epfAdminResolveMismatch(token, input) {
  let lock = null;
  try {
    const admin = epfRequireAdmin_(token);
    const req = input || {};
    const reason = epfLimit_(epfRequired_(req.reason, 'Reason'), 500, 'Reason');
    const action = String(req.action || '').trim().toUpperCase();
    const c = epfMismatchCases_().find(function (x) { return x.key === req.key; });
    if (!c) throw new Error('This case is no longer open. Reload the list.');
    if (req.fingerprint && c.fingerprint !== req.fingerprint) throw new Error('The balances for this case changed since the list was loaded. Reload the list.');
    if (c.actions.indexOf(action) < 0) throw new Error('That action is not allowed for this case.');

    // Voiding a duplicate payment uses the portal's own routine, which takes its own lock.
    if (c.type === 'DUPLICATE' && action === 'REMOVE') {
      const pi = String(req.intimationId || '').trim();
      if (c.intimations.indexOf(pi) < 0) throw new Error('Choose which payment intimation to void.');
      let res;
      EPF_VOID_ALLOW_MISSING_JOURNAL_ = pi;
      try { res = epfVoidVerifiedPaymentRecord(token, pi, 'INTIMATION', 'Duplicate receipt (Mismatch review): ' + reason); }
      finally { EPF_VOID_ALLOW_MISSING_JOURNAL_ = ''; }
      if (!res || !res.success) throw new Error(res && res.message || 'The payment could not be voided.');
      epfMismatchLog_({ c: c, action: action, field: 'Payment Intimation', oldValue: pi, newValue: 'VOIDED', journalId: res.reversalJournalId || '', intimationId: pi, reason: reason, admin: admin });
      return { success: true, message: 'Duplicate payment ' + pi + ' was voided. ' + (res.message || '') };
    }

    lock = LockService.getScriptLock();
    lock.waitLock(15000);
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Regular Loan Snapshot Transferred To', 'Regular Loan Snapshot Transfer Date']);
    const member = table.records.find(function (r) { return String(epfReadCell_(r, 'Member ID') || '').trim() === c.memberId; });
    if (!member && c.type !== 'DUPLICATE') throw new Error('Member ' + c.memberId + ' was not found in Members.');
    const field = c.type === 'SHARE' ? 'Opening Share Balance' : 'Loan Outstanding Balance';
    const oldValue = member ? epfReadCell_(member, field) : '';
    let msg = '', newValue = '', journalId = '', creditId = '', targetLabel = '', amount = '';

    if (action === 'KEEP') {
      msg = 'Recorded as accepted. The values were not changed.';
    } else if (action === 'LINK') {
      const account = c.loanAccounts.length === 1 ? c.loanAccounts[0] : String(req.value || '').trim();
      if (c.loanAccounts.indexOf(account) < 0) throw new Error('Choose the loan account to link.');
      newValue = epfMismatchLinkMember_(table, member, account);
      msg = 'The Tally opening is now linked to ' + account + '. The member sees one loan.';
    } else if (action === 'EDIT') {
      const v = epfMismatchNum_(req.value);
      if (v == null || v < 0) throw new Error('Enter a correct value of 0 or more.');
      if (c.type === 'SHARE' && !Number.isInteger(v)) throw new Error('Share opening is a whole number of shares.');
      epfSetRecordFields_(table, member, (function () { const o = {}; o[field] = v; return o; })());
      newValue = v;
      msg = field + ' changed from ' + oldValue + ' to ' + v + '.';
    } else if (action === 'REMOVE') {
      if (Math.abs(Number(c.tallyValue) || 0) > 0.005) throw new Error('Tally has this balance: transfer or edit instead of remove.');
      epfSetRecordFields_(table, member, (function () { const o = {}; o[field] = 0; return o; })());
      newValue = 0;
      msg = field + ' set to 0 (value was not in Tally).';
    } else if (action === 'TRANSFER') {
      const targetKey = String(req.target || '').trim().toUpperCase();
      targetLabel = EPF_MISMATCH_TARGETS_[targetKey];
      if (!targetLabel) throw new Error('Choose where to transfer the amount.');
      amount = epfMismatchRound_(epfMismatchNum_(req.amount));
      if (!(amount > 0)) throw new Error('Enter the amount to transfer.');
      const tallyAbs = Math.abs(Number(c.tallyValue) || 0);
      const diffAbs = Math.abs((Number(c.tallyValue) || 0) - (Number(c.portalValue) || 0));
      if (c.type === 'LOAN' && c.tallyValue < 0) {
        if (Math.abs(amount - tallyAbs) > 0.005) throw new Error('Transfer the full credit of Rs ' + tallyAbs.toFixed(2) + ', so no balance stays in credit.');
        epfSetRecordFields_(table, member, { 'Loan Outstanding Balance': 0 });
        newValue = 0;
      } else if (amount > diffAbs + 0.005) {
        throw new Error('The transfer is more than the difference of Rs ' + diffAbs.toFixed(2) + '.');
      }
      const fromAccount = c.type === 'SHARE' ? 'Share Capital' : 'Loans and Advances';
      // Overpaid loan: the credit on the loan ledger moves to the payable account.
      const lines = (c.type === 'LOAN' && c.tallyValue < 0)
        ? [{ accountName: fromAccount, debit: amount, credit: 0 }, { accountName: targetLabel, debit: 0, credit: amount }]
        : (c.type === 'SHARE'
          ? [{ accountName: fromAccount, debit: amount, credit: 0 }, { accountName: targetLabel, debit: 0, credit: amount }]
          : [{ accountName: targetLabel, debit: amount, credit: 0 }, { accountName: fromAccount, debit: 0, credit: amount }]);
      journalId = epfJournalPost_({ sourceType: 'MISMATCH_TRANSFER', sourceId: epfNewId_('MMT'), memberId: c.memberId, date: new Date(),
        description: c.item + ' transfer to ' + targetLabel + ': ' + reason, preparedBy: admin.userId, lines: lines }, true);
      if (targetKey === 'PAYABLE') {
        epfEnsurePaymentCreditSheet_();
        creditId = epfNewId_('PCR');
        epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, {
          'Credit ID': creditId, 'Member ID': c.memberId, 'Payment Category': c.type === 'LOAN' ? 'Loan Overpayment' : 'Amount Payable',
          'Original Payment Category': c.item, 'Initial Credit Amount': amount, 'Remaining Credit Amount': amount, 'Applied Credit Amount': 0,
          'Credit Status': 'AVAILABLE', 'Created At': new Date(), 'Created By': admin.userId,
          'Remarks': 'Mismatch review transfer (journal ' + journalId + '): ' + reason });
      }
      msg = 'Rs ' + amount.toFixed(2) + ' transferred to ' + targetLabel + ' (journal ' + journalId + (creditId ? ', credit ' + creditId : '') + ').' +
        (c.type === 'SHARE' ? ' Pass the same journal in Tally.' : '');
    }
    epfMismatchLog_({ c: c, action: action, field: action === 'KEEP' ? '' : (action === 'LINK' ? 'Regular Loan Snapshot Transferred To' : field),
      oldValue: oldValue, newValue: newValue, target: targetLabel, amount: amount, journalId: journalId, creditId: creditId, reason: reason, admin: admin });
    return { success: true, message: msg };
  } catch (error) {
    return { success: false, message: error.message || 'The case could not be resolved.' };
  } finally {
    if (lock) lock.releaseLock();
  }
}

// Links the Tally opening of one member to the loan account; returns the text for the log.
function epfMismatchLinkMember_(table, member, account) {
  const date = epfReadCell_(member, 'Loan Outstanding As Of Date') || new Date();
  epfSetRecordFields_(table, member, { 'Regular Loan Snapshot Transferred To': account, 'Regular Loan Snapshot Transfer Date': date });
  return 'Linked to ' + account;
}

/*
 * Links the ticked loans counted twice in one go. input: { items: [{ key, fingerprint, account }], reason }
 * Every case is worked out again here; one that is no longer open or no longer equal is left as it is and
 * returned in "skipped" with the reason. Only links are written: no amount, Journal entry or email.
 */
function epfAdminLinkEqualLoans(token, input) {
  let lock = null;
  const done = [], skipped = [];
  try {
    const admin = epfRequireAdmin_(token);
    const req = input || {};
    const reason = epfLimit_(epfRequired_(req.reason, 'Reason'), 500, 'Reason');
    const items = Array.isArray(req.items) ? req.items : [];
    if (!items.length) throw new Error('Tick at least one loan.');
    lock = LockService.getScriptLock();
    lock.waitLock(15000);
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Regular Loan Snapshot Transferred To', 'Regular Loan Snapshot Transfer Date']);
    epfEnsureMismatchLog_();
    const cases = epfMismatchCases_().filter(function (c) { return c.type === 'TWICE'; }), seen = {};
    items.forEach(function (item) {
      const key = String(item && item.key || '');
      if (seen[key]) return;
      seen[key] = true;
      const found = cases.filter(function (x) { return x.key === key; }), c = found[0];
      const rows = c ? table.records.filter(function (r) { return String(epfReadCell_(r, 'Member ID') || '').trim() === c.memberId; }) : [];
      const why = !c ? 'This case is no longer open.' :
        (found.length > 1 || rows.length !== 1 ? 'The member is in the Members sheet more than once.' :
        (c.linkNote || (c.fingerprint !== item.fingerprint || c.loanAccounts[0] !== item.account ? 'The balances changed since the list was loaded.' : '')));
      if (why) { skipped.push({ key: key, memberId: c ? c.memberId : key.split('|')[1] || '', name: c ? c.name : '', reason: why }); return; }
      const oldValue = epfReadCell_(rows[0], 'Loan Outstanding Balance');
      const newValue = epfMismatchLinkMember_(table, rows[0], c.loanAccounts[0]);
      done.push(key);
      epfMismatchLog_({ c: c, action: 'LINK', field: 'Regular Loan Snapshot Transferred To', oldValue: oldValue, newValue: newValue, reason: reason, admin: admin }, true);
    });
    return { success: true, done: done, skipped: skipped, message: (done.length ? done.length + ' loan(s) linked. Each of these members now sees one loan.' : 'No loan was linked.') + (skipped.length ? ' ' + skipped.length + ' left as they were.' : '') };
  } catch (error) {
    return { success: false, done: done, skipped: skipped, message: (done.length ? done.length + ' loan(s) were linked, then it stopped: ' : '') + (error.message || 'The loans could not be linked.') };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function epfMismatchLog_(o, sheetReady) {
  if (!sheetReady) epfEnsureMismatchLog_();
  epfAppendRecordUnlocked_(EPF_MISMATCH_LOG_, {
    'Resolution ID': epfNewId_('MMR'), 'Case Key': o.c.key, 'Fingerprint': o.c.fingerprint, 'Member ID': o.c.memberId,
    'Item': o.c.item, 'Action': o.action, 'Field Changed': o.field || '', 'Old Value': o.oldValue == null ? '' : o.oldValue,
    'New Value': o.newValue == null ? '' : o.newValue, 'Transfer To': o.target || '', 'Amount': o.amount || '',
    'Journal Entry ID': o.journalId || '', 'Credit ID': o.creditId || '', 'Voided Intimation ID': o.intimationId || '',
    'Reason': o.reason, 'Resolved By': o.admin.userId, 'Resolved At': new Date()
  });
}
