/**
 * Revise Monthly EMI (owner, 26-12-2026: "no option to fix revised emi and the
 * emi which is altered is shown with wrong details").
 *
 * Why it was wrong: a loan keeps its EMI and its number of months in two places
 * and nothing worked one out from the other, so an EMI that was altered kept
 * the months of the old one. Loans opened from Tally without a regular receipt
 * amount had no EMI at all, and no screen could enter it.
 *
 * Any administrator prepares the new EMI, a different administrator or the
 * Audit Cell approves it (Member Cleanup Requests, action REVISE_EMI). Two ways:
 *  - recorded wrongly: the new EMI counts for every month of the loan;
 *  - changed from a month: earlier months keep the EMI they had. These are kept
 *    on the loan in the column "EMI History":
 *    [{ before: '2026-12', emi: 18000 }] = months before December 2026.
 * No money, balance, receipt or Journal entry is changed. The number of months
 * is always worked out again from the principal, the rate and the EMI.
 * Screen: EmiRevisionUI.html.
 */
const EPF_ER_HISTORY_ = 'EMI History';

function epfLoanEmiHistory_(loan) {
  let list = [];
  try { list = JSON.parse(String(epfReadCell_(loan || {}, EPF_ER_HISTORY_) || '[]')); } catch (ignore) { list = []; }
  return (Array.isArray(list) ? list : []).filter(function (x) { return x && /^\d{4}-\d{2}$/.test(String(x.before)) && Number(x.emi) >= 0; })
    .map(function (x) { return { before: String(x.before), emi: Number(x.emi) }; }).sort(function (a, b) { return a.before < b.before ? -1 : a.before > b.before ? 1 : 0; });
}

// The EMI of a month ('2026-12') as a function. Use this, not "EMI Amount",
// wherever an EMI is compared with a month that may be in the past.
function epfLoanEmiOf_(loan) {
  const now = Math.max(0, Number(epfReadCell_(loan || {}, 'EMI Amount')) || 0), history = epfLoanEmiHistory_(loan);
  return function (month) {
    const old = history.find(function (x) { return String(month) < x.before; });
    return old ? old.emi : now;
  };
}

function epfErMonth_(date) { return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM'); }

// EMI months from the start of the loan's schedule to today (those already due).
function epfErElapsed_(loan, today) {
  const first = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date')), baseline = epfLoanEmiScheduleBaseline_(loan), out = [];
  if (!first) return out;
  for (let i = 0; i < 600; i++) {
    const m = new Date(first.getFullYear(), first.getMonth() + i, 1);
    const due = new Date(m.getFullYear(), m.getMonth(), Math.min(first.getDate(), new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()));
    if (due > today) break;
    if (!baseline || due > baseline) out.push(epfErMonth_(due));
  }
  return out;
}

function epfErLoans_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.filter(function (r) {
    return epfLoanIsOpen_(r) && !epfIsApartLoan_(r) && !epfLoanIsBulk_(r) && epfReadCell_(r, 'Member ID') && epfReadCell_(r, 'Loan Account ID');
  });
}

// What stands on a loan now, and what is wrong with it ('' = nothing).
function epfErNow_(loan, today) {
  const num = function (f) { return Math.max(0, Number(epfReadCell_(loan, f)) || 0); };
  const principal = epfCbRound_(num('Outstanding Principal')), rate = num('Annual Interest Rate'), emi = epfCbRound_(num('EMI Amount')), months = num('Repayment Period (Months)');
  const elapsed = epfErElapsed_(loan, today).length, left = epfTallySetupMonths_(principal, rate, emi), fits = left === '' ? '' : elapsed + left;
  const first = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
  let problem = '';
  if (!(emi > 0)) problem = 'NO_EMI';
  else if (!first) problem = 'NO_DATE';
  else if (left === '' && principal > 0) problem = 'TOO_SMALL';
  // Extra payments shorten a loan, so only an EMI that needs more months, or
  // months that are far too many (half as long again), is a mistake.
  else if (!months || fits > months + 2 || months > fits * 1.5 + 6) problem = 'MONTHS';
  return { principal: principal, rate: rate, emi: emi, months: months, elapsed: elapsed, left: left, fits: fits, first: first ? epfRsDay_(first) : '', problem: problem };
}
const EPF_ER_PROBLEMS_ = {
  NO_EMI: 'No monthly EMI is recorded.', NO_DATE: 'The first EMI date is not recorded.',
  TOO_SMALL: 'The EMI does not even cover the monthly interest.', MONTHS: 'The EMI and the number of months do not fit together.'
};

