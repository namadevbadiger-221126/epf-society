const EPF_SANCTION_CFG = {
  TZ: 'Asia/Kolkata',
  APPS: 'Loan Applications',
  REGISTER: 'Sanction Dispatch Register',
  FOLDER: 'Society Sanction Letters',
  CHECKLIST_SHEET: 'Sanction Document Checklist',
  HEADERS: [
    'Application ID','Physical Documents Received','Physical Receipt Date',
    'Documents Verified','Verification Date','Verified By','Sanction Number',
    'Sanction Date','Sanctioned Amount','Interest Rate','Repayment Period (Months)',
    'Moratorium Approved','Moratorium Period (Months)','Rebond Approved',
    'Sanction Letter PDF URL','Registered Borrower Email','Dispatch Status',
    'Dispatch Date and Time','Sent By','Resend Authorisation','Remarks'
  ]
};

function epfSanctionRegister_() {
  const ss = epfGetSpreadsheet_();
  let sh = ss.getSheetByName(EPF_SANCTION_CFG.REGISTER);
  if (!sh) {
    sh = ss.insertSheet(EPF_SANCTION_CFG.REGISTER);
    sh.getRange(1,1,1,EPF_SANCTION_CFG.HEADERS.length).setValues([EPF_SANCTION_CFG.HEADERS])
      .setFontWeight('bold').setBackground('#102b4e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  const h = sh.getRange(1,1,1,EPF_SANCTION_CFG.HEADERS.length).getDisplayValues()[0];
  if (h.join('|') !== EPF_SANCTION_CFG.HEADERS.join('|')) {
    throw new Error('Sanction Dispatch Register headings do not match the expected 21 columns. No changes made.');
  }
  return sh;
}

function epfSanctionSignatureTable_(create) {
  const name = 'Sanction Approver Signatures';
  if (!create) return epfReadTable_(name, false);
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    const headers = ['Signature Record ID','Application ID','Sanction Number','Approving Administrator User ID','Approving Administrator Name','Approving Administrator Designation','Signature File ID','Signature Captured At','Record Status'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#102b4e').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(name, ['Signature Record ID','Application ID','Sanction Number','Approving Administrator User ID','Approving Administrator Name','Approving Administrator Designation','Signature File ID','Signature Captured At','Record Status']);
}

function epfSanctionCurrentSignature_(applicationId, sanctionNumber) {
  const table = epfSanctionSignatureTable_(false);
  if (!table || !table.sheet) return null;
  const matches = (table.records || []).filter(function (row) {
    return String(epfReadCell_(row, 'Application ID') || '').trim() === String(applicationId || '').trim() &&
      String(epfReadCell_(row, 'Sanction Number') || '').trim() === String(sanctionNumber || '').trim() &&
      String(epfReadCell_(row, 'Record Status') || '').trim().toUpperCase() === 'ACTIVE';
  }).sort(function (a, b) { return new Date(epfReadCell_(b, 'Signature Captured At') || 0) - new Date(epfReadCell_(a, 'Signature Captured At') || 0); });
  if (!matches.length) return null;
  const row = matches[0];
  return { record:row, userId:String(epfReadCell_(row, 'Approving Administrator User ID') || '').trim(), name:String(epfReadCell_(row, 'Approving Administrator Name') || '').trim(), designation:String(epfReadCell_(row, 'Approving Administrator Designation') || '').trim(), fileId:String(epfReadCell_(row, 'Signature File ID') || '').trim(), capturedAt:epfReadCell_(row, 'Signature Captured At') };
}

function epfSanctionInvalidateApproverSignature_(applicationId) {
  const table = epfSanctionSignatureTable_(false);
  if (!table || !table.sheet) return;
  (table.records || []).forEach(function (row) {
    if (String(epfReadCell_(row, 'Application ID') || '').trim() === String(applicationId || '').trim() && String(epfReadCell_(row, 'Record Status') || '').trim().toUpperCase() === 'ACTIVE') {
      epfSetRecordFields_(table, row, {'Record Status':'SUPERSEDED'});
    }
  });
}

function epfSaveSanctionApproverSignature(token, applicationId, data) {
  const admin = epfRequireAdmin_(token), app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh, app.applicationId);
  if (!n) throw new Error('Save the sanction terms before recording the approving administrator signature.');
  const sanctionNo = String(sh.getRange(n, 7).getDisplayValue() || '').trim();
  if (!sanctionNo) throw new Error('The sanction number is missing. Save the sanction terms first.');
  const input = data || {}, adminTable = epfAdminRows_(), adminRecord = adminTable.records.find(function (row) { return String(epfReadCell_(row, 'User ID') || epfReadCell_(row, 'Email ID') || '').trim() === admin.userId; });
  const officialName = adminRecord ? String(epfReadCell_(adminRecord, 'Full Name') || epfReadCell_(adminRecord, 'Display Name') || epfReadCell_(adminRecord, 'Name') || '').trim() : '';
  const officialDesignation = adminRecord ? String(epfReadCell_(adminRecord, 'Designation') || epfReadCell_(adminRecord, 'User Designation') || '').trim() : '';
  const typedName = epfRequired_(input.name, 'Approving administrator name').trim().slice(0, 120), typedDesignation = epfRequired_(input.designation, 'Approving administrator designation').trim().slice(0, 120);
  const name = officialName || typedName, designation = officialDesignation || typedDesignation;
  if (officialName && epfNormalize_(typedName) !== epfNormalize_(officialName)) throw new Error('Use the approving administrator name recorded in Users & Access (' + officialName + ').');
  if (officialDesignation && epfNormalize_(typedDesignation) !== epfNormalize_(officialDesignation)) throw new Error('Use the approving administrator designation recorded in Users & Access (' + officialDesignation + ').');
  const dataUrl = String(input.signatureDataUrl || '').trim(), match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('Draw the approving administrator signature in the signature box before preparing the PDF.');
  if (match[1].length > 420000) throw new Error('The signature image is too large. Clear the box and draw a simpler signature.');
  const bytes = Utilities.base64Decode(match[1]);
  if (bytes.length > 300 * 1024) throw new Error('The signature image is too large. Clear the box and draw a simpler signature.');
  const capturedAt = new Date(), folderName = 'Society Sanction Signatures', folders = epfDriveFoldersByName_(folderName), folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_(folderName);
  const safeName = name.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'administrator';
  const file = folder.createFile(Utilities.newBlob(bytes, 'image/png', 'Sanction_' + app.applicationId + '_' + safeName + '_' + capturedAt.getTime() + '.png'));
  epfSanctionInvalidateApproverSignature_(app.applicationId);
  const table = epfSanctionSignatureTable_(true);
  epfAppendRecord_(table.sheet.getName(), {
    'Signature Record ID':epfNewId_('SIG'), 'Application ID':app.applicationId, 'Sanction Number':sanctionNo,
    'Approving Administrator User ID':admin.userId, 'Approving Administrator Name':name,
    'Approving Administrator Designation':designation, 'Signature File ID':file.getId(),
    'Signature Captured At':capturedAt, 'Record Status':'ACTIVE'
  });
  sh.getRange(n, 15).clearContent();
  return {success:true, message:'Administrator signature recorded for sanction ' + sanctionNo + '.', name:name, designation:designation, capturedAt:Utilities.formatDate(capturedAt, EPF_SANCTION_CFG.TZ, 'dd-MM-yyyy HH:mm:ss')};
}

function epfAppendSanctionApproverSignatureBox_(body, label, signer) {
  if (!signer || !signer.fileId) throw new Error('The signed sanction PDF needs the approving administrator signature image.');
  const table = body.appendTable([['', String(label || 'APPROVED BY') + '\n\n' + signer.name + '\n' + signer.designation + '\nDigitally signed in the Society Portal\nSigned: ' + Utilities.formatDate(new Date(signer.capturedAt), EPF_SANCTION_CFG.TZ, 'dd-MM-yyyy HH:mm:ss') + ' IST']]);
  const imageCell = table.getCell(0, 0), textCell = table.getCell(0, 1);
  [imageCell, textCell].forEach(function (cell) { cell.setPaddingTop(9).setPaddingBottom(9).setPaddingLeft(10).setPaddingRight(10); });
  textCell.editAsText().setFontSize(9);
  try { const image = imageCell.appendImage(DriveApp.getFileById(signer.fileId).getBlob()); image.setWidth(110); } catch (error) { throw new Error('The approving administrator signature image could not be opened. Capture the signature again before generating the letter.'); }
  return table;
}

function epfSanctionIsFestival_(loanType) {
  return String(loanType || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'festival advance';
}

function epfCreateLoanFeePaymentLink_(applicationId, feeDeadline) {
  const token = Utilities.getUuid() + Utilities.getUuid();
  const baseUrl = ScriptApp.getService().getUrl();
  if (!baseUrl) throw new Error('The web app URL is unavailable. Deploy the web app before preparing the sanction email.');
  const table = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, [
    'Processing Fee Link Token Hash', 'Processing Fee Link Expires At',
    'Processing Fee Link Intimation ID'
  ]);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!record) throw new Error('Loan application not found while preparing its secure payment link.');
  const hash = epfHash_(token);
  epfSetRecordFields_(table, record, {
    'Processing Fee Link Token Hash': hash,
    'Processing Fee Link Expires At': feeDeadline,
    'Processing Fee Link Intimation ID': ''
  });
  return { url: baseUrl + '?loanFee=' + encodeURIComponent(token), hash: hash };
}

function epfCancelLoanFeePaymentLink_(applicationId, tokenHash) {
  if (!tokenHash) return;
  const table = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Processing Fee Link Token Hash', 'Processing Fee Link Expires At']);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!record || String(epfReadCell_(record, 'Processing Fee Link Token Hash') || '').trim() !== String(tokenHash)) return;
  epfSetRecordFields_(table, record, { 'Processing Fee Link Token Hash': '', 'Processing Fee Link Expires At': '' });
}

function epfSanctionApp_(id) {
  id = String(id || '').trim();
  if (!id) throw new Error('Application ID is required.');
  const table = epfReadTable_(EPF_SANCTION_CFG.APPS, true);
  const record = table.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === id; });
  if (!record) throw new Error('Application ID not found in the existing Master Database.');
  const memberId = String(epfReadCell_(record, 'Member ID') || epfReadCell_(record, 'Applicant Member ID')).trim();
  const member = memberId ? epfGetMemberRecord_(memberId) : null;
  const get = function (names, fallback) {
    const list = Array.isArray(names) ? names : [names];
    for (let i = 0; i < list.length; i++) {
      const value = epfReadCell_(record, list[i]);
      if (value !== '' && value != null) return value;
    }
    if (member) {
      for (let j = 0; j < list.length; j++) {
        const value = epfReadCell_(member, list[j]);
        if (value !== '' && value != null) return value;
      }
    }
    return fallback || '';
  };
  const email = String(get(['Email ID', 'Email', 'Registered Borrower Email'])).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Registered borrower email is missing or invalid.');
  return {
    applicationId:id, memberId:memberId, email, applicationStatus:get(['Application Status']),
    employeeId:get(['Employee ID']), name:get(['Applicant Name', 'Full Name', 'Name']),
    designation:get(['Designation']), workplace:get(['Office / Regional Office', 'Workplace', 'Office']), mobile:get(['Mobile Number', 'Mobile']),
    loanType:epfSanctionIsFestival_(get(['Loan Type'])) ? 'Festival Advance' : String(get(['Loan Type']) || '').replace(/\s+/g, ' ').trim(), loanRequested:get(['Requested Loan Amount', 'Loan Requested', 'Requested Amount']), sanctionedAmount:Number(get(['Sanctioned Amount'])) || 0, emiAmount:Number(get(['Sanctioned EMI Amount', 'EMI Amount'])) || 0, requestedEmiAmount:Number(get(['Requested EMI Amount'])) || 0, repaymentMode:String(get(['Repayment Calculation Mode']) || '').trim(), processingFeeDue:Number(get(['Processing Fee Due'])) || 0, sanctionTreatment:String(get(['Sanction Treatment']) || '').trim(), rebondApprovedAtSanction:String(get(['Rebond Approved at Sanction']) || '').trim(), existingBalanceAppliedToRebond:Number(get(['Existing Balance Applied to Rebond'])) || 0, consolidatedLoanAmount:Number(get(['Consolidated Loan Amount'])) || 0, approvedNewMoney:Number(get(['Approved New Money'])) || 0, requestedMonths:Number(get(['Repayment Period (Months)'])) || 0, basicSalary:Number(get(['Basic Salary at Application'])) || 0, purpose:get(['Loan Purpose', 'Purpose']), specialLoanRequested:String(get(['Special Loan Requested']) || '').toLowerCase() === 'yes', specialLoanJustification:get(['Special Loan Justification']), specialLoanRequestedAmount:Number(get(['Special Loan Requested Amount'])) || 0, specialLoanStatus:String(get(['Special Loan Status']) || '').toUpperCase(), specialLoanApprovedAmount:Number(get(['Special Loan Approved Amount'])) || 0, specialLoanApprovalRemarks:get(['Special Loan Approval Remarks']), specialApprovalsNeeded:Number(get(['Special Approvals Needed'])) || 1, specialFirstApprovedBy:String(get(['Special First Approved By']) || '').trim(), specialFirstApprovedAmount:Number(get(['Special First Approved Amount'])) || 0, specialFirstApprovalRemarks:String(get(['Special First Approval Remarks']) || ''),
    nominee:get(['Nominee Name', 'Nominee']), nomineeRelation:get(['Nominee Relationship', 'Nominee Relation']),
    guarantor:get(['Surety Name', 'Guarantor'])
  };
}

