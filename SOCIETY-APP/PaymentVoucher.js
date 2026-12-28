/**
 * Payment vouchers (owner, 28-12-2026; both apps, same file). Screen: PaymentVoucherUI.html.
 *
 * Every payment of the Society gets a voucher on the letterhead. A bank payment gets a payment challan as well (bank's copy and
 * Society's copy, a page each), and a cheque of ₹5 lakh or more the Positive Pay (PPS) form for PNB. All are made as PDFs when they
 * are opened; nothing is stored in Drive.
 *
 *   Admin-1 prepares the voucher before the money goes, on the payout page of the loan or on Payment Vouchers.
 *   Admin-2 or the Audit Cell approves, also many in one press. A payment never waits for the approval.
 *   A voucher posts nothing to the books for PNB: the bank statement stays the record (StatementFirst.js) and the voucher is
 *   joined to the payment by itself. Cash and KCC have no statement here, so "Paid: record it" posts those.
 *   A payment in the books without a voucher gets one: from 28-12-2026 by itself, earlier ones in one press.
 *
 * Sheet Payment Vouchers: one row for each voucher; never deleted. Status PREPARED -> PAID, or CANCELLED.
 * Voucher number PV/26-27/P0001: financial year, letter of the app (two apps write into one sheet), running number.
 *
 * PPS: PNB takes a cheque of ₹5 lakh or more in clearing only when its details were given at least one working day before
 * (https://ppay.pnb.bank.in/PPS_Content_Website.pdf); from ₹50,000 it is the customer's choice. Online transfers have no PPS.
 */
const EPF_VCH_SHEET_ = 'Payment Vouchers';
// No name with "paid" or "fee" for a date: epfReadCell_ would turn it into a number.
const EPF_VCH_HEADERS_ = ['Voucher Number', 'Voucher Date', 'Kind', 'Payee', 'Member ID', 'Payee Bank', 'Payee Account', 'Payee IFSC', 'Account Head', 'Particulars', 'Amount', 'Pay From', 'Mode', 'Cheque Number', 'Cheque Alpha', 'Cheque Date', 'Name on Cheque',
  'Loan Application ID', 'Loan Account ID', 'Source Key', 'Voucher Status', 'Prepared By', 'Prepared At', 'Approved By', 'Approved At', 'Payment Date', 'Reference', 'Journal Entry ID', 'Made From Books', 'PPS Given Date', 'PPS Given By', 'Remarks'];
const EPF_VCH_AS_TEXT_ = ['Payee Account', 'Cheque Number', 'Cheque Alpha', 'Reference']; // leading zeros and long numbers stay
const EPF_VCH_FROM_ = new Date(2026, 11, 28);
const EPF_VCH_PPS_MUST_ = 500000;
const EPF_VCH_PPS_MAY_ = 50000;
const EPF_VCH_RTGS_ = 200000;
const EPF_VCH_LOAN_HEAD_ = 'Loans and Advances to Members';
const EPF_VCH_FUNDS_ = ['Punjab National Bank', 'KCC Bank Account', 'Cash in Hand', 'Transfer of Loan Account'];
const EPF_VCH_MODES_ = {
  BRANCH: 'Cheque to our bank for RTGS / NEFT / transfer', CHEQUE: 'Cheque given to the payee', ONLINE: 'Internet banking', CASH: 'Cash', BOOK: 'Book transfer', BANK: 'Through the bank'
};

/* ---------------- reading and writing ---------------- */

function epfVchTable_(create) {
  if (!epfFindSheet_(EPF_VCH_SHEET_)) {
    if (!create) return { records: [] };
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_VCH_SHEET_);
    sheet.getRange(1, 1, 1, EPF_VCH_HEADERS_.length).setValues([EPF_VCH_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    EPF_VCH_AS_TEXT_.forEach(function (h) { sheet.getRange(2, EPF_VCH_HEADERS_.indexOf(h) + 1, sheet.getMaxRows() - 1, 1).setNumberFormat('@'); });
  }
  return create ? epfEnsureColumns_(EPF_VCH_SHEET_, EPF_VCH_HEADERS_) : epfReadTable_(EPF_VCH_SHEET_, false);
}
function epfVchV_(row, name) { return epfPaperText_(row, [name]); }
function epfVchAmount_(row) { return epfCbRound_(Number(epfReadCell_(row, 'Amount')) || 0); }
function epfVchState_(row) { return epfVchV_(row, 'Voucher Status').toUpperCase(); }
function epfVchFind_(table, number) { return table.records.find(function (r) { return epfVchV_(r, 'Voucher Number') === String(number || '').trim(); }) || null; }
function epfVchFund_(value) { const key = epfNormalize_(value); return EPF_VCH_FUNDS_.find(function (f) { return epfNormalize_(f) === key; }) || (key === 'bank' ? EPF_VCH_FUNDS_[0] : ''); }
function epfVchKey_(fund) { return fund === 'Transfer of Loan Account' ? '' : epfCbAccountFor_(fund); } // CASH, PNB, KCC
function epfVchCheque_(value) { const d = String(value == null ? '' : value).replace(/\D/g, ''); return d ? d.padStart(6, '0') : ''; }
function epfVchPrefix_(date) { const y = date.getMonth() < 3 ? date.getFullYear() - 1 : date.getFullYear(); return 'PV/' + String(y).slice(-2) + '-' + String(y + 1).slice(-2) + '/' + epfPnLetter_(); }
// Only while the script lock is held.
function epfVchNumber_(date, records) {
  const prefix = epfVchPrefix_(date);
  const last = records.reduce(function (max, r) { const n = epfVchV_(r, 'Voucher Number'); return n.indexOf(prefix) === 0 ? Math.max(max, Number(n.slice(prefix.length)) || 0) : max; }, 0);
  return prefix + String(last + 1).padStart(4, '0');
}
function epfVchLocked_(work) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return work(); } finally { lock.releaseLock(); }
}
function epfVchAdd_(values, table) {
  const number = epfVchNumber_(values['Voucher Date'], table.records), row = Object.assign({ 'Voucher Number': number, 'Prepared At': new Date() }, values);
  epfAppendRecordUnlocked_(EPF_VCH_SHEET_, row);
  table.records.push(row);
  return number;
}

/* The Society's own account, as printed on the challan and the PPS form: Settings row VOUCHER_BANK_PNB / _KCC,
   "account | IFSC | branch | SOL ID | name of the account". Entered on the screen, never in this repository. */
const EPF_VCH_BANK_FIELDS_ = ['account', 'ifsc', 'branch', 'sol', 'holder'];
function epfVchBank_(key) {
  const read = function (name) { return epfSafeCall_(function () { const s = epfSettingRecord_([name]); return s ? String(s.value || '').trim() : ''; }, ''); };
  const p = read('VOUCHER_BANK_' + key).split('|').map(function (x) { return x.trim(); }), out = { bank: key === 'KCC' ? 'KCC Bank' : 'Punjab National Bank' };
  EPF_VCH_BANK_FIELDS_.forEach(function (f, i) { out[f] = p[i] || ''; });
  if (key === 'PNB') { out.account = out.account || read('PAYMENT_BANK_ACCOUNT_NUMBER').replace(/\D/g, ''); out.ifsc = out.ifsc || read('PAYMENT_BANK_IFSC').toUpperCase(); }
  return out;
}

/* ---------------- what a voucher needs ---------------- */

