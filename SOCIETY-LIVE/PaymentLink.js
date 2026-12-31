/*
 * Private link of one payment (owner, 22-12-2026): the emails about a payment
 * a member sent carry a link that opens that payment only.
 *
 * The link is not a login: it gives no session, and the page shows no name,
 * Member ID, account number, balance or other payment. On it the member sees
 * the payment and its present status, the receipt once accepted, "Edit and
 * send again" when the office asked for it, and can report that something is
 * wrong. Everything else is behind the normal login.
 *
 * Only the SHA-256 of the 64-character key is kept (sheet "Payment Links"),
 * with the payment, the member and the email it was sent to. It ends after
 * EPF_PAYMENT_LINK_DAYS_ days, or when the member's registered email changes.
 * No one-time code (owner: no email code for payments).
 */

const EPF_PAYMENT_LINKS_SHEET_ = 'Payment Links';
const EPF_PAYMENT_LINK_DAYS_ = 30;
const EPF_PAYMENT_LINK_FIELDS_ = ['Link Hash', 'Intimation ID', 'Member ID', 'Email Hash', 'Created At', 'Expires At', 'First Opened At', 'Last Opened At'];
const EPF_PAYMENT_LINK_PURPOSES_ = ['LOAN', 'LOANSHARES', 'SHARES', 'SHAREFEE', 'FEE', 'FESTIVAL'];

function epfPaymentLinkEmailHash_(email) { return epfHash_('PAYMENT_LINK|' + String(email || '').trim().toLowerCase()); }

// A new link for this payment, or null (the email then points to the login).
function epfPaymentLinkFor_(pi, memberId, email) {
  if (typeof EPF_SUPPRESS_EMAIL_ !== 'undefined' && EPF_SUPPRESS_EMAIL_) return null;
  return epfSafeCall_(function () {
    const id = String(pi || '').trim();
    if (!id || !epfPaymentLinkRow_(id, memberId)) return null;
    const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), now = new Date(), until = new Date(now.getTime() + EPF_PAYMENT_LINK_DAYS_ * 86400000);
    const url = epfRdBaseUrl_() + '?payment=' + key;
    if (!epfFindSheet_(EPF_PAYMENT_LINKS_SHEET_)) {
      const sheet = epfGetSpreadsheet_().insertSheet(EPF_PAYMENT_LINKS_SHEET_);
      sheet.getRange(1, 1, 1, EPF_PAYMENT_LINK_FIELDS_.length).setValues([EPF_PAYMENT_LINK_FIELDS_]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    epfAppendRecord_(EPF_PAYMENT_LINKS_SHEET_, { 'Link Hash': epfHash_(key), 'Intimation ID': id, 'Member ID': String(memberId || '').trim(), 'Email Hash': epfPaymentLinkEmailHash_(email), 'Created At': now, 'Expires At': until });
    return { url: url, label: 'Open this payment', until: epfPayDay_(until) };
  }, null);
}

// Lines for the email that carries the link.
function epfPaymentLinkLines_(link) {
  return link ? ['', 'The private link below opens this payment only: its status, its receipt once accepted, and a way to correct it or to tell us that something is wrong. It works until ' + link.until + '. Keep it private. For anything else, log in to the Society portal.'] : [];
}

function epfPaymentLinkRow_(pi, memberId) {
  return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.find(function (r) {
    return String(epfReadCell_(r, 'Intimation ID')).trim() === String(pi || '').trim() && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId);
  }) || null;
}

