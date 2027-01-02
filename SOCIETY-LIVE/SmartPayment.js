/*
 * Upload-first payment intimation.
 *
 * 1. The member uploads a screenshot, photo or PDF of any payment made to the
 *    Society. The file is stored in the Society payment-proof folder, read
 *    with Google Drive OCR, and a PI number (PI-YYMM-NNNN) is issued at once.
 * 2. The portal shows what it read (amount, date, reference) and only the
 *    purposes that are actually due: shares, loan repayment (PLAN account)
 *    and loan processing fee. The member confirms or corrects the details and
 *    picks a purpose; any extra amount can go to a second purpose.
 * 3. The intimation is recorded through epfSubmitPaymentIntimation_, so every
 *    existing check and the administrator verification queue still apply.
 */

const EPF_PAYMENT_UPLOADS_SHEET_ = 'Payment Uploads';
const EPF_PAY_TYPED_ = 'TYPED';      // Uploaded Through: details typed, no receipt
const EPF_PAYMENT_UPLOAD_COLUMNS_ = ['PI Number', 'Member ID', 'Uploaded At', 'Proof URL', 'File Name', 'File Hash',
  'Read Amount', 'Read Date', 'Read Reference', 'Read Mode', 'Payee Check', 'Receipt Warning', 'Read Text',
  'Status', 'Submitted At', 'Purposes', 'Intimation ID', 'Payer Name', 'Payer Check', 'Payer Confirmed', 'Payee Name', 'Uploaded Through', 'Same Receipt As'];
const EPF_SHARE_PRICE_ = 105;        // ₹100 share value + ₹5 share fee
const EPF_SHARE_STEP_ = 5;           // shares are bought in groups of 5