// MUST: PNB wants it for this cheque. MAY: the Society's choice. '' : no cheque, or a small one.
function epfVchPps_(row) {
  const amount = epfVchAmount_(row);
  if (['CHEQUE', 'BRANCH'].indexOf(epfVchV_(row, 'Mode')) < 0) return '';
  return amount >= EPF_VCH_PPS_MUST_ ? 'MUST' : amount >= EPF_VCH_PPS_MAY_ ? 'MAY' : '';
}
function epfVchIsBank_(row) { return ['PNB', 'KCC'].indexOf(epfVchKey_(epfVchFund_(epfVchV_(row, 'Pay From')))) >= 0; }
// How the bank sends it: cheque, transfer inside the bank, RTGS or NEFT.
function epfVchRoute_(row) {
  const mode = epfVchV_(row, 'Mode'), own = epfVchKey_(epfVchFund_(epfVchV_(row, 'Pay From'))) === 'PNB' && /^PUNB/i.test(epfVchV_(row, 'Payee IFSC'));
  return mode === 'CHEQUE' ? 'Cheque' : mode === 'BANK' ? '' : own ? 'Transfer within the bank' : epfVchAmount_(row) >= EPF_VCH_RTGS_ ? 'RTGS' : 'NEFT';
}
function epfVchFlag_(row) { return epfVchState_(row) === 'CANCELLED' ? '' : epfVchV_(row, 'Approved By') ? 'ADMIN2' : 'ADMIN1'; }
// '' or why this person cannot approve. What Admin-2 prepared, Admin-1 approves.
function epfVchNotApprove_(admin, row) {
  const by = epfVchV_(row, 'Prepared By');
  if (!epfLvSecond_(admin) && (!by || epfLvMe_(by, 'ADMIN').level !== 2)) return 'Admin-2 or the Audit Cell approves it.';
  if (admin.role === 'AUDITOR') { try { epfAuditOtherPerson_(admin, by); return ''; } catch (error) { return error.message; } }
  const own = epfLvOwnWork_(admin, [by]);
  return own ? 'You prepared this voucher, or your sign-in has the same mobile number or email as ' + by + '. Another person approves it.' : '';
}
function epfVchShow_(row, admin) {
  const v = function (n) { return epfVchV_(row, n); }, status = epfVchState_(row), fund = epfVchFund_(v('Pay From')), key = epfVchKey_(fund), kind = v('Kind');
  const approved = v('Approved By'), blocked = status !== 'CANCELLED' && !approved && admin ? epfVchNotApprove_(admin, row) : '';
  return { number: v('Voucher Number'), date: v('Voucher Date'), kind: kind, payee: v('Payee'), member: v('Member ID'), bank: v('Payee Bank'), account: v('Payee Account'), ifsc: v('Payee IFSC'), head: v('Account Head'), particulars: v('Particulars'), amount: epfVchAmount_(row),
    fund: fund || v('Pay From'), mode: v('Mode'), modeText: EPF_VCH_MODES_[v('Mode')] || '', route: epfVchIsBank_(row) ? epfVchRoute_(row) : '', cheque: epfVchCheque_(v('Cheque Number')), alpha: v('Cheque Alpha'), chequeDate: v('Cheque Date'), nameOnCheque: v('Name on Cheque'),
    app: v('Loan Application ID'), loan: v('Loan Account ID'), key: v('Source Key'), status: status, by: v('Prepared By'), at: v('Prepared At'), approvedBy: approved, approvedAt: v('Approved At'), paid: v('Payment Date'), reference: v('Reference'), journal: v('Journal Entry ID'), fromBooks: v('Made From Books') === 'Yes',
    remarks: v('Remarks'), flag: epfVchFlag_(row), toApprove: status !== 'CANCELLED' && !approved && !blocked, blocked: blocked, bankPaper: epfVchIsBank_(row), pps: epfVchPps_(row), ppsGiven: v('PPS Given Date'),
    canRecord: status === 'PREPARED' && ['CASH', 'KCC'].indexOf(key) >= 0 && ['LOAN', 'REFUND'].indexOf(kind) < 0 };
}

/* ---------------- payments in the books and their vouchers ---------------- */

