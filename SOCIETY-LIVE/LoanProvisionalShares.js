/*
 * Loan eligibility counts share contributions the member has paid and sent,
 * although the bank statement has not confirmed them yet (owner, 26-12-2026).
 *
 * Member and administrator see one figure, with the part that rests on such
 * payments named beside it. Application and sanction go on with it. The loan
 * MONEY waits: a sanction that needs these shares keeps the share value it
 * needs (Loan Applications, 'Share Value Needed at Sanction'), and it is paid
 * out only when the confirmed shares reach that value. A payment that is
 * rejected, or not found in the bank, stops counting by itself.
 *
 * Which payments count is the rule of ProvisionalPayments.js, so the shares
 * shown as "Received, subject to bank check" are the shares counted here.
 */
const EPF_WS_NEED_ = 'Share Value Needed at Sanction';

// Shares in waiting payments of one member. The same money sent twice (one bank
// reference) counts once. A part payment has no shares yet and adds nothing.
function epfWsWaiting_(memberId) {
  const out = { shares: 0, credit: 0, items: [] }, seen = Object.create(null);
  epfSafeCall_(function () { return epfPvList_(memberId).items; }, []).forEach(function (x) {
    const shares = x.parts.reduce(function (n, p) { return n + (p.kind === 'SHARES' ? Math.max(0, Math.floor(p.shares || 0)) : 0); }, 0);
    const ref = String(x.reference || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
    if (!shares || (ref && seen[ref])) return;
    if (ref) seen[ref] = true;
    out.shares += shares;
    out.items.push({ pi: x.pi, date: x.date, amount: x.amount, shares: shares });
  });
  out.credit = out.shares * 100;
  return out;
}

function epfWsWords_(items) {
  return items.map(function (x) { return x.shares + ' shares, ' + epfPayRupees_(x.amount) + ' paid on ' + x.date + ' (' + x.pi + ')'; }).join('; ');
}

// Eligible amount for each ₹1 of share value: 5, or months to retirement / 12
// in the last five years. Within six months the fixed ₹1,00,000 limit applies.
function epfWsTimes_(months) {
  const m = months == null || months === '' ? null : Number(months);
  return m == null || m >= 60 || m < 6 ? 5 : m / 12;
}

// The note beside the eligibility, worked out from the figures that stand there
// (also after a relaxation). '' when nothing rests on a waiting payment.
function epfWsNote_(e) {
  const items = e.waitingSharePayments || [];
  e.provisionalShareNote = '';
  if (!items.length || e.oneTimeRepayment) return e;
  const sure = Number(e.confirmedShareCredit) || 0, months = e.monthsToRetirement;
  const byService = months == null ? 0 : months < 6 ? 100000 : sure * epfWsTimes_(months);
  const gross = Math.max(0, Math.floor(Math.min(sure * 5, byService, Number(e.salaryLimit) || 0, 1000000)));
  e.confirmedGrossEligibleAmount = gross;
  e.confirmedEligibleAmount = Math.max(0, gross - (Number(e.existingRegularOutstanding) || 0));
  e.provisionalShareNote = 'The shares include ' + epfPayRupees_(e.provisionalShareCredit) + ' not yet confirmed from the bank statement: ' + epfWsWords_(items) +
    '. On confirmed shares alone (' + epfPayRupees_(sure) + ') the eligible amount is ' + epfPayRupees_(e.confirmedEligibleAmount) +
    '. The application and the sanction can go on; what rests on the unconfirmed shares is paid out only after the Society finds this payment in the bank.';
  return e;
}

// Share value a sanction needs, or 0 when the confirmed shares are enough.
// amount: the sanctioned figure (in a rebond it includes the running loan).
function epfWsNeed_(e, amount, rebond, special) {
  if (!(Number(e.provisionalShareCredit) > 0) || e.oneTimeRepayment) return 0;
  const total = Number(e.existingRegularOutstanding) || 0, same = e.existingSameTypePrincipal == null ? total : Number(e.existingSameTypePrincipal) || 0;
  const loan = Number(amount) + (rebond ? Math.max(0, total - same) : total);
  const need = Math.ceil(Math.round(loan / (special ? 5 : epfWsTimes_(e.monthsToRetirement)) * 100) / 10000) * 100;
  return need > Number(e.confirmedShareCredit) ? need : 0;
}

// Kept with every sanction; a sanction saved again replaces it.
function epfWsSaveNeed_(record, e, amount, rebond) {
  const special = String(epfReadCell_(record, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [EPF_WS_NEED_]), need = epfWsNeed_(e, amount, rebond, special);
  epfSetRecordFields_(table, record, (function () { const f = {}; f[EPF_WS_NEED_] = need || ''; return f; })());
  return need ? ' This sanction needs shares of ' + epfPayRupees_(need) + ', of which ' + epfPayRupees_(e.confirmedShareCredit) + ' are confirmed. The loan can be paid out only after the share payment is found in the bank statement and accepted.' : '';
}

// Why a sanctioned loan cannot be paid out yet ('' = it can).
function epfWsPayoutProblem_(application, memberId) {
  // A festival advance has no sanction of its own before the payout.
  const need = epfIsFestivalLoan_(application) ? Math.ceil(23456 / 500) * 100 : Number(epfReadCell_(application, EPF_WS_NEED_)) || 0;
  if (!need) return '';
  const sure = epfShareBalance_(memberId).credit;
  if (sure >= need) return '';
  const waiting = epfWsWaiting_(memberId);
  return 'This loan needs shares of ' + epfPayRupees_(need) + '; ' + epfPayRupees_(sure) + ' are confirmed. ' + (waiting.items.length
    ? 'Waiting for the bank statement: ' + epfWsWords_(waiting.items) + '. Upload the statement, accept the payment in Payment Verification, then pay out.'
    : 'The share payment it was sanctioned on was not confirmed from the bank. The member pays the shares, or the sanction is revised to a lower amount, before anything is paid out.');
}

// For the list of applications: the member's share payments still waiting, while
// the loan is not paid out.
function epfWsText_(row, memberId) {
  if (/disbursed|rejected|cancel|void|closed/.test(epfNormalize_(epfReadCell_(row, 'Application Status')))) return '';
  const waiting = epfWsWaiting_(memberId), need = Number(epfReadCell_(row, EPF_WS_NEED_)) || 0;
  if (!waiting.items.length) return need ? epfWsPayoutProblem_(row, memberId) : '';
  return epfPayRupees_(waiting.credit) + ' of share value is counted before the bank check: ' + epfWsWords_(waiting.items) + '.' + (need ? ' The loan is paid out only after this is confirmed.' : '');
}