// The payment behind a link. Every call from the page goes through this.
function epfPaymentLinkOpen_(key) {
  const wrong = 'This link is not valid. Log in to the Society portal to see your payments.', value = String(key || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(value) || !epfFindSheet_(EPF_PAYMENT_LINKS_SHEET_)) throw new Error(wrong);
  const table = epfReadTable_(EPF_PAYMENT_LINKS_SHEET_, false), hash = epfHash_(value);
  const link = table.records.find(function (r) { return String(epfReadCell_(r, 'Link Hash')) === hash; });
  if (!link) throw new Error(wrong);
  const until = new Date(epfReadCell_(link, 'Expires At'));
  if (isNaN(until.getTime()) || until.getTime() < Date.now()) throw new Error('This link has ended. Log in to the Society portal to see this payment.');
  const memberId = String(epfReadCell_(link, 'Member ID')).trim(), member = epfGetMemberRecord_(memberId);
  if (!member || epfPaymentLinkEmailHash_(epfReadCell_(member, 'Email ID')) !== String(epfReadCell_(link, 'Email Hash'))) throw new Error('This link has ended because the registered email was changed. Log in to the Society portal to see this payment.');
  const row = epfPaymentLinkRow_(epfReadCell_(link, 'Intimation ID'), memberId);
  if (!row) throw new Error(wrong);
  return { table: table, link: link, row: row, memberId: memberId, pi: String(epfReadCell_(link, 'Intimation ID')).trim(), until: until };
}

function epfPaymentLinkAllocations_(row) { return epfPnAllocations_(row, epfPvAllocations_()[epfPnId_(row)]); }

function epfPaymentLinkPurpose_(memberId, allocations) {
  const kind = allocations.length ? epfPvKind_(allocations[0]) : '';
  if (kind === 'LOAN' && allocations.length === 2 && epfPvKind_(allocations[1]) === 'SHARES') return 'LOANSHARES';
  if (kind !== 'LOAN') return EPF_PAYMENT_LINK_PURPOSES_.indexOf(kind) >= 0 ? kind : '';
  const ref = String(epfReadCell_(allocations[0], 'Loan Account ID') || '').trim();
  const loan = epfGetMemberLoans_(memberId).find(function (l) { return epfLoanAccountIdMatches_(epfReadCell_(l, 'Loan Account ID'), ref); });
  return loan && epfIsFestivalLoan_(loan) ? 'FESTIVAL' : 'LOAN';
}