// Every payment out of cash, PNB or KCC in the books: one line for each Journal entry. Cash put into the bank and the like is none.
function epfVchPayments_() {
  return epfCbJournalEntries_().map(function (e) {
    const net = epfCbRound_(e.move.CASH + e.move.PNB + e.move.KCC), key = ['PNB', 'KCC', 'CASH'].find(function (k) { return e.move[k] < 0; });
    return net < 0 && key && e.date.getTime() >= EPF_CB_BOOK_START_.getTime() ? { e: e, amount: -net, key: key } : null;
  }).filter(Boolean);
}
// Is this payment the one the open voucher was written for? The higher the surer; 0 = no.
function epfVchFit_(row, p) {
  if (Math.abs(epfVchAmount_(row) - p.amount) > 0.005 || epfVchKey_(epfVchFund_(epfVchV_(row, 'Pay From'))) !== p.key) return 0;
  const date = epfParseLoanDate_(epfReadCell_(row, 'Voucher Date')), app = epfVchV_(row, 'Loan Application ID'), member = epfVchV_(row, 'Member ID'), cheque = epfVchCheque_(epfVchV_(row, 'Cheque Number'));
  if (app && p.e.loanApplicationId) return app === p.e.loanApplicationId ? 9 : 0;
  if (date && p.e.date.getTime() < epfPaperPlus_(date, -7).getTime()) return 0;
  const text = (p.e.reference + ' ' + p.e.description).toUpperCase(), numbers = text.match(/\d{6,}/g) || [];
  if (cheque && numbers.some(function (n) { return Number(n) === Number(cheque); })) return 8;
  if (date && p.e.date.getTime() > epfPaperPlus_(date, 95).getTime()) return 0; // a cheque lives three months
  if (member && p.e.memberId) return epfMemberIdMatches_(member, p.e.memberId) ? 6 : 0;
  const words = epfVchV_(row, 'Payee').toUpperCase().split(/[^A-Z]+/).filter(function (w) { return w.length > 3; });
  if (words.length && words.some(function (w) { return text.indexOf(w) >= 0; })) return 5;
  return p.e.heads.some(function (h) { return h.side === 'Dr' && epfNormalize_(h.account) === epfNormalize_(epfVchV_(row, 'Account Head')); }) ? 4 : 0;
}
// The voucher fields of a payment that is already in the books.
function epfVchFromPayment_(p, by, names) {
  const e = p.e, fund = p.key === 'PNB' ? EPF_VCH_FUNDS_[0] : p.key === 'KCC' ? EPF_VCH_FUNDS_[1] : EPF_VCH_FUNDS_[2], loan = /LOAN_PAID|DISBURSEMENT|RESTORED_PAYOUT/i.test(e.sourceType);
  const heads = e.heads.filter(function (h) { return h.side === 'Dr'; }).map(function (h) { return h.account; }).filter(function (h, i, all) { return all.indexOf(h) === i; });
  const named = (e.description.match(/paid to ([^·()]+)/i) || [])[1] || '', cheque = p.key !== 'CASH' && /^\s*0*\d{1,6}\s*$/.test(e.reference) ? epfVchCheque_(e.reference) : '';
  const member = e.memberId ? epfSafeCall_(function () { return epfGetMemberRecord_(e.memberId); }, null) : null;
  return { 'Voucher Date': e.date, 'Kind': loan ? 'LOAN' : e.sourceType === 'EASY_LOAN_FEE_REFUND' ? 'REFUND' : 'OTHER', 'Payee': names[epfNormalize_(e.memberId)] || named.trim() || (heads.join() === 'Bank Charges' ? fund : ''), 'Member ID': e.memberId,
    'Payee Bank': p.key === 'CASH' ? '' : epfPaperText_(member, ['Bank Name', 'Bank']), 'Payee Account': p.key === 'CASH' ? '' : epfPaperText_(member, ['Bank Account Number', 'Account Number']), 'Payee IFSC': p.key === 'CASH' ? '' : epfPaperText_(member, ['IFSC Code']),
    'Account Head': loan ? EPF_VCH_LOAN_HEAD_ : heads.join(' + '), 'Particulars': e.description.slice(0, 480), 'Amount': p.amount, 'Pay From': fund, 'Mode': p.key === 'CASH' ? 'CASH' : cheque ? 'CHEQUE' : 'BANK', 'Cheque Number': cheque,
    'Loan Application ID': e.loanApplicationId, 'Loan Account ID': e.loanAccountId, 'Voucher Status': 'PAID', 'Prepared By': by || '', 'Payment Date': e.date, 'Reference': e.reference, 'Journal Entry ID': e.id, 'Made From Books': 'Yes' };
}
// Joins vouchers and books; earlier: also make the vouchers of payments before 28-12-2026 (at most so many). Returns how many of those are left.
function epfVchSync_(earlier) {
  const payments = epfVchPayments_(), live = {}, had = {};
  payments.forEach(function (p) { live[p.e.id] = p; });
  const before = epfVchTable_();
  before.records.forEach(function (r) { const j = epfVchV_(r, 'Journal Entry ID'); if (j) had[j] = true; });
  // A payout within the two apps' own pages may sit in an account the bank book does not follow; its Journal entry is asked for by number.
  const inBooks = {};
  epfCbJournalEntries_().forEach(function (e) { inBooks[e.id] = true; });
  const gone = function (r) { const j = epfVchV_(r, 'Journal Entry ID'); return epfVchState_(r) === 'PAID' && j && !inBooks[j]; };
  const free = payments.filter(function (p) { return !had[p.e.id]; }), left = function () { return free.filter(function (p) { return !p.done && p.e.date.getTime() < EPF_VCH_FROM_.getTime(); }).length; };
  const waits = function (r) { return epfVchState_(r) === 'PREPARED' || epfVchState_(r) === 'PAID' && !epfVchV_(r, 'Journal Entry ID'); };
  if (!before.records.some(gone) && !free.some(function (p) { return p.e.date.getTime() >= EPF_VCH_FROM_.getTime(); }) && !earlier && !(free.length && before.records.some(waits))) return left();
  epfVchLocked_(function () {
    const table = epfVchTable_(true), save = function (r, f) { epfSetRecordFields_(table, r, f); Object.assign(r, f); };
    const taken = {};
    table.records.forEach(function (r) { const j = epfVchV_(r, 'Journal Entry ID'); if (j) taken[j] = true; });
    const lost = table.records.filter(gone);
    table.records.filter(function (r) { return waits(r) || lost.indexOf(r) >= 0; }).forEach(function (r) {
      const best = free.filter(function (p) { return !p.done && !taken[p.e.id]; }).map(function (p) { return { p: p, fit: epfVchFit_(r, p) }; }).filter(function (x) { return x.fit > 0; }).sort(function (a, b) { return b.fit - a.fit || a.p.e.date - b.p.e.date; })[0];
      if (best) { best.p.done = true; save(r, { 'Voucher Status': 'PAID', 'Payment Date': best.p.e.date, 'Reference': best.p.e.reference || epfVchV_(r, 'Reference'), 'Journal Entry ID': best.p.e.id }); }
      else if (lost.indexOf(r) >= 0) save(r, epfVchV_(r, 'Made From Books') === 'Yes'
        ? { 'Voucher Status': 'CANCELLED', 'Remarks': 'The payment was taken out of the books (' + epfVchV_(r, 'Journal Entry ID') + ').' }
        : { 'Voucher Status': 'PREPARED', 'Payment Date': '', 'Journal Entry ID': '', 'Remarks': 'The payment was taken out of the books (' + epfVchV_(r, 'Journal Entry ID') + '), so the voucher waits again.' });
    });
    const make = free.filter(function (p) { return !p.done && !taken[p.e.id] && p.e.date.getTime() >= EPF_VCH_FROM_.getTime(); })
      .concat(earlier ? free.filter(function (p) { return !p.done && !taken[p.e.id] && p.e.date.getTime() < EPF_VCH_FROM_.getTime(); }).sort(function (a, b) { return a.e.date - b.e.date; }).slice(0, earlier) : []);
    if (!make.length) return;
    const names = epfCbMemberNames_(), by = {};
    epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.forEach(function (r) { by[epfVchV_(r, 'Journal Entry ID')] = epfVchV_(r, 'Prepared By').replace(/^Audit Cell \((.*)\)$/, '$1'); });
    make.forEach(function (p) { epfVchAdd_(epfVchFromPayment_(p, by[p.e.id], names), table); p.done = true; });
  });
  return left();
}

/* ---------------- payments that wait ---------------- */

function epfVchLoanFields_(application, state) {
  const id = epfPaperText_(application, ['Application ID']), memberId = epfPaperText_(application, ['Member ID']), member = epfGetMemberRecord_(memberId), t = function (n) { return epfPaperText_(member, n); };
  const amount = state.festival ? 23456 : Math.min(state.spellCap, state.remaining || state.sanctioned), sanction = epfPaperText_(application, ['Sanction Number']);
  return { kind: 'LOAN', key: 'LOAN:' + id + ':' + (state.secondSpell ? 2 : 1), app: id, loan: epfPaperText_(state.loan, ['Loan Account ID']) || (state.festival ? t(['FLAN Number']) : t(['PLAN Number'])), member: memberId, payee: t(['Full Name', 'Member Name']), bank: t(['Bank Name', 'Bank']),
    account: t(['Bank Account Number', 'Account Number']).replace(/[\s-]/g, ''), ifsc: t(['IFSC Code']).toUpperCase(), amount: epfCbRound_(amount), head: EPF_VCH_LOAN_HEAD_, fund: state.festival ? 'KCC Bank Account' : 'Punjab National Bank',
    particulars: (epfPaperText_(application, ['Loan Type']) || 'Loan') + ' paid to the member' + (state.secondSpell ? ', second part' : '') + ', application ' + id + (sanction ? ', sanction ' + sanction : '') };
}
// Loans that can be paid out now.
function epfVchLoansReady_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.map(function (r) {
    const status = epfNormalize_(epfReadCell_(r, 'Application Status')), festival = epfIsFestivalLoan_(r), rest = status === 'disbursed' && !festival && Number(epfReadCell_(r, 'Remaining Sanctioned Amount')) > 0;
    if (!(status === 'processingfeereceived' || rest || festival && ['verified', 'processing'].indexOf(status) >= 0)) return null;
    return epfSafeCall_(function () {
      const state = epfLoanDisbursementState_(epfReadCell_(r, 'Application ID'));
      if (rest && (!state.secondSpell || state.secondSpellBlocked)) return null;
      const f = epfVchLoanFields_(r, state);
      return f.amount > 0 ? f : null;
    }, null);
  }).filter(Boolean);
}
function epfVchRefundsReady_() {
  return epfEzRefundsToPay_().filter(function (r) { return epfPaperText_(r, ['Refund Status']).toUpperCase() === 'TO_PAY'; }).map(function (r) {
    const id = epfPaperText_(r, ['Application ID']), memberId = epfPaperText_(r, ['Member ID']), member = epfGetMemberRecord_(memberId), t = function (n) { return epfPaperText_(member, n); };
    return { kind: 'REFUND', key: 'REFUND:' + id, app: id, loan: '', member: memberId, payee: t(['Full Name', 'Member Name']), bank: t(['Bank Name', 'Bank']), account: t(['Bank Account Number', 'Account Number']).replace(/[\s-]/g, ''), ifsc: t(['IFSC Code']).toUpperCase(),
      amount: epfCbRound_(epfReadCell_(r, 'Refund Amount')), head: 'Loan processing fee kept for the member', fund: 'Punjab National Bank', particulars: 'Processing fee of the closed application ' + id + ' paid back to the member' };
  });
}
function epfVchWaiting_() { return (epfSafeCall_(epfVchLoansReady_, []) || []).concat(epfSafeCall_(epfVchRefundsReady_, []) || []); }