function epfSanctionRow_(sh,id) {
  if (sh.getLastRow() < 2) return 0;
  const ids = sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat();
  const i = ids.findIndex(x => String(x).trim() === id);
  return i < 0 ? 0 : i+2;
}

function epfSanctionEnsureRow_(sh, app) {
  let n = epfSanctionRow_(sh,app.applicationId);
  if (!n) { n = sh.getLastRow()+1; sh.getRange(n,1).setValue(app.applicationId); }
  const saved = String(sh.getRange(n,16).getDisplayValue()).trim().toLowerCase();
  if (saved && saved !== app.email) throw new Error('Registered email differs from the existing dispatch register. Reconcile manually.');
  sh.getRange(n,16).setValue(app.email);
  return n;
}

function epfRegisterSanctionLetterDocument_(app, pdfUrl, adminUser, sanctionNo) {
  if (!app || !app.memberId || !app.applicationId || !pdfUrl) throw new Error('Member, application, and sanction PDF details are required to register the letter.');
  const headers=['Document ID','Member ID','Document Type','Document Name','File URL','Verification Status','Upload Date','Verified By','Remarks'];
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.DOCUMENTS)) {
    const created=epfGetSpreadsheet_().insertSheet(EPF_PORTAL_SHEETS.DOCUMENTS);
    created.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
    created.setFrozenRows(1);
  }
  const table=epfEnsureColumns_(EPF_PORTAL_SHEETS.DOCUMENTS,headers);
  const marker='Application ID '+app.applicationId;
  const fields={
    'Member ID':app.memberId,'Document Type':'Loan Sanction Letter',
    'Document Name':'Loan Sanction Letter - '+(sanctionNo||app.applicationId)+'.pdf',
    'File URL':pdfUrl,'Verification Status':'VERIFIED','Upload Date':new Date(),
    'Verified By':adminUser,'Remarks':'Official sanction letter dispatched. '+marker+(sanctionNo?' | Sanction No. '+sanctionNo:'')
  };
  const existing=table.records.find(function (row) {
    return String(epfReadCell_(row,'Member ID')).trim()===String(app.memberId).trim() &&
      epfNormalize_(epfReadCell_(row,'Document Type'))==='loansanctionletter' &&
      String(epfReadCell_(row,'Remarks')||'').indexOf(marker)>=0;
  });
  if (existing) epfSetRecordFields_(table,existing,fields);
  else epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS,Object.assign({'Document ID':epfNewId_('DOC')},fields));
}

function epfSanctionDate_(v,label) {
  if (!v) throw new Error(label + ' is required.');
  let d;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  d = m ? new Date(+m[1],+m[2]-1,+m[3],12,0,0) : new Date(v);
  if (isNaN(d.getTime())) throw new Error('Invalid ' + label + '.');
  return d;
}
function epfSanctionYes_(v) { return String(v || '').trim().toLowerCase() === 'yes'; }

/* Assign number once. Does not set sanction date. */
function epfSanctionAssignNumber_(applicationId) {
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_();
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const row = epfSanctionEnsureRow_(sh,app);
    const existing = String(sh.getRange(row,7).getDisplayValue()).trim();
    if (existing) return existing;
    const now = new Date();
    const y = +Utilities.formatDate(now,EPF_SANCTION_CFG.TZ,'yyyy');
    const m = +Utilities.formatDate(now,EPF_SANCTION_CFG.TZ,'M');
    const start = m >= 4 ? y : y-1;
    const prefix = 'EPF/HBL/SL/' + start + '-' + String(start+1).slice(-2) + '/';
    let max = 0;
    if (sh.getLastRow() >= 2) {
      sh.getRange(2,7,sh.getLastRow()-1,1).getDisplayValues().flat().forEach(v => {
        v = String(v || '').trim();
        if (v.startsWith(prefix)) {
          const n = Number(v.slice(prefix.length));
          if (Number.isInteger(n) && n > max) max = n;
        }
      });
    }
    const no = prefix + String(max+1).padStart(3,'0');
    sh.getRange(row,7).setValue(no);
    return no;
  } finally { lock.releaseLock(); }
}

function epfSanctionChecklistSheet_() {
  const ss = epfGetSpreadsheet_();
  let sh = ss.getSheetByName(EPF_SANCTION_CFG.CHECKLIST_SHEET);
  if (!sh) {
    sh = ss.insertSheet(EPF_SANCTION_CFG.CHECKLIST_SHEET);
    sh.getRange(1,1,1,8).setValues([[
      'Application ID','Loan Agreement-cum-Undertaking','ECS/NACH Mandate',
      'Nominee Acknowledgement','Utilisation Certificate','Other Documents',
      'Other Document Details','Last Date for Submission'
    ]]).setFontWeight('bold').setBackground('#102b4e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function epfSanctionGetChecklist_(applicationId) {
  const sh = epfSanctionChecklistSheet_();
  if (sh.getLastRow() < 2) return null;
  const ids = sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat();
  const i = ids.findIndex(x => String(x).trim() === applicationId);
  if (i < 0) return null;
  const r = sh.getRange(i+2,1,1,8).getValues()[0];
  const d = r[7] instanceof Date ? Utilities.formatDate(r[7],EPF_SANCTION_CFG.TZ,'yyyy-MM-dd') : '';
  return {agreement:epfSanctionYes_(r[1]),ecs:epfSanctionYes_(r[2]),nominee:epfSanctionYes_(r[3]),utilisation:epfSanctionYes_(r[4]),other:epfSanctionYes_(r[5]),otherText:String(r[6]||''),lastDate:d};
}

function epfSanctionSaveChecklist_(applicationId, data) {
  if (!data || typeof data !== 'object') throw new Error('Select the documents the member must submit after disbursement.');
  const selected = [!!data.agreement,!!data.ecs,!!data.nominee,!!data.utilisation,!!data.other];
  if (!selected.some(Boolean)) throw new Error('Select at least one document for the checklist.');
  const otherText = String(data.otherText||'').trim();
  if (data.other && !otherText) throw new Error('Specify the other document required.');
  const sh = epfSanctionChecklistSheet_();
  const ids = sh.getLastRow() >= 2 ? sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat() : [];
  const i = ids.findIndex(x => String(x).trim() === applicationId);
  const row = i < 0 ? sh.getLastRow()+1 : i+2;
  sh.getRange(row,1,1,8).setValues([[applicationId,selected[0]?'Yes':'No',selected[1]?'Yes':'No',selected[2]?'Yes':'No',selected[3]?'Yes':'No',selected[4]?'Yes':'No',otherText,'']]);
  return {agreement:selected[0],ecs:selected[1],nominee:selected[2],utilisation:selected[3],other:selected[4],otherText,lastDate:''};
}

function epfSaveSanctionChecklist(token, applicationId, data) {
  epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId);
  epfSanctionSaveChecklist_(app.applicationId,data);
  const sh = epfSanctionRegister_(), n = epfSanctionRow_(sh,app.applicationId);
  if (n) sh.getRange(n,15).clearContent();
  epfSanctionInvalidateApproverSignature_(app.applicationId);
  return 'Checklist and submission deadline saved. Generate a fresh combined PDF.';
}

function epfGetSanctionApplication(token, applicationId) {
  const admin = epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh,app.applicationId);
  const e = epfSanctionCheckEligibility_(app.applicationId);
  const memberEligibility = epfCalculateLoanEligibility_(app.memberId, app.basicSalary, app.applicationId);
  const maxRepaymentMonths = Math.min(84, Math.max(0, Number(memberEligibility.monthsToRetirement) - 1));
  const requestDecision = epfDetermineLoanRequestType_(app.memberId, memberEligibility, app.loanType);
  const requestType = requestDecision.type;
  const v = n ? sh.getRange(n,1,1,EPF_SANCTION_CFG.HEADERS.length).getValues()[0] : [];
  const approverSignature = epfSanctionCurrentSignature_(app.applicationId, n ? String(v[6] || '').trim() : '');
  const adminTable = epfAdminRows_(), adminRecord = adminTable.records.find(function (row) { return String(epfReadCell_(row, 'User ID') || epfReadCell_(row, 'Email ID') || '').trim() === admin.userId; });
  const adminName = adminRecord ? String(epfReadCell_(adminRecord, 'Full Name') || epfReadCell_(adminRecord, 'Display Name') || epfReadCell_(adminRecord, 'Name') || '').trim() : '';
  const adminDesignation = adminRecord ? String(epfReadCell_(adminRecord, 'Designation') || epfReadCell_(adminRecord, 'User Designation') || '').trim() : '';
  return {
    success:true, application:app, eligibility:e, physicalReceiptDate:n ? sh.getRange(n,3).getDisplayValue() : '',
    verificationDate:n ? sh.getRange(n,5).getDisplayValue() : '',
    verifiedBy:n ? sh.getRange(n,6).getDisplayValue() : '',
    sanctionNumber:n ? v[6] : '', sanctionDate:n ? sh.getRange(n,8).getDisplayValue() : '',
    amount:(n && Number(v[8])) ? v[8] : app.sanctionedAmount, rate:n ? v[9] : '', months:(n && Number(v[10])) ? v[10] : (epfSanctionIsFestival_(app.loanType) ? 1 : app.requestedMonths), emiAmount:app.emiAmount, requestedEmiAmount:app.requestedEmiAmount, repaymentMode:app.repaymentMode || (app.requestedEmiAmount ? 'Monthly EMI amount' : 'Term (months)'), maxRepaymentMonths:maxRepaymentMonths,
    moratorium:n ? v[11] : 'No', moratoriumMonths:n ? v[12] : 0,
    rebond:n ? v[13] : 'No', pdfUrl:n ? v[14] : '',
    approverSignature:approverSignature ? {name:approverSignature.name,designation:approverSignature.designation,capturedAt:approverSignature.capturedAt ? Utilities.formatDate(new Date(approverSignature.capturedAt), EPF_SANCTION_CFG.TZ, 'dd-MM-yyyy HH:mm:ss') : ''} : null,
    currentAdminName:adminName, currentAdminDesignation:adminDesignation,
    checklist:epfSanctionGetChecklist_(app.applicationId), memberReply:epfLoanReplyAdmin_(app.applicationId),
    dispatchStatus:n ? v[16] : '',
    loanSnapshot:{loanRequestType:requestType, latestLoanAvailedDate:requestDecision.latestLoanDate ? epfDateInputValue_(requestDecision.latestLoanDate) : '', eligibleAmount:memberEligibility.eligibleAmount, grossEligibleAmount:memberEligibility.grossEligibleAmount, existingRegularPrincipalOutstanding:memberEligibility.existingRegularPrincipalOutstanding, regularPrincipalAsOfDate:memberEligibility.regularPrincipalAsOfDate, existingRegularOutstanding:memberEligibility.existingRegularOutstanding, existingFestivalOutstanding:memberEligibility.existingFestivalOutstanding, shareCredit:memberEligibility.shareCredit, shareNote:memberEligibility.provisionalShareNote || '', basicSalary:memberEligibility.basicSalary, openLoanDues:epfGetMemberLoans_(app.memberId).filter(function (loan) { return !epfIsFestivalLoan_(loan) && epfNormalize_(epfReadCell_(loan, 'Loan Status')) === 'active'; }).map(function (loan) { return epfLoanDueSnapshot_(app.memberId, loan, new Date()); })}
  };
}

