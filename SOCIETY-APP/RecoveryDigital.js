/*
 * Recovery without paper (owner, 22-12-2026): notices, replies and consents of
 * a loan recovery case are approved, signed and recorded in the portal only.
 *
 *  - The follow-up officer PREPARES a notice; an administrator (never the same
 *    person) approves and signs it with a one-time code. The portal then makes
 *    the final PDF and sends it. Nothing leaves before that.
 *  - Every document goes out with its own secure link. The person opens it with
 *    a one-time code sent to the email on record, which records the opening,
 *    and can answer, agree or refuse there. Agreements need a second code.
 *  - Each document is kept with who, when, and its SHA-256 (electronic
 *    fingerprint) in the sheet "Recovery Digital Records".
 *
 * A one-time code is a portal sign-off. It is NOT an Aadhaar eSign or a
 * digital signature certificate (DSC); every signed PDF says so.
 */
const EPF_RD_SHEET = 'Recovery Digital Records';
const EPF_RD_AWAITING = 'AWAITING ADMINISTRATOR APPROVAL';
const EPF_RD_TYPES_ = {
  NOTICE: { title: 'Notice of overdue instalments', role: 'Member', days: 60 },
  SURETY_LETTER: { title: 'Letter to the surety', role: 'Surety', days: 60 },
  REPAYMENT_PLAN: { title: 'Repayment plan agreement', role: 'Member', days: 30, consent: true },
  EMPLOYER_CONSENT: { title: 'Employer’s written consent for salary deduction', role: 'Employer', days: 30, consent: true },
  SALARY_DEDUCTION: { title: 'Salary deduction agreement', role: 'Member', days: 30, consent: true }
};
const EPF_RD_NOT_ESIGN_ = 'Confirmed in the Society Portal with a one-time code. This is not an Aadhaar eSign or a digital signature certificate (DSC).';

function epfRdTable_() {
  return epfEnsureRecoverySheet_(EPF_RD_SHEET, ['Record ID', 'Case ID', 'Document Type', 'Document Title', 'Signer Role', 'Signer Name', 'Signer ID', 'Signer Email',
    'Document Text', 'Document SHA-256', 'PDF File URL', 'PDF SHA-256', 'Prepared By', 'Approved By', 'Status', 'Link Hash', 'Link Expires At', 'Sent At', 'Email Status',
    'First Opened At', 'Last Opened At', 'Decision', 'Reply', 'Decided At', 'Signing Reference', 'Signed PDF URL', 'Signed PDF SHA-256', 'Terms']);
}

function epfRdMoney_(v) { return '₹' + (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function epfRdDate_(v) { const d = v instanceof Date ? v : epfParseLoanDate_(v); return d ? Utilities.formatDate(d, EPF_RECOVERY_TZ, 'dd-MM-yyyy') : ''; }
function epfRdStamp_(v) { return Utilities.formatDate(v instanceof Date ? v : new Date(v), EPF_RECOVERY_TZ, 'dd-MM-yyyy HH:mm:ss') + ' IST'; }
function epfRdEmailOk_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim()); }
function epfRdMask_(email) { const p = String(email || '').split('@'); return p.length === 2 ? p[0].slice(0, 2) + '•••@' + p[1] : ''; }
function epfRdBytesHash_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

/* ---------- one-time codes ---------- */
// The code is bound to `bind` (what is being signed): if that changes, the code no longer fits.
function epfRdSendOtp_(scope, identity, bind, email, subject, purpose) {
  epfOtpCheckAttempts_(scope, identity);
  epfReserveOtpRequest_(scope, identity);
  const otp = epfNewOtpCode_(), salt = Utilities.getUuid();
  epfCache_().put('EPF_RD_OTP_' + epfHash_(scope + '|' + identity).slice(0, 40), JSON.stringify({ hash: epfHash_(otp + salt + bind), salt: salt }), 600);
  if (EPF_DRY_RUN_) EPF_DRY_RUN_.lastOtp = otp; // tests only: no email is sent in a dry run
  epfSendSocietyEmail_({ now: true, to: email, subject: subject, includePortalLink: false,
    body: 'Your one-time code is ' + otp + '. Use it to ' + purpose + '. It works for 10 minutes.\n\nDo not share this code with anyone. The Society never asks for it by phone. If you did not ask for it, ignore this email.' });
}

function epfRdUseOtp_(scope, identity, bind, entered) {
  epfOtpCheckAttempts_(scope, identity);
  const cache = epfCache_(), key = 'EPF_RD_OTP_' + epfHash_(scope + '|' + identity).slice(0, 40), saved = cache.get(key);
  if (!saved) throw new Error('The code has expired. Ask for a new code.');
  const d = JSON.parse(saved);
  if (epfHash_(String(entered || '').trim() + d.salt + bind) !== d.hash) {
    epfOtpFailed_(scope, identity);
    throw new Error('The code is not correct, or the document changed after the code was sent. Check it or ask for a new code.');
  }
  cache.remove(key);
  epfOtpSucceeded_(scope, identity);
}

/* ---------- PDF ---------- */
function epfRdPdf_(title, text, signLines, fileName) {
  if (EPF_DRY_RUN_) { // a dry run makes no Google Doc: stand-in file
    const content = title + '\n' + text + '\n' + signLines.join('\n');
    (EPF_DRY_RUN_.rdPdfs = EPF_DRY_RUN_.rdPdfs || []).push({ name: fileName, content: content });
    return { url: 'https://drive.google.com/file/d/DRYRUN-' + Utilities.getUuid() + '/view', blob: null, sha: epfHash_(content) };
  }
  const doc = epfDocumentCreate_(fileName), body = doc.getBody();
  body.clear(); body.setMarginTop(48).setMarginBottom(48).setMarginLeft(54).setMarginRight(54);
  const head = body.appendParagraph('THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED (R)'); head.setAlignment(DocumentApp.HorizontalAlignment.CENTER); head.editAsText().setBold(true).setFontSize(13);
  const place = body.appendParagraph(APP_CONFIG.SOCIETY_LOCATION || 'Navanagar, Hubballi – 580025'); place.setAlignment(DocumentApp.HorizontalAlignment.CENTER); place.editAsText().setBold(false).setFontSize(10);
  const h = body.appendParagraph(title); h.setAlignment(DocumentApp.HorizontalAlignment.CENTER); h.editAsText().setBold(true).setFontSize(12);
  String(text).split('\n').forEach(function (line) { const p = body.appendParagraph(line); p.setAlignment(DocumentApp.HorizontalAlignment.LEFT); p.editAsText().setBold(/^(Subject:|A\. )/.test(line)).setFontSize(11); });
  if (signLines.length) {
    const table = body.appendTable([[signLines.join('\n')]]); table.setBorderWidth(0.6);
    table.getCell(0, 0).editAsText().setBold(false).setFontSize(9);
  }
  doc.saveAndClose();
  const folders = epfDriveFoldersByName_('EPF Society Recovery Records'), folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Recovery Records');
  const source = DriveApp.getFileById(doc.getId());
  const pdf = folder.createFile(source.getAs(MimeType.PDF).setName(fileName + '.pdf'));
  source.setTrashed(true); // the PDF is the record; an editable copy must not stay
  const blob = pdf.getBlob();
  return { url: pdf.getUrl(), blob: blob, sha: epfRdBytesHash_(blob.getBytes()) };
}