function epfAdminEmiRevisionList(token) {
  try {
    const admin = epfRequireAdmin_(token), today = epfParseLoanDate_(new Date()), names = Object.create(null);
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[epfRsMemberKey_(epfReadCell_(m, 'Member ID'))] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
    const waiting = Object.create(null);
    if (epfFindSheet_(EPF_MT_REQ_SHEET_)) epfReadTable_(EPF_MT_REQ_SHEET_, false).records.forEach(function (r) {
      if (String(epfReadCell_(r, 'Action')) === 'REVISE_EMI' && String(epfReadCell_(r, 'Status')) === 'PENDING_APPROVAL') waiting[String(epfReadCell_(r, 'Target')).trim()] = { id: String(epfReadCell_(r, 'Request ID')), by: String(epfReadCell_(r, 'Prepared By')), state: 'WAITING' };
    });
    const rows = epfErLoans_().map(function (loan) {
      const memberId = String(epfReadCell_(loan, 'Member ID')).trim(), account = String(epfReadCell_(loan, 'Loan Account ID')).trim(), n = epfErNow_(loan, today);
      return Object.assign(n, { memberId: memberId, name: names[epfRsMemberKey_(memberId)] || '', loan: account, problemText: EPF_ER_PROBLEMS_[n.problem] || '', waiting: waiting[account] || null,
        history: epfLoanEmiHistory_(loan).map(function (x) { return { before: epfMtMonthLabel_(x.before), emi: x.emi }; }) });
    }).sort(function (a, b) { return (a.problem ? 0 : 1) - (b.problem ? 0 : 1) || a.name.localeCompare(b.name); });
    return { success: true, me: admin.userId, thisMonth: epfErMonth_(today), rows: rows };
  } catch (error) { return { success: false, message: error.message || 'The loans could not be read.' }; }
}

