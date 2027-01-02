/*
 * Member payments (owner, 22-12-2026): pay and upload a receipt without
 * logging in, choose instead of typing when logged in, receipts that are not
 * paid to the Society refused, payer other than the member named, shares paid
 * without the share fee, and automatic acceptance once the bank shows the
 * same money.
 *
 * How a payment is confirmed is one setting, so it is easy to change later:
 *   Settings row PAYMENT_CONFIRM_BY
 *     ADMIN (or no row)           the bank statement shows which payments are
 *                                 found; the administrator accepts them (one
 *                                 button for all matched ones) and the Audit
 *                                 Cell confirms (owner, 23-12-2026)
 *     BANK_STATEMENT              accepted by itself when the uploaded PNB
 *                                 statement has the same bank reference and
 *                                 the same amount (the rule until 23-12-2026)
 *     OFFICE                      nothing is accepted by itself; the office
 *                                 verifies every payment as before
 *
 * Without login the mobile number shows what is to be paid now (owner,
 * 22-12-2026, second round): EMI, share fee, processing fee, festival advance.
 * Never the name, the loan balance or the account numbers; the balance goes
 * only in the confirmation to the registered email.
 */

var EPF_PAY_SYSTEM_TOKEN_ = '';                 // set only while one run accepts a matched payment
const EPF_PAY_NO_LOGIN_PER_HOUR_ = 20;          // receipts per mobile number
const EPF_PAY_NO_LOGIN_ALL_PER_HOUR_ = 300;     // receipts from everybody
const EPF_PAY_MATCH_DAYS_ = 3;                  // receipt date against bank date
const EPF_PAY_DUES_PER_HOUR_ = 12;              // looking up the dues, per mobile number
const EPF_PAY_DUES_ALL_PER_HOUR_ = 400;         // … and from everybody
const EPF_PAY_PURPOSES_ = { SHARES: 'Share contribution', SHAREFEE: 'Share fee payable', LOAN: 'Loan repayment', LOANSHARES: 'Loan EMI and share contribution together', FEE: 'Loan processing fee', FESTIVAL: 'Festival advance repayment', PENALTY: 'Late penalty (separate payment)' };

function epfPayRupees_(n) { return '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN'); }
function epfPayDay_(value) {
  const d = value instanceof Date ? value : epfParseLoanDate_(value);
  return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : '';
}

/* ---------------- What the receipt says: who paid, whom ---------------- */