/* ---------- people ---------- */
function epfRdAdminProfile_(admin) {
  const row = epfAdminRows_().records.find(function (r) { return String(epfReadCell_(r, 'User ID') || epfReadCell_(r, 'Email ID')).trim() === admin.userId; });
  const email = String(row && epfReadCell_(row, 'Email ID') || '').trim();
  if (!epfRdEmailOk_(email)) throw new Error('Your Users & Access row has no valid email, so a signing code cannot be sent.');
  return { userId: admin.userId, email: email, name: String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'User Name') || admin.userId).trim(),
    designation: String(epfReadCell_(row, 'Designation') || epfReadCell_(row, 'User Designation') || 'Society Administrator').trim() };
}

function epfRdNotSamePerson_(row, me) {
  const same = [[epfReadCell_(row, 'Notice Prepared By'), me.userId], [epfReadCell_(row, 'Assigned Officer User ID'), me.userId], [epfReadCell_(row, 'Assigned Officer Email'), me.email]]
    .some(function (p) { return p[0] && epfNormalize_(p[0]) === epfNormalize_(p[1]); });
  if (same) throw new Error('The person who prepared the notice cannot approve it. Another administrator must approve and sign.');
}

function epfRdLoan_(row) {
  const id = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
  return epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.find(function (r) { return String(epfReadCell_(r, 'Loan Account ID') || '').trim() === id; }) || null;
}

// A late charge is shown only once the Society decided the member's waiver request (LatePenalty.js).
function epfRdPenaltyDecided_(get) {
  if (typeof epfPenaltyWaiverState_ !== 'function') return true;
  const st = epfPenaltyWaiverState_(get('Member ID'), get('Loan Account ID'), Number(get('Ledger Penalty')) || 0, 0);
  return st.state === 'PAYABLE';
}
function epfRdPenaltyOn_() { return typeof epfLatePenaltyStart_ === 'function' && !!epfLatePenaltyStart_(); }

/* ---------- texts ---------- */
function epfRdNoticeText_(row, today) {
  const loan = epfRdLoan_(row) || {}, get = function (f) { return epfReadCell_(row, f); };
  const principal = Number(get('Ledger Principal')) || 0, interest = Number(get('Ledger Interest')) || 0, penalty = epfRdPenaltyOn_() && epfRdPenaltyDecided_(get) ? Number(get('Ledger Penalty')) || 0 : 0;
  const asOf = epfRdDate_(get('Outstanding Confirmed As Of')), interestTo = epfRdDate_(epfReadCell_(loan, 'Outstanding As Of Date')) || asOf;
  const reminder = epfRdDate_(get('Last Reminder Sent Date')), extra = String(get('Legal Notice Body') || '').trim();
  const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
  let n = 1;
  const lines = ['Notice No.: ' + get('Notice Number'), 'Date: ' + epfRdDate_(today), 'To: ' + get('Member Name') + ', Member ID ' + get('Member ID'), '',
    'Subject: Overdue instalments on loan account ' + get('Loan Account ID') + ' – request to pay by ' + epfRdDate_(get('Legal Notice Response Deadline')), '',
    'Dear ' + (get('Member Name') || 'Member') + ',', '',
    (n++) + '. You have a loan with the Society under loan account ' + get('Loan Account ID') + '. ' + (emi ? 'The monthly instalment is ' + epfRdMoney_(emi) + '. ' : '') + 'Loan document / bye-law: ' + get('Legal Basis Reference') + '.',
    (n++) + '. ' + (Number(get('Consecutive Unpaid Instalments')) || 0) + ' instalments in a row are unpaid. The oldest unpaid instalment was due on ' + epfRdDate_(get('Oldest Unpaid Due Date')) + '.' + (reminder ? ' We sent you a reminder on ' + reminder + '.' : ''),
    (n++) + '. The Society’s books show the following on ' + asOf + ':', '',
    'A. Overdue instalments, payable now: ' + epfRdMoney_(get('Arrears Amount')),
    'B. Full loan balance, for your information only: ' + epfRdMoney_(principal + interest + penalty),
    '     Principal: ' + epfRdMoney_(principal), '     Interest recorded up to ' + interestTo + ': ' + epfRdMoney_(interest), '     Late charge: ' + (penalty > 0 ? epfRdMoney_(penalty) : 'Nil'), '',
    (n++) + '. Please pay ' + epfRdMoney_(get('Arrears Amount')) + ' (amount A) by ' + epfRdDate_(get('Legal Notice Response Deadline')) + '. Instalments that fall due after this notice are payable on their own dates.',
    'How to pay: ' + get('Legal Notice Payment Instructions'),
    (n++) + '. If you have already paid, or do not agree with any amount, reply by the same date. We will check it and answer you before taking any further step.',
    (n++) + '. If you cannot pay the whole amount now, tell us. The Society can consider a repayment plan.',
    (n++) + '. If we receive no payment or reply, the matter will be placed before the Board. The Board may take the steps allowed by your loan agreement, the Society’s bye-laws and the Karnataka Co-operative Societies Act, 1959. These may include referring the matter to the Registrar of Co-operative Societies as a dispute.',
    (n++) + '. Interest continues at the agreed rate until payment.'];
  if (extra) lines.push((n++) + '. ' + extra);
  lines.push('', 'Reply and proof: open the secure link in the email that brought this notice.', '', 'For The Employees’ Provident Fund Staff Co-operative Credit Society Limited');
  return lines.join('\n');
}