// What the page shows: this payment only.
function epfPaymentLinkView_(x) {
  const row = x.row, allocations = epfPaymentLinkAllocations_(x.row), status = epfNormalize_(epfReadCell_(row, 'Verification Status')), s = epfPvState_(row, allocations);
  const amount = Number(epfReadCell_(row, 'Total Amount')) || 0, date = epfParseLoanDate_(epfReadCell_(row, 'Payment Date'));
  const accepted = status === 'verified' || status === 'posted';
  const final = accepted ? epfPvFinal_(row, epfAuditConfirmed_()) : '';
  const state = accepted ? { chip: final === 'CONFIRMED' ? 'Confirmed' : 'Accepted', tone: 'good', text: final === 'CONFIRMED' ? 'This payment is accepted by the Society and confirmed by the Audit Cell.' : final === 'AUDIT' ? 'This payment is accepted and recorded. The Audit Cell confirms it next.' : 'This payment is accepted and recorded, subject to audit by the Society.' }
    : status.indexOf('void') === 0 ? { chip: 'Cancelled', tone: 'bad', text: 'The Society cancelled this payment. It is not counted in your account.' }
    : s.state === 'PROVISIONAL' ? { chip: EPF_PV_LABEL_, tone: 'warn', text: (epfNormalize_(epfReadCell_(row, 'Bank Check')) === 'found' ? 'It is found in the Society’s bank statement.' : 'It shows in your account now. The Society compares it with the bank statement.') + ' The administrator accepts it, then the Audit Cell confirms it.' }
    : s.state === 'NOT_IN_BANK' ? { chip: 'Not in the bank statement', tone: 'bad', text: s.text }
    : s.state === 'REJECTED' ? { chip: 'Not accepted', tone: 'bad', text: 'Reason: ' + String(epfReadCell_(row, 'Verification Remarks') || 'ask the Society office.') }
    : s.state === 'CORRECT' ? { chip: 'Please correct it', tone: 'warn', text: 'The Society office wrote: ' + String(epfReadCell_(row, 'Verification Remarks') || '') }
    : { chip: 'Being checked by the office', tone: 'dim', text: 'The Society office is checking this payment and will tell you.' };
  const marker = 'Intimation ID: ' + x.pi;
  const receipts = !accepted ? [] : epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records.filter(function (r) {
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), x.memberId) && new RegExp(marker + '(-S\\d+)?(?![\\w-])').test(String(epfReadCell_(r, 'Remarks') || '')) && epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'voided';
  }).map(function (r) {
    return { number: String(epfReadCell_(r, 'Receipt Number') || '').trim(), head: String(epfReadCell_(r, 'Account Head') || 'Payment'), amount: Number(epfReadCell_(r, 'Amount')) || 0 };
  });
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', reported = epfReadCell_(row, 'Member Report At');
  const out = { success: true, pi: x.pi, amount: amount, date: epfPayDay_(date), reference: String(epfReadCell_(row, 'UPI Transaction ID / UTR') || ''), mode: String(epfReadCell_(row, 'Payment Mode') || ''),
    purpose: allocations.map(function (a) { return String(epfReadCell_(a, 'Payment Category') || '') + (allocations.length > 1 ? ' ' + epfPayRupees_(epfReadCell_(a, 'Component Amount')) : ''); }).filter(Boolean).join(' + ') || 'Payment',
    flag: epfFlagPayment_(row), chip: state.chip, tone: state.tone, text: state.text, receipts: receipts, until: epfPayDay_(x.until),
    reported: reported ? { at: epfPayDay_(reported), text: String(epfReadCell_(row, 'Member Report') || '') } : null };
  if (status === 'correctionrequested') out.edit = { amount: amount, date: date ? Utilities.formatDate(date, tz, 'yyyy-MM-dd') : '', reference: out.reference, purpose: epfPaymentLinkPurpose_(x.memberId, allocations), shares: allocations.length > 1 ? Number(epfReadCell_(allocations[1], 'Number of Shares')) || 0 : 0, today: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'),
    purposes: EPF_PAYMENT_LINK_PURPOSES_.map(function (p) { return { id: p, name: EPF_PAY_PURPOSES_[p] }; }) };
  return out;
}

/* ---------- called from the page (no login) ---------- */

function epfPaymentLinkInfo(key) {
  try {
    const x = epfPaymentLinkOpen_(key), view = epfPaymentLinkView_(x), now = new Date();
    epfSafeCall_(function () {
      const up = { 'Last Opened At': now };
      if (!epfReadCell_(x.link, 'First Opened At')) up['First Opened At'] = now;
      epfSetRecordFields_(x.table, x.link, up);
    }, null);
    return view;
  } catch (error) { return { success: false, message: error && error.message || 'The payment could not be opened.' }; }
}