/* Receipt and verification are separate actions. */
function epfRecordSanctionDocumentReceipt(token, applicationId, receivedDate, remarks) {
  const admin = epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId);
  // The date is optional: without it nothing is marked as received.
  if (!String(receivedDate || '').trim()) {
    const note = String(remarks || '').trim();
    if (note) {
      const register = epfSanctionRegister_();
      register.getRange(epfSanctionEnsureRow_(register,app),21).setValue(note.slice(0,1000));
    }
    return (note ? 'Remark saved. ' : '') + 'No date entered, so no paper documents are marked as received. You can continue: the member has 30 days after the payout to submit the documents.';
  }
  const d = epfSanctionDate_(receivedDate,'physical receipt date');
  const sh = epfSanctionRegister_(), n = epfSanctionEnsureRow_(sh,app);
  sh.getRange(n,2).setValue('Yes');
  sh.getRange(n,3).setValue(d).setNumberFormat('dd-MM-yyyy');
  sh.getRange(n,4).setValue('No');
  sh.getRange(n,5,1,2).clearContent();
  sh.getRange(n,19).setValue(admin.userId);
  if (remarks !== undefined) sh.getRange(n,21).setValue(String(remarks).slice(0,1000));
  return 'Physical receipt recorded. Document verification is still pending.';
}

function epfVerifySanctionDocuments(token, applicationId, verifiedBy, remarks) {
  const admin = epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh,app.applicationId);
  if (!n || !epfSanctionYes_(sh.getRange(n,2).getValue()) || !sh.getRange(n,3).getValue()) {
    return 'No paper documents are recorded as received, so there is nothing to check yet. You can continue: the member has 30 days after the payout to submit the documents.';
  }
  const name = String(verifiedBy || admin.userId).trim();
  sh.getRange(n,4).setValue('Yes');
  sh.getRange(n,5).setValue(new Date()).setNumberFormat('dd-MM-yyyy HH:mm');
  sh.getRange(n,6).setValue(name);
  if (remarks !== undefined) sh.getRange(n,21).setValue(String(remarks).slice(0,1000));
  return 'Physical documents marked as verified.';
}

/* Sanction particulars. Any change invalidates the old PDF. */
function epfSaveSanctionDetails(token, d) {
  const admin = epfRequireAdmin_(token);
  if (!d || typeof d !== 'object') throw new Error('Sanction details are required.');
  const app = epfSanctionApp_(d.applicationId), sh = epfSanctionRegister_(), n = epfSanctionEnsureRow_(sh,app);
  const no = String(sh.getRange(n,7).getDisplayValue()).trim() || epfSanctionAssignNumber_(app.applicationId);
  const date = epfSanctionDate_(d.sanctionDate,'sanction date');
  const enteredAmount = Number(d.amount), rate = Number(d.rate);
  let amount = enteredAmount;
  let months = Number(d.months);
  const isFestival = epfSanctionIsFestival_(app.loanType);
  const mor = String(d.moratorium).toLowerCase() === 'yes';
  const morMonths = Number(d.moratoriumMonths || 0);
  const rebond = String(d.rebond).toLowerCase() === 'yes';
  if (!(amount > 0) || !Number.isFinite(amount)) throw new Error('Enter a valid sanctioned amount.');
  if (isFestival ? (rate !== 0 || months !== 1 || amount !== 23456) : (!(rate > 0 && rate <= 100) || !Number.isFinite(rate))) throw new Error(isFestival ? 'Festival Advance principal must be ₹23,456, with a one-time repayment of ₹24,000 between day 45 and day 48.' : 'Enter a valid interest rate.');
  if (isFestival && (mor || morMonths > 0 || rebond)) throw new Error('Festival Advance does not allow moratorium or rebond.');
  if (!isFestival && months === 84 && (mor || morMonths > 0 || rebond)) throw new Error('Moratorium and rebond are not permitted for 84-month loans.');
  if (!isFestival && months === 60 && mor && (!Number.isInteger(morMonths) || morMonths < 1)) throw new Error('Enter the approved moratorium period.');
  if (!mor && morMonths !== 0) throw new Error('Moratorium period must be zero when not approved.');
  const existingChecklist = epfSanctionGetChecklist_(app.applicationId);
  // Checklist documents are due within 30 days after disbursement; they do not set the pre-disbursement reply deadline.
  epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Application Status', 'Sanctioned Amount', 'Sanction Number', 'Sanction Date', 'Interest Rate', 'Repayment Period (Months)', 'Repayment Calculation Mode', 'Requested EMI Amount', 'Sanctioned EMI Amount', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Due Date', 'Sanctioned By']);
  const loanTable = epfReadTable_(EPF_SANCTION_CFG.APPS, true);
  const loanRecord = loanTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(app.applicationId).trim(); });
  const loanStatus = loanRecord ? epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(loanRecord, 'Application Status'))) : '';
  if (!loanRecord || ['processing', 'sanctionedpendingprocessingfee'].indexOf(loanStatus) < 0) throw new Error('Only an administrator-verified loan application awaiting sanction email can be edited here.');
  const existingDispatchRow = epfSanctionRow_(sh, app.applicationId);
  const existingDispatchStatus = existingDispatchRow ? String(sh.getRange(existingDispatchRow, 17).getDisplayValue()).trim().toUpperCase() : '';
  if (existingDispatchStatus === 'SENT' && sh.getRange(n,20).getDisplayValue() !== 'YES') throw new Error('Authorise the revision before saving revised terms.');
  if (existingDispatchStatus === 'DISPATCHING') throw new Error('Sanction email dispatch needs reconciliation before terms can be changed.');
  const submittedBasicSalary = Number(epfReadCell_(loanRecord, 'Basic Salary at Application')) || 0;
  const eligibility = epfCalculateLoanEligibility_(app.memberId, submittedBasicSalary, app.applicationId);
  const maximumRepaymentMonths = Math.min(84, Math.max(0, Number(eligibility.monthsToRetirement) - 1));
  const requested = Number(epfReadCell_(loanRecord, 'Requested Loan Amount')) || Number(epfReadCell_(loanRecord, 'Loan Requested')) || 0;
  const loanPolicy = !isFestival && epfLoanPolicyRecord_(loanRecord);
  const requestDecision = epfDetermineLoanRequestType_(app.memberId, eligibility, epfReadCell_(loanRecord, 'Loan Type'));
  if (rebond && requestDecision.type !== 'Rebond / Refinance') throw new Error('Rebond can be approved only when the automatic request type is Rebond / Refinance. For a Fresh or Additional request, select No.');
  // A non-rebond sanction is an Additional loan: its ceiling is the exact
  // remaining eligibility after the existing regular-loan balance. Only an
  // approved rebond can use the gross total eligibility.
  const sanctionEligibility = isFestival ? eligibility.grossEligibleAmount : (rebond ? epfLoanRebondLimit_(eligibility) : eligibility.eligibleAmount);
  const specialApproved = !isFestival && String(epfReadCell_(loanRecord, 'Special Loan Status') || '').toUpperCase() === 'APPROVED';
  const specialApprovedAmount = Math.min(1500000, Number(epfReadCell_(loanRecord, 'Special Loan Approved Amount')) || 0);
  if (isFestival && eligibility.hasActiveFestivalAdvance) throw new Error('This member already has an active Festival Advance. It must be repaid and closed before another can be sanctioned.');
  if (isFestival) {
    if (amount !== 23456 || amount > requested || amount > sanctionEligibility) throw new Error('Festival Advance principal must be ₹23,456 and within the member’s current eligibility.');
  } else {
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a positive sanctioned amount.');
    if (!Number.isInteger(amount)) throw new Error('Enter a whole-rupee sanctioned amount (without commas).');
    if (amount > requested) throw new Error('The sanctioned amount ₹' + amount.toLocaleString('en-IN') + ' exceeds the member’s requested amount ₹' + requested.toLocaleString('en-IN') + '.');
    if (specialApproved) {
      if (amount > specialApprovedAmount || amount > 1500000) throw new Error('The sanction exceeds the administrator-approved Special Loan amount or ₹15,00,000 Society ceiling.');
      if ((Number(epfReadCell_(loanRecord, 'Existing Loan Outstanding at Application')) || 0) + amount > 1500000 && requestDecision.type !== 'Rebond / Refinance') throw new Error('The approved consolidated exposure, including existing regular-loan outstanding, exceeds ₹15,00,000.');
    } else {
      const exactLimit = Math.max(0, Math.floor(Math.min(requested, sanctionEligibility, 1000000)));
      if (amount > exactLimit) amount = exactLimit;
      if (!(amount > 0)) throw new Error('The current eligible amount is ₹0. Reconcile the member’s shares, salary, service and existing loan balance before sanction.');
      if (amount > 1000000) throw new Error('The Society maximum sanction is ₹10,00,000.');
    }
    if (eligibility.openLoanCount >= 3 && !specialApproved) throw new Error('The member already has three countable regular-loan accounts. An explicitly approved Special Loan exception is required to relax this limit.');
  }
  const repaymentMode = isFestival ? 'Festival Advance' : String(d.repaymentMode || 'Term (months)').trim();
  let repaymentPlan = { months:1, emi:24000 };
  if (!isFestival) {
    eligibility.loanRequestType = requestDecision.type;
    eligibility.loanRequestReason = requestDecision.reason;
    eligibility.specialLoanRequested = String(epfReadCell_(loanRecord, 'Special Loan Requested') || '').toLowerCase() === 'yes';
    eligibility.specialLoanJustification = String(epfReadCell_(loanRecord, 'Special Loan Justification') || '');
    eligibility.specialLoanStatus = String(epfReadCell_(loanRecord, 'Special Loan Status') || '').toUpperCase();
    eligibility.specialLoanApprovedAmount = specialApprovedAmount;
    eligibility.annualInterestRate = rate;
  }
  const policyQuote = !isFestival ? epfLoanPolicyQuote_(eligibility, requested, amount, {mode:repaymentMode, months:months, emi:Number(d.emiAmount)}, rebond ? 'Yes' : 'No') : null;
  if (policyQuote && policyQuote.errors.length) throw new Error(policyQuote.errors.join(' '));
  if (policyQuote) { repaymentPlan = {months:policyQuote.repaymentMonths, emi:policyQuote.monthlyEmi}; months = repaymentPlan.months; }
  if (!isFestival && !policyQuote) {
    if (!(maximumRepaymentMonths > 0)) throw new Error('A valid retirement date is required to calculate the maximum repayment term.');
    if (repaymentMode === 'Monthly EMI amount') {
      repaymentPlan = epfLoanPlanFromEmi_(amount, rate, Number(d.emiAmount), maximumRepaymentMonths);
    } else if (repaymentMode === 'Term (months)') {
      if (!Number.isInteger(months) || months < 1 || months > maximumRepaymentMonths) throw new Error('Choose a whole-month term from 1 to ' + maximumRepaymentMonths + ', ending at least one month before retirement.');
      const emiPrincipal = rebond ? amount : (Number(eligibility.existingRegularOutstanding) || 0) + amount;
      repaymentPlan = { months:months, emi:epfRoundedLoanEmi_(emiPrincipal, rate, months) };
    } else throw new Error('Choose repayment by term or by monthly EMI.');
    months = repaymentPlan.months;
  }
  const roundedAmount = isFestival ? 23456 : amount;
  if (!(roundedAmount > 0)) throw new Error('Enter a valid sanctioned amount.');
  const processingFee = policyQuote ? policyQuote.processingFee : (isFestival ? 0 : Math.ceil(roundedAmount / 100000) * 100);
  if (policyQuote) {
    const policyFields = epfLoanPolicyFields_(policyQuote);
    policyFields['Sanction Amount Before Eligibility Adjustment'] = enteredAmount;
    policyFields['Sanction Adjustment Reason'] = amount < enteredAmount ? (rebond ? 'Adjusted to gross eligibility / Society maximum.' : 'Rebond not approved; treated as additional and adjusted to the exact remaining eligibility.') : '';
    policyFields['Consolidated Loan Amount'] = policyQuote.consolidatedAmount;
    policyFields['Approved New Money'] = policyQuote.approvedNewMoney;
    const policyTable = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, Object.keys(policyFields));
    epfSetRecordFields_(policyTable, loanRecord, policyFields);
  }
  const sharesNote = isFestival ? '' : epfWsSaveNeed_(loanRecord, eligibility, roundedAmount, rebond);
  // A fresh authenticated signature is required after every save of sanction terms.
  epfSanctionInvalidateApproverSignature_(app.applicationId);
  sh.getRange(n,7,1,8).setValues([[no,date,roundedAmount,rate,months,mor?'Yes':'No',morMonths,rebond?'Yes':'No']]);
  sh.getRange(n,8).setNumberFormat('dd-MM-yyyy');
  sh.getRange(n,9).setNumberFormat('#,##0.00');
  sh.getRange(n,10).setNumberFormat('0.00');
  sh.getRange(n,15).clearContent(); // old PDF no longer matches saved terms
  sh.getRange(n,19).setValue(admin.userId);
  epfSetRecordFields_(loanTable, loanRecord, {
    'Sanctioned Amount': roundedAmount,
    'Consolidated Loan Amount': policyQuote ? policyQuote.consolidatedAmount : roundedAmount,
    'Approved New Money': policyQuote ? policyQuote.approvedNewMoney : roundedAmount,
    'Sanction Treatment': policyQuote ? policyQuote.effectiveRequestType : (rebond ? 'Rebond / Refinance' : requestDecision.type),
    'Rebond Approved at Sanction': rebond ? 'Yes' : 'No',
    'Existing Balance Applied to Rebond': policyQuote ? policyQuote.rebondAmountApplied : 0,
    'Sanction Number': no, 'Sanction Date': date, 'Interest Rate': rate,
    'Repayment Period (Months)': months, 'Repayment Calculation Mode':repaymentMode,
    'Sanctioned EMI Amount':isFestival ? 24000 : repaymentPlan.emi, 'Processing Fee Due': processingFee,
    'Processing Fee Status': isFestival ? 'NOT APPLICABLE' : 'PENDING', 'Sanctioned By': admin.userId
  });
  SpreadsheetApp.flush();
  epfConfirmLoanApplicationStatusSaved_(app.applicationId, loanStatus);
  const savedRegister = sh.getRange(n, 1, 1, EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
  if (String(savedRegister[0] || '').trim() !== app.applicationId || String(savedRegister[6] || '').trim() !== no ||
      !(savedRegister[7] instanceof Date) || isNaN(savedRegister[7].getTime()) || Number(savedRegister[8]) !== roundedAmount ||
      Number(savedRegister[9]) !== rate || Number(savedRegister[10]) !== months) {
    throw new Error('Sanction terms were not confirmed in the sanction register. Reopen the application and check the register before retrying.');
  }
  const verifiedLoanRecord = epfReadTable_(EPF_SANCTION_CFG.APPS, true).records.find(function (row) {
    return String(epfReadCell_(row, 'Application ID') || '').trim() === app.applicationId;
  });
  if (!verifiedLoanRecord || Number(epfReadCell_(verifiedLoanRecord, 'Sanctioned Amount')) !== roundedAmount ||
      Number(epfReadCell_(verifiedLoanRecord, 'Interest Rate')) !== rate ||
      Number(epfReadCell_(verifiedLoanRecord, 'Repayment Period (Months)')) !== months) {
    throw new Error('Sanction terms were not confirmed on the loan application row. Reconcile that row before preparing the email.');
  }
  return {success:true,sanctionNumber:no,adjusted:amount < enteredAmount,enteredAmount:enteredAmount,sanctionedAmount:roundedAmount,message:'Sanction particulars saved for ₹' + roundedAmount.toLocaleString('en-IN') + (amount < enteredAmount ? ' after reducing the entered ₹' + enteredAmount.toLocaleString('en-IN') + ' to the exact remaining eligibility. ' : '. ') + 'Generate a fresh PDF for these terms.' + sharesNote};
}