function epfRdSuretyText_(row, surety, today) {
  const get = function (f) { return epfReadCell_(row, f); };
  return ['Reference: ' + get('Notice Number') + '-S', 'Date: ' + epfRdDate_(today), 'To: ' + surety.name, '',
    'Subject: Loan application ' + get('Application ID') + ' of ' + get('Member Name') + ' – you are recorded as surety', '',
    'Dear ' + surety.name + ',', '',
    '1. The Society’s records show you as surety for the above loan. Overdue instalments of ' + epfRdMoney_(get('Arrears Amount')) + ' are unpaid on ' + epfRdDate_(get('Outstanding Confirmed As Of')) + '.',
    '2. We have sent the member a notice. Please ask the member to pay by ' + epfRdDate_(get('Legal Notice Response Deadline')) + '.',
    '3. If the amount stays unpaid, the Society may ask you to pay, only as far as your surety consent and the law allow.',
    '4. If you are not a surety for this loan, or believe the amount is wrong, reply by the same date.', '',
    'Reply: open the secure link in the email that brought this letter.', '', 'For The Employees’ Provident Fund Staff Co-operative Credit Society Limited'].join('\n');
}

function epfRdSigned_(who, at, ref, docHash) {
  return ['SIGNED ELECTRONICALLY', who.name + (who.designation ? ', ' + who.designation : ''), 'Date and time: ' + epfRdStamp_(at), 'Signing reference: ' + ref,
    'Code sent to: ' + epfRdMask_(who.email), 'Fingerprint of this text (SHA-256): ' + docHash, EPF_RD_NOT_ESIGN_];
}

/* ---------- sending a document with its link ---------- */
function epfRdBaseUrl_() {
  const url = String(ScriptApp.getService().getUrl() || '').replace(/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\//, 'https://script.google.com/macros/s/');
  if (!url) throw new Error('The web app address is not available. Deploy the app first.');
  return url;
}

function epfRdIssue_(x) {
  const type = EPF_RD_TYPES_[x.type], token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), id = x.id || epfNewId_('RDR'), now = new Date();
  const link = epfRdBaseUrl_() + '?recoverySign=' + token;
  epfRdTable_();
  epfAppendRecord_(EPF_RD_SHEET, { 'Record ID': id, 'Case ID': x.caseId, 'Document Type': x.type, 'Document Title': type.title, 'Signer Role': type.role, 'Signer Name': x.signer.name, 'Signer ID': x.signer.id || '',
    'Signer Email': x.signer.email, 'Document Text': x.text, 'Document SHA-256': epfHash_(x.text), 'PDF File URL': x.pdf ? x.pdf.url : '', 'PDF SHA-256': x.pdf ? x.pdf.sha : '',
    'Prepared By': x.preparedBy || '', 'Approved By': x.approvedBy || '', 'Status': 'SENDING', 'Link Hash': epfHash_(token), 'Link Expires At': new Date(now.getTime() + type.days * 86400000),
    'Signing Reference': x.reference || '', 'Terms': x.terms ? JSON.stringify(x.terms) : '' });
  let error = '';
  try {
    epfSendSocietyEmail_({ now: true, to: x.signer.email, subject: type.title + ' – ' + x.subjectRef, includePortalLink: false, recoveryOfficerCorrespondence: true, attachments: x.pdf && x.pdf.blob ? [x.pdf.blob] : [],
      body: 'Dear ' + x.signer.name + ',\n\n' + x.intro + '\n\nOpen the document and reply here: ' + link + '\n\nYou will be asked for a one-time code, which is sent to this email address. The link works until ' + epfRdDate_(new Date(now.getTime() + type.days * 86400000)) + '. Do not forward this email.\n\nYours faithfully,\n' + x.by.name + '\n' + x.by.designation + '\nFor ' + APP_CONFIG.SOCIETY_NAME + ' (R)' });
  } catch (e) { error = e.message || 'Email could not be sent.'; }
  const table = epfRdTable_(), rec = table.records.find(function (r) { return String(epfReadCell_(r, 'Record ID')) === id; });
  epfSetRecordFields_(table, rec, { 'Status': error ? 'NOT SENT' : 'SENT', 'Sent At': error ? '' : new Date(), 'Email Status': error ? 'Failed: ' + error : 'Accepted by Gmail for sending' });
  if (EPF_DRY_RUN_) (EPF_DRY_RUN_.rdLinks = EPF_DRY_RUN_.rdLinks || {})[x.type] = token;
  return { id: id, error: error };
}

/* ---------- the officer prepares ---------- */
function epfRecoveryPrepareNotice(token, caseId, noticeData) {
  try {
    const officer = epfRequireRecoveryOfficer_(token), found = epfRecoveryCase_(caseId), row = found.row, data = noticeData || {};
    if (!epfRecoveryCaseAssignedTo_(row, officer)) throw new Error('This case is not assigned to you.');
    if (epfNormalize_(epfReadCell_(row, 'Legal Notice Dispatch Status')).indexOf('emailacceptedbygmail') >= 0) throw new Error('A notice was already sent in this case.');
    if (String(data.checked || '') !== 'true') throw new Error('Tick that you checked the replies, the amounts and the loan document.');
    const problem = epfRecoveryNoticeReadinessError_(row, 'true');
    if (problem) throw new Error(problem);
    const deadline = epfParseLoanDate_(data.responseDeadline);
    if (!deadline || deadline.getTime() <= epfRecoveryToday_().getTime()) throw new Error('Choose a pay-by date after today.');
    epfRecoveryAssertCurrentSnapshot_(row);
    if (!epfRecoveryContacts_(row).some(function (c) { return c.role === 'Member'; })) throw new Error('The member has no valid email on record. Correct the member record first.');
    const surety = String(data.surety || '') === 'true';
    if (surety && !epfRecoveryContacts_(row).some(function (c) { return c.role === 'Surety'; })) throw new Error('No surety with a valid email is on record for this loan.');
    const number = String(epfReadCell_(row, 'Notice Number') || '') || epfNewId_('NTC');
    epfSetRecordFields_(found.tables.cases, row, {
      'Case Status': 'NOTICE_AWAITING_APPROVAL', 'Legal Basis Reference': epfLimit_(epfRequired_(data.legalBasisReference, 'Loan agreement / bye-law clause'), 500, 'Loan agreement / bye-law clause'),
      'Legal Notice Body': epfLimit_(data.noticeBody || '', 3000, 'Extra paragraph'), 'Legal Notice Payment Instructions': epfLimit_(epfRequired_(data.paymentInstructions, 'How to pay'), 1200, 'How to pay'),
      'Legal Notice Response Deadline': deadline, 'Legal Notice Recipients': 'Member' + (surety ? '; Surety (separate letter)' : ''), 'Legal Notice Matter Unresolved Confirmed': 'YES',
      'Legal Notice PDF URL': '', 'Legal Notice Dispatch Status': EPF_RD_AWAITING, 'Notice Number': number, 'Notice Prepared By': officer.userId, 'Notice Prepared At': new Date(), 'Notice Return Reason': '' });
    epfRecoveryLog_(found.tables, row, officer, { 'Activity Type': 'NOTICE PREPARED', 'Details': 'Notice ' + number + ' sent to the administrator for approval. Nothing was sent to the member.', 'Delivery / Dispatch Status': EPF_RD_AWAITING });
    return { success: true, message: 'Notice ' + number + ' is with the administrator for approval. Nothing has been sent to the member.' };
  } catch (error) { return { success: false, message: error.message || 'The notice could not be prepared.' }; }
}

