/*
 * Controlled completion of Tally-era loan rows already in the master Loans tab.
 * No loan disbursement, receipt or repayment entry is created by this workflow.
 */
const EPF_LEGACY_LOAN_CASES_ = 'Legacy Loan Confirmation Cases';

function epfLegacyLoanCaseSheet_() {
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(EPF_LEGACY_LOAN_CASES_);
  const headers = ['Case ID','Source Type','Source Row Number','Source Snapshot Key','Source Balance Key','Opening Balance Snapshot Key','Opening Balance Source','Member ID','Member Name','Member Email','Existing Loan Account ID','Proposed Loan Account ID','Tally Sanction Date','Tally Sanctioned Amount','Tally Disbursed Amount','Loan Request Type','Loan Type','Loan Purpose','Loan Availed Date','First EMI Date','Annual Interest Rate','Repayment Period (Months)','EMI Amount','Outstanding Principal','Legacy Interest Through Date','Legacy Interest Base Amount','Legacy Interest Calculated Addition','Legacy Interest Balance at Opening','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Opening Balance Date','Opening Principal','Opening Interest','Opening Penalty','Loan Status','Legacy Interest Calculation Basis','Legacy Interest Tally Voucher Count','Legacy Interest EMI Receipt Months','Legacy Interest No-Recovery Months','Unsigned Confirmation PDF URL','Signed Confirmation PDF URL','Signature File ID','Signature Captured At','Case Status','Created At','Created By','Member Submitted At','Reviewed At','Reviewed By','Review Remarks','Member Review Comment','Member Mobile','Notification Channel','Notification Status','WhatsApp Draft URL'];
  if (!sheet) {
    sheet = ss.insertSheet(EPF_LEGACY_LOAN_CASES_);
    sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    const existing = sheet.getRange(1,1,1,Math.max(1,sheet.getLastColumn())).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
    if (!existing.some(Boolean)) sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
    else {
      const missing = headers.filter(function(h){return epfColumn_(existing,h)<0;});
      if (missing.length) sheet.getRange(1,existing.length+1,1,missing.length).setValues([missing]).setFontWeight('bold');
    }
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function epfLegacyLoanSnapshotKey_(row) {
  return JSON.stringify([
    Number(row._rowNumber)||0,
    String(epfReadCell_(row,'Member ID')||'').trim(),
    String(epfReadCell_(row,'Loan Account ID')||'').trim(),
    String(epfReadCell_(row,'Sanction Date')||'').trim(),
    epfLegacyLoanNumericValue_(epfReadCell_(row,'Loan Amount Sanctioned'))
  ]);
}

function epfLegacyLoanNumericValue_(value) {
  if (typeof value === 'number' && isFinite(value)) return value;
  const parsed=Number(String(value==null?'':value).replace(/[₹,\s]/g,''));
  return isFinite(parsed)?parsed:0;
}

function epfLegacyLoanBalanceKey_(row) {
  const asOf=epfParseLoanDate_(epfReadCell_(row,'Outstanding As Of Date')||epfReadCell_(row,'Balance As Of Date'));
  const latest=epfParseLoanDate_(epfReadCell_(row,'Last Disbursement Date')||epfReadCell_(row,'Disbursement Date')||epfReadCell_(row,'Loan Availed Date'));
  const dateKey=function(value){return value?Utilities.formatDate(value,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';};
  return JSON.stringify([epfLegacyLoanNumericValue_(epfReadCell_(row,'Loan Amount Sanctioned')),epfLegacyLoanNumericValue_(epfReadCell_(row,'Loan Amount Disbursed')||epfReadCell_(row,'Total Disbursed Amount')),epfLegacyLoanNumericValue_(epfReadCell_(row,'Outstanding Principal')||epfReadCell_(row,'Principal Outstanding')),epfLegacyLoanNumericValue_(epfReadCell_(row,'Outstanding Interest')),epfLegacyLoanNumericValue_(epfReadCell_(row,'Outstanding Penalty')),dateKey(asOf),dateKey(latest)]);
}

function epfLegacySystemLoanAccountId_() {
  const loans=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,false).records;
  const cases=epfReadTable_(EPF_LEGACY_LOAN_CASES_,false).records;
  let id='',attempt=0;
  do {
    id=epfNewId_('LA');
    attempt++;
  } while (attempt<5 && (loans.some(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===id;}) || cases.some(function(row){return String(epfReadCell_(row,'Proposed Loan Account ID')||'').trim()===id&&['ACCEPTED','REJECTED','CANCELLED'].indexOf(String(epfReadCell_(row,'Case Status')||'').toUpperCase())<0;})));
  if(loans.some(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===id;}))throw new Error('A system loan account number collision occurred. Retry the review.');
  return id;
}

function epfLegacyRekeyLoanReferences_(oldId,newId,memberId) {
  const oldAccount=String(oldId||'').trim(),newAccount=String(newId||'').trim(),member=String(memberId||'').trim();
  if(!oldAccount||!newAccount||oldAccount===newAccount)return 0;
  const sheets=[EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER,
    EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS,EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS,
    EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,'Loan Penalty Waiver Requests',
    'Finance Tally Voucher Import','Finance Bank Reconciliation'];
  let updated=0;
  sheets.filter(function(name,index,list){return name&&list.indexOf(name)===index;}).forEach(function(name){
    const table=epfReadTable_(name,false);
    if(!table.sheet||epfColumn_(table.headers,'Loan Account ID')<0)return;
    table.records.forEach(function(row){
      if(String(epfReadCell_(row,'Loan Account ID')||'').trim()!==oldAccount)return;
      const rowMember=String(epfReadCell_(row,'Member ID')||'').trim();
      if(rowMember&&rowMember!==member)return;
      epfSetRecordFields_(table,row,{'Loan Account ID':newAccount});updated++;
    });
  });
  return updated;
}

function epfLegacyMemberSnapshotKey_(member) {
  const value=epfMemberFieldValue_(member||{},['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding','Loan Closing Balance','Closing Loan Balance','Closing Loan Outstanding Balance','Loan Balance']);
  const asOf=epfParseLoanDate_(epfMemberFieldValue_(member||{},['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date','Loan Closing Balance As Of Date','Closing Loan Balance As Of Date','Loan Balance Date']));
  const latest=epfParseLoanDate_(epfMemberFieldValue_(member||{},['Date of Latest Loan Availed','Latest Loan Availed Date','Latest Loan Date','Date of Last Loan','Date of Latest Loan Taken']));
  const dateKey=function(d){return d?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';};
  return JSON.stringify([String(epfReadCell_(member||{},'Member ID')||'').trim(),epfLegacyLoanNumericValue_(value),dateKey(asOf),dateKey(latest)]);
}

function epfLegacyMemberSnapshotKeyV1_(member) {
  const value=epfMemberFieldValue_(member||{},['Loan Outstanding Balance','Opening Loan Outstanding','Loan Outstanding']);
  const asOf=epfParseLoanDate_(epfMemberFieldValue_(member||{},['Loan Outstanding As Of Date','Loan Balance As On Date','Outstanding Balance Date']));
  const latest=epfParseLoanDate_(epfMemberFieldValue_(member||{},['Date of Latest Loan Availed','Latest Loan Availed Date','Latest Loan Date','Date of Last Loan','Date of Latest Loan Taken']));
  const dateKey=function(d){return d?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';};
  return JSON.stringify([String(epfReadCell_(member||{},'Member ID')||'').trim(),Number(value)||0,dateKey(asOf),dateKey(latest)]);
}

function epfLegacyLoanPendingSnapshotCase_(cases, memberId, snapshotKey) {
  return (cases||[]).some(function(row){
    return String(epfReadCell_(row,'Member ID')||'').trim()===String(memberId||'').trim() &&
      String(epfReadCell_(row,'Source Type')||'').toUpperCase()==='MEMBER_SNAPSHOT' &&
      String(epfReadCell_(row,'Source Snapshot Key')||'')===String(snapshotKey||'') &&
      ['ACCEPTED','REJECTED','CANCELLED'].indexOf(String(epfReadCell_(row,'Case Status')||'').toUpperCase())<0;
  });
}

function epfLegacyLoanRowAlreadyReviewed_(loan,cases) {
  const member=String(epfReadCell_(loan,'Member ID')||'').trim();
  const account=String(epfReadCell_(loan,'Loan Account ID')||'').trim();
  const linkedCase=String(epfReadCell_(loan,'Legacy Loan Confirmation Case ID')||'').trim();
  return (cases||[]).some(function(c) {
    if(!epfMemberIdMatches_(epfReadCell_(c,'Member ID'),member))return false;
    const status=String(epfReadCell_(c,'Case Status')||'').trim().toUpperCase();
    const id=String(epfReadCell_(c,'Case ID')||'').trim();
    const proposed=String(epfReadCell_(c,'Proposed Loan Account ID')||'').trim();
    // Acceptance updates the original row, which can still have a legacy
    // source and no application ID. Match the accepted account explicitly.
    if(status==='ACCEPTED')return !!account && ((!!linkedCase&&linkedCase===id) ||
      (!!proposed&&epfLoanAccountIdMatches_(account,proposed)));
    if(['REJECTED','CANCELLED'].indexOf(status)>=0)return false;
    return (!!linkedCase&&linkedCase===id) || (!!account&&!!proposed&&epfLoanAccountIdMatches_(account,proposed)) ||
      (String(epfReadCell_(c,'Source Type')||'LOAN_ROW').toUpperCase()==='LOAN_ROW' &&
       Number(epfReadCell_(c,'Source Row Number'))===Number(loan._rowNumber));
  });
}

function epfLegacyLoanCandidates_(referenceMaps, diagnostics) {
  const maps=referenceMaps||epfLegacyLoanReferenceMaps_();
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records;
  const cases = epfReadTable_(EPF_LEGACY_LOAN_CASES_,false).records;
  const members=epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS,true).records;
  const memberById={};members.forEach(function(member){memberById[String(epfReadCell_(member,'Member ID')||'').trim()]=member;});
  const snapshotCache=Object.create(null),snapshotWarnings=[];
  const snapshotFor=function(memberId,member){
    const key=String(memberId||'').trim();
    if(Object.prototype.hasOwnProperty.call(snapshotCache,key))return snapshotCache[key];
    try{snapshotCache[key]=epfLegacyLoanSnapshot_(key,member||{});}
    catch(error){
      const message=String(error&&error.message||error||'The transferred opening account link could not be verified.');
      snapshotCache[key]={value:'',date:'',valid:false,source:'Snapshot transfer link needs Society review',error:message};
      snapshotWarnings.push({memberId:key,memberName:String(epfReadCell_(member||{},'Full Name')||epfReadCell_(member||{},'Member Name')||''),message:message});
    }
    return snapshotCache[key];
  };
  const loanCandidates=loans.filter(function(row){
    const memberId=String(epfReadCell_(row,'Member ID')||'').trim();
    const member=memberById[memberId]||{};
    const applicationId=String(epfReadCell_(row,'Application ID')||'').trim();
    const amount=epfLegacyLoanNumericValue_(epfReadCell_(row,'Loan Amount Sanctioned'));
    const date=epfReadCell_(row,'Sanction Date');
    const tallyOrLegacy=!applicationId || /tally|legacy|import/i.test(String(epfReadCell_(row,'Loan Status')||'')+' '+String(epfReadCell_(row,'Source')||''));
    const active=epfNormalize_(epfReadCell_(row,'Loan Status'))!=='consolidated';
    const snapshot=snapshotFor(memberId,member);
    const caseExists=epfLegacyLoanRowAlreadyReviewed_(row,cases);
    return memberId && tallyOrLegacy && active && !epfIsFestivalLoan_(row) && !caseExists && ((amount>0&&date)||(snapshot.valid&&Number(snapshot.value)>0&&snapshot.date&&String(snapshot.source||'').indexOf('transferred to')<0));
  }).map(function(row){
    const amount=epfLegacyLoanNumericValue_(epfReadCell_(row,'Loan Amount Sanctioned'));
    const member=memberById[String(epfReadCell_(row,'Member ID')||'').trim()]||{};
    const date=epfParseLoanDate_(epfReadCell_(row,'Sanction Date'));
    const snapshot=snapshotFor(String(epfReadCell_(row,'Member ID')||''),member);
    const rowPrincipal=epfLegacyLoanRefreshNumber_(row,['Outstanding Principal','Principal Outstanding']);
    const rowAsOf=epfParseLoanDate_(epfReadCell_(row,'Outstanding As Of Date')||epfReadCell_(row,'Balance As Of Date'));
    const memberLegacyRows=loans.filter(function(other){return String(epfReadCell_(other,'Member ID')||'').trim()===String(epfReadCell_(row,'Member ID')||'').trim()&&!epfIsFestivalLoan_(other)&&epfLoanIsOpen_(other)&&(!String(epfReadCell_(other,'Application ID')||'').trim()||/tally|legacy|import/i.test(String(epfReadCell_(other,'Loan Status')||'')+' '+String(epfReadCell_(other,'Source')||'')));});
    const snapshotDate=snapshot&&snapshot.valid?epfParseLoanDate_(snapshot.date):null;
    const aggregateDateMatches=!rowAsOf||(snapshotDate&&rowAsOf.getTime()===snapshotDate.getTime());
    const canUseAggregateSnapshot=memberLegacyRows.length===1&&snapshot.valid&&aggregateDateMatches;
    const latest=epfParseLoanDate_(epfReadCell_(row,'Loan Availed Date')||epfReadCell_(row,'Last Disbursement Date')||epfReadCell_(row,'Disbursement Date')||epfReadCell_(row,'Sanction Date'))||epfParseLoanDate_(epfMemberFieldValue_(member,['Date of Latest Loan Availed','Latest Loan Availed Date','Latest Loan Date','Date of Last Loan','Date of Latest Loan Taken']));
    const firstEmi=epfParseLoanDate_(epfReadCell_(row,'First EMI Date')||epfReadCell_(row,'First Repayment Date')||epfReadCell_(row,'EMI Start Date'));
    const rowRate=epfLegacyLoanRefreshNumber_(row,['Annual Interest Rate','Interest Rate','Rate of Interest','Interest Rate (%)']);
    const rowMonths=epfLegacyLoanRefreshNumber_(row,['Repayment Period (Months)','Repayment Period','Number of EMIs','Loan Term (Months)','Tenure (Months)']);
    const rowEmi=epfLegacyLoanRefreshNumber_(row,['EMI Amount','Monthly EMI','Recorded EMI','Loan EMI']);
    const accountId=String(epfReadCell_(row,'Loan Account ID')||'').trim();
    const interestPostedThrough=epfParseLoanDate_(epfReadCell_(row,'Legacy Interest Through Date'));
    return {sourceType:'LOAN_ROW',sourceKey:epfLegacyLoanSnapshotKey_(row),sourceRowNumber:Number(row._rowNumber),memberId:String(epfReadCell_(row,'Member ID')||''),memberName:String(epfReadCell_(member,'Full Name')||epfReadCell_(member,'Member Name')||''),loanAccountId:accountId,sanctionDate:date?epfDateInputValue_(date):'',sanctionedAmount:amount,disbursedAmount:epfLegacyLoanRefreshNumber_(row,['Loan Amount Disbursed','Total Disbursed Amount'])||amount,loanType:String(epfReadCell_(row,'Loan Type')||''),loanPurpose:String(epfReadCell_(row,'Loan Purpose')||''),loanAvailedDate:latest?epfDateInputValue_(latest):'',firstEmiDate:firstEmi?epfDateInputValue_(firstEmi):'',annualInterestRate:rowRate||'',repaymentMonths:rowMonths||'',emiAmount:rowEmi||'',outstandingPrincipal:rowPrincipal>0?rowPrincipal:(canUseAggregateSnapshot?epfLegacyLoanNumericValue_(snapshot.value):0),outstandingInterest:epfLegacyLoanNumericValue_(epfReadCell_(row,'Legacy Interest Balance at Opening')||epfReadCell_(row,'Outstanding Interest')),legacyInterestThroughDate:interestPostedThrough?epfDateInputValue_(interestPostedThrough):'',legacyInterestBaseAmount:epfLegacyLoanNumericValue_(epfReadCell_(row,'Legacy Interest Base Amount')),legacyInterestCalculatedAddition:epfLegacyLoanNumericValue_(epfReadCell_(row,'Legacy Interest Calculated Addition')),outstandingPenalty:epfLegacyLoanNumericValue_(epfReadCell_(row,'Outstanding Penalty')),outstandingAsOfDate:rowAsOf?epfDateInputValue_(rowAsOf):(canUseAggregateSnapshot?epfDateInputValue_(snapshot.date):''),status:String(epfReadCell_(row,'Loan Status')||'ACTIVE'),snapshotSource:snapshot.error?'Snapshot needs Society review: '+snapshot.error:(rowAsOf?'Loan register':(canUseAggregateSnapshot?'Members snapshot (single regular-loan account)':'Account-specific Tally balance required; member snapshot is aggregated'))};
  });
  const snapshotCandidates=members.filter(function(member){
    const memberId=String(epfReadCell_(member,'Member ID')||'').trim(),snapshot=snapshotFor(memberId,member),snapshotKey=epfLegacyMemberSnapshotKey_(member);
    if(!memberId||!snapshot.valid||!(Number(snapshot.value)>0)||!snapshot.date||String(epfReadCell_(member,'Regular Loan Snapshot Transferred To')||'').trim())return false;
    const openRegular=loans.filter(function(loan){return String(epfReadCell_(loan,'Member ID')||'').trim()===memberId&&!epfIsFestivalLoan_(loan)&&epfLoanIsOpen_(loan)&&String(epfReadCell_(loan,'Loan Status')||'').toUpperCase()!=='CONSOLIDATED';});
    if(openRegular.length)return false;
    const existingLegacyRow=loans.some(function(loan){return String(epfReadCell_(loan,'Member ID')||'').trim()===memberId&&!epfIsFestivalLoan_(loan)&&(!String(epfReadCell_(loan,'Application ID')||'').trim()||/tally|legacy|import/i.test(String(epfReadCell_(loan,'Source')||'')));});
    return !existingLegacyRow&&!epfLegacyLoanPendingSnapshotCase_(cases,memberId,snapshotKey);
  }).map(function(member){
    const memberId=String(epfReadCell_(member,'Member ID')||'').trim(),snapshot=snapshotFor(memberId,member),latest=epfParseLoanDate_(epfMemberFieldValue_(member,['Date of Latest Loan Availed','Latest Loan Availed Date','Latest Loan Date','Date of Last Loan','Date of Latest Loan Taken']));
    const firstEmi=epfParseLoanDate_(epfMemberFieldValue_(member,['First EMI Date','First Repayment Date','EMI Start Date']));
    const rowRate=epfLegacyLoanRefreshNumber_(member,['Annual Interest Rate','Interest Rate','Rate of Interest','Interest Rate (%)']);
    const rowMonths=epfLegacyLoanRefreshNumber_(member,['Repayment Period (Months)','Repayment Period','Number of EMIs','Loan Term (Months)','Tenure (Months)']);
    const rowEmi=epfLegacyLoanRefreshNumber_(member,['EMI Amount','Monthly EMI','Recorded EMI','Loan EMI']);
    const carriedInterest=epfLegacyLoanRefreshNumber_(member,['Legacy Interest Base Amount','Legacy Interest Balance at Opening','Outstanding Interest','Outstanding Loan Interest']);
    const interestPostedThrough=epfParseLoanDate_(epfMemberFieldValue_(member,['Legacy Interest Through Date','Interest Already Calculated Through','Interest Calculated Through','Last Interest Posted Date']));
    const penalty=epfLegacyLoanRefreshNumber_(member,['Outstanding Penalty','Outstanding Loan Penalty']);
    return {sourceType:'MEMBER_SNAPSHOT',sourceKey:epfLegacyMemberSnapshotKey_(member),sourceRowNumber:0,memberId:memberId,memberName:String(epfReadCell_(member,'Full Name')||epfReadCell_(member,'Member Name')||'Member'),loanAccountId:'',sanctionDate:'',sanctionedAmount:0,disbursedAmount:0,loanType:String(epfReadCell_(member,'Loan Type')||''),loanPurpose:String(epfReadCell_(member,'Loan Purpose')||''),loanAvailedDate:latest?epfDateInputValue_(latest):'',firstEmiDate:firstEmi?epfDateInputValue_(firstEmi):'',annualInterestRate:rowRate||'',repaymentMonths:rowMonths||'',emiAmount:rowEmi||'',outstandingPrincipal:Number(snapshot.value)||0,outstandingInterest:carriedInterest,legacyInterestThroughDate:interestPostedThrough?epfDateInputValue_(interestPostedThrough):'',legacyInterestBaseAmount:carriedInterest,outstandingPenalty:penalty,outstandingAsOfDate:epfDateInputValue_(snapshot.date),status:'ACTIVE',snapshotOnly:true};
  });
  const candidates=loanCandidates.concat(snapshotCandidates).map(function(candidate){return epfLegacyLoanApplyImportedMap_(candidate,maps);}).sort(function(a,b){return String(a.memberName||a.memberId).localeCompare(String(b.memberName||b.memberId));});
  if(diagnostics&&typeof diagnostics==='object')diagnostics.snapshotWarnings=snapshotWarnings;
  return candidates;
}

function epfLegacyLoanDropdowns_() {
  const loans=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,false).records;
  const apps=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,false).records;
  const values=function(field,fallback){const all=loans.concat(apps).map(function(r){return String(epfReadCell_(r,field)||'').trim();}).filter(Boolean);return Array.from(new Set((fallback||[]).concat(all))).sort();};
  const rates=Array.from(new Set(['8'].concat(loans.map(function(r){return String(epfLegacyLoanRefreshNumber_(r,['Annual Interest Rate','Interest Rate','Rate of Interest','Interest Rate (%)'])||'').trim();}).filter(Boolean)))).sort(function(a,b){return Number(a)-Number(b);});
  const terms=Array.from({length:120},function(_,i){return String(i+1);});
  return {loanTypes:values('Loan Type',['Salaried Secured Loan','Short term Deposit Linked Loan']).filter(function(x){return !/festival/i.test(x);}),loanPurposes:values('Loan Purpose',['Education purpose','Medical emergency','Marriage related expenses','Repayment of Bank Loan','Housing needs – Plot purchase','Housing needs – Flat purchase','Others']),rates:rates,terms:terms,emiAmounts:Array.from(new Set(loans.map(function(r){return String(Number(epfReadCell_(r,'EMI Amount'))||'').trim();}).filter(Boolean))).sort(function(a,b){return Number(a)-Number(b);})};
}