/* ---------------- the screen ---------------- */

function epfAdminVouchers(token, earlier) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const left = epfVchSync_(earlier ? 60 : 0), office = admin.role === 'ADMIN', rows = epfVchTable_().records;
      const open = {};
      rows.forEach(function (r) { if (epfVchState_(r) === 'PREPARED' && epfVchV_(r, 'Source Key')) open[epfVchV_(r, 'Source Key')] = true; });
      const time = function (r) { const d = epfParseLoanDate_(epfReadCell_(r, 'Voucher Date')); return d ? d.getTime() : 0; };
      const shown = rows.slice().sort(function (a, b) { return time(b) - time(a) || epfVchV_(b, 'Voucher Number').localeCompare(epfVchV_(a, 'Voucher Number')); });
      // Everything still to do, and the newest 300 of the rest.
      const todo = shown.filter(function (r) { return epfVchState_(r) === 'PREPARED' || epfVchState_(r) === 'PAID' && !epfVchV_(r, 'Approved By'); }), rest = shown.filter(function (r) { return todo.indexOf(r) < 0; });
      return epfClientSafe_({ success: true, office: office, second: epfLvSecond_(admin), today: epfDateInputValue_(new Date()), vouchers: todo.concat(rest.slice(0, 300)).map(function (r) { return epfVchShow_(r, admin); }), more: Math.max(0, rest.length - 300), earlier: left,
        waiting: office ? epfVchWaiting_().filter(function (w) { return !open[w.key]; }) : [], funds: EPF_VCH_FUNDS_.slice(0, 3), modes: EPF_VCH_MODES_, heads: EPF_CB_EXPENSE_HEADS_, banks: office ? { PNB: epfVchBank_('PNB'), KCC: epfVchBank_('KCC') } : null,
        members: office ? epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.filter(function (m) { return epfPaperText_(m, ['Member ID']); }).map(function (m) { return { id: epfPaperText_(m, ['Member ID']), name: epfPaperText_(m, ['Full Name', 'Member Name']), bank: epfPaperText_(m, ['Bank Name', 'Bank']), account: epfPaperText_(m, ['Bank Account Number', 'Account Number']).replace(/[\s-]/g, ''), ifsc: epfPaperText_(m, ['IFSC Code']).toUpperCase() }; }) : [] });
    });
  } catch (error) { return { success: false, message: error.message || 'The vouchers could not be read.' }; }
}
// The payout page of one loan: its open voucher, or what a new one would hold.
function epfAdminVoucherForLoan(token, applicationId) {
  try {
    const admin = epfRequireAdmin_(token), state = epfLoanDisbursementState_(applicationId), need = epfVchLoanFields_(state.application, state);
    const row = epfVchTable_().records.find(function (r) { return epfVchState_(r) === 'PREPARED' && epfVchV_(r, 'Source Key') === need.key; });
    return epfClientSafe_({ success: true, need: need, voucher: row ? epfVchShow_(row, admin) : null, today: epfDateInputValue_(new Date()) });
  } catch (error) { return { success: false, message: error.message || 'The voucher could not be read.' }; }
}

const EPF_VCH_HEADS_ = { ADVANCE: 'Advance Payment', SHARE_BACK: 'Share Contribution Against Membership Withdrawal' };

/* data.number: correct that voucher; data.key: the waiting loan or refund it is for (payee, amount and head then come from the records);
   else another payment. Nothing that can be written by hand on the paper stops the voucher. */