/* ---------- the administrator approves, signs and sends ---------- */
function epfRdForApproval_(caseId, me) {
  const found = epfRecoveryCase_(caseId), row = found.row;
  if (epfReadCell_(row, 'Legal Notice Dispatch Status') !== EPF_RD_AWAITING) throw new Error('This notice is not waiting for approval.');
  if (epfNormalize_(epfReadCell_(row, 'Case Status')) === 'closed') throw new Error('This recovery case is closed.');
  epfRdNotSamePerson_(row, me);
  const problem = epfRecoveryNoticeReadinessError_(row, 'true');
  if (problem) throw new Error(problem);
  const deadline = epfParseLoanDate_(epfReadCell_(row, 'Legal Notice Response Deadline'));
  if (!deadline || deadline.getTime() <= epfRecoveryToday_().getTime()) throw new Error('The pay-by date has passed. Return the notice to the officer for a new date.');
  epfRecoveryAssertCurrentSnapshot_(row);
  const contacts = epfRecoveryContacts_(row), member = contacts.find(function (c) { return c.role === 'Member'; });
  if (!member) throw new Error('The member has no valid email on record.');
  const surety = /Surety/.test(String(epfReadCell_(row, 'Legal Notice Recipients'))) ? contacts.find(function (c) { return c.role === 'Surety'; }) : null;
  if (/Surety/.test(String(epfReadCell_(row, 'Legal Notice Recipients'))) && !surety) throw new Error('The surety no longer has a valid email on record. Return the notice to the officer.');
  const today = epfRecoveryToday_(), text = epfRdNoticeText_(row, today), suretyText = surety ? epfRdSuretyText_(row, surety, today) : '';
  return { found: found, row: row, member: member, surety: surety, text: text, suretyText: suretyText, bind: epfHash_([caseId, text, suretyText, member.email, surety ? surety.email : ''].join('|')) };
}

function epfAdminRecoverySigningCode(token, caseId) {
  try {
    const me = epfRdAdminProfile_(epfRequireAdmin_(token)), x = epfRdForApproval_(caseId, me);
    epfRdSendOtp_('RECOVERY_APPROVE', me.userId + '|' + caseId, x.bind, me.email, 'Code to sign notice ' + epfReadCell_(x.row, 'Notice Number'), 'approve, sign and send notice ' + epfReadCell_(x.row, 'Notice Number') + ' in recovery case ' + caseId);
    return { success: true, message: 'A signing code was sent to ' + epfRdMask_(me.email) + '.' };
  } catch (error) { return { success: false, message: error.message || 'The signing code could not be sent.' }; }
}

function epfAdminApproveRecoveryNotice(token, caseId, data) {
  const lock = LockService.getScriptLock(); let locked = false;
  try {
    const me = epfRdAdminProfile_(epfRequireAdmin_(token)), d = data || {};
    const legal = epfLimit_(epfRequired_(d.legalApproval, 'Legal adviser’s approval (name and date)'), 300, 'Legal adviser’s approval');
    if (String(d.checked || '') !== 'true') throw new Error('Tick that you read the notice and checked the ledger.');
    let x = epfRdForApproval_(caseId, me);
    if (x.surety && String(d.suretyChecked || '') !== 'true') throw new Error('Tick that the surety’s consent covers this loan, or return the notice without the surety letter.');
    epfRdUseOtp_('RECOVERY_APPROVE', me.userId + '|' + caseId, x.bind, d.otp);
    // Two administrators pressing together: only the first one goes on.
    lock.waitLock(10000); locked = true;
    epfCacheDirty_();
    x = epfRdForApproval_(caseId, me);
    epfSetRecordFields_(x.found.tables.cases, x.row, { 'Legal Notice Dispatch Status': 'SENDING' });
    lock.releaseLock(); locked = false;

    const at = new Date(), ref = epfNewId_('SGN'), number = epfReadCell_(x.row, 'Notice Number'), account = epfReadCell_(x.row, 'Loan Account ID');
    let sent, suretySent = null;
    try {
      const pdf = epfRdPdf_('NOTICE OF OVERDUE INSTALMENTS', x.text, epfRdSigned_(me, at, ref, epfHash_(x.text)), 'Notice ' + number);
      sent = epfRdIssue_({ type: 'NOTICE', caseId: caseId, signer: { name: x.member.name, email: x.member.email, id: epfReadCell_(x.row, 'Member ID') }, text: x.text, pdf: pdf, by: me, preparedBy: epfReadCell_(x.row, 'Notice Prepared By'), approvedBy: me.userId, reference: ref,
        subjectRef: 'loan account ' + account, intro: 'The Society’s notice about your loan account ' + account + ' is attached.' });
      if (sent.error) throw new Error(sent.error);
      epfSetRecordFields_(x.found.tables.cases, x.row, { 'Case Status': 'LEGAL_NOTICE_SENT', 'Legal Notice Dispatch Status': 'EMAIL_ACCEPTED_BY_GMAIL - DELIVERY NOT CONFIRMED', 'Legal Notice Dispatch Date': at, 'Legal Notice PDF URL': pdf.url,
        'Legal Notice Service Status': 'SENT – NOT YET OPENED', 'Legal Notice Service Method': 'Email with secure link', 'Legal Notice Service Reference': sent.id, 'Notice Approved By': me.userId, 'Notice Approved At': at, 'Notice Approval Reference': ref,
        'Notice Legal Adviser Approval': legal, 'Legal Notice Contract Terms Confirmed': 'YES', 'Legal Notice Recipients Confirmed': 'YES', 'Legal Process Confirmed': 'YES' });
    } catch (error) {
      epfSetRecordFields_(x.found.tables.cases, x.row, { 'Legal Notice Dispatch Status': EPF_RD_AWAITING });
      throw new Error('The notice was not sent: ' + (error.message || 'unknown error') + ' It is still waiting for approval; ask for a new code and try again.');
    }
    epfRecoveryLog_(x.found.tables, x.row, { userId: me.userId, role: 'ADMIN' }, { 'Activity Type': 'NOTICE APPROVED, SIGNED AND SENT', 'Recipients': 'Member: ' + x.member.email, 'Details': 'Notice ' + number + '. Signing reference ' + ref + '. Legal adviser: ' + legal, 'Delivery / Dispatch Status': 'Accepted by Gmail for sending', 'File URL': epfReadCell_(x.row, 'Legal Notice PDF URL') || '' });
    if (x.surety) {
      // The member's notice is out; a surety problem is reported, never undoes it.
      try {
        const pdf = epfRdPdf_('LETTER TO THE SURETY', x.suretyText, epfRdSigned_(me, at, ref, epfHash_(x.suretyText)), 'Surety letter ' + number);
        suretySent = epfRdIssue_({ type: 'SURETY_LETTER', caseId: caseId, signer: { name: x.surety.name, email: x.surety.email }, text: x.suretyText, pdf: pdf, by: me, preparedBy: epfReadCell_(x.row, 'Notice Prepared By'), approvedBy: me.userId, reference: ref,
          subjectRef: 'loan application ' + epfReadCell_(x.row, 'Application ID'), intro: 'The Society has a letter for you as surety. It is attached.' });
      } catch (error) { suretySent = { error: error.message || 'unknown error' }; }
      epfRecoveryLog_(x.found.tables, x.row, { userId: me.userId, role: 'ADMIN' }, { 'Activity Type': 'SURETY LETTER', 'Recipients': 'Surety: ' + x.surety.email, 'Details': 'Signing reference ' + ref, 'Delivery / Dispatch Status': suretySent.error ? 'Failed: ' + suretySent.error : 'Accepted by Gmail for sending' });
    }
    return { success: true, message: 'Notice ' + number + ' was signed and sent to the member. The portal will show when the member opens it.' + (x.surety ? (suretySent.error ? ' The surety letter was NOT sent: ' + suretySent.error : ' The surety letter was sent separately.') : '') };
  } catch (error) { return { success: false, message: error.message || 'The notice could not be approved.' }; }
  finally { if (locked) lock.releaseLock(); }
}

