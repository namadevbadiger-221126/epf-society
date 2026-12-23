/**
 * Share contribution received in part (owner, 23-12-2026): a member pays ₹100
 * towards shares and no due is recorded. While reconciling, the administrator
 * chooses what happened to the rest of the ₹525:
 *   CASH: paid in cash at the office. Bank ₹100, Cash in Hand ₹425, 5 shares.
 *   DUE:  not paid. ₹400 share contribution and ₹25 share fee become due.
 * The bank part is kept in Member Payment Credits (PartPayment.js) until the
 * rest is there; the shares are counted only then. A payment sent as share
 * contribution that is really the fee of earlier shares is taken as share fee.
 */

// What is still to be paid for the shares: the money received goes to the
// share value first, then to the share fee.
function epfShareRest_(full, held) {
  const total = epfCbRound_(full), got = epfCbRound_(held), shares = Math.round(total / 105);
  const still = Math.max(0, epfCbRound_(total - got)), share = Math.min(still, Math.max(0, epfCbRound_(shares * 100 - got)));
  return { shares: shares, full: total, held: got, still: still, share: share, fee: epfCbRound_(still - share) };
}

function epfShareRestText_(r) {
  return [r.share > 0.005 ? 'share contribution ' + epfPpMoney_(r.share) : '', r.fee > 0.005 ? 'share fee ' + epfPpMoney_(r.fee) : ''].filter(Boolean).join(' and ');
}

// For the review dialog: shares held, the part kept earlier, share fee due.
function epfShareReviewContext_(memberId) {
  const kept = epfPpHeld_(memberId, 'SHARES');
  return { current: epfShareHeldCount_(memberId), kept: kept.held, keptFull: kept.held > 0 ? (kept.full || epfPpDefaultFull_('SHARES', kept.held)) : 0, feeDue: epfShareFeeDueOf_(memberId) };
}

function epfShareHeldCount_(memberId) {
  return epfSafeCall_(function () { return Number(epfSmartPaymentOptions_(memberId, new Date()).shares.current) || 0; }, 0);
}

/* ------------- Payment Verification → Review payment allocation ------------- */

// Fills the payment details (d) of a "Share contribution" component.
function epfShareReviewShares_(memberId, line, amount, d) {
  const n = Number(line.numberOfShares), rest = String(line.shareRest || '').toUpperCase();
  if (!Number.isInteger(n) || n < 5 || n % 5 !== 0) throw new Error('Enter all the shares the member is buying, in groups of 5 (5, 10, 15 …).');
  const full = n * 105, kept = epfPpHeld_(memberId, 'SHARES').held, same = function (a, b) { return Math.abs(a - b) < 0.005; };
  d.paymentType = 'Share Contribution';
  const buy = function (fee) { d.numberOfShares = n; d.shareValueAmount = n * 100; d.shareFeeAmount = fee; };
  if (same(amount, full)) return buy(n * 5);
  if (kept > 0.005 && same(amount + kept, full)) {
    buy(n * 5);
    d.priorCreditApplications = epfPlanPaymentCreditUse_(memberId, 'Share Contribution', kept);
    d.priorCreditUsed = kept; d.amount = full; d.appliedAmount = full;
    d.shareNote = epfPpMoney_(amount) + ' now and ' + epfPpMoney_(kept) + ' kept earlier make ' + epfPpMoney_(full) + ' for ' + n + ' shares.';
    return;
  }
  if (!rest && same(amount, n * 100)) {
    buy(0);
    d.shareNote = 'Share fee ' + epfPpMoney_(n * 5) + ' is not paid. It is kept as due from the member.';
    return;
  }
  const after = epfShareRest_(full, kept + amount);
  if (!(after.still > 0)) throw new Error(epfPpMoney_(amount) + (kept > 0.005 ? ' with ' + epfPpMoney_(kept) + ' kept earlier' : '') + ' is more than ' + n + ' shares (' + epfPpMoney_(full) + '). Enter the right number of shares, or put the extra in another component.');
  if (rest !== 'CASH' && rest !== 'DUE') throw new Error(n + ' shares are ' + epfPpMoney_(full) + '; ' + epfPpMoney_(after.still) + ' is still to be paid (' + epfShareRestText_(after) + '). Choose whether it was paid in cash or becomes due from the member.');
  // The bank part is kept for the member first, in both cases.
  d.numberOfShares = 0; d.amount = 0; d.appliedAmount = 0; d.cashAppliedAmount = 0; d.creditAmount = amount;
  d.shareRest = Object.assign({ how: rest, bank: amount, kept: kept }, after);
  if (rest === 'CASH') {
    const cash = epfPpCashCheck_(memberId, 'The member', after.still, line.cashDate, line.cashReceipt);
    d.shareRest.cashDate = String(line.cashDate); d.shareRest.cashReceipt = cash.receipt;
  }
  d.shareNote = epfShareRestNote_(d.shareRest);
}

function epfShareRestNote_(r) {
  const from = 'Through the bank ' + epfPpMoney_(r.bank) + (r.kept > 0.005 ? ', kept earlier ' + epfPpMoney_(r.kept) : '');
  return r.how === 'CASH'
    ? from + ', in cash ' + epfPpMoney_(r.still) + ' on ' + String(r.cashDate).split('-').reverse().join('-') + ' (cash receipt ' + r.cashReceipt + '). Total ' + epfPpMoney_(r.full) + ' for ' + r.shares + ' shares: share value ' + epfPpMoney_(r.shares * 100) + ' and share fee ' + epfPpMoney_(r.shares * 5) + '.'
    : from + ' is kept towards ' + r.shares + ' shares (' + epfPpMoney_(r.full) + '). Still to be paid: ' + epfShareRestText_(r) + ', ' + epfPpMoney_(r.still) + ' in all. The shares are added when it is paid.';
}