// input: { target: loan account, memberId, amount: new EMI, month: '' (recorded
// wrongly) or 'yyyy-MM' (changed from), date: first EMI date when missing }.
function epfErPlan_(input) {
  const m = epfRsMoney_, r2 = epfCbRound_, account = String(input.target || input.loan || '').trim(), memberId = String(input.memberId || '').trim(), today = epfParseLoanDate_(new Date());
  const loan = epfErLoans_().find(function (r) { return String(epfReadCell_(r, 'Loan Account ID')).trim() === account && (!memberId || epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)); });
  if (!loan) throw new Error('Loan ' + (account || '') + ' is not an open loan with a monthly EMI. Reload the list.');
  const p = { loan: loan, account: account, memberId: String(epfReadCell_(loan, 'Member ID')).trim(), notes: [] }, before = epfErNow_(loan, today);
  p.emi = r2(Number(input.amount));
  if (!(p.emi > 0)) throw new Error('Enter the new monthly EMI.');
  if (!(before.principal > 0)) throw new Error('No principal is left on this loan.');
  if (!(before.rate > 0)) throw new Error('The interest rate is not recorded on this loan. Enter it first (Loans sheet, Annual Interest Rate).');
  p.fields = { 'EMI Amount': p.emi };
  if (!before.first) {
    const first = epfParseLoanDate_(input.date);
    if (!first) throw new Error('The first EMI date is not recorded on this loan. Enter it as well.');
    p.fields['First EMI Date'] = first; p.first = first;
  }
  const next = Object.assign({}, loan, p.fields), left = epfTallySetupMonths_(before.principal, before.rate, p.emi);
  if (left === '') throw new Error('The interest of one month on ' + m(before.principal) + ' at ' + before.rate + ' % is ' + m(before.principal * before.rate / 1200) + '. The EMI must be more than that, or the loan is never repaid.');
  if (left > 600) throw new Error('With this EMI the loan would take ' + left + ' months.');
  const emiOf = epfLoanEmiOf_(loan), months = epfErElapsed_(next, today), current = epfErMonth_(today), start = months[0] || (epfParseLoanDate_(next['First EMI Date'] || epfReadCell_(loan, 'First EMI Date')) ? epfErMonth_(epfParseLoanDate_(next['First EMI Date'] || epfReadCell_(loan, 'First EMI Date'))) : current);
  let month = String(input.month || '').trim(), history = [];
  if (month && !/^\d{4}-\d{2}$/.test(month)) throw new Error('Choose the month from which the new EMI counts.');
  if (month && month > epfErMonth_(new Date(today.getFullYear(), today.getMonth() + 12, 1))) throw new Error('Choose a month within the next 12 months.');
  if (month && month <= start) month = ''; // from the first month on = the whole loan
  if (month) {
    const past = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1), was = emiOf(epfErMonth_(past));
    history = epfLoanEmiHistory_(loan).filter(function (x) { return x.before < month; });
    if (Math.abs(was - p.emi) > 0.004) history.push({ before: month, emi: was });
  }
  p.month = month;
  p.fields[EPF_ER_HISTORY_] = history.length ? JSON.stringify(history) : '';
  p.fields['Repayment Period (Months)'] = months.length + left;
  const lastEmi = epfReadCell_(loan, 'Last EMI Date');
  if (lastEmi !== '' && lastEmi != null) p.fields['Last EMI Date'] = new Date(today.getFullYear(), today.getMonth() + left, epfEmiDay_(loan));
  const same = p.emi === before.emi && String(epfReadCell_(loan, EPF_ER_HISTORY_) || '') === p.fields[EPF_ER_HISTORY_] && !p.first;
  if (same && before.months === months.length + left) throw new Error('This is what the loan already has. Nothing to change.');

  const after = Object.assign({}, loan);
  Object.keys(p.fields).forEach(function (f) {
    const key = Object.keys(after).find(function (k) { return epfNormalize_(k) === epfNormalize_(f); }) || f;
    after[key] = p.fields[f];
  });
  const due = function (l) { return epfSafeCall_(function () { return epfLoanDueSnapshot_(p.memberId, l, today); }, null); }, d0 = due(loan), d1 = due(after);
  const over = function (d) { return d ? (d.scheduledEmiArrears > 0.5 ? m(d.scheduledEmiArrears) + ' (' + d.missedEmiMonths.join(', ') + ')' : 'Nothing') : 'Not known'; };
  p.rows = [['Monthly EMI' + (month ? ' from ' + epfMtMonthLabel_(month) : ''), before.emi ? m(before.emi) : 'Not recorded', m(p.emi)],
    ['Principal left (does not change)', m(before.principal), m(before.principal)],
    ['Months still to pay from today', before.left === '' ? '–' : String(before.left), String(left)],
    ['Total months recorded on the loan', before.months ? String(before.months) : 'Not recorded', String(months.length + left)],
    ['EMI overdue today', over(d0), over(d1)]];
  if (month) p.rows.splice(1, 0, ['Monthly EMI before ' + epfMtMonthLabel_(month), before.emi ? m(before.emi) : 'Not recorded', m(emiOf(epfErMonth_(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1))))]);
  if (p.first) p.rows.push(['First EMI date', 'Not recorded', epfRsDay_(p.first)]);
  const booked = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.filter(function (r) {
    return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId) && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified' &&
      Object.keys(epfVerifiedEmiMonthAllocations_(r, emiOf, Number(epfReadCell_(r, 'Total Amount')) || 0, Number(epfReadCell_(r, 'Penalty Amount')) || 0)).some(function (k) { return !month || k >= month; });
  }).length;
  if (booked) p.notes.push(booked + ' receipt(s) already have EMI months counted with the earlier EMI. Money and balances stay right; to count those months again with the new EMI, use “Put EMI months in date order…” on Member-wise Transactions afterwards.');
  if (epfFindSheet_(EPF_LEGACY_LOAN_CASES_)) epfReadTable_(EPF_LEGACY_LOAN_CASES_, false).records.forEach(function (c) {
    const st = String(epfReadCell_(c, 'Case Status') || ''), old = Number(epfReadCell_(c, 'EMI Amount')) || 0;
    if ([epfReadCell_(c, 'Existing Loan Account ID'), epfReadCell_(c, 'Proposed Loan Account ID')].map(String).indexOf(account) < 0 || /ACCEPT|CLOSED|CANCEL|REJECT|SUPERSEDED/i.test(st) || Math.abs(old - p.emi) < 0.005) return;
    p.notes.push('A historical loan statement with an EMI of ' + m(old) + ' is still open (' + epfReadCell_(c, 'Case ID') + ', ' + st.toLowerCase().replace(/_/g, ' ') + '). Revise it too (Legacy loan account review → Edit and reissue): when it is accepted, its EMI is written on the loan.');
  });
  p.text = 'Loan ' + account + ': monthly EMI ' + (before.emi ? m(before.emi) : 'not recorded') + ' → ' + m(p.emi) + (month ? ' from ' + epfMtMonthLabel_(month) + ' (earlier months keep their EMI)' : ' for all months of the loan') +
    '. Principal ' + m(before.principal) + ' at ' + before.rate + ' %: ' + left + ' more month(s), ' + (months.length + left) + ' in all (recorded now: ' + (before.months || 'none') + ').' + (p.first ? ' First EMI date ' + epfRsDay_(p.first) + '.' : '') +
    ' EMI overdue today: ' + over(d0) + ' → ' + over(d1) + '. No payment, balance, interest or Journal entry changes.' + (p.notes.length ? ' Note: ' + p.notes.join(' ') : '');
  // The principal and the months still move while a request waits; only the loan's own terms count.
  p.key = JSON.stringify([account, before.emi, before.months, String(epfReadCell_(loan, EPF_ER_HISTORY_) || ''), before.first, p.emi, month]);
  p.months = months.length + left; p.left = left;
  return p;
}