function epfAdminReturnRecoveryNotice(token, caseId, reason) {
  try {
    const admin = epfRequireAdmin_(token), found = epfRecoveryCase_(caseId), why = epfLimit_(epfRequired_(reason, 'Reason'), 500, 'Reason');
    if (why.length < 10) throw new Error('Write a reason of at least 10 letters so the officer knows what to correct.');
    // SENDING: a send that was cut off (the script stopped) can be taken back here too.
    if ([EPF_RD_AWAITING, 'SENDING'].indexOf(String(epfReadCell_(found.row, 'Legal Notice Dispatch Status'))) < 0) throw new Error('This notice is not waiting for approval.');
    epfSetRecordFields_(found.tables.cases, found.row, { 'Case Status': 'NOTICE_RETURNED', 'Legal Notice Dispatch Status': 'RETURNED FOR CORRECTION', 'Notice Return Reason': why });
    epfRecoveryLog_(found.tables, found.row, { userId: admin.userId, role: 'ADMIN' }, { 'Activity Type': 'NOTICE RETURNED TO THE OFFICER', 'Details': why });
    return { success: true, message: 'The notice went back to the officer. Nothing was sent to the member.' };
  } catch (error) { return { success: false, message: error.message || 'The notice could not be returned.' }; }
}

/* ---------- agreements asked for by the administrator ---------- */
function epfAdminRecoveryRequestConsent(token, caseId, type, data) {
  try {
    const me = epfRdAdminProfile_(epfRequireAdmin_(token)), found = epfRecoveryCase_(caseId), row = found.row, d = data || {}, kind = EPF_RD_TYPES_[type];
    if (!kind || !kind.consent) throw new Error('Choose what to ask for.');
    if (epfNormalize_(epfReadCell_(row, 'Case Status')) === 'closed') throw new Error('This recovery case is closed.');
    const all = epfRdTable_().records.filter(function (r) { return String(epfReadCell_(r, 'Case ID')) === String(caseId); });
    if (all.some(function (r) { return epfReadCell_(r, 'Document Type') === type && ['SENT', 'OPENED'].indexOf(String(epfReadCell_(r, 'Status'))) >= 0 && epfRdLive_(r); })) throw new Error('This request was already sent and is waiting for an answer.');
    const member = epfRecoveryContacts_(row).find(function (c) { return c.role === 'Member'; });
    if (!member) throw new Error('The member has no valid email on record.');
    const account = epfReadCell_(row, 'Loan Account ID'), name = epfReadCell_(row, 'Member Name'), mid = epfReadCell_(row, 'Member ID');
    let amount = Number(d.amount), months = Number(d.months), first = epfParseLoanDate_(d.firstDate), signer = { name: member.name, email: member.email, id: mid }, terms, text, intro;
    const head = ['Date: ' + epfRdDate_(new Date()), 'Recovery case: ' + caseId, ''];
    if (type !== 'SALARY_DEDUCTION') {
      if (!(amount > 0)) throw new Error('Enter the monthly amount.');
      if (!(months >= 1 && months <= 120 && Math.floor(months) === months)) throw new Error('Enter the number of months (1 to 120).');
      if (!first || first.getTime() < epfRecoveryToday_().getTime()) throw new Error('Enter a first date from today onwards.');
      terms = { amount: amount, months: months, firstDate: Utilities.formatDate(first, EPF_RECOVERY_TZ, 'yyyy-MM-dd') };
    }
    if (type === 'REPAYMENT_PLAN') {
      const board = epfLimit_(epfRequired_(d.approval, 'Board approval (resolution number and date)'), 300, 'Board approval'); terms.approval = board;
      text = head.concat(['Member: ' + name + ', Member ID ' + mid, 'Loan account: ' + account, '',
        '1. The overdue amount on ' + epfRdDate_(epfReadCell_(row, 'Outstanding Confirmed As Of')) + ' is ' + epfRdMoney_(epfReadCell_(row, 'Arrears Amount')) + '.',
        '2. I will pay ' + epfRdMoney_(amount) + ' a month for ' + months + ' months, from ' + epfRdDate_(first) + '. This is in addition to my regular monthly instalment, unless the Society has told me otherwise in writing.',
        '3. Interest continues at the agreed rate. My loan agreement stays in force; this plan only gives me time to pay the overdue amount.',
        '4. If I miss a payment under this plan, the Society may continue the recovery case.', '5. Society approval: ' + board + '.', '', 'I have read this plan and I agree to it.']).join('\n');
      intro = 'The Society can offer you the repayment plan in this document. Please read it and agree or refuse.';
    } else if (type === 'EMPLOYER_CONSENT') {
      if (String(d.memberAsked || '') !== 'true') throw new Error('Contact the employer only after the member has asked for salary deduction or agreed to it. Tick the box to confirm.');
      signer = { name: epfLimit_(epfRequired_(d.officialName, 'Name of the pay officer'), 120, 'Name'), email: String(d.officialEmail || '').trim(), id: epfLimit_(epfRequired_(d.officialPost, 'Post of the pay officer'), 160, 'Post') };
      if (!epfRdEmailOk_(signer.email)) throw new Error('Enter the official email of the pay officer.');
      if (epfNormalize_(signer.email) === epfNormalize_(member.email)) throw new Error('The pay officer’s email cannot be the member’s own email.');
      terms.employer = signer.id;
      // No arrears or loan balance here: the employer only needs the deduction.
      text = head.concat(['To: ' + signer.name + ', ' + signer.id, '',
        '1. ' + name + ' (Society Member ID ' + mid + ') wishes to pay the Society through monthly salary deduction.', '2. Amount: ' + epfRdMoney_(amount) + ' a month for ' + months + ' months, from the salary for ' + Utilities.formatDate(first, EPF_RECOVERY_TZ, 'MM-yyyy') + '.',
        '3. Section 34 of the Karnataka Co-operative Societies Act, 1959 asks for the employer’s written consent before the member signs the agreement. The deduction stays within the limit the law sets on total deductions.', '',
        'As the authorised pay officer, I give the employer’s consent to this deduction.']).join('\n');
      intro = 'The Society requests the employer’s consent for a member’s salary deduction. Please open the document and agree or refuse.';
    } else {
      const consent = all.filter(function (r) { return epfReadCell_(r, 'Document Type') === 'EMPLOYER_CONSENT' && epfReadCell_(r, 'Status') === 'AGREED'; }).pop();
      if (!consent) throw new Error('The employer must agree first. The law asks for the employer’s written consent before the member signs the salary deduction agreement.');
      const e = JSON.parse(String(epfReadCell_(consent, 'Terms') || '{}'));
      terms = Object.assign({}, e, { employerRecord: epfReadCell_(consent, 'Record ID') });
      text = head.concat(['Member: ' + name + ', Member ID ' + mid, 'Loan account: ' + account, 'Employer: ' + e.employer + ' (consent record ' + terms.employerRecord + ' of ' + epfRdDate_(epfReadCell_(consent, 'Decided At')) + ')', '',
        '1. My employer may deduct ' + epfRdMoney_(e.amount) + ' a month from my salary for ' + e.months + ' months, from the salary for ' + String(e.firstDate).slice(5, 7) + '-' + String(e.firstDate).slice(0, 4) + ', and pay it to the Society for my loan dues.',
        '2. This agreement is made under section 34 of the Karnataka Co-operative Societies Act, 1959.', '3. The deduction ends earlier if my dues to the Society are fully paid. I may pay the Society directly at any time.', '', 'I have read this agreement and I agree to it.']).join('\n');
      intro = 'Your salary deduction agreement with the Society is ready. Please read it and agree or refuse.';
    }
    const r = epfRdIssue_({ type: type, caseId: caseId, signer: signer, text: text, by: me, preparedBy: me.userId, approvedBy: me.userId, terms: terms, subjectRef: type === 'EMPLOYER_CONSENT' ? 'Society member ' + mid : 'loan account ' + account, intro: intro });
    epfRecoveryLog_(found.tables, row, { userId: me.userId, role: 'ADMIN' }, { 'Activity Type': kind.title.toUpperCase() + ' – REQUEST', 'Recipients': kind.role + ': ' + signer.email, 'Details': 'Record ' + r.id, 'Delivery / Dispatch Status': r.error ? 'Failed: ' + r.error : 'Accepted by Gmail for sending' });
    if (r.error) throw new Error('The request was not sent: ' + r.error);
    return { success: true, message: kind.title + ' was sent to ' + epfRdMask_(signer.email) + '. The answer will show in this case.' };
  } catch (error) { return { success: false, message: error.message || 'The request could not be sent.' }; }
}