function epfSanctionCheckEligibility_(applicationId) {
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh,app.applicationId);
  const checks = {
    physicalDocumentsReceived:true, documentsVerified:true, sanctionNumber:false,
    sanctionDate:false, sanctionedAmount:false, interestRate:false, repaymentPeriod:false,
    registeredEmail:!!app.email, loanConditions:false
  };
  if (!n) return {applicationId:app.applicationId,eligible:false,checks,message:'Dispatch register entry is pending.'};
  const r = sh.getRange(n,1,1,EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
  checks.sanctionNumber = !!String(r[6] || '').trim();
  checks.sanctionDate = r[7] instanceof Date && !isNaN(r[7].getTime());
  checks.sanctionedAmount = Number(r[8]) > 0;
  const appType = app.loanType;
  const festival = epfSanctionIsFestival_(appType);
  checks.interestRate = festival ? Number(r[9]) === 0 : Number(r[9]) > 0;
  const memberEligibility = epfCalculateLoanEligibility_(app.memberId, app.basicSalary, app.applicationId);
  const maxRepaymentMonths = Math.min(84, Math.max(0, Number(memberEligibility.monthsToRetirement) - 1));
  const repaymentMonths = Number(r[10]);
  checks.repaymentPeriod = festival ? repaymentMonths === 1 : Number.isInteger(repaymentMonths) && repaymentMonths >= 1 && repaymentMonths <= maxRepaymentMonths;
  const months = Number(r[10]), mor = epfSanctionYes_(r[11]), morM = Number(r[12] || 0), reb = epfSanctionYes_(r[13]);
  checks.loanConditions = festival ? !mor && morM===0 && !reb : !(months===84 && (mor || morM>0 || reb)) &&
    !(months===60 && mor && morM<=0) && !(!mor && morM>0);
  const eligible = Object.values(checks).every(Boolean);
  return {
    applicationId:app.applicationId, borrowerName:app.name, registeredEmail:app.email,
    sanctionNumber:r[6] || '', sanctionDate:checks.sanctionDate ? Utilities.formatDate(r[7],EPF_SANCTION_CFG.TZ,'dd-MM-yyyy') : '',
    sanctionedAmount:r[8] || '', interestRate:r[9] || '', repaymentMonths:r[10] || '',
    dispatchStatus:String(r[16] || 'NOT SENT'), eligible, checks,
    message:eligible ? 'Eligible for dispatch, subject to final review.' : 'Dispatch blocked. Complete all pending requirements.'
  };
}

function epfCheckSanctionDispatchEligibility(token, applicationId) {
  try { epfRequireAdmin_(token); return epfSanctionCheckEligibility_(applicationId); }
  catch (error) { return { applicationId: applicationId, eligible: false, checks: {}, message: error.message || 'Eligibility could not be checked.' }; }
}


/* Convert a numeric amount into Indian currency words. */
function epfSanctionAmountInWords_(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) throw new Error('Invalid amount for words.');
  const ones = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine',
    'Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen',
    'Eighteen','Nineteen'];
  const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  function underThousand(n) {
    let out = '';
    if (n >= 100) { out += ones[Math.floor(n/100)] + ' Hundred'; n %= 100; }
    if (n) {
      if (out) out += ' ';
      out += n < 20 ? ones[n] : tens[Math.floor(n/10)] + (n%10 ? ' ' + ones[n%10] : '');
    }
    return out;
  }
  function integerWords(n) {
    if (n === 0) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;
    if (crore) parts.push(underThousand(crore) + ' Crore');
    if (lakh) parts.push(underThousand(lakh) + ' Lakh');
    if (thousand) parts.push(underThousand(thousand) + ' Thousand');
    if (n) parts.push(underThousand(n));
    return parts.join(' ');
  }
  const rounded = Math.round(num * 100);
  const rupees = Math.floor(rounded / 100);
  const paise = rounded % 100;
  return 'Rupees ' + integerWords(rupees) +
    (paise ? ' and ' + integerWords(paise) + ' Paise' : '') + ' Only';
}

