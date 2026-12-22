/*
 * Member payments (owner, 22-12-2026): pay and upload a receipt without
 * logging in, choose instead of typing when logged in, receipts that are not
 * paid to the Society refused, payer other than the member named, shares paid
 * without the share fee, and automatic acceptance once the bank shows the
 * same money.
 *
 * How a payment is confirmed is one setting, so it is easy to change later:
 *   Settings row PAYMENT_CONFIRM_BY
 *     BANK_STATEMENT (or no row)  accepted by itself when the uploaded PNB
 *                                 statement has the same bank reference and
 *                                 the same amount
 *     OFFICE                      nothing is accepted by itself; the office
 *                                 verifies every payment as before
 *
 * Without login nothing about the member is shown: no name, dues or balance.
 * The balance goes only in the confirmation to the registered email.
 */

var EPF_PAY_SYSTEM_TOKEN_ = '';                 // set only while one run accepts a matched payment
const EPF_PAY_NO_LOGIN_PER_HOUR_ = 6;           // receipts per mobile number
const EPF_PAY_NO_LOGIN_ALL_PER_HOUR_ = 150;     // receipts from everybody
const EPF_PAY_MATCH_DAYS_ = 3;                  // receipt date against bank date
const EPF_PAY_PURPOSES_ = { SHARES: 'Share contribution', LOAN: 'Loan repayment', FEE: 'Loan processing fee', FESTIVAL: 'Festival advance repayment' };

function epfPayRupees_(n) { return '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN'); }
function epfPayDay_(value) {
  const d = value instanceof Date ? value : epfParseLoanDate_(value);
  return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : '';
}

/* ---------------- What the receipt says: who paid, whom ---------------- */