/* ---------- the page behind the link (no login) ---------- */
function epfRdLive_(r) { const d = epfReadCell_(r, 'Link Expires At'); const t = d instanceof Date ? d : new Date(d); return !isNaN(t.getTime()) && t.getTime() > Date.now(); }

function epfRdByLink_(linkToken) {
  const value = String(linkToken || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('This link is not valid.');
  const table = epfRdTable_(), hash = epfHash_(value), rec = table.records.find(function (r) { return String(epfReadCell_(r, 'Link Hash')) === hash; });
  if (!rec) throw new Error('This link is not valid.');
  if (!epfRdLive_(rec)) throw new Error('This link has expired. Contact the Society for a new one.');
  if (['SENT', 'OPENED', 'REPLIED', 'AGREED', 'DECLINED'].indexOf(String(epfReadCell_(rec, 'Status'))) < 0) throw new Error('This document is not active. Contact the Society.');
  const c = epfRecoveryCase_(epfReadCell_(rec, 'Case ID'));
  return { table: table, rec: rec, id: String(epfReadCell_(rec, 'Record ID')), type: String(epfReadCell_(rec, 'Document Type')), email: String(epfReadCell_(rec, 'Signer Email')), found: c, sha: String(epfReadCell_(rec, 'Document SHA-256')) };
}

// Before the code is entered the page shows no name, loan or amount.
function epfRecoverySignInfo(linkToken) {
  try { const x = epfRdByLink_(linkToken); return { success: true, title: EPF_RD_TYPES_[x.type].title, email: epfRdMask_(x.email) }; }
  catch (error) { return { success: false, message: error.message }; }
}

function epfRecoverySignSendCode(linkToken, purpose, session) {
  try {
    const x = epfRdByLink_(linkToken), sign = purpose === 'SIGN';
    if (sign) { epfRdSession_(x, session); epfRdCanDecide_(x); }
    epfRdSendOtp_(sign ? 'RD_SIGN' : 'RD_OPEN', x.id, x.sha, x.email, sign ? 'Code to sign a Society document' : 'Code to open a Society document', sign ? 'confirm your answer on "' + EPF_RD_TYPES_[x.type].title + '"' : 'open "' + EPF_RD_TYPES_[x.type].title + '"');
    return { success: true, message: 'A code was sent to ' + epfRdMask_(x.email) + '.' };
  } catch (error) { return { success: false, message: error.message || 'The code could not be sent.' }; }
}

function epfRdSession_(x, session) {
  if (!session || epfCache_().get('EPF_RD_SESSION_' + session) !== x.id) throw new Error('This page was open too long. Open the link again and enter a new code.');
}

function epfRdCanDecide_(x) {
  if (['REPLIED', 'AGREED', 'DECLINED'].indexOf(String(epfReadCell_(x.rec, 'Status'))) >= 0) throw new Error('Your answer was already recorded.');
  if (epfNormalize_(epfReadCell_(x.found.row, 'Case Status')) === 'closed') throw new Error('The Society has closed this case. No answer is needed.');
}

function epfRecoverySignOpen(linkToken, otp) {
  try {
    const x = epfRdByLink_(linkToken), now = new Date();
    epfRdUseOtp_('RD_OPEN', x.id, x.sha, otp);
    const session = Utilities.getUuid(), first = !epfReadCell_(x.rec, 'First Opened At'), status = String(epfReadCell_(x.rec, 'Status'));
    epfCache_().put('EPF_RD_SESSION_' + session, x.id, 3600);
    const up = { 'Last Opened At': now }; if (first) up['First Opened At'] = now; if (status === 'SENT') up.Status = 'OPENED';
    epfSetRecordFields_(x.table, x.rec, up);
    if (first) {
      if (x.type === 'NOTICE') epfSetRecordFields_(x.found.tables.cases, x.found.row, { 'Legal Notice Service Status': 'OPENED WITH ONE-TIME CODE', 'Legal Notice Service Date': now });
      epfRdLogSigner_(x, 'OPENED WITH ONE-TIME CODE', '', now);
    }
    const kind = EPF_RD_TYPES_[x.type];
    return { success: true, session: session, title: kind.title, name: epfReadCell_(x.rec, 'Signer Name'), text: epfReadCell_(x.rec, 'Document Text'), consent: !!kind.consent, member: x.type === 'NOTICE',
      closed: epfNormalize_(epfReadCell_(x.found.row, 'Case Status')) === 'closed', answered: ['REPLIED', 'AGREED', 'DECLINED'].indexOf(status) >= 0 ? String(epfReadCell_(x.rec, 'Decision')) + ' on ' + epfRdStamp_(epfReadCell_(x.rec, 'Decided At')) : '' };
  } catch (error) { return { success: false, message: error.message || 'The document could not be opened.' }; }
}

function epfRdLogSigner_(x, what, response, at, extra) {
  epfRecoveryLog_(x.found.tables, x.found.row, { userId: x.type === 'NOTICE' || x.type === 'REPAYMENT_PLAN' || x.type === 'SALARY_DEDUCTION' ? epfReadCell_(x.rec, 'Signer ID') : epfReadCell_(x.rec, 'Signer Name'), role: String(epfReadCell_(x.rec, 'Signer Role')).toUpperCase() },
    Object.assign({ 'Activity Type': EPF_RD_TYPES_[x.type].title.toUpperCase() + ' – ' + what, 'Details': 'Record ' + x.id + ', ' + epfRdStamp_(at), 'Response': response || '', 'Service Method': 'Secure link + one-time code', 'Service Reference': x.id }, extra || {}));
}

// Notice / surety letter: a reply. Agreements: AGREE or DECLINE with a second code.
function epfRecoverySignSubmit(linkToken, session, data) {
  const lock = LockService.getScriptLock(); let locked = false;
  try {
    const d = data || {}, now = new Date(); let x = epfRdByLink_(linkToken);
    epfRdSession_(x, session); epfRdCanDecide_(x);
    const consent = !!EPF_RD_TYPES_[x.type].consent, choice = String(d.choice || ''), note = epfLimit_(d.note || '', 1500, 'Your message');
    const allowed = consent ? ['AGREE', 'DECLINE'] : (x.type === 'NOTICE' ? ['PAY', 'PLAN', 'SALARY', 'DISPUTE'] : ['NOTED', 'DISPUTE']);
    if (allowed.indexOf(choice) < 0) throw new Error('Choose your answer.');
    if (choice === 'DISPUTE' && note.length < 10) throw new Error('Write what is wrong, in at least 10 letters.');
    const promise = choice === 'PAY' ? epfParseLoanDate_(d.payDate) : null, amount = choice === 'PAY' ? Number(d.payAmount) : 0;
    if (choice === 'PAY' && (!promise || promise.getTime() < epfRecoveryToday_().getTime() || !(amount > 0))) throw new Error('Enter the date you will pay (today or later) and the amount.');
    if (consent) epfRdUseOtp_('RD_SIGN', x.id, x.sha, d.otp);
    lock.waitLock(10000); locked = true; epfCacheDirty_();
    x = epfRdByLink_(linkToken); epfRdCanDecide_(x);
    const labels = { PAY: 'Will pay', PLAN: 'Asked for a repayment plan', SALARY: 'Asked to pay by salary deduction', DISPUTE: 'Does not agree', NOTED: 'Has read the letter', AGREE: 'Agreed', DECLINE: 'Refused' };
    const label = labels[choice] + (promise ? ' ' + epfRdMoney_(amount) + ' on ' + epfRdDate_(promise) : ''), ref = consent ? epfNewId_('SGN') : '';
    epfSetRecordFields_(x.table, x.rec, { 'Status': choice === 'AGREE' ? 'AGREED' : (choice === 'DECLINE' ? 'DECLINED' : 'REPLIED'), 'Decision': label, 'Reply': note, 'Decided At': now, 'Signing Reference': ref || epfReadCell_(x.rec, 'Signing Reference') });
    const c = {};
    if (choice === 'PAY') { c['Case Status'] = 'PAYMENT_PROMISE'; c['Payment Promise Date'] = promise; c['Payment Promise Amount'] = amount; c['Next Follow-up Date'] = promise; }
    else if (choice === 'DISPUTE') { c['Case Status'] = 'DISPUTED'; c['Dispute Summary'] = (x.type === 'SURETY_LETTER' ? 'Surety: ' : '') + note; }
    else if (choice === 'PLAN' || choice === 'SALARY') c['Case Status'] = 'RESPONSE_RECEIVED';
    else if (choice === 'AGREE' && x.type === 'REPAYMENT_PLAN') {
      const terms = JSON.parse(String(epfReadCell_(x.rec, 'Terms') || '{}'));
      c['Case Status'] = 'REPAYMENT_PLAN_AGREED'; c['Payment Promise Date'] = epfParseLoanDate_(terms.firstDate); c['Payment Promise Amount'] = terms.amount; c['Next Follow-up Date'] = epfParseLoanDate_(terms.firstDate);
    } else if (choice === 'AGREE' && x.type === 'SALARY_DEDUCTION') c['Case Status'] = 'SALARY_DEDUCTION_AGREED';
    if (Object.keys(c).length) epfSetRecordFields_(x.found.tables.cases, x.found.row, c);
    lock.releaseLock(); locked = false;
    let note2 = '';
    if (consent) {
      // The answer is already saved; the PDF is its copy.
      try {
        const who = { name: epfReadCell_(x.rec, 'Signer Name'), designation: EPF_RD_TYPES_[x.type].role === 'Employer' ? epfReadCell_(x.rec, 'Signer ID') : 'Member ID ' + epfReadCell_(x.rec, 'Signer ID'), email: x.email };
        const lines = ['ANSWER: ' + label.toUpperCase()].concat(epfRdSigned_(who, now, ref, x.sha));
        const pdf = epfRdPdf_(EPF_RD_TYPES_[x.type].title.toUpperCase(), String(epfReadCell_(x.rec, 'Document Text')) + (note ? '\n\nMessage: ' + note : ''), lines, EPF_RD_TYPES_[x.type].title + ' ' + x.id);
        epfSetRecordFields_(x.table, x.rec, { 'Signed PDF URL': pdf.url, 'Signed PDF SHA-256': pdf.sha });
        epfSendSocietyEmail_({ to: x.email, subject: 'Your copy: ' + EPF_RD_TYPES_[x.type].title, includePortalLink: false, attachments: pdf.blob ? [pdf.blob] : [], body: 'Dear ' + who.name + ',\n\nYour answer "' + label + '" was recorded on ' + epfRdStamp_(now) + '. Signing reference: ' + ref + '. A copy is attached.\n\nIf you did not do this, tell the Society at once.' });
      } catch (error) { note2 = ' Your copy could not be emailed; ask the Society for it.'; epfRdLogSigner_(x, 'COPY NOT MADE OR NOT SENT', '', now, { 'Details': 'Record ' + x.id + ': ' + (error.message || 'unknown error') }); }
    }
    epfRdLogSigner_(x, label.toUpperCase(), note, now, promise ? { 'Payment Promise Date': promise, 'Payment Promise Amount': amount } : (choice === 'DISPUTE' ? { 'Dispute Summary': note } : {}));
    return { success: true, message: 'Your answer was recorded: ' + label + '.' + (choice === 'DISPUTE' ? ' The Society will check it and reply to you.' : '') + note2 };
  } catch (error) { return { success: false, message: error.message || 'Your answer could not be recorded.' }; }
  finally { if (locked) lock.releaseLock(); }
}

function epfRenderRecoverySignPage_(linkToken) {
  const page = HtmlService.createTemplateFromFile('RecoverySignPage');
  page.linkJson = JSON.stringify(/^[a-f0-9]{64}$/i.test(String(linkToken || '')) ? String(linkToken) : '');
  return page.evaluate().setTitle('Society document').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- what the two screens show ---------- */
function epfRdForClient_(caseId) {
  return epfRdTable_().records.filter(function (r) { return String(epfReadCell_(r, 'Case ID')) === String(caseId); }).map(function (r) {
    const time = function (f) { const v = epfReadCell_(r, f); return v ? epfRdStamp_(v) : ''; };
    return { id: epfReadCell_(r, 'Record ID'), type: epfReadCell_(r, 'Document Type'), title: epfReadCell_(r, 'Document Title'), to: epfReadCell_(r, 'Signer Role') + ': ' + epfReadCell_(r, 'Signer Name'), email: epfRdMask_(epfReadCell_(r, 'Signer Email')),
      status: String(epfReadCell_(r, 'Status')) + (['SENT', 'OPENED'].indexOf(String(epfReadCell_(r, 'Status'))) >= 0 && !epfRdLive_(r) ? ' – LINK EXPIRED' : ''), sent: time('Sent At'), opened: time('First Opened At'), decision: epfReadCell_(r, 'Decision'), decided: time('Decided At'),
      reply: epfReadCell_(r, 'Reply'), pdf: epfReadCell_(r, 'Signed PDF URL') || epfReadCell_(r, 'PDF File URL'), sha: epfReadCell_(r, 'Signed PDF SHA-256') || epfReadCell_(r, 'PDF SHA-256') || epfReadCell_(r, 'Document SHA-256') };
  });
}

function epfRdNextStep_(row) {
  const status = String(epfReadCell_(row, 'Case Status') || ''), dispatch = String(epfReadCell_(row, 'Legal Notice Dispatch Status') || ''), assigned = epfParseLoanDate_(epfReadCell_(row, 'Assigned Date'));
  if (status === 'CLOSED') return '';
  const day = assigned ? Math.max(0, Math.round((epfRecoveryToday_().getTime() - new Date(assigned.getFullYear(), assigned.getMonth(), assigned.getDate()).getTime()) / 86400000)) : 0;
  const promise = epfParseLoanDate_(epfReadCell_(row, 'Payment Promise Date')), deadline = epfParseLoanDate_(epfReadCell_(row, 'Response Deadline'));
  let next;
  if (promise && promise.getTime() >= epfRecoveryToday_().getTime()) next = 'Wait for the payment promised for ' + epfRdDate_(promise) + '.';
  else if (status === 'DISPUTED') next = 'The administrator checks the disputed amount and answers the member.';
  else if (dispatch === EPF_RD_AWAITING) next = 'The administrator reads, signs and sends the notice, or returns it.';
  else if (dispatch === 'SENDING') next = 'The notice is being sent. If this stays for more than 10 minutes, the administrator returns it to the officer.';
  else if (dispatch.indexOf('EMAIL_ACCEPTED') >= 0) next = 'Notice sent. After ' + epfRdDate_(epfReadCell_(row, 'Legal Notice Response Deadline')) + ' the Board decides the next step.';
  else if (!epfReadCell_(row, 'Last Reminder Sent Date')) next = 'Contact the member by Day 3 and send the reminder by Day 7.';
  else if (deadline && deadline.getTime() >= epfRecoveryToday_().getTime()) next = 'Wait for the reply until ' + epfRdDate_(deadline) + '.';
  else next = 'Prepare the notice for approval.';
  return 'Day ' + day + '. ' + next;
}

function epfRdAdminNotice_(row) {
  const dispatch = String(epfReadCell_(row, 'Legal Notice Dispatch Status') || '');
  if (dispatch === 'SENDING') return { sending: true };
  if (dispatch !== EPF_RD_AWAITING) return null;
  try {
    const surety = /Surety/.test(String(epfReadCell_(row, 'Legal Notice Recipients'))) ? epfRecoveryContacts_(row).find(function (c) { return c.role === 'Surety'; }) : null, loan = epfRdLoan_(row), today = epfRecoveryToday_();
    let blocked = '';
    try { epfRecoveryAssertCurrentSnapshot_(row); } catch (e) { blocked = e.message; }
    return { text: epfRdNoticeText_(row, today), suretyText: surety ? epfRdSuretyText_(row, surety, today) : '', suretyTopUp: !!(surety && loan && String(epfReadCell_(loan, 'Previous Application IDs') || '').trim()), blocked: blocked };
  } catch (error) { return { text: '', blocked: error.message }; }
}