function epfGenerateSanctionLetterPdf(token, applicationId, checklistData) {
  const admin = epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh,app.applicationId);
  if (!n) throw new Error('Sanction register entry not found.');
  const r = sh.getRange(n,1,1,EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
  const checklist = checklistData ? epfSanctionSaveChecklist_(app.applicationId,checklistData) : epfSanctionGetChecklist_(app.applicationId);
  if (checklistData) sh.getRange(n,15).clearContent(); // invalidate a PDF made with an earlier checklist
  if (!checklist) throw new Error('Save the post-disbursement document checklist before generating the PDF.');
  const no = String(r[6] || '').trim(), date = r[7], amount = Number(r[8]), rate = Number(r[9]), months = Number(r[10]);
  const isFestival = epfSanctionIsFestival_(app.loanType);
  const memberEligibility = isFestival ? null : epfCalculateLoanEligibility_(app.memberId, app.basicSalary, app.applicationId);
  const approverSignature = epfSanctionCurrentSignature_(app.applicationId, no);
  if (!approverSignature) throw new Error('Capture the approving administrator’s digital signature in this application before generating the sanction letter.');
  if (approverSignature.userId !== admin.userId) throw new Error('The administrator who signed this sanction must remain the active administrator for PDF generation. Reopen the application and capture the approving administrator signature again.');
  if (!approverSignature.name || !approverSignature.designation) throw new Error('The approving administrator name and designation are missing. Capture the signature again with both fields filled.');
  try { DriveApp.getFileById(approverSignature.fileId).getBlob(); } catch (signatureError) { throw new Error('The approving administrator signature file is unavailable. Capture the signature again before generating the letter.'); }
  if (!no || !(date instanceof Date) || isNaN(date.getTime()) || !(amount>0)) {
    throw new Error('Save the sanction number, a valid sanction date, and a sanctioned amount before PDF generation.');
  }
  if (isFestival) {
    if (rate !== 0 || months !== 1 || amount !== 23456) throw new Error('For Festival Advance, save principal ₹23,456, zero interest, and the one-time 45–48 day repayment option before PDF generation. The repayment is ₹24,000.');
  } else {
    const maxRepaymentMonths = Math.min(84, Math.max(0, Number(memberEligibility.monthsToRetirement) - 1));
    if (!(rate>0) || !Number.isInteger(months) || months < 1 || months > maxRepaymentMonths) {
      throw new Error('For a regular loan, save a valid interest rate and a repayment term of 1 to ' + maxRepaymentMonths + ' months. The term must end at least one month before retirement.');
    }
    if (months===84 && (epfSanctionYes_(r[11]) || Number(r[12])>0 || epfSanctionYes_(r[13]))) throw new Error('84-month loans cannot have moratorium or rebond.');
  }
  const letterBalanceVersion = 'SANCTION-TREATMENT-ADJUSTED-AMOUNTS-2026-12-12';
  const oldUrl = String(r[14] || '').trim();
  if (oldUrl) {
    const id = oldUrl.match(/[-\w]{25,}/);
    if (id) try {
      const f = DriveApp.getFileById(id[0]);
      if (!f.isTrashed() && f.getMimeType()===MimeType.PDF && String(f.getDescription() || '').indexOf(letterBalanceVersion) >= 0) {
        return {success:true,reused:true,sanctionNumber:no,pdfUrl:f.getUrl()};
      }
    } catch(e) {}
  }
  const mor = epfSanctionYes_(r[11]), morM = Number(r[12] || 0), reb = epfSanctionYes_(r[13]);
  // Loan against deposit: one payment, no EMI (EasyLoanDeposit.js).
  const oneTime = !isFestival && epfEzKind_(app.loanType) === 'DEPOSIT';
  const emi = isFestival ? 24000 : (Number(app.emiAmount) || epfRoundedLoanEmi_(amount, rate, months));
  const existingRegularBalance = Math.max(0, Number(memberEligibility && memberEligibility.existingRegularOutstanding) || 0);
  const sanctionTreatment = isFestival ? 'Festival Advance — separate rules' : (app.sanctionTreatment || (reb ? 'Rebond / Refinance' : (existingRegularBalance > 0 ? 'Additional loan — same-type balance carried into the new account' : 'Fresh loan')));
  const balanceAppliedToRebond = reb ? Math.max(0, Number(app.existingBalanceAppliedToRebond) || existingRegularBalance) : 0;
  const newMoney = isFestival ? amount : (Number(app.approvedNewMoney) > 0 ? Number(app.approvedNewMoney) : Math.max(0, amount - balanceAppliedToRebond));
  const consolidatedForEmi = isFestival ? amount : (Number(app.consolidatedLoanAmount) > 0 ? Number(app.consolidatedLoanAmount) : (reb ? amount : existingRegularBalance + amount));
  const processingFeeDue = isFestival ? 0 : Math.ceil((reb ? amount : newMoney) / 100000) * 100;
  const spellCap = isFestival ? amount : (app.specialLoanStatus === 'APPROVED' ? 800000 : 500000);
  const firstSpellAmount = Math.min(newMoney, spellCap);
  const secondSpellAmount = Math.max(0, newMoney - firstSpellAmount);
  const fmt = x => Number(x).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const dateText = Utilities.formatDate(date,EPF_SANCTION_CFG.TZ,'dd-MM-yyyy');
  const doc = epfDocumentCreate_('Sanction Letter '+no);
  const b = doc.getBody();
  b.clear();
  b.setMarginTop(42).setMarginBottom(42).setMarginLeft(52).setMarginRight(52);

  const navy = '#17365D';
  const muted = '#5B6573';
  const center = DocumentApp.HorizontalAlignment.CENTER;

  const nameP = b.appendParagraph('THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED');
  nameP.setAlignment(center);
  nameP.setSpacingAfter(3);
  nameP.editAsText().setBold(true).setFontSize(15).setForegroundColor(navy);

  const addressP = b.appendParagraph('Navanagar, Hubballi – 580025');
  addressP.setAlignment(center);
  addressP.setSpacingAfter(14);
  addressP.editAsText().setFontSize(9).setForegroundColor(muted);

  const titleP = b.appendParagraph('LOAN SANCTION LETTER');
  titleP.setAlignment(center);
  titleP.setSpacingBefore(5).setSpacingAfter(14);
  titleP.editAsText().setBold(true).setFontSize(14).setForegroundColor(navy);

  const meta = b.appendTable([
    ['Sanction No.: '+no, 'Date: '+dateText]
  ]);
  meta.setBorderWidth(0);
  meta.getCell(0,0).editAsText().setBold(true).setFontSize(9);
  meta.getCell(0,1).editAsText().setBold(true).setFontSize(9);
  meta.getCell(0,1).getParentRow().getCell(1).setWidth(190);

  b.appendParagraph('To,').setSpacingBefore(10).setSpacingAfter(2);
  const borrowerP = b.appendParagraph(app.name||'');
  borrowerP.editAsText().setBold(true).setFontSize(11);
  b.appendParagraph([app.designation,app.workplace].filter(Boolean).join('\n')).setSpacingAfter(10);

  const subject = b.appendParagraph('Subject: Sanction of loan – reg.');
  subject.editAsText().setBold(true).setFontSize(10);
  const intro = b.appendParagraph('With reference to your loan application bearing Application ID '+app.applicationId+', the competent authority has sanctioned the loan on the following terms and conditions:');
  intro.setSpacingAfter(9);

  const sanctionRows = [
    ['PARTICULARS','SANCTION DETAILS'],
    ['Sanction treatment',sanctionTreatment],
    ['Sanctioned Loan Amount','Rs. '+fmt(amount)],
    ['Amount in Words',epfSanctionAmountInWords_(amount)],
    ['Existing balance applied to rebond',isFestival?'Not applicable':(reb?'Rs. '+fmt(balanceAppliedToRebond):'Rs. 0.00 applied to rebond; same-type principal is carried forward for repayment')],
    ['Net new money / disbursement',isFestival?'Rs. '+fmt(amount):'Rs. '+fmt(newMoney)],
    ['Consolidated amount for EMI',isFestival||oneTime?'Not applicable':(reb?'Rs. '+fmt(consolidatedForEmi)+' (rebond total)':'Rs. '+fmt(consolidatedForEmi)+' (existing balance plus this sanction)')],
    ['First disbursement spell',isFestival?'Not applicable':'Rs. '+fmt(firstSpellAmount)+' (maximum Rs. '+fmt(spellCap)+')'],
    ['Second spell',isFestival?'Not applicable':(secondSpellAmount > 0 ? 'Rs. '+fmt(secondSpellAmount)+' may be considered after 30 complete days from first disbursement, in the same application and loan account.' : 'No second spell amount remains.')],
    ['Processing Fee Due',isFestival?'Not applicable for Festival Advance':'Rs. '+fmt(processingFeeDue)+' (Rs. 100 per Rs. 1 lakh or part thereof, based on '+(reb?'rebond total':'new sanctioned money')+')'],
    [isFestival?'Festival Advance fixed charge':'Rate of Interest',isFestival?'₹544 included in the one-time repayment':' '+rate.toFixed(2)+'% per annum ('+(oneTime?'simple interest, only for the days used':'reducing balance')+')'],
    ['Repayment Period',isFestival?'One-time payment on day 45; grace through day 48':oneTime?'One payment within '+epfEzMonthWords_(months)+' from the date of disbursement':months+' months'],
    [isFestival?'One-time Repayment Amount':oneTime?'Amount due on the last day (indicative)':'Indicative Monthly EMI','Rs. '+fmt(emi)],
    [isFestival||oneTime?'Repayment Amount in Words':'EMI in Words',epfSanctionAmountInWords_(emi)],
    ['Moratorium',mor?'Approved – '+morM+' months':'Not approved'],
    ['Rebond Facility',reb?'Approved, subject to approved conditions':'Not approved — treated as Additional; existing balance is not deducted from this sanction']
  ];
  if (app.specialLoanStatus === 'APPROVED') {
    sanctionRows.push(['Special Loan exception','Approved by Society administrator up to ₹' + Number(app.specialLoanApprovedAmount || 0).toLocaleString('en-IN') + '; maximum per spell ₹8,00,000']);
    sanctionRows.push(['Special approval authority / reason',String(app.specialLoanApprovalRemarks || 'See recorded Special Loan approval in the Society register.')]);
  }
  const t=b.appendTable(sanctionRows);
  t.setBorderWidth(0.75);
  for (let ri=0; ri<t.getNumRows(); ri++) {
    const row=t.getRow(ri);
    for (let ci=0; ci<row.getNumCells(); ci++) {
      const cell=row.getCell(ci);
      cell.setPaddingTop(6).setPaddingBottom(6).setPaddingLeft(7).setPaddingRight(7);
      cell.editAsText().setFontSize(9);
      if (ri===0) {
        cell.setBackgroundColor(navy);
        cell.editAsText().setBold(true).setForegroundColor('#FFFFFF');
      } else if (ri%2===0) {
        cell.setBackgroundColor('#F1F5F9');
      }
    }
  }
  t.setColumnWidth(0,205);
  t.setColumnWidth(1,270);

  const openLoans = epfGetMemberLoans_(app.memberId);
  const outstandingRows = [['EXISTING OPEN LOAN ACCOUNT', 'OUTSTANDING AT SANCTION']];
  const regularOpenLoans = openLoans.filter(function (loan) { return !epfIsFestivalLoan_(loan); });
  const festivalOpenLoans = openLoans.filter(epfIsFestivalLoan_);
  const regularOutstanding = memberEligibility
    ? Math.max(0, Number(memberEligibility.existingRegularOutstanding) || 0)
    : regularOpenLoans.reduce(function (sum, loan) { return sum + epfLoanOutstandingAmount_(loan); }, 0);
  const festivalOutstanding = festivalOpenLoans.reduce(function (sum, loan) { return sum + epfLoanOutstandingAmount_(loan); }, 0);
  if (!openLoans.length) {
    outstandingRows.push(['No open loan account', 'Rs. 0.00']);
  } else {
    openLoans.forEach(function (loan) {
      const accountId = String(epfReadCell_(loan, 'Loan Account ID') || 'Loan account') + ' (' + String(epfReadCell_(loan, 'Loan Type') || 'Loan') + ')';
      const principal = Number(epfReadCell_(loan, 'Outstanding Principal') || epfReadCell_(loan, 'Principal Outstanding')) || 0;
      const interest = Number(epfReadCell_(loan, 'Outstanding Interest')) || 0;
      const penalty = Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0;
      outstandingRows.push([accountId, 'Rs. '+fmt(principal+interest+penalty)+' (Principal '+fmt(principal)+', Interest '+fmt(interest)+', Penalty '+fmt(penalty)+')']);
    });
  }
  if (memberEligibility && Number(memberEligibility.legacyLoanOutstanding) > 0) {
    const legacyDate = memberEligibility.legacyLoanAsOfDate
      ? Utilities.formatDate(new Date(memberEligibility.legacyLoanAsOfDate), EPF_SANCTION_CFG.TZ, 'dd-MM-yyyy')
      : 'date not recorded';
    outstandingRows.push(['Tally opening principal carried in Members (as of '+legacyDate+')', 'Rs. '+fmt(memberEligibility.legacyLoanOutstanding)]);
  }
  outstandingRows.push(['Existing regular-loan outstanding (deducted from regular eligibility)', 'Rs. '+fmt(regularOutstanding)]);
  outstandingRows.push(['Festival Advance outstanding (kept separate; excluded from regular-loan eligibility)', 'Rs. '+fmt(festivalOutstanding)]);
  if (!isFestival) {
    outstandingRows.push(['Regular eligibility before existing-loan deduction', 'Rs. '+fmt(Number(memberEligibility.grossEligibleAmount) || 0)]);
    outstandingRows.push(['Regular eligibility after existing-loan deduction', 'Rs. '+fmt(Number(memberEligibility.eligibleAmount) || 0)]);
    outstandingRows.push(['Combined regular exposure after this sanction', 'Rs. '+fmt(regularOutstanding+amount)]);
  }
  const outstandingTable = b.appendTable(outstandingRows);
  outstandingTable.setBorderWidth(0.75);
  for (let ri=0; ri<outstandingTable.getNumRows(); ri++) {
    const row=outstandingTable.getRow(ri);
    for (let ci=0; ci<row.getNumCells(); ci++) {
      const cell=row.getCell(ci);
      cell.setPaddingTop(6).setPaddingBottom(6).setPaddingLeft(7).setPaddingRight(7);
      cell.editAsText().setFontSize(8);
      if (ri===0) { cell.setBackgroundColor(navy); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); }
      else if (ri%2===0) cell.setBackgroundColor('#F1F5F9');
    }
  }
  outstandingTable.setColumnWidth(0,205);
  outstandingTable.setColumnWidth(1,270);

  const note=b.appendParagraph(isFestival ? 'Festival Advance principal is ₹23,456 and the one-time repayment is ₹24,000 on the 45th day after disbursement, including a fixed charge of ₹544. Payment may be made through day 48; thereafter a late charge of ₹100 per day applies only to the extent authorised by the Society’s registered Bye-laws and the executed loan terms.' : oneTime ? 'Note: This loan is repaid in one payment. If it is repaid before the last day, interest is charged only up to the day of payment.' : 'Note: The monthly EMI is calculated for the approved term and rounded up to the nearest ₹100. The final instalment is adjusted to clear the remaining balance and may be lower than the monthly EMI. Any approved moratorium-related interest adjustment shall be reflected in the repayment schedule.');
  note.setSpacingBefore(8).setSpacingAfter(12);
  note.editAsText().setItalic(true).setFontSize(8).setForegroundColor(muted);
  const termsHeading=b.appendParagraph('TERMS AND CONDITIONS');
  termsHeading.setSpacingBefore(10).setSpacingAfter(6);
  termsHeading.editAsText().setBold(true).setFontSize(12).setForegroundColor(navy);
  [
    '1. The sanctioned loan shall be utilised only for the purpose stated in the application and approved by the Society.',
    isFestival ? '2. Festival Advance disbursement is subject to the administrator’s direct decision and the applicable Society checks.' : '2. The regular-loan processing fee shown in the sanction email must be paid within 7 days of that email and verified by the Society before disbursement. No separate in-app acceptance or signed undertaking is required before disbursement.',
    '3. All documents marked in the annexure must be uploaded through the Member Portal within 30 days from the date of disbursement. For each day of delay from the 31st day a charge of ₹100 is levied. The member may request its waiver; the amount decided by the Society is paid as a separate payment.',
    '4. Interest shall accrue during any approved moratorium. Accrued interest shall be adjusted in subsequent instalments in accordance with the approved repayment schedule.',
    '5. Any approved rebond facility shall be governed by conditions duly approved by the Society.',
    '6. The borrower shall comply with the registered Bye-laws, applicable provisions of the Karnataka Co-operative Societies Act, 1959, Rules and duly approved resolutions.',
    '7. The final repayment schedule issued by the Society shall govern actual instalment obligations.',
    isFestival ? '8. Disbursement is subject to the applicable Society checks.' : '8. The Society records disbursement only after the processing-fee receipt is verified and the administrator enters the transfer details.',
    '9. If an instalment is missed, the Society may issue a written reminder or demand and allow the response or cure period required by the applicable registered Bye-laws and law. Any late charge, salary deduction, set-off, surety claim or other recovery step must be supported by the applicable Bye-laws, the executed loan documents and the required legal procedure. This letter does not itself authorise a deduction, seizure or recovery method not otherwise permitted.',
    isFestival ? '10. For this Festival Advance, principal of ₹23,456 and the one-time repayment of ₹24,000 are due on day 45 after disbursement. Payment through day 48 is allowed; the stated additional late charge of ₹100 per day thereafter applies only to the extent authorised by the Society’s registered Bye-laws and the executed loan terms.' : oneTime ? '10. This loan is given against the member’s own fixed deposit with the Society. If it is not repaid by the last day, or if the member has chosen repayment from the deposit, the loan and its interest are adjusted with that deposit. The Society has a charge on the deposit and may set the debt off against it under section 35 of the Karnataka Co-operative Societies Act, 1959.' : ''
  ].filter(Boolean).forEach(x=>b.appendParagraph(x));
  b.appendParagraph('For The Employees’ Provident Fund Staff Co-operative Credit Society Limited').setSpacingBefore(14);
  epfAppendSanctionApproverSignatureBox_(b, 'APPROVING ADMINISTRATOR', approverSignature);
  const ackHeading=b.appendParagraph('IMPORTANT NEXT STEPS');
  ackHeading.setSpacingBefore(16).setSpacingAfter(6);
  ackHeading.editAsText().setBold(true).setFontSize(12).setForegroundColor(navy);
  b.appendParagraph(isFestival ? 'Festival Advance will proceed under the administrator’s direct disbursement or rejection decision. Upload all documents listed in the annexure through the Member Portal within 30 days after disbursement. From the 31st day ₹100 is charged for each day of delay, paid separately after the Society decides any waiver request.' : 'Pay and intimate the processing fee within 7 days of the sanction email. The Society must verify the receipt before the administrator records disbursement. Upload all documents marked in the annexure through the Member Portal within 30 days after disbursement. From the 31st day ₹100 is charged for each day of delay, paid separately after the Society decides any waiver request. No additional in-app acceptance or signed undertaking is required before disbursement.');

  // Separate checklist annexure as the final page(s) of the same PDF.
  b.appendPageBreak();
  const annexTitle=b.appendParagraph('ANNEXURE – DOCUMENTS AND DETAILS REQUIRED');
  annexTitle.setAlignment(center).setSpacingAfter(12);
  annexTitle.editAsText().setBold(true).setFontSize(13).setForegroundColor(navy);
  const annexMeta=b.appendTable([
    ['Sanction No.: '+no,'Sanction Date: '+dateText],
    ['Application ID: '+app.applicationId,'Document deadline: 30 days after disbursement']
  ]);
  annexMeta.setBorderWidth(0.5);
  annexMeta.getCell(0,0).editAsText().setBold(true).setFontSize(9);
  annexMeta.getCell(0,1).editAsText().setBold(true).setFontSize(9);
  annexMeta.getCell(1,0).editAsText().setFontSize(9);
  annexMeta.getCell(1,1).editAsText().setBold(true).setFontSize(9);
  const borrowerLine=b.appendParagraph('Name of the Member/Borrower: '+(app.name||''));
  borrowerLine.setSpacingBefore(10).setSpacingAfter(8);
  borrowerLine.editAsText().setBold(true).setFontSize(10);
  const checklistRows=[['Sl. No.','Particulars of Documents','Required']];
  const checklistItems=[
    ['1.','Additional loan-agreement copy, if requested by the Society after disbursement',checklist.agreement],
    ['2.','ECS/NACH Mandate duly completed and signed',checklist.ecs],
    ['3.','Additional nominee acknowledgement, only if required by the Society’s approved rules',checklist.nominee],
    ['4.','Utilisation Certificate duly completed and signed',checklist.utilisation],
    ['5.','Other document(s): '+(checklist.otherText||''),checklist.other]
  ];
  checklistItems.forEach(x=>{ if(x[2]) checklistRows.push([x[0],x[1],'☑']); });
  const annexTable=b.appendTable(checklistRows);
  annexTable.setBorderWidth(0.75);
  for(let ri=0;ri<annexTable.getNumRows();ri++){
    const row=annexTable.getRow(ri);
    for(let ci=0;ci<row.getNumCells();ci++){
      const cell=row.getCell(ci); cell.setPaddingTop(7).setPaddingBottom(7).setPaddingLeft(6).setPaddingRight(6);
      cell.editAsText().setFontSize(9);
      if(ri===0){cell.setBackgroundColor(navy);cell.editAsText().setBold(true).setForegroundColor('#FFFFFF');}
      else if(ri%2===0) cell.setBackgroundColor('#F1F5F9');
    }
  }
  annexTable.setColumnWidth(0,48); annexTable.setColumnWidth(1,390); annexTable.setColumnWidth(2,55);
  const due=b.appendParagraph('DOCUMENT SUBMISSION DEADLINE: WITHIN 30 DAYS AFTER DISBURSEMENT');
  due.setSpacingBefore(14).setSpacingAfter(10); due.editAsText().setBold(true).setFontSize(11).setForegroundColor(navy);
  b.appendParagraph('Instructions to the Borrower').editAsText().setBold(true).setFontSize(10);
  [
    isFestival ? '1. Upload all documents marked above through the Member Portal within 30 days after disbursement. From the 31st day ₹100 is charged for each day of delay, paid separately after the Society decides any waiver request.' : '1. Upload all documents marked above through the Member Portal within 30 days after disbursement. From the 31st day ₹100 is charged for each day of delay, paid separately after the Society decides any waiver request. The processing fee is due within 7 days of the sanction email and must be verified before disbursement.',
    '2. All applicable documents must be duly completed and signed wherever required.',
    '3. Documents submitted shall be subject to verification and acceptance by the Society.',
    '4. The Society will verify the post-disbursement documents after receipt. Late or missing documents will be referred to the Society for follow-up under its approved rules.'
  ].forEach(x=>b.appendParagraph(x).setSpacingAfter(4));
  b.appendParagraph('ACKNOWLEDGEMENT BY THE BORROWER').setSpacingBefore(12).editAsText().setBold(true).setFontSize(10).setForegroundColor(navy);
  b.appendParagraph('Upload all documents marked above only through the Member Portal within 30 days after disbursement. For late uploads, the app calculates the charge of ₹100 a day from the 31st day; it is paid separately after the Society decides any waiver request.').setSpacingAfter(12);
  epfAppendSignatureBox_(b, 'BORROWER ACKNOWLEDGEMENT', app.name || '____________________________', 'Member / Borrower');
  b.appendParagraph('For The Employees’ Provident Fund Staff Co-operative Credit Society Limited').setSpacingBefore(18).editAsText().setBold(true);
  epfAppendSanctionApproverSignatureBox_(b, 'APPROVING ADMINISTRATOR', approverSignature);
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folders=epfDriveFoldersByName_(EPF_SANCTION_CFG.FOLDER), folder=folders.hasNext()?folders.next():epfDriveCreateFolder_(EPF_SANCTION_CFG.FOLDER);
  const docFile=DriveApp.getFileById(doc.getId());
  const pdf=folder.createFile(docFile.getAs(MimeType.PDF).setName('Sanction Letter - '+no+'.pdf'));
  pdf.setDescription(letterBalanceVersion);
  folder.addFile(docFile); DriveApp.getRootFolder().removeFile(docFile);
  // Keep the draft PDF private; the explicit sanction dispatch emails it as an attachment.
  sh.getRange(n,15).setValue(pdf.getUrl());
  return {success:true,reused:false,sanctionNumber:no,pdfUrl:pdf.getUrl(),indicativeEmi:emi};
}