// The name written after "From" / "Paid by" or "To" / "Paid to".
function epfReceiptName_(text, side) {
  const lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  const label = side === 'PAYER'
    ? /^(?:paid by|sent by|from|sender(?: name)?|payer(?: name)?|remitter(?: name)?|debited from)\b\s*:?\s*(.*)$/i
    : /^(?:paid to|payment to|sent to|to|receiver(?: name)?|payee(?: name)?|beneficiary(?: name)?|biller(?: name)?|merchant(?: name)?|credited to)\b\s*:?\s*(.*)$/i;
  const clean = function (v) {
    const name = String(v || '').replace(/\(.*$/, '').replace(/\S+@\S+.*/, '').replace(/[^A-Za-z.&' ]+.*$/, '').replace(/\s+/g, ' ').trim();
    return /[A-Za-z]{3,}/.test(name) && !/^(?:account|bank|a\/c|upi|xx|savings|your|the account|banking name|mobile)\b/i.test(name) && !/\bbank$/i.test(name) ? name.slice(0, 60) : '';
  };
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
    if (earlier.some(function (row) { return epfNormalize_(epfReadCell_(row, 'Status')) === 'submitted'; })) {
      const before = earlier.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Status')) === 'submitted'; });
      const own = epfMemberIdMatches_(epfReadCell_(before, 'Member ID'), memberId);
      return { success: false, duplicate: true, message: 'This same receipt was already submitted' + (own ? ' as ' + epfReadCell_(before, 'PI Number') : '') + '. You do not need to upload it again.' };
    }
    const draft = earlier.find(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(row, 'Status')) === 'draft'; });
    let pi, proofUrl, text;
    if (draft) {
      pi = String(epfReadCell_(draft, 'PI Number')); proofUrl = String(epfReadCell_(draft, 'Proof URL') || ''); text = String(epfReadCell_(draft, 'Read Text') || '');
    } else {
      proofUrl = epfSavePaymentProof_(fileData, memberId);
      const idMatch = proofUrl.match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
      text = idMatch ? epfOcrProofFileText_(idMatch[1] || idMatch[2]) : '';
      lock.waitLock(20000);
      pi = epfNextPiNumber_();
      lock.releaseLock();
    }
    const read = epfParsePaymentReceipt_(text);
    const payee = epfPayeeCheck_(text);
    const payerName = epfReceiptName_(text, 'PAYER'), payeeName = epfReceiptName_(text, 'PAYEE');
    const member = epfGetMemberRecord_(memberId);
    const payer = epfPayerCheck_(payerName, member && epfReadCell_(member, 'Full Name'));
    if (!draft) {
      epfAppendRecord_(EPF_PAYMENT_UPLOADS_SHEET_, {
        'PI Number': pi, 'Member ID': memberId, 'Uploaded At': new Date(), 'Proof URL': proofUrl,
        'File Name': String(fileData.name || '').slice(0, 120), 'File Hash': hash,
        'Read Amount': read.amount || '', 'Read Date': read.date, 'Read Reference': read.reference, 'Read Mode': read.mode,
        'Payee Check': payee, 'Receipt Warning': read.warning, 'Read Text': String(text || '').slice(0, 4000), 'Status': 'DRAFT',
        'Payer Name': payerName, 'Payer Check': payer, 'Payee Name': payeeName, 'Uploaded Through': through || 'LOGIN'
      });
    }
    const out = { success: true, pi: pi, proofUrl: proofUrl, read: read, readOk: !!(read.amount || read.reference || read.date), payee: payee, payeeName: payeeName,
      payer: payer, payerName: payerName };
    const problem = epfPayReceiptProblem_(out);
    if (problem) Object.assign(out, { refused: true }, problem);
    return out;
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

// Why a receipt cannot be taken as a payment to the Society ('' = it can).
function epfPayReceiptProblem_(x) {
  if (!x.readOk) return { reason: 'UNCLEAR', title: 'This receipt could not be read', text: 'The amount, date and bank reference are not clear in this picture. Choose a clearer screenshot, or ask the office to check this one.' };
  if (x.payee === 'NOT_FOUND') return { reason: 'NOT_SOCIETY', title: 'This is not a payment to the Society', text: 'The receiver on this receipt is not the Society, so it cannot be recorded.' };
  if (/failed|reversed/i.test(x.read.warning || '')) return { reason: 'FAILED', title: 'This payment did not go through', text: 'The receipt shows a failed or reversed payment, so it cannot be recorded.' };
  if (/pending/i.test(x.read.warning || '')) return { reason: 'PENDING', title: 'This payment is still pending', text: 'Upload the receipt again once your UPI app or bank shows it as successful.' };
  return null;
}

/* ------------- Dues, processing fee already received, share fee ------------- */

// The four purposes with what is due on the payment date.
function epfPayOptions_(memberId, paymentDate) {
  const o = epfSmartPaymentOptions_(memberId, paymentDate);
  o.asOf = epfPayDay_(epfParseLoanDate_(paymentDate || new Date()) || new Date());
  o.memberId = String(memberId || '').trim();
  o.shares.anyAmount = true;
  o.shares.kept = epfSafeCall_(function () { return Math.round(epfPaymentCreditBalance_(memberId, 'Share Contribution') * 100) / 100; }, 0);
  o.shares.feeDue = epfSafeCall_(function () { return epfPayShareFeeToPay_(memberId); }, 0);
  o.feesReceived = epfSafeCall_(function () { return epfPayFeesReceived_(memberId); }, []);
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
function epfGetMemberPayScreen(token) {
  try {
    const member = epfRequireMember_(token);
    return { success: true, options: epfPayOptions_(member.memberId, new Date()), upi: epfSocietyPaymentDetails_() };
  } catch (error) { return { success: false, message: error && error.message || 'Your dues could not be loaded.' }; }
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
      part.before = options.shares.current;
      part.after = options.shares.current + (part.numberOfShares || 0);
    }
  });
  return plan;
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
    return String(epfReadCell_(row, 'Source Type')).trim() === 'SHARE_FEE_DUE' && String(epfReadCell_(row, 'Source ID')).trim() === 'SFD-' + intimationId && !String(epfReadCell_(row, 'Reversal Entry ID') || '').trim();
  });
  if (!rows.length) return '';
  const journalId = String(epfReadCell_(rows[0], 'Journal Entry ID'));
  const reversal = epfJournalPost_({ sourceType: 'SHARE_FEE_DUE_REVERSAL', sourceId: journalId, date: new Date(), memberId: memberId,
    description: 'Share fee due cancelled: share payment ' + intimationId + ' voided · ' + reason, paymentMode: '', reference: '', preparedBy: adminId,
    lines: rows.map(function (row) { return { accountName: String(epfReadCell_(row, 'Account Name')).trim(), debit: Number(epfReadCell_(row, 'Credit')) || 0, credit: Number(epfReadCell_(row, 'Debit')) || 0, description: 'Reversal of journal ' + journalId }; }) }, true);
  rows.forEach(function (row) { epfSetRecordFields_(table, row, { 'Reversal Entry ID': reversal }); });
  return reversal;
}