function epfAdminVoucherSave(token, data) {
  try {
    const admin = epfRequireAdmin_(token), d = data || {}, text = function (v, n, label) { return epfLimit_(v, n, label); };
    return epfVchLocked_(function () {
      const table = epfVchTable_(true), old = d.number ? epfVchFind_(table, d.number) : d.key ? table.records.find(function (r) { return epfVchState_(r) === 'PREPARED' && epfVchV_(r, 'Source Key') === d.key; }) : null;
      if (d.number && !old) throw new Error('Voucher ' + d.number + ' was not found.');
      if (old && epfVchState_(old) === 'CANCELLED') throw new Error('This voucher is cancelled. Prepare a new one.');
      const paid = old && epfVchState_(old) === 'PAID', key = old ? epfVchV_(old, 'Source Key') : String(d.key || ''), wait = !paid && key ? epfVchWaiting_().find(function (w) { return w.key === key; }) : null;
      if (key && !paid && !wait) throw new Error('This loan or refund is not waiting to be paid any more. Open Payment Vouchers again.');
      const kind = wait ? wait.kind : old ? epfVchV_(old, 'Kind') : ['EXPENSE', 'ADVANCE', 'SHARE_BACK'].indexOf(d.kind) >= 0 ? d.kind : 'EXPENSE';
      const fund = paid ? epfVchFund_(epfVchV_(old, 'Pay From')) : epfVchFund_(d.fund);
      if (!fund) throw new Error('Choose the account the money is paid from.');
      const where = epfVchKey_(fund), cash = where === 'CASH', bank = where === 'PNB' || where === 'KCC';
      const mode = cash ? 'CASH' : !bank ? 'BOOK' : ['BRANCH', 'CHEQUE', 'ONLINE'].indexOf(d.mode) >= 0 ? d.mode : paid ? epfVchV_(old, 'Mode') : '';
      if (!mode) throw new Error('Choose how the money is paid.');
      const amount = wait ? wait.amount : paid ? epfVchAmount_(old) : epfCbRound_(d.amount);
      if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
      const head = wait ? wait.head : EPF_VCH_HEADS_[kind] || (kind === 'EXPENSE' ? String(d.head || '') : epfVchV_(old, 'Account Head'));
      if (kind === 'EXPENSE' && EPF_CB_EXPENSE_HEADS_.indexOf(head) < 0) throw new Error('Choose what the payment is for from the list.');
      const date = paid ? epfParseLoanDate_(epfReadCell_(old, 'Voucher Date')) : d.date ? epfParseLoanDate_(d.date) : epfPaperToday_();
      if (!date || date.getTime() < EPF_CB_BOOK_START_.getTime() || date.getTime() > epfPaperPlus_(epfPaperToday_(), 31).getTime()) throw new Error('Choose the date of the voucher (from 01-10-2026, at most a month ahead).');
      const cheque = mode === 'CHEQUE' || mode === 'BRANCH', number = cheque ? String(d.cheque || '').replace(/\s/g, '') : '', alpha = cheque ? String(d.alpha || '').trim().toUpperCase() : '';
      if (number && !/^\d{1,6}$/.test(number)) throw new Error('A cheque number has six digits. Leave it empty if you do not know it yet.');
      if (alpha && !/^[A-Z0-9]{1,3}$/.test(alpha)) throw new Error('The letters before the cheque number are at most three.');
      const payee = text(wait ? wait.payee : d.payee, 160, 'Paid to') || (wait ? wait.member : '');
      if (!payee) throw new Error('Write to whom the money is paid.');
      const memberId = wait ? wait.member : text(d.member, 60, 'Member ID'), ifsc = bank ? String(d.ifsc || wait && wait.ifsc || '').replace(/\s/g, '').toUpperCase() : '', account = bank ? String(d.account || wait && wait.account || '').replace(/[\s-]/g, '') : '';
      if (memberId && !epfGetMemberRecord_(memberId)) throw new Error('Member ID ' + memberId + ' was not found.');
      if (account && !/^\d{6,24}$/.test(account)) throw new Error('The account number of the payee has 6 to 24 digits.');
      if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new Error('The IFSC of the payee has 11 letters and figures, the fifth is 0.');
      const chequeDate = cheque ? d.chequeDate ? epfParseLoanDate_(d.chequeDate) : date : '';
      const fields = { 'Voucher Date': date, 'Kind': kind, 'Payee': payee, 'Member ID': memberId, 'Payee Bank': bank ? text(d.bank || wait && wait.bank, 120, 'Bank of the payee') : '', 'Payee Account': account, 'Payee IFSC': ifsc, 'Account Head': head,
        'Particulars': text(d.particulars || wait && wait.particulars || head, 480, 'Particulars'), 'Amount': amount, 'Pay From': fund, 'Mode': mode, 'Cheque Number': number ? epfVchCheque_(number) : '', 'Cheque Alpha': alpha, 'Cheque Date': chequeDate || '',
        'Name on Cheque': cheque ? text(d.nameOnCheque, 160, 'Name on the cheque') || (mode === 'CHEQUE' ? payee : 'Yourself for ' + epfVchRoute_({ 'Mode': mode, 'Pay From': fund, 'Payee IFSC': ifsc, 'Amount': amount })) : '' };
      if (old) {
        const say = function (r, f) { const v = epfReadCell_(r, f); return v instanceof Date ? epfPaperDay_(v) : f === 'Cheque Number' ? epfVchCheque_(v) : String(v == null ? '' : v); };
        const changed = Object.keys(fields).some(function (f) { return say(old, f) !== say(fields, f); }), back = changed && !!epfVchV_(old, 'Approved By');
        if (changed) epfSetRecordFields_(table, old, Object.assign(fields, { 'Prepared By': admin.userId, 'Prepared At': new Date(), 'Approved By': '', 'Approved At': '' }, epfVchV_(old, 'Cheque Number') && epfVchCheque_(epfVchV_(old, 'Cheque Number')) !== fields['Cheque Number'] ? { 'PPS Given Date': '', 'PPS Given By': '' } : {}));
        return { success: true, number: epfVchV_(old, 'Voucher Number'), message: 'Voucher ' + epfVchV_(old, 'Voucher Number') + (changed ? ' corrected.' + (back ? ' It was approved before, so it is approved again.' : '') : ': nothing was changed.') };
      }
      const made = epfVchAdd_(Object.assign(fields, { 'Loan Application ID': wait ? wait.app : '', 'Loan Account ID': wait ? wait.loan : '', 'Source Key': key, 'Voucher Status': 'PREPARED', 'Prepared By': admin.userId }), table);
      return { success: true, number: made, message: 'Voucher ' + made + ' prepared. Print it, sign it and pay.' };
    });
  } catch (error) { return { success: false, message: error.message || 'The voucher could not be saved.' }; }
}

function epfAdminVouchersApprove(token, numbers) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      return epfVchLocked_(function () {
        const table = epfVchTable_(true), not = []; let done = 0;
        (numbers || []).slice(0, 200).forEach(function (n) {
          const row = epfVchFind_(table, n), why = !row ? 'not found' : epfVchState_(row) === 'CANCELLED' ? 'cancelled' : epfVchV_(row, 'Approved By') ? '' : epfVchNotApprove_(admin, row);
          if (why) { not.push(n + ': ' + why); return; }
          if (!epfVchV_(row, 'Approved By')) { epfSetRecordFields_(table, row, { 'Approved By': epfAuditWho_(admin), 'Approved At': new Date() }); done++; }
        });
        return { success: done > 0 || !not.length, message: done + (done === 1 ? ' voucher' : ' vouchers') + ' approved.' + (not.length ? ' Not approved: ' + not.join(' ') : '') };
      });
    });
  } catch (error) { return { success: false, message: error.message || 'The vouchers could not be approved.' }; }
}

// what: CANCEL (not yet paid), PPS (details given to the bank on data.date), RECORD (cash or KCC: the payment goes into the books).
function epfAdminVoucherAct(token, number, what, data) {
  try {
    const admin = epfRequireAdmin_(token), d = data || {}, today = epfPaperToday_();
    return epfVchLocked_(function () {
      const table = epfVchTable_(true), row = epfVchFind_(table, number);
      if (!row) throw new Error('Voucher ' + number + ' was not found.');
      const state = epfVchState_(row), date = d.date ? epfParseLoanDate_(d.date) : today;
      if (what === 'CANCEL') {
        if (state !== 'PREPARED') throw new Error(state === 'PAID' ? 'This payment is in the books, so its voucher stays.' : 'This voucher is already cancelled.');
        epfSetRecordFields_(table, row, { 'Voucher Status': 'CANCELLED', 'Remarks': 'Cancelled by ' + admin.userId + ' on ' + epfPaperDay_(today) + (d.note ? ': ' + epfLimit_(d.note, 300, 'Remark') : '') });
        return { success: true, message: 'Voucher ' + number + ' cancelled. Its number is not used again.' };
      }
      if (!date || date.getTime() > today.getTime()) throw new Error('Choose a date, not after today.');
      if (what === 'PPS') {
        if (!epfVchPps_(row)) throw new Error('This payment needs no PPS form.');
        epfSetRecordFields_(table, row, { 'PPS Given Date': date, 'PPS Given By': admin.userId });
        return { success: true, message: 'Noted: the cheque details were given to the bank on ' + epfPaperDay_(date) + '.' };
      }
      if (what !== 'RECORD') throw new Error('Unknown action.');
      const show = epfVchShow_(row, admin);
      if (!show.canRecord) throw new Error(state === 'PAID' ? 'This payment is already in the books.' : show.kind === 'LOAN' ? 'Record the payout on the page of the loan.' : show.kind === 'REFUND' ? 'Record it in Smart Loan: Fee Refunds.' : 'A PNB payment comes into the books from the bank statement.');
      if (date.getTime() < EPF_CB_BOOK_START_.getTime()) throw new Error('Choose a date from 01-10-2026.');
      const reference = epfLimit_(d.reference, 120, 'Reference') || show.cheque || show.number, line = show.particulars + ' · paid to ' + show.payee;
      const journal = epfJournalPost_({ sourceType: 'CASHBANK_VOUCHER', sourceId: show.number, date: date, memberId: show.member, description: line, paymentMode: show.fund === 'Cash in Hand' ? 'Cash' : 'Bank transfer', reference: reference, preparedBy: admin.userId,
        lines: [{ accountName: show.head, debit: show.amount, credit: 0, description: line }, { accountName: show.fund, debit: 0, credit: show.amount, description: line }] }, true);
      epfSetRecordFields_(table, row, { 'Voucher Status': 'PAID', 'Payment Date': date, 'Reference': reference, 'Journal Entry ID': journal });
      return { success: true, message: epfPaperRs_(show.amount, show.amount % 1 !== 0) + ' paid from ' + show.fund + ' is in the books (' + show.head + ').' };
    });
  } catch (error) { return { success: false, message: error.message || 'It could not be saved.' }; }
}