function epfAdminEmiRevisionPreview(token, input) {
  try {
    epfRequireAdmin_(token);
    const p = epfErPlan_(input || {});
    return { success: true, rows: p.rows, notes: p.notes, text: p.text };
  } catch (error) { return { success: false, message: error.message || 'The new EMI could not be worked out.' }; }
}

// Carried out only from an approved request (epfAdminDecideCleanup).
function epfErApply_(admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('A revised EMI needs the approval of a second administrator.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = epfErPlan_(input);
    if (p.key !== String(input.key)) throw new Error('The loan changed since this was prepared. Prepare it again.');
    p.fields['EMI Revised At'] = new Date(); p.fields['EMI Revised By'] = admin.userId;
    p.fields['EMI Revision Note'] = (String(epfReadCell_(p.loan, 'EMI Revision Note') || '') + '\n' + epfRsDay_(new Date()) + ' ' + requestId + ': ' + p.rows[0][1] + ' → ' + p.rows[0][2] + (p.month ? ' from ' + p.month : '') + ' · ' + reason).trim().slice(-3000);
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, Object.keys(p.fields)), row = table.records.find(function (r) { return r._rowNumber === p.loan._rowNumber; });
    epfSetRecordFields_(table, row, p.fields);
    return { success: true, message: p.text };
  } finally { lock.releaseLock(); }
}