// Fills the details of a "Share fee for shares paid earlier" component. When
// no due (or a smaller one) is recorded, the missing due is recorded with it.
function epfShareReviewFee_(memberId, line, amount, d) {
  const due = epfShareFeeDueOf_(memberId), missing = Math.max(0, epfCbRound_(amount - due));
  d.paymentType = 'Share Fee Due';
  if (!(missing > 0)) {
    d.shareNote = 'Share fee due ' + epfPpMoney_(due) + ', after this payment ' + epfPpMoney_(epfCbRound_(due - amount)) + '.';
    return;
  }
  const shares = missing / EPF_SHARE_FEE_PER_SHARE_, held = epfShareHeldCount_(memberId);
  if (Math.abs(shares - Math.round(shares)) > 1e-9) throw new Error('The share fee is ₹5 a share. ' + epfPpMoney_(missing) + ' is not the fee of whole shares.');
  if (shares > held) throw new Error('The member holds ' + held + ' shares; ' + epfPpMoney_(missing) + ' would be the fee of ' + shares + ' shares. Record the shares first, or choose another payment head.');
  if (line.feeUnpaidBefore !== true) throw new Error('No unpaid share fee of ' + epfPpMoney_(amount) + ' is recorded for this member. Tick the box to confirm that ' + shares + ' shares were recorded earlier without their share fee.');
  d.shareFeeToRecord = { shares: Math.round(shares), amount: missing };
  d.shareNote = 'Share fee ' + epfPpMoney_(missing) + ' on ' + Math.round(shares) + ' shares recorded earlier without the fee: noted as due and paid with this payment.';
}

// Before / after each component is posted. Safe to run again when a stopped
// allocation is resumed.
function epfShareReviewBefore_(child, memberId, d, adminId) {
  const f = d.shareFeeToRecord;
  if (!f) return;
  epfJournalPost_({ sourceType: 'SHARE_FEE_DUE', sourceId: 'SFD-' + child, date: epfParseLoanDate_(d.paymentDate) || new Date(), memberId: memberId,
    description: 'Share fee due on ' + f.shares + ' shares recorded earlier without the fee, paid with ' + child, paymentMode: '', reference: '', preparedBy: adminId,
    lines: [{ accountName: EPF_SHARE_FEE_DUE_ACCOUNT_, debit: f.amount, credit: 0, description: 'Share fee due from ' + memberId + ' on ' + f.shares + ' shares' },
      { accountName: 'Share Fee Income', debit: 0, credit: f.amount, description: 'Share fee on ' + f.shares + ' shares' }] });
}

function epfShareReviewAfter_(child, memberId, d, admin) {
  const r = d.shareRest;
  if (!r) return;
  const kept = epfPpHeld_(memberId, 'SHARES');
  if (!kept.rows.some(function (row) { return String(epfReadCell_(row, 'Source Intimation ID')).trim() === child; })) return; // already completed
  kept.rows.forEach(function (row) { epfSetRecordFields_(kept.table, row, { 'Full Amount Due': r.full }); });
  if (r.how !== 'CASH') return;
  epfPpCashComplete_(admin, { memberId: memberId, holdFor: 'SHARES', amount: r.still, cashDate: r.cashDate, cashReceipt: r.cashReceipt, note: 'bank part ' + child, noEmail: true });
}

/* ------------------------------ Voiding ------------------------------ */

// PI-…, or one of its parts PI-…-S01.
function epfIsPaymentPart_(source, id) {
  const s = String(source || '').trim();
  return s === id || (s.indexOf(id + '-S') === 0 && /^\d+$/.test(s.slice(id.length + 2)));
}

// A voided payment had used a kept part payment: the kept part is given back.
function epfShareGiveBackKept_(id, memberId) {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS)) return 0;
  const table = epfPpCreditTable_(), stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
  let total = 0;
  table.records.forEach(function (row) {
    if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) || epfNormalize_(epfReadCell_(row, 'Payment Category')) !== 'sharecontribution') return;
    const history = String(epfReadCell_(row, 'Application History') || '');
    if (history.indexOf('Given back: ' + id + ' voided') >= 0) return;
    const back = epfCbRound_(history.split('\n').reduce(function (sum, text) {
      const m = text.match(/Payment Intimation: (\S+) \| Applied ₹([0-9.]+)/);
      return m && epfIsPaymentPart_(m[1], id) ? sum + Number(m[2]) : sum;
    }, 0));
    if (!(back > 0)) return;
    total = epfCbRound_(total + back);
    epfSetRecordFields_(table, row, { 'Remaining Credit Amount': epfCbRound_((Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) + back),
      'Applied Credit Amount': Math.max(0, epfCbRound_((Number(epfReadCell_(row, 'Applied Credit Amount')) || 0) - back)), 'Credit Status': 'AVAILABLE',
      'Application History': history + '\n' + stamp + ' | Given back: ' + id + ' voided | ₹' + back.toFixed(2) });
  });
  return total;
}