/* --------------------------- Emails to the member --------------------------- */

// Told at once when a payment leaves something to pay (share fee, rest of the shares).
function epfPaySendShareNotice_(memberId, pi, part) {
  if (!part || part.purpose !== 'SHARES' || !(part.mode === 'NOFEE' || part.mode === 'PART')) return false;
  const member = epfGetMemberRecord_(memberId);
  const email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
  if (email.indexOf('@') < 1) return false;
  const body = part.mode === 'NOFEE'
    ? ['Your payment ' + pi + ' of ' + epfPayRupees_(part.amount) + ' for ' + part.numberOfShares + ' shares is received for checking.', '',
      'Share fee paid: none', 'Share fee payable: ' + epfPayRupees_(part.feeDue) + ' (₹5 a share)', '',
      'Please pay the share fee. It stays in your dues until it is paid.']
    : ['Your part payment ' + pi + ' of ' + epfPayRupees_(part.amount) + ' towards shares is received for checking.', '',
      'Still to pay for 5 shares: ' + epfPayRupees_(part.still), '',
      'The money is kept for you. The shares are added when the rest is paid.'];
  epfSendSocietyEmail_({ to: email, subject: (part.mode === 'NOFEE' ? 'Share fee payable ' + epfPayRupees_(part.feeDue) : 'Part payment received – ' + epfPayRupees_(part.still) + ' still to pay') + ' – ' + pi,
    body: ['Dear ' + (String(epfReadCell_(member, 'Full Name') || '').trim() || 'Member') + ',', ''].concat(body, ['', 'The EPF Employees’ Co-operative Credit Society Limited']).join('\n') });
  return true;
}

// Added to the payment confirmation: balance after the payment and what is
// still to be paid. Sent only after the payment is accepted.
function epfPayBalanceLines_(memberId, details) {
  const out = ['', 'Your account after this payment'];
  const o = epfPayOptions_(memberId, new Date());
  const type = epfNormalize_(details.paymentType);
  if (type.indexOf('share') === 0) {
    out.push('Shares held: ' + Number(o.shares.current || 0).toLocaleString('en-IN'));
    if (o.shares.feeDue > 0.005) out.push('Share fee still to pay: ' + epfPayRupees_(o.shares.feeDue));
    if (o.shares.kept > 0.005) out.push('Kept towards your next shares: ' + epfPayRupees_(o.shares.kept) + '. Still to pay for 5 shares: ' + epfPayRupees_(Math.max(0, 525 - o.shares.kept)));
  } else if (epfIsLoanRepaymentPaymentType_(details.paymentType)) {
    const loan = o.loans.find(function (l) { return l.ref === String(details.loanAccountId || '').trim(); });
    if (!loan) out.push('Loan ' + (details.loanAccountId || '') + ': nothing more to pay.');
    else {
      out.push('Loan balance today: ' + epfPayRupees_(loan.payoff) + ' (principal ' + epfPayRupees_(loan.principal) + ', interest ' + epfPayRupees_(loan.interest) + ')');
      if (!loan.festival) out.push('EMI still to pay now: ' + (loan.dueNow > 0.5 ? epfPayRupees_(loan.dueNow) : 'nothing'));
      if (loan.penaltyPending > 0.5) out.push('Late penalty pending, for the Society to decide: ' + epfPayRupees_(loan.penaltyPending));
    }
  } else if (details.paymentType === 'Loan Processing Fee') out.push('The processing fee for application ' + (details.loanApplicationId || '') + ' is received. Do not pay it again.');
  out.push('', 'Subject to audit and reconciliation by the Society.');
  return out;
}

/* --------------------------------- No login --------------------------------- */

function epfPayRateLimit_(digits) {
  const cache = CacheService.getScriptCache();
  [['PAY_NOLOGIN_' + digits, EPF_PAY_NO_LOGIN_PER_HOUR_], ['PAY_NOLOGIN_ALL', EPF_PAY_NO_LOGIN_ALL_PER_HOUR_]].forEach(function (x) {
    const n = Number(cache.get(x[0])) || 0;
    if (n >= x[1]) throw new Error('Too many receipts were sent in the last hour. Please try again later, or log in to upload the receipt.');
    cache.put(x[0], String(n + 1), 3600);
  });
}