function epfLegacyLoanWhatsAppMobile_(member) {
  let digits=String(epfMemberFieldValue_(member||{},['Mobile Number','Mobile','Phone Number','Contact Number'])||'').replace(/\D/g,'');
  if(digits.length===10)digits='91'+digits;
  return digits.length===12&&digits.indexOf('91')===0?digits:'';
}

function epfLegacyLoanReviewPortalUrl_() { return ScriptApp.getService().getUrl()+'?legacyLoanReview=1'; }

function epfLegacyLoanReviewEmailSubject_(loanId) {
  return 'Please review and sign your historical loan record – '+loanId;
}

function epfLegacyLoanReviewEmailBody_(memberName, loanId) {
  return 'Date: '+Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy')+'\n\nDear '+memberName+',\n\nThe Society is completing a historical loan record imported from Tally. The attached draft shows the sanction details and current balance prepared for your review. Please sign in to the Member Portal, open My Loans → Confirm Historical Loan Details, and either confirm by drawing your signature or report a correction.\n\nThis is a record-reconciliation request. It does not create a new loan or record a new disbursement. A drawn portal signature is stored with the signed PDF and OTP-authenticated portal submission; it is not represented as a certificate-based eSign. The record will be added to the loan register only after Society review.\n\nYours faithfully,\nFor '+APP_CONFIG.SOCIETY_NAME+' (R)\nAuthorised Signatory\n'+APP_CONFIG.SOCIETY_LOCATION;
}

function epfLegacyLoanReviewWhatsAppBody_(memberName, loanId, portalUrl) {
  return 'Dear '+memberName+',\n\nThe Society has prepared your historical loan account record for review. Loan account ID: '+loanId+'. Please sign in to the Society Member Portal and open My Loans → Confirm Historical Loan Details to review and confirm it, or report a correction.\n\nThis is a historical-record confirmation only; it does not create a new disbursement.\n\nOpen the Society Portal: '+portalUrl;
}

function epfLegacyLoanReferenceMapRows_(sheetName, anchorHeader, fields, keyField) {
  const sheet=epfGetSpreadsheet_().getSheetByName(sheetName);
  if(!sheet||sheet.getLastRow()<2||sheet.getLastColumn()<1)return [];
  const values=sheet.getRange(1,1,sheet.getLastRow(),sheet.getLastColumn()).getDisplayValues();
  let headerIndex=-1;
  for(let i=0;i<values.length;i++){
    if(values[i].some(function(value){return String(value||'').trim()===anchorHeader;})){headerIndex=i;break;}
  }
  if(headerIndex<0)return [];
  const headers=values[headerIndex].map(function(value){return String(value||'').trim();}),indices={};
  headers.forEach(function(header,index){if(header)indices[header]=index;});
  return values.slice(headerIndex+1).map(function(row){
    const out={};fields.forEach(function(field){out[field]=indices[field]==null?'':row[indices[field]]||'';});return out;
  }).filter(function(row){return String(row[keyField]||'').trim();});
}

function epfLegacyLoanReferenceMaps_() {
  return {
    asOfDate:'2026-09-30',
    crosswalk:epfLegacyLoanReferenceMapRows_('Loans Sheet Map','Tally loan ledger(s)',[
      'Tally loan ledger(s)','Tally balances by ledger (signed)','Tally balance total as exported (signed ₹)','Master principal (₹; formula)','Loan Account ID (existing retained / generated candidate)','Loan type','Proposed Member ID','Master member name','Last interest posted through (enter date)','Annual interest rate (% p.a.)','Simple interest check only, not additive (₹)','Master as-of date','Existing Master principal (₹)','Existing Master interest (₹)','Existing Master loan ID(s)','Existing Master as-of date','Match status','Required action','Latest Tally interest debit date(s)','Latest Tally interest debit amount(s)','Historical accrued interest from Tally calculator (₹)','Historical interest coverage'
    ],'Tally loan ledger(s)'),
    latestInterest:epfLegacyLoanReferenceMapRows_('Latest Interest Debit Map','Tally loan ledger',[
      'Tally loan ledger','Mobile alias','Member ID in Tally map','Proposed Member ID','Master member name','Proposed Loan Account ID','Loan type','Latest IOA debit date','Latest IOA debit amount (₹)','Latest voucher no.','Total IOA debits (₹)','Closing debit 30-Sep-2026 (₹)','Closing credit 30-Sep-2026 (₹)','Interest status','Identity map status'
    ],'Tally loan ledger'),
    legacyInterest:epfLegacyLoanReferenceMapRows_('Legacy Interest Calc','Tally loan ledger',[
      'Tally loan ledger','Mobile alias','Member ID in Tally map','Proposed Member ID','Master member name','Proposed Loan Account ID','Loan type','Latest IOA debit date','Accrual start date','Accrual days','Daily balance product (₹·Days)','Average daily balance (₹)','Closing balance 30-Sep-2026 (₹)','Accrued interest to 30-Sep-2026 (₹)','Total balance incl. interest (₹)','Accrual status / remarks','Latest IOA debit amount (₹)','Latest voucher no.','Identity map status'
    ],'Tally loan ledger')
  };
}

function epfLegacyLoanMappingHealth_(maps) {
  const ss=epfGetSpreadsheet_();
  return [['Loans Sheet Map','Tally loan ledger(s)','crosswalk'],['Legacy Interest Calc','Tally loan ledger','legacyInterest'],
    ['Latest Interest Debit Map','Tally loan ledger','latestInterest']].map(function(spec){
    const sheet=ss.getSheetByName(spec[0]);
    if(!sheet)return {sheet:spec[0],status:'MISSING WORKSHEET',rows:0};
    const count=(maps[spec[2]]||[]).length;
    if(count)return {sheet:spec[0],status:'AVAILABLE',rows:count};
    const values=sheet.getLastRow()&&sheet.getLastColumn()?sheet.getRange(1,1,Math.min(sheet.getLastRow(),100),sheet.getLastColumn()).getDisplayValues():[];
    const header=values.some(function(row){return row.some(function(v){return String(v||'').trim()===spec[1];});});
    return {sheet:spec[0],status:header?'NO DATA ROWS':'HEADER NOT FOUND',rows:0};
  });
}

function epfLegacyLoanActionSummary_(candidates,cases,maps) {
  const count=function(status){return (cases||[]).filter(function(c){return String(epfReadCell_(c,'Case Status')||'').trim().toUpperCase()===status;}).length;};
  const mapped=(candidates||[]).filter(function(c){return c.mappedReference&&c.mappedReference.principalAvailable&&c.mappedReference.historicalInterestAvailable;}).length;
  return {toPrepare:(candidates||[]).length,withMappedBalances:mapped,withoutMappedBalances:(candidates||[]).length-mapped,
    awaitingMember:count('PENDING_MEMBER_REVIEW'),signed:count('SIGNED_PENDING_ADMIN_REVIEW'),
    corrections:count('CORRECTION_REQUESTED'),deliveryFailed:count('EMAIL_FAILED'),mapping:epfLegacyLoanMappingHealth_(maps||{})};
}

// Apps Script's google.script.run bridge does not support Date values in a
// returned object. Legacy case rows contain sheet dates, so normalize every
// value before returning them to the browser (including nested candidate data).
function epfLegacyLoanClientSafeValue_(value,depth) {
  const level=Number(depth)||0;
  if(value==null)return '';
  if(value instanceof Date)return epfToClientValue_(value);
  if(typeof value==='string'||typeof value==='boolean')return value;
  if(typeof value==='number')return Number.isFinite(value)?value:'';
  if(level>=8)return String(value);
  if(Array.isArray(value))return value.map(function(item){return epfLegacyLoanClientSafeValue_(item,level+1);});
  if(typeof value==='object'){
    const result={};
    Object.keys(value).forEach(function(key){result[key]=epfLegacyLoanClientSafeValue_(value[key],level+1);});
    return result;
  }
  return String(value);
}

function epfLegacyLoanApplyImportedMap_(candidate, maps) {
  const item=Object.assign({},candidate||{}),memberId=String(item.memberId||'').trim(),source=maps||{};
  if(!item.sourceFields)item.sourceFields={loanType:item.loanType||'',outstandingPrincipal:item.outstandingPrincipal==null?'':item.outstandingPrincipal,outstandingAsOfDate:item.outstandingAsOfDate||'',annualInterestRate:item.annualInterestRate||'',legacyInterestBaseAmount:item.legacyInterestBaseAmount==null?'':item.legacyInterestBaseAmount,outstandingInterest:item.outstandingInterest==null?'':item.outstandingInterest,legacyInterestThroughDate:item.legacyInterestThroughDate||''};
  const normalize=function(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/s$/,'');};
  const memberRows=(source.crosswalk||[]).filter(function(row){return String(row['Proposed Member ID']||'').trim()===memberId;});
  const availableTypes=Array.from(new Set(memberRows.map(function(row){return String(row['Loan type']||'').trim();}).filter(Boolean)));
  const candidateType=String(item.loanType||'').trim();
  let matches=candidateType?memberRows.filter(function(row){return normalize(row['Loan type'])===normalize(candidateType);}):[];
  if(!matches.length&&!candidateType&&availableTypes.length===1)matches=memberRows;
  if(!memberId||!matches.length){item.mappingMatchStatus=!memberId?'The selected source has no Member ID.':memberRows.length?'Tally map rows exist for this member, but select the matching loan type before using them.':'No exact Member ID match in the imported Tally loan map.';item.mappedReference=null;return item;}

  // The map is ledger-oriented. Same-member, same-loan-type ledgers represent the
  // account group being consolidated; sum them only when every principal is numeric.
  const readAmount=function(value){const text=String(value==null?'':value).trim(),numeric=text.replace(/[₹,\s]/g,'');
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(numeric))return {available:false,value:0};
    const number=Number(numeric);return {available:Number.isFinite(number),value:Number.isFinite(number)?number:0};};
  const uniqueLedgerRows={};matches=matches.filter(function(row){const ledger=String(row['Tally loan ledger(s)']||'').trim();if(!ledger)return true;if(uniqueLedgerRows[ledger])return false;uniqueLedgerRows[ledger]=true;return true;});
  const ledgerNames=[];matches.forEach(function(row){String(row['Tally loan ledger(s)']||'').split(/[\r\n;]+/).forEach(function(name){name=String(name||'').trim();if(name&&ledgerNames.indexOf(name)<0)ledgerNames.push(name);});});
  const principalValues=matches.map(function(row){return readAmount(row['Master principal (₹; formula)']);});
  const principalTotal=principalValues.length>0&&principalValues.every(function(value){return value.available;})?principalValues.reduce(function(total,value){return total+value.value;},0):null;
  const principalAvailable=principalTotal!=null&&principalTotal>=0,principal=principalAvailable?principalTotal:null;
  const rates=Array.from(new Set(matches.map(function(row){const value=parseFloat(String(row['Annual interest rate (% p.a.)']||'').replace(/[%₹,\s]/g,''));return value>0&&value<=100?value:null;}).filter(function(value){return value!=null;})));
  const rate=rates.length===1?rates[0]:null,loanType=String(matches[0]['Loan type']||candidateType||'').trim();
  const ledgerKey=function(value){return String(value||'').trim().toLowerCase();};
  const legacy=(source.legacyInterest||[]).filter(function(row){return String(row['Proposed Member ID']||'').trim()===memberId&&(!ledgerNames.length||ledgerNames.indexOf(String(row['Tally loan ledger']||'').trim())>=0);});
  const legacyByLedger={};legacy.forEach(function(row){const key=ledgerKey(row['Tally loan ledger']);if(!legacyByLedger[key])legacyByLedger[key]=[];legacyByLedger[key].push(row);});
  const interestValues=ledgerNames.map(function(name){const rows=legacyByLedger[ledgerKey(name)]||[];return rows.length===1?readAmount(rows[0]['Accrued interest to 30-Sep-2026 (₹)']):{available:false,value:0};});
  const interestAvailable=ledgerNames.length>0&&interestValues.length===ledgerNames.length&&interestValues.every(function(value){return value.available&&value.value>=0;});
  const interest=interestAvailable?interestValues.reduce(function(total,value){return total+value.value;},0):null;
  const latestRows=(source.latestInterest||[]).filter(function(row){return String(row['Proposed Member ID']||'').trim()===memberId&&(!ledgerNames.length||ledgerNames.indexOf(String(row['Tally loan ledger']||'').trim())>=0);});
  let latestDate=null;latestRows.forEach(function(row){const value=epfParseLoanDate_(row['Latest IOA debit date']);if(value&&(!latestDate||value.getTime()>latestDate.getTime()))latestDate=value;});
  if(!latestDate){matches.forEach(function(row){const text=String(row['Latest Tally interest debit date(s)']||'');const tokens=text.match(/\d{4}-\d{2}-\d{2}/g)||[];tokens.forEach(function(token){const value=epfParseLoanDate_(token);if(value&&(!latestDate||value.getTime()>latestDate.getTime()))latestDate=value;});});}
  const dates=Array.from(new Set(matches.map(function(row){return String(row['Master as-of date']||'').trim();}).filter(Boolean)));
  const mappedAsOf=epfParseLoanDate_(dates.length===1?dates[0]:source.asOfDate||'2026-09-30');
  const asOf=mappedAsOf?epfDateInputValue_(mappedAsOf):'2026-09-30';
  const mappedStatus=Array.from(new Set(matches.map(function(row){return String(row['Match status']||'').trim();}).filter(Boolean))).join('; ');
  const requiredAction=Array.from(new Set(matches.map(function(row){return String(row['Required action']||'').trim();}).filter(Boolean))).join('; ');
  const interestStatus=Array.from(new Set(legacy.map(function(row){return String(row['Accrual status / remarks']||'').trim();}).filter(Boolean))).join('; ');
  if(principalAvailable&&principal>0)item.outstandingPrincipal=principal;
  if(/^\d{4}-\d{2}-\d{2}$/.test(asOf))item.outstandingAsOfDate=asOf;
  if(loanType)item.loanType=loanType;
  if(rate)item.annualInterestRate=rate;
  if(interestAvailable){item.legacyInterestBaseAmount=interest;item.outstandingInterest=interest;item.legacyInterestThroughDate=asOf;}
  item.mappedReference={tallyLedger:ledgerNames.join(' · '),proposedLoanId:Array.from(new Set(matches.map(function(row){return String(row['Loan Account ID (existing retained / generated candidate)']||'').trim();}).filter(Boolean))).join(', '),memberId:memberId,loanType:loanType,ledgerCount:ledgerNames.length,principal:principal,principalAvailable:principalAvailable,annualInterestRate:rate,asOfDate:asOf,latestInterestDebitDate:latestDate?epfDateInputValue_(latestDate):'',historicalInterestAvailable:interestAvailable,historicalInterest:interest,matchStatus:mappedStatus,requiredAction:requiredAction,interestStatus:interestStatus};
  item.mappingMatchStatus='Exact Member ID'+(matches.length>1?' and loan-type match across '+matches.length+' Tally ledgers':' match')+'; '+(principalAvailable?'closing principal':'principal needs verification')+', '+(rate?'interest rate':'rate needs verification')+', '+(interestAvailable?'legacy interest':'legacy interest needs verification')+' shown for this member.';
  return item;
}

function epfGetLegacyLoanAdminData(token) {
  let phase='administrator access check';
  try { epfRequireAdmin_(token); phase='legacy confirmation worksheet'; const sheet=epfLegacyLoanCaseSheet_(); phase='Tally mapping worksheets'; const maps=epfLegacyLoanReferenceMaps_();
    phase='loan and member records'; const diagnostics={},candidates=epfLegacyLoanCandidates_(maps,diagnostics),cases=epfReadTable_(EPF_LEGACY_LOAN_CASES_,true).records;
    const newest=cases.slice().reverse(),openStatuses=['PENDING_MEMBER_REVIEW','SIGNED_PENDING_ADMIN_REVIEW','CORRECTION_REQUESTED','EMAIL_FAILED'];
    const openCases=newest.filter(function(c){return openStatuses.indexOf(String(epfReadCell_(c,'Case Status')||'').trim().toUpperCase())>=0;});
    const otherCases=newest.filter(function(c){return openStatuses.indexOf(String(epfReadCell_(c,'Case Status')||'').trim().toUpperCase())<0;}).slice(0,250);
    phase='loan dropdown and summary data';
    return epfLegacyLoanClientSafeValue_({success:true,candidates:candidates,cases:openCases.concat(otherCases),
      actionSummary:epfLegacyLoanActionSummary_(candidates,cases,maps),options:epfLegacyLoanDropdowns_(),warnings:diagnostics.snapshotWarnings||[]}); }
  catch(error){const message='Could not load '+phase+': '+String(error&&error.message||error||'Unexpected server error.');try{console.error('epfGetLegacyLoanAdminData: '+message+' '+String(error&&error.stack||''));}catch(ignoreLog){}return {success:false,message:message};}
}