function epfSanctionEmailContent_(app, sanctionNo, sanctionedAmount, dispatchAt) {
  const isFestival = epfSanctionIsFestival_(app.loanType);
  const processingFee = isFestival ? 0 : Math.ceil(sanctionedAmount / 100000) * 100;
  const feeDeadline = new Date(dispatchAt.getFullYear(), dispatchAt.getMonth(), dispatchAt.getDate() + 7, 23, 59, 59, 999);
  const feeDeadlineText = Utilities.formatDate(feeDeadline, EPF_SANCTION_CFG.TZ, 'dd MMMM yyyy');
  const dispatchDateText = Utilities.formatDate(dispatchAt, EPF_SANCTION_CFG.TZ, 'dd MMMM yyyy');
  const memberPortalUrl = ScriptApp.getService().getUrl() || '';
  const regularPaymentInstructions = 'The processing fee must be paid by ' + feeDeadlineText + ' (within 7 days of this email). To intimate payment, open the Member Portal' + (memberPortalUrl ? ': ' + memberPortalUrl : '') + ', sign in, then open My Loans → Track Loan Application and select Submit processing-fee payment. Enter the payment date, mode, transaction reference and proof. The Society will verify the receipt before disbursement; no separate in-app acceptance or signed undertaking is required before disbursement.\n';
  const specialNotice = app.specialLoanStatus === 'APPROVED' ? 'Special Loan exception: the Society recorded an exceptional approval of ₹' + Number(app.specialLoanApprovedAmount || 0).toLocaleString('en-IN') + '. The authorised maximum per disbursement spell is ₹8,00,000; the second spell remains subject to 30 complete days and the sanctioned terms. Approval reason: ' + String(app.specialLoanApprovalRemarks || 'Recorded in the Society approval register.') + '\n\n' : '';
  const body = 'Date: ' + dispatchDateText + '\nSanction No.: ' + sanctionNo + '\nApplication ID: ' + app.applicationId + '\nSanctioned amount: ₹' + sanctionedAmount.toLocaleString('en-IN') + '\n' + (isFestival ? 'Processing fee: Not applicable for Festival Advance.\n' : 'Processing fee payable: ₹' + processingFee.toLocaleString('en-IN') + ' (₹100 per ₹1 lakh or part thereof)\nPayment deadline: ' + feeDeadlineText + '\n') + '\nDear ' + (app.name || 'Member') + ',\n\nSubject: Sanction of loan\n\nWith reference to your loan application, please find attached the Society’s sanction letter and document checklist. The letter sets out the sanctioned terms and repayment conditions. All documents marked in the checklist must be uploaded through the Member Portal within 30 days after disbursement. From the 31st day a charge of ₹100 a day applies; the app calculates it, and it is paid separately after the Society decides any waiver request.\n\n' + specialNotice + (isFestival ? 'No processing fee is payable for this Festival Advance. The administrator will process the disbursement decision under the Society’s direct Festival Advance procedure.\n' : regularPaymentInstructions) + '\nFor assistance, contact the Society office and quote the Application ID above.\n\nYours faithfully,\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nAuthorised Signatory\nNavanagar, Hubballi – 580025';
  return { subject: 'Loan sanction letter – ' + sanctionNo, body: body, feeDeadline: feeDeadline, feeDeadlineText: isFestival ? 'Not applicable' : feeDeadlineText };
}