function epfPaymentUploadsTable_() {
  let sheet = epfFindSheet_(EPF_PAYMENT_UPLOADS_SHEET_);
  if (!sheet) {
    sheet = epfGetSpreadsheet_().insertSheet(EPF_PAYMENT_UPLOADS_SHEET_);
    sheet.getRange(1, 1, 1, EPF_PAYMENT_UPLOAD_COLUMNS_.length).setValues([EPF_PAYMENT_UPLOAD_COLUMNS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_PAYMENT_UPLOADS_SHEET_, EPF_PAYMENT_UPLOAD_COLUMNS_);
}

// PI-2612-P0042: year and month, the letter of this app (P personal portal,
// A accounts@ app; never S, which marks a part: -S01), then a running number for that month. The letter is needed:
// the counter belongs to one Apps Script project, but both apps write into the
// same Payment Intimations sheet. Without it two members got the same number
// (26-12-2026, see PaymentNumbers.js). Call only while holding the script lock.
function epfNextPiNumber_() {
  const ym = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyMM');
  const props = epfProps_();
  const key = 'EPF_PI_SEQ_' + ym;
  const next = (Number(props.getProperty(key)) || 0) + 1;
  props.setProperty(key, String(next));
  return 'PI-' + ym + '-' + epfPnLetter_() + (next < 10000 ? ('000' + next).slice(-4) : next);
}

function epfOcrProofFileText_(fileId) {
  return epfOcrBlobText_(function () { return DriveApp.getFileById(fileId).getBlob(); });
}

// All the text that can be read from a receipt. A second reading, of the clean
// black and white copy made on the member's device (hubCleanCopy_), follows
// only when something is still missing or the amount differs: coloured patterns behind the letters,
// as on a CRED receipt, hide parts of the first one.
function epfReadProofText_(fileId, cleanCopy, expected) {
  let text = epfOcrProofFileText_(fileId);
  if (!text) { Utilities.sleep(700); text = epfOcrProofFileText_(fileId); } // the reader was busy
  const copy = String(cleanCopy || '').match(/^data:(image\/png);base64,(.+)$/);
  if (copy && copy[2].length < 4000000 && epfReceiptGaps_(text, expected)) {
    const more = epfOcrBlobText_(function () { return Utilities.newBlob(Utilities.base64Decode(copy[2]), copy[1], 'receipt.png'); });
    if (more) text = (text ? text + '\n' : '') + more;
  }
  return text;
}

// Something was not read, or another amount than the member chose: read once more
// before the receipt is refused.
function epfReceiptGaps_(text, expected) {
  const read = epfParsePaymentReceipt_(text, expected);
  return !read.amount || !read.date || !read.reference || epfPayAmountDiffers_(read.amount, expected) || epfPayeeCheck_(text) !== 'MATCHED';
}

function epfOcrBlobText_(getBlob) {
  let temporaryDocId = '';
  try {
    const converted = epfDriveFilesCreate_({ name: 'TEMP_PAYMENT_OCR_' + epfNewId_('OCR'), mimeType: 'application/vnd.google-apps.document' }, getBlob(), { ocrLanguage: 'en', fields: 'id' });
    temporaryDocId = String(converted && converted.id || '');
    if (!temporaryDocId) return '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return DocumentApp.openById(temporaryDocId).getBody().getText().trim(); }
      catch (readError) { if (attempt === 2) return ''; Utilities.sleep(500); }
    }
    return '';
  } catch (error) {
    console.warn('Receipt reading failed: ' + (error && error.message || error));
    return '';
  } finally {
    if (temporaryDocId) try { DriveApp.getFileById(temporaryDocId).setTrashed(true); } catch (ignoreCleanupError) {}
  }
}

const EPF_MONTHS_ = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function epfReceiptDate_(text) {
  const valid = function (y, m, d) {
    if (y < 100) y += 2000;
    const date = new Date(y, m, d);
    if (isNaN(date.getTime()) || date.getMonth() !== m || date.getDate() !== d) return null;
    const now = new Date();
    if (date.getTime() > now.getTime() + 86400000 || date.getFullYear() < now.getFullYear() - 2) return null;
    return date;
  };
  // No year on the receipt ("31 Dec, 10:14 AM"): the latest such day that is not in the future.
  const recent = function (m, d) { const y = new Date().getFullYear(); return valid(y, m, d) || valid(y - 1, m, d); };
  const patterns = [
    [/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.,]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s\-\/.,']*(\d{4}|\d{2})\b/i, function (m) { return valid(Number(m[3]), EPF_MONTHS_[m[2].toLowerCase()], Number(m[1])); }],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i, function (m) { return valid(Number(m[3]), EPF_MONTHS_[m[1].toLowerCase()], Number(m[2])); }],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, function (m) { return valid(Number(m[1]), Number(m[2]) - 1, Number(m[3])); }],
    [/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/, function (m) { return valid(Number(m[3]), Number(m[2]) - 1, Number(m[1])); }],
    [/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b(?![\s\-\/.,']*\d{4})/i, function (m) { return recent(EPF_MONTHS_[m[2].toLowerCase()], Number(m[1])); }],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!,?\s+\d{4})/i, function (m) { return recent(EPF_MONTHS_[m[1].toLowerCase()], Number(m[2])); }]
  ];
  for (let i = 0; i < patterns.length; i++) {
    const regex = new RegExp(patterns[i][0].source, 'gi');
    let match;
    while ((match = regex.exec(text))) {
      const date = patterns[i][1](match);
      if (date) return date;
    }
  }
  return null;
}

// Every amount on the receipt that can be the money paid, line by line. sign: it
// has a ₹ sign or stands after "Amount" / "Paid"; alone: nothing else is on its
// line. Left out: a time ("PAID IN 1.55s", CRED), cashback and offers, wallet and
// account balances, coins, charges, account numbers.
const EPF_NOT_PAID_ = /cash\s?back|reward|\bearn|\bwon\b|\bwin\b|coins?\b|\bpoints?\b|voucher|coupon|\boffers?\b|discount|\bsaved?\b|\bup\s?to\b|\bflat\b|balance|\bbal\b|wallet|\blimit\b|charges?\b|commission|\bgst\b|\btax\b/i;
function epfReceiptAmounts_(text) {
  const list = [], number = '([0-9]{1,3}(?:,[0-9]{2,3})+(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)(?![0-9]|[.,][0-9]|\\s*(?:s|secs?|seconds?|ms|mins?|minutes?|hrs?|hours?|days?|x|%|am|pm)\\b|\\s*%)';
  const lines = String(text || '').split(/\r?\n|[.;|]\s+(?=[A-Za-z])/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  lines.forEach(function (line, i) {
    const above = lines[i - 1] || '';
    // A label on its own line above ("Available balance", "Paid in") speaks for the number below it.
    if (EPF_NOT_PAID_.test(line) || (!/\d/.test(above) && above.split(' ').length <= 4 && EPF_NOT_PAID_.test(above)) || /\bpaid in\W*$/i.test(above)) return;
    const add = function (raw, at, sign, alone) {
      const n = Number(raw.replace(/,/g, ''));
      if (n > 0 && n < 10000000 && !/\bpaid in\W*$/i.test(line.slice(0, at))) list.push({ n: n, raw: raw, sign: sign, alone: alone });
    };
    const only = line.match(new RegExp('^(?:([A-Za-z]|[^0-9A-Za-z]{1,3})|(rs\\.?|inr|rupees)\\s?:?)?\\s*' + number + '\\s*(?:\\/-|only)?[^0-9A-Za-z]{0,3}$', 'i'));
    if (only) { add(only[3], 0, !!only[2] || /₹/.test(only[1] || ''), true); return; }
    let match, found = false;
    const symbol = new RegExp('(?:₹|\\b(?:rs\\.?|inr|rupees))\\s*:?\\s*' + number, 'gi');
    while ((match = symbol.exec(line))) { found = true; add(match[1], match.index, true, false); }
    if (found) return;
    const labelled = new RegExp('(?:amount|paid|total|debited|credited)([^0-9]{0,20})' + number, 'gi');
    while ((match = labelled.exec(line))) {
      if (!/a\/c|account|\bac\b|x{2,}|\*|ending|upi|\bref|\bon\b|\bat\b|date/i.test(match[1]) && (match[2].length >= 2)) add(match[2], match.index + match[0].length - match[2].length, true, false);
    }
  });
  return list;
}

// amount: what the receipt shows as paid; expected (the amount the member chose)
// is looked for first. seen: an amount that is not certain, for the member to check.
function epfReceiptAmount_(text, expected) {
  const list = epfReceiptAmounts_(text), want = Number(expected) || 0;
  const distinct = function (items) { return items.map(function (x) { return x.n; }).filter(function (n, i, all) { return all.indexOf(n) === i; }); };
  // The ₹ sign taken for a digit: 210,000 is ₹10,000, as 2,10,000 would be written here; 7525 for ₹525 says nothing.
  const swallowed = function (x) { return want && x.raw.replace(/[,.]/g, '').slice(1) === String(want).replace('.', ''); };
  if (want && list.some(function (x) { return (x.sign || x.alone) && Math.abs(x.n - want) < 0.005; })) return { amount: want, seen: null };
  if (want && list.some(function (x) { return x.alone && /^\d{3},\d{3}(?:\.\d+)?$/.test(x.raw) && swallowed(x); })) return { amount: want, seen: null };
  const signed = list.filter(function (x) { return x.sign; }), top = distinct(signed.filter(function (x) { return x.alone; })), all = distinct(signed);
  if (top.length === 1) return { amount: top[0], seen: null };
  if (!top.length && all.length === 1) return { amount: all[0], seen: null };
  if (all.length) return { amount: null, seen: top[0] || all[0] };
  const bare = distinct(list.filter(function (x) { return !swallowed(x); }));
  return { amount: null, seen: bare.length === 1 ? bare[0] : null };
}

function epfReceiptReference_(text) {
  const labels = [
    /\butr(?:\s*(?:no|number))?\.?\s*[:#\-]?\s*([A-Z0-9]{10,30})/i,
    /\bupi\s*ref(?:erence)?(?:\s*(?:no|number|id))?\.?\s*[:#\-]?\s*([0-9]{10,16})/i,
    /\bupi\s*transaction\s*id\s*[:#\-]?\s*([0-9]{10,16})/i,
    /\b(?:rrn|bank\s*ref(?:erence)?)(?:\s*(?:no|number))?\.?\s*[:#\-]?\s*([A-Z0-9]{10,30})/i,
    /\bref(?:erence)?\s*(?:no|number|id)\.?\s*[:#\-]?\s*([A-Z0-9]{8,30})/i,
    /\b(?:transaction|txn)\s*(?:id|no|number|reference)\.?\s*[:#\-]?\s*([A-Z0-9]{8,35})/i
  ];
  for (let i = 0; i < labels.length; i++) {
    const match = text.match(labels[i]);
    if (match && /\d/.test(match[1])) return match[1].toUpperCase();
  }
  const twelve = text.match(/(?:^|[^0-9])([0-9]{12})(?![0-9])/);
  return twelve ? twelve[1] : '';
}

// expected = the amount the member chose to pay, when it is known: an amount
// without a readable ₹ sign counts as read only when it is that amount. Any
// other one comes back as amountSeen, for the member to check.
function epfParsePaymentReceipt_(rawText, expected) {
  const text = String(rawText || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
  const lower = text.toLowerCase();
  const date = epfReceiptDate_(text);
  const money = epfReceiptAmount_(text, expected);
  let mode = '';
  if (/\bneft\b|\bimps\b/.test(lower)) mode = 'NEFT / IMPS';
  else if (/\brtgs\b/.test(lower)) mode = 'Bank transfer';
  else if (/\bupi\b|google pay|gpay|phonepe|paytm|bhim|\bcred\b/.test(lower)) mode = 'UPI';
  let warning = '';
  if (/\b(failed|failure|declined|unsuccessful|reversed|refunded)\b/.test(lower)) warning = 'The receipt appears to show a failed or reversed payment.';
  else if (/\b(pending|processing(?!\s*fee)|in progress)\b/.test(lower)) warning = 'The receipt appears to show a pending payment.';
  return {
    amount: money.amount,
    amountSeen: money.seen,
    date: date ? Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '',
    reference: epfReceiptReference_(text),
    mode: mode,
    warning: warning
  };
}

function epfPayeeCheck_(text) {
  if (!text) return 'UNKNOWN';
  const lower = String(text).toLowerCase();
  const upi = epfSafeCall_(function () { const s = epfSettingRecord_(['PAYMENT_UPI_ID', 'SOCIETY_UPI_ID', 'UPI_ID', 'SOCIETY UPI ID']); return s ? String(s.value || '').trim().toLowerCase() : ''; }, '');
  const payee = epfSafeCall_(function () { const s = epfSettingRecord_(['PAYMENT_PAYEE_NAME', 'SOCIETY_UPI_PAYEE_NAME']); return s ? String(s.value || '').trim().toLowerCase() : ''; }, '');
  if (upi && lower.indexOf(upi) >= 0) return 'MATCHED';
  // The reader may take the @ of the UPI ID for a letter or leave it out.
  const id = upi.split('@');
  if (id.length === 2 && id[0].length >= 6 && lower.replace(/[^a-z0-9]/g, '').search(new RegExp(id[0].replace(/[^a-z0-9]/g, '') + '[a-z0-9]?' + id[1].replace(/[^a-z0-9]/g, ''))) >= 0) return 'MATCHED';
  // The Society's bank name as UPI apps cut it short ("Employees Provident Fund Sta...").
  if (/\bemployees\W{0,3}provident\s+fund\s+sta/.test(lower)) return 'MATCHED';
  if (/\bepf\b/.test(lower) && /\bemploye|\bco[\s-]?op|\bcredit soc/.test(lower)) return 'MATCHED'; // bank apps cut the long name short
  // The account number decides, whatever name the member saved for it (owner, 31-12-2026).
  const seen = epfReceiptAccount_(text);
  if (seen === 'SOCIETY') return 'MATCHED';
  const words = (payee || 'epf employees co-operative credit society').split(/[^a-z]+/).filter(function (w) { return w.length >= 4; });
  const hits = words.filter(function (w) { return lower.indexOf(w) >= 0; }).length;
  if (words.length && hits >= Math.min(2, words.length)) return 'MATCHED';
  if (seen === 'OTHER') return 'NOT_FOUND';
  // A bank transfer shows the name the sender saved (a nickname), or only the app. That
  // does not show another receiver: it is taken, and the bank statement decides.
  const name = epfReceiptName_(text, 'PAYEE');
  if (!name) return 'UNKNOWN';
  if (/\bbill(?:er)?\b|\brecharge\b/.test(lower)) return 'NOT_FOUND';
  if (seen || /\b(?:epfs?|society|sangha|sahakari)\b/i.test(name) || /\b(?:imps|neft|rtgs|yono|beneficiary|nick\s?name|net\s?banking|internet banking|fund transfer)\b/.test(lower)) return 'UNKNOWN';
  return 'NOT_FOUND';
}

// The Society's bank account number: Settings PAYMENT_BANK_ACCOUNT_NUMBER, else the one
// entered for the payment vouchers.
function epfSocietyAccountDigits_() {
  const own = epfSafeCall_(function () { const s = epfSettingRecord_(['PAYMENT_BANK_ACCOUNT_NUMBER']); return s ? String(s.value || '').replace(/\D/g, '') : ''; }, '');
  const digits = own || epfSafeCall_(function () { return epfVchBank_('PNB').account.replace(/\D/g, ''); }, '');
  return /^\d{9,18}$/.test(digits) ? digits : '';
}

// Whose account the receipt shows as the receiver: SOCIETY, OTHER, UNCLEAR (an account is
// shown but not whose) or '' (none). Receipts show the last digits only: "XXXX4321",
// "A/c no. ...4321", "ending 4321". The payer's own account is left out.
function epfReceiptAccount_(text) {
  const society = epfSocietyAccountDigits_(), lines = String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  const side = function (words) {
    const last = function (re) { let at = -1, m; while ((m = re.exec(words))) at = m.index; return at; };
    const to = last(/\b(?:to|beneficiary|credited|payee|receiver|recipient|receiving)\b/gi), from = last(/\b(?:from|debited|debit|sender|remitter|payer|paid by|your|source)\b/gi);
    return to < 0 && from < 0 ? '' : to > from ? 'TO' : 'FROM';
  };
  let out = '';
  lines.forEach(function (line, i) {
    const re = /(?:(?:[x*•×.…#]\s?){2,}[\s-]*|\bending\s*(?:with|in|no\.?)?\s*:?\s*|\b(?:a\/?c|acct?|account)\b\.?\s*(?:no|number|num)?\.?\s*[:#-]?\s*(?:[x*•×.…#]\s*)*)(\d[\d ]{2,22}\d)(?!\d)/gi;
    let m;
    while ((m = re.exec(line))) {
      const digits = m[1].replace(/\s/g, '');
      if (digits.length < 4 || digits.length > 18) continue;
      const next = line.slice(m.index + m[0].length).match(/^\W{0,3}(?:is |has been |was )?(credited|debited(?! from))\b/i);
      let whose = next ? side(next[1]) : side(line.slice(0, m.index + m[0].length - m[1].length)) || side(line.slice(m.index + m[0].length));
      for (let k = i - 1; !whose && k >= 0 && k >= i - 3; k--) whose = side(lines[k]);
      const same = !!society && (digits.length >= society.length ? digits === society : society.slice(-digits.length) === digits);
      if (same && whose !== 'FROM') { out = 'SOCIETY'; return; }
      if (out === 'SOCIETY') return;
      if (whose === 'TO') out = society && !same ? 'OTHER' : out || 'UNCLEAR';
      else if (!out && (!whose || same)) out = 'UNCLEAR';
    }
  });
  if (out !== 'SOCIETY' && society && lines.some(function (l) { return l.replace(/[\s-]/g, '').indexOf(society) >= 0; })) return 'SOCIETY';
  return out;
}

function epfPaymentReferenceUsed_(reference, excludePi) {
  const ref = String(reference || '').trim().toUpperCase();
  if (ref.length < 8) return null;
  const rows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records; }, []);
  const hit = rows.find(function (row) {
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
    return [].concat(excludePi || []).indexOf(id) < 0 && String(epfReadCell_(row, 'UPI Transaction ID / UTR') || '').trim().toUpperCase() === ref &&
      epfPayCounts_(epfReadCell_(row, 'Verification Status'));
  });
  return hit ? { pi: String(epfReadCell_(hit, 'Intimation ID') || ''), status: String(epfReadCell_(hit, 'Verification Status') || '') } : null;
}

/* ---------- What the member can pay for, based on what is due ---------- */

function epfSmartPaymentOptions_(memberId, paymentDateInput) {
  const numbers = epfMemberAccountNumbers_(memberId);
  const paymentDate = epfParseLoanDate_(paymentDateInput || new Date()) || epfParseLoanDate_(new Date());
  const shares = epfSafeCall_(function () { return epfShareBalance_(memberId); }, { shares: 0 });
  const applications = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records; }, []);
  const allocations = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records; }, []);
  const intimations = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records; }, []);
  const pendingFeeFor = function (applicationId) {
    return allocations.some(function (row) {
      if (String(epfReadCell_(row, 'Loan Application ID') || '').trim() !== applicationId || epfNormalize_(epfReadCell_(row, 'Payment Category')) !== 'loanprocessingfee') return false;
      const pi = intimations.find(function (item) { return String(epfReadCell_(item, 'Intimation ID')).trim() === String(epfReadCell_(row, 'Intimation ID')).trim(); });
      return pi && epfNormalize_(epfReadCell_(pi, 'Verification Status')) === 'pending';
    });
  };
  const fees = applications.filter(function (app) {
    return epfMemberIdMatches_(epfReadCell_(app, 'Member ID'), memberId) && !epfIsFestivalLoan_(app) &&
      epfNormalize_(epfReadCell_(app, 'Application Status')) === 'sanctionedpendingprocessingfee';
  }).map(function (app) {
    const id = String(epfReadCell_(app, 'Application ID') || '').trim();
    const sanctioned = Number(epfReadCell_(app, 'Sanctioned Amount')) || 0;
    const deadline = epfSafeCall_(function () { return epfLoanProcessingFeeDeadline_(app); }, null);
    return { applicationId: id, loanType: String(epfReadCell_(app, 'Loan Type') || 'Loan'),
      sanctioned: sanctioned,
      amount: Number(epfReadCell_(app, 'Processing Fee Due')) || Math.ceil(sanctioned / 100000) * 100,
      deadline: deadline ? epfToClientValue_(deadline) : '', alreadySubmitted: pendingFeeFor(id) };
  }).concat(epfEzFeeOptions_(memberId));
  const loans = epfGetMemberLoans_(memberId).map(function (loan) {
    const ref = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    const due = epfSafeCall_(function () { return epfLoanDueSnapshot_(memberId, loan, paymentDate); }, null);
    const months = due && Array.isArray(due.emiPenaltyMonths) ? due.emiPenaltyMonths : [];
    const linkedApp = applications.find(function (app) { return String(epfReadCell_(app, 'Application ID')).trim() === String(epfReadCell_(loan, 'Application ID') || '').trim(); });
    // Bulk repayment loan (BulkRepayment.js): interest worked out to the payment date.
    const bulk = typeof epfLoanIsBulk_ === 'function' && epfLoanIsBulk_(loan);
    const quote = bulk ? epfSafeCall_(function () { return epfBulkRepaymentQuote_(memberId, loan, paymentDate); }, null) : null;
    if (bulk) return {
      ref: ref, label: String(epfReadCell_(loan, 'Loan Type') || 'Loan'), festival: false, bulk: true, quote: quote,
      emi: 0, payoff: quote ? quote.payoff : (due ? (due.payableWithoutPenalty != null ? due.payableWithoutPenalty : due.totalDue) : epfLoanOutstandingAmount_(loan)),
      penaltyPending: due ? Number(due.penalty) || 0 : 0, principal: quote ? quote.principal : (due ? due.principal : 0), interest: quote ? quote.interestTotal : (due ? due.interest : 0), dueNow: 0,
      interestParts: epfPayInterestParts_(memberId, loan, due, quote ? quote.interestTotal : null), ecs: false, months: [], memberId: memberId, paymentDate: epfBulkFmt_(paymentDate)
    };
    return {
      ref: ref, label: String(epfReadCell_(loan, 'Loan Type') || 'Loan'), festival: epfIsFestivalLoan_(loan),
      emi: Number(epfReadCell_(loan, 'EMI Amount')) || (due ? due.emi : 0) || 0,
      payoff: due ? (due.payableWithoutPenalty != null ? due.payableWithoutPenalty : due.totalDue) : epfLoanOutstandingAmount_(loan),
      penaltyPending: due ? Number(due.penalty) || 0 : 0,
      // LatePenalty.js: payable only after the Society decided a waiver request.
      penaltyPayable: due && due.penaltyWaiver ? Number(due.penaltyWaiver.payable) || 0 : 0,
      penaltyState: due && due.penaltyWaiver ? due.penaltyWaiver.state : 'NONE',
      penaltyText: due && due.penaltyWaiver ? due.penaltyWaiver.text : '',
      principal: due ? due.principal : 0,
      interest: due ? due.interest : 0,
      interestParts: epfPayInterestParts_(memberId, loan, due, null),
      dueNow: Math.round(months.reduce(function (sum, item) { const d = epfParseLoanDate_(item.dueDate); return sum + (d && d.getTime() <= paymentDate.getTime() ? Number(item.unpaidAmount) || 0 : 0); }, 0) * 100) / 100,
      ecs: !!linkedApp && epfNormalize_(epfReadCell_(linkedApp, 'Member Repayment Mode')) === 'ecsautodebit',
      months: months.map(function (item) {
        const dueDate = epfParseLoanDate_(item.dueDate);
        return { monthKey: item.monthKey, month: item.month, dueDate: item.dueDate, amount: Number(item.unpaidAmount) || 0,
          penalty: Number(item.pendingPenalty) || 0, isDue: !!dueDate && dueDate.getTime() <= paymentDate.getTime() };
      })
    };
  });
  return {
    span: numbers.span, plan: numbers.plan,
    shares: { current: shares.shares || 0, price: EPF_SHARE_PRICE_, step: EPF_SHARE_STEP_, stepAmount: EPF_SHARE_PRICE_ * EPF_SHARE_STEP_ },
    fees: fees, loans: loans
  };
}

// Decides how a loan payment is recorded, so the member never picks EMI
// months or payment categories by hand.
// Owner, 22-12-2026: whether money short of a whole EMI counts towards that
// month (true) or is a part payment of the loan with no month (false).
const EPF_EMI_SHORT_TO_MONTH_ = false;

function epfPlanLoanPayment_(loan, amount) {
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) throw new Error('Enter the amount paid towards the loan.');
  if (loan.festival) return { paymentType: 'Advance EMI', emiMonths: [], text: 'Festival Advance repayment of ₹' + amt.toLocaleString('en-IN') + '.' };
  if (loan.bulk) {
    // Interest to the payment date first (legacy interest balance, then the
    // interest since the last interest date), the rest reduces the principal.
    const q = loan.quote;
    if (!q) throw new Error('The interest on ' + loan.ref + ' to ' + (loan.paymentDate || 'the payment date') + ' could not be worked out. Check the payment date: it cannot be before the last payment recorded on this loan.');
    const loanRow = epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(loan.memberId), loan.memberId, loan.ref);
    const sq = epfBulkRepaymentQuote_(loan.memberId, loanRow, q.iso, amt);
    if (sq.split.over > 0.5) throw new Error('₹' + amt.toLocaleString('en-IN') + ' is more than the ₹' + sq.payoff.toLocaleString('en-IN') + ' that closes ' + loan.ref + ' on ' + sq.date + '. Put ₹' + sq.payoff.toLocaleString('en-IN') + ' to the loan and choose where the rest goes.');
    return { paymentType: sq.closes ? 'Foreclosure of Loan Account' : 'Part Payment of Loan', emiMonths: [], text: sq.text, bulk: sq };
  }
  if (loan.payoff > 0 && amt >= loan.payoff - 1) return { paymentType: 'Foreclosure of Loan Account', emiMonths: [], text: 'Full closure of this loan (principal and interest payable now: ₹' + Math.round(loan.payoff).toLocaleString('en-IN') + ')' + (loan.penaltyPending > 0.5 ? '. Late penalty of ₹' + Math.round(loan.penaltyPending).toLocaleString('en-IN') + ' is not included; the Society decides it separately.' : '.') };
  if (loan.ecs) return { paymentType: 'Part Payment of Loan', emiMonths: [], text: 'Your EMIs are collected by ECS, so this is recorded as an extra payment towards the loan balance.' };
  // Owner's rule (22-12-2026): interest to the receipt date first, the rest
  // to principal (epfLoanPaymentAllocation_). The receipt pays whole EMIs:
  // the oldest unpaid month that is due first; when none is due, the current
  // month (then the next) as advance EMI. Money that does not make up a
  // regular EMI is a part payment of the loan (reduces the principal, no
  // month) – unless EPF_EMI_SHORT_TO_MONTH_ is on, when it counts towards the
  // next month, which then stays due only for the shortfall.
  // Late penalty for those months stays due (the Society decides it).
  const covered = [];
  let left = amt, partial = null;
  const schedule = loan.months.filter(function (m) { return m.amount > 0.005; });
  for (let i = 0; i < schedule.length; i++) {
    const need = schedule[i].amount;
    if (left + 0.5 >= need) { covered.push(schedule[i]); left = Math.max(0, Math.round((left - need) * 100) / 100); continue; }
    if (left > 0.5 && EPF_EMI_SHORT_TO_MONTH_) { partial = { m: schedule[i], paid: left }; left = 0; }
    break;
  }
  const used = covered.concat(partial ? [partial.m] : []);
  if (!used.length) return { paymentType: 'Part Payment of Loan', emiMonths: [], text: schedule.length ? 'Part payment of the loan: ₹' + amt.toLocaleString('en-IN') + ' does not make up the EMI of ₹' + Math.round(schedule[0].amount).toLocaleString('en-IN') + ' for ' + schedule[0].month + '. Interest to the payment date is taken first, the rest reduces the principal; ' + schedule[0].month + ' EMI stays to be paid.' : 'Recorded as a part payment towards the loan (no EMI month is open on this loan).' };
  const paymentType = used.some(function (m) { return !m.isDue; }) ? 'Advance EMI' : 'Loan EMI';
  const rs = function (n) { return '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN'); };
  const penalty = Math.round(used.reduce(function (s, m) { return s + (m.penalty || 0); }, 0) * 100) / 100;
  // Owner's rule (20-12-2026): the late penalty is never taken from the
  // payment. It stays pending until the Society decides (collect or waive).
  let text = covered.length ? 'EMI for ' + covered.map(function (m) { return m.month + (m.isDue ? '' : ' (in advance)'); }).join(', ') + '.' : '';
  if (partial) text += (text ? ' ' : '') + rs(partial.paid) + ' towards the ' + partial.m.month + ' EMI' + (partial.m.isDue ? '' : ' (in advance)') + '; ' + rs(partial.m.amount - partial.paid) + ' of it is still to pay.';
  if (penalty > 0.5) text += ' Late penalty of ' + rs(penalty) + ' for these months is not taken from this payment; it stays pending until the Society decides (collect or waive).';
  if (left > 0.5) text += ' ' + rs(left) + ' more does not make up a regular EMI: it is a part payment of the loan (reduces the principal, no EMI month).';
  return { paymentType: paymentType, emiMonths: used.map(function (m) { return m.monthKey; }), leftover: left, partialMonth: partial ? partial.m.monthKey : '', text: text };
}

function epfSmartPaymentPart_(options, part, label) {
  const purpose = String(part && part.purpose || '').toUpperCase();
  let amount = Math.round(Number(part && part.amount) * 100) / 100;
  if (purpose === 'OFFICE') return { purpose: purpose, amount: amount, text: '₹' + amount.toLocaleString('en-IN') + ' left for the Society office to apply.', note: true };
  if (purpose === 'FEE' && !(amount > 0)) {
    const onlyFee = options.fees.find(function (f) { return f.applicationId === String(part.applicationId || ''); }) || (options.fees.length === 1 ? options.fees[0] : null);
    if (onlyFee) amount = onlyFee.amount;
  }
  if (!(amount > 0)) throw new Error('Enter the amount for ' + label + '.');
  if (purpose === 'SHARES') {
    // ₹525 a group with the share fee; ₹500 a group without it (the fee stays
    // due); less than ₹525 is a part payment kept until the rest is paid.
    const kept = Number(options.shares.kept) || 0, group = EPF_SHARE_PRICE_ * EPF_SHARE_STEP_, noFee = 100 * EPF_SHARE_STEP_;
    const into = ' into ' + (options.span || 'your share account') + '.', rs = function (n) { return '₹' + n.toLocaleString('en-IN'); };
    const whole = function (total, unit) { const n = Math.round(total / unit); return n > 0 && Math.abs(n * unit - total) < 0.01 ? n * EPF_SHARE_STEP_ : 0; };
    const base = { purpose: purpose, amount: amount, paymentType: 'Share Contribution', account: options.span };
    const rest = options.shares.anyAmount ? options.shares.rest : null;
    if (rest && Math.abs(amount - rest.still) < 0.005) return Object.assign(base, { numberOfShares: rest.shares, mode: 'KEPT', text: rest.shares + ' shares: ' + rs(amount) + ' paid now (' + epfShareRestText_(rest) + ') + ' + rs(rest.held) + ' kept from your earlier part payment' + into });
    let shares = whole(amount, group);
    if (shares) return Object.assign(base, { numberOfShares: shares, mode: '', text: shares + ' shares (' + rs(shares * 100) + ' share value + ' + rs(shares * 5) + ' share fee)' + into });
    // The other ways are for the member's own payment screens (epfPayOptions_) only.
    if (!options.shares.anyAmount) throw new Error('Shares are bought in groups of 5 at ₹105 each (₹525, ₹1,050, ₹1,575 …). ₹' + amount.toLocaleString('en-IN') + ' does not match a whole group.');
    shares = kept > 0.005 && amount < group ? whole(Math.round((amount + kept) * 100) / 100, group) : 0;
    if (shares) return Object.assign(base, { numberOfShares: shares, mode: 'KEPT', text: shares + ' shares: ' + rs(amount) + ' paid now + ' + rs(kept) + ' kept from your earlier part payment' + into });
    shares = whole(amount, noFee);
    if (shares) return Object.assign(base, { numberOfShares: shares, mode: 'NOFEE', feeDue: shares * 5, text: shares + ' shares (' + rs(shares * 100) + ' share value)' + into + ' Share fee of ' + rs(shares * 5) + ' is not paid and stays payable.' });
    if (amount + kept < group - 0.005) return Object.assign(base, { numberOfShares: 0, mode: 'PART', still: Math.round((group - amount - kept) * 100) / 100,
      text: rs(amount) + ' kept towards 5 shares. ' + rs(Math.round((group - amount - kept) * 100) / 100) + ' still to pay; the shares are added when it is paid.' });
    throw new Error('Shares are bought in groups of 5 at ₹105 each (₹525, ₹1,050, ₹1,575 …). ₹' + amount.toLocaleString('en-IN') + ' does not match a whole group.');
  }
  if (purpose === 'SHAREFEE') {
    const due = Number(options.shares.feeDue) || 0;
    if (!(due > 0.005)) throw new Error('No share fee is due from you.');
    if (amount > due + 0.005) throw new Error('The share fee due is ₹' + due.toLocaleString('en-IN') + '.');
    return { purpose: purpose, amount: amount, paymentType: 'Share Fee Due', account: options.span,
      text: 'Share fee of ₹' + amount.toLocaleString('en-IN') + ' for shares paid earlier.' + (due - amount > 0.005 ? ' ₹' + (Math.round((due - amount) * 100) / 100).toLocaleString('en-IN') + ' still to pay.' : '') };
  }
  if (purpose === 'FEE') {
    const fee = options.fees.find(function (f) { return f.applicationId === String(part.applicationId || '') ; }) || (options.fees.length === 1 ? options.fees[0] : null);
    if (!fee) throw new Error('Choose which loan the processing fee is for.');
    if (fee.alreadySubmitted) throw new Error('A processing-fee payment for this loan is already waiting for Society verification.');
    if (Math.abs(fee.amount - amount) > 0.01) throw new Error('The processing fee for this loan is ₹' + fee.amount.toLocaleString('en-IN') + '.');
    return { purpose: purpose, amount: amount, paymentType: 'Loan Processing Fee', applicationId: fee.applicationId, account: options.plan,
      text: 'Processing fee for ' + fee.loanType + ' (application ' + fee.applicationId + ').' };
  }
  if (purpose === 'PENALTY') {
    // Late penalty: a separate payment for the penalty alone, only after the
    // Society decided the member's waiver request (LatePenalty.js).
    const loan = options.loans.find(function (l) { return l.ref === String(part.loanRef || ''); }) || options.loans.find(function (l) { return l.penaltyPayable > 0.5; });
    if (!loan || !(loan.penaltyPayable > 0.5)) {
      const asked = options.loans.find(function (l) { return l.penaltyState === 'ASK' || l.penaltyState === 'WAITING'; });
      throw new Error(asked ? asked.penaltyText : 'No late penalty is to be paid now.');
    }
    if (amount > loan.penaltyPayable + 0.005) throw new Error('The late penalty to pay is ₹' + loan.penaltyPayable.toLocaleString('en-IN') + '.');
    return { purpose: purpose, amount: amount, paymentType: 'Part Payment of Loan', loanRef: loan.ref, allocationChoice: 'PENALTY_ONLY', account: options.plan,
      text: (options.plan || 'Loan account') + ' · late penalty only, ₹' + amount.toLocaleString('en-IN') + ' (a separate payment; nothing goes to interest or principal).' };
  }
  if (purpose === 'LOAN' || purpose === 'FESTIVAL') {
    if (!options.loans.length) throw new Error('No running loan was found in your PLAN account.');
    const loan = options.loans.find(function (l) { return l.ref === String(part.loanRef || ''); }) || (purpose === 'FESTIVAL' ? options.loans.find(function (l) { return l.festival; }) : options.loans[0]);
    if (!loan) throw new Error('No running Festival Advance was found.');
    const plan = epfPlanLoanPayment_(loan, amount);
    return { purpose: purpose, amount: amount, paymentType: plan.paymentType, loanRef: loan.ref, emiMonths: plan.emiMonths, account: options.plan,
      text: (options.plan || 'Loan account') + ' · ' + loan.label + ': ' + plan.text, leftover: plan.leftover || 0 };
  }
  throw new Error('Choose what this payment is for.');
}

function epfSmartPaymentPlan_(options, input) {
  const total = Math.round(Number(input.amount) * 100) / 100;
  if (!(total > 0)) throw new Error('Enter the amount you paid.');
  const parts = [epfSmartPaymentPart_(options, input.primary || {}, 'this payment')];
  const rest = Math.round((total - parts[0].amount) * 100) / 100;
  if (rest < -0.01) throw new Error('The amount for ' + String(input.primary && input.primary.purpose || 'the purpose').toLowerCase() + ' is more than the ₹' + total.toLocaleString('en-IN') + ' you paid.');
  if (rest > 0.01) {
    if (!input.secondary || !input.secondary.purpose) throw new Error('₹' + rest.toLocaleString('en-IN') + ' is left over. Choose where the rest of the payment should go.');
    const second = Object.assign({}, input.secondary, { amount: rest });
    if (String(second.purpose).toUpperCase() === String(parts[0].purpose)) throw new Error('Choose a different purpose for the remaining amount.');
    parts.push(epfSmartPaymentPart_(options, second, 'the remaining amount'));
  }
  return { total: total, parts: parts };
}

/* ---------------------------- Public calls ---------------------------- */

function epfSmartPaymentUpload(token, fileData) {
  try {
    const member = epfRequireMember_(token);
    // Stored and read in MemberPay.js; a receipt that is not a successful payment
    // to the Society comes back with refused = true and the reason.
    const r = epfPayRefuseAmount_(epfPayStoreReceipt_(member.memberId, fileData, 'LOGIN'), fileData.expected);
    if (!r.success) return r;
    if (!r.refused) {
      r.options = epfPayOptions_(member.memberId, r.read.date || new Date());
    }
    r.today = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
    return r;
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment receipt could not be uploaded.' };
  }
}

// No receipt picture: a payment number for details typed by the member. The
// same steps follow; nothing was read, so the note of the payment says so.
function epfSmartPaymentTyped(token) {
  try {
    const member = epfRequireMember_(token), pi = epfPayTypedDraft_(member.memberId, '');
    return { success: true, pi: pi, proofUrl: '', read: {}, payee: '', payeeName: '', payer: '', payerName: '', checks: [], similar: [], options: epfPayOptions_(member.memberId, new Date()),
      today: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be opened.' };
  }
}

// The member's open row for typed details, or a new one. proofUrl: a link to
// the receipt given by the member (sanction letter's fee page only).
function epfPayTypedDraft_(memberId, proofUrl) {
  if (proofUrl && !/^https:\/\/\S+$/i.test(proofUrl)) throw new Error('The payment proof link must start with https://');
  const lock = LockService.getScriptLock();
  try {
    const table = epfPaymentUploadsTable_(), open = table.records.find(function (r) {
      return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && String(epfReadCell_(r, 'Uploaded Through')) === EPF_PAY_TYPED_ && epfNormalize_(epfReadCell_(r, 'Status')) === 'draft';
    });
    if (open) {
      if (String(epfReadCell_(open, 'Proof URL') || '') !== proofUrl) epfSetRecordFields_(table, open, { 'Proof URL': proofUrl });
      return String(epfReadCell_(open, 'PI Number')).trim();
    }
    lock.waitLock(20000);
    const pi = epfNextPiNumber_();
    epfAppendRecord_(EPF_PAYMENT_UPLOADS_SHEET_, { 'PI Number': pi, 'Member ID': memberId, 'Uploaded At': new Date(), 'Proof URL': proofUrl, 'Status': 'DRAFT', 'Uploaded Through': EPF_PAY_TYPED_ });
    return pi;
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function epfSmartPaymentLoadDraft_(memberId, pi) {
  const table = epfPaymentUploadsTable_();
  const row = table.records.find(function (r) { return String(epfReadCell_(r, 'PI Number')).trim() === String(pi || '').trim() && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
  if (!row) throw new Error('This upload was not found. Upload the receipt again.');
  return { table: table, row: row };
}

function epfSmartPaymentPreview(token, input) {
  try {
    const member = epfRequireMember_(token);
    const data = input || {};
    const again = data.resendOf && String(data.resendOf) === String(data.pi);
    if (again) epfPayCorrectionRow_(member.memberId, data.resendOf); else epfSmartPaymentLoadDraft_(member.memberId, data.pi);
    const options = epfPayOptions_(member.memberId, data.paymentDate || new Date());
    const copies = epfPayCopies_(member.memberId, { amount: data.amount, date: data.paymentDate, reference: data.reference, sameAs: again ? '' : epfReadCell_(epfSmartPaymentLoadDraft_(member.memberId, data.pi).row, 'Same Receipt As'), skip: [data.pi, data.resendOf || ''] });
    return { success: true, plan: epfPayPlanFor_(options, data, copies), options: options, similar: copies };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be checked.' };
  }
}

function epfSmartPaymentSubmit(token, input) {
  try { return epfPaySubmit_(epfRequireMember_(token), input || {}, ''); }
  catch (error) { return { success: false, message: error && error.message || 'The payment could not be submitted.' }; }
}

function epfSmartPaymentRecent(token) {
  try {
    const member = epfRequireMember_(token);
    const intimations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), member.memberId);
    });
    const byPayment = epfPvAllocations_(), confirmed = epfAuditConfirmed_(), flags = epfFlagAudit_();
    const rows = intimations.map(function (row) {
      const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
      const mine = epfPnAllocations_(row, byPayment[id]);
      return {
        pi: id, date: epfToClientValue_(epfReadCell_(row, 'Payment Date')), sort: epfDateNumber_(epfReadCell_(row, 'Submitted Date') || epfReadCell_(row, 'Payment Date')),
        amount: Number(epfReadCell_(row, 'Total Amount')) || 0,
        purpose: mine.map(function (a) { return String(epfReadCell_(a, 'Payment Category') || '') + (mine.length > 1 ? ' ₹' + (Number(epfReadCell_(a, 'Component Amount')) || 0).toLocaleString('en-IN') : ''); }).filter(Boolean).join(' + ') || 'Payment',
        status: String(epfReadCell_(row, 'Verification Status') || 'PENDING').toUpperCase(),
        check: epfPvState_(row, byPayment[id]).state, found: epfNormalize_(epfReadCell_(row, 'Bank Check')) === 'found', final: epfPvFinal_(row, confirmed), flag: epfFlagPayment_(row, flags),
        remarks: /^VOID/i.test(String(epfReadCell_(row, 'Verification Status') || '')) ? '' : String(epfReadCell_(row, 'Verification Remarks') || '')
      };
    }).sort(function (a, b) { return b.sort - a.sort; }).slice(0, 12);
    rows.forEach(function (row) { delete row.sort; });
    return { success: true, rows: rows };
  } catch (error) {
    return { success: false, message: error && error.message || 'Your payments could not be loaded.' };
  }
}