// Dashboard only needs the counts. Keeping this response small avoids sending
// the full case register and candidate payload just to render the alert card.
function epfGetLegacyLoanAdminStatus(token) {
  let phase='administrator access check';
  try {
    epfRequireAdmin_(token);
    phase='Tally mapping worksheets';
    const maps=epfLegacyLoanReferenceMaps_();
    phase='legacy loan and member records';
    const diagnostics={},candidates=epfLegacyLoanCandidates_(maps,diagnostics),cases=epfReadTable_(EPF_LEGACY_LOAN_CASES_,false).records;
    phase='historical loan status summary';
    return epfLegacyLoanClientSafeValue_({success:true,actionSummary:epfLegacyLoanActionSummary_(candidates,cases,maps)});
  } catch(error) {
    const message='Could not load '+phase+': '+String(error&&error.message||error||'Unexpected server error.');
    try{console.error('epfGetLegacyLoanAdminStatus: '+message+' '+String(error&&error.stack||''));}catch(ignoreLog){}
    return {success:false,message:message};
  }
}

function epfGetLegacyLoanMappedReference(token, memberId, loanType) {
  try {
    epfRequireAdmin_(token);
    const candidate=epfLegacyLoanApplyImportedMap_({memberId:String(memberId||'').trim(),loanType:String(loanType||'').trim()},epfLegacyLoanReferenceMaps_());
    return {success:true,mappedReference:candidate.mappedReference||null,mappingMatchStatus:candidate.mappingMatchStatus||'',loanType:candidate.loanType||'',outstandingPrincipal:candidate.outstandingPrincipal==null?null:candidate.outstandingPrincipal,outstandingAsOfDate:candidate.outstandingAsOfDate||'',annualInterestRate:candidate.annualInterestRate||'',legacyInterestBaseAmount:candidate.legacyInterestBaseAmount==null?null:candidate.legacyInterestBaseAmount,outstandingInterest:candidate.outstandingInterest==null?null:candidate.outstandingInterest,legacyInterestThroughDate:candidate.legacyInterestThroughDate||''};
  } catch(error) { return {success:false,message:error.message||'The selected member’s Tally map could not be loaded.'}; }
}

function epfGetAdminPendingActionSummary(token) {
  try {
    epfRequireAdmin_(token);
    const count=function(sheetName,statusField,accepted){return epfReadTable_(sheetName,false).records.filter(function(r){return accepted.indexOf(epfNormalize_(epfReadCell_(r,statusField)))>=0;}).length;};
    const memberRequests=count(EPF_PORTAL_SHEETS.MEMBER_REQUESTS,'Request Status',['pending']);
    const intake=epfReadTable_('Member Detail Intake',false).records.filter(function(r){
      const stage=String(epfReadCell_(r,'Stage')||'');
      return ['pendingreview','approvalinprogress','approvalemailpending','awaitingemailconfirmation','emailverificationrequested','emailverificationlinkpending','emailacceptedprovisionally','mobilequery','correctionrequested'].indexOf(epfNormalize_(stage))>=0 || intakeLegacySubmittedStage_(stage);
    }).length;
    const loanRows=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,false).records;
    const loanStatus=function(r){return epfLoanApplicationStatusCanonical_(epfReadCell_(r,'Application Status'));};
    const loanVerify=loanRows.filter(function(r){return ['PENDING_SOCIETY_SCRUTINY','INCOMPLETE_DETAILS'].indexOf(loanStatus(r))>=0;}).length;
    const loanProcess=loanRows.filter(function(r){
      const status=loanStatus(r);
      return ['VERIFIED','PROCESSING','SANCTIONED_PENDING_PROCESSING_FEE','PROCESSING_FEE_RECEIVED','DISBURSEMENT_IN_PROGRESS'].indexOf(status)>=0 || (status==='DISBURSED' && Number(epfReadCell_(r,'Remaining Sanctioned Amount'))>0);
    }).length;
    const loanConsent=loanRows.filter(function(r){return ['PENDING_CONSENT','PENDING_THREE_PARTY_CONSENT'].indexOf(loanStatus(r))>=0;}).length;
    const memberships=epfAdminPendingMembershipCount_();
    const payments=epfPaymentReviewRows_().filter(function(r){return r['Verification Status']==='PENDING';}).length;
    const legacy=epfReadTable_(EPF_LEGACY_LOAN_CASES_,false).records.filter(function(r){return ['SIGNED_PENDING_ADMIN_REVIEW','CORRECTION_REQUESTED','EMAIL_FAILED'].indexOf(String(epfReadCell_(r,'Case Status')||''))>=0;}).length;
    const items=[
      {label:'Member requests and profile / nominee corrections',count:memberRequests,action:'admin-requests',title:'Requests & Grievances'},
      {label:'New member / nominee intake reviews',count:intake,action:'intake-queue',title:'Member details awaiting approval'},
      {label:'Loan applications for verification',count:loanVerify,action:'admin-verify-loans',title:'Verify Loan Applications'},
      {label:'Loan sanction, processing and disbursement',count:loanProcess,action:'admin-process-loans',title:'Process Loan Applications'},
      {label:'Loan consent follow-up',count:loanConsent,action:'admin-process-loans',title:'Process Loan Applications'},
      {label:'Payment intimations',count:payments,action:'admin-payment-verification',title:'Payment Verification'},
      {label:'Membership / nominee review',count:memberships,action:'admin-member-application',title:'Membership Applications'},
      {label:'Historical Tally loan confirmations',count:legacy,action:'admin-legacy-loans',title:'Complete Tally Loan Details'}
    ].filter(function(x){return x.count>0;});
    return {success:true,total:items.reduce(function(n,x){return n+x.count;},0),items:items};
  } catch(error) { return {success:false,message:error.message||'Pending Society actions could not be counted.'}; }
}

const EPF_LEGACY_TALLY_EVENT_CLASSES_ = ['EMI_RECEIPT','PART_PAYMENT','FORECLOSURE','DISBURSEMENT','INTEREST_POSTED','EXCLUDE'];

function epfLegacyLoanInferTallyEventClass_(row) {
  const saved=String(row['Legacy Loan Event Class']||'').trim().toUpperCase();
  if(EPF_LEGACY_TALLY_EVENT_CLASSES_.indexOf(saved)>=0)return saved;
  const voucher=String(row['Voucher Type']||'').toLowerCase(),text=(voucher+' '+String(row['Narration']||'')+' '+String(row['Reference']||'')).toLowerCase();
  const side=String(row['DrCr']||'').trim().toUpperCase();
  if(/interest|intrest/.test(text))return 'INTEREST_POSTED';
  if(/foreclos|full.?settle|pre.?close/.test(text))return 'FORECLOSURE';
  if(/part.?payment|part.?repay/.test(text))return 'PART_PAYMENT';
  if(side==='CR'&&/receipt|repayment|emi|recovery/.test(voucher))return 'EMI_RECEIPT';
  if(side==='DR'&&/payment|contra|disburse|advance/.test(voucher))return 'DISBURSEMENT';
  return '';
}

function epfLegacyLoanCandidateCountForMember_(memberId) {
  const id=String(memberId||'').trim(),loans=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,false).records;
  const count=loans.filter(function(row){
    const rowId=String(epfReadCell_(row,'Member ID')||'').trim(),app=String(epfReadCell_(row,'Application ID')||'').trim();
    const legacy=!app||/tally|legacy|import/i.test(String(epfReadCell_(row,'Loan Status')||'')+' '+String(epfReadCell_(row,'Source')||''));
    return rowId===id&&legacy&&!epfIsFestivalLoan_(row)&&epfNormalize_(epfReadCell_(row,'Loan Status'))!=='consolidated';
  }).length;
  if(count)return count;
  const member=epfGetMemberRecord_(id)||{},snapshot=epfLegacyLoanSnapshot_(id,member);
  return snapshot&&snapshot.valid&&Number(snapshot.value)>0?1:0;
}