// "Edit and send again": the same round as in Upload a Payment. Balances and
// account numbers of the plan are not returned.
function epfPaymentLinkResend(key, data) {
  try {
    const x = epfPaymentLinkOpen_(key), d = data || {}, purpose = String(d.purpose || '').toUpperCase();
    epfPayCorrectionRow_(x.memberId, x.pi);
    if (EPF_PAYMENT_LINK_PURPOSES_.indexOf(purpose) < 0) throw new Error('Choose what the payment is for.');
    let draft = '', reference = String(d.reference || '').trim(), mode = String(epfReadCell_(x.row, 'Payment Mode') || 'UPI');
    if (d.file) {
      const r = epfPayStoreReceipt_(x.memberId, Object.assign({}, d.file, { expected: Number(d.amount) || 0 }), 'PRIVATE LINK');
      if (!r.success) return { success: false, message: r.duplicate ? 'This same receipt was already sent. Choose the correct receipt, or leave the file out.' : r.message };
      if (r.refused) return { success: false, message: r.title + '. ' + r.text };
      if (r.payer === 'OTHER' && String(d.payerConfirmed) !== 'true') return { success: false, ask: 'payer', message: 'The receipt shows that ' + r.payerName + ' paid. Tick the box if this person paid for you, then send again.' };
      draft = r.pi; mode = r.read.mode || mode;
    }
    const amount = Math.round(Number(d.amount) * 100) / 100, paid = String(d.paymentDate || '');
    if (!(amount > 0)) throw new Error('Enter the amount you paid.');
    const res = epfPaySubmit_({ memberId: x.memberId }, Object.assign({ resendOf: x.pi, pi: draft || x.pi, amount: amount, paymentDate: paid, reference: reference, paymentMode: mode, consent: String(d.consent),
      payerConfirmed: d.payerConfirmed, separatePayment: d.separatePayment }, epfPayGuessParts_(x.memberId, purpose, amount, paid, d.shares)), purpose);
    // The other payment is not named here: the link shows this one only.
    if (!res.success) return /separate payment/.test(res.message || '') ? { success: false, ask: 'separate', message: 'A payment that looks the same is already recorded. If this one is a different payment, tick the box, then send again.' } : { success: false, message: res.message };
    epfCacheDirty_();
    return Object.assign(epfPaymentLinkView_(epfPaymentLinkOpen_(key)), { message: 'Sent again. The Society office accepts or rejects it now.' });
  } catch (error) { return { success: false, message: error && error.message || 'The payment could not be sent again.' }; }
}

// "Something is wrong": goes to Requests & Grievances. A waiting payment is
// then left to the office and not counted until the office has looked at it.
function epfPaymentLinkReport(key, text) {
  const lock = LockService.getScriptLock();
  try {
    const note = epfLimit_(text, 1000, 'Your message');
    if (note.length < 10) throw new Error('Write what is wrong, in at least 10 letters.');
    epfPaymentLinkOpen_(key);
    lock.waitLock(20000); epfCacheDirty_();
    const x = epfPaymentLinkOpen_(key), table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Member Report', 'Member Report At']);
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')).trim() === x.pi && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), x.memberId); });
    if (epfReadCell_(row, 'Member Report At')) throw new Error('You already reported this payment. The Society office will reply to you.');
    const fields = { 'Member Report': note, 'Member Report At': new Date() };
    if (epfNormalize_(epfReadCell_(row, 'Verification Status')) === 'pending') fields['Member Note'] = [String(epfReadCell_(row, 'Member Note') || ''), 'OFFICE CHECK: the member reported that something is wrong'].filter(Boolean).join(' | ');
    epfSetRecordFields_(table, row, fields);
    lock.releaseLock();
    epfSaveMemberSubmissionForReview_({ memberId: x.memberId }, 'payment-report', { paymentNumber: x.pi, amount: Number(epfReadCell_(row, 'Total Amount')) || 0, message: note }, 'The member reported that payment ' + x.pi + ' is wrong (private link in the email): ' + note);
    epfCacheDirty_();
    return Object.assign(epfPaymentLinkView_(epfPaymentLinkOpen_(key)), { message: 'The Society office has your message and will reply to you.' });
  } catch (error) { return { success: false, message: error && error.message || 'Your message could not be saved.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function epfRenderPaymentLinkPage_(key) {
  const page = HtmlService.createTemplateFromFile('PaymentLinkPage');
  page.keyJson = JSON.stringify(/^[a-f0-9]{64}$/i.test(String(key || '')) ? String(key) : '');
  page.portalJson = JSON.stringify(epfSafeCall_(epfRdBaseUrl_, '')).replace(/</g, '\\u003c');
  // The Society app and the personal portal keep their own colours.
  page.look = APP_CONFIG.APP_INSTALL_PAGE_URL ? 'society' : 'portal';
  return page.evaluate().setTitle('Your payment').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