// Receipt from the first page. Reply: a key for this upload, what was read
// from the receipt, and never anything about the member.
function epfPublicPaymentUpload(input) {
  try {
    const data = input || {};
    const digits = intakeDigits_(data.mobile);
    if (!digits) throw new Error('Enter a 10-digit mobile number.');
    const purpose = String(data.purpose || '').toUpperCase();
    if (!EPF_PAY_PURPOSES_[purpose]) throw new Error('Choose what the payment is for.');
    epfPayRateLimit_(digits);
    let context = null;
    try { context = epfMemberLoginContext_(digits); } catch (ignore) {}
    if (!context || !context.member) throw new Error('This mobile number is not in the members list. Use the number you gave to the Society, or contact the Society office.');
    const r = epfPayStoreReceipt_(context.memberId, data.file, 'WITHOUT LOGIN');
    if (!r.success) return r;
    const used = epfPaymentReferenceUsed_(r.read.reference, r.pi);
    if (used) return { success: false, duplicate: true, message: 'A payment with this bank reference is already with the Society. You do not need to send it again.' };
    const key = Utilities.getUuid() + Utilities.getUuid();
    CacheService.getScriptCache().put('PAY_UPLOAD_' + key, JSON.stringify({ memberId: context.memberId, pi: r.pi, purpose: purpose }), 3600);
    return { success: true, key: key, pi: r.pi, read: { amount: r.read.amount || '', date: r.read.date ? epfPayDay_(r.read.date) : '', reference: r.read.reference },
      payeeName: r.payeeName, refused: !!r.refused, reason: r.reason || '', title: r.title || '', text: r.text || '', payer: r.payer, payerName: r.payer === 'OTHER' ? r.payerName : '' };
  } catch (error) { return { success: false, message: error && error.message || 'The receipt could not be uploaded.' }; }
}