function epfSanctionPreviewFingerprint_(row, checklist, app) {
  return JSON.stringify({
    applicationId: app && app.applicationId || '', memberId: app && app.memberId || '',
    email: app && app.email || '', loanType: app && app.loanType || '',
    requestedAmount: app && app.loanRequested || '',
    sanctionNumber: String(row[6] || ''),
    sanctionDate: row[7] instanceof Date ? row[7].getTime() : String(row[7] || ''),
    amount: Number(row[8]) || 0, rate: Number(row[9]) || 0, months: Number(row[10]) || 0, emiAmount:Number(app && app.emiAmount) || 0,
    processingFeeDue: Number(app && app.processingFeeDue) || 0,
    moratorium: String(row[11] || ''), moratoriumMonths: Number(row[12]) || 0,
    rebond: String(row[13] || ''), pdfUrl: String(row[14] || ''), checklist: checklist
  });
}

function epfGetSanctionEmailPreview(token, applicationId) {
  try {
    epfRequireAdmin_(token);
    const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), n = epfSanctionRow_(sh, app.applicationId);
    if (!n) throw new Error('Save the sanction terms before preparing the email preview.');
    const eligibility = epfSanctionCheckEligibility_(app.applicationId);
    if (!eligibility.eligible) throw new Error(eligibility.message);
    const checklist = epfSanctionGetChecklist_(app.applicationId);
    if (!checklist) throw new Error('Save the post-disbursement document checklist before preparing the preview.');
    const row = sh.getRange(n, 1, 1, EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
    const pdfUrl = String(row[14] || '').trim();
    if (!pdfUrl) throw new Error('Generate the sanction PDF before preparing the email preview.');
    const dispatchStatus = String(row[16] || '').trim().toUpperCase();
    const resend = String(row[19] || '').trim().toUpperCase() === 'YES';
    if (dispatchStatus === 'DISPATCHING') throw new Error('The previous email result needs reconciliation. Check Sent mail before preparing another preview.');
    if (dispatchStatus === 'SENT' && !resend) throw new Error('This sanction letter was already sent. Record an authorised resend before preparing another email.');
    if (!['', 'FAILED', 'SENT'].includes(dispatchStatus)) throw new Error('Dispatch status requires manual review before a new preview.');
    const sanctionNo = String(row[6] || '').trim();
    const amount = Number(row[8]) || 0;
    const previewAt = new Date();
    const content = epfSanctionEmailContent_(app, sanctionNo, amount, previewAt);
    if (resend) content.subject = 'Revised: ' + content.subject;
    let feePaymentLink = null;
    const easyFeeWaiting = epfEzFeeWaitingText_(app.applicationId);
    if (easyFeeWaiting) throw new Error(easyFeeWaiting);
    const verifiedFeeCredit = epfSanctionIsFestival_(app.loanType) ? 0 : epfPaymentCreditBalance_(app.memberId, 'Loan Processing Fee', app.applicationId);
    const processingFeeDue = epfSanctionIsFestival_(app.loanType) ? 0 : Math.max(0, Number(app.processingFeeDue) || 0);
    const feePayableNow = Math.max(0, Math.round((processingFeeDue - verifiedFeeCredit) * 100) / 100);
    if (!epfSanctionIsFestival_(app.loanType)) {
      if (epfNormalize_(app.applicationStatus) === 'processingfeereceived') {
        content.body += '\n\nProcessing-fee status\nThe Society records the processing fee as paid or covered by a verified member credit. No further processing-fee payment is due for this application.';
      } else if (verifiedFeeCredit > 0) {
        content.body += '\n\nVerified member credit\nA prior verified Loan Processing Fee credit of ₹' + verifiedFeeCredit.toLocaleString('en-IN') + ' will be applied to the current processing-fee balance. The amount currently payable after that credit is ₹' + feePayableNow.toLocaleString('en-IN') + '.';
      }
      if (feePayableNow > 0) {
        feePaymentLink = epfCreateLoanFeePaymentLink_(app.applicationId, content.feeDeadline);
        content.body += '\n\nProcessing-fee payment intimation\nAfter applying any verified member credit, the amount currently payable is ₹' + feePayableNow.toLocaleString('en-IN') + '. Upload your receipt, or give the payment date, mode and reference, using this secure link (no member login is required):\n' + feePaymentLink.url + '\nThis private link is for this application only; please do not forward it. It expires on ' + content.feeDeadlineText + '. Your intimation will remain subject to Society verification.';
      } else if (epfNormalize_(app.applicationStatus) !== 'processingfeereceived') {
        content.body += '\n\nNo additional processing-fee payment is needed. The verified member credit covers the fee balance; the Society will record that adjustment when the sanction is dispatched.';
      }
    }
    const previewId = Utilities.getUuid();
    const snapshot = {
      previewId: previewId, applicationId: app.applicationId, recipient: app.email,
      sanctionNumber: sanctionNo, sanctionedAmount: amount, subject: content.subject,
      body: content.body, feeDeadline: content.feeDeadline.toISOString(),
      feeDeadlineText: content.feeDeadlineText, dispatchAt: previewAt.toISOString(),
      feeCreditAvailable: verifiedFeeCredit, feePayableNow: feePayableNow,
      feePaymentLinkHash: feePaymentLink ? feePaymentLink.hash : '',
      pdfUrl: pdfUrl, fingerprint: epfSanctionPreviewFingerprint_(row, checklist, app)
    };
    epfUserCache_().put('EPF_SANCTION_PREVIEW_' + app.applicationId, JSON.stringify(snapshot), 1800);
    return { success: true, previewId: previewId, applicationId: app.applicationId, recipient: app.email, sanctionNumber: sanctionNo, subject: content.subject, body: content.body, feeDeadline: content.feeDeadlineText, dispatchAt: Utilities.formatDate(previewAt, EPF_SANCTION_CFG.TZ, 'dd MMMM yyyy HH:mm'), pdfUrl: pdfUrl, expiresInMinutes: 30 };
  } catch (error) { return { success: false, message: error.message || 'Sanction email preview could not be prepared.' }; }
}

function epfCancelSanctionEmailPreview(token, applicationId, previewId) {
  try {
    epfRequireAdmin_(token);
    const key = 'EPF_SANCTION_PREVIEW_' + String(applicationId || '').trim();
    const cache = epfUserCache_();
    const saved = cache.get(key);
    if (saved) {
      const preview = JSON.parse(saved);
      if (preview && preview.previewId === String(previewId || '') && preview.applicationId === String(applicationId || '').trim()) {
        epfCancelLoanFeePaymentLink_(applicationId, preview.feePaymentLinkHash);
        cache.remove(key);
      }
    }
    return { success: true, message: 'Email preview cancelled. No email was sent.' };
  } catch (error) { return { success: false, message: error.message || 'Email preview could not be cancelled.' }; }
}

/* Sending requires the reviewed, short-lived preview. Never auto-retry DISPATCHING. */
function epfSendSanctionLetter(token, applicationId, previewId) {
  const admin = epfRequireAdmin_(token);
  const app = epfSanctionApp_(applicationId), sh = epfSanctionRegister_(), lock = LockService.getScriptLock();
  const cache = epfUserCache_();
  const cacheKey = 'EPF_SANCTION_PREVIEW_' + app.applicationId;
  const cachedPreview = cache.get(cacheKey);
  if (!cachedPreview) throw new Error('The email preview expired. Prepare and review a new preview before sending.');
  let preview;
  try { preview = JSON.parse(cachedPreview); } catch (ignore) { throw new Error('The email preview is invalid. Prepare and review a new preview before sending.'); }
  if (!preview || String(preview.previewId) !== String(previewId || '') || preview.applicationId !== app.applicationId) throw new Error('This is not the current email preview. Prepare and review the preview again before sending.');
  if (String(preview.recipient || '').toLowerCase() !== app.email.toLowerCase()) throw new Error('The registered email changed after preview. Review a new preview before sending.');
  if (!epfSanctionIsFestival_(app.loanType) && Math.abs(epfPaymentCreditBalance_(app.memberId, 'Loan Processing Fee', app.applicationId) - (Number(preview.feeCreditAvailable) || 0)) > 0.01) throw new Error('The member’s verified processing-fee credit changed after preview. Prepare and review the email preview again before sending.');
  const previewRow = epfSanctionRow_(sh, app.applicationId);
  if (!previewRow) throw new Error('Sanction register entry not found.');
  const currentRow = sh.getRange(previewRow, 1, 1, EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
  const currentChecklist = epfSanctionGetChecklist_(app.applicationId);
  if (!currentChecklist || epfSanctionPreviewFingerprint_(currentRow, currentChecklist, app) !== preview.fingerprint) throw new Error('Sanction terms, checklist, application, or PDF changed after preview. Prepare and review a new preview before sending.');
  const lockPreviewFingerprint = preview.fingerprint;
  lock.waitLock(30000);
  let n, resend = false;
  try {
    n = epfSanctionRow_(sh, app.applicationId);
    if (!n) throw new Error('Register entry not found.');
    const eligibility = epfSanctionCheckEligibility_(app.applicationId);
    if (!eligibility.eligible) throw new Error(eligibility.message);
    const row = sh.getRange(n, 1, 1, EPF_SANCTION_CFG.HEADERS.length).getValues()[0];
    if (epfSanctionPreviewFingerprint_(row, epfSanctionGetChecklist_(app.applicationId), app) !== lockPreviewFingerprint) throw new Error('Sanction details changed while preparing dispatch. Review a new preview before sending.');
    const state = String(row[16] || '').trim().toUpperCase();
    resend = String(row[19] || '').trim().toUpperCase() === 'YES';
    if (state === 'DISPATCHING') throw new Error('Dispatch is already in progress or needs manual reconciliation. Check Sent mail before any retry.');
    if (state === 'SENT' && !resend) throw new Error('Already sent. Record an authorised resend first.');
    if (!['', 'SENT', 'FAILED'].includes(state)) throw new Error('Dispatch status requires manual review.');
    if (resend && !['SENT', 'FAILED'].includes(state)) throw new Error('Resend authorisation applies only to a previously sent letter.');
    sh.getRange(n, 17).setValue('DISPATCHING');
    sh.getRange(n, 19).setValue(admin.userId);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  try {
    const pdfResult = epfGenerateSanctionLetterPdf(token, app.applicationId);
    if (String(pdfResult.pdfUrl || '') !== String(preview.pdfUrl || '')) throw new Error('The sanction PDF changed after preview. Do not send; reconcile dispatch status and prepare a new preview.');
    const fileId = String(preview.pdfUrl).match(/[-\w]{25,}/);
    if (!fileId) throw new Error('PDF URL is invalid.');
    const pdf = DriveApp.getFileById(fileId[0]);
    const dispatchSentAt = new Date(preview.dispatchAt);
    const feeDeadline = new Date(preview.feeDeadline);
    epfSendSocietyEmail_({ now: true, to: preview.recipient, subject: preview.subject, body: preview.body, attachments: [pdf.getBlob()], name: 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
    epfRegisterSanctionLetterDocument_(app, preview.pdfUrl, admin.userId, preview.sanctionNumber);
    sh.getRange(n, 15).setValue(preview.pdfUrl); sh.getRange(n, 17).setValue('SENT');
    sh.getRange(n, 18).setValue(dispatchSentAt).setNumberFormat('dd-MM-yyyy HH:mm:ss');
    sh.getRange(n, 19).setValue(admin.userId);
    if (!epfSanctionIsFestival_(app.loanType)) {
      const appTable = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Application Status', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Due Date']);
      const appRecord = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(app.applicationId).trim(); });
      if (appRecord) epfSetRecordFields_(appTable, appRecord, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': Number(preview.sanctionedAmount) || 0, 'Processing Fee Due': app.processingFeeDue, 'Processing Fee Status': 'PENDING', 'Processing Fee Due Date': feeDeadline });
      if (appRecord) epfApplyLoanProcessingFeeCredits_(app.memberId, app.applicationId, admin.userId);
    } else {
      const appTable = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Application Status', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status']);
      const appRecord = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(app.applicationId).trim(); });
      if (appRecord) epfSetRecordFields_(appTable, appRecord, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': Number(preview.sanctionedAmount) || 0, 'Processing Fee Due': 0, 'Processing Fee Status': 'NOT APPLICABLE' });
    }
    if (resend) sh.getRange(n, 20).clearContent();
    SpreadsheetApp.flush();
    cache.remove(cacheKey);
    return { success: true, status: 'SENT', recipient: preview.recipient, sanctionNumber: preview.sanctionNumber };
  } catch (err) {
    const message = String(err && err.message || err || 'Unknown dispatch error');
    if (/mail\.googleapis\.com|mail\.google\.com|gmail\.(compose|modify)|script\.send_mail/i.test(message)) {
      sh.getRange(n, 17).setValue('FAILED');
      sh.getRange(n, 21).setValue('Mail authorization failed before dispatch completed: ' + message.slice(0, 800));
      SpreadsheetApp.flush();
      throw new Error('The sanction email was not sent because the script is missing email permission. Run authorizeSocietyDocumentAccess_ in the Apps Script editor, approve the requested access, then prepare a fresh preview and retry.');
    }
    throw new Error('Dispatch outcome requires manual reconciliation. Check the accounts mailbox Sent folder before retrying. ' + message);
  }
}