function epfAdminVoucherBank(token, key, data) {
  try {
    const admin = epfRequireAdmin_(token), d = data || {}, name = key === 'KCC' ? 'VOUCHER_BANK_KCC' : 'VOUCHER_BANK_PNB', clean = function (f) { return epfLimit_(d[f], 160, 'Detail').replace(/\|/g, ' '); };
    const account = clean('account').replace(/[\s-]/g, ''), ifsc = clean('ifsc').replace(/\s/g, '').toUpperCase();
    if (account && !/^\d{6,24}$/.test(account)) throw new Error('The account number has 6 to 24 digits.');
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new Error('The IFSC has 11 letters and figures, the fifth is 0.');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, ['Setting ID', 'Setting Name', 'Setting Value', 'Description', 'Effective From', 'Status', 'Last Updated By', 'Last Updated Date']);
    const fields = { 'Setting Value': [account, ifsc, clean('branch'), clean('sol'), clean('holder')].join(' | '), 'Description': 'The Society’s account on the bank challan and the PPS form: account | IFSC | branch | SOL ID | name of the account.', 'Status': 'ACTIVE', 'Last Updated By': admin.userId, 'Last Updated Date': new Date() };
    const row = table.records.find(function (r) { return epfNormalize_(epfReadCell_(r, 'Setting Name')) === epfNormalize_(name); });
    if (row) epfSetRecordFields_(table, row, fields); else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID': epfNewId_('SET'), 'Setting Name': name, 'Effective From': new Date() }, fields));
    return { success: true, message: 'The Society’s bank details are saved. Both apps print them.' };
  } catch (error) { return { success: false, message: error.message || 'The bank details could not be saved.' }; }
}

/* ---------------- called by other parts of the portal ---------------- */

// The payout of a loan was recorded (epfDisburseLoan): its voucher becomes "paid", or one is made. Returns the voucher number.
function epfVchAfterPayout_(p) {
  return epfVchLocked_(function () {
    const table = epfVchTable_(true), key = 'LOAN:' + p.applicationId + ':' + p.spell, fund = epfVchFund_(p.fundAccount) || String(p.fundAccount || ''), cash = fund === 'Cash in Hand', where = epfVchKey_(fund);
    const row = table.records.find(function (r) { return epfVchState_(r) === 'PREPARED' && epfVchV_(r, 'Source Key') === key; });
    const paid = { 'Voucher Status': 'PAID', 'Payment Date': p.date, 'Reference': String(p.reference || ''), 'Journal Entry ID': String(p.journalId || ''), 'Loan Account ID': p.loanAccountId };
    if (row) {
      // Paid in another way than written: the voucher follows the payment and is approved again.
      if (Math.abs(epfVchAmount_(row) - p.amount) > 0.005 || epfVchFund_(epfVchV_(row, 'Pay From')) !== fund) Object.assign(paid, { 'Amount': p.amount, 'Pay From': fund, 'Mode': cash ? 'CASH' : where ? 'BANK' : 'BOOK', 'Approved By': '', 'Approved At': '' });
      epfSetRecordFields_(table, row, paid);
      return epfVchV_(row, 'Voucher Number');
    }
    const application = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.find(function (r) { return epfPaperText_(r, ['Application ID']) === String(p.applicationId); }), sanction = epfPaperText_(application, ['Sanction Number']);
    const cheque = !cash && /^\s*\d{6}\s*$/.test(String(p.reference || '')) ? epfVchCheque_(p.reference) : '';
    return epfVchAdd_(Object.assign({ 'Voucher Date': p.date, 'Kind': 'LOAN', 'Payee': p.name, 'Member ID': p.memberId, 'Payee Bank': cash ? '' : p.bankName, 'Payee Account': cash ? '' : p.bankAccount, 'Payee IFSC': cash ? '' : p.ifsc, 'Account Head': EPF_VCH_LOAN_HEAD_,
      'Particulars': (p.loanType || 'Loan') + ' paid to the member' + (p.spell > 1 ? ', second part' : '') + ', application ' + p.applicationId + (sanction ? ', sanction ' + sanction : ''), 'Amount': p.amount, 'Pay From': fund, 'Mode': cash ? 'CASH' : cheque ? 'CHEQUE' : where ? 'BANK' : 'BOOK',
      'Cheque Number': cheque, 'Cheque Date': cheque ? p.date : '', 'Name on Cheque': cheque ? p.name : '', 'Loan Application ID': p.applicationId, 'Source Key': key, 'Prepared By': p.by }, paid), table);
  });
}
// Cash & Bank: a payment on the PNB statement for which an open voucher was written. Only heads the bank line can be recorded to.
function epfVchSuggest_(s) {
  const text = (String(s.reference || '') + ' ' + String(s.narration || '')).toUpperCase(), numbers = text.match(/\d{6,}/g) || [];
  const found = epfVchTable_().records.filter(function (r) { return epfVchState_(r) === 'PREPARED' && epfVchKey_(epfVchFund_(epfVchV_(r, 'Pay From'))) === 'PNB' && Math.abs(epfVchAmount_(r) - s.amount) < 0.005 && EPF_CB_EXPENSE_HEADS_.indexOf(epfVchV_(r, 'Account Head')) >= 0; }).map(function (r) {
    const cheque = epfVchCheque_(epfVchV_(r, 'Cheque Number')), words = epfVchV_(r, 'Payee').toUpperCase().split(/[^A-Z]+/).filter(function (w) { return w.length > 3; });
    return { r: r, how: cheque && numbers.some(function (n) { return Number(n) === Number(cheque); }) ? 'same cheque number and amount' : words.some(function (w) { return text.indexOf(w) >= 0; }) ? 'same amount and payee' : '' };
  }).filter(function (x) { return x.how; });
  const best = found.find(function (x) { return /cheque/.test(x.how); }) || (found.length === 1 ? found[0] : null);
  return best ? { kind: 'EXPENSE', expenseHead: epfVchV_(best.r, 'Account Head'), text: 'Society expense: ' + epfVchV_(best.r, 'Account Head') + ' (voucher ' + epfVchV_(best.r, 'Voucher Number') + ')', confidence: 'high', reason: best.how + ' as voucher ' + epfVchV_(best.r, 'Voucher Number') + ', ' + epfVchV_(best.r, 'Payee') } : null;
}
// Administrator Home. APPROVE: vouchers this level approves; PPS: cheque details still to be given to PNB.
function epfVchCases_(me, what) {
  return epfVchTable_().records.filter(function (r) {
    return what === 'PPS' ? epfVchState_(r) === 'PREPARED' && epfVchPps_(r) === 'MUST' && !epfVchV_(r, 'PPS Given Date') : epfVchState_(r) !== 'CANCELLED' && !epfVchV_(r, 'Approved By');
  }).map(function (r) {
    const by = epfVchV_(r, 'Prepared By');
    return { id: epfVchV_(r, 'Voucher Number'), member: epfVchV_(r, 'Member ID'), name: epfVchV_(r, 'Payee'), what: epfPaperRs_(epfVchAmount_(r), epfVchAmount_(r) % 1 !== 0) + ' · ' + epfVchV_(r, 'Account Head') + (what === 'PPS' ? ' · cheque ' + (epfVchCheque_(epfVchV_(r, 'Cheque Number')) || 'number not entered') : epfVchState_(r) === 'PAID' ? ' · paid' : ' · not yet paid'), date: epfVchV_(r, 'Voucher Date'),
      turn: what === 'PPS' ? epfLvTurn_(me, '1', 'Give the cheque details to PNB at least one working day before the cheque is presented, then note the date.') : epfLvTurn_(me, '2', 'Prepared by ' + (by || 'the office') + '. One press approves all; no payment waits for it.', [by]) };
  });
}