function epfLegacyLoanTallyInterestCalculation_(input) {
  const d=input||{},memberId=String(d.memberId||'').trim(),loanType=String(d.loanType||'').trim();
  const through=epfParseLoanDate_(d.legacyInterestThroughDate),cutoff=epfParseLoanDate_(d.outstandingAsOfDate);
  const closingPrincipal=Number(d.outstandingPrincipal),rate=Number(d.annualInterestRate),carried=Math.max(0,Number(d.legacyInterestBaseAmount)||0);
  if(!memberId||!loanType||!through||!cutoff||!Number.isFinite(closingPrincipal)||closingPrincipal<0||!Number.isFinite(rate)||rate<=0||rate>100)throw new Error('Choose the member, loan type, closing balance, a valid interest rate and last interest-posted date before calculating.');
  if(through.getTime()>cutoff.getTime())throw new Error('The last interest-posted date must be on or before the closing-balance date.');
  const dateKey=function(value){return value?Utilities.formatDate(value,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';};
  const mapped=epfLegacyLoanApplyImportedMap_({memberId:memberId,loanType:loanType},epfLegacyLoanReferenceMaps_()).mappedReference;
  if(mapped&&mapped.historicalInterestAvailable&&dateKey(through)===mapped.asOfDate&&dateKey(cutoff)===mapped.asOfDate&&Math.abs(carried-Number(mapped.historicalInterest))<0.01){
    return {addition:0,total:carried,carried:carried,appliedMonths:0,skippedMonths:0,appliedDays:0,voucherCount:0,emiReceiptMonths:[],closingPrincipal:closingPrincipal,formula:'Imported Tally historical interest calculation carried through '+mapped.asOfDate+'; no pre-cutoff period was recalculated.'};
  }
  const bridge=epfTallyBridgeRows_('Portal Voucher Import'),all=bridge.records.filter(function(row){
    return String(row['Member ID']||'').trim()===memberId&&epfIsLoansAndAdvancesGroup_(row['Ledger Group']||row['Group Name']||row['Tally Group']);
  });
  if(!all.length)throw new Error('No member-mapped Loans & Advances vouchers were found in the Tally import. Map this member’s loan ledger before calculating legacy interest.');
  const throughMonthStart=new Date(through.getFullYear(),through.getMonth(),1);
  const monthHistory=all.map(function(row){return {row:row,date:epfParseLoanDate_(row['Date'])};}).filter(function(x){return x.date&&x.date.getTime()>=throughMonthStart.getTime()&&x.date.getTime()<=cutoff.getTime();});
  const interval=monthHistory.filter(function(x){return x.date.getTime()>through.getTime();});
  const accountCount=epfLegacyLoanCandidateCountForMember_(memberId),events=[],unresolved=[],monthsWithEmi={};
  monthHistory.forEach(function(item){
    const row=item.row,eventClass=epfLegacyLoanInferTallyEventClass_(row),mappedType=String(row['Legacy Loan Type']||'').trim();
    if(mappedType&&mappedType!==loanType)return;
    if(eventClass==='EXCLUDE')return;
    if(!mappedType&&accountCount!==1){if(eventClass==='EMI_RECEIPT'&&item.date.getTime()<=through.getTime())unresolved.push(String(row['Voucher Type']||'Voucher')+' '+String(row['Invoice Number']||row['Voucher Number']||'')+' (loan type needed to identify EMI month)');return;}
    if(eventClass==='EMI_RECEIPT')monthsWithEmi[Utilities.formatDate(item.date,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM')]=true;
  });
  interval.forEach(function(item){
    const row=item.row,eventClass=epfLegacyLoanInferTallyEventClass_(row),mappedType=String(row['Legacy Loan Type']||'').trim();
    if(mappedType&&mappedType!==loanType)return;
    if(eventClass==='EXCLUDE')return;
    if(!mappedType&&accountCount!==1){unresolved.push(String(row['Voucher Type']||'Voucher')+' '+String(row['Invoice Number']||row['Voucher Number']||'')+' (loan type not mapped)');return;}
    if(eventClass==='INTEREST_POSTED')throw new Error('Tally shows interest posted after the date entered for this loan type. Change the date to the latest posted interest date, then calculate again.');
    if(!eventClass){unresolved.push(String(row['Voucher Type']||'Voucher')+' '+String(row['Invoice Number']||row['Voucher Number']||'')+' ('+Utilities.formatDate(item.date,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MMM-yyyy')+')');return;}
    const amount=epfLegacyLoanNumericValue_(row['Ledger Amt']||row['Amount']||row['Ledger Amount']),side=String(row['DrCr']||'').trim().toUpperCase();
    if(!(amount>0)){unresolved.push(String(row['Voucher Type']||'Voucher')+' '+String(row['Invoice Number']||'')+' (amount missing)');return;}
    if((eventClass==='DISBURSEMENT'&&side!=='DR')||(['EMI_RECEIPT','PART_PAYMENT','FORECLOSURE'].indexOf(eventClass)>=0&&side!=='CR')){unresolved.push(String(row['Voucher Type']||'Voucher')+' '+String(row['Invoice Number']||'')+' (debit/credit side conflicts with '+eventClass+')');return;}
    events.push({date:item.date,amount:amount,eventClass:eventClass,rowNumber:Number(row._rowNumber),ledger:String(row['Ledger Name']||'')});
  });
  if(unresolved.length)throw new Error('Classify the listed Tally loan voucher rows and select their legacy loan type before calculating: '+unresolved.slice(0,8).join('; ')+(unresolved.length>8?' … and '+(unresolved.length-8)+' more.':''));
  events.sort(function(a,b){return a.date.getTime()-b.date.getTime()||a.rowNumber-b.rowNumber;});
  let principal=closingPrincipal;
  for(let i=events.length-1;i>=0;i--){const event=events[i];if(event.eventClass==='DISBURSEMENT')principal-=event.amount;else principal+=event.amount;}
  if(principal < -0.01)throw new Error('The classified Tally disbursements and receipts do not reconcile to the recorded closing principal. Review the event classifications and closing balance.');
  principal=Math.max(0,principal);
  const byDay={};events.forEach(function(event){const key=Utilities.formatDate(event.date,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd');(byDay[key]||(byDay[key]=[])).push(event);});
  let interest=0,appliedMonths=0,skippedMonths=0,appliedDays=0;
  const parts=[];
  const cursor=new Date(through.getFullYear(),through.getMonth(),through.getDate()+1),end=new Date(cutoff.getFullYear(),cutoff.getMonth(),cutoff.getDate());
  while(cursor.getTime()<=end.getTime()){
    const dayKey=Utilities.formatDate(cursor,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'),dayEvents=byDay[dayKey]||[],monthKey=Utilities.formatDate(cursor,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM');
    dayEvents.filter(function(e){return e.eventClass==='DISBURSEMENT';}).forEach(function(e){principal+=e.amount;});
    if(monthsWithEmi[monthKey]){interest+=principal*rate/100/365;appliedDays++;}
    // Same days grouped by balance, for showing how the figure was worked out (InterestStatement.js).
    const counted=!!monthsWithEmi[monthKey],lastPart=parts[parts.length-1];
    if(lastPart&&lastPart.counted===counted&&Math.abs(lastPart.principal-principal)<0.005){lastPart.to=new Date(cursor.getTime());lastPart.days++;}
    else parts.push({from:new Date(cursor.getTime()),to:new Date(cursor.getTime()),days:1,principal:principal,counted:counted});
    dayEvents.filter(function(e){return ['EMI_RECEIPT','PART_PAYMENT','FORECLOSURE'].indexOf(e.eventClass)>=0;}).forEach(function(e){principal=Math.max(0,principal-e.amount);});
    cursor.setDate(cursor.getDate()+1);
  }
  const monthCursor=new Date(through.getFullYear(),through.getMonth(),1),lastMonth=new Date(cutoff.getFullYear(),cutoff.getMonth(),1);
  while(monthCursor.getTime()<=lastMonth.getTime()){
    const key=Utilities.formatDate(monthCursor,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM');
    const nextMonth=new Date(monthCursor.getFullYear(),monthCursor.getMonth()+1,1),monthEnd=new Date(nextMonth.getFullYear(),nextMonth.getMonth(),nextMonth.getDate()-1);
    if(monthEnd.getTime()>through.getTime()&&monthCursor.getTime()<=cutoff.getTime()){
      if(monthsWithEmi[key])appliedMonths++;else skippedMonths++;
    }
    monthCursor.setMonth(monthCursor.getMonth()+1);
  }
  const addition=Math.round(interest*100)/100,total=Math.round((carried+addition)*100)/100;
  return {addition:addition,total:total,carried:carried,appliedMonths:appliedMonths,skippedMonths:skippedMonths,appliedDays:appliedDays,voucherCount:events.length,emiReceiptMonths:Object.keys(monthsWithEmi).sort(),closingPrincipal:closingPrincipal,parts:parts,formula:'Tally voucher history; daily simple interest only in months with an EMI receipt; interest postings remain separate and do not compound.'};
}

function epfAdminPreviewLegacyLoanInterest(token, input) {
  try { epfRequireAdmin_(token); return {success:true,calculation:epfLegacyLoanTallyInterestCalculation_(input)}; }
  catch(error) { return {success:false,message:error.message||'Legacy interest could not be calculated.'}; }
}

function epfCreateLegacyLoanReview_(data, admin, previewOnly) {
  previewOnly=previewOnly===true;
  const sourceType=String(data.sourceType||(Number(data.sourceRowNumber)>1?'LOAN_ROW':'MEMBER_SNAPSHOT')).trim().toUpperCase();
  const sourceRow=Number(data.sourceRowNumber)||0, sourceKey=String(data.sourceKey||'');
  let loan={},memberId=String(data.memberId||'').trim(),member=null,snapshot=null;
  if(sourceType==='MEMBER_SNAPSHOT'){
    if(!memberId||!sourceKey)throw new Error('Choose a member closing-snapshot row from the administrator list.');
    member=epfGetMemberRecord_(memberId);
    if(!member||epfLegacyMemberSnapshotKey_(member)!==sourceKey)throw new Error('The member closing balance or date changed. Reload the list before creating a review.');
    snapshot=epfLegacyLoanSnapshot_(memberId,member);
    if(!snapshot.valid||!(Number(snapshot.value)>0)||!snapshot.date||String(snapshot.source||'').indexOf('transferred to')>=0)throw new Error('A current, untransferred Members closing loan balance and as-of date are required.');
    const openRegular=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.filter(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===memberId&&!epfIsFestivalLoan_(row)&&epfLoanIsOpen_(row);});
    if(openRegular.length)throw new Error('This member already has an open regular-loan account. Complete that account row instead of creating a second account from the aggregate Members snapshot.');
  }else{
    if(!Number.isInteger(sourceRow)||sourceRow<2||!sourceKey)throw new Error('Choose an existing Tally loan row from the administrator list.');
    const table=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true);
    loan=table.records.find(function(r){return Number(r._rowNumber)===sourceRow;});
    if(!loan||epfLegacyLoanSnapshotKey_(loan)!==sourceKey)throw new Error('The selected Tally loan row changed. Reload the list before creating a review.');
    memberId=String(epfReadCell_(loan,'Member ID')||'').trim();
    member=epfGetMemberRecord_(memberId);
    snapshot=epfLegacyLoanSnapshot_(memberId,member||{});
  }
  if(!memberId||!member)throw new Error('The selected loan row is not linked to a current Members record.');
  const email=String(epfReadCell_(member,'Email ID')||epfReadCell_(member,'Email')||'').trim();
  const mobile=epfLegacyLoanWhatsAppMobile_(member),deliveryChannel=String(data.deliveryChannel||'EMAIL').trim().toUpperCase();
  if(!previewOnly&&['EMAIL','WHATSAPP'].indexOf(deliveryChannel)<0)throw new Error('Choose email or WhatsApp for the member notice.');
  if(!previewOnly&&deliveryChannel==='EMAIL'&&!email)throw new Error('This member has no registered email. Update and verify the member email, or prepare a WhatsApp draft if a registered mobile is available.');
  if(!previewOnly&&deliveryChannel==='WHATSAPP'&&!mobile)throw new Error('This member has no valid registered 10-digit Indian mobile number for WhatsApp.');
  const amount=Number(data.sanctionedAmount)||Number(epfReadCell_(loan,'Loan Amount Sanctioned'))||0;
  const disbursedAmount=Number(data.disbursedAmount)||epfLegacyLoanRefreshNumber_(loan,['Loan Amount Disbursed','Total Disbursed Amount'])||amount;
  const loanRequestType=epfRequired_(data.loanRequestType,'loan request type');
  if(['Fresh loan','Additional loan','Rebond / Refinance'].indexOf(loanRequestType)<0)throw new Error('Choose Fresh loan, Additional loan, or Rebond / Refinance.');
  const loanType=epfRequired_(data.loanType,'loan type'), purpose=epfRequired_(data.loanPurpose,'loan purpose');
  const sanctionDate=epfParseLoanDate_(data.sanctionDate)||epfParseLoanDate_(epfReadCell_(loan,'Sanction Date'));
  const loanDate=epfParseLoanDate_(data.loanAvailedDate)||epfParseLoanDate_(epfReadCell_(loan,'Loan Availed Date'))||epfParseLoanDate_(epfReadCell_(loan,'Last Disbursement Date'))||epfParseLoanDate_(epfReadCell_(loan,'Disbursement Date'))||epfParseLoanDate_(epfMemberFieldValue_(member,['Date of Latest Loan Availed','Latest Loan Availed Date','Latest Loan Date','Date of Last Loan','Date of Latest Loan Taken']));
  const firstEmiDate=epfParseLoanDate_(data.firstEmiDate)||epfParseLoanDate_(epfReadCell_(loan,'First EMI Date'));
  const asOf=epfParseLoanDate_(data.outstandingAsOfDate)||epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date'))||(snapshot&&snapshot.valid?epfParseLoanDate_(snapshot.date):null);
  const rate=Number(data.annualInterestRate), months=Number(data.repaymentMonths), emi=Number(data.emiAmount);
  const principal=data.outstandingPrincipal===''||data.outstandingPrincipal==null?(snapshot&&snapshot.valid?Number(snapshot.value):Number(epfReadCell_(loan,'Outstanding Principal'))||0):Number(data.outstandingPrincipal);
  const legacyInterestThroughDate=epfParseLoanDate_(data.legacyInterestThroughDate);
  const legacyInterestBaseAmount=Number(data.legacyInterestBaseAmount)||0;
  const legacyInterestCalc=epfLegacyLoanTallyInterestCalculation_({memberId:memberId,loanType:loanType,sourceType:sourceType,sourceRowNumber:sourceRow,legacyInterestThroughDate:legacyInterestThroughDate,outstandingAsOfDate:asOf,outstandingPrincipal:principal,annualInterestRate:rate,legacyInterestBaseAmount:legacyInterestBaseAmount});
  const legacyInterestCalculatedAddition=legacyInterestCalc.addition;
  const legacyInterestBalance=legacyInterestCalc.total;
  const interest=legacyInterestBalance, penalty=Number(data.outstandingPenalty)||0;
  if (!loanDate || !asOf || !sanctionDate || !firstEmiDate) throw new Error('Confirm the sanction date, actual loan availed date, first EMI date and outstanding as-of date.');
  const dropdowns=epfLegacyLoanDropdowns_();
  const normalizedType=function(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/s$/,'');};
  if(!dropdowns.loanTypes.some(function(value){return normalizedType(value)===normalizedType(loanType);})||dropdowns.loanPurposes.indexOf(purpose)<0||dropdowns.rates.indexOf(String(rate))<0||dropdowns.terms.indexOf(String(months))<0)throw new Error('Choose the loan type, purpose, interest rate and repayment term from the administrator dropdown lists.');
  if(['ACTIVE','CLOSED','SETTLED','RECOVERY / LEGAL REVIEW'].indexOf(String(data.loanStatus||'').toUpperCase())<0)throw new Error('Choose the account status from the administrator dropdown list.');
  if (!(amount>0)||!(disbursedAmount>0)||disbursedAmount>amount||!(rate>0&&rate<=100) || !Number.isInteger(months)||months<1||months>120||!(emi>0)) throw new Error('Enter valid sanctioned and disbursed amounts, and select the recorded interest rate, term and EMI. Disbursed amount cannot exceed sanctioned amount.');
  if(firstEmiDate.getTime()<sanctionDate.getTime())throw new Error('The first EMI date cannot be earlier than the loan sanction date.');
  const dateKey=function(value){const d=value instanceof Date?value:epfParseLoanDate_(value);return d&&!isNaN(d.getTime())?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';};
  const snapshotAsOfMatches=!!(snapshot&&snapshot.valid&&dateKey(asOf)===dateKey(snapshot.date)&&Math.abs(principal-Number(snapshot.value))<0.01);
  if (!Number.isFinite(principal)||principal<0||interest<0||penalty<0||legacyInterestBaseAmount<0||legacyInterestCalculatedAddition<0||!legacyInterestThroughDate||legacyInterestThroughDate.getTime()>asOf.getTime()) throw new Error('Select the last date interest was posted and enter valid non-negative opening balances. The interest date must be on or before the balance as-of date.');
  if(!legacyInterestThroughDate||Math.abs(legacyInterestBalance-(legacyInterestBaseAmount+legacyInterestCalculatedAddition))>0.01)throw new Error('Calculated opening interest must equal existing unpaid interest plus the automatically calculated simple interest.');
  const isFestival=epfIsFestivalLoan_({'Loan Type':loanType});
  const futureSchedule=isFestival?{success:true,rows:[]} : epfLegacyLoanEmiSchedule_(principal,rate,emi,asOf);
  const loanId=previewOnly?'PREVIEW-ONLY — assigned on email confirmation':epfLegacySystemLoanAccountId_();
  const caseId=previewOnly?'PREVIEW-ONLY':epfNewId_('LLR');
  const openingDate=new Date(asOf.getFullYear(),asOf.getMonth(),asOf.getDate()+1);
  const openingBalanceSource=snapshotAsOfMatches?'MEMBERS CLOSING SNAPSHOT':'TALLY ACCOUNT BALANCE';
  const review={caseId:caseId,sourceType:sourceType,sourceRowNumber:sourceRow,sourceKey:sourceKey,memberId:memberId,memberName:String(epfReadCell_(member,'Full Name')||epfReadCell_(member,'Member Name')||'Member'),memberEmail:email,existingLoanAccountId:String(epfReadCell_(loan,'Loan Account ID')||''),loanAccountId:loanId,sanctionDate:sanctionDate,amount:amount,disbursedAmount:disbursedAmount,loanRequestType:loanRequestType,loanType:loanType,purpose:purpose,loanAvailedDate:loanDate,firstEmiDate:firstEmiDate,rate:rate,months:months,emi:emi,principal:principal,legacyInterestThroughDate:legacyInterestThroughDate,legacyInterestBaseAmount:legacyInterestBaseAmount,legacyInterestCalculatedAddition:legacyInterestCalculatedAddition,legacyInterestBalance:legacyInterestBalance,legacyInterestCalc:legacyInterestCalc,interest:interest,penalty:penalty,asOf:asOf,openingDate:openingDate,openingBalanceSource:openingBalanceSource,status:String(data.loanStatus||'ACTIVE').toUpperCase()};
  const portalReviewUrl=epfLegacyLoanReviewPortalUrl_();
  if(previewOnly){
    const pdfPreview=epfLegacyLoanPdf_(review,null,'Draft for member review',true);
    return {success:true,loanAccountId:loanId,scheduleRows:futureSchedule.rows||[],firstInterestFromDate:futureSchedule.firstInterestFromDate||'',scheduleMessage:futureSchedule.success?'':futureSchedule.message,previewPdfBase64:pdfPreview.previewPdfBase64||'',previewPdfName:pdfPreview.fileName||'',memberName:review.memberName,memberEmail:email,memberMobile:mobile,deliveryChannel:deliveryChannel,loanType:loanType,portalReviewUrl:portalReviewUrl,emailSubject:epfLegacyLoanReviewEmailSubject_('[system-generated at submission]'),emailBody:epfLegacyLoanReviewEmailBody_(review.memberName,'[system-generated at submission]'),whatsappBody:epfLegacyLoanReviewWhatsAppBody_(review.memberName,'[system-generated at submission]',portalReviewUrl),message:'Private PDF and EMI schedule preview prepared. Temporary Drive files were removed; no email, loan, or accounting record was created.'};
  }
  const unsigned=epfLegacyLoanPdf_(review,null,'Draft for member review',false);
  const sheet=epfLegacyLoanCaseSheet_();
  const whatsappBody=epfLegacyLoanReviewWhatsAppBody_(review.memberName,loanId,portalReviewUrl);
  const whatsappUrl='https://wa.me/'+mobile+'?text='+encodeURIComponent(whatsappBody);
  epfAppendRecord_(EPF_LEGACY_LOAN_CASES_,{'Case ID':caseId,'Source Type':sourceType,'Source Row Number':sourceRow,'Source Snapshot Key':sourceKey,'Source Balance Key':sourceType==='LOAN_ROW'?epfLegacyLoanBalanceKey_(loan):epfLegacyMemberSnapshotKey_(member),'Opening Balance Snapshot Key':snapshotAsOfMatches?epfLegacyMemberSnapshotKey_(member):'','Opening Balance Source':openingBalanceSource,'Member ID':memberId,'Member Name':review.memberName,'Member Email':email,'Existing Loan Account ID':review.existingLoanAccountId,'Proposed Loan Account ID':loanId,'Tally Sanction Date':sanctionDate,'Tally Sanctioned Amount':amount,'Tally Disbursed Amount':disbursedAmount,'Loan Request Type':loanRequestType,'Loan Type':loanType,'Loan Purpose':purpose,'Loan Availed Date':loanDate,'First EMI Date':firstEmiDate,'Annual Interest Rate':rate,'Repayment Period (Months)':months,'EMI Amount':emi,'Outstanding Principal':principal,'Legacy Interest Through Date':legacyInterestThroughDate,'Legacy Interest Base Amount':legacyInterestBaseAmount,'Legacy Interest Calculated Addition':legacyInterestCalculatedAddition,'Legacy Interest Balance at Opening':legacyInterestBalance,'Outstanding Interest':interest,'Outstanding Penalty':penalty,'Outstanding As Of Date':asOf,'Opening Balance Date':openingDate,'Opening Principal':principal,'Opening Interest':interest,'Opening Penalty':penalty,'Loan Status':review.status,'Legacy Interest Calculation Basis':legacyInterestCalc.formula,'Legacy Interest Tally Voucher Count':legacyInterestCalc.voucherCount,'Legacy Interest EMI Receipt Months':legacyInterestCalc.emiReceiptMonths.join(', '),'Legacy Interest No-Recovery Months':legacyInterestCalc.skippedMonths,'Unsigned Confirmation PDF URL':unsigned.getUrl(),'Case Status':'PENDING_MEMBER_REVIEW','Created At':new Date(),'Created By':admin.userId,'Member Mobile':mobile,'Notification Channel':deliveryChannel,'Notification Status':deliveryChannel==='EMAIL'?'SENDING':'WHATSAPP_DRAFT_PREPARED','WhatsApp Draft URL':deliveryChannel==='WHATSAPP'?whatsappUrl:''});
  try {
    if(deliveryChannel==='WHATSAPP')return {success:true,caseId:caseId,loanAccountId:loanId,whatsappUrl:whatsappUrl,whatsappBody:whatsappBody,draftPdfUrl:unsigned.getUrl(),message:'The review case and member draft are ready. WhatsApp opened as a separate message draft; review it and press Send in WhatsApp. The portal does not send or verify WhatsApp delivery automatically.'};
    epfSendSocietyEmail_({to:email,subject:epfLegacyLoanReviewEmailSubject_(loanId),body:epfLegacyLoanReviewEmailBody_(review.memberName,loanId),attachments:[unsigned.getBlob()]});
  } catch(error) {
    try { const t=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Case Status','Review Remarks','Notification Status']); const r=t.records.find(function(x){return String(epfReadCell_(x,'Case ID'))===caseId;}); if(r)epfSetRecordFields_(t,r,{'Case Status':'EMAIL_FAILED','Notification Status':'EMAIL_FAILED','Review Remarks':'Draft exists; initial email failed. Admin may resend confirmation.'}); } catch(ignore) {}
    throw new Error('The draft case was created, but its email could not be sent. Reload the admin queue and choose Resend confirmation: '+(error.message||'email error'));
  }
  try{const saved=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Notification Status']);const row=saved.records.find(function(item){return String(epfReadCell_(item,'Case ID'))===caseId;});if(row)epfSetRecordFields_(saved,row,{'Notification Status':'EMAIL_SENT'});}catch(ignoreStatus){}
  return {success:true,caseId:caseId,loanAccountId:loanId,draftPdfUrl:unsigned.getUrl(),message:'The historical loan draft was emailed to the member. No loan or accounting balance has been changed.'};
}

function epfLegacyLoanPdf_(d, signatureBlob, label, previewOnly) {
  previewOnly=previewOnly===true;
  const name=(previewOnly?'PREVIEW - ':'')+'Historical Loan Confirmation - '+d.loanAccountId+'.pdf';
  const file=epfCreateLoanPdf_((previewOnly?'PREVIEW - ':'')+'Historical Loan Confirmation – '+d.loanAccountId,name,function(body){
    epfLoanDocumentHeading_(body,'HISTORICAL LOAN RECORD CONFIRMATION');
    body.appendParagraph('Status: '+label+' | Review case: '+d.caseId);
    if(previewOnly)body.appendParagraph('DRAFT PREVIEW — not emailed. The system loan account number will be assigned when you confirm email submission.');
    body.appendParagraph('This document records a historical loan account imported from Tally for reconciliation. It is not a new sanction or disbursement.');
    const money=function(value){return '₹'+Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});};
    const rows=[['Member ID',d.memberId],['Member name',d.memberName],['Society loan account',d.loanAccountId],['Loan request type',d.loanRequestType||'Not selected'],['Loan type',d.loanType],['Purpose',d.purpose],['Sanction date',Utilities.formatDate(d.sanctionDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')],['Sanctioned amount',money(d.amount)],['Historical disbursed amount on selected Tally record',money(d.disbursedAmount||d.amount)],['Loan availed / latest disbursement date',Utilities.formatDate(d.loanAvailedDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')],['First EMI date',d.firstEmiDate?Utilities.formatDate(d.firstEmiDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'):'Not recorded'],['Interest rate',d.rate+'% p.a.'],['Repayment term',d.months+' months'],['Historical EMI',money(d.emi)],['Tally closing principal as of '+Utilities.formatDate(d.asOf,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'),money(d.principal)],['Portal opening date',Utilities.formatDate(d.openingDate||new Date(d.asOf.getFullYear(),d.asOf.getMonth(),d.asOf.getDate()+1),Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')],['Legacy interest balance brought forward at the last calculated date',money(d.legacyInterestBaseAmount)],['Interest previously calculated through',d.legacyInterestThroughDate?Utilities.formatDate(d.legacyInterestThroughDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'):'Entered directly from Tally / Society record'],['Simple-interest addition through the closing date',money(d.legacyInterestCalculatedAddition)],['Legacy interest outstanding at opening (kept separate from principal)',money(d.legacyInterestBalance==null?d.interest:d.legacyInterestBalance)],['Opening penalty',money(d.penalty)],['Account status',d.status]];
    const table=body.appendTable([['Particulars','Society record']].concat(rows)); table.setBorderWidth(.5);
    try{table.setColumnWidth(0,205);table.setColumnWidth(1,275);}catch(ignoreTableWidth){}
    for(let r=0;r<table.getNumRows();r++)for(let c=0;c<table.getRow(r).getNumCells();c++){const cell=table.getCell(r,c);cell.setPaddingTop(4).setPaddingBottom(4);cell.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#293746');if(r===0)cell.setBackgroundColor('#e9f0f7').editAsText().setBold(true).setForegroundColor('#17365D');}
    if(d.principal>(d.disbursedAmount||d.amount))body.appendParagraph('The closing principal exceeds the disbursement shown for this historical record. A prior principal balance may have been carried into an additional or rebond loan. Verify the historical transfer against Tally; no interest is added to principal by this comparison.');
    body.appendParagraph('The legacy interest shown above is carried as interest, not added to principal. After the portal opening date, interest is calculated on principal only; the legacy interest itself does not earn interest. Any missing pre-cutoff interest is shown separately and is not treated as principal.');
    if(!epfIsFestivalLoan_({'Loan Type':d.loanType})){
      const schedule=epfLegacyLoanEmiSchedule_(d.principal,d.rate,d.emi,d.asOf);
      if(schedule.success){
        body.appendParagraph('Indicative future EMI schedule. It starts 05 January 2027, due on the 5th monthly. The first monthly interest period begins '+schedule.firstInterestFromDate+' (or the later balance-as-of date); later periods use actual days between due dates. Earlier interest and penalty remain separate from principal and must be reconciled in their own balance fields. Later verified receipts or disbursements may change this schedule.');
        const scheduleRows=[['Instalment','Due date','Opening principal (₹)','Interest (₹)','Principal (₹)','EMI (₹)','Closing principal (₹)']].concat(schedule.rows.map(function(row){return [String(row.number),row.dueDate,row.opening.toFixed(2),row.interest.toFixed(2),row.principal.toFixed(2),row.emi.toFixed(2),row.closing.toFixed(2)];}));
        const scheduleTable=body.appendTable(scheduleRows);scheduleTable.setBorderWidth(.35);
        try{[45,65,78,55,65,52,78].forEach(function(width,index){scheduleTable.setColumnWidth(index,width);});}catch(ignoreScheduleWidth){}
        for(let r=0;r<scheduleTable.getNumRows();r++)for(let c=0;c<scheduleTable.getRow(r).getNumCells();c++){const cell=scheduleTable.getCell(r,c);cell.setPaddingTop(3).setPaddingBottom(3);cell.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(8).setForegroundColor('#293746');if(r===0)cell.setBackgroundColor('#e9f0f7').editAsText().setBold(true).setForegroundColor('#17365D');}
      }else body.appendParagraph('Future EMI schedule was not generated: '+schedule.message+' Please verify the current principal, annual rate, EMI and balance date with the Society before confirming.');
    }
    body.appendParagraph('Member confirmation: I reviewed the particulars above. I confirm them as accurate, or I have returned the case for correction through the portal. I understand this record does not create a new disbursement.');
    if(d.memberComment)body.appendParagraph('Member comment for Society review: '+String(d.memberComment));
    if(signatureBlob) epfLoanSignatureBox_(body,'MEMBER', ['Member: '+d.memberName,'Member ID: '+d.memberId,'Signed in the Member Portal with email-OTP session'],{signatureBlob:signatureBlob,capturedAt:Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy, hh:mm a')});
    else body.appendParagraph('Member signature: to be completed inside the authenticated Member Portal.');
    const signatory=epfSocietyCorrespondenceSignatory_();
    epfAppendSignatureBox_(body,'SOCIETY AUTHORISED SIGNATORY',signatory.name,signatory.designation,epfSocietyCorrespondenceSignatureFileId_());
  },previewOnly?'':d.memberEmail,previewOnly);
  return file;
}

function epfLegacyLoanCaseStatusKey_(value) {
  return String(value==null?'':value).trim().toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_+|_+$/g,'');
}

function epfGetMyLegacyLoanReviews(token) {
  try {
    const member=epfRequireMember_(token),records=epfReadTable_(EPF_LEGACY_LOAN_CASES_,false).records;
    const mine=records.filter(function(r){return epfMemberIdMatches_(epfReadCell_(r,'Member ID'),member.memberId);});
    const active=['PENDING_MEMBER_REVIEW','CORRECTION_REQUESTED','EMAIL_FAILED'];
    const cases=mine.filter(function(r){return active.indexOf(epfLegacyLoanCaseStatusKey_(epfReadCell_(r,'Case Status')))>=0;});
    const otherCases=mine.filter(function(r){return active.indexOf(epfLegacyLoanCaseStatusKey_(epfReadCell_(r,'Case Status')))<0;}).map(function(r){
      return {caseId:String(epfReadCell_(r,'Case ID')||''),loanAccountId:String(epfReadCell_(r,'Proposed Loan Account ID')||''),status:epfLegacyLoanCaseStatusKey_(epfReadCell_(r,'Case Status'))};
    });
    return {success:true,cases:cases.map(function(r){return {
      caseId:epfReadCell_(r,'Case ID'),memberId:epfReadCell_(r,'Member ID'),memberName:epfReadCell_(r,'Member Name'),loanAccountId:epfReadCell_(r,'Proposed Loan Account ID'),existingLoanAccountId:epfReadCell_(r,'Existing Loan Account ID'),
      loanRequestType:epfReadCell_(r,'Loan Request Type'),loanType:epfReadCell_(r,'Loan Type'),purpose:epfReadCell_(r,'Loan Purpose'),
      sanctionDate:epfToClientValue_(epfReadCell_(r,'Tally Sanction Date')),amount:Number(epfReadCell_(r,'Tally Sanctioned Amount'))||0,
      disbursedAmount:Number(epfReadCell_(r,'Tally Disbursed Amount'))||0,loanAvailedDate:epfToClientValue_(epfReadCell_(r,'Loan Availed Date')),
      firstEmiDate:epfToClientValue_(epfReadCell_(r,'First EMI Date')),rate:epfReadCell_(r,'Annual Interest Rate'),
      months:epfReadCell_(r,'Repayment Period (Months)'),emi:epfReadCell_(r,'EMI Amount'),principal:epfReadCell_(r,'Outstanding Principal'),
      legacyInterestThroughDate:epfToClientValue_(epfReadCell_(r,'Legacy Interest Through Date')),
      legacyInterestBaseAmount:Number(epfReadCell_(r,'Legacy Interest Base Amount'))||0,
      legacyInterestCalculatedAddition:Number(epfReadCell_(r,'Legacy Interest Calculated Addition'))||0,
      legacyInterestBalance:Number(epfReadCell_(r,'Legacy Interest Balance at Opening'))||Number(epfReadCell_(r,'Outstanding Interest'))||0,
      interest:Number(epfReadCell_(r,'Outstanding Interest'))||0,penalty:Number(epfReadCell_(r,'Outstanding Penalty'))||0,
      asOf:epfToClientValue_(epfReadCell_(r,'Outstanding As Of Date')),openingDate:epfToClientValue_(epfReadCell_(r,'Opening Balance Date')),
      status:epfLegacyLoanCaseStatusKey_(epfReadCell_(r,'Case Status')),remarks:epfReadCell_(r,'Review Remarks'),
      memberComment:epfReadCell_(r,'Member Review Comment'),draftPdfUrl:epfReadCell_(r,'Unsigned Confirmation PDF URL')
    };}),otherCases:otherCases};
  } catch(error){return {success:false,message:error.message||'Historical loan confirmation could not be loaded.'};}
}

function epfSubmitLegacyLoanConfirmation(token, caseId, confirm, signatureDataUrl, correctionNote) {
  let createdSignature=null, signedPdf=null, updated=false;
  try {
    const member=epfRequireMember_(token), id=epfRequired_(caseId,'confirmation case ID');
    const table=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Member ID','Case Status','Signature File ID','Signature Captured At','Signed Confirmation PDF URL','Member Submitted At','Review Remarks','Member Review Comment']);
    const record=table.records.find(function(r){return String(epfReadCell_(r,'Case ID')).trim()===id&&epfMemberIdMatches_(epfReadCell_(r,'Member ID'),member.memberId);});
    if(!record||['PENDING_MEMBER_REVIEW','CORRECTION_REQUESTED','EMAIL_FAILED'].indexOf(epfLegacyLoanCaseStatusKey_(epfReadCell_(record,'Case Status')))<0) throw new Error('This historical loan review is not pending for your member account.');
    const dataUrl=String(signatureDataUrl||'').trim(),match=dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    const data={caseId:id,memberId:member.memberId,memberName:epfReadCell_(record,'Member Name'),loanAccountId:epfReadCell_(record,'Proposed Loan Account ID'),loanRequestType:epfReadCell_(record,'Loan Request Type'),loanType:epfReadCell_(record,'Loan Type'),purpose:epfReadCell_(record,'Loan Purpose'),sanctionDate:epfParseLoanDate_(epfReadCell_(record,'Tally Sanction Date')),amount:Number(epfReadCell_(record,'Tally Sanctioned Amount'))||0,disbursedAmount:Number(epfReadCell_(record,'Tally Disbursed Amount'))||0,loanAvailedDate:epfParseLoanDate_(epfReadCell_(record,'Loan Availed Date')),firstEmiDate:epfParseLoanDate_(epfReadCell_(record,'First EMI Date')),rate:Number(epfReadCell_(record,'Annual Interest Rate'))||0,months:Number(epfReadCell_(record,'Repayment Period (Months)'))||0,emi:Number(epfReadCell_(record,'EMI Amount'))||0,principal:Number(epfReadCell_(record,'Outstanding Principal'))||0,legacyInterestThroughDate:epfParseLoanDate_(epfReadCell_(record,'Legacy Interest Through Date')),legacyInterestBaseAmount:Number(epfReadCell_(record,'Legacy Interest Base Amount'))||0,legacyInterestCalculatedAddition:Number(epfReadCell_(record,'Legacy Interest Calculated Addition'))||0,legacyInterestBalance:Number(epfReadCell_(record,'Legacy Interest Balance at Opening'))||Number(epfReadCell_(record,'Outstanding Interest'))||0,interest:Number(epfReadCell_(record,'Outstanding Interest'))||0,penalty:Number(epfReadCell_(record,'Outstanding Penalty'))||0,asOf:epfParseLoanDate_(epfReadCell_(record,'Outstanding As Of Date')),openingDate:epfParseLoanDate_(epfReadCell_(record,'Opening Balance Date')),status:epfReadCell_(record,'Loan Status'),memberEmail:epfReadCell_(record,'Member Email')};
    if(String(confirm||'').toLowerCase()!=='true'){const note=epfRequired_(correctionNote,'correction details');epfSetRecordFields_(table,record,{'Case Status':'CORRECTION_REQUESTED','Member Review Comment':epfLimit_(note,1000,'member comment'),'Review Remarks':epfLimit_(note,1000,'correction details'),'Member Submitted At':new Date()});return {success:true,message:'Your comment was sent to the Society. Sign the displayed details to complete the confirmation.'};}
    if(!match||match[1].length>420000)throw new Error('Draw your signature in the box before confirming.');
    const bytes=Utilities.base64Decode(match[1]);if(bytes.length>300*1024)throw new Error('Signature image exceeds the portal size limit. Draw a simpler signature.');
    createdSignature=epfLoanDocumentFolder_().createFile(Utilities.newBlob(bytes,'image/png',id+'_member_signature.png'));
    const memberComment=String(correctionNote||'').trim();
    data.memberComment=memberComment?epfLimit_(memberComment,1000,'member comment'):'';
    signedPdf=epfLegacyLoanPdf_(data,createdSignature.getBlob(),'Signed by member; awaiting Society review');
    epfSetRecordFields_(table,record,{'Signature File ID':createdSignature.getId(),'Signature Captured At':new Date(),'Signed Confirmation PDF URL':signedPdf.getUrl(),'Case Status':'SIGNED_PENDING_ADMIN_REVIEW','Member Submitted At':new Date(),'Member Review Comment':data.memberComment,'Review Remarks':memberComment?'Member confirmed review and submitted this comment for Society attention.':''});updated=true;
    try{epfAppendRecord_(EPF_PORTAL_SHEETS.DOCUMENTS,{'Document ID':epfNewId_('DOC'),'Member ID':member.memberId,'Document Type':'Signed historical loan confirmation','Document Name':signedPdf.getName(),'File URL':signedPdf.getUrl(),'Verification Status':'PENDING SOCIETY REVIEW','Upload Date':new Date(),'Verified By':'','Remarks':'Historical Tally loan review '+id+'; no new disbursement.'});}catch(ignoreDocLog){}
    return {success:true,message:'Your signed historical-loan confirmation was submitted to the Society for review. No new disbursement or payment was recorded.',pdfUrl:signedPdf.getUrl()};
  }catch(error){if(!updated){if(signedPdf)try{signedPdf.setTrashed(true);}catch(ignore1){}if(createdSignature)try{createdSignature.setTrashed(true);}catch(ignore2){}}return {success:false,message:error.message||'Historical loan confirmation could not be submitted.'};}
}

function epfReviewLegacyLoanCase(token, caseId, decision, remarks) {
  try {
    const admin=epfRequireAdmin_(token), id=epfRequired_(caseId,'case ID'), action=String(decision||'').toUpperCase();
    const cases=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Source Type','Source Row Number','Source Snapshot Key','Source Balance Key','Opening Balance Snapshot Key','Opening Balance Source','Member ID','Member Name','Member Email','Existing Loan Account ID','Proposed Loan Account ID','Tally Sanction Date','Tally Sanctioned Amount','Tally Disbursed Amount','Loan Request Type','Case Status','Signed Confirmation PDF URL','Loan Type','Loan Purpose','Loan Availed Date','First EMI Date','Annual Interest Rate','Repayment Period (Months)','EMI Amount','Outstanding Principal','Legacy Interest Through Date','Legacy Interest Base Amount','Legacy Interest Calculated Addition','Legacy Interest Balance at Opening','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Opening Balance Date','Opening Principal','Opening Interest','Opening Penalty','Loan Status','Reviewed By','Reviewed At','Review Remarks','Member Update Email Status','Member Update Email Sent At','Member Update Email Error']);
    const record=cases.records.find(function(r){return String(epfReadCell_(r,'Case ID'))===id;});
    if(!record||String(epfReadCell_(record,'Case Status'))!=='SIGNED_PENDING_ADMIN_REVIEW')throw new Error('Only a member-signed case can be accepted or returned for correction.');
    if(action==='RETURN_FOR_CORRECTION'){
      const note=epfRequired_(remarks,'correction request');
      epfSetRecordFields_(cases,record,{'Case Status':'CORRECTION_REQUESTED','Review Remarks':epfLimit_(note,1000,'correction request'),'Reviewed By':admin.userId,'Reviewed At':new Date()});
      try{epfSendSocietyEmail_({to:String(epfReadCell_(record,'Member Email')||''),subject:'Correction requested for historical loan details – '+String(epfReadCell_(record,'Proposed Loan Account ID')||''),body:'Dear '+String(epfReadCell_(record,'Member Name')||'Member')+',\n\nThe Society reviewed your historical loan confirmation and requests this correction before acceptance:\n\n'+note+'\n\nPlease sign in to the Member Portal and open My Loans → Confirm Historical Loan Details.\n\nYours faithfully,\nFor '+APP_CONFIG.SOCIETY_NAME+' (R)\nAuthorised Signatory\n'+APP_CONFIG.SOCIETY_LOCATION});}catch(ignoreEmail){}
      return {success:true,message:'Correction request recorded. An email was sent to the member with the required correction.'};
    }
    if(action!=='ACCEPT')throw new Error('Choose Accept or Return for correction.');
    const sourceType=String(epfReadCell_(record,'Source Type')||'LOAN_ROW').toUpperCase();
    const rowNumber=Number(epfReadCell_(record,'Source Row Number'))||0;
    const loans=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS,['Loan Account ID','Legacy Tally Loan Account ID','Member ID','Application ID','Loan Request Type','Loan Type','Loan Purpose','Loan Amount Sanctioned','Loan Amount Disbursed','Sanction Date','Disbursement Date','First Disbursement Date','Last Disbursement Date','First EMI Date','Annual Interest Rate','Repayment Period (Months)','EMI Amount','Outstanding Principal','Legacy Interest Through Date','Legacy Interest Base Amount','Legacy Interest Calculated Addition','Legacy Interest Balance at Opening','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Opening Balance Date','Opening Principal','Opening Interest','Opening Penalty','Opening Balance Source','Loan Status','Source','Legacy Loan Confirmation Case ID','Signed Historical Loan Confirmation URL','Refreshed Terms Notice Required']);
    let loan=sourceType==='LOAN_ROW'?loans.records.find(function(r){return Number(r._rowNumber)===rowNumber;}):null;
    if(sourceType==='LOAN_ROW'&&(!loan||epfLegacyLoanSnapshotKey_(loan)!==String(epfReadCell_(record,'Source Snapshot Key'))))throw new Error('The original Tally loan row changed after review began. Reconcile it before accepting; no loan data was changed.');
    if(sourceType==='LOAN_ROW'&&String(epfReadCell_(record,'Source Balance Key')||'')&&epfLegacyLoanBalanceKey_(loan)!==String(epfReadCell_(record,'Source Balance Key')))throw new Error('The recorded Tally balance or latest disbursement changed after the member review started. Refresh the balance and create a revised confirmation before acceptance.');
    let snapshotMember=null;
    const previousAccountId=String(epfReadCell_(record,'Existing Loan Account ID')||'').trim();
    if(sourceType==='MEMBER_SNAPSHOT'){
      snapshotMember=epfGetMemberRecord_(String(epfReadCell_(record,'Member ID')||''));
      const savedSnapshotKey=String(epfReadCell_(record,'Source Snapshot Key')||'');
      if(!snapshotMember||([epfLegacyMemberSnapshotKey_(snapshotMember),epfLegacyMemberSnapshotKeyV1_(snapshotMember)].indexOf(savedSnapshotKey)<0))throw new Error('The member closing snapshot changed after review began. Reload and reconcile it before accepting.');
      const openRegular=loans.records.filter(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===String(epfReadCell_(record,'Member ID')||'').trim()&&!epfIsFestivalLoan_(row)&&epfLoanIsOpen_(row);});
      if(openRegular.length)throw new Error('The member now has an open regular-loan account. Complete that account instead of creating a second account from the aggregate snapshot.');
    }
    const openingSnapshotKey=String(epfReadCell_(record,'Opening Balance Snapshot Key')||'').trim();
    if(openingSnapshotKey){
      snapshotMember=snapshotMember||epfGetMemberRecord_(String(epfReadCell_(record,'Member ID')||''));
      if(!snapshotMember||epfLegacyMemberSnapshotKey_(snapshotMember)!==openingSnapshotKey)throw new Error('The 30-Sep member closing balance changed after confirmation was prepared. Reconcile the opening balance and send a revised confirmation before acceptance.');
    }
    const accountId=String(epfReadCell_(record,'Proposed Loan Account ID')||'');
    if(loans.records.some(function(r){return String(epfReadCell_(r,'Loan Account ID')||'')===accountId&&Number(r._rowNumber)!==rowNumber;}))throw new Error('The proposed loan account number already exists. Start a fresh reconciliation case.');
    const date=epfParseLoanDate_(epfReadCell_(record,'Loan Availed Date'));
    const fields={'Loan Account ID':accountId,'Legacy Tally Loan Account ID':previousAccountId,'Member ID':String(epfReadCell_(record,'Member ID')||''),'Loan Request Type':epfReadCell_(record,'Loan Request Type')||'','Loan Type':epfReadCell_(record,'Loan Type'),'Loan Purpose':epfReadCell_(record,'Loan Purpose'),'Loan Amount Sanctioned':Number(epfReadCell_(record,'Tally Sanctioned Amount'))||0,'Loan Amount Disbursed':Number(epfReadCell_(record,'Tally Disbursed Amount'))||Number(epfReadCell_(record,'Tally Sanctioned Amount'))||0,'Disbursement Spell':1,'Sanction Date':epfReadCell_(record,'Tally Sanction Date'),'Disbursement Date':date,'First Disbursement Date':date,'Last Disbursement Date':date,'First EMI Date':epfReadCell_(record,'First EMI Date'),'Annual Interest Rate':Number(epfReadCell_(record,'Annual Interest Rate')),'Repayment Period (Months)':Number(epfReadCell_(record,'Repayment Period (Months)')),'EMI Amount':Number(epfReadCell_(record,'EMI Amount')),'Outstanding Principal':Number(epfReadCell_(record,'Outstanding Principal'))||0,'Legacy Interest Through Date':epfReadCell_(record,'Legacy Interest Through Date')||'','Legacy Interest Base Amount':Number(epfReadCell_(record,'Legacy Interest Base Amount'))||0,'Legacy Interest Calculated Addition':Number(epfReadCell_(record,'Legacy Interest Calculated Addition'))||0,'Legacy Interest Balance at Opening':Number(epfReadCell_(record,'Legacy Interest Balance at Opening'))||Number(epfReadCell_(record,'Outstanding Interest'))||0,'Outstanding Interest':Number(epfReadCell_(record,'Opening Interest')===''?epfReadCell_(record,'Outstanding Interest'):epfReadCell_(record,'Opening Interest'))||0,'Outstanding Penalty':Number(epfReadCell_(record,'Opening Penalty')===''?epfReadCell_(record,'Outstanding Penalty'):epfReadCell_(record,'Opening Penalty'))||0,'Outstanding As Of Date':epfReadCell_(record,'Outstanding As Of Date'),'Opening Balance Date':epfReadCell_(record,'Opening Balance Date'),'Opening Principal':Number(epfReadCell_(record,'Opening Principal'))||Number(epfReadCell_(record,'Outstanding Principal'))||0,'Opening Interest':Number(epfReadCell_(record,'Opening Interest'))||0,'Opening Penalty':Number(epfReadCell_(record,'Opening Penalty'))||0,'Opening Balance Source':epfReadCell_(record,'Opening Balance Source')||'TALLY ACCOUNT BALANCE','Loan Status':String(epfReadCell_(record,'Loan Status')||'ACTIVE'),'Source':sourceType==='MEMBER_SNAPSHOT'?'Legacy member closing snapshot':'Historical Tally record','Legacy Loan Confirmation Case ID':id,'Signed Historical Loan Confirmation URL':epfReadCell_(record,'Signed Confirmation PDF URL'),'Refreshed Terms Notice Required':'YES'};
    if(sourceType==='MEMBER_SNAPSHOT'){
      epfAppendRecord_(EPF_PORTAL_SHEETS.LOANS,fields);
      loan=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountId&&String(epfReadCell_(row,'Member ID')||'').trim()===String(epfReadCell_(record,'Member ID')||'').trim();});
      const members=epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS,['Regular Loan Snapshot Transferred To','Regular Loan Snapshot Transfer Date']);
      const currentMember=members.records.find(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===String(epfReadCell_(record,'Member ID')||'').trim();});
      if(!currentMember)throw new Error('Loan account was added but the Members snapshot transfer marker could not be found. Society review is required before retrying.');
      epfSetRecordFields_(members,currentMember,{'Regular Loan Snapshot Transferred To':accountId,'Regular Loan Snapshot Transfer Date':new Date()});
    } else {
      epfSetRecordFields_(loans,loan,fields);
      if(previousAccountId&&previousAccountId!==accountId)epfLegacyRekeyLoanReferences_(previousAccountId,accountId,String(epfReadCell_(record,'Member ID')||''));
    }
    const openingDate=epfParseLoanDate_(epfReadCell_(record,'Opening Balance Date'))||new Date(epfParseLoanDate_(epfReadCell_(record,'Outstanding As Of Date')).getTime()+86400000);
    const openingPrincipal=Number(epfReadCell_(record,'Opening Principal'))||Number(epfReadCell_(record,'Outstanding Principal'))||0;
    epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':id+'-OPENING-BALANCE','Loan Account ID':accountId,'Application ID':'','Member ID':String(epfReadCell_(record,'Member ID')||''),'Loan Type':epfReadCell_(record,'Loan Type')||'','Entry Type':'OPENING BALANCE','Transaction Date':openingDate,'Principal Disbursed':0,'Principal Repaid':0,'Interest Paid':0,'Penalty Assessed':0,'Penalty Paid':0,'Total Amount':0,'Outstanding Principal After':openingPrincipal,'Outstanding Interest After':Number(epfReadCell_(record,'Opening Interest'))||0,'Outstanding Penalty After':Number(epfReadCell_(record,'Opening Penalty'))||0,'Receipt Number':'','Payment Mode':'Tally closing balance carry-forward','Bank/UPI Reference':'','Verification Status':'VERIFIED','Verified By':admin.userId,'Remarks':'Tally closing snapshot as of '+Utilities.formatDate(epfParseLoanDate_(epfReadCell_(record,'Outstanding As Of Date')),Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')+' carried forward as portal opening balance on '+Utilities.formatDate(openingDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')+'. No pre-opening interest, penalty, receipt or disbursement was calculated or created.'},true);
    if(openingSnapshotKey&&sourceType!=='MEMBER_SNAPSHOT'){
      const members=epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS,['Regular Loan Snapshot Transferred To','Regular Loan Snapshot Transfer Amount','Regular Loan Snapshot Transfer Date']);
      const currentMember=members.records.find(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===String(epfReadCell_(record,'Member ID')||'').trim();});
      if(currentMember)epfSetRecordFields_(members,currentMember,{'Regular Loan Snapshot Transferred To':accountId,'Regular Loan Snapshot Transfer Amount':openingPrincipal,'Regular Loan Snapshot Transfer Date':new Date()});
    }
    epfSetRecordFields_(cases,record,{'Case Status':'ACCEPTED','Reviewed By':admin.userId,'Reviewed At':new Date(),'Review Remarks':epfLimit_(remarks||'Accepted after member signature review.',1000,'review remarks')});
    let memberEmailSent=false,memberEmailError='';
    try{
      const signatureId=String(epfReadCell_(record,'Signature File ID')||'');
      const amountText=Number(epfReadCell_(loan,'Loan Amount Disbursed')||epfReadCell_(loan,'Loan Amount Sanctioned')||epfReadCell_(record,'Tally Sanctioned Amount'))||0;
      const principal=Number(epfReadCell_(loan,'Outstanding Principal')||epfReadCell_(record,'Outstanding Principal'))||0;
      const interest=Number(epfReadCell_(loan,'Outstanding Interest')||epfReadCell_(record,'Outstanding Interest'))||0;
      const penalty=Number(epfReadCell_(loan,'Outstanding Penalty')||epfReadCell_(record,'Outstanding Penalty'))||0;
      const emi=Number(epfReadCell_(loan,'EMI Amount')||epfReadCell_(record,'EMI Amount'))||0;
      const asOf=epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date')||epfReadCell_(record,'Outstanding As Of Date'));
      const lastDate=epfParseLoanDate_(epfReadCell_(loan,'Last Disbursement Date')||epfReadCell_(loan,'Disbursement Date')||date);
      const dateText=function(value){return value?Utilities.formatDate(value,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy'):'not recorded';};
      epfSendSocietyEmail_({to:String(epfReadCell_(record,'Member Email')||''),subject:'Historical loan account updated – '+accountId,body:'Date: '+dateText(new Date())+'\n\nDear '+String(epfReadCell_(record,'Member Name')||'Member')+',\n\nThe Society accepted your signed historical loan confirmation. Your existing Tally loan record is now linked in the portal to system-generated loan account '+accountId+'. This update does not create a new loan or disbursement.\n\nLoan request type: '+String(epfReadCell_(loan,'Loan Request Type')||'Not recorded')+'\nLoan type: '+String(epfReadCell_(loan,'Loan Type')||epfReadCell_(record,'Loan Type')||'Not recorded')+'\nRecorded disbursed amount: ₹'+amountText.toLocaleString('en-IN')+'\nLatest recorded disbursement date: '+dateText(lastDate)+'\nTally closing principal: ₹'+principal.toLocaleString('en-IN')+' as of '+dateText(asOf)+'\nPortal opening date: '+dateText(openingDate)+'\nLegacy interest at opening (carried separately; it does not earn interest): ₹'+Number(epfReadCell_(loan,'Legacy Interest Balance at Opening')||epfReadCell_(loan,'Opening Interest')||0).toLocaleString('en-IN')+'\nInterest previously calculated through: '+dateText(epfParseLoanDate_(epfReadCell_(loan,'Legacy Interest Through Date')))+'\nLegacy simple-interest addition recorded: ₹'+Number(epfReadCell_(loan,'Legacy Interest Calculated Addition')||0).toLocaleString('en-IN')+'\nOpening penalty: ₹'+Number(epfReadCell_(loan,'Opening Penalty')||0).toLocaleString('en-IN')+'\nMonthly EMI currently recorded: ₹'+emi.toLocaleString('en-IN')+'\n\nInterest, EMI arrears and penalties are calculated from the opening date onward. Transactions dated on or before the closing-balance cutoff are not added again to this opening balance. The refreshed repayment notice, including the EMI schedule starting 05 January 2027, will be prepared after the Society reconciles subsequent bank/cash payment and disbursement records. For future payment intimations, quote loan account ID '+accountId+'. If any amount, date or EMI needs correction, contact the Society and quote this account ID. The signed historical confirmation is retained in the Society record.\n\nYours faithfully,\nFor '+APP_CONFIG.SOCIETY_NAME+' (R)\nAuthorised Signatory\n'+APP_CONFIG.SOCIETY_LOCATION,attachments:signatureId?[DriveApp.getFileById(signatureId).getBlob()]:[]});
      memberEmailSent=true;
    }catch(emailError){memberEmailError=String(emailError&&emailError.message||emailError||'Email could not be sent.');}
    epfSetRecordFields_(cases,record,{'Member Update Email Status':memberEmailSent?'SENT':'FAILED','Member Update Email Sent At':memberEmailSent?new Date():'','Member Update Email Error':memberEmailError});
    return {success:true,emailSent:memberEmailSent,emailError:memberEmailError,message:(sourceType==='MEMBER_SNAPSHOT'?'A new legacy loan account was created from the Members closing snapshot and linked to account ':'Historical details were added to the existing Tally loan row and linked to account ')+accountId+'. The recorded EMI, current balance, latest date and account ID were included in the member email. '+(memberEmailSent?'Email sent.':'Email not sent: '+memberEmailError+' The failure is recorded on the confirmation case.')+' No new disbursement, receipt or payment entry was created.'};
  }catch(error){return {success:false,message:error.message||'The historical loan case could not be reviewed.'};}
}

/* Public google.script.run entry points; underscore helpers remain server-only. */
function epfAdminReviseLegacyLoanReview(token, caseId, data) {
  try {
    epfRequireAdmin_(token);
    const cases=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Source Row Number','Source Snapshot Key','Opening Balance Snapshot Key','Opening Balance Source','Member ID','Member Name','Member Email','Proposed Loan Account ID','Tally Sanction Date','Tally Sanctioned Amount','Tally Disbursed Amount','Loan Request Type','Opening Balance Date','Opening Principal','Opening Interest','Opening Penalty','Case Status']);
    const record=cases.records.find(function(r){return String(epfReadCell_(r,'Case ID'))===String(caseId||'');});
    if(!record||['CORRECTION_REQUESTED','EMAIL_FAILED','PENDING_MEMBER_REVIEW'].indexOf(String(epfReadCell_(record,'Case Status')||''))<0)throw new Error('This case is not open for administrator editing.');
    const sourceRow=Number(epfReadCell_(record,'Source Row Number')),source=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function(r){return Number(r._rowNumber)===sourceRow;});
    if(!source||epfLegacyLoanSnapshotKey_(source)!==String(epfReadCell_(record,'Source Snapshot Key')))throw new Error('The original Tally row changed. Reload and reconcile that row before editing.');
    const d=data||{},loanDate=epfParseLoanDate_(d.loanAvailedDate),asOf=epfParseLoanDate_(d.outstandingAsOfDate),rate=Number(d.annualInterestRate),months=Number(d.repaymentMonths),emi=Number(d.emiAmount),principal=Number(d.outstandingPrincipal),legacyInterestThroughDate=epfParseLoanDate_(d.legacyInterestThroughDate),legacyInterestBaseAmount=Number(d.legacyInterestBaseAmount)||0,legacyInterestCalc=epfLegacyLoanTallyInterestCalculation_({memberId:String(epfReadCell_(record,'Member ID')||''),loanType:String(d.loanType||''),sourceType:String(epfReadCell_(record,'Source Type')||''),sourceRowNumber:Number(epfReadCell_(record,'Source Row Number'))||0,legacyInterestThroughDate:legacyInterestThroughDate,outstandingAsOfDate:asOf,outstandingPrincipal:principal,annualInterestRate:rate,legacyInterestBaseAmount:legacyInterestBaseAmount}),legacyInterestCalculatedAddition=legacyInterestCalc.addition,interest=legacyInterestCalc.total,penalty=Number(d.outstandingPenalty),dropdowns=epfLegacyLoanDropdowns_();
    const loanRequestType=epfRequired_(d.loanRequestType,'loan request type'),loanType=epfRequired_(d.loanType,'loan type'),purpose=epfRequired_(d.loanPurpose,'loan purpose'),status=String(d.loanStatus||'').toUpperCase();
    if(['Fresh loan','Additional loan','Rebond / Refinance'].indexOf(loanRequestType)<0)throw new Error('Choose Fresh loan, Additional loan, or Rebond / Refinance.');
    if(dropdowns.loanTypes.indexOf(loanType)<0||dropdowns.loanPurposes.indexOf(purpose)<0||dropdowns.rates.indexOf(String(rate))<0||dropdowns.terms.indexOf(String(months))<0)throw new Error('Choose loan terms from the administrator dropdown lists.');
    const revisionMember=epfGetMemberRecord_(String(epfReadCell_(record,'Member ID')||''))||{},snapshot=epfLegacyLoanSnapshot_(String(epfReadCell_(record,'Member ID')||''),revisionMember),dateKey=function(value){return value?Utilities.formatDate(value,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'';},snapshotMatches=!!(asOf&&snapshot&&snapshot.valid&&dateKey(asOf)===dateKey(snapshot.date)&&Math.abs(principal-Number(snapshot.value))<0.01),openingDate=asOf?new Date(asOf.getFullYear(),asOf.getMonth(),asOf.getDate()+1):null;
    if(['ACTIVE','CLOSED','SETTLED','RECOVERY / LEGAL REVIEW'].indexOf(status)<0||!loanDate||!asOf||!(rate>0&&rate<=100)||!Number.isInteger(months)||months<1||months>120||!(emi>0)||!Number.isFinite(principal)||principal<0||interest<0||penalty<0||legacyInterestBaseAmount<0||legacyInterestCalculatedAddition<0||(!legacyInterestThroughDate||legacyInterestThroughDate.getTime()>asOf.getTime()))throw new Error('Enter valid historical dates, closing balances, EMI and account status. The verified closing principal is the balance as of the cutoff and is not capped by one disbursement row.');
    if(!legacyInterestThroughDate||Math.abs(interest-(legacyInterestBaseAmount+legacyInterestCalculatedAddition))>0.01)throw new Error('Calculated opening interest must equal existing unpaid interest plus the automatically calculated simple interest.');
    const review={caseId:String(caseId),memberId:String(epfReadCell_(record,'Member ID')),memberName:String(epfReadCell_(record,'Member Name')),memberEmail:String(epfReadCell_(record,'Member Email')),loanAccountId:String(epfReadCell_(record,'Proposed Loan Account ID')),sanctionDate:epfParseLoanDate_(epfReadCell_(record,'Tally Sanction Date')),amount:Number(epfReadCell_(record,'Tally Sanctioned Amount'))||0,disbursedAmount:Number(epfReadCell_(record,'Tally Disbursed Amount'))||0,loanRequestType:loanRequestType,loanType:loanType,purpose:purpose,loanAvailedDate:loanDate,firstEmiDate:epfParseLoanDate_(epfReadCell_(record,'First EMI Date')),rate:rate,months:months,emi:emi,principal:principal,legacyInterestThroughDate:legacyInterestThroughDate,legacyInterestBaseAmount:legacyInterestBaseAmount,legacyInterestCalculatedAddition:legacyInterestCalculatedAddition,legacyInterestBalance:interest,interest:interest,penalty:penalty,asOf:asOf,openingDate:openingDate,status:status};
    const pdf=epfLegacyLoanPdf_(review,null,'Revised draft for member review');
    epfSetRecordFields_(cases,record,{'Loan Request Type':loanRequestType,'Opening Balance Snapshot Key':snapshotMatches?epfLegacyMemberSnapshotKey_(revisionMember):'','Opening Balance Source':snapshotMatches?'MEMBERS CLOSING SNAPSHOT':'TALLY ACCOUNT BALANCE','Opening Balance Date':openingDate,'Opening Principal':principal,'Opening Interest':interest,'Opening Penalty':penalty,'Legacy Interest Through Date':legacyInterestThroughDate||'','Legacy Interest Base Amount':legacyInterestBaseAmount,'Legacy Interest Calculated Addition':legacyInterestCalculatedAddition,'Legacy Interest Balance at Opening':interest,'Legacy Interest Calculation Basis':legacyInterestCalc.formula,'Legacy Interest Tally Voucher Count':legacyInterestCalc.voucherCount,'Legacy Interest EMI Receipt Months':legacyInterestCalc.emiReceiptMonths.join(', '),'Legacy Interest No-Recovery Months':legacyInterestCalc.skippedMonths,'Loan Type':loanType,'Loan Purpose':purpose,'Loan Availed Date':loanDate,'Annual Interest Rate':rate,'Repayment Period (Months)':months,'EMI Amount':emi,'Outstanding Principal':principal,'Outstanding Interest':interest,'Outstanding Penalty':penalty,'Outstanding As Of Date':asOf,'Loan Status':status,'Unsigned Confirmation PDF URL':pdf.getUrl(),'Signed Confirmation PDF URL':'','Signature File ID':'','Signature Captured At':'','Case Status':'PENDING_MEMBER_REVIEW','Review Remarks':'Revised by Society administrator; awaiting member review and signature.'});
    epfSendSocietyEmail_({to:review.memberEmail,subject:'Revised historical loan details for your review – '+review.loanAccountId,body:'Dear '+review.memberName+',\n\nThe Society revised the historical loan particulars in response to the correction raised. Please review the attached PDF and sign in to the Member Portal → My Loans → Confirm Historical Loan Details to sign the revised statement or report another correction.\n\nThis remains a historical-record confirmation and does not create a new loan or disbursement.\n\nYours faithfully,\nFor '+APP_CONFIG.SOCIETY_NAME+' (R)\nAuthorised Signatory\n'+APP_CONFIG.SOCIETY_LOCATION,attachments:[pdf.getBlob()]});
    return {success:true,message:'Revised details were emailed to the member. The record remains pending until the member signs and Society accepts it.'};
  } catch(error) { return {success:false,message:error.message||'Historical loan details could not be revised.'}; }
}

function epfCreateLegacyLoanReview(token, data) {
  try { const admin=epfRequireAdmin_(token); return epfCreateLegacyLoanReview_(data||{},admin); }
  catch(error) { return {success:false,message:error.message||'The historical loan review could not be created.'}; }
}

function epfAdminPreviewLegacyLoanReview(token, data) {
  try { const admin=epfRequireAdmin_(token); return epfCreateLegacyLoanReview_(data||{},admin,true); }
  catch(error) { return {success:false,message:error.message||'The historical loan draft could not be previewed.'}; }
}

function epfResendLegacyLoanReview(token, caseId) {
  try {
    epfRequireAdmin_(token);
    const table=epfEnsureColumns_(EPF_LEGACY_LOAN_CASES_,['Case ID','Member Email','Member Name','Proposed Loan Account ID','Unsigned Confirmation PDF URL','Case Status']);
    const record=table.records.find(function(r){return String(epfReadCell_(r,'Case ID'))===String(caseId||'');});
    if(!record||['EMAIL_FAILED','PENDING_MEMBER_REVIEW','CORRECTION_REQUESTED'].indexOf(String(epfReadCell_(record,'Case Status')||''))<0)throw new Error('This case cannot be resent in its current status.');
    const fileId=String(epfReadCell_(record,'Unsigned Confirmation PDF URL')||'').match(/[-\\w]{20,}/);
    if(!fileId)throw new Error('The draft PDF is unavailable. Create a new review case from the original loan row.');
    const pdf=DriveApp.getFileById(fileId[0]);
    epfSendSocietyEmail_({to:String(epfReadCell_(record,'Member Email')||''),subject:'Please review and sign your historical loan record – '+String(epfReadCell_(record,'Proposed Loan Account ID')||''),body:'Dear '+String(epfReadCell_(record,'Member Name')||'Member')+',\n\nThe Society is following up on the historical loan record confirmation attached to this message. Sign in to the Member Portal and open My Loans → Confirm Historical Loan Details to review and sign, or report a correction.\n\nThis is a record-reconciliation request only. It does not create a new loan or disbursement.\n\nYours faithfully,\nFor '+APP_CONFIG.SOCIETY_NAME+' (R)\nAuthorised Signatory\n'+APP_CONFIG.SOCIETY_LOCATION,attachments:[pdf.getBlob()]});
    if(String(epfReadCell_(record,'Case Status'))==='EMAIL_FAILED')epfSetRecordFields_(table,record,{'Case Status':'PENDING_MEMBER_REVIEW'});
    return {success:true,message:'Historical loan confirmation email resent.'};
  } catch(error) { return {success:false,message:error.message||'The email could not be resent.'}; }
}

/* One-time member notice for already-disbursed, open loan accounts. This
 * communicates the existing portal terms; it does not sanction, disburse,
 * charge a fee, alter the loan ledger, or request fresh third-party consent. */
const EPF_LEGACY_LOAN_REFRESH_LOG_ = 'Loan Terms Refresh Log';

function epfLegacyLoanRefreshLog_() {
  const headers=['Refresh ID','Loan Account ID','Member ID','Member Email','Loan Type','Notice Status','PDF URL','Recorded EMI','Outstanding Principal','Outstanding Interest','Outstanding Penalty','Outstanding As Of Date','Latest Disbursement Date','Schedule Start Date','Schedule Instalments','Prepared At','Prepared By','Sent At','Error','Bank/Cash Movements Reconciled','Reconciliation Confirmed At','Reconciliation Confirmed By','Administrator Review Note','Annual Interest Rate','Repayment Term Months','Member Notice Reviewed At','Member Notice Comment'];
  const ss=epfGetSpreadsheet_();
  let sheet=ss.getSheetByName(EPF_LEGACY_LOAN_REFRESH_LOG_);
  if(!sheet)sheet=ss.insertSheet(EPF_LEGACY_LOAN_REFRESH_LOG_);
  if(!sheet.getLastRow()||!sheet.getRange(1,1,1,Math.max(1,sheet.getLastColumn())).getDisplayValues()[0].some(function(value){return String(value||'').trim();}))sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return epfEnsureColumns_(EPF_LEGACY_LOAN_REFRESH_LOG_,headers);
}

function epfLegacyLoanRefreshNumber_(row, fields) {
  for (let i=0;i<fields.length;i++) {
    const value=epfReadCell_(row,fields[i]);
    if (value===''||value==null) continue;
    const number=epfLegacyLoanNumericValue_(value);
    if (isFinite(number)&&number>0) return number;
  }
  return 0;
}

function epfLegacyLoanEmiSchedule_(principal, annualRate, emiAmount, balanceAsOfDate) {
  let balance=Math.max(0,Number(principal)||0);
  const rate=Number(annualRate)||0,emi=Number(emiAmount)||0;
  if(!(balance>0)||!(rate>0)||!(emi>0))return {success:false,message:'Principal, annual rate and monthly EMI must be recorded.'};
  const first=new Date(2027,0,5),rows=[];
  let previous=epfParseLoanDate_(balanceAsOfDate);
  if(!previous)return {success:false,message:'A current balance as-of date is required to calculate the refreshed schedule.'};
  previous=new Date(previous.getFullYear(),previous.getMonth(),previous.getDate());
  // The refreshed schedule is a new monthly cycle beginning 05-Jan-2027.
  // Do not treat the entire migration gap from (for example) 30-Sep to 05-Jan
  // as one oversized first EMI period. Earlier interest remains separately
  // recorded and must be reconciled in the outstanding-interest fields.
  const firstCycleAnchor=new Date(2026,11,5);
  if(previous.getTime()<firstCycleAnchor.getTime())previous=firstCycleAnchor;
  const firstInterestFromDate=Utilities.formatDate(previous,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMM yyyy');
  for(let index=1;balance>0.005&&index<=600;index++){
    const due=new Date(first.getFullYear(),first.getMonth()+index-1,5);
    const days=Math.round((due.getTime()-previous.getTime())/86400000);
    if(days<0)return {success:false,message:'The balance as-of date is later than the fixed 05 January 2027 schedule start. Reconcile the current balance before preparing this notice.'};
    const interest=Math.round(balance*rate/100/365*days*100)/100;
    if(emi<=interest+0.005)return {success:false,message:'For the '+Utilities.formatDate(due,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMM yyyy')+' instalment, interest for '+days+' days is ₹'+interest.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})+', which is not covered by the recorded EMI of ₹'+emi.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})+'. Verify the balance, rate and EMI before preparing the schedule.'};
    const installment=Math.min(emi,balance+interest);
    const principalPaid=Math.min(balance,Math.max(0,installment-interest));
    const closing=Math.max(0,Math.round((balance-principalPaid)*100)/100);
    rows.push({number:index,dueDate:Utilities.formatDate(due,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMM yyyy'),opening:Math.round(balance*100)/100,interest:interest,principal:Math.round(principalPaid*100)/100,emi:Math.round(installment*100)/100,closing:closing});
    balance=closing;previous=due;
  }
  if(balance>0.005)return {success:false,message:'The recorded EMI does not clear the principal within 600 instalments. Verify the EMI and rate before sending a schedule.'};
  return {success:true,startDate:'05 Jan 2027',firstInterestFromDate:firstInterestFromDate,rows:rows,months:rows.length,endDate:rows.length?rows[rows.length-1].dueDate:'',preview:rows.slice(0,3)};
}

function epfLegacyLoanRefreshCandidates_() {
  const loans=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records;
  const members=epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS,true).records;
  let referenceMaps=null;
  try{referenceMaps=epfLegacyLoanReferenceMaps_();}catch(ignore){}
  const memberById={};
  members.forEach(function(member){memberById[String(epfReadCell_(member,'Member ID')||'').trim()]=member;});
  const refreshLog=epfLegacyLoanRefreshLog_();
  const sent=refreshLog.records.filter(function(row){return epfNormalize_(epfReadCell_(row,'Notice Status'))==='sent';});
  return loans.filter(function(loan){
    if (!epfLoanIsOpen_(loan)) return false;
    const accountId=String(epfReadCell_(loan,'Loan Account ID')||'').trim();
    if (!accountId) return false;
    const disbursed=epfLegacyLoanRefreshNumber_(loan,['Loan Amount Disbursed','Total Disbursed Amount','Disbursement Amount This Spell']) ||
      (!String(epfReadCell_(loan,'Application ID')||'').trim() ? epfLegacyLoanRefreshNumber_(loan,['Loan Amount Sanctioned','Sanctioned Amount']) : 0);
    if (!(disbursed>0)) return false;
    const noticeRequired=epfNormalize_(epfReadCell_(loan,'Refreshed Terms Notice Required'))==='yes';
    return noticeRequired||!sent.some(function(log){return String(epfReadCell_(log,'Loan Account ID')||'').trim()===accountId;});
  }).map(function(loan){
    const memberId=String(epfReadCell_(loan,'Member ID')||'').trim(),member=memberById[memberId]||null;
    let tallyLedger='';
    if(referenceMaps){try{const mapped=epfLegacyLoanApplyImportedMap_({memberId:memberId,loanType:String(epfReadCell_(loan,'Loan Type')||'')},referenceMaps);tallyLedger=mapped&&mapped.mappedReference&&mapped.mappedReference.tallyLedger||'';}catch(ignore){}}
    const email=String(member&&(epfReadCell_(member,'Email ID')||epfReadCell_(member,'Email'))||'').trim();
    const isFestival=epfIsFestivalLoan_(loan);
    const asOf=epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date')||epfReadCell_(loan,'Balance As Of Date'));
    const latest=epfParseLoanDate_(epfReadCell_(loan,'Last Disbursement Date')||epfReadCell_(loan,'Disbursement Date')||epfReadCell_(loan,'Loan Availed Date'));
    const disbursed=epfLegacyLoanRefreshNumber_(loan,['Loan Amount Disbursed','Total Disbursed Amount','Disbursement Amount This Spell']) ||
      (!String(epfReadCell_(loan,'Application ID')||'').trim() ? epfLegacyLoanRefreshNumber_(loan,['Loan Amount Sanctioned','Sanctioned Amount']) : 0);
    const emi=epfLegacyLoanRefreshNumber_(loan,['EMI Amount']);
    const principal=epfLegacyLoanRefreshNumber_(loan,['Outstanding Principal','Principal Outstanding']);
    const recordedAmount=function(value){
      if(value==null||String(value).trim()==='')return {recorded:false,value:0};
      const amount=epfLegacyLoanNumericValue_(value);
      return {recorded:Number.isFinite(amount)&&amount>=0,value:amount};
    };
    let interestState=recordedAmount(epfReadCell_(loan,'Outstanding Interest'));
    if(!interestState.recorded)interestState=recordedAmount(epfReadCell_(loan,'Legacy Interest Balance at Opening'));
    const penaltyState=recordedAmount(epfReadCell_(loan,'Outstanding Penalty'));
    const interest=interestState.value,penalty=penaltyState.value;
    const interestPostedThrough=epfParseLoanDate_(epfReadCell_(loan,'Legacy Interest Through Date'));
    const legacyInterestBaseAmount=epfLegacyLoanRefreshNumber_(loan,['Legacy Interest Base Amount','Legacy Interest Balance at Opening'])||interest;
    const rate=Number(epfReadCell_(loan,'Annual Interest Rate'))||0;
    const months=Number(epfReadCell_(loan,'Repayment Period (Months)'))||0;
    const schedule=isFestival?{success:true,startDate:'As per existing Festival Advance terms',rows:[],months:0,endDate:'',preview:[]}:epfLegacyLoanEmiSchedule_(principal,rate,emi,asOf);
    const missing=[];
    if(!memberId||!member)missing.push('member record');
    if(!email||email.indexOf('@')<1)missing.push('valid member email');
    if(!latest)missing.push('latest disbursement date');
    if(!asOf)missing.push('outstanding balance as-of date');
    if(!(principal>0))missing.push('outstanding principal');
    if(!(emi>0))missing.push(isFestival?'one-time repayment amount':'monthly EMI');
    if(!isFestival&&!(rate>0))missing.push('annual interest rate');
    if(!isFestival&&!(months>0))missing.push('repayment term');
    if(!interestState.recorded)missing.push('separate outstanding interest (enter the last interest-posted date to calculate, or a verified amount / 0 if none)');
    if(!penaltyState.recorded)missing.push('separate outstanding penalty (enter verified amount or 0 if none)');
    if(!isFestival&&principal>0&&rate>0&&emi>0&&asOf&&!schedule.success)missing.push(schedule.message);
    return {
      memberId:memberId,memberName:String(member&&(epfReadCell_(member,'Full Name')||epfReadCell_(member,'Member Name'))||'Member'),
      memberEmail:email,loanAccountId:String(epfReadCell_(loan,'Loan Account ID')||'').trim(),loanType:String(epfReadCell_(loan,'Loan Type')||'Not recorded'),
      loanPurpose:String(epfReadCell_(loan,'Loan Purpose')||epfReadCell_(loan,'Purpose')||''),
      sanctionDate:epfToClientValue_(epfReadCell_(loan,'Sanction Date')),
      sanctionedAmount:epfLegacyLoanRefreshNumber_(loan,['Loan Amount Sanctioned','Sanctioned Amount']),disbursedAmount:disbursed,
      latestDisbursementDate:epfToClientValue_(latest),outstandingAsOfDate:epfToClientValue_(asOf),
      tallyLedger:tallyLedger,
      latestDisbursementDateInput:latest?Utilities.formatDate(latest,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'',
      outstandingAsOfDateInput:asOf?Utilities.formatDate(asOf,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'',
      outstandingPrincipal:principal,outstandingInterest:interest,outstandingInterestRecorded:interestState.recorded,
      outstandingPenalty:penalty,outstandingPenaltyRecorded:penaltyState.recorded,
      legacyInterestThroughDate:interestPostedThrough?epfToClientValue_(interestPostedThrough):'',
      legacyInterestThroughDateInput:interestPostedThrough?Utilities.formatDate(interestPostedThrough,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'',
      legacyInterestBaseAmount:legacyInterestBaseAmount,
      sourceRowNumber:Number(loan._rowNumber)||0,
      annualInterestRate:rate,repaymentMonths:months,emiAmount:emi,isFestival:isFestival,
      scheduleStartDate:schedule.startDate,scheduleMonths:schedule.months,scheduleEndDate:schedule.endDate,schedulePreview:schedule.preview||[],
      ready:missing.length===0,missing:missing
    };
  }).sort(function(a,b){return a.memberName.localeCompare(b.memberName)||a.loanType.localeCompare(b.loanType)||a.loanAccountId.localeCompare(b.loanAccountId);});
}

function epfAdminGetLegacyLoanRefreshCandidates(token) {
  try {
    epfRequireAdmin_(token);
    const items=epfLegacyLoanRefreshCandidates_();
    return {success:true,items:items,readyCount:items.filter(function(item){return item.ready;}).length,options:epfLegacyLoanDropdowns_(),message:items.length?'Review the existing disbursed accounts, complete any missing record fields, preview selected member notices, then send.':'No unsent open disbursed loan accounts require a refreshed notice.'};
  } catch(error) { return {success:false,message:error.message||'Existing disbursed loan accounts could not be loaded.'}; }
}

function epfAdminUpdateLegacyLoanRefreshDetails(token, input) {
  try {
    const admin=epfRequireAdmin_(token),data=input||{},accountId=String(data.loanAccountId||'').trim();
    if(!accountId)throw new Error('Select an existing loan account before updating its missing details.');
    const candidate=epfLegacyLoanRefreshCandidates_().find(function(item){return item.loanAccountId===accountId;});
    if(!candidate)throw new Error('This account is no longer open or awaiting its refreshed notice. Reload the list.');
    const table=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS,['Loan Account ID','Outstanding Principal','Outstanding As Of Date','Annual Interest Rate','Repayment Period (Months)','EMI Amount','Outstanding Interest','Outstanding Penalty','Last Disbursement Date','Legacy Interest Through Date','Legacy Interest Base Amount','Legacy Interest Calculated Addition','Legacy Interest Calculation Basis','Legacy Interest Tally Voucher Count','Legacy Interest EMI Receipt Months','Legacy Interest No-Recovery Months','Refreshed Detail Updated At','Refreshed Detail Updated By','Refreshed Detail Update Note']);
    const loan=table.records.find(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountId;});
    if(!loan)throw new Error('The loan account row was not found in the Loans worksheet.');
    const asOf=epfParseLoanDate_(data.outstandingAsOfDate);
    if(!asOf)throw new Error('Enter the verified balance as-of date.');
    const today=new Date();today.setHours(23,59,59,999);
    if(asOf.getTime()>today.getTime())throw new Error('The balance as-of date cannot be in the future.');
    const principal=Number(data.outstandingPrincipal),emi=Number(data.emiAmount);
    const hasInterestInput=Object.prototype.hasOwnProperty.call(data,'outstandingInterest')&&String(data.outstandingInterest==null?'':data.outstandingInterest).trim()!=='';
    const hasInterestThroughInput=Object.prototype.hasOwnProperty.call(data,'legacyInterestThroughDate')&&String(data.legacyInterestThroughDate==null?'':data.legacyInterestThroughDate).trim()!=='';
    const legacyInterestThroughDate=hasInterestThroughInput?epfParseLoanDate_(data.legacyInterestThroughDate):null;
    const legacyInterestBaseAmount=Object.prototype.hasOwnProperty.call(data,'legacyInterestBaseAmount')&&String(data.legacyInterestBaseAmount==null?'':data.legacyInterestBaseAmount).trim()!==''?Number(data.legacyInterestBaseAmount):epfLegacyLoanRefreshNumber_(loan,['Legacy Interest Base Amount','Legacy Interest Balance at Opening'])||epfLegacyLoanNumericValue_(epfReadCell_(loan,'Outstanding Interest'));
    const hasPenaltyInput=Object.prototype.hasOwnProperty.call(data,'outstandingPenalty')&&String(data.outstandingPenalty==null?'':data.outstandingPenalty).trim()!=='';
    const interestSource=epfReadCell_(loan,'Outstanding Interest')!==''&&epfReadCell_(loan,'Outstanding Interest')!=null?epfReadCell_(loan,'Outstanding Interest'):epfReadCell_(loan,'Legacy Interest Balance at Opening');
    const penaltySource=epfReadCell_(loan,'Outstanding Penalty');
    let interest=hasInterestInput?Number(data.outstandingInterest):epfLegacyLoanNumericValue_(interestSource);
    const penalty=hasPenaltyInput?Number(data.outstandingPenalty):epfLegacyLoanNumericValue_(penaltySource);
    if(!Number.isFinite(principal)||principal<=0)throw new Error('Enter the verified outstanding principal greater than zero.');
    if(!Number.isFinite(emi)||emi<=0)throw new Error(candidate.isFestival?'Enter the recorded one-time repayment amount.':'Enter the recorded monthly EMI greater than zero.');
    if(!hasInterestInput&&!hasInterestThroughInput&&(interestSource==null||String(interestSource).trim()===''))throw new Error('Enter the verified separate outstanding-interest amount or 0, or enter the last interest-posted date to calculate it from Tally. No loan value was changed.');
    if(!hasPenaltyInput&&(penaltySource==null||String(penaltySource).trim()===''))throw new Error('The form did not provide the separate outstanding-penalty field and the register has no saved value. Reload the current deployed portal form, enter the verified amount or 0 if none, and save again. No loan value was changed.');
    if(!Number.isFinite(interest)||interest<0)throw new Error('Enter a valid separate outstanding-interest balance, or 0 if none.');
    if(!Number.isFinite(penalty)||penalty<0)throw new Error('Enter a valid separate outstanding-penalty balance, or 0 if none.');
    const latest=epfParseLoanDate_(data.latestDisbursementDate);
    if(!latest)throw new Error('Enter the verified latest loan disbursement date.');
    if(latest.getTime()>today.getTime())throw new Error('The latest disbursement date cannot be in the future.');
    if(asOf.getTime()<latest.getTime())throw new Error('The outstanding balance date cannot be earlier than the latest disbursement date. Verify both dates against Tally.');
    const updates={'Outstanding Principal':principal,'Outstanding As Of Date':asOf,'EMI Amount':emi,'Last Disbursement Date':latest};
    if(hasPenaltyInput)updates['Outstanding Penalty']=penalty;
    let legacyInterestCalculation=null;
    if(!candidate.isFestival){
      const rate=Number(data.annualInterestRate),months=Number(data.repaymentMonths),options=epfLegacyLoanDropdowns_();
      if(!Number.isFinite(rate)||rate<=0||rate>100||options.rates.indexOf(String(rate))<0)throw new Error('Select an annual interest rate from the configured rate list.');
      if(!Number.isInteger(months)||months<1||months>120||options.terms.indexOf(String(months))<0)throw new Error('Select the recorded repayment term from 1 to 120 months.');
      const schedule=epfLegacyLoanEmiSchedule_(principal,rate,emi,asOf);
      if(!schedule.success)throw new Error('The details were not saved because the EMI schedule cannot be calculated: '+schedule.message);
      updates['Annual Interest Rate']=rate;updates['Repayment Period (Months)']=months;
      if(hasInterestThroughInput){
        if(!legacyInterestThroughDate)throw new Error('Enter a valid last interest-posted date.');
        if(legacyInterestThroughDate.getTime()>asOf.getTime())throw new Error('The last interest-posted date must be on or before the balance as-of date.');
        if(!Number.isFinite(legacyInterestBaseAmount)||legacyInterestBaseAmount<0)throw new Error('The carried-forward interest balance is invalid.');
        legacyInterestCalculation=epfLegacyLoanTallyInterestCalculation_({memberId:candidate.memberId,loanType:candidate.loanType,sourceType:'LOAN_ROW',sourceRowNumber:candidate.sourceRowNumber,legacyInterestThroughDate:legacyInterestThroughDate,outstandingAsOfDate:asOf,outstandingPrincipal:principal,annualInterestRate:rate,legacyInterestBaseAmount:legacyInterestBaseAmount});
        interest=legacyInterestCalculation.total;
        updates['Legacy Interest Through Date']=legacyInterestThroughDate;
        updates['Legacy Interest Base Amount']=legacyInterestBaseAmount;
        updates['Legacy Interest Calculated Addition']=legacyInterestCalculation.addition;
        updates['Legacy Interest Calculation Basis']=legacyInterestCalculation.formula;
        updates['Legacy Interest Tally Voucher Count']=legacyInterestCalculation.voucherCount;
        updates['Legacy Interest EMI Receipt Months']=legacyInterestCalculation.emiReceiptMonths.join(', ');
        updates['Legacy Interest No-Recovery Months']=legacyInterestCalculation.skippedMonths;
      }
    }
    if(hasInterestInput||hasInterestThroughInput||epfReadCell_(loan,'Outstanding Interest')===''||epfReadCell_(loan,'Outstanding Interest')==null)updates['Outstanding Interest']=interest;
    const note=epfLimit_(epfRequired_(data.updateNote,'verification note'),500,'verification note');
    if(note.length<4)throw new Error('Add a short note stating the source used to verify these details.');
    if(/\b(?:not compared|not verified|not checked|testing only|for test|test values?|sample data)\b/i.test(note))throw new Error('These details were not saved because the note says the values are unverified or for testing. Compare the balance, EMI, rate and dates with Tally first, then save the verified values.');
    updates['Refreshed Detail Updated At']=new Date();updates['Refreshed Detail Updated By']=String(admin.userId||'');updates['Refreshed Detail Update Note']=note;
    epfSetRecordFields_(table,loan,updates);
    return {success:true,message:legacyInterestCalculation?'The verified loan fields and Tally-calculated legacy interest were saved separately from principal. No payment, disbursement, new interest posting, penalty, or email was created. Reload the row to preview its refreshed notice.':'The missing Society loan-register fields were saved with the administrator verification note. No payment, disbursement, interest, penalty or email was created. Reload the row, select it, and preview the refreshed notice.'};
  } catch(error) { return {success:false,message:error.message||'The existing loan details could not be updated.'}; }
}

function epfLegacyLoanRefreshPdf_(item, loan, member, admin, previewOnly) {
  previewOnly=previewOnly===true;
  const dateText=function(value){const date=epfParseLoanDate_(value);return date?Utilities.formatDate(date,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy'):'Not recorded';};
  const dateNow=Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy');
  const signatory=typeof epfSocietyCorrespondenceSignatory_==='function'?epfSocietyCorrespondenceSignatory_():{name:'Society Administrator',designation:'Authorised Signatory'};
  const signatureFileId=epfSocietyCorrespondenceSignatureFileId_();
  return epfCreateLoanPdf_(previewOnly?'PREVIEW - Updated Loan Account Notice – '+item.loanAccountId:'Updated Loan Account Notice – '+item.loanAccountId,(previewOnly?'PREVIEW - ':'')+'Updated Loan Account Notice - '+item.loanAccountId+'.pdf',function(body){
    epfLoanDocumentHeading_(body,'UPDATED LOAN ACCOUNT AND REPAYMENT NOTICE');
    if(previewOnly)body.appendParagraph('DRAFT PREVIEW — not emailed to the member.');
    body.appendParagraph('Notice date: '+dateNow+' | Member ID: '+item.memberId+' | Loan account: '+item.loanAccountId);
    body.appendParagraph('Dear '+item.memberName+',');
    body.appendParagraph('This notice summarises the Society’s current register for your already-disbursed loan. It is issued to refresh the account ID, outstanding balance and repayment particulars visible in the Member Portal. It is not a new loan sanction or disbursement and does not itself alter the original loan contract.');
    const rows=[
      ['Particular','Current Society record'],['Member ID',item.memberId],['Member name',item.memberName],['Loan account ID',item.loanAccountId],
      ['Loan type',item.loanType],['Loan purpose',item.loanPurpose||'Not recorded'],['Original sanction date',item.sanctionDate||'Not recorded'],
      ['Sanctioned amount','₹'+Number(item.sanctionedAmount||0).toLocaleString('en-IN')],['Total disbursed amount recorded','₹'+Number(item.disbursedAmount||0).toLocaleString('en-IN')],
      ['Latest recorded disbursement date',item.latestDisbursementDate||'Not recorded'],['Outstanding principal as of '+(item.outstandingAsOfDate||'date not recorded'),'₹'+Number(item.outstandingPrincipal||0).toLocaleString('en-IN')],
      ['Outstanding interest','₹'+Number(item.outstandingInterest||0).toLocaleString('en-IN')],['Outstanding penalty','₹'+Number(item.outstandingPenalty||0).toLocaleString('en-IN')],
      [item.isFestival?'Recorded one-time repayment':'Monthly EMI currently recorded','₹'+Number(item.emiAmount||0).toLocaleString('en-IN')],
      ['Annual interest rate',item.isFestival?'As per recorded Festival Advance terms':Number(item.annualInterestRate)+'% p.a.'],
      ['Repayment term',item.isFestival?'One-time repayment under existing Festival Advance terms':Number(item.repaymentMonths)+' months as recorded']
    ];
    const table=body.appendTable(rows);table.setBorderWidth(.5);
    try{table.setColumnWidth(0,205);table.setColumnWidth(1,275);}catch(ignoreTableWidth){}
    for(let r=0;r<table.getNumRows();r++)for(let c=0;c<table.getRow(r).getNumCells();c++){const cell=table.getCell(r,c);cell.setPaddingTop(4).setPaddingBottom(4);cell.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#293746');if(r===0)cell.setBackgroundColor('#e9f0f7').editAsText().setBold(true).setForegroundColor('#17365D');}
    if(!item.isFestival){
      const schedule=epfLegacyLoanEmiSchedule_(item.outstandingPrincipal,item.annualInterestRate,item.emiAmount,item.outstandingAsOfDate);
      if(!schedule.success)throw new Error(schedule.message);
      body.appendParagraph('Indicative refreshed EMI schedule. Schedule starts 05 January 2027, with the first monthly interest period beginning '+schedule.firstInterestFromDate+' (or the later balance-as-of date) and later periods calculated on actual days to each 5th-of-month due date. Interest recorded before this new schedule remains separate from principal and must be reconciled in the outstanding-interest figure above; it is not added to principal or compounded. Later verified receipts or disbursements may change this schedule.');
      const scheduleRows=[['Instalment','Due date','Opening principal (₹)','Interest (₹)','Principal (₹)','EMI (₹)','Closing principal (₹)']].concat(schedule.rows.map(function(row){return [String(row.number),row.dueDate,row.opening.toFixed(2),row.interest.toFixed(2),row.principal.toFixed(2),row.emi.toFixed(2),row.closing.toFixed(2)];}));
      const scheduleTable=body.appendTable(scheduleRows);scheduleTable.setBorderWidth(.35);
      try{[45,65,78,55,65,52,78].forEach(function(width,index){scheduleTable.setColumnWidth(index,width);});}catch(ignoreScheduleWidth){}
      for(let r=0;r<scheduleTable.getNumRows();r++)for(let c=0;c<scheduleTable.getRow(r).getNumCells();c++){const cell=scheduleTable.getCell(r,c);cell.setPaddingTop(3).setPaddingBottom(3);cell.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(8).setForegroundColor('#293746');if(r===0)cell.setBackgroundColor('#e9f0f7').editAsText().setBold(true).setForegroundColor('#17365D');}
    } else body.appendParagraph('Repayment particulars remain subject to the existing Festival Advance terms and the due date recorded by the Society.');
    body.appendParagraph('For any future payment intimation, quote loan account ID '+item.loanAccountId+'. The Society will apply verified payments to this account.');
    body.appendParagraph('No processing fee, fresh loan checklist document, nominee consent, or surety consent is requested for this account notice. No account balance or terms were changed by generating this notice. Contact the Society if any displayed value needs correction.');
    epfAppendSignatureBox_(body,'SOCIETY AUTHORISED SIGNATORY',signatory.name||'Society Administrator',signatory.designation||'Authorised Signatory',signatureFileId);
  },previewOnly?'':item.memberEmail,previewOnly);
}

function epfAdminPreviewLegacyLoanRefreshNotice(token, loanAccountId) {
  try {
    const admin=epfRequireAdmin_(token),accountId=String(loanAccountId||'').trim();
    if(!accountId)throw new Error('Choose a loan account to preview.');
    const item=epfLegacyLoanRefreshCandidates_().find(function(row){return row.loanAccountId===accountId;});
    if(!item)throw new Error('This account is no longer open or awaiting its refreshed notice. Reload the list.');
    if(!item.ready)throw new Error('The notice cannot be previewed until these Society-record fields are completed: '+item.missing.join(', ')+'.');
    const loan=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountId;});
    const member=epfGetMemberRecord_(item.memberId);
    if(!loan||!member)throw new Error('The member or loan account changed. Reload the refreshed-notice list.');
    const schedule=item.isFestival?{success:true,rows:[]} : epfLegacyLoanEmiSchedule_(item.outstandingPrincipal,item.annualInterestRate,item.emiAmount,item.outstandingAsOfDate);
    if(!schedule.success)throw new Error(schedule.message||'The EMI schedule could not be calculated.');
    const signatory=typeof epfSocietyCorrespondenceSignatory_==='function'?epfSocietyCorrespondenceSignatory_():{name:'Society Administrator',designation:'Authorised Signatory'};
    const pdfPreview=epfLegacyLoanRefreshPdf_(item,loan,member,admin,true);
    return {success:true,loanAccountId:accountId,scheduleRows:schedule.rows||[],firstInterestFromDate:schedule.firstInterestFromDate||'',previewPdfBase64:pdfPreview.previewPdfBase64||'',previewPdfName:pdfPreview.fileName||'',isFestival:item.isFestival,noticeDate:Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy'),signatoryName:signatory.name||'Society Administrator',signatoryDesignation:signatory.designation||'Authorised Signatory',message:'Private refreshed-letter PDF and schedule preview prepared. Temporary Drive files were removed; no email, loan, or accounting record was created.'};
  } catch(error) { return {success:false,message:error.message||'The refreshed loan notice could not be previewed.'}; }
}

function epfAdminSendLegacyLoanRefreshNotices(token, accountIds, adminNote, movementsReconciled) {
  const admin=epfRequireAdmin_(token);
  if(movementsReconciled!==true&&String(movementsReconciled).toLowerCase()!=='true')throw new Error('Confirm that all cash/bank loan payments and disbursements through the displayed balance date have been reconciled, or confirm that none remain, before sending a refreshed schedule.');
  const ids=Array.from(new Set((Array.isArray(accountIds)?accountIds:[]).map(function(id){return String(id||'').trim();}).filter(Boolean)));
  if(!ids.length)throw new Error('Select at least one ready loan account after reviewing the notice preview.');
  if(ids.length>100)throw new Error('Send at most 100 account notices in one batch.');
  const note=epfLimit_(epfRequired_(adminNote,'administrator confirmation'),500,'administrator confirmation');
  if(note.length<10)throw new Error('Confirm that the current outstanding balance and EMI were reviewed.');
  const lock=LockService.getScriptLock();lock.waitLock(15000);
  const results=[];
  try {
    const loanTable=epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS,['Refreshed Terms Notice PDF URL','Refreshed Terms Notice Sent At','Refreshed Terms Notice Sent By']);
    const log=epfLegacyLoanRefreshLog_();
    const current=epfLegacyLoanRefreshCandidates_();
    ids.forEach(function(accountId){
      const item=current.find(function(row){return row.loanAccountId===accountId;});
      if(!item||!item.ready){results.push({loanAccountId:accountId,success:false,message:item?'Required register details are missing: '+item.missing.join(', '):'Account is no longer open, disbursed or awaiting its first refreshed notice.'});return;}
      const alreadySent=log.records.some(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountId&&epfNormalize_(epfReadCell_(row,'Notice Status'))==='sent';});
      if(alreadySent){results.push({loanAccountId:accountId,success:false,message:'A refreshed notice was already emailed for this account.'});return;}
      let pdfUrl='',status='FAILED',errorText='';
      const refreshId=epfNewId_('LREF');
      try {
        const loan=loanTable.records.find(function(row){return String(epfReadCell_(row,'Loan Account ID')||'').trim()===accountId;});
        const member=epfGetMemberRecord_(item.memberId);
        if(!loan||!member)throw new Error('Member or loan account changed after preview. Refresh the list.');
        const pdf=epfLegacyLoanRefreshPdf_(item,loan,member,admin);pdfUrl=pdf.getUrl();
        const scheduleLine=item.isFestival?'Repayment follows the recorded Festival Advance terms.':'Refreshed EMI schedule starts 05 January 2027, with instalments due on the 5th of each month. The attached schedule is based on the verified register balance and current EMI; outstanding arrears are listed separately.';
        const memberNoticeUrl=ScriptApp.getService().getUrl()+'?loanRefresh='+encodeURIComponent(refreshId);
        const greeting='Dear '+item.memberName+',\n\nThe Society has reviewed the existing disbursed loan account and prepared the attached refreshed account and repayment notice. It shows the latest disbursement date, outstanding balance and the repayment schedule currently recorded in the portal.\n\nLoan account ID: '+item.loanAccountId+'\nLoan type: '+item.loanType+'\nLatest recorded disbursement date: '+item.latestDisbursementDate+'\nOutstanding principal as of '+item.outstandingAsOfDate+': ₹'+Number(item.outstandingPrincipal||0).toLocaleString('en-IN')+'\nOutstanding interest: ₹'+Number(item.outstandingInterest||0).toLocaleString('en-IN')+'\nOutstanding penalty: ₹'+Number(item.outstandingPenalty||0).toLocaleString('en-IN')+'\n'+(item.isFestival?'One-time repayment currently recorded: ':'Monthly EMI currently recorded: ')+'₹'+Number(item.emiAmount||0).toLocaleString('en-IN')+'\n'+scheduleLine+'\n\nReview your refreshed notice securely after signing in to the Member Portal: '+memberNoticeUrl+'\n\nThis is a notice for an already-disbursed account. It does not create a new sanction or disbursement and does not change the recorded loan terms. No processing fee, fresh loan checklist document, nominee consent or surety consent is requested for this notice. Please quote loan account ID '+item.loanAccountId+' in future payment intimations. If any detail is incorrect, use the review page to send the Society a comment.\n\nAdministrator review note: '+note;
        epfSendSocietyEmail_({to:item.memberEmail,subject:'Updated loan account and repayment details – '+item.loanAccountId,body:greeting,attachments:[pdf.getBlob()]});
        status='SENT';
        epfSetRecordFields_(loanTable,loan,{'Refreshed Terms Notice PDF URL':pdfUrl,'Refreshed Terms Notice Sent At':new Date(),'Refreshed Terms Notice Sent By':String(admin.userId||''),'Refreshed Terms Notice Required':'NO'});
      } catch(sendError) { errorText=String(sendError&&sendError.message||sendError||'The notice could not be emailed.'); }
      epfAppendRecord_(EPF_LEGACY_LOAN_REFRESH_LOG_,{'Refresh ID':refreshId,'Loan Account ID':accountId,'Member ID':item.memberId,'Member Email':item.memberEmail,'Loan Type':item.loanType,'Notice Status':status,'PDF URL':pdfUrl,'Recorded EMI':item.emiAmount,'Outstanding Principal':item.outstandingPrincipal,'Outstanding Interest':item.outstandingInterest,'Outstanding Penalty':item.outstandingPenalty,'Outstanding As Of Date':item.outstandingAsOfDate,'Latest Disbursement Date':item.latestDisbursementDate,'Schedule Start Date':item.isFestival?'':item.scheduleStartDate,'Schedule Instalments':item.isFestival?'':item.scheduleMonths,'Prepared At':new Date(),'Prepared By':String(admin.userId||''),'Sent At':status==='SENT'?new Date():'','Error':errorText,'Bank/Cash Movements Reconciled':'YES','Reconciliation Confirmed At':new Date(),'Reconciliation Confirmed By':String(admin.userId||''),'Administrator Review Note':note,'Annual Interest Rate':item.annualInterestRate||'','Repayment Term Months':item.repaymentMonths||'','Member Notice Reviewed At':'','Member Notice Comment':''});
      results.push({loanAccountId:accountId,success:status==='SENT',message:status==='SENT'?'Refreshed account notice emailed.':errorText});
    });
    SpreadsheetApp.flush();
    const sent=results.filter(function(row){return row.success;}).length;
    return {success:true,sent:sent,failed:results.length-sent,results:results,message:sent+' refreshed account notice(s) emailed; '+(results.length-sent)+' not sent. No fee, new document requirement, consent request, or loan balance update was made.'};
  } finally {lock.releaseLock();}
}

/* Member review of an already-sent refreshed notice is informational. It is
 * separate from historical loan confirmation and never changes the ledger. */
function epfGetMyLegacyLoanRefreshNotice(token, refreshId) {
  try {
    const member=epfRequireMember_(token),id=epfRequired_(refreshId,'refreshed notice ID');
    const log=epfLegacyLoanRefreshLog_();
    const row=log.records.find(function(item){return String(epfReadCell_(item,'Refresh ID')||'').trim()===id&&epfMemberIdMatches_(epfReadCell_(item,'Member ID'),member.memberId)&&epfNormalize_(epfReadCell_(item,'Notice Status'))==='sent';});
    if(!row)throw new Error('This refreshed loan notice is not available for your signed-in member account.');
    const accountId=String(epfReadCell_(row,'Loan Account ID')||'').trim();
    const loan=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,false).records.find(function(item){return String(epfReadCell_(item,'Loan Account ID')||'').trim()===accountId&&epfMemberIdMatches_(epfReadCell_(item,'Member ID'),member.memberId);});
    const principal=Number(epfReadCell_(row,'Outstanding Principal'))||0;
    const emi=Number(epfReadCell_(row,'Recorded EMI'))||0;
    const rate=Number(epfReadCell_(row,'Annual Interest Rate'))||Number(loan&&epfReadCell_(loan,'Annual Interest Rate'))||0;
    const asOf=epfReadCell_(row,'Outstanding As Of Date');
    const isFestival=epfIsFestivalLoan_(loan||{'Loan Type':epfReadCell_(row,'Loan Type')});
    const schedule=isFestival?{success:true,rows:[]}:(typeof epfLegacyLoanEmiSchedule_==='function'?epfLegacyLoanEmiSchedule_(principal,rate,emi,asOf):{success:false,message:'Schedule calculation is not available.'});
    return {success:true,refreshId:id,loanAccountId:accountId,loanType:String(epfReadCell_(row,'Loan Type')||''),memberId:String(epfReadCell_(row,'Member ID')||''),noticeDate:epfToClientValue_(epfReadCell_(row,'Sent At')),latestDisbursementDate:epfToClientValue_(epfReadCell_(row,'Latest Disbursement Date')),outstandingAsOfDate:epfToClientValue_(asOf),principal:principal,interest:Number(epfReadCell_(row,'Outstanding Interest'))||0,penalty:Number(epfReadCell_(row,'Outstanding Penalty'))||0,emi:emi,annualInterestRate:rate,termMonths:Number(epfReadCell_(row,'Repayment Term Months'))||Number(loan&&epfReadCell_(loan,'Repayment Period (Months)'))||Number(epfReadCell_(row,'Schedule Instalments'))||0,scheduleStartDate:epfToClientValue_(epfReadCell_(row,'Schedule Start Date'))||'05-Jan-2027',isFestival:isFestival,pdfUrl:String(epfReadCell_(row,'PDF URL')||''),reviewed:!!epfReadCell_(row,'Member Notice Reviewed At'),memberComment:String(epfReadCell_(row,'Member Notice Comment')||''),scheduleRows:schedule.success?(schedule.rows||[]):[],scheduleMessage:schedule.success?'':String(schedule.message||'The schedule could not be calculated from the recorded terms.')};
  } catch(error) { return {success:false,message:error.message||'The refreshed loan notice could not be loaded.'}; }
}

function epfSubmitMyLegacyLoanRefreshNoticeReview(token, refreshId, memberComment) {
  try {
    const member=epfRequireMember_(token),id=epfRequired_(refreshId,'refreshed notice ID');
    const table=epfLegacyLoanRefreshLog_();
    const row=table.records.find(function(item){return String(epfReadCell_(item,'Refresh ID')||'').trim()===id&&epfMemberIdMatches_(epfReadCell_(item,'Member ID'),member.memberId)&&epfNormalize_(epfReadCell_(item,'Notice Status'))==='sent';});
    if(!row)throw new Error('This refreshed loan notice is not available for your signed-in member account.');
    if(epfReadCell_(row,'Member Notice Reviewed At'))return {success:true,message:'Your review of this refreshed loan notice was already recorded.'};
    const comment=String(memberComment||'').trim();
    epfSetRecordFields_(table,row,{'Member Notice Reviewed At':new Date(),'Member Notice Comment':comment?epfLimit_(comment,1000,'member comment'):''});
    return {success:true,message:comment?'Your review and comment were sent to the Society. This acknowledgement does not change the loan balance or terms.':'Your review acknowledgement was recorded. This does not change the loan balance or terms.'};
  } catch(error) { return {success:false,message:error.message||'Your notice review could not be recorded.'}; }
}