function epfPublicPaymentSubmit(input) {
  try {
    const data = input || {};
    const saved = CacheService.getScriptCache().get('PAY_UPLOAD_' + String(data.key || ''));
    if (!saved) throw new Error('This upload has expired. Upload the receipt again.');
    const up = JSON.parse(saved);
    if (String(data.consent) !== 'true') throw new Error('Confirm that the Society may store this receipt.');
    const draft = epfSmartPaymentLoadDraft_(up.memberId, up.pi).row;
    const typed = Math.round(Number(data.amount) * 100) / 100;
    const amount = Number(epfReadCell_(draft, 'Read Amount')) || (typed > 0 ? typed : 0);
    if (!(amount > 0)) throw new Error('Enter the amount you paid.');
    const readDate = epfParseLoanDate_(epfReadCell_(draft, 'Read Date'));
    const req = { pi: up.pi, amount: amount, consent: 'true', payerConfirmed: data.payerConfirmed, askOffice: data.askOffice,
      paymentDate: Utilities.formatDate(readDate || new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'),
      reference: String(epfReadCell_(draft, 'Read Reference') || ''), paymentMode: String(epfReadCell_(draft, 'Read Mode') || 'UPI'), notRead: !readDate };
    const result = epfPaySubmit_({ memberId: up.memberId }, Object.assign(req, epfPayGuessParts_(up.memberId, up.purpose, amount, req.paymentDate)), up.purpose);
    if (!result.success) return result;
    CacheService.getScriptCache().remove('PAY_UPLOAD_' + data.key);
    return { success: true, pi: result.pi, office: !!result.office, amount: amount, date: readDate ? epfPayDay_(readDate) : '', reference: req.reference };
  } catch (error) { return { success: false, message: error && error.message || 'The receipt could not be sent.' }; }
}

// Without login the member gives only the purpose. Whole groups go to that
// purpose; what cannot be placed for certain is left to the office.
function epfPayGuessParts_(memberId, purpose, amount, paymentDate) {
  const office = { primary: { purpose: 'OFFICE', amount: amount } };
  let options;
  try { options = epfPayOptions_(memberId, paymentDate); } catch (e) { return office; }
  let first = null;
  if (purpose === 'SHARES') {
    const groups = Math.floor(amount / 525) * 525;
    const whole = [amount, groups].find(function (a) { return a > 0 && epfSafeCall_(function () { return epfSmartPaymentPart_(options, { purpose: 'SHARES', amount: a }, 'x'); }, null); });
    if (whole) first = { purpose: 'SHARES', amount: whole };
    else if (options.shares.feeDue > 0.005 && Math.abs(amount - options.shares.feeDue) < 0.01) first = { purpose: 'SHAREFEE', amount: amount };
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

function epfPaySubmit_(member, data, askedFor) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const draft = epfSmartPaymentLoadDraft_(member.memberId, data.pi);
    const cell = function (name) { return epfReadCell_(draft.row, name); };
    if (epfNormalize_(cell('Status')) !== 'draft') throw new Error('This payment was already submitted as ' + data.pi + '.');
    const paymentDate = String(data.paymentDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new Error('Choose the date of payment.');
    if (epfParseLoanDate_(paymentDate) > new Date()) throw new Error('The date of payment cannot be after today.');
    const reference = epfLimit_(data.reference, 60, 'Transaction reference');
    const mode = String(data.paymentMode || 'UPI').trim();
    if (epfNormalize_(mode) === 'cash') throw new Error('Cash is paid at the Society office, which records it and gives you a receipt.');
    const used = epfPaymentReferenceUsed_(reference, data.pi);
    if (used && String(data.separatePayment) !== 'true') throw new Error('Reference ' + reference + ' is already recorded as ' + used.pi + '. If this is a different payment, tick “This is a separate payment”.');
    if (String(data.consent) !== 'true') throw new Error('Confirm that the details are correct and that the receipt may be stored for verification.');
    const readDate = epfParseLoanDate_(cell('Read Date'));
    const problem = epfPayReceiptProblem_({ readOk: !!(cell('Read Amount') || cell('Read Reference') || cell('Read Date')), payee: String(cell('Payee Check')), read: { warning: String(cell('Receipt Warning') || '') } });
    const askOffice = String(data.askOffice) === 'true';
    if (problem && !askOffice) throw new Error(problem.title + '. ' + problem.text);
    const payerName = String(cell('Payer Name') || '').trim(), otherPayer = String(cell('Payer Check')) === 'OTHER';
    if (otherPayer && String(data.payerConfirmed) !== 'true' && !askOffice) throw new Error('The receipt shows that ' + payerName + ' paid. Say whether this person paid for you.');

    const total = Math.round(Number(data.amount) * 100) / 100;
    if (!(total > 0)) throw new Error('Enter the amount you paid.');
    const options = epfPayOptions_(member.memberId, paymentDate);
    const office = askOffice || String(data.primary && data.primary.purpose || '').toUpperCase() === 'OFFICE';
    const plan = office ? { total: total, parts: [{ purpose: 'OFFICE', amount: total, paymentType: 'Other', text: 'The Society office will check this receipt and place the money.' }] }
      : epfPayPlanBalances_(options, epfSmartPaymentPlan_(options, data));
    const primary = plan.parts[0], secondary = plan.parts[1] || null;

    const notes = ['Uploaded receipt read as: ' + (cell('Read Amount') ? epfPayRupees_(cell('Read Amount')) : 'amount not read') + ' · ' + (readDate ? epfPayDay_(readDate) : 'date not read') + ' · ' + (cell('Read Reference') || 'reference not read') + ' · payee ' + String(cell('Payee Check') || 'UNKNOWN').toLowerCase().replace('_', ' ')];
    if (String(cell('Uploaded Through')) === 'WITHOUT LOGIN') notes.push('Sent from the first page without login' + (askedFor ? ', for ' + EPF_PAY_PURPOSES_[askedFor].toLowerCase() : ''));
    if (otherPayer) notes.push('Paid by ' + payerName + (String(data.payerConfirmed) === 'true' ? ', who paid for the member (confirmed while uploading)' : ', not the member'));
    if (problem) notes.push('OFFICE CHECK: ' + problem.title);
    else if (cell('Receipt Warning')) notes.push(String(cell('Receipt Warning')));
    if (office && !problem) notes.push('OFFICE CHECK: the money could not be placed by itself' + (askedFor ? ' as ' + EPF_PAY_PURPOSES_[askedFor].toLowerCase() : ''));
    if (Math.abs((Number(cell('Read Amount')) || total) - total) > 0.01) notes.push('OFFICE CHECK: the member changed the amount to ' + epfPayRupees_(total));
    if (reference.toUpperCase() !== String(cell('Read Reference') || '').toUpperCase()) notes.push('OFFICE CHECK: the bank reference was typed by the member, not read from the receipt');
    if (data.notRead) notes.push('Payment date not read: today’s date is used, check it against the bank');
    if (primary.leftover > 0.5) notes.push('₹' + primary.leftover + ' beyond the EMIs listed; member asks the office to apply it to the loan.');
    if (primary.mode === 'NOFEE') notes.push('Share fee of ' + epfPayRupees_(primary.feeDue) + ' not paid; it is kept as due when this payment is accepted.');
    if (secondary && secondary.purpose === 'OFFICE') notes.push('SPLIT REQUESTED: ' + epfPayRupees_(secondary.amount) + ' of this payment was not assigned by the member; the office should decide. Use “Review and edit payment” to split it.');
    else if (secondary) notes.push('SPLIT REQUESTED: ' + epfPayRupees_(secondary.amount) + ' of this payment is for ' + secondary.text + ' Use “Review and edit payment” to split it.');
    const record = epfGetMemberRecord_(member.memberId);
    if (String(record && epfReadCell_(record, 'Email ID') || '').indexOf('@') < 1) notes.push('No email registered: the office should tell the member the result');

    epfSetRecordFields_(draft.table, draft.row, { 'Status': 'SUBMITTING' });
    const payload = {
      paymentIntent: 'Already paid — submit payment details', paymentDate: paymentDate, amount: primary.amount,
      paymentMode: mode, reference: reference, proofUrl: String(cell('Proof URL') || ''), proofConsent: 'true', duplicateMatchAcknowledged: 'true',
      numberOfShares: primary.numberOfShares || '', loanApplicationId: primary.applicationId || '', loanAccountId: primary.loanRef || '', emiMonths: primary.emiMonths || []
    };
    lock.releaseLock();
    let result;
    try {
      result = epfSubmitPaymentIntimation_(member, payload, primary.paymentType, {
        intimationId: data.pi, totalAmount: plan.total, memberNote: notes.join(' | '), uploadReference: data.pi, accountNumber: primary.account || '',
        shareMode: primary.mode || '', payerName: payerName
      });
      if (!result || !result.success) throw new Error(result && result.message || 'The payment could not be recorded.');
    } catch (submitError) {
      epfSetRecordFields_(draft.table, draft.row, { 'Status': 'DRAFT' });
      throw submitError;
    }
    const pi = result.recordId || data.pi;
    const fresh = epfPaymentUploadsTable_();
    const row = fresh.records.find(function (r) { return String(epfReadCell_(r, 'PI Number')).trim() === String(data.pi).trim(); });
    if (row) epfSetRecordFields_(fresh, row, { 'Status': 'SUBMITTED', 'Submitted At': new Date(), 'Intimation ID': pi,
      'Payer Confirmed': otherPayer ? (String(data.payerConfirmed) === 'true' ? 'YES' : 'NO') : '',
      'Purposes': plan.parts.map(function (p) { return p.purpose + ' ₹' + p.amount; }).join(' + ') });
    const mailed = epfSafeCall_(function () { return epfPaySendShareNotice_(member.memberId, pi, primary); }, false);
    // The bank statement may already have this money.
    const accepted = office ? null : epfSafeCall_(function () { return epfPayAcceptNow_(pi); }, null);
    const isAccepted = !!accepted && accepted.accepted.length > 0;
    return { success: true, pi: pi, plan: plan, office: office, accepted: isAccepted, noticeMailed: mailed,
      message: isAccepted ? 'Payment ' + pi + ' matches the bank and is accepted. Your balance is updated, subject to audit and reconciliation by the Society.'
        : 'Payment ' + pi + ' is recorded. ' + (office ? 'The Society office will check it and tell you.' : 'It is accepted when it matches the Society’s bank statement, and the receipt is sent to your registered email.') };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be submitted.' };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

/* --------------- Accepted at once when the bank shows it --------------- */

function epfPayConfirmBy_() {
  const s = epfSafeCall_(function () { return epfSettingRecord_(['PAYMENT_CONFIRM_BY']); }, null);
  return epfNormalize_(s && s.value) === 'office' ? 'OFFICE' : 'BANK_STATEMENT';
}

function epfPayAcceptNow_(pi) {
  EPF_PAY_SYSTEM_TOKEN_ = Utilities.getUuid() + Utilities.getUuid();
  try { return epfPayAcceptMatched_(EPF_PAY_SYSTEM_TOKEN_, 'PORTAL-AUTO', pi); }
  finally { EPF_PAY_SYSTEM_TOKEN_ = ''; }
}

// Accepts waiting member payments whose bank reference AND amount are on one
// open money-in line of the PNB statement, within 3 days. Anything doubtful
// (two claims for one reference, another member's sender details, a split for
// the office, an earlier entry with the same reference) is left for the office.
function epfPayAcceptMatched_(token, userId, onlyPi) {
  const out = { accepted: [], left: [], more: 0, off: false };
  if (epfPayConfirmBy_() === 'OFFICE') { out.off = true; return out; }
  const started = Date.now();
  const tidy = function (v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  const waiting = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'pending'; });
  const claims = Object.create(null);
  waiting.forEach(function (r) { const k = tidy(epfReadCell_(r, 'UPI Transaction ID / UTR')); if (k) claims[k] = (claims[k] || 0) + 1; });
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
    if (Date.now() - started > 150000) { out.more++; return; }
    const line = sameRef[0];
    if (sameRef.length > 1) return leave('the same bank reference is on ' + sameRef.length + ' open bank lines');
    if (claims[ref] > 1) return leave('two waiting payments have this bank reference');
    if (Math.abs(line.amount - amount) >= 0.01) return leave('the bank has ' + epfPayRupees_(line.amount) + ', the receipt says ' + epfPayRupees_(amount));
    if (!date || Math.abs(line.date - date) > EPF_PAY_MATCH_DAYS_ * 86400000 + 3600000) return leave('the bank date ' + epfPayDay_(line.date) + ' differs from the receipt date');
    if (/SPLIT REQUESTED|OFFICE CHECK/.test(note)) return leave('the office has to decide where the money goes');
    const allocation = allocations.find(function (a) { return String(epfReadCell_(a, 'Intimation ID')).trim() === pi; });
    if (!allocation || known.indexOf(epfNormalize_(epfReadCell_(allocation, 'Payment Category'))) < 0) return leave('the purpose has to be checked by the office');
    if (epfCbAlreadyRecorded_(memberId, ref)) return leave('money with this bank reference is already in the books');
    if (!/paid for the member/.test(note)) {
      directory = directory || epfCbDirectory_();
      const who = epfCbIdentify_(directory, epfCbParseNarration_(line.narration));
      if (who && who.confidence !== 'low' && !epfMemberIdMatches_(who.member.id, memberId)) return leave('the bank line looks like it was paid by another member');
    }
    try {
      const res = epfCbLinkExisting_(token, { userId: userId, role: 'ADMIN' }, { bankRowId: line.id, linkIds: [pi], note: 'Accepted by the portal: bank reference and amount match. Subject to reconciliation and audit.' });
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
  if (r.left.length) parts.push('Left for you to check: ' + r.left.map(function (x) { return x.pi + ' (' + x.why + ')'; }).join('; ') + '.');
  if (r.more) parts.push(r.more + ' more to go: press “Accept matched member payments” again.');
  return parts.join(' ');
}

// Button on Cash & Bank → PNB Statement, and called after each statement upload.
function epfAdminAcceptMatchedPayments(token) {
  const admin = epfRequireAdmin_(token);
  const r = epfPayAcceptMatched_(token, admin.userId, '');
  return { success: true, result: r, message: r.off ? 'Automatic acceptance is switched off (Settings: PAYMENT_CONFIRM_BY = OFFICE).' : epfPayAcceptText_(r) || 'No waiting member payment has its bank reference on an open bank line.' };
}

function epfPayAfterUpload_(token, res) {
  if (!res || !res.success) return res;
  const text = epfSafeCall_(function () { return epfPayAcceptText_(epfPayAcceptMatched_(token, epfRequireAdmin_(token).userId, '')); }, '');
  if (text) res.message += ' ' + text;
  return res;
}