const EPF_APP_NAMES_ = /^(?:(?:sbi|state bank(?: of india)?|onlinesbi|yono|bhim|google pay|g ?pay|phone ?pe|paytm|cred|amazon pay|navi|super\.?money|whatsapp|pnb one|imobile|upi|lite|app|pay|imps|neft|rtgs|net ?banking|internet banking|mobile banking|transfer|payment|successful|by|via)\.?\s*)+$/i;
// The name written after "From" / "Paid by" or "To" / "Paid to".
function epfReceiptName_(text, side) {
  const lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  const label = side === 'PAYER'
    ? /^(?:paid by|sent by|from|sender(?: name)?|payer(?: name)?|remitter(?: name)?|debited from)\b\s*:?\s*(.*)$/i
    : /^(?:paid to|payment to|sent to|to|receiver(?: name)?|payee(?: name)?|beneficiary(?: (?:nick\s?)?name)?|biller(?: name)?|merchant(?: name)?|credited to|paid in .{1,14} to)\b\s*:?\s*(.*)$/i;
  const clean = function (v) {
    const name = String(v || '').replace(/\(.*$/, '').replace(/\S+@\S+.*/, '').replace(/\s+(?:via|using|through|on)\s+.*$/i, '').replace(/[^A-Za-z.&' ]+.*$/, '').replace(/\s+/g, ' ').trim();
    if (EPF_APP_NAMES_.test(name)) return ''; // "To YONO SBI": the app or bank used, not a person
    return /[A-Za-z]{3,}/.test(name) && !/^(?:account|bank|a\/c|ac|acct|upi|xx|savings|your|the account|banking name|mobile|beneficiary|nick\s?name)\b/i.test(name) && !/\bbank$/i.test(name) ? name.slice(0, 60) : '';
  };
  // CRED: "<payer> paid" on one line, the receiver on the next.
  const at = lines.findIndex(function (l) { return /^[A-Za-z][A-Za-z.' ]{2,60} paid$/i.test(l) && !/\b(?:amount|total|you|already|successfully|money|fees?|payment|bill|loan|emi|securely|been|was|is|not)\b/i.test(l); });
  if (at >= 0) { const name = clean(side === 'PAYER' ? lines[at].replace(/\s+paid$/i, '') : lines[at + 1]); if (name) return name; }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(label);
    if (!m) continue;
    const name = clean(m[1]) || (m[1] ? '' : clean(lines[i + 1]));
    if (name) return name;
  }
  return '';
}

// SAME, OTHER (another person's name) or UNKNOWN (no payer name on the receipt).
function epfPayerCheck_(payerName, memberName) {
  const words = function (v) { return String(v || '').toUpperCase().split(/[^A-Z]+/).filter(function (w) { return w.length >= 3 && ['SHRI', 'SMT', 'KUM', 'MRS', 'MISS'].indexOf(w) < 0; }); };
  const a = words(payerName), b = words(memberName);
  if (!a.length || !b.length) return 'UNKNOWN';
  const near = function (x, y) { return x === y || (Math.min(x.length, y.length) >= 5 && (x.indexOf(y) === 0 || y.indexOf(x) === 0)); };
  return a.some(function (x) { return b.some(function (y) { return near(x, y); }); }) ? 'SAME' : 'OTHER';
}

// Stores the file, reads it once and writes the Payment Uploads row.
// Returns a refusal { refused, reason, title, text } when it cannot be a
// successful payment to the Society; the file may still go to the office.
function epfPayStoreReceipt_(memberId, fileData, through) {
  const lock = LockService.getScriptLock();
  try {
    if (!fileData || typeof fileData !== 'object') throw new Error('Choose a payment screenshot, photo or PDF.');
    const match = String(fileData.dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('The selected file could not be read. Choose a JPG, PNG or PDF.');
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, Utilities.base64Decode(match[2])).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
    const table = epfPaymentUploadsTable_();
    const earlier = table.records.filter(function (row) { return String(epfReadCell_(row, 'File Hash') || '') === hash; });
    // The same file sent before is taken again, with a star (owner, 31-12-2026).
    const sent = earlier.filter(function (row) { return epfNormalize_(epfReadCell_(row, 'Status')) === 'submitted'; }).map(function (row) { return String(epfReadCell_(row, 'Intimation ID') || epfReadCell_(row, 'PI Number') || '').trim(); });
    const sameAs = sent.find(epfPayLive_) || '';
    const draft = earlier.find(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(row, 'Status')) === 'draft'; });
    let pi, proofUrl, text;
    const expected = Number(fileData.expected) || 0;
    const readFile = function (url) {
      const m = String(url).match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
      return m ? epfReadProofText_(m[1] || m[2], fileData.clean, expected) : '';
    };
    if (draft) {
      pi = String(epfReadCell_(draft, 'PI Number')); proofUrl = String(epfReadCell_(draft, 'Proof URL') || ''); text = String(epfReadCell_(draft, 'Read Text') || '');
      // Chosen again because it was not read well: it is read afresh.
      if (epfReceiptGaps_(text, expected)) text = readFile(proofUrl) || text;
    } else {
      proofUrl = epfSavePaymentProof_(fileData, memberId);
      text = readFile(proofUrl);
      lock.waitLock(20000);
      pi = epfNextPiNumber_();
      lock.releaseLock();
    }
    const read = epfParsePaymentReceipt_(text, expected);
    const payee = epfPayeeCheck_(text);
    const payerName = epfReceiptName_(text, 'PAYER'), payeeName = epfReceiptName_(text, 'PAYEE');
    const member = epfGetMemberRecord_(memberId);
    const payer = epfPayerCheck_(payerName, member && epfReadCell_(member, 'Full Name'));
    const facts = {
      'Read Amount': read.amount || '', 'Read Date': read.date, 'Read Reference': read.reference, 'Read Mode': read.mode,
      'Payee Check': payee, 'Receipt Warning': read.warning, 'Read Text': String(text || '').slice(0, 4000),
      'Payer Name': payerName, 'Payer Check': payer, 'Payee Name': payeeName, 'Same Receipt As': sameAs
    };
    if (draft) epfSetRecordFields_(table, draft, facts);
    else epfAppendRecord_(EPF_PAYMENT_UPLOADS_SHEET_, Object.assign({
      'PI Number': pi, 'Member ID': memberId, 'Uploaded At': new Date(), 'Proof URL': proofUrl,
      'File Name': String(fileData.name || '').slice(0, 120), 'File Hash': hash, 'Status': 'DRAFT', 'Uploaded Through': through || 'LOGIN'
    }, facts));
    const out = { success: true, pi: pi, proofUrl: proofUrl, read: read, readOk: !!(read.amount || read.reference || read.date), payee: payee, payeeName: payeeName,
      payer: payer, payerName: payerName };
    const problem = epfPayReceiptProblem_(out);
    if (problem) Object.assign(out, { refused: true }, problem);
    out.referenceUsed = epfPaymentReferenceUsed_(read.reference, pi);
    out.similar = problem ? [] : epfPayCopies_(memberId, { amount: read.amount || expected, date: read.date, reference: read.reference, sameAs: sameAs, skip: pi });
    out.checks = epfPayReceiptChecks_(out);
    return out;
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

// The receipt must show the amount the member chose to pay (owner, 23-12-2026):
// another amount is refused at the upload. An amount that cannot be read is
// asked for, and other unclear details never refuse it.
function epfPayAmountDiffers_(readAmount, expected) {
  return Number(readAmount) > 0 && Number(expected) > 0 && Math.abs(Number(readAmount) - Number(expected)) > 0.01;
}
function epfPayRefuseAmount_(out, expected) {
  if (!out.success || out.refused || !epfPayAmountDiffers_(out.read.amount, expected)) return out;
  out.checks = [{ ok: false, text: 'The receipt shows ' + epfPayRupees_(out.read.amount) + '; the amount to be paid is ' + epfPayRupees_(expected) }].concat(out.checks || []);
  return Object.assign(out, { refused: true, reason: 'AMOUNT', similar: [], title: 'The amount does not match',
    text: 'The receipt shows ' + epfPayRupees_(out.read.amount) + ', but you chose to pay ' + epfPayRupees_(expected) + '.' });
}

// Why a receipt cannot be taken as a payment to the Society ('' = it can).
function epfPayReceiptProblem_(x) {
  if (!x.readOk) return { reason: 'UNCLEAR', title: 'This receipt could not be read', text: 'The amount, date and bank reference are not clear in this picture. Choose a clearer screenshot, or ask the office to check this one.' };
  if (x.payee === 'NOT_FOUND') return { reason: 'NOT_SOCIETY', title: 'This is not a payment to the Society', text: 'The receiver on this receipt is not the Society, so it cannot be recorded.' };
  if (/failed|reversed/i.test(x.read.warning || '')) return { reason: 'FAILED', title: 'This payment did not go through', text: 'The receipt shows a failed or reversed payment, so it cannot be recorded.' };
  if (/pending/i.test(x.read.warning || '')) return { reason: 'PENDING', title: 'This payment is still pending', text: 'Upload the receipt again once your UPI app or bank shows it as successful.' };
  return null;
}

// What was checked on the receipt, in plain words, so that the member sees why
// it is accepted or refused. ok: true, false, or null (needs a look).
function epfPayReceiptChecks_(x) {
  const list = [], add = function (ok, text) { list.push({ ok: ok, text: text }); };
  if (x.payee === 'NOT_FOUND') add(false, 'Paid to ' + (x.payeeName || 'another receiver') + ', not to the Society');
  else add(x.payee === 'MATCHED' ? true : null, x.payee === 'MATCHED' ? 'Paid to the Society' : 'The receiver’s name is not clear on the receipt. The Society checks it in its bank statement');
  const w = String(x.read.warning || '');
  if (/failed|reversed/i.test(w)) add(false, 'The payment failed or was reversed');
  else if (/pending/i.test(w)) add(false, 'The payment is still pending');
  else add(x.readOk ? true : null, x.readOk ? 'Not shown as failed or pending' : 'The result of the payment is not clear');
  const gaps = [['amount', 'amount'], ['date', 'date'], ['reference', 'bank reference']].filter(function (f) { return !x.read[f[0]]; }).map(function (f) { return f[1]; });
  add(!gaps.length ? true : gaps.length === 3 ? false : null, !gaps.length ? 'Amount, date and bank reference are clear' : 'Not clear on the receipt: ' + gaps.join(', '));
  if (x.read.reference) add(x.referenceUsed ? null : true, x.referenceUsed ? 'This bank reference is already recorded as ' + x.referenceUsed.pi + '. You can still send it: it is accepted with a star ★' : 'This bank reference is not used by another payment');
  if (x.payer === 'OTHER') add(null, 'Paid by ' + x.payerName + ', not by the member');
  return list;
}

// Payments of this member that look like the same money: the same bank
// reference, or the same amount within 7 days. Rejected and cancelled ones
// are left out, and so are payments of another day with another 12-digit UPI
// reference: those are two payments (owner's receipt, 23-12-2026).
function epfPaySimilar_(memberId, amount, date, reference, excludeIds) {
  const tidy = function (v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  const ref = tidy(reference), day = epfParseLoanDate_(date), n = Number(amount) || 0, skip = [].concat(excludeIds || []).map(String);
  return epfSafeCall_(function () { return epfPaymentTransactionHistory_(memberId); }, []).map(function (row) {
    if (skip.indexOf(String(row.id)) >= 0 || !epfPayCounts_(row.status)) return null;
    const on = epfParseLoanDate_(row.date);
    const sameRef = ref.length >= 8 && tidy(row.reference) === ref;
    const upi = /^\d{12}$/, other = !sameRef && day && on && Math.abs(on - day) >= 43200000 && upi.test(ref) && upi.test(tidy(row.reference));
    const sameMoney = !other && n > 0 && Math.abs((Number(row.amount) || 0) - n) < 0.01 && day && on && Math.abs(on - day) <= 7 * 86400000 + 3600000;
    if (!sameRef && !sameMoney) return null;
    return { id: row.id, date: epfPayDay_(on), amount: Number(row.amount) || 0, purpose: row.category, reference: row.reference, status: epfPayStatusWords_(row.status), sameReference: sameRef,
      why: sameRef ? 'same bank reference' : 'same amount, ' + (Math.abs(on - day) < 43200000 ? 'same day' : 'within 7 days') };
  }).filter(Boolean).sort(function (a, b) { return (b.sameReference ? 1 : 0) - (a.sameReference ? 1 : 0); }).slice(0, 5);
}

/* ---------- The same payment sent again: accepted with a star ---------- */

// Owner, 31-12-2026: "if anybody uploaded the same it is also be accepted but
// with star mark that will be confirmed after reconciliation". Nothing is
// refused as a duplicate any more. The payment gets a star in its note, is not
// counted a second time, and the bank statement settles it (StatementFirst.js):
// one line = one payment, the copy is closed; a line of its own = accepted.
const EPF_PAY_STAR_ = '★ SENT AGAIN';

// A payment taken out again (rejected, cancelled, not in the bank) is no reason for a star.
function epfPayCounts_(status) { return !/REJECT|VOID|REVERS|WITHDRAWN|CANCEL|NOT_?RECEIVED/.test(String(status || '').toUpperCase()); }
function epfPayLive_(pi) {
  return !!pi && epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.some(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === pi && epfPayCounts_(epfReadCell_(r, 'Verification Status')); });
}

// Earlier payments that are, or look like, the same money.
// x: amount, date, reference, sameAs (payment of the same receipt file), skip.
function epfPayCopies_(memberId, x) {
  const list = epfPaySimilar_(memberId, x.amount, x.date, x.reference, x.skip), skip = [].concat(x.skip || []).map(String);
  const first = function (pi, why) {
    if (!pi || skip.indexOf(pi) >= 0) return;
    const at = list.findIndex(function (s) { return s.id === pi; }), hit = at < 0 ? { id: pi, date: '', amount: 0, purpose: '', reference: '', status: '' } : list.splice(at, 1)[0];
    list.unshift(Object.assign(hit, { sameReference: true, why: why }));
  };
  const same = String(x.sameAs || '').trim();
  if (same && epfPayLive_(same)) first(same, 'same receipt');
  const used = epfPaymentReferenceUsed_(x.reference, skip);
  if (used) first(used.pi, 'same bank reference');
  return list.slice(0, 5);
}

// The star of a saved payment: { of: first payment, same: surely the same money }, or null.
function epfPayStar_(row) {
  const m = String(epfReadCell_(row, 'Member Note') || '').match(/★ SENT AGAIN: ([^|]*)/);
  return m ? { of: (m[1].match(/(?:looks like|same money as) (\S+)/) || [])[1] || '', same: /same bank reference|same receipt/.test(m[1]) } : null;
}

// A copy often fits no due any more (the first one covers it): the office then places it.
function epfPayPlanFor_(options, data, copies) {
  try { return epfPayMakePlan_(options, data); }
  catch (error) {
    if (!copies.length) throw error;
    return epfPayMakePlan_(options, Object.assign({}, data, { primary: { purpose: 'OFFICE' }, secondary: null }));
  }
}

function epfPayStatusWords_(status) {
  const s = epfNormalize_(status);
  if (s === 'verified' || s === 'posted') return 'Accepted';
  if (s.indexOf('void') === 0) return 'Cancelled by the Society';
  if (s === 'rejected') return 'Not accepted';
  if (s === 'correctionrequested') return 'To correct';
  if (s === epfNormalize_(EPF_SF_MISSING_)) return 'Not received in the bank';
  if (s === epfNormalize_(EPF_SF_RECORDED_)) return 'Recorded from the bank statement';
  return s === 'pending' ? 'Being checked' : 'Recorded';
}

/* ------------- Dues, processing fee already received, share fee ------------- */

// The four purposes with what is due on the payment date.
// recordedOnly: without the payments still subject to the bank check.
function epfPayOptions_(memberId, paymentDate, recordedOnly) {
  const o = epfSmartPaymentOptions_(memberId, paymentDate);
  o.asOf = epfPayDay_(epfParseLoanDate_(paymentDate || new Date()) || new Date());
  o.memberId = String(memberId || '').trim();
  o.shares.anyAmount = true;
  o.shares.kept = epfSafeCall_(function () { return Math.round(epfPaymentCreditBalance_(memberId, 'Share Contribution') * 100) / 100; }, 0);
  o.shares.feeDue = epfSafeCall_(function () { return epfPayShareFeeToPay_(memberId); }, 0);
  // Part of a share contribution received: what is still due (ShareDue.js).
  o.shares.rest = o.shares.kept > 0.005 ? epfSafeCall_(function () { const h = epfPpHeld_(memberId, 'SHARES'), r = epfShareRest_(h.full || epfPpDefaultFull_('SHARES', o.shares.kept), o.shares.kept); return r.still > 0.005 ? r : null; }, null) : null;
  o.feesReceived = epfSafeCall_(function () { return epfPayFeesReceived_(memberId); }, []);
  if (!recordedOnly) epfSafeCall_(function () { return epfPvApplyToOptions_(memberId, o, epfParseLoanDate_(paymentDate || new Date())); }, null);
  return o;
}

// Share fee due in the books, with the fee left out of a share payment that is
// still being checked, less any share fee payment that is being checked.
function epfPayShareFeeToPay_(memberId) {
  const waiting = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (r) {
    if (epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'pending') waiting[String(epfReadCell_(r, 'Intimation ID')).trim()] = true;
  });
  const pending = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.reduce(function (sum, a) {
    if (!waiting[String(epfReadCell_(a, 'Intimation ID')).trim()]) return sum;
    const head = epfNormalize_(epfReadCell_(a, 'Payment Category')), fee = String(epfReadCell_(a, 'Share Fee')).trim();
    if (head === 'sharefeedue') return sum - (Number(epfReadCell_(a, 'Component Amount')) || 0);
    return head === 'sharecontribution' && fee !== '' && Number(fee) === 0 ? sum + (Number(epfReadCell_(a, 'Number of Shares')) || 0) * EPF_SHARE_FEE_PER_SHARE_ : sum;
  }, 0);
  return Math.max(0, Math.round((epfShareFeeDueOf_(memberId) + pending) * 100) / 100);
}

// Processing fees already received, newest first, with the receipt details.
function epfPayFeesReceived_(memberId) {
  const receipts = epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS, false).records;
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (app) {
    return epfMemberIdMatches_(epfReadCell_(app, 'Member ID'), memberId) && !epfIsFestivalLoan_(app) &&
      (epfNormalize_(epfReadCell_(app, 'Processing Fee Status')) === 'received' || epfNormalize_(epfReadCell_(app, 'Application Status')) === 'processingfeereceived');
  }).map(function (app) {
    const id = String(epfReadCell_(app, 'Application ID') || '').trim();
    const numbers = String(epfReadCell_(app, 'Processing Fee Receipt Number') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    const rows = receipts.filter(function (r) { return numbers.indexOf(String(epfReadCell_(r, 'Receipt Number') || '').trim()) >= 0 && epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'voided'; });
    const sanctioned = Number(epfReadCell_(app, 'Sanctioned Amount')) || 0;
    const when = rows.length ? epfReadCell_(rows[0], 'Transaction Date') : epfReadCell_(app, 'Processing Fee Received Date');
    return { applicationId: id, loanType: String(epfReadCell_(app, 'Loan Type') || 'Loan'), sanctioned: sanctioned,
      amount: rows.length ? rows.reduce(function (t, r) { return t + (Number(epfReadCell_(r, 'Amount')) || 0); }, 0) : Math.ceil(sanctioned / 100000) * 100,
      date: epfPayDay_(when), sort: epfDateNumber_(when), receipt: numbers.join(', '),
      reference: rows.map(function (r) { return String(epfReadCell_(r, 'Bank/UPI Reference') || '').trim(); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(', ') };
  }).sort(function (a, b) { return b.sort - a.sort; }).slice(0, 3);
}

// Pay screen of a member who is logged in: dues as of today and the Society's
// UPI details for the amount QR.
// The Society's bank account for internet banking / NEFT / IMPS, from the
// Settings rows PAYMENT_BANK_ACCOUNT_NUMBER, PAYMENT_BANK_IFSC and
// PAYMENT_BANK_NAME. Shown only after login; null until both numbers are right.
function epfPaySocietyBank_() {
  const get = function (name) { return epfSafeCall_(function () { const s = epfSettingRecord_([name]); return s ? String(s.value || '').trim() : ''; }, ''); };
  const account = get('PAYMENT_BANK_ACCOUNT_NUMBER').replace(/[^0-9]/g, ''), ifsc = get('PAYMENT_BANK_IFSC').toUpperCase().replace(/\s/g, '');
  if (!/^\d{9,18}$/.test(account) || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return null;
  return { name: get('PAYMENT_PAYEE_NAME') || APP_CONFIG.SOCIETY_PAYEE_NAME, account: account, ifsc: ifsc, bank: get('PAYMENT_BANK_NAME') || 'Punjab National Bank' };
}

// day (yyyy-mm-dd, today or later): dues worked out to the day the member will pay.
function epfGetMemberPayScreen(token, day) {
  try {
    const member = epfRequireMember_(token), tz = Session.getScriptTimeZone() || 'Asia/Kolkata', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    const on = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) && String(day) > today ? String(day) : '';
    const options = epfPayOptions_(member.memberId, on || new Date());
    options.today = today; options.day = on || today; options.later = !!on;
    return { success: true, options: options, upi: epfSocietyPaymentDetails_(), bank: epfPaySocietyBank_() };
  } catch (error) { return { success: false, message: error && error.message || 'Your dues could not be loaded.' }; }
}

// The interest in a loan's balance, in the order it is paid: legacy interest
// balance, unpaid interest carried forward, interest since the last balance.
// Null when the parts do not add up to the interest shown.
function epfPayInterestParts_(memberId, loan, due, shown) {
  if (!due || epfIsFestivalLoan_(loan)) return null;
  const r2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const total = r2(shown == null ? due.interest : shown), recorded = Math.min(total, r2(due.recordedInterest));
  const day = epfParseLoanDate_(due.asOfDate);
  const legacy = epfSafeCall_(function () { return Math.min(recorded, r2(epfReviewLegacyInterest_(memberId, loan, day, { interest: recorded }))); }, 0);
  const fresh = r2(total - recorded);
  if (Math.abs(fresh - r2(due.interestFromSnapshot)) > 0.05) return null;
  return { legacy: legacy, carried: r2(recorded - legacy), fresh: fresh, days: Number(due.interestDays) || 0,
    from: epfPayDay_(due.interestPeriodStart), to: epfPayDay_(day), rate: Number(due.annualInterestRate) || 0 };
}

// Share balance and the latest share and loan transactions beside a payment.
// Only for a signed-in member: nothing without login may call this.
const EPF_PAY_LATEST_ = 5;
function epfGetMyPayTransactions(token) {
  try {
    const member = epfRequireMember_(token);
    return Object.assign({ success: true }, epfPayLatest_(member.memberId));
  } catch (error) { return { success: false, message: error && error.message || 'Your latest transactions could not be loaded.' }; }
}

function epfPayLatest_(memberId) {
  const flags = epfSafeCall_(function () { return epfFlagIndex_(); }, null);
  const flagOf = function (r) { return flags ? epfSafeCall_(function () { return flags.remarks(epfReadCell_(r, 'Remarks')) || flags.receipt(epfReadCell_(r, 'Receipt Number')); }, '') : ''; };
  const r2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const visible = function (d) { return d && d > EPF_PORTFOLIO_CUTOVER_ && epfMemberHistoryVisible_(d); };
  const newest = function (list) { return list.sort(function (a, b) { return b.at - a.at || b.row - a.row; }); };
  const shares = epfShareBalance_(memberId);
  const shareRows = newest(epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records.filter(function (r) {
    const status = epfNormalize_(epfReadCell_(r, 'Verification Status'));
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && (!status || ['verified', 'approved', 'posted'].indexOf(status) >= 0) && visible(epfParseLoanDate_(epfReadCell_(r, 'Transaction Date')));
  }).map(function (r) {
    const count = Math.abs(Number(epfReadCell_(r, 'Number of Shares')) || 0), at = epfParseLoanDate_(epfReadCell_(r, 'Transaction Date'));
    const out = /withdraw|refund|redeem/i.test(String(epfReadCell_(r, 'Transaction Type') || ''));
    return { at: at, row: Number(r._rowNumber) || 0, date: epfPayDay_(at), text: out ? 'Shares withdrawn' : 'Share contribution', shares: out ? -count : count, amount: r2(count * 100), receipt: String(epfReadCell_(r, 'Receipt Number') || '').trim(), flag: flagOf(r) };
  }).filter(function (x) { return x.shares; }));
  const txs = epfIsTxs_().filter(function (x) { return epfMemberIdMatches_(x.memberId, memberId) && visible(x.date) && (x.disbursement || x.repayment); });
  const loans = epfGetMemberLoans_(memberId).map(function (loan) {
    const ref = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    return { ref: ref, festival: epfIsFestivalLoan_(loan), rows: newest(txs.filter(function (x) { return epfLoanAccountIdMatches_(x.account, ref); }).map(function (x) {
      return { at: x.date, row: x.row, date: epfPayDay_(x.date), text: x.disbursement ? 'Loan paid to you' : x.label || 'Repayment', out: x.disbursement, months: x.months, amount: r2(x.disbursement ? x.total || x.principal : x.total || x.principal + x.interest + x.penalty),
        interest: x.disbursement ? 0 : r2(x.interest), legacy: x.disbursement ? 0 : r2(x.legacy), principal: x.disbursement ? 0 : r2(x.principal), receipt: x.receipt, flag: x.disbursement ? '' : flagOf({ 'Receipt Number': x.receipt }) };
    })) };
  });
  // Fewer than five in the portal: the entries before them come from Tally.
  const few = function (x) { return x.length < EPF_PAY_LATEST_; };
  const regular = loans.filter(function (l) { return !l.festival; });
  if (few(shareRows) || loans.some(function (l) { return few(l.rows); })) epfSafeCall_(function () {
    const book = epfMemberPortfolio_(memberId, '', '', false), tally = function (part) { return part.rows.filter(function (r) { return r.source === 'Tally' && (r.debit || r.credit); }).reverse(); };
    tally(book.share).forEach(function (r) {
      const amount = r2(r.credit || r.debit);
      shareRows.push({ date: r.date, text: r.particulars, shares: (r.credit ? 1 : -1) * r2(amount / 100), amount: amount, receipt: '', tally: true });
    });
    tally(book.loan).forEach(function (r) {
      const mine = /festival/i.test(r.ledger) ? loans.filter(function (l) { return l.festival; }) : regular;
      // With two loans open, Tally's one ledger does not say which loan it was.
      if (mine.length === 1) mine[0].rows.push({ date: r.date, text: r.particulars === 'Loan availed' ? 'Loan paid to you' : r.particulars, out: !!r.debit, amount: r2(r.debit || r.credit), months: '', receipt: '', tally: true });
    });
  }, null);
  // Payments subject to the bank check come first; they are not in the books.
  const wait = epfSafeCall_(function () { return epfPvView_(memberId); }, null) || { items: [] };
  const last = function (list) { return list.slice(0, EPF_PAY_LATEST_).map(function (x) { delete x.at; delete x.row; return x; }); };
  const pendingRow = function (x) { return { date: x.date, text: x.purpose, amount: x.amount, shares: x.shares, months: '', receipt: x.pi, waiting: EPF_PV_LABEL_ }; };
  return { shares: { current: shares.shares, value: r2(shares.credit), provisional: wait.shares || null, rows: wait.items.filter(function (x) { return x.forShares; }).map(pendingRow).concat(last(shareRows)) },
    loans: loans.map(function (l) { return { ref: l.ref, rows: wait.items.filter(function (x) { return x.loans.some(function (a) { return epfLoanAccountIdMatches_(a, l.ref); }); }).map(pendingRow).concat(last(l.rows)) }; }) };
}

// Loan balance before and after a planned payment, and what is still to be paid.
function epfPayPlanBalances_(options, plan) {
  (plan.parts || []).forEach(function (part) {
    if (part.purpose === 'LOAN' || part.purpose === 'FESTIVAL') {
      const loan = options.loans.find(function (l) { return l.ref === part.loanRef; });
      if (!loan) return;
      part.before = Math.round(loan.payoff * 100) / 100;
      part.after = Math.max(0, Math.round((loan.payoff - part.amount) * 100) / 100);
      part.interest = loan.interest;
      part.still = Math.max(0, Math.round(((loan.festival ? loan.payoff : loan.dueNow || 0) - part.amount) * 100) / 100);
    } else if (part.purpose === 'SHARES') {
      part.before = options.shares.provisional ? options.shares.provisional.after : options.shares.current;
      part.after = part.before + (part.numberOfShares || 0);
    }
  });
  return plan;
}

// The share fee can always be chosen. When no unpaid fee is recorded, the
// office finds the shares it belongs to; the money is never kept as shares.
function epfPayMakePlan_(options, data) {
  const total = Math.round(Number(data.amount) * 100) / 100;
  const purpose = String(data.primary && data.primary.purpose || '').toUpperCase();
  const office = function (text) { return { total: total, office: true, parts: [{ purpose: 'OFFICE', amount: total, paymentType: 'Other', text: text }] }; };
  if (purpose === 'OFFICE') return office('The Society office will check this receipt and place the money.');
  if (purpose === 'SHAREFEE' && !(options.shares.feeDue > 0.005)) {
    if (!(total > 0)) throw new Error('Enter the amount you paid.');
    return Object.assign(office('Share fee: no unpaid share fee is recorded for you yet. The Society office will find the shares it is for and record it.'), { shareFeeAsked: true });
  }
  // The fee is sent once more while the first payment is being checked: taken, not refused.
  if (purpose === 'FEE' && options.fees.some(function (f) { return f.alreadySubmitted && (options.fees.length === 1 || f.applicationId === String(data.primary.applicationId || '')); })) return office('A processing fee payment for this loan is already being checked. This one is kept too, and the Society office settles it with the bank statement.');
  return epfPayPlanBalances_(options, epfSmartPaymentPlan_(options, data));
}

// EMI months are chosen when the member sends the payment, counting earlier
// payments that still wait. Accepted in another order, they are worked out again
// from what is in the books (owner, 02-01-2027: a payment of another date was refused).
function epfPayFitMonths_(memberId, input) {
  if (['loanemi', 'advanceemi'].indexOf(epfNormalize_(input.paymentType)) < 0) return input;
  const date = epfParseLoanDate_(input.paymentDate), months = epfLoanEmiMonthKeys_(input);
  const loan = epfSmartPaymentOptions_(memberId, date).loans.find(function (l) { return l.ref === String(input.loanAccountId || '').trim(); });
  if (!loan || loan.festival || loan.bulk) return input;
  const open = loan.months.filter(function (m) { return m.amount > 0 && (epfNormalize_(input.paymentType) !== 'loanemi' || m.isDue); }).map(function (m) { return m.monthKey; });
  if (months.length && months.every(function (m, i) { return open[i] === m; })) return input;
  const plan = epfPlanLoanPayment_(loan, Number(input.amount));
  if (['loanemi', 'advanceemi', 'partpaymentofloan'].indexOf(epfNormalize_(plan.paymentType)) < 0) return input;
  return Object.assign(input, { paymentType: plan.paymentType, emiMonths: plan.emiMonths, emiMonth: plan.emiMonths[0] || '' });
}

/* ------------------- Shares paid without the share fee ------------------- */

// The fee is income when the shares are allotted; unpaid, it stays due from
// the member (ShareFeeDue.js). Posted once, when the payment is accepted.
function epfPostUnpaidShareFee_(intimationId, memberId, details, preparedBy) {
  const shares = Number(details.numberOfShares) || 0;
  if (details.paymentType !== 'Share Contribution' || !(shares > 0) || epfPaidShareFee_(details) > 0 || !(Number(details.appliedAmount) > 0)) return '';
  const fee = shares * EPF_SHARE_FEE_PER_SHARE_;
  return epfJournalPost_({ sourceType: 'SHARE_FEE_DUE', sourceId: 'SFD-' + intimationId, date: epfParseLoanDate_(details.paymentDate) || new Date(), memberId: memberId,
    description: 'Share fee due on ' + shares + ' shares, not paid with the share contribution ' + intimationId, paymentMode: '', reference: '', preparedBy: preparedBy,
    lines: [{ accountName: EPF_SHARE_FEE_DUE_ACCOUNT_, debit: fee, credit: 0, description: 'Share fee due from ' + memberId + ' on ' + shares + ' shares' },
      { accountName: 'Share Fee Income', debit: 0, credit: fee, description: 'Share fee on ' + shares + ' shares (due, not yet received)' }] });
}

// The share payment is voided: the fee that was kept as due goes with it.
// Called while epfVoidVerifiedPaymentRecord holds the script lock.
function epfReverseUnpaidShareFee_(intimationId, memberId, adminId, reason) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false);
  if (!table.sheet) return '';
  const rows = table.records.filter(function (row) {
    return String(epfReadCell_(row, 'Source Type')).trim() === 'SHARE_FEE_DUE' && epfIsPaymentPart_(epfReadCell_(row, 'Source ID'), 'SFD-' + intimationId) && !String(epfReadCell_(row, 'Reversal Entry ID') || '').trim();
  });
  if (!rows.length) return '';
  // One entry for each part of a payment that was split across heads.
  return Array.from(new Set(rows.map(function (row) { return String(epfReadCell_(row, 'Journal Entry ID')); }))).map(function (journalId) {
    const own = rows.filter(function (row) { return String(epfReadCell_(row, 'Journal Entry ID')) === journalId; });
    const reversal = epfJournalPost_({ sourceType: 'SHARE_FEE_DUE_REVERSAL', sourceId: journalId, date: new Date(), memberId: memberId,
      description: 'Share fee due cancelled: share payment ' + intimationId + ' voided · ' + reason, paymentMode: '', reference: '', preparedBy: adminId,
      lines: own.map(function (row) { return { accountName: String(epfReadCell_(row, 'Account Name')).trim(), debit: Number(epfReadCell_(row, 'Credit')) || 0, credit: Number(epfReadCell_(row, 'Debit')) || 0, description: 'Reversal of journal ' + journalId }; }) }, true);
    own.forEach(function (row) { epfSetRecordFields_(table, row, { 'Reversal Entry ID': reversal }); });
    return reversal;
  }).join(', ');
}

/* --------------------------- Emails to the member --------------------------- */

// Sent as soon as a payment is recorded: what was recorded, what is still to be
// paid, and how to tell the Society when something is wrong.
function epfPaySendRecorded_(memberId, pi, x) {
  const member = epfGetMemberRecord_(memberId);
  const email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
  if (email.indexOf('@') < 1) return false;
  const link = epfPaymentLinkFor_(pi, memberId, email);
  const main = x.parts[0], noFee = x.parts.find(function (p) { return p.mode === 'NOFEE'; }), part = x.parts.find(function (p) { return p.mode === 'PART'; });
  const body = [x.star ? '★ Your payment is accepted with a star, because it looks like ' + x.star.id + ' (' + x.star.why + '). It is not counted a second time now. The Society office confirms it with the bank statement: if the bank shows two payments, both are counted.' : x.again ? 'Your corrected payment is recorded again and goes back to the Society office.' : (x.office ? 'Your payment is recorded. It is not yet accepted.' : 'Your payment is received, subject to bank check. It shows in your account now as provisional.'), '',
    'Payment number: ' + pi, 'Amount: ' + epfPayRupees_(x.total), 'Paid on: ' + epfPayDay_(x.date), 'Bank reference: ' + (x.reference || 'not given')]
    .concat(x.parts.map(function (p) { return 'For: ' + (EPF_PAY_PURPOSES_[p.purpose] ? EPF_PAY_PURPOSES_[p.purpose] + ', ' : '') + epfPayRupees_(p.amount) + '. ' + p.text; }));
  if (!x.office) x.parts.forEach(function (p) {
    if ((p.purpose === 'LOAN' || p.purpose === 'FESTIVAL') && p.after != null) body.push('', 'Loan balance after this payment, subject to bank check: ' + epfPayRupees_(p.after));
    if (p.purpose === 'SHARES' && p.numberOfShares) body.push('', 'Shares after this payment, subject to bank check: ' + Number(p.after).toLocaleString('en-IN'));
  });
  if (noFee) body.push('', 'Share fee payable: ' + epfPayRupees_(noFee.feeDue) + ' (₹5 a share). Please pay it; it stays in your dues until it is paid.');
  if (part) body.push('', 'Still to pay for 5 shares: ' + epfPayRupees_(part.still) + '. The money is kept for you, and the shares are added when the rest is paid.');
  body.push('', x.star ? 'What happens next: after the bank statement is reconciled the star is taken off, or this copy is closed.' : x.office ? 'What happens next: the Society office checks the receipt and tells you.' : 'What happens next: the payment is compared with the bank statement. The administrator then accepts it, the receipt and your balance come to this email, and the Audit Cell confirms it. If it is not in the bank, it is taken out of your account and ' + (link ? 'the link below shows' : 'you see') + ' the reason' + (link ? '' : ' after login') + '.',
    '', 'Please check these details. If anything is wrong, or if you did not make this payment, ' + (link ? 'open the link below and press “Something is wrong”, or ' : '') + 'reply to this email with the payment number ' + pi + ', or log in and use Enquiry / Grievance.');
  epfPaymentLinkLines_(link).forEach(function (line) { body.push(line); });
  const subject = noFee ? 'Share fee payable ' + epfPayRupees_(noFee.feeDue) : part ? 'Part payment received – ' + epfPayRupees_(part.still) + ' still to pay' : 'Payment recorded – ' + epfPayRupees_(x.total);
  epfSendSocietyEmail_({ to: email, subject: 'EPF Society – ' + subject + ' – ' + pi, actionLink: link,
    body: ['Dear ' + (String(epfReadCell_(member, 'Full Name') || '').trim() || 'Member') + ',', ''].concat(body, ['', 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited']).join('\n') });
  return !!main;
}

// sa•••@example.com: enough for the member to know which inbox to open.
function epfPayMaskedEmail_(member) {
  const m = String(member && epfReadCell_(member, 'Email ID') || '').trim().match(/^([^@]+)@([^@]+)$/);
  return m ? m[1].slice(0, 2) + '•••@' + m[2] : '';
}

// Added to the payment confirmation: balance after the payment and what is
// still to be paid. Sent only after the payment is accepted.
function epfPayBalanceLines_(memberId, details) {
  const out = ['', 'Your account after this payment'];
  const o = epfPayOptions_(memberId, new Date(), true);
  const type = epfNormalize_(details.paymentType);
  if (type.indexOf('share') === 0) {
    out.push('Shares held: ' + Number(o.shares.current || 0).toLocaleString('en-IN'));
    if (o.shares.feeDue > 0.005) out.push('Share fee still to pay: ' + epfPayRupees_(o.shares.feeDue));
    if (o.shares.rest) out.push('Kept towards your next ' + o.shares.rest.shares + ' shares: ' + epfPayRupees_(o.shares.kept) + '. Still to pay: ' + epfPayRupees_(o.shares.rest.still) + ' (' + epfShareRestText_(o.shares.rest) + ')');
  } else if (epfIsLoanRepaymentPaymentType_(details.paymentType)) {
    const loan = o.loans.find(function (l) { return l.ref === String(details.loanAccountId || '').trim(); });
    if (!loan) out.push('Loan ' + (details.loanAccountId || '') + ': nothing more to pay.');
    else {
      out.push('Loan balance today: ' + epfPayRupees_(loan.payoff) + ' (principal ' + epfPayRupees_(loan.principal) + ', interest ' + epfPayRupees_(loan.interest) + ')');
      if (!loan.festival) out.push('EMI still to pay now: ' + (loan.dueNow > 0.5 ? epfPayRupees_(loan.dueNow) : 'nothing'));
      if (loan.penaltyPending > 0.5) out.push(loan.penaltyText || ('Late penalty pending, for the Society to decide: ' + epfPayRupees_(loan.penaltyPending)));
    }
  } else if (details.paymentType === 'Loan Processing Fee') out.push('The processing fee for application ' + (details.loanApplicationId || '') + ' is received. Do not pay it again.');
  out.push('', 'Subject to audit and reconciliation by the Society.');
  return out;
}

/* --------------------------------- No login --------------------------------- */

function epfPayRateLimit_(digits, forDues, ownOnly) {
  const cache = epfCache_(), key = forDues ? 'PAY_DUES_' : 'PAY_NOLOGIN_';
  [[key + digits, forDues ? EPF_PAY_DUES_PER_HOUR_ : EPF_PAY_NO_LOGIN_PER_HOUR_], [key + 'ALL', forDues ? EPF_PAY_DUES_ALL_PER_HOUR_ : EPF_PAY_NO_LOGIN_ALL_PER_HOUR_]].slice(0, ownOnly ? 1 : 2).forEach(function (x) {
    const n = Number(cache.get(x[0])) || 0;
    if (n >= x[1]) throw new Error(forDues ? 'The dues were asked for too many times in the last hour. Please try again later, or log in to see them.' : 'Too many receipts were sent in the last hour. Please try again later, or log in to upload the receipt.');
    cache.put(x[0], String(n + 1), 3600);
  });
}

// link = key of the member's private link (MemberLinks.js): then no number is
// asked, and a bulk sending does not use up the limit for everybody.
function epfPayNoLoginMember_(mobile, forDues, link) {
  if (link) {
    const own = epfMlOpen_(link);
    epfPayRateLimit_(own.mobile || own.memberId, forDues, true);
    return { memberId: own.memberId, digits: own.mobile };
  }
  const digits = intakeDigits_(mobile);
  if (!digits) throw new Error('Enter a 10-digit mobile number.');
  epfPayRateLimit_(digits, forDues);
  let context = null;
  try { context = epfMemberLoginContext_(digits); } catch (ignore) {}
  if (!context || !context.member) throw new Error('This mobile number is not in the members list. Use the number you gave to the Society, or contact the Society office.');
  return { memberId: context.memberId, digits: digits };
}

// What is to be paid now, for the member's mobile number. Amounts only: no
// name, balance, sanctioned amount or account number.
function epfPublicPaymentDues(input) {
  try {
    const who = epfPayNoLoginMember_(input && input.mobile, true, input && input.link), r = epfPayDuesFor_(who.memberId);
    // The note in the QR carries the number, as when it is typed: the bank line is found by it.
    return Object.assign({ success: true }, r, input && input.link ? { note: who.digits } : {});
  } catch (error) { return { success: false, message: error && error.message || 'The dues could not be loaded.' }; }
}
function epfPayDuesFor_(memberId) {
  const o = epfPayOptions_(memberId, new Date());
  const r2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  const list = [];
  o.loans.filter(function (l) { return l.payoff > 0; }).forEach(function (l) {
    if (l.festival) { list.push({ purpose: 'FESTIVAL', due: r2(l.payoff), text: 'Balance to pay' }); return; }
    if (l.bulk) { list.push({ purpose: 'LOAN', due: 0, text: 'No monthly EMI. Pay any amount.' }); return; }
    const months = (l.months || []).filter(function (m) { return m.isDue && m.amount > 0; });
    const next = (l.months || []).find(function (m) { return !m.isDue && m.amount > 0; });
    if (l.dueNow > 0.5) list.push({ purpose: 'LOAN', due: r2(l.dueNow), text: 'EMI for ' + months.map(function (m) { return m.month; }).join(', ') });
    else list.push({ purpose: 'LOAN', due: 0, suggest: next ? r2(next.amount) : 0, text: next ? 'No EMI due now. Next EMI ' + epfPayRupees_(next.amount) + ' for ' + next.month : 'No EMI due now' });
  });
  if (o.shares.feeDue > 0.005) list.push({ purpose: 'SHAREFEE', due: r2(o.shares.feeDue), text: 'For shares paid without the share fee' });
  o.fees.forEach(function (f) { list.push(f.alreadySubmitted ? { purpose: 'FEE', due: 0, text: 'Your payment is being checked. Do not pay it again.' } : { purpose: 'FEE', due: r2(f.amount), text: f.deadline ? 'Pay by ' + epfPayDay_(f.deadline) : 'For your loan application' }); });
  if (!o.fees.length && o.feesReceived.length) list.push({ purpose: 'FEE', due: 0, text: 'Already received on ' + o.feesReceived[0].date + '. Do not pay it again.' });
  if (o.shares.rest) list.push({ purpose: 'SHARES', due: r2(o.shares.rest.still), text: 'Rest for ' + o.shares.rest.shares + ' shares: ' + epfShareRestText_(o.shares.rest) });
  return { asOf: o.asOf, dues: list, total: r2(list.reduce(function (s, x) { return s + x.due; }, 0)) };
}

// Receipt from the first page. Reply: a key for this upload, what was read from
// the receipt, what was checked, and payments that look like the same money.
function epfPublicPaymentUpload(input) {
  try {
    const data = input || {};
    const purpose = String(data.purpose || '').toUpperCase();
    if (purpose && !EPF_PAY_PURPOSES_[purpose]) throw new Error('Choose what the payment is for.');
    const context = epfPayNoLoginMember_(data.mobile, false, data.link);
    // Every payment has its amount first; the receipt is checked against it (owner, 23-12-2026).
    const expected = Math.round(Number(data.expected) * 100) / 100;
    if (!(expected > 0)) throw new Error('Enter the amount you paid first. The screenshot is checked against it.');
    const r = epfPayRefuseAmount_(epfPayStoreReceipt_(context.memberId, Object.assign({}, data.file, { expected: expected }), 'WITHOUT LOGIN'), expected);
    if (!r.success) return r;
    const key = Utilities.getUuid() + Utilities.getUuid();
    epfCache_().put('PAY_UPLOAD_' + key, JSON.stringify({ memberId: context.memberId, pi: r.pi, purpose: purpose, expected: expected, shares: Number(data.shares) || 0 }), 3600);
    return { success: true, key: key, pi: r.pi, read: { amount: r.read.amount || '', date: r.read.date ? epfPayDay_(r.read.date) : '', reference: r.read.reference },
      payee: r.payee, payeeName: r.payeeName, checks: r.checks, similar: epfPayPublicSimilar_(r.similar), refused: !!r.refused, reason: r.reason || '', title: r.title || '', text: r.text || '', payer: r.payer, payerName: r.payer === 'OTHER' ? r.payerName : '' };
  } catch (error) { return { success: false, message: error && error.message || 'The receipt could not be uploaded.' }; }
}

// Only what is needed to recognise the payment is shown without login.
function epfPayPublicSimilar_(list) {
  return (list || []).map(function (s) { return { id: s.id, date: s.date, amount: s.amount, status: s.status, why: s.why }; });
}

function epfPublicPaymentSubmit(input) {
  try {
    const data = input || {};
    const saved = epfCache_().get('PAY_UPLOAD_' + String(data.key || ''));
    if (!saved) throw new Error('This upload has expired. Upload the receipt again.');
    const up = JSON.parse(saved);
    if (String(data.consent) !== 'true') throw new Error('Confirm that the Society may store this receipt.');
    const purpose = String(data.purpose || up.purpose || '').toUpperCase();
    if (!EPF_PAY_PURPOSES_[purpose]) throw new Error('Choose what the payment is for.');
    const draft = epfSmartPaymentLoadDraft_(up.memberId, up.pi).row;
    const typed = Math.round(Number(data.amount) * 100) / 100;
    const amount = Number(epfReadCell_(draft, 'Read Amount')) || (typed > 0 ? typed : 0);
    if (!(amount > 0)) throw new Error('Enter the amount you paid.');
    if (epfPayAmountDiffers_(amount, up.expected)) throw new Error('The amount does not match: you chose to pay ' + epfPayRupees_(up.expected) + ', and this payment is ' + epfPayRupees_(amount) + '. Change the amount first, then upload the receipt again.');
    // What could not be read from the receipt is filled in by the member.
    const readDate = epfParseLoanDate_(epfReadCell_(draft, 'Read Date')) || (/^\d{4}-\d{2}-\d{2}$/.test(String(data.paymentDate || '')) ? epfParseLoanDate_(data.paymentDate) : null);
    const req = { pi: up.pi, amount: amount, consent: 'true', payerConfirmed: data.payerConfirmed, askOffice: data.askOffice, separatePayment: data.separatePayment,
      paymentDate: Utilities.formatDate(readDate || new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'),
      reference: String(epfReadCell_(draft, 'Read Reference') || data.reference || ''), paymentMode: String(epfReadCell_(draft, 'Read Mode') || 'UPI'), notRead: !readDate };
    const result = epfPaySubmit_({ memberId: up.memberId }, Object.assign(req, epfPayGuessParts_(up.memberId, purpose, amount, req.paymentDate, Number(data.shares) || up.shares)), purpose);
    if (!result.success) return { success: false, message: result.message, similar: epfPayPublicSimilar_(result.similar) };
    epfCache_().remove('PAY_UPLOAD_' + data.key);
    return { success: true, pi: result.pi, star: !!result.star, office: !!result.office, accepted: !!result.accepted, provisional: !!result.provisional, mailedTo: result.mailedTo, amount: amount, date: readDate ? epfPayDay_(readDate) : '', reference: req.reference };
  } catch (error) { return { success: false, message: error && error.message || 'The receipt could not be sent.' }; }
}

// A part of a payment that the portal can place by itself.
function epfPayPartKnown_(p) { return !!p && ['LOAN', 'FESTIVAL', 'SHARES', 'SHAREFEE', 'FEE'].indexOf(p.purpose) >= 0; }

// Without login the member gives only the purpose. Whole groups go to that
// purpose; what cannot be placed for certain is left to the office.
function epfPayGuessParts_(memberId, purpose, amount, paymentDate, shares) {
  const office = { primary: { purpose: 'OFFICE', amount: amount } };
  let options;
  try { options = epfPayOptions_(memberId, paymentDate); } catch (e) { return office; }
  let first = null;
  if (purpose === 'LOANSHARES') {
    // Loan EMI and shares together: the member says how many shares; the rest is for the loan.
    const loans = options.loans.filter(function (l) { return !l.festival && l.payoff > 0; }), loan = loans.find(function (l) { return l.dueNow > 0.5; }) || loans[0];
    const n = Math.floor(Number(shares) / 5) * 5, forShares = n * EPF_SHARE_PRICE_;
    if (!loan || !(n >= 5) || amount - forShares < 1 || amount - forShares > loan.payoff + 1) return office;
    return { primary: { purpose: 'LOAN', amount: Math.round((amount - forShares) * 100) / 100, loanRef: loan.ref }, secondary: { purpose: 'SHARES' } };
  }
  if (purpose === 'SHARES') {
    const groups = Math.floor(amount / 525) * 525;
    const whole = [amount, groups].find(function (a) { return a > 0 && epfSafeCall_(function () { return epfSmartPaymentPart_(options, { purpose: 'SHARES', amount: a }, 'x'); }, null); });
    if (whole) first = { purpose: 'SHARES', amount: whole };
    else if (options.shares.feeDue > 0.005 && Math.abs(amount - options.shares.feeDue) < 0.01) first = { purpose: 'SHAREFEE', amount: amount };
  } else if (purpose === 'SHAREFEE') {
    first = { purpose: 'SHAREFEE', amount: options.shares.feeDue > 0.005 ? Math.min(amount, options.shares.feeDue) : amount };
  } else if (purpose === 'PENALTY') {
    return office; // the office checks a late penalty payment against the waiver decision
  } else if (purpose === 'FEE') {
    const fee = options.fees.filter(function (f) { return !f.alreadySubmitted; }).find(function (f) { return amount + 0.005 >= f.amount; });
    if (fee) first = { purpose: 'FEE', amount: fee.amount, applicationId: fee.applicationId };
  } else {
    const loans = options.loans.filter(function (l) { return l.festival === (purpose === 'FESTIVAL') && l.payoff > 0; });
    const loan = loans.find(function (l) { return l.dueNow > 0.5; }) || loans[0];
    if (loan) first = { purpose: purpose, amount: Math.min(amount, Math.round(loan.payoff * 100) / 100), loanRef: loan.ref };
  }
  if (!first) return office;
  return Math.abs(first.amount - amount) < 0.01 ? { primary: first } : { primary: first, secondary: { purpose: 'OFFICE' } };
}

/* ------------------- Submit (with and without login) ------------------- */

// The same money sent before is no reason to refuse: such a payment is saved
// with a star. "This is a separate payment" is only a help for the office; without
// the tick a payment that looks like another one gets the star.
function epfPaySubmit_(member, data, askedFor) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    // Sent again after the office asked for a correction: the payment number stays
    // the same; a new receipt is used only when the member uploaded one.
    const again = data.resendOf ? epfPayCorrectionRow_(member.memberId, data.resendOf) : null;
    const sameReceipt = !!again && (!data.pi || String(data.pi) === String(data.resendOf));
    const oldValues = again ? { 'Proof URL': epfReadCell_(again, 'Payment Proof URL'), 'Payer Name': epfReadCell_(again, 'Payer Name') } : {};
    const draft = sameReceipt ? null : epfSmartPaymentLoadDraft_(member.memberId, data.pi);
    const cell = function (name) { return draft ? epfReadCell_(draft.row, name) : oldValues[name] || ''; };
    const finalPi = again ? String(data.resendOf).trim() : String(data.pi).trim();
    if (draft && epfNormalize_(cell('Status')) !== 'draft') throw new Error('This payment was already submitted as ' + data.pi + '.');
    const paymentDate = String(data.paymentDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new Error('Choose the date of payment.');
    if (epfParseLoanDate_(paymentDate) > new Date()) throw new Error('The date of payment cannot be after today.');
    const reference = epfLimit_(data.reference, 60, 'Transaction reference');
    const mode = String(data.paymentMode || 'UPI').trim();
    if (epfNormalize_(mode) === 'cash') throw new Error('Cash is paid at the Society office, which records it and gives you a receipt.');
    if (String(data.consent) !== 'true') throw new Error('Confirm that the details are correct and that the receipt may be stored for verification.');
    const readDate = epfParseLoanDate_(cell('Read Date'));
    const typed = String(cell('Uploaded Through')) === EPF_PAY_TYPED_;
    const askOffice = String(data.askOffice) === 'true';
    const found = sameReceipt || typed ? null : epfPayReceiptProblem_({ readOk: !!(cell('Read Amount') || cell('Read Reference') || cell('Read Date')), payee: String(cell('Payee Check')), read: { warning: String(cell('Receipt Warning') || '') } });
    // Nothing could be read: the member fills in the details; the note says so.
    const problem = found && (found.reason !== 'UNCLEAR' || askOffice) ? found : null;
    if (problem && !askOffice) throw new Error(problem.title + '. ' + problem.text);
    const payerName = String(cell('Payer Name') || '').trim(), otherPayer = String(cell('Payer Check')) === 'OTHER';
    if (otherPayer && String(data.payerConfirmed) !== 'true' && !askOffice) throw new Error('The receipt shows that ' + payerName + ' paid. Say whether this person paid for you.');

    const total = Math.round(Number(data.amount) * 100) / 100;
    if (!(total > 0)) throw new Error('Enter the amount you paid.');
    if (!sameReceipt && !askOffice && epfPayAmountDiffers_(cell('Read Amount'), total)) throw new Error('The amount does not match: the receipt shows ' + epfPayRupees_(cell('Read Amount')) + ', not ' + epfPayRupees_(total) + '. Upload the correct receipt.');
    const similar = epfPayCopies_(member.memberId, { amount: askOffice ? 0 : total, date: paymentDate, reference: reference, sameAs: cell('Same Receipt As'), skip: [finalPi, String(data.pi || '')] });
    // One bank reference or one receipt is one payment, whatever is ticked.
    const star = similar.some(function (s) { return s.sameReference; }) || (similar.length > 0 && String(data.separatePayment) !== 'true');
    const options = epfPayOptions_(member.memberId, paymentDate);
    let plan = epfPayPlanFor_(options, askOffice ? Object.assign({}, data, { primary: { purpose: 'OFFICE' } }) : data, star ? similar : []);
    let office = !!plan.office;
    if (plan.shareFeeAsked) askedFor = 'SHAREFEE';
    // The loan part stands first: the office routines look at the first part for the loan.
    if (plan.parts.length === 2 && epfPayPartKnown_(plan.parts[1]) && ['LOAN', 'FESTIVAL'].indexOf(plan.parts[1].purpose) >= 0) plan.parts.reverse();
    let primary = plan.parts[0], secondary = plan.parts[1] || null;
    // Two purposes in one payment: each is kept as its own part and accepted as sent.
    let both = epfPayPartKnown_(primary) && epfPayPartKnown_(secondary);

    const notes = sameReceipt ? [] : typed ? ['Details typed by the member; no receipt was uploaded'] : ['Uploaded receipt read as: ' + (cell('Read Amount') ? epfPayRupees_(cell('Read Amount')) : 'amount not read') + ' · ' + (readDate ? epfPayDay_(readDate) : 'date not read') + ' · ' + (cell('Read Reference') || 'reference not read') + ' · payee ' + String(cell('Payee Check') || 'UNKNOWN').toLowerCase().replace('_', ' ')];
    if (String(cell('Uploaded Through')) === 'WITHOUT LOGIN') notes.push('Sent from the first page without login' + (askedFor ? ', for ' + EPF_PAY_PURPOSES_[askedFor].toLowerCase() : ''));
    if (String(cell('Uploaded Through')) === 'FEE LINK') notes.push('Sent from the link in the sanction letter');
    if (again) notes.push('Sent again by the member after the office asked for a correction: ' + String(epfReadCell_(again, 'Verification Remarks') || '').slice(0, 300));
    if (star) notes.unshift(EPF_PAY_STAR_ + ': looks like ' + similar.map(function (s) { return s.id + ' (' + s.why + ')'; }).join(', ') + '. Not counted a second time; the bank statement decides');
    else if (similar.length) notes.push('Looks like ' + similar.map(function (s) { return s.id + ' (' + s.why + ')'; }).join(', ') + '; the member confirmed that this is a separate payment');
    if (otherPayer) notes.push('Paid by ' + payerName + (String(data.payerConfirmed) === 'true' ? ', who paid for the member (confirmed while uploading)' : ', not the member'));
    if (problem) notes.push('OFFICE CHECK: ' + problem.title);
    else if (cell('Receipt Warning')) notes.push(String(cell('Receipt Warning')));
    if (!sameReceipt && !typed && !cell('Read Amount')) {
      const seen = epfParsePaymentReceipt_(cell('Read Text'), total).amountSeen;
      if (seen) notes.push('OFFICE CHECK: the receipt seems to show ' + epfPayRupees_(seen) + ', the member entered ' + epfPayRupees_(total));
    }
    if (office && !problem) notes.push('OFFICE CHECK: the money could not be placed by itself' + (askedFor ? ' as ' + EPF_PAY_PURPOSES_[askedFor].toLowerCase() : ''));
    if (!sameReceipt && !typed && !cell('Read Reference') && reference) notes.push('Bank reference filled in by the member: it was not clear on the receipt');
    else if (!sameReceipt && !typed && reference.toUpperCase() !== String(cell('Read Reference') || '').toUpperCase()) notes.push('OFFICE CHECK: the bank reference was typed by the member, not read from the receipt');
    if (data.notRead) notes.push('Payment date not read: today’s date is used, check it against the bank');
    const loanPart = plan.parts.find(function (p) { return p.leftover > 0.5; }), noFeePart = plan.parts.find(function (p) { return p.mode === 'NOFEE'; });
    if (loanPart && (loanPart === primary || both)) notes.push('₹' + loanPart.leftover + ' beyond the whole EMIs listed: part payment of the loan in the same payment (reduces the principal).');
    if (noFeePart && (noFeePart === primary || both)) notes.push('Share fee of ' + epfPayRupees_(noFeePart.feeDue) + ' not paid; it is kept as due when this payment is accepted.');
    if (both) notes.push('TWO PURPOSES in one payment: ' + plan.parts.map(function (p) { return epfPayRupees_(p.amount) + ' ' + EPF_PAY_PURPOSES_[p.purpose].toLowerCase(); }).join(' + '));
    else if (secondary && secondary.purpose === 'OFFICE') notes.push('SPLIT REQUESTED: ' + epfPayRupees_(secondary.amount) + ' of this payment was not assigned by the member; the office should decide. Use “Review and edit payment” to split it.');
    else if (secondary) notes.push('SPLIT REQUESTED: ' + epfPayRupees_(secondary.amount) + ' of this payment is for ' + secondary.text + ' Use “Review and edit payment” to split it.');
    const record = epfGetMemberRecord_(member.memberId);
    if (String(record && epfReadCell_(record, 'Email ID') || '').indexOf('@') < 1) notes.push('No email registered: the office should tell the member the result');

    if (draft) epfSetRecordFields_(draft.table, draft.row, { 'Status': 'SUBMITTING' });
    const payloadOf = function () { return {
      paymentIntent: 'Already paid — submit payment details', paymentDate: paymentDate, amount: primary.amount,
      paymentMode: mode, reference: reference, proofUrl: String(cell('Proof URL') || ''), proofConsent: 'true', duplicateMatchAcknowledged: star ? '' : 'true',
      numberOfShares: primary.numberOfShares || '', loanApplicationId: primary.applicationId || '', loanAccountId: primary.loanRef || '', emiMonths: primary.emiMonths || [], loanAllocationChoice: primary.allocationChoice || ''
    }; };
    lock.releaseLock();
    let result;
    const save = function () {
      const r = epfSubmitPaymentIntimation_(member, payloadOf(), primary.paymentType, {
        intimationId: finalPi, totalAmount: plan.total, memberNote: notes.join(' | '), uploadReference: String(data.pi || finalPi), correctionOf: again ? finalPi : '', accountNumber: primary.account || '',
        shareMode: primary.mode || '', payerName: payerName, extraParts: both ? [secondary] : [], planned: true
      });
      if (!r || !r.success) throw new Error(r && r.message || 'The payment could not be recorded.');
      return r;
    };
    try {
      try { result = save(); }
      catch (ruleError) {
        // The money is paid. A rule that does not fit its purpose (fee period over, fee already
        // received ...) never sends the member away: the payment is kept and the office places it.
        if (office || data.keepPurpose || (!reference && !cell('Proof URL'))) throw ruleError;
        const asked = primary.purpose; epfCacheDirty_();
        plan = epfPayMakePlan_(options, Object.assign({}, data, { amount: plan.total, primary: { purpose: 'OFFICE' }, secondary: null }));
        primary = plan.parts[0]; secondary = null; both = false; office = true;
        notes.push('OFFICE CHECK: sent for ' + String(EPF_PAY_PURPOSES_[asked] || asked).toLowerCase() + '; not placed by itself: ' + String(ruleError && ruleError.message || '').slice(0, 300));
        result = save();
      }
    } catch (submitError) {
      if (draft) epfSetRecordFields_(draft.table, draft.row, { 'Status': 'DRAFT' });
      throw submitError;
    }
    const pi = result.recordId || finalPi;
    const fresh = epfPaymentUploadsTable_();
    const row = sameReceipt ? null : fresh.records.find(function (r) { return String(epfReadCell_(r, 'PI Number')).trim() === String(data.pi).trim() && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), member.memberId); });
    if (row) epfSetRecordFields_(fresh, row, { 'Status': 'SUBMITTED', 'Submitted At': new Date(), 'Intimation ID': pi,
      'Payer Confirmed': otherPayer ? (String(data.payerConfirmed) === 'true' ? 'YES' : 'NO') : '',
      'Purposes': plan.parts.map(function (p) { return p.purpose + ' ₹' + p.amount; }).join(' + ') });
    // The bank statement may already have this money.
    const accepted = office || star ? null : epfSafeCall_(function () { return epfPayAcceptNow_(pi); }, null);
    const isAccepted = !!accepted && accepted.accepted.length > 0;
    const bankSays = isAccepted || office ? null : epfSafeCall_(function () { return epfPvBankCheck_('PORTAL-AUTO', pi); }, null);
    const provisional = !isAccepted && !office && epfSafeCall_(function () { return epfPvList_(member.memberId).items.some(function (x) { return x.pi === pi; }); }, false);
    // Accepted payments get the receipt and balance by email from the verification itself.
    const mailed = isAccepted ? false : epfSafeCall_(function () {
      return epfPaySendRecorded_(member.memberId, pi, { date: paymentDate, reference: reference, total: plan.total, parts: plan.parts, office: office || !provisional, again: !!again, star: star ? similar[0] : null });
    }, false);
    return { success: true, pi: pi, plan: plan, star: star, sameAs: star ? similar[0].id : '', office: office, accepted: isAccepted, provisional: provisional, notInBank: !!bankSays && bankSays.missing.length > 0, noticeMailed: mailed, mailedTo: mailed || isAccepted ? epfPayMaskedEmail_(record) : '',
      message: isAccepted ? 'Payment ' + pi + ' matches the bank and is accepted. Your balance is updated, subject to audit and reconciliation by the Society.'
        : star ? '★ Payment ' + pi + ' is accepted with a star, because it looks like ' + similar[0].id + ' (' + similar[0].why + '). It is not counted a second time now. The Society office confirms it with the bank statement: if the bank shows two payments, both are counted.'
        : 'Payment ' + pi + (office ? ' is recorded. The Society office will check it and tell you.' : provisional ? ' is received, subject to bank check, and shows in your account now as provisional. The administrator accepts it after checking it with the Society’s bank statement, and the Audit Cell confirms it. The receipt comes to your registered email.' : ' is recorded. It is not counted in your account yet: the Society office is checking it.') };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be submitted.' };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

/* ------- Corrected by the member after the office asked for it ------- */

// The administrator sets Verification Status CORRECTION_REQUESTED, the note in
// Verification Remarks and Review Round 1 (Payment Verification). The member
// corrects it once: same payment number, PENDING again, Review Round 2. After
// that the administrator can only accept or reject it.
function epfPayCorrectionRow_(memberId, pi) {
  const row = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.find(function (r) {
    return String(epfReadCell_(r, 'Intimation ID')).trim() === String(pi || '').trim() && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId);
  });
  if (!row) throw new Error('Payment ' + pi + ' was not found.');
  if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'correctionrequested') throw new Error('Payment ' + pi + ' is not waiting for your correction. Refresh the page to see its present status.');
  return row;
}

// Writes a row of a submitted payment: a new row, or the existing row of the
// payment being corrected (options.correctionOf in epfSubmitPaymentIntimation_).
function epfPayWriteRow_(sheetName, values, correctionOf) {
  if (!correctionOf) { epfAppendRecord_(sheetName, values); return; }
  const isPayment = sheetName === EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS;
  const table = isPayment ? epfEnsureColumns_(sheetName, ['Review Round', 'Resubmitted At', 'Correction History']) : epfReadTable_(sheetName, true);
  const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')).trim() === correctionOf && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), values['Member ID']); });
  if (!row) throw new Error('The saved payment ' + correctionOf + ' was not found.');
  const fields = Object.assign({}, values);
  if (isPayment) {
    if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'correctionrequested') throw new Error('Payment ' + correctionOf + ' is not waiting for a correction.');
    const before = ['Payment Date', 'Total Amount', 'Payment Mode', 'UPI Transaction ID / UTR', 'Payment Proof URL', 'Member Note', 'Verification Remarks'].map(function (c) {
      const v = epfReadCell_(row, c); return c + ': ' + (v instanceof Date ? epfPayDay_(v) : v);
    }).join(' · ');
    delete fields['Submitted Date'];
    fields['Correction History'] = [String(epfReadCell_(row, 'Correction History') || ''), epfPayDay_(new Date()) + ' before the member’s correction: ' + before].filter(Boolean).join('\n').slice(0, 8000);
    fields['Review Round'] = 2; fields['Resubmitted At'] = new Date(); fields['Verification Remarks'] = '';
  } else {
    const old = ['Payment Category', 'Component Amount', 'Loan Account ID', 'Number of Shares'].map(function (c) { return c + ' ' + (epfReadCell_(row, c) || '–'); }).join(', ');
    delete fields['Allocation ID'];
    fields['Remarks'] = [fields['Remarks'], 'Before the correction: ' + old].filter(Boolean).join(' | ');
  }
  epfSetRecordFields_(table, row, fields);
}

// The second purpose of a payment gets a row of its own in Payment Allocations.
// Sent again after a correction: the row there is used again; one that is not
// needed any more is set apart, never deleted.
function epfPayWriteExtraParts_(id, memberId, parts, intent, note, correctionOf) {
  const sheet = EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS;
  const values = (parts || []).map(function (p) {
    const n = p.paymentType === 'Share Contribution' ? Number(p.numberOfShares) || 0 : '', months = p.emiMonths || [];
    return { 'Allocation ID': epfNewId_('PA'), 'Intimation ID': id, 'Member ID': memberId, 'Payment Category': p.paymentType, 'Payment Intent': intent || '',
      'Loan Account ID': p.loanRef || '', 'Loan Application ID': p.applicationId || '', 'EMI Month': months[0] || '', 'EMI Months': months.length ? JSON.stringify(months) : '', 'Loan Allocation Mode': '',
      'Number of Shares': n, 'Share Contribution': n === '' ? '' : n * 100, 'Share Fee': n === '' ? '' : p.mode === 'NOFEE' ? 0 : n * EPF_SHARE_FEE_PER_SHARE_,
      'Principal Amount': '', 'Interest Amount': '', 'Component Amount': p.amount, 'Document Delay Days': '', 'Accounting Status': 'PENDING', 'Remarks': note || '', 'Account Number': p.account || '' };
  });
  if (correctionOf) {
    const table = epfReadTable_(sheet, true);
    const old = table.records.filter(function (r) { return String(epfReadCell_(r, 'Intimation ID')).trim() === id && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); }).slice(1);
    old.forEach(function (r) {
      const v = values.shift();
      if (v) { delete v['Allocation ID']; epfSetRecordFields_(table, r, v); }
      else epfSetRecordFields_(table, r, { 'Intimation ID': 'BEFORE CORRECTION ' + id, 'Accounting Status': 'NOT USED', 'Remarks': 'Part of ' + id + ' before the member corrected it' });
    });
  }
  values.forEach(function (v) { epfAppendRecord_(sheet, v); });
}

// The payment as it is saved, for the member's "Edit and send again".
function epfMemberPaymentForEdit(token, pi) {
  try {
    const member = epfRequireMember_(token), row = epfPayCorrectionRow_(member.memberId, pi);
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', date = epfParseLoanDate_(epfReadCell_(row, 'Payment Date'));
    const saved = epfPnAllocations_(row, epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records), allocation = saved[0];
    const alsoShares = saved.length === 2 && epfPvKind_(saved[1]) === 'SHARES' ? Number(epfReadCell_(saved[1], 'Number of Shares')) || 0 : 0;
    const category = epfNormalize_(allocation && epfReadCell_(allocation, 'Payment Category')), loan = String(allocation && epfReadCell_(allocation, 'Loan Account ID') || '');
    const options = epfPayOptions_(member.memberId, date || new Date());
    const linked = options.loans.find(function (l) { return l.ref === loan; });
    const hint = category === 'sharecontribution' ? 'SHARES' : category === 'sharefeedue' ? 'SHAREFEE' : category === 'loanprocessingfee' ? 'FEE' : linked ? (linked.festival ? 'FESTIVAL' : alsoShares ? 'LOANSHARES' : 'LOAN') : '';
    return { success: true, shares: alsoShares, pi: String(pi).trim(), editOf: String(pi).trim(), note: String(epfReadCell_(row, 'Verification Remarks') || ''), proofUrl: String(epfReadCell_(row, 'Payment Proof URL') || ''),
      read: { amount: Number(epfReadCell_(row, 'Total Amount')) || 0, date: date ? Utilities.formatDate(date, tz, 'yyyy-MM-dd') : '', reference: String(epfReadCell_(row, 'UPI Transaction ID / UTR') || ''), mode: String(epfReadCell_(row, 'Payment Mode') || 'UPI'), warning: '' },
      payee: '', payeeName: '', payer: '', payerName: '', checks: [], similar: [], hint: hint, options: options, today: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd') };
  } catch (error) { return { success: false, message: error && error.message || 'The payment could not be opened.' }; }
}

/* ------- Older payment forms (Payment Intimations menu) ------- */

// A receipt chosen there goes through the same checks. The screens hand it to
// the upload screen; this is for a receipt that still arrives with the form.
function epfPayOlderForm_(member, data, paymentType) {
  const options = { requireDuplicateAcknowledgement: true, requireProofConsent: true };
  if (!data.proofFile) return epfSubmitPaymentIntimation_(member, data, paymentType, options);
  const r = epfPayStoreReceipt_(member.memberId, data.proofFile, 'LOGIN');
  if (!r.success) throw new Error(r.message);
  if (r.refused && r.reason !== 'UNCLEAR') throw new Error(r.title + '. ' + r.text + ' Upload the correct receipt.');
  const payload = Object.assign({}, data, { proofUrl: r.proofUrl, reference: data.reference || r.read.reference });
  delete payload.proofFile;
  const notes = ['Uploaded receipt read as: ' + (r.read.amount ? epfPayRupees_(r.read.amount) : 'amount not read') + ' · ' + (r.read.reference || 'reference not read')];
  if (r.refused) notes.push('OFFICE CHECK: ' + r.title);
  if (r.payer === 'OTHER') notes.push('OFFICE CHECK: paid by ' + r.payerName + ', not the member');
  const result = epfSubmitPaymentIntimation_(member, payload, paymentType, Object.assign(options, { intimationId: r.pi, uploadReference: r.pi, memberNote: notes.join(' | '), payerName: r.payerName }));
  const table = epfPaymentUploadsTable_();
  const row = table.records.find(function (x) { return String(epfReadCell_(x, 'PI Number')).trim() === r.pi && epfMemberIdMatches_(epfReadCell_(x, 'Member ID'), member.memberId); });
  if (row) epfSetRecordFields_(table, row, { 'Status': 'SUBMITTED', 'Submitted At': new Date(), 'Intimation ID': result && result.recordId || r.pi });
  return result;
}

/* --------------- Accepted at once when the bank shows it --------------- */

function epfPayConfirmBy_() {
  const s = epfSafeCall_(function () { return epfSettingRecord_(['PAYMENT_CONFIRM_BY']); }, null);
  return { office: 'OFFICE', bankstatement: 'BANK_STATEMENT' }[epfNormalize_(s && s.value)] || 'ADMIN';
}

function epfPayAcceptNow_(pi) {
  if (epfPayConfirmBy_() !== 'BANK_STATEMENT') return null;
  EPF_PAY_SYSTEM_TOKEN_ = Utilities.getUuid() + Utilities.getUuid();
  try { return epfPayAcceptMatched_(EPF_PAY_SYSTEM_TOKEN_, 'PORTAL-AUTO', pi); }
  finally { EPF_PAY_SYSTEM_TOKEN_ = ''; }
}

// Accepts waiting member payments whose bank reference AND amount are on one
// open money-in line of the PNB statement, within 3 days. Anything doubtful
// (two claims for one reference, another member's sender details, a split for
// the office, an earlier entry with the same reference) is left for the office.
// lookOnly: nothing is accepted, the payments that could be are listed in `ready`.
function epfPayAcceptMatched_(token, userId, onlyPi, lookOnly) {
  const out = { accepted: [], ready: [], left: [], more: 0, off: false };
  if (epfPayConfirmBy_() === 'OFFICE') { out.off = true; return out; }
  const started = Date.now();
  const tidy = function (v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  const waiting = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'pending'; });
  // A copy with a star does not hold up the payment it looks like.
  const claims = Object.create(null), stars = Object.create(null);
  waiting.forEach(function (r) { const k = tidy(epfReadCell_(r, 'UPI Transaction ID / UTR')), to = epfPayStar_(r) ? stars : claims; if (k) to[k] = (to[k] || 0) + 1; });
  const todo = waiting.filter(function (r) {
    const ref = tidy(epfReadCell_(r, 'UPI Transaction ID / UTR'));
    return ref.length >= 8 && /\d{6}/.test(ref) && epfNormalize_(epfReadCell_(r, 'Payment Mode')) !== 'cash' && (!onlyPi || String(epfReadCell_(r, 'Intimation ID')).trim() === onlyPi);
  });
  if (!todo.length) return out;
  const lines = epfCbStatementRows_(epfFinanceBankQueueTables_(userId, false)).filter(function (s) { return s.status === 'PENDING' && s.direction === 'CREDIT'; });
  if (!lines.length) return out;
  const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records;
  const known = ['sharecontribution', 'sharefeedue', 'loanprocessingfee', 'loanemi', 'advanceemi', 'partpaymentofloan', 'foreclosureofloanaccount'];
  let directory = null;
  todo.forEach(function (r) {
    const pi = String(epfReadCell_(r, 'Intimation ID')).trim(), memberId = String(epfReadCell_(r, 'Member ID')).trim(), ref = tidy(epfReadCell_(r, 'UPI Transaction ID / UTR'));
    const amount = Number(epfReadCell_(r, 'Total Amount')) || 0, date = epfCbDate_(epfReadCell_(r, 'Payment Date')), note = String(epfReadCell_(r, 'Member Note') || '');
    const sameRef = lines.filter(function (s) { return tidy(s.reference) === ref || tidy(s.narration).indexOf(ref) >= 0; });
    if (!sameRef.length) return;
    const leave = function (why) { out.left.push({ pi: pi, memberId: memberId, amount: amount, why: why }); };
    if (Number(epfReadCell_(r, 'Review Round')) >= 2) return leave('the member corrected it after the office asked; accept or reject it yourself');
    if (Date.now() - started > 150000) { out.more++; return; }
    const line = sameRef[0];
    if (sameRef.length > 1) return leave('the same bank reference is on ' + sameRef.length + ' open bank lines');
    if (epfPayStar_(r) && claims[ref]) return leave('★ sent again: the bank line belongs to the first payment with this bank reference');
    if (claims[ref] > 1 || (!claims[ref] && stars[ref] > 1)) return leave('two waiting payments have this bank reference');
    if (Math.abs(line.amount - amount) >= 0.01) return leave('the bank has ' + epfPayRupees_(line.amount) + ', the receipt says ' + epfPayRupees_(amount));
    if (!date || Math.abs(line.date - date) > EPF_PAY_MATCH_DAYS_ * 86400000 + 3600000) return leave('the bank date ' + epfPayDay_(line.date) + ' differs from the receipt date');
    if (/SPLIT REQUESTED|OFFICE CHECK/.test(note)) return leave('the office has to decide where the money goes');
    if (epfPnRows_(pi).length > 1) return leave('its number is on more than one payment; give each its own number in Payment Verification first');
    const parts = epfPnAllocations_(r, allocations), partAmount = function (a) { return parts.length > 1 ? Number(epfReadCell_(a, 'Component Amount')) || 0 : amount; };
    if (!parts.length || parts.some(function (a) { return known.indexOf(epfNormalize_(epfReadCell_(a, 'Payment Category'))) < 0; })) return leave('the purpose has to be checked by the office');
    if (parts.some(function (a) { return epfNormalize_(epfReadCell_(a, 'Payment Category')) === 'sharecontribution' && partAmount(a) < 100; })) return leave('it is less than one share (₹100), so it is probably a share fee: use Review payment allocation');
    if (epfCbAlreadyRecorded_(memberId, ref)) return leave('money with this bank reference is already in the books');
    if (!/paid for the member/.test(note)) {
      directory = directory || epfCbDirectory_();
      const who = epfCbIdentify_(directory, epfCbParseNarration_(line.narration));
      if (who && who.confidence !== 'low' && !epfMemberIdMatches_(who.member.id, memberId)) return leave('the bank line looks like it was paid by another member');
    }
    if (lookOnly) { out.ready.push({ pi: pi, memberId: memberId, amount: amount }); return; }
    try {
      const res = epfCbLinkExisting_(token, { userId: userId, role: 'ADMIN' }, { bankRowId: line.id, linkIds: [pi], note: (userId === 'PORTAL-AUTO' ? 'Accepted by the portal' : 'Accepted by ' + userId) + ': bank reference and amount match. Subject to reconciliation and audit.' });
      if (!res || !res.success) throw new Error(res && res.message || 'not accepted');
      out.accepted.push({ pi: pi, memberId: memberId, amount: amount, bankRowId: line.id });
    } catch (error) { leave(String(error && error.message || error).slice(0, 300)); }
  });
  return out;
}

function epfPayAcceptText_(r) {
  if (!r || r.off) return '';
  const parts = [];
  if (r.accepted.length) parts.push(r.accepted.length + ' member payment' + (r.accepted.length === 1 ? '' : 's') + ' matched the bank and ' + (r.accepted.length === 1 ? 'was' : 'were') + ' accepted: ' + r.accepted.map(function (x) { return x.pi + ' ' + epfPayRupees_(x.amount); }).join(', ') + '.');
  if (r.ready && r.ready.length) parts.push(r.ready.length + ' member payment' + (r.ready.length === 1 ? ' is' : 's are') + ' found in the bank and wait' + (r.ready.length === 1 ? 's' : '') + ' for your acceptance: ' + r.ready.map(function (x) { return x.pi + ' ' + epfPayRupees_(x.amount); }).join(', ') + '. Press “Accept matched member payments”.');
  if (r.left.length) parts.push('Left for you to check: ' + r.left.map(function (x) { return x.pi + ' (' + x.why + ')'; }).join('; ') + '.');
  if (r.more) parts.push(r.more + ' more to go: press “Accept matched member payments” again.');
  return parts.join(' ');
}

// Button on Cash & Bank → PNB Statement, and called after each statement upload.
function epfAdminAcceptMatchedPayments(token) {
  const admin = epfRequireAdmin_(token);
  const r = epfPayAcceptMatched_(token, admin.userId, '');
  const bank = epfSafeCall_(function () { return epfPvBankCheckText_(epfPvBankCheck_(admin.userId, '')); }, '');
  return { success: true, result: r, message: (r.off ? 'Automatic acceptance is switched off (Settings: PAYMENT_CONFIRM_BY = OFFICE).' : epfPayAcceptText_(r) || 'No waiting member payment has its bank reference on an open bank line.') + (bank ? ' ' + bank : '') };
}

function epfPayAfterUpload_(token, res) {
  if (!res || !res.success) return res;
  // Dates without any open line are reconciled already (StatementFirst.js).
  epfSafeCall_(function () { return epfSfSweep_(epfRequireAdmin_(token)); }, null);
  const text = epfSafeCall_(function () { return epfPayAcceptText_(epfPayAcceptMatched_(token, epfRequireAdmin_(token).userId, '', epfPayConfirmBy_() !== 'BANK_STATEMENT')); }, '');
  if (text) res.message += ' ' + text;
  const bank = epfSafeCall_(function () { return epfPvBankCheckText_(epfPvBankCheck_(epfRequireAdmin_(token).userId, '')); }, '');
  if (bank) res.message += ' ' + bank;
  return res;
}