/* ---------------- the papers ---------------- */

function epfVchWords_(n) {
  const whole = Math.floor(Number(n) + 0.0001), paise = Math.round((Number(n) - whole) * 100), rupees = epfPaperWords_(whole);
  return paise ? rupees.replace(/ only$/, '') + ' and ' + epfPaperWords_(paise).replace(/^Rupees /, '').replace(/ only$/, '') + ' paise only' : rupees;
}
function epfVchRs_(n) { return epfPaperRs_(n, true); }
function epfVchOr_(v, n) { return v ? epfPaperEsc_(v) : epfPaperLine_(n || 24); }

// Owner's rule (28-12-2026): office bearers and directors stand on the FIRST page of a paper only; a later page has the header and the footer alone.
function epfVchSheet_(d, first, body) {
  const e = epfPaperEsc_, head = d.head;
  if (!first) return epfPaperMast_(true) + body + epfPaperFoot_(d);
  const office = head.office.length ? '<table class="t" style="margin-bottom:6px"><tr>' + head.office.map(function (o) { return '<td style="text-align:center;font-size:8.6pt"><b>' + e(o.name) + '</b><br>' + e(o.post) + (o.mobile ? '<br>' + e(o.mobile) : '') + '</td>'; }).join('') + '</tr></table>' : '';
  return epfPaperMast_(false) + office + (head.directors.length ? '<table><tr><td style="width:18%;border-right:1px solid #c5a35a;padding-right:6px;font-size:8.4pt"><b class="kn">ನಿರ್ದೇಶಕರು</b><br><b>Directors</b><br><br>' + head.directors.map(e).join('<br><br>') + '</td><td style="padding-left:10px">' + body + '</td></tr></table>' : body) + epfPaperFoot_(d);
}
function epfVchVoucherPage_(v, d) {
  const e = epfPaperEsc_, cash = v.mode === 'CASH', row = function (a, b) { return [a, b]; };
  const how = cash ? 'Cash' : v.mode === 'BOOK' ? 'Book transfer, no money moves' : [v.route || v.modeText, v.cheque || v.mode === 'CHEQUE' || v.mode === 'BRANCH' ? 'cheque no. ' + (v.alpha ? e(v.alpha) + ' ' : '') + epfVchOr_(v.cheque, 10) + (v.chequeDate ? ' dated ' + v.chequeDate : '') : ''].filter(Boolean).join(', ');
  const to = [v.bank ? e(v.bank) : '', v.account ? 'account ' + e(v.account) : '', v.ifsc ? 'IFSC ' + e(v.ifsc) : ''].filter(Boolean).join(' · ');
  return epfVchSheet_(d, true, epfPaperTitle_('', 'ಪಾವತಿ ಚೀಟಿ', 'PAYMENT VOUCHER') +
    '<table style="margin-bottom:8px"><tr><td>Voucher No. <b>' + e(v.number) + '</b></td><td class="r">Date <b>' + v.date + '</b></td></tr></table>' +
    epfPaperTable_([row('Paid to', '<b>' + epfVchOr_(v.payee, 40) + '</b>' + (v.member ? ' · ' + e(v.member) : '')), v.loan || v.app ? row('Loan account / application', [e(v.loan), e(v.app)].filter(Boolean).join(' · ')) : null, row('Particulars', e(v.particulars))]) +
    '<table class="t"><tr><th>Account</th><th class="r" style="width:20%;text-align:right">Debit ₹</th><th class="r" style="width:20%;text-align:right">Credit ₹</th></tr><tr><td>' + e(v.head) + '</td><td class="r">' + epfVchRs_(v.amount).slice(1) + '</td><td></td></tr><tr><td>To ' + e(v.fund) + '</td><td></td><td class="r">' + epfVchRs_(v.amount).slice(1) + '</td></tr>' +
    '<tr><th>Total</th><th class="r" style="text-align:right">' + epfVchRs_(v.amount).slice(1) + '</th><th class="r" style="text-align:right">' + epfVchRs_(v.amount).slice(1) + '</th></tr></table>' +
    '<p>Amount: <span class="big">' + epfVchRs_(v.amount) + '</span></p><p><b>' + epfVchWords_(v.amount) + '</b></p>' +
    epfPaperTable_([row('How it is paid', how || 'Through the bank'), cash || v.mode === 'BOOK' ? null : row('Bank of the payee', to || epfPaperLine_(50)), v.status === 'PAID' ? row('Paid on', v.paid + (v.reference ? ' · reference ' + e(v.reference) : '')) : null, v.journal ? row('In the books as', e(v.journal)) : null,
      row('Prepared', e(v.by || 'Not recorded') + (v.at ? ', ' + v.at : '')), row('Approved', v.approvedBy ? e(v.approvedBy) + (v.approvedAt ? ', ' + v.approvedAt : '') : 'Not yet approved in the portal')]) +
    '<br>' + epfPaperSign_(['Prepared by', '<span class="kn">ಕಾರ್ಯದರ್ಶಿ</span><br>Secretary', '<span class="kn">ಅಧ್ಯಕ್ಷರು</span><br>President']) +
    '<div class="of"><table><tr><td style="width:68%"><span class="kn">ಮೇಲಿನ ಮೊತ್ತವನ್ನು ಪಡೆದಿದ್ದೇನೆ.</span><br>Received the sum of <b>' + epfVchRs_(v.amount) + '</b>' + (cash ? ' in cash.' : '.') + '<br><br><br>' + epfPaperLine_(34) + '<br>Signature of the payee, with date</td><td>' +
    (cash && v.amount > 5000 ? '<div style="border:1px solid #333;height:78px;width:78px;text-align:center;font-size:8pt;margin-left:auto"><br>Revenue stamp</div>' : '') + '</td></tr></table></div>');
}
function epfVchChallanCopy_(v, bank, copy) {
  const e = epfPaperEsc_, cheque = v.mode === 'CHEQUE' || v.mode === 'BRANCH' || !!v.cheque, way = v.route;
  const ask = v.mode === 'CHEQUE' ? 'Payment by the cheque below, drawn on our account.' : v.mode === 'ONLINE' ? 'To be sent from our account through internet banking by <b>' + way + '</b>.' : v.mode === 'BANK' ? 'Payment from our account, details as below.'
    : 'Please debit our account and send the amount below by <b>' + way + '</b>. Our cheque is enclosed.';
  return '<p class="r"><b>' + copy + '</b></p>' + epfPaperTitle_('', 'ಬ್ಯಾಂಕ್ ಪಾವತಿ ಚಲನ್', 'BANK PAYMENT CHALLAN') +
    '<table style="margin:3px 0"><tr><td>The Branch Manager, <b>' + e(bank.bank) + '</b>, ' + epfVchOr_(bank.branch, 22) + ' branch</td><td class="r" style="width:34%">Voucher <b>' + e(v.number) + '</b><br>Date <b>' + v.date + '</b></td></tr></table><p>' + ask + '</p>' +
    '<table class="t" style="margin:8px 0"><tr><th style="width:19%">Our account</th><td colspan="3">' + e(bank.holder || EPF_PAPER_SOCIETY_) + '<br>Account no. <b>' + epfVchOr_(bank.account, 24) + '</b></td></tr>' +
    '<tr><th>Pay to</th><td colspan="3"><b>' + epfVchOr_(v.payee, 34) + '</b></td></tr><tr><th>Account no.</th><td><b>' + epfVchOr_(v.account, 22) + '</b></td><th style="width:12%">IFSC</th><td><b>' + epfVchOr_(v.ifsc, 14) + '</b></td></tr><tr><th>Bank, branch</th><td colspan="3">' + epfVchOr_(v.bank, 34) + '</td></tr>' +
    (cheque ? '<tr><th>Cheque no.</th><td>' + (v.alpha ? e(v.alpha) + ' ' : '') + epfVchOr_(v.cheque, 12) + '</td><th>Dated</th><td>' + epfVchOr_(v.chequeDate, 12) + '</td></tr><tr><th>Cheque in favour of</th><td colspan="3">' + epfVchOr_(v.nameOnCheque, 34) + '</td></tr>' : '') +
    '<tr><th>Amount</th><td colspan="3"><b style="font-size:12pt">' + epfVchRs_(v.amount) + '</b><br>' + epfVchWords_(v.amount) + '</td></tr><tr><th>Purpose</th><td colspan="3">' + e(v.particulars) + '</td></tr></table>' +
    '<br><br>' + epfPaperSign_(['Secretary', 'President', 'For the bank: UTR / journal no., date, signature and seal']);
}
// Two pages: the bank's copy on the full letterhead, the Society's own copy after it.
function epfVchChallanPages_(v, bank, d) { return [epfVchSheet_(d, true, epfVchChallanCopy_(v, bank, 'BANK’S COPY')), epfVchSheet_(d, false, epfVchChallanCopy_(v, bank, 'SOCIETY’S COPY'))]; }
// PNB's own request for the branch, word for word (annexure of its PPS note), with the cheque letters its other channels ask for.
function epfVchPpsPage_(v, bank, d) {
  const row = function (a, b) { return '<tr><td style="width:44%;padding:7px 6px">' + a + '</td><td style="padding:7px 6px"><b>' + b + '</b></td></tr>'; }, slash = function (d) { return String(d || '').replace(/-/g, '/'); };
  return epfVchSheet_(d, true, epfPaperTitle_('', '', 'REQUEST FOR SUBMISSION OF CHEQUE DETAILS IN POSITIVE PAY SYSTEM') +
    '<p>To<br>The Branch Manager<br><b>' + epfPaperEsc_(bank.bank) + '</b></p><table class="t" style="font-size:10.6pt">' + row('Branch Office', epfVchOr_(bank.branch, 30)) + row('Sol Id', epfVchOr_(bank.sol, 14)) + row('Account Number of Customer', epfVchOr_(bank.account, 26)) + row('Account Name of Customer', epfPaperEsc_(bank.holder || EPF_PAPER_SOCIETY_)) +
    row('Cheque Number', epfVchOr_(v.cheque, 14)) + row('Cheque alpha (letters printed with the number)', epfVchOr_(v.alpha, 8)) + row('Cheque Amount (Rs.)', epfVchRs_(v.amount).slice(1) + '<br><span style="font-weight:normal">' + epfVchWords_(v.amount) + '</span>') + row('Cheque Date (DD/MM/YYYY)', epfVchOr_(slash(v.chequeDate), 14)) +
    row('Payee/Beneficiary Name (same as mentioned on cheque)', epfVchOr_(v.nameOnCheque, 34)) + '</table><p>The cheque above is drawn by us. Please enter these details in the Positive Pay System.</p><br><br>' +
    '<table><tr><td>Date: ' + epfPaperLine_(16) + '</td><td style="text-align:center">' + epfPaperLine_(24) + '<br>Secretary</td><td style="text-align:center">' + epfPaperLine_(24) + '<br>President<br><span class="sm">Signature of Account Holder</span></td></tr></table>' +
    '<div class="of"><b>For the bank</b><br><br>Received on ' + epfPaperLine_(14) + ' at ' + epfPaperLine_(8) + ' &nbsp; Entered by ' + epfPaperLine_(18) + ' &nbsp; Seal</div>' +
    '<p class="sm">Voucher ' + epfPaperEsc_(v.number) + '. Give this to the bank at least one working day before the cheque is presented. PNB takes the same details in internet banking, in the PNB ONE app and on its website.</p>');
}
// what: VOUCHER, CHALLAN, PPS or ALL (every paper this payment needs).
function epfVchHtml_(v, what) {
  const d = { head: epfPaperHeadParse_(epfPaperHeadText_()) }, bank = v.bankPaper ? epfVchBank_(epfVchKey_(v.fund)) : null, all = what === 'ALL', pages = [];
  if (all || what === 'VOUCHER') pages.push(epfVchVoucherPage_(v, d));
  if (bank && (all || what === 'CHALLAN')) pages.push.apply(pages, epfVchChallanPages_(v, bank, d));
  if (bank && v.pps && (what === 'PPS' || all && v.pps === 'MUST')) pages.push(epfVchPpsPage_(v, bank, d));
  if (!pages.length) throw new Error(what === 'PPS' ? 'This payment has no cheque of ₹50,000 or more, so there is no PPS form.' : 'This payment does not go through a bank, so there is no challan.');
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + EPF_PAPER_CSS_ + '</style></head><body>' + pages.map(function (p, i) { return '<div class="pg' + (i === pages.length - 1 ? ' end' : '') + '">' + p + '</div>'; }).join('') + '</body></html>';
}
function epfAdminVoucherPapers(token, number, what) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const row = epfVchFind_(epfVchTable_(), number);
      if (!row) throw new Error('Voucher ' + number + ' was not found.');
      if (epfVchState_(row) === 'CANCELLED') throw new Error('This voucher is cancelled.');
      const part = ['VOUCHER', 'CHALLAN', 'PPS'].indexOf(what) >= 0 ? what : 'ALL', name = String(number).replace(/\//g, '-') + (part === 'ALL' ? '' : '-' + part.toLowerCase()), out = { success: true, html: epfVchHtml_(epfVchShow_(row, admin), part), fileName: name + '.pdf' };
      try { out.pdf = Utilities.base64Encode(Utilities.newBlob(out.html, 'text/html', name + '.html').getAs('application/pdf').getBytes()); } catch (error) { out.message = 'Google could not make the PDF (' + (error.message || error) + '); the page opens to print instead.'; }
      return out;
    });
  } catch (error) { return { success: false, message: error.message || 'The papers could not be made.' }; }
}