function epfReconcileSanctionDispatch(token, applicationId, outcome, reason) {
  const admin=epfRequireAdmin_(token);
  const app=epfSanctionApp_(applicationId), sh=epfSanctionRegister_(), row=epfSanctionRow_(sh,app.applicationId);
  if (!row || String(sh.getRange(row,17).getDisplayValue()).trim().toUpperCase()!=='DISPATCHING') throw new Error('This application is not in a dispatch state requiring reconciliation.');
  const result=String(outcome||'').trim().toUpperCase();
  const note=String(reason||'').trim();
  if (['SENT','NOT_SENT'].indexOf(result)<0) throw new Error('Choose whether the sanction email is confirmed Sent or confirmed Not sent.');
  if (note.length<10) throw new Error('Record how you checked the Sent mailbox (at least 10 characters).');
  if (result==='SENT') {
    const pdfUrl=String(sh.getRange(row,15).getDisplayValue()||'').trim();
    if (!pdfUrl) throw new Error('The sanction PDF link is missing; regenerate the PDF before reconciling the dispatch as Sent.');
    const sanctionNo=String(sh.getRange(row,7).getDisplayValue()||'').trim();
    epfRegisterSanctionLetterDocument_(app,pdfUrl,admin.userId,sanctionNo);
    sh.getRange(row,17).setValue('SENT');
    sh.getRange(row,20).clearContent();
    if (!sh.getRange(row,18).getValue()) sh.getRange(row,18).setValue(new Date()).setNumberFormat('dd-MM-yyyy HH:mm:ss');
    const dispatchAt = sh.getRange(row,18).getValue() instanceof Date ? sh.getRange(row,18).getValue() : new Date();
    if (!epfSanctionIsFestival_(app.loanType)) {
      const feeDeadline = new Date(dispatchAt.getFullYear(), dispatchAt.getMonth(), dispatchAt.getDate() + 7, 23, 59, 59, 999);
      const appTable = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Application Status', 'Sanctioned Amount', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Due Date']);
      const appRecord = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(app.applicationId).trim(); });
      if (appRecord) {
        epfSetRecordFields_(appTable, appRecord, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Sanctioned Amount': Number(epfReadCell_(appRecord, 'Sanctioned Amount')) || Number(sh.getRange(row, 9).getValue()) || 0, 'Processing Fee Due': Number(epfReadCell_(appRecord, 'Processing Fee Due')) || app.processingFeeDue, 'Processing Fee Status': 'PENDING', 'Processing Fee Due Date': feeDeadline });
        epfApplyLoanProcessingFeeCredits_(app.memberId, app.applicationId, admin.userId);
      }
    } else {
      const appTable = epfEnsureColumns_(EPF_SANCTION_CFG.APPS, ['Application Status', 'Processing Fee Status']);
      const appRecord = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(app.applicationId).trim(); });
      if (appRecord) epfSetRecordFields_(appTable, appRecord, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Status': 'NOT APPLICABLE' });
    }
  } else {
    sh.getRange(row,17).setValue('FAILED');
    sh.getRange(row,18).clearContent();
  }
  sh.getRange(row,19).setValue(admin.userId);
  sh.getRange(row,21).setValue('Dispatch reconciled as '+result+' by '+admin.userId+': '+note.slice(0,850));
  SpreadsheetApp.flush();
  return {success:true,status:result,message:result==='SENT'?'Dispatch marked Sent; do not send again unless an authorised resend is recorded.':'Dispatch marked Failed. After email authorization, the administrator can safely retry the sanction email.'};
}

function epfAuthoriseSanctionResend(token, applicationId, reason) {
  const admin = epfRequireAdmin_(token);
  const app=epfSanctionApp_(applicationId), sh=epfSanctionRegister_(), n=epfSanctionRow_(sh,app.applicationId);
  if (!n || String(sh.getRange(n,17).getDisplayValue()).toUpperCase()!=='SENT') throw new Error('Only a previously sent letter can be authorised for resend.');
  if (String(reason||'').trim().length<10) throw new Error('Enter a meaningful resend reason (at least 10 characters).');
  sh.getRange(n,20).setValue('YES');
  sh.getRange(n,21).setValue('Resend authorised by '+admin.userId+': '+String(reason).slice(0,900));
  return 'Resend authorised. Check Sent mail before resending.';
}

function epfSanctionIsSent_(applicationId) {
  const sheet = epfSanctionRegister_();
  const row = epfSanctionRow_(sheet, applicationId);
  return !!row && String(sheet.getRange(row,17).getDisplayValue()).trim().toUpperCase() === 'SENT';
}

function epfLoanReplySheet_() {
  const ss = epfGetSpreadsheet_();
  let sh = ss.getSheetByName('Loan Member Replies');
  const headers = ['Application ID','Member ID','Submitted At','Decision','Undertaking and Repayment Consent','Member Details','Signed Undertaking File URL','Reply Status'];
  if (!sh) {
    sh = ss.insertSheet('Loan Member Replies');
    sh.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold').setBackground('#102b4e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function epfLoanReplyAdmin_(applicationId) {
  const sh = epfLoanReplySheet_();
  if (sh.getLastRow() < 2) return null;
  const ids = sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat();
  const index = ids.findIndex(function (id) { return String(id).trim() === String(applicationId).trim(); });
  if (index < 0) return null;
  const row = sh.getRange(index + 2,1,1,8).getValues()[0];
  return { memberId:row[1], submittedAt:row[2] instanceof Date ? Utilities.formatDate(row[2], EPF_SANCTION_CFG.TZ, 'dd-MMM-yyyy HH:mm') : String(row[2] || ''), decision:row[3], consent:row[4], details:row[5], undertakingUrl:row[6], status:row[7] };
}

function epfLoanReplyDeadline_(applicationId) {
  const app = epfSanctionApp_(applicationId);
  const sh = epfSanctionRegister_(), row = epfSanctionRow_(sh, app.applicationId);
  if (!row || String(sh.getRange(row,17).getDisplayValue()).trim().toUpperCase() !== 'SENT') throw new Error('The sanction letter has not been emailed to this member yet.');
  const sentAt = sh.getRange(row,18).getValue();
  if (!(sentAt instanceof Date) || isNaN(sentAt.getTime())) throw new Error('The sanction email date is missing; contact the Society office.');
  let deadline = new Date(sentAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  deadline.setHours(23,59,59,999);
  return { app:app, deadline:deadline };
}

function epfGetMemberLoanReply(token, applicationId) {
  const member = epfRequireMember_(token), record = epfLoanReplyDeadline_(applicationId);
  if (String(record.app.memberId).trim() !== member.memberId) throw new Error('This loan application does not belong to your member account.');
  const sh = epfLoanReplySheet_();
  const ids = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat() : [];
  const index = ids.findIndex(function (id) { return String(id).trim() === String(applicationId).trim(); });
  const submitted = index >= 0 && String(sh.getRange(index + 2,8).getDisplayValue()).toUpperCase() === 'SUBMITTED';
  return { success:true, applicationId:applicationId, deadline:Utilities.formatDate(record.deadline, EPF_SANCTION_CFG.TZ, 'dd-MMM-yyyy'), submitted:submitted, canSubmit:!submitted && new Date() <= record.deadline, message:submitted ? 'Your reply has been submitted.' : (new Date() > record.deadline ? 'The 30-day reply period has ended. Contact the Society office.' : '') };
}

function epfSubmitMemberLoanReply(token, applicationId, response) {
  const member = epfRequireMember_(token), record = epfLoanReplyDeadline_(applicationId), data = response || {};
  if (String(record.app.memberId).trim() !== member.memberId) throw new Error('This loan application does not belong to your member account.');
  if (new Date() > record.deadline) throw new Error('The 30-day reply period has ended. Contact the Society office.');
  if (String(data.acceptTerms) !== 'true') throw new Error('Confirm acceptance of the sanction terms before submitting.');
  const details = epfRequired_(data.details, 'Reply details');
  if (!data.undertakingFile || typeof data.undertakingFile !== 'object') throw new Error('Upload the signed loan undertaking and repayment consent.');
  const match = String(data.undertakingFile.dataUrl || '').match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[1] !== String(data.undertakingFile.mimeType || '').toLowerCase()) throw new Error('Signed undertaking must be a PDF, JPG, or PNG file.');
  if (match[2].length > 7 * 1024 * 1024) throw new Error('Signed undertaking exceeds the 5 MB limit.');
  const bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 5 * 1024 * 1024) throw new Error('Signed undertaking exceeds the 5 MB limit.');
  const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
  const name = String(data.undertakingFile.name || 'undertaking').replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);
  const file = folder.createFile(Utilities.newBlob(bytes, match[1], name)).setName('Loan_' + member.memberId + '_' + applicationId + '_SignedUndertaking_' + name);
  epfShareSocietyFile_(file, record.app.email);
  const sh = epfLoanReplySheet_();
  const ids = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat() : [];
  const index = ids.findIndex(function (id) { return String(id).trim() === String(applicationId).trim(); });
  if (index >= 0 && String(sh.getRange(index + 2,8).getDisplayValue()).toUpperCase() === 'SUBMITTED') throw new Error('A reply has already been submitted for this application.');
  const row = index >= 0 ? index + 2 : sh.getLastRow() + 1;
  sh.getRange(row,1,1,8).setValues([[applicationId, member.memberId, new Date(), 'ACCEPTED', 'Yes', epfLimit_(details, 2000, 'Reply details'), file.getUrl(), 'SUBMITTED']]);
  const email = String(record.app.email || '').trim();
  if (email) try { epfSendSocietyEmail_({ to:email, subject:'Acknowledgement of loan sanction response – ' + applicationId, body:'Date: ' + Utilities.formatDate(new Date(), EPF_SANCTION_CFG.TZ, 'dd MMMM yyyy') + '\nApplication ID: ' + applicationId + '\n\nDear ' + (record.app.name || 'Member') + ',\n\nSubject: Acknowledgement of sanction response and undertaking\n\nThe Society acknowledges receipt of your response and uploaded undertaking through the Member Portal. This is an acknowledgement of receipt only; the submitted information and documents remain subject to verification by the Society.\n\nPlease quote the Application ID above in any correspondence regarding this application.\n\nYours faithfully,\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025' }); } catch (ignore) {}
  let societyNotice = '';
  try {
    const secretary = epfSettingRecord_(['SECRETARY_EMAIL']);
    const secretaryEmail = String(secretary && secretary.value || '').trim();
    const alert = epfAdmin1SubmissionAlert_({
      category:'Loan sanction response and signed undertaking', memberId:member.memberId,
      reference:String(applicationId) + ':sanction-reply:' + file.getId(),
      submitted:{ applicationId:applicationId, reply:details, undertakingUploaded:'Yes' },
      queue:'Loan Verification / Disbursement review', alsoTo:secretaryEmail
    });
    if (!alert.sent) societyNotice = ' The reply was saved, but no Admin-1 or secretary alert email could be sent.';
  } catch (noticeError) { societyNotice = ' The reply was saved, but the Society notification email could not be sent.'; }
  return { success:true, message:'Your sanction reply and signed undertaking were submitted through the app.' + societyNotice };
}

