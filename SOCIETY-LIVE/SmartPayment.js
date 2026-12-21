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
const EPF_PAYMENT_UPLOAD_COLUMNS_ = ['PI Number', 'Member ID', 'Uploaded At', 'Proof URL', 'File Name', 'File Hash',
  'Read Amount', 'Read Date', 'Read Reference', 'Read Mode', 'Payee Check', 'Receipt Warning', 'Read Text',
  'Status', 'Submitted At', 'Purposes', 'Intimation ID'];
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

// PI-2612-0042: year and month, then a running number for that month.
// Call only while holding the script lock.
function epfNextPiNumber_() {
  const ym = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyMM');
  const props = PropertiesService.getScriptProperties();
  const key = 'EPF_PI_SEQ_' + ym;
  const next = (Number(props.getProperty(key)) || 0) + 1;
  props.setProperty(key, String(next));
  return 'PI-' + ym + '-' + ('000' + next).slice(-4);
}

function epfOcrProofFileText_(fileId) {
  let temporaryDocId = '';
  try {
    const file = DriveApp.getFileById(fileId);
    const converted = epfDriveFilesCreate_({ name: 'TEMP_PAYMENT_OCR_' + epfNewId_('OCR'), mimeType: 'application/vnd.google-apps.document' }, file.getBlob(), { ocrLanguage: 'en', fields: 'id' });
    temporaryDocId = String(converted && converted.id || '');
    if (!temporaryDocId) return '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return DocumentApp.openById(temporaryDocId).getBody().getText().trim(); }
      catch (readError) { if (attempt === 2) return ''; Utilities.sleep(500); }
    }
    return '';
  } catch (error) {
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
  const patterns = [
    [/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.,]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s\-\/.,']*(\d{4}|\d{2})\b/i, function (m) { return valid(Number(m[3]), EPF_MONTHS_[m[2].toLowerCase()], Number(m[1])); }],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i, function (m) { return valid(Number(m[3]), EPF_MONTHS_[m[1].toLowerCase()], Number(m[2])); }],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, function (m) { return valid(Number(m[1]), Number(m[2]) - 1, Number(m[3])); }],
    [/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/, function (m) { return valid(Number(m[3]), Number(m[2]) - 1, Number(m[1])); }]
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

function epfReceiptAmount_(text) {
  const toNumber = function (raw) { const n = Number(String(raw).replace(/,/g, '')); return isFinite(n) && n > 0 && n < 10000000 ? n : null; };
  const symbol = /(?:₹|rs\.?|inr|rupees)\s*:?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/gi;
  let match;
  while ((match = symbol.exec(text))) { const n = toNumber(match[1]); if (n) return n; }
  const labelled = /(?:amount|paid|total|debited|credited)[^0-9\n]{0,20}([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+\.[0-9]{2}|[0-9]{2,7})/gi;
  while ((match = labelled.exec(text))) { const n = toNumber(match[1]); if (n) return n; }
  return null;
}

function epfReceiptReference_(text) {
  const labels = [
    /\butr(?:\s*(?:no|number))?\.?\s*[:#\-]?\s*([A-Z0-9]{10,30})/i,
    /\bupi\s*ref(?:erence)?(?:\s*(?:no|number|id))?\.?\s*[:#\-]?\s*([0-9]{10,16})/i,
    /\bupi\s*transaction\s*id\s*[:#\-]?\s*([0-9]{10,16})/i,
    /\b(?:rrn|bank\s*ref(?:erence)?)(?:\s*(?:no|number))?\.?\s*[:#\-]?\s*([A-Z0-9]{10,30})/i,
    /\bref(?:erence)?\s*(?:no|number|id)\.?\s*[:#\-]?\s*([A-Z0-9]{8,30})/i,
    /\btransaction\s*(?:id|no|number|reference)\.?\s*[:#\-]?\s*([A-Z0-9]{8,35})/i
  ];
  for (let i = 0; i < labels.length; i++) {
    const match = text.match(labels[i]);
    if (match && /\d/.test(match[1])) return match[1].toUpperCase();
  }
  const twelve = text.match(/(?:^|[^0-9])([0-9]{12})(?![0-9])/);
  return twelve ? twelve[1] : '';
}

function epfParsePaymentReceipt_(rawText) {
  const text = String(rawText || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
  const lower = text.toLowerCase();
  const date = epfReceiptDate_(text);
  let mode = '';
  if (/\bneft\b|\bimps\b/.test(lower)) mode = 'NEFT / IMPS';
  else if (/\brtgs\b/.test(lower)) mode = 'Bank transfer';
  else if (/\bupi\b|google pay|gpay|phonepe|paytm|bhim/.test(lower)) mode = 'UPI';
  let warning = '';
  if (/\b(failed|failure|declined|unsuccessful|reversed|refunded)\b/.test(lower)) warning = 'The receipt appears to show a failed or reversed payment.';
  else if (/\b(pending|processing|in progress)\b/.test(lower)) warning = 'The receipt appears to show a pending payment.';
  return {
    amount: epfReceiptAmount_(text),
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
  const words = (payee || 'epf employees co-operative credit society').split(/[^a-z]+/).filter(function (w) { return w.length >= 4; });
  const hits = words.filter(function (w) { return lower.indexOf(w) >= 0; }).length;
  if (words.length && hits >= Math.min(2, words.length)) return 'MATCHED';
  return 'NOT_FOUND';
}

function epfPaymentReferenceUsed_(reference, excludePi) {
  const ref = String(reference || '').trim().toUpperCase();
  if (ref.length < 8) return null;
  const rows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records; }, []);
  const hit = rows.find(function (row) {
    const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
    return id !== excludePi && String(epfReadCell_(row, 'UPI Transaction ID / UTR') || '').trim().toUpperCase() === ref &&
      epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'rejected';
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
      amount: Number(epfReadCell_(app, 'Processing Fee Due')) || Math.ceil(sanctioned / 100000) * 100,
      deadline: deadline ? epfToClientValue_(deadline) : '', alreadySubmitted: pendingFeeFor(id) };
  });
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
      penaltyPending: due ? Number(due.penalty) || 0 : 0, principal: quote ? quote.principal : (due ? due.principal : 0),
      ecs: false, months: [], memberId: memberId, paymentDate: epfBulkFmt_(paymentDate)
    };
    return {
      ref: ref, label: String(epfReadCell_(loan, 'Loan Type') || 'Loan'), festival: epfIsFestivalLoan_(loan),
      emi: Number(epfReadCell_(loan, 'EMI Amount')) || (due ? due.emi : 0) || 0,
      payoff: due ? (due.payableWithoutPenalty != null ? due.payableWithoutPenalty : due.totalDue) : epfLoanOutstandingAmount_(loan),
      penaltyPending: due ? Number(due.penalty) || 0 : 0,
      principal: due ? due.principal : 0,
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
  // EMIs are counted by the EMI amount, oldest first. Late penalty for those
  // months stays due and is shown to the member; the office applies any
  // amount above whole EMIs.
  const covered = [];
  let left = amt;
  const due = loan.months.filter(function (m) { return m.isDue; });
  const upcoming = loan.months.filter(function (m) { return !m.isDue; });
  const take = function (list) {
    for (let i = 0; i < list.length; i++) {
      const need = list[i].amount;
      if (need <= 0 || left + 0.5 < need) break;
      covered.push(list[i]); left = Math.max(0, Math.round((left - need) * 100) / 100);
    }
  };
  take(due);
  let paymentType = 'Loan EMI';
  if (!covered.length && !due.length) { take(upcoming); paymentType = 'Advance EMI'; }
  if (!covered.length) return { paymentType: 'Part Payment of Loan', emiMonths: [], text: 'Recorded as a part payment towards the loan' + (due.length ? ' (it is less than one full EMI of ₹' + due[0].amount.toLocaleString('en-IN') + ').' : '.') };
  const names = covered.map(function (m) { return m.month; }).join(', ');
  const penalty = Math.round(covered.reduce(function (s, m) { return s + (m.penalty || 0); }, 0) * 100) / 100;
  // Owner's rule (20-12-2026): the late penalty is never taken from the
  // payment. It stays pending until the Society decides (collect or waive).
  let text = 'EMI for ' + names + '.';
  if (penalty > 0.5) text += ' Late penalty of ₹' + penalty.toLocaleString('en-IN') + ' for these months is not taken from this payment; it stays pending until the Society decides (collect or waive).';
  if (left > 0.5) text += ' ₹' + left.toLocaleString('en-IN') + ' more will be noted for the Society office to apply to the loan.';
  return { paymentType: paymentType, emiMonths: covered.map(function (m) { return m.monthKey; }), leftover: left, text: text };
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
    const shares = Math.round(amount / EPF_SHARE_PRICE_);
    if (Math.abs(shares * EPF_SHARE_PRICE_ - amount) > 0.01 || shares < EPF_SHARE_STEP_ || shares % EPF_SHARE_STEP_ !== 0) {
      throw new Error('Shares are bought in groups of 5 at ₹105 each (₹525, ₹1,050, ₹1,575 …). ₹' + amount.toLocaleString('en-IN') + ' does not match a whole group.');
    }
    return { purpose: purpose, amount: amount, paymentType: 'Share Contribution', numberOfShares: shares, account: options.span,
      text: shares + ' shares (₹' + (shares * 100).toLocaleString('en-IN') + ' share value + ₹' + (shares * 5).toLocaleString('en-IN') + ' share fee) into ' + (options.span || 'your share account') + '.' };
  }
  if (purpose === 'FEE') {
    const fee = options.fees.find(function (f) { return f.applicationId === String(part.applicationId || '') ; }) || (options.fees.length === 1 ? options.fees[0] : null);
    if (!fee) throw new Error('Choose which loan the processing fee is for.');
    if (fee.alreadySubmitted) throw new Error('A processing-fee payment for this loan is already waiting for Society verification.');
    if (Math.abs(fee.amount - amount) > 0.01) throw new Error('The processing fee for this loan is ₹' + fee.amount.toLocaleString('en-IN') + '.');
    return { purpose: purpose, amount: amount, paymentType: 'Loan Processing Fee', applicationId: fee.applicationId, account: options.plan,
      text: 'Processing fee for ' + fee.loanType + ' (application ' + fee.applicationId + ').' };
  }
  if (purpose === 'LOAN') {
    if (!options.loans.length) throw new Error('No running loan was found in your PLAN account.');
    const loan = options.loans.find(function (l) { return l.ref === String(part.loanRef || ''); }) || options.loans[0];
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
  const lock = LockService.getScriptLock();
  try {
    const member = epfRequireMember_(token);
    if (!fileData || typeof fileData !== 'object') throw new Error('Choose a payment screenshot, photo or PDF.');
    const match = String(fileData.dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('The selected file could not be read. Choose a JPG, PNG or PDF.');
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, Utilities.base64Decode(match[2])).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
    const table = epfPaymentUploadsTable_();
    const earlier = table.records.filter(function (row) { return String(epfReadCell_(row, 'File Hash') || '') === hash; });
    const sameDraft = earlier.find(function (row) { return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), member.memberId) && epfNormalize_(epfReadCell_(row, 'Status')) === 'draft'; });
    const submittedBefore = earlier.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Status')) === 'submitted'; });
    if (submittedBefore) {
      return { success: false, duplicate: true, message: 'This same receipt was already submitted as ' + epfReadCell_(submittedBefore, 'PI Number') + '. You do not need to upload it again. Check its status below.' };
    }
    let pi, proofUrl, readText;
    if (sameDraft) {
      pi = String(epfReadCell_(sameDraft, 'PI Number'));
      proofUrl = String(epfReadCell_(sameDraft, 'Proof URL') || '');
      readText = String(epfReadCell_(sameDraft, 'Read Text') || '');
    } else {
      proofUrl = epfSavePaymentProof_(fileData, member.memberId);
      const idMatch = proofUrl.match(/\/d\/([A-Za-z0-9_-]{10,})|[?&]id=([A-Za-z0-9_-]{10,})/);
      readText = idMatch ? epfOcrProofFileText_(idMatch[1] || idMatch[2]) : '';
      lock.waitLock(20000);
      pi = epfNextPiNumber_();
      lock.releaseLock();
    }
    const read = epfParsePaymentReceipt_(readText);
    const payee = epfPayeeCheck_(readText);
    if (!sameDraft) {
      epfAppendRecord_(EPF_PAYMENT_UPLOADS_SHEET_, {
        'PI Number': pi, 'Member ID': member.memberId, 'Uploaded At': new Date(), 'Proof URL': proofUrl,
        'File Name': String(fileData.name || '').slice(0, 120), 'File Hash': hash,
        'Read Amount': read.amount || '', 'Read Date': read.date, 'Read Reference': read.reference, 'Read Mode': read.mode,
        'Payee Check': payee, 'Receipt Warning': read.warning, 'Read Text': String(readText || '').slice(0, 4000), 'Status': 'DRAFT'
      });
    }
    const used = epfPaymentReferenceUsed_(read.reference, pi);
    const options = epfSmartPaymentOptions_(member.memberId, read.date || new Date());
    return {
      success: true, pi: pi, proofUrl: proofUrl, readOk: !!(read.amount || read.reference || read.date),
      read: read, payee: payee, referenceUsed: used, options: options,
      today: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd')
    };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment receipt could not be uploaded.' };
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
    epfSmartPaymentLoadDraft_(member.memberId, data.pi);
    const options = epfSmartPaymentOptions_(member.memberId, data.paymentDate || new Date());
    const plan = epfSmartPaymentPlan_(options, data);
    return { success: true, plan: plan, options: options };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be checked.' };
  }
}

function epfSmartPaymentSubmit(token, input) {
  const lock = LockService.getScriptLock();
  try {
    const member = epfRequireMember_(token);
    const data = input || {};
    lock.waitLock(30000);
    const draft = epfSmartPaymentLoadDraft_(member.memberId, data.pi);
    if (epfNormalize_(epfReadCell_(draft.row, 'Status')) !== 'draft') throw new Error('This payment was already submitted as ' + data.pi + '.');
    const paymentDate = String(data.paymentDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new Error('Enter the date of payment.');
    const reference = epfLimit_(data.reference, 60, 'Transaction reference');
    const mode = epfRequired_(data.paymentMode, 'Payment mode');
    if (!reference && epfNormalize_(mode) === 'cash') throw new Error('Enter the Society cash receipt number.');
    const used = epfPaymentReferenceUsed_(reference, data.pi);
    if (used && String(data.separatePayment) !== 'true') throw new Error('Reference ' + reference + ' is already recorded as ' + used.pi + '. If this is a different payment, tick “This is a separate payment”.');
    if (String(data.consent) !== 'true') throw new Error('Confirm that the details are correct and that the receipt may be stored for verification.');
    const options = epfSmartPaymentOptions_(member.memberId, paymentDate);
    const plan = epfSmartPaymentPlan_(options, data);
    const primary = plan.parts[0], secondary = plan.parts[1] || null;
    const read = {
      amount: epfReadCell_(draft.row, 'Read Amount'), date: epfToClientValue_(epfReadCell_(draft.row, 'Read Date')),
      reference: epfReadCell_(draft.row, 'Read Reference'), payee: epfReadCell_(draft.row, 'Payee Check'), warning: epfReadCell_(draft.row, 'Receipt Warning')
    };
    const noteParts = ['Uploaded receipt read as: ' + (read.amount ? '₹' + Number(read.amount).toLocaleString('en-IN') : 'amount not read') + ' · ' + (read.date || 'date not read') + ' · ' + (read.reference || 'reference not read') + ' · payee ' + String(read.payee || 'UNKNOWN').toLowerCase().replace('_', ' ')];
    if (read.warning) noteParts.push(String(read.warning));
    if (primary.purpose === 'OFFICE') throw new Error('Choose what the payment is for. Only the remaining amount can be left to the office.');
    if (primary.leftover > 0.5) noteParts.push('₹' + primary.leftover + ' beyond the EMIs listed; member asks the office to apply it to the loan.');
    if (secondary && secondary.purpose === 'OFFICE') noteParts.push('SPLIT REQUESTED: ₹' + secondary.amount.toLocaleString('en-IN') + ' of this payment was not assigned by the member; the office should decide. Use “Review and edit payment” to split it.');
    else if (secondary) noteParts.push('SPLIT REQUESTED: ₹' + secondary.amount.toLocaleString('en-IN') + ' of this payment is for ' + secondary.text + ' Use “Review and edit payment” to split it.');
    epfSetRecordFields_(draft.table, draft.row, { 'Status': 'SUBMITTING' });
    const payload = {
      paymentIntent: 'Already paid — submit payment details', paymentDate: paymentDate, amount: primary.amount,
      paymentMode: mode, reference: reference, proofUrl: String(epfReadCell_(draft.row, 'Proof URL') || ''),
      proofConsent: 'true', duplicateMatchAcknowledged: 'true',
      numberOfShares: primary.numberOfShares || '', loanApplicationId: primary.applicationId || '',
      loanAccountId: primary.loanRef || '', emiMonths: primary.emiMonths || []
    };
    lock.releaseLock();
    let result;
    try {
      result = epfSubmitPaymentIntimation_(member, payload, primary.paymentType, {
        intimationId: data.pi, totalAmount: plan.total, memberNote: noteParts.join(' | '),
        uploadReference: data.pi, accountNumber: primary.account || ''
      });
      if (!result || !result.success) throw new Error(result && result.message || 'The payment could not be recorded.');
    } catch (submitError) {
      epfSetRecordFields_(draft.table, draft.row, { 'Status': 'DRAFT' });
      throw submitError;
    }
    lock.waitLock(30000);
    const fresh = epfPaymentUploadsTable_();
    const row = fresh.records.find(function (r) { return String(epfReadCell_(r, 'PI Number')).trim() === String(data.pi).trim(); });
    if (row) epfSetRecordFields_(fresh, row, { 'Status': 'SUBMITTED', 'Submitted At': new Date(), 'Intimation ID': result.recordId || data.pi,
      'Purposes': plan.parts.map(function (p) { return p.purpose + ' ₹' + p.amount; }).join(' + ') });
    return { success: true, pi: result.recordId || data.pi, plan: plan, message: 'Payment ' + (result.recordId || data.pi) + ' is recorded. The Society will check it against the bank statement and send your receipt.' };
  } catch (error) {
    return { success: false, message: error && error.message || 'The payment could not be submitted.' };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function epfSmartPaymentRecent(token) {
  try {
    const member = epfRequireMember_(token);
    const intimations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), member.memberId);
    });
    const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records;
    const rows = intimations.map(function (row) {
      const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
      const allocation = allocations.find(function (a) { return String(epfReadCell_(a, 'Intimation ID')).trim() === id; }) || {};
      return {
        pi: id, date: epfToClientValue_(epfReadCell_(row, 'Payment Date')), sort: epfDateNumber_(epfReadCell_(row, 'Submitted Date') || epfReadCell_(row, 'Payment Date')),
        amount: Number(epfReadCell_(row, 'Total Amount')) || 0,
        purpose: String(epfReadCell_(allocation, 'Payment Category') || 'Payment'),
        status: String(epfReadCell_(row, 'Verification Status') || 'PENDING').toUpperCase(),
        remarks: String(epfReadCell_(row, 'Verification Remarks') || '')
      };
    }).sort(function (a, b) { return b.sort - a.sort; }).slice(0, 12);
    rows.forEach(function (row) { delete row.sort; });
    return { success: true, rows: rows };
  } catch (error) {
    return { success: false, message: error && error.message || 'Your payments could not be loaded.' };
  }
}
