// Submitted details stay in the review register until a Society officer approves them.
const INTAKE_FIELDS_ = ['Request','Member ID','Email','Private key','Stage','Reason','Reported','Updated','Revision','Details','Officer'];
const INTAKE_ACCESS_LINK_SHEET_ = 'Member Detail Access Links';
const INTAKE_ACCESS_LINK_FIELDS_ = ['Link ID','Member ID','Mobile Number','Email','Token Hash','Issued At','Status','Submitted At','Replaced At'];
function intakeRegister_() {
  const db=epfGetSpreadsheet_();
  let sheet=db.getSheetByName('Member Detail Intake');
  if (!sheet) { sheet=db.insertSheet('Member Detail Intake'); sheet.appendRow(INTAKE_FIELDS_); sheet.setFrozenRows(1); }
  return sheet;
}
/* V60 parity: intakeExpireActiveMemberLinks_ */
function intakeExpireActiveMemberLinks_(memberId,reason) {
  const target=String(memberId||'').trim();
  if(!target)return;
  const links=intakeAccessLinks_(),now=new Date();
  links.records.filter(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===target&&String(epfReadCell_(row,'Status')||'').toUpperCase()==='ACTIVE';}).forEach(function(row){
    epfSetRecordFields_(links,row,{Status:'REVIEWED','Replaced At':now});
  });
}

/* V60 parity: intakeResendConfirmation */
function intakeResendConfirmation(token,id,version) {
  const officer=epfRequireAdmin_(token).userId;
  return intakeLock_(function(){
    const sh=intakeRegister_(),rows=intakeRows_(sh),i=rows.findIndex(r=>String(r[0])===String(id));
    if(i<0)throw Error('Request missing. Refresh the queue.');
    const r=rows[i];
    if(Number(r[8])!==Number(version)||String(r[4])!=='Awaiting email confirmation')throw Error('This confirmation request changed or is no longer awaiting member confirmation. Refresh the queue.');
    const key=Utilities.getUuid()+Utilities.getUuid(),now=new Date();
    r[3]=epfHash_(key);r[5]='Society re-issued the confirmation link. It remains active until the member submits or the Society replaces it.';r[6]=r[6]||now;r[7]=now;r[8]=Number(r[8])+1;r[10]=officer;
    sh.getRange(i+2,4,1,8).setValues([r.slice(3,11)]);SpreadsheetApp.flush();
    try { epfSendSocietyEmail_({now:true,to:r[2],subject:'Society confirmation link re-issued',body:'The Society has re-issued your private confirmation link. It remains active until you submit your details or the Society replaces it. Please open it when convenient, review the details, and submit the confirmation.\n'+ScriptApp.getService().getUrl()+'?intake=1#'+key}); }
    catch(error) { r[5]='The confirmation email could not be sent. Please retry from the administrator queue.';r[7]=new Date();r[8]=Number(r[8])+1;sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);throw error; }
    return intakeView_(r);
  });
}
function intakeLock_(fn) {
  const lock=LockService.getScriptLock(); lock.waitLock(20000);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
function intakeText_(v,max) {
  const s=String(v||'').trim();
  if (!s || /^[=]/.test(s) || s.length>max) throw Error('Check the required fields and their length.');
  return s;
}
function intakeEmail_(v) {
  const email=intakeText_(v,200).toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) throw Error('Enter one valid email.');
  return email;
}
const INTAKE_PROFILE_FIELDS_ = {"birth": ["Date of Birth", "date"], "gender": ["Gender", "text"], "marital": ["Marital Status", "text"], "designation": ["Designation", "text"], "office": ["Office / Regional Office", "text"], "joined": ["Date of Joining EPFO", "date"], "address": ["Residential Address", "text"], "admitted": ["Date of Admission", "date"], "retirement": ["Date of Retirement", "date"], "salary": ["Basic Salary", "number"], "nomGender": ["Gender", "text"], "nomBirth": ["Date of Birth", "date"], "nomPhone": ["Mobile Number", "tel"], "nomEmail": ["Email ID", "email"], "nomAddress": ["Address", "text"], "nomShare": ["Nominee Share Percentage", "number"], "nomGuardian": ["Guardian Name", "text"], "nomGuardianRelationship": ["Guardian Relationship", "text"]};
function intakeProfileAliases_(key, label) {
  const aliases = {
    birth:['Date of Birth','Birth Date'],
    gender:['Gender'],
    marital:['Marital Status'],
    designation:['Designation'],
    office:['Office / Regional Office','Office','Regional Office'],
    joined:['Date of Joining EPFO','Date of Joining','Joining Date','EPFO Joining Date','EPFO Date of Joining'],
    address:['Residential Address','Address'],
    admitted:['Society Admission Date','Membership Date','Date of Admission','Member Since','Society Joining Date','Date of Society Admission','Date of Joining the Society'],
    retirement:['Date of Retirement','Retirement Date','Date of Superannuation'],
    salary:['Basic Salary','Basic Pay','Basic Salary (₹)','Monthly Basic Salary','Basic Pay Amount'],
    nomGender:['Gender'],
    nomBirth:['Date of Birth','Nominee Date of Birth','Birth Date'],
    nomPhone:['Mobile Number','Nominee Mobile','Phone Number'],
    nomEmail:['Email ID','Email','Nominee Email'],
    nomAddress:['Address','Nominee Address'],
    nomShare:['Nominee Share Percentage','Share Percentage','Share %'],
    nomGuardian:['Guardian Name','Nominee Guardian Name'],
    nomGuardianRelationship:['Guardian Relationship','Nominee Guardian Relationship']
  };
  return aliases[key] || [label];
}
function intakeDetails_(d) {
  const extra={nomineeTermsAccepted:String(d.nomineeTermsAccepted||'')==='true'?'true':'',nomineeLegalBindingAccepted:String(d.nomineeLegalBindingAccepted||'')==='true'?'true':''};
  for(const [k,[label,type]] of Object.entries(INTAKE_PROFILE_FIELDS_)){
    const value=String(d[k]??'').trim();
    if(value){
      intakeText_(value,500);
      if(type==='date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw Error('Check '+label);
      if(type==='email')intakeEmail_(value);
      if(type==='number'&&(!Number.isFinite(Number(value))||Number(value)<0||(k==='nomShare'&&Number(value)>100)))throw Error('Check '+label);
    }
    extra[k]=value;
  }
  return {...extra,name:intakeText_(d.name,150),mobile:d.mobile?intakeText_(d.mobile,24):'',employee:d.employee?intakeText_(d.employee,80):'',nominee:intakeText_(d.nominee,150),relationship:intakeText_(d.relationship,80)};
}
function intakeCheckNominee_(d) {
  const mandatory={marital:'marital status',nominee:'name',nomGender:'gender',relationship:'relationship',nomPhone:'mobile number',nomEmail:'email ID'};
  for(const [key,label] of Object.entries(mandatory)){
    if(!String(d[key]||'').trim())throw Error('Enter the nominee '+label+'.');
  }
  if(!intakeDigits_(d.nomPhone))throw Error('Enter a valid 10-digit nominee mobile number.');
  intakeEmail_(d.nomEmail);
  epfValidateNomineeRelationshipForMaritalStatus_(d.marital,d.relationship);
  if(['divorced','widowed'].includes(epfNormalize_(d.marital))&&String(d.nomineeLegalBindingAccepted)!=='true')throw Error('Accept the legal and Society-record declaration for a divorced or widowed member.');
  if(String(d.nomineeTermsAccepted)!=='true')throw Error('Accept the nominee update terms before submitting nominee details.');
  const birth=d.nomBirth?new Date(d.nomBirth+'T00:00:00'):null;
  if(!birth||isNaN(birth.getTime()))throw Error('Enter a valid nominee date of birth.');
  if(epfAgeOnDate_(birth,new Date())<18){
    if(!String(d.nomGuardian||'').trim()||!String(d.nomGuardianRelationship||'').trim())throw Error('A nominee under 18 requires a guardian name and relationship.');
    if(epfNormalize_(d.nomGuardian)===epfNormalize_(d.name))throw Error('The guardian details must be different from the member’s own details.');
  }
}
function intakeRequireMatch_(matches) {
  if(!matches.length)throw Error('This mobile number is not registered with the Society. Please contact the administrator.');
  if(matches.length!==1)throw Error('More than one Society record matches this mobile number. Please contact the administrator.');
}
function intakeMobileId_(mobile) {
  const digits=String(mobile||'').trim();
  if (!/^\d{10}$/.test(digits)) throw Error('Enter your 10-digit mobile number without +91.');
  return 'CS'+digits;
}
function intakeTable_(name,headers) {
  let sheet=epfFindSheet_(name);
  if (!sheet) sheet=epfGetSpreadsheet_().insertSheet(name);
  if (!sheet.getLastRow()) {sheet.appendRow(headers);sheet.setFrozenRows(1);}
  return epfEnsureColumns_(name,headers);
}
function intakeAccessLinks_() { return intakeTable_(INTAKE_ACCESS_LINK_SHEET_,INTAKE_ACCESS_LINK_FIELDS_); }
function intakeLookupLink_(token) {
  const hash=epfHash_(String(token||'')), table=intakeAccessLinks_();
  const record=table.records.find(r=>String(epfReadCell_(r,'Token Hash')||'')===hash);
  if(record){
    if(String(epfReadCell_(record,'Status')||'').toUpperCase()!=='ACTIVE')throw Error('This private link has already been submitted or replaced. Request a new link from the Society registration page.');
    const mobile=String(epfReadCell_(record,'Mobile Number')||'').trim(), email=String(epfReadCell_(record,'Email')||'').trim().toLowerCase();
    const member=intakeLookupRecord_(mobile);
    if(!member||intakeRegisteredEmail_(member)!==email)throw Error('The member record or registered email changed. Contact the Society.');
    return {table:table,record:record,mobile:mobile,email:email,legacy:false};
  }
  // Accept links issued by the previous 15-minute implementation during migration.
  const raw=epfCache_().get('lookup:'+hash);
  if(!raw)throw Error('This private link is no longer active. Open the Society registration page and request a new private link.');
  const legacy=JSON.parse(raw), mobile=String(legacy.mobile||'').trim(), email=String(legacy.email||'').trim().toLowerCase();
  const superseded=table.records.some(r=>String(epfReadCell_(r,'Status')||'').toUpperCase()==='ACTIVE'&&String(epfReadCell_(r,'Mobile Number')||'').trim()===mobile&&String(epfReadCell_(r,'Email')||'').trim().toLowerCase()===email);
  if(superseded)throw Error('A newer private link was issued. Open the latest email from the Society.');
  const member=intakeLookupRecord_(mobile);
  if(!member||intakeRegisteredEmail_(member)!==email)throw Error('The member record or registered email changed. Contact the Society.');
  return {table:null,record:null,mobile:mobile,email:email,legacy:true};
}
function intakeMarkLookupSubmitted_(token) {
  const hash=epfHash_(String(token||'')), links=intakeAccessLinks_();
  const record=links.records.find(r=>String(epfReadCell_(r,'Token Hash')||'')===hash);
  if(record){
    if(String(epfReadCell_(record,'Status')||'').toUpperCase()!=='ACTIVE')throw Error('This private link was already submitted or replaced.');
    epfSetRecordFields_(links,record,{Status:'SUBMITTED','Submitted At':new Date()});
    return;
  }
  epfCache_().remove('lookup:'+hash);
}
function intakeView_(r) {
  const raw=JSON.parse(r[9]||'{}'),provisional=epfPuIntakeRecord_(raw);
  const legacyPending = intakeLegacySubmittedStage_(r[4]);
  return {id:r[0],flag:epfSafeCall_(function(){return epfFlagIntake_(Object.fromEntries(INTAKE_FIELDS_.map((f,i)=>[f,r[i]])),{state:()=>''});},''),member:r[1],email:r[2],stage:legacyPending?'Pending review':r[4],reason:legacyPending?'Member confirmation was recorded. Society review is pending; no further confirmation is required.':r[5],reported:epfToClientValue_(r[6]),updated:epfToClientValue_(r[7]),revision:r[8],now:epfPuEmailNow_(r),details:r[4].startsWith('Email ')||r[4].startsWith('Mobile number')?{...raw,provisional:undefined}:intakeDetails_(raw),provisional:provisional?{at:raw.provisional.at,lines:epfPuLines_(epfPuIntakeMember_(r),provisional)}:null};
}
function intakeLegacySubmittedStage_(stage) {
  const value=String(stage||'').toLowerCase();
  return value.indexOf('confirmation link re-issued')>=0 || value.indexOf('awaiting member confirmation')>=0 || value.indexOf('confirmation pending')>=0;
}
function intakeMemberSubmittedStage_(stage) {
  return ['Pending review','Approval in progress','Approval email pending'].includes(String(stage||'')) || intakeLegacySubmittedStage_(stage);
}
function intakePrivateUrl_(key) {
  return ScriptApp.getService().getUrl()+'?intake=1#'+String(key||'');
}
function intakeDecisionNotices_(r,d,decision,note,privateUrl,requestId) {
  const memberEmail=String(r[2]||'').trim().toLowerCase();
  const nomineeEmail=String(d.nomEmail||'').trim().toLowerCase();
  const memberName=String(d.name||r[1]||'Member').trim();
  const nomineeName=String(d.nominee||'the nominee').trim();
  const failures=[];
  const memberSubject=decision==='approved'?'Member and nominee details approved':'Correction required for member and nominee details';
  const memberBody=decision==='approved'
    ? 'Dear Member,\n\nThe Society has reviewed your submitted member and nominee details against the available Society and department records. The details have been accepted and recorded for membership '+String(r[1]||'')+'. Your nominee, '+nomineeName+', has also been notified for record purposes. Request reference: '+String(requestId||r[0]||'')+'.\n\nPlease retain this email for your future reference.'
    : 'Dear Member,\n\nThe Society reviewed your submitted member and nominee details and requires a correction before the request can be registered. Reason recorded by the Society: '+String(note||'Please review the details and correct the highlighted information.')+'\n\nUse this fresh private link to review, edit, and resubmit your details:\n'+String(privateUrl||'')+'\n\nThis link is private and should not be forwarded.';
  if(memberEmail){
    try { epfSendSocietyEmail_(memberEmail,memberSubject,memberBody); } catch(error) { failures.push('member email'); }
  }
  if(nomineeEmail && nomineeEmail!==memberEmail){
    const nomineeSubject=decision==='approved'?'Nominee details recorded by EPF Society':'Nominee details require correction before registration';
    const nomineeBody=decision==='approved'
      ? 'Dear '+nomineeName+',\n\nThe member '+memberName+' has submitted your details as nominee for Society membership '+String(r[1]||'')+'. The Society has reviewed and recorded the nominee submission. Please retain this email for your records. If any detail is incorrect, contact the Society promptly.'
      : 'Dear '+nomineeName+',\n\nThe member '+memberName+' has submitted your details as nominee for Society membership '+String(r[1]||'').trim()+'. The Society has requested a correction before the nominee details can be registered. No nominee registration has been completed at this stage. Please contact the member or Society office if any detail is incorrect.';
    try { epfSendSocietyEmail_(nomineeEmail,nomineeSubject,nomineeBody); } catch(error) { failures.push('nominee email'); }
  }
  return failures;
}
// A request that is finished, or an email already in use, does not stop the next one.
function intakeStillOpen_(stage) { return !['Approved',EPF_PU_EMAIL_STAGE_,EPF_PU_EMAIL_REFUSED_,EPF_PU_DETAILS_REFUSED_,'Mobile number accepted','Mobile number rejected'].includes(String(stage)); }
function intakeRows_(sheet) { return sheet.getDataRange().getValues().slice(1); }
function intakeSubmit(d) {
  const member=intakeMobileId_(d.mobile), email=intakeEmail_(d.email), details=intakeDetails_(d);
  intakeCheckNominee_(details);
  const lookupToken=String(d.lookupToken||'').trim();
  if(lookupToken){
    const saved=intakeLoadPrefill(lookupToken);
    if(saved.mobile!==details.mobile)throw Error('Member number changed. Load your details again.');
    details.verifiedOriginalEmail=saved.email;
  }
  const key=Utilities.getUuid()+Utilities.getUuid(), id=Utilities.getUuid();
  intakeLock_(function(){
    if(lookupToken){
      const saved=intakeLoadPrefill(lookupToken);
      if(saved.mobile!==details.mobile)throw Error('Member number changed. Load your details again.');
      details.verifiedOriginalEmail=saved.email;
    }
    const sh=intakeRegister_();
    const history=intakeRows_(sh).filter(r=>intakeDigits_(r[1])===details.mobile);
    if(history.some(r=>intakeStillOpen_(r[4])))throw Error('A request is already open. Use your private submission email to view or edit it.');
    if(!details.verifiedOriginalEmail)throw Error('Verify your email with the Society and open your private link before submitting changes.');
    const registered=intakeMatches_(epfReadTable_('Members',false).records,member);
    intakeRequireMatch_(registered);
    epfValidateNomineeEmailAgainstMembers_(member,details.nominee,details.relationship,details.nomEmail,registered[0]);
    if(!details.verifiedOriginalEmail && (history.length || (registered.length && epfReadCell_(registered[0],'Email ID'))))throw Error('Already registered. Continue with the link sent to your registered email.');
    const now=new Date();
    sh.appendRow([id,member,email,epfHash_(key),'Awaiting email confirmation','Confirm your email using the private link.',now,now,1,JSON.stringify(details),'']);
    try { epfSendSocietyEmail_({now:true,to:email,subject:'Society member details received',body:'Your submission is awaiting confirmation and Society approval. Open your private link to confirm your email, view the stage, or edit your request. Keep this link private.\n'+ScriptApp.getService().getUrl()+'?intake=1#'+key}); }
    catch(e){sh.deleteRow(sh.getLastRow());throw Error('Email could not be sent. Please retry.');}
    if(lookupToken)intakeMarkLookupSubmitted_(lookupToken);
  });
  return 'Check your email for the private confirmation and editing link.';
}
function intakePrivate(key, action, d, version) {
  if (!/^[a-f0-9-]{72}$/i.test(String(key))) throw Error('Invalid private link.');
  let newlySubmitted = false;
  const result = intakeLock_(function(){
    const sh=intakeRegister_(),rows=intakeRows_(sh), i=rows.findIndex(r=>r[3]===epfHash_(key));
    if(i<0) throw Error('Private link was not found.');
    const r=rows[i];
    if(intakeLegacySubmittedStage_(r[4])){
      r[4]='Pending review';
      r[5]='Member confirmation was recorded. Society review is pending; no further confirmation is required.';
      sh.getRange(i+2,5,1,2).setValues([[r[4],r[5]]]);
      SpreadsheetApp.flush();
    }
    if(action==='draft' || action==='save' || action==='submit'){
      if(!['Awaiting email confirmation','Pending review','Correction requested','Member draft'].includes(r[4]) || Number(version)!==Number(r[8])) throw Error('Request changed or closed. Reload the page.');
      if (/^CS-?\d{10}$/.test(r[1])) d.mobile=intakeDigits_(r[1]);
      const edited=intakeDetails_(d),previous=JSON.parse(r[9]);
      intakeCheckNominee_(edited);
      const registered=intakeMatches_(epfReadTable_('Members',false).records,intakeMobileId_(edited.mobile));
      intakeRequireMatch_(registered);
      epfValidateNomineeEmailAgainstMembers_(String(epfReadCell_(registered[0],'Member ID')||intakeMobileId_(edited.mobile)),edited.nominee,edited.relationship,edited.nomEmail,registered[0]);
      const unchanged=Object.keys(edited).every(k=>edited[k]===(previous[k]||''));
      if(action!=='draft' && r[4]==='Pending review' && unchanged)return intakeView_(r);
      if(previous.verifiedOriginalEmail)edited.verifiedOriginalEmail=previous.verifiedOriginalEmail;
      if(previous.provisional)edited.provisional=previous.provisional;
      if(action==='draft'){
        r[4]='Member draft';r[5]='Draft saved. Review the saved details and submit them for Society approval when ready.';
      }else{
        r[4]='Pending review';r[5]='Member confirmed email and submitted details for Society verification.';
        newlySubmitted = true;
        r[5]=epfPuAcceptIntake_(r,edited,epfPuIntakeRecord_(previous),registered[0]);
      }
      r[7]=new Date();r[8]++;r[9]=JSON.stringify(edited);
      sh.getRange(i+2,5,1,6).setValues([r.slice(4,10)]);
    }
    return intakeView_(r);
  });
  if (newlySubmitted && result) {
    epfAdmin1SubmissionAlert_({
      category:'Member email and nominee details',
      memberId:result.member,
      reference:result.id,
      dedupeKey:result.id + ':revision:' + result.revision,
      status:result.provisional?'Accepted provisionally – final acceptance pending':'Pending review',
      submitted:result.details,
      queue:'Member details awaiting approval'
    });
  }
  return result;
}
function intakeQueue(token,waiting) {
  epfRequireAdmin_(token);
  return intakeLock_(()=>({url:ScriptApp.getService().getUrl()+'?intake=1',date:epfToClientValue_(new Date()),rows:intakeRows_(intakeRegister_()).filter(r=>{
    if(waiting===true)return ['Correction requested','Awaiting email confirmation','Member draft'].includes(r[4]);
    return ['Pending review','Approval in progress','Approval email pending','Awaiting email confirmation','Email verification requested','Email verification link pending',EPF_PU_EMAIL_STAGE_,'Mobile number query','Correction requested'].includes(r[4]) || intakeLegacySubmittedStage_(r[4]);
  }).map(intakeView_).sort((a,b)=>b.reason.includes(EPF_PU_NOT_COMPARED_)-a.reason.includes(EPF_PU_NOT_COMPARED_))}));
}
function intakeResendCorrectionLink(token,id,version,correctionNote) {
  const officer=epfRequireAdmin_(token).userId;
  return intakeLock_(function(){
    const sh=intakeRegister_(),rows=intakeRows_(sh),i=rows.findIndex(r=>String(r[0])===String(id));
    if(i<0)throw Error('Member detail request missing. Refresh the queue.');
    const r=rows[i];
    if(r[4]!=='Correction requested'||Number(r[8])!==Number(version))throw Error('This correction request changed or is no longer waiting for the member. Refresh the queue.');
    const d=JSON.parse(r[9]||'{}');
    const note=intakeText_(correctionNote||r[5]||'Please review the submitted details and correct the information identified by the Society.',500);
    const email=String(r[2]||'').trim().toLowerCase();
    if(!email)throw Error('No member email is recorded for this case. No private link could be sent.');
    const freshKey=Utilities.getUuid()+Utilities.getUuid(),privateUrl=intakePrivateUrl_(freshKey);
    const stamp=Utilities.formatDate(new Date(),'Asia/Kolkata','dd-MMM-yyyy HH:mm');
    const previous=r.slice(3,11);
    r[3]=epfHash_(freshKey);
    r[5]=note+' | Private edit link re-issued by '+officer+' on '+stamp+'.';
    r[7]=new Date();r[8]=Number(r[8])+1;r[10]=officer;
    sh.getRange(i+2,4,1,8).setValues([r.slice(3,11)]);
    SpreadsheetApp.flush();
    try {
      epfSendSocietyEmail_({now:true,to:email,subject:'Private link to correct member and nominee details',body:
        'Dear Member,\n\nThe Society is following up on the correction requested for your member and nominee details. Society note: '+note+'\n\nPlease use this private link to review, edit and resubmit the details: '+privateUrl+'\n\nThe link remains available until your submission is completed or the Society replaces it. It is private to you; please do not forward it.\n\nRegards,\nSociety Administrator'});
    } catch(error) {
      r.splice(3,8,...previous);
      try { sh.getRange(i+2,4,1,8).setValues([previous]); SpreadsheetApp.flush(); }
      catch(rollbackError) { throw Error('The correction email could not be sent and the previous case state could not be restored. Check this intake row before retrying.'); }
      throw Error('The correction email could not be sent. The previous private link and case state were restored. '+(error.message||''));
    }
    return {success:true,message:'A fresh private correction link was emailed to the member. The request remains pending until the member resubmits or the Society accepts the details after verification.'};
  });
}
function intakeReviewMobileQuery(token,id,version,decision,remarks) {
  const officer=epfRequireAdmin_(token).userId;
  decision=String(decision||'').trim().toUpperCase();
  if(!['ACCEPT','REJECT'].includes(decision))throw Error('Choose accept or reject.');
  const note=intakeText_(remarks,500);
  return intakeLock_(function(){
    const sh=intakeRegister_(),rows=intakeRows_(sh),i=rows.findIndex(r=>String(r[0])===String(id));
    if(i<0)throw Error('Mobile-number query missing. Refresh the queue.');
    const r=rows[i];
    if(String(r[4])!=='Mobile number query'||Number(r[8])!==Number(version))throw Error('This query was already reviewed or changed. Refresh the queue.');
    const details=JSON.parse(r[9]||'{}');
    if(details.queryType!=='MOBILE_NUMBER_MISMATCH'||!/^[0-9]{10}$/.test(String(details.attemptedMobile||'')))throw Error('The query data is incomplete. No member record was changed.');
    let membersTable=null,member=null,mobileField='',previousMobileValue='',mobileChangeAttempted=false;
    if(decision==='ACCEPT'){
      membersTable=epfReadTable_('Members',true);
      const linked=membersTable.records.filter(function(row){return String(epfReadCell_(row,'Member ID')||'').trim()===String(details.memberId||'').trim();});
      if(linked.length!==1)throw Error('Could not identify exactly one existing Members row. No change was made.');
      member=linked[0];
      if(intakeRegisteredEmail_(member)!==String(details.email||'').trim().toLowerCase())throw Error('The registered email changed since this query was submitted. Verify the case again; no change was made.');
      const mobileAliases=['Mobile Number','Mobile','Phone Number','Contact Number'];
      mobileField=mobileAliases.find(function(field){return epfColumn_(membersTable.headers,field)>=0;});
      if(!mobileField)throw Error('The Members sheet has no mobile-number column. No alternate field was created and no change was made.');
      const currentMobile=intakeDigits_(epfMemberFieldValue_(member,mobileAliases));
      if(currentMobile!==String(details.registeredMobile||''))throw Error('The registered mobile changed since this query was submitted. Verify the case again; no change was made.');
      previousMobileValue=epfReadCell_(member,mobileField);
      const duplicate=membersTable.records.some(function(row){
        if(row===member)return false;
        return intakeDigits_(epfReadCell_(row,mobileField))===details.attemptedMobile||intakeDigits_(epfReadCell_(row,'Member ID'))===details.attemptedMobile;
      });
      if(duplicate)throw Error('That mobile number is already associated with another member record. No change was made.');
      mobileChangeAttempted=true;
      try{epfSetRecordFields_(membersTable,member,{[mobileField]:details.attemptedMobile});SpreadsheetApp.flush();}
      catch(updateError){
        try{epfSetRecordFields_(membersTable,member,{[mobileField]:previousMobileValue});SpreadsheetApp.flush();}
        catch(rollbackError){throw Error('The member-number update failed and its rollback could not be confirmed. Check the Members row before retrying.');}
        throw Error('The Members mobile number could not be updated. The previous value was restored.');
      }
    }
    details.review={decision:decision,remarks:note,officer:officer,reviewedAt:new Date().toISOString()};
    r[4]=decision==='ACCEPT'?'Mobile number accepted':'Mobile number rejected';
    r[5]=note;r[7]=new Date();r[8]=Number(r[8])+1;r[9]=JSON.stringify(details);r[10]=officer;
    try{sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);SpreadsheetApp.flush();}
    catch(saveError){
      if(mobileChangeAttempted){
        try{epfSetRecordFields_(membersTable,member,{[mobileField]:previousMobileValue});SpreadsheetApp.flush();}
        catch(rollbackError){throw Error('The query decision could not be recorded, and the member-number rollback could not be confirmed. Check the Members row and query before retrying.');}
        throw Error('The query decision could not be recorded. The Members mobile number was restored; refresh the queue before retrying.');
      }
      throw saveError;
    }
    const accepted=decision==='ACCEPT';
    const subject=accepted?'Society mobile-number query approved':'Society mobile-number query not approved';
    const body=accepted
      ?'The Society has verified your mobile-number query against its records and updated the mobile number registered for your membership. You may now sign in using the updated number. No new membership or registration was created. Society review note: '+note
      :'The Society has reviewed your mobile-number query and did not approve the requested change. Your Members register was not changed. Society review note: '+note;
    try{
      epfSendSocietyEmail_(details.email,subject,body);
      return {success:true,emailSent:true,message:accepted?'Query accepted, the existing Members mobile number was updated. The email waits in Emails to be sent.':'Query rejected, the Members register was left unchanged. The email waits in Emails to be sent.'};
    }catch(emailError){
      return {success:true,emailSent:false,message:(accepted?'Query accepted and the existing Members mobile number was updated.':'Query rejected; the Members register was left unchanged.')+' The decision was recorded, but its email could not be sent: '+(emailError.message||'unknown email error')};
    }
  });
}
// Puts the submitted details into the Members and Nominees registers: after the
// officer's check, or provisionally as soon as the member submits them
// (ProvisionalUpdates.js). A provisional update never changes a mobile number or
// Employee ID already on record.
function intakeRecordDetails_(r,d,id,options) {
  const provisional=options.provisional===true, officer=options.officer||'';
  intakeCheckNominee_(d);
  const members=intakeTable_(EPF_PORTAL_SHEETS.MEMBERS,['Member ID','Full Name','Mobile Number','Email ID','Employee ID','Membership Status']);
  const match=intakeMatches_(members.records,String(r[1]));
  intakeRequireMatch_(match);
  const emailOf=m=>m===match[0]?intakeRegisteredEmail_(m):String(epfReadCell_(m||{},'Email ID')||'').trim().toLowerCase();
  if((emailOf(match[0])&&emailOf(match[0])!==r[2] && emailOf(match[0])!==d.verifiedOriginalEmail)||members.records.some(m=>m!==match[0]&&emailOf(m)===r[2])) throw Error('Registered email conflict. Verify the member with Society records.');
  const contact={'Email ID':r[2]}, nomineeFields={};
  for(const [k,[label,type]] of Object.entries(INTAKE_PROFILE_FIELDS_)){
    if(!d[k])continue;
    const target=k.startsWith('nom')?nomineeFields:contact;
    target[label]=type==='number'?Number(d[k]):type==='date'?Utilities.parseDate(d[k],'Asia/Kolkata','yyyy-MM-dd'):d[k];
  }
  epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS,Object.keys(contact));
  members.headers=epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS,true).headers;
  for(const [key,value] of [['Employee ID',d.employee],['Mobile Number',d.mobile]]){
    if(!value)continue;
    if(epfColumn_(members.headers,key)<0)throw Error('Missing column in Members: '+key);
    const current=String(epfReadCell_(match[0]||{},key)||'').trim();
    if(current && current!==value && (provisional||!d.verifiedOriginalEmail) && !(key==='Mobile Number' && intakeDigits_(current)===intakeDigits_(value)))throw Error(key+' differs from the register. Request a correction or verify through Update Missing Member Details.');
    if(key==='Employee ID' && members.records.some(m=>m!==match[0]&&String(epfReadCell_(m,key)).trim()===value))throw Error('Employee ID already assigned.');
    contact[key]=value;
  }
  nomineeFields['Nominee Name']=d.nominee;
  nomineeFields['Relationship']=d.relationship;
  nomineeFields['Nominee Share Percentage']=d.nomShare?Number(d.nomShare):100;
  nomineeFields['Nominee Terms Accepted']='TRUE';
  nomineeFields['Nomination Accepted Date']=new Date();
  const nominees=intakeTable_(EPF_PORTAL_SHEETS.NOMINEES,['Member ID','Nominee ID','Nominee Name','Relationship','Nominee Status','Remarks','Nominee Terms Accepted','Nomination Accepted Date','Nominee Change Reason','Nominee Change Reference',...Object.keys(nomineeFields)]);
  const officialId=String(epfReadCell_(match[0]||{},'Member ID')||r[1]).trim();
  if(match.length&&!epfReadCell_(match[0],'Member ID'))contact['Member ID']=r[1];
  const existing=nominees.records.filter(n=>epfMemberIdMatches_(epfReadCell_(n,'Member ID'),officialId)&&(!epfNormalize_(epfReadCell_(n,'Nominee Status'))||epfNormalize_(epfReadCell_(n,'Nominee Status'))==='active'));
  if(existing.length>1)throw Error('Multiple active nominees. Review the nominations individually before updating this record.');
  epfValidateNomineeEmailAgainstMembers_(officialId,d.nominee,d.relationship,d.nomEmail);
  if(existing.length===1){
    const current=epfNomineeDisplay_(existing[0]);
    const fillMissing={},changedExistingFields=[];
    Object.keys(nomineeFields).forEach(function(field){
      if(['Nominee Terms Accepted','Nomination Accepted Date'].indexOf(field)>=0)return;
      const requested=nomineeFields[field];
      if(requested===''||requested==null)return;
      const stored=current[field];
      const same=field==='Date of Birth'
        ? epfDateInputValue_(stored)===epfDateInputValue_(requested)
        : epfNormalize_(stored)===epfNormalize_(requested);
      if(same)return;
      if(!String(stored==null?'':stored).trim())fillMissing[field]=requested;
      else if(options.overwrite){fillMissing[field]=requested;changedExistingFields.push(field);}
      else throw Error('The submitted '+field+' conflicts with a populated nominee field already on file. No existing value was overwritten. Request a correction or reconcile the Nominees row before approval.');
    });
    const auditNote=provisional?EPF_PU_NOTE_+' Request '+id+'.':'Society-verified nominee review by '+officer+' for request '+id+(changedExistingFields.length?'; updated fields: '+changedExistingFields.join(', '):'; no populated nominee fields overwritten.');
    Object.assign(fillMissing,{
      'Nominee Terms Accepted':'TRUE','Nomination Accepted Date':new Date(),
      'Remarks':String(epfReadCell_(existing[0],'Remarks')||'').trim()+' | '+auditNote,
      'Nominee Change Reason':provisional?'Member’s update, accepted provisionally':changedExistingFields.length?'Administrator-verified correction of existing nominee details':'Society verification of nominee details',
      'Nominee Change Reference':id
    });
    epfSetRecordFields_(nominees,existing[0],fillMissing);
  }
  if(existing.length>1)throw Error('Multiple active nominees. Review the nominations individually before updating this record.');
  if(options.beforeWriting)options.beforeWriting();
  if(!existing.length)epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.NOMINEES,{...nomineeFields,'Member ID':officialId,'Nominee ID':'N-'+id,'Nominee Name':d.nominee,'Relationship':d.relationship,'Nominee Status':'Active','Nominee Terms Accepted':'TRUE','Nomination Accepted Date':new Date(),'Remarks':provisional?EPF_PU_NOTE_:'Verified against Society and department office records by '+officer+'.'});
  contact['Full Name']=d.name;
  epfSetRecordFields_(members,match[0],contact);
}
function intakeReview(token,id,version,action,reason,officeRecordsVerified,adminEdits) {
  const officer=epfRequireAdmin_(token).userId;
  const adminEditing=String(action||'').trim()==='approve-edited';
  if(adminEditing)action='approve';
  return intakeLock_(function(){
    const sh=intakeRegister_(),rows=intakeRows_(sh),i=rows.findIndex(r=>r[0]===id);
    if(i<0) throw Error('Request missing.');
    const r=rows[i],d=JSON.parse(r[9]),provisionalRecord=epfPuIntakeRecord_(d);
    if(adminEditing&&Number(r[8])!==Number(version))throw Error('Refresh the queue. This revision has changed.');
    let emailEdits='',emailCorrected=false;
    if(adminEditing&&['Email verification requested',EPF_PU_EMAIL_STAGE_].includes(r[4])){
      if(officeRecordsVerified!==true)throw Error('Confirm that the edited details were checked against Society and department office records.');
      const before=r[2],lines=epfPuEditEmail_(sh,r,d,adminEdits);
      emailCorrected=r[2]!==before;
      emailEdits=' Edited by the administrator: '+lines.join('; ')+'.';
      d.adminEditHistory=(Array.isArray(d.adminEditHistory)?d.adminEditHistory:[]).concat({at:new Date().toISOString(),officer:officer,fields:lines});
      r[9]=JSON.stringify(d);
      sh.getRange(i+2,3).setValue(r[2]);
    }else if(adminEditing){
      if(!['Pending review','Approval in progress','Approval email pending','Awaiting email confirmation','Correction requested'].includes(r[4]))throw Error('This request is not at an administrator-editable member/nominee review stage.');
      if(officeRecordsVerified!==true)throw Error('Confirm that the edited details were checked against Society and department office records.');
      const allowed=Object.keys(INTAKE_PROFILE_FIELDS_).concat(['name','employee','nominee','relationship']);
      const supplied=adminEdits&&typeof adminEdits==='object'?adminEdits:{};
      const changed=[];
      allowed.forEach(function(key){
        if(!Object.prototype.hasOwnProperty.call(supplied,key))return;
        const value=String(supplied[key]==null?'':supplied[key]).trim();
        const previous=String(d[key]==null?'':d[key]).trim();
        if(value===previous)return;
        if(value){
          const profile=INTAKE_PROFILE_FIELDS_[key];
          intakeText_(value,profile&&profile[1]==='text'?500:250);
          if(profile&&profile[1]==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw Error('Check the date entered for '+profile[0]+'.');
          if(profile&&profile[1]==='email')intakeEmail_(value);
          if(profile&&profile[1]==='number'&&(!Number.isFinite(Number(value))||Number(value)<0||(key==='nomShare'&&Number(value)>100)))throw Error('Check the number entered for '+profile[0]+'.');
        }
        d[key]=value;
        changed.push(key);
      });
      intakeDetails_(d);
      if(!changed.length)throw Error('No administrator edits were made. Use “Accept current details” if the submitted information is already correct.');
      const editLog=Array.isArray(d.adminEditHistory)?d.adminEditHistory:[];
      editLog.push({at:new Date().toISOString(),officer:officer,fields:changed});
      d.adminEditHistory=editLog;
      r[9]=JSON.stringify(d);
      r[5]='Administrator edited fields and accepted after office-record verification: '+changed.join(', ');
      if(r[4]==='Approval email pending')r[4]='Pending review';
      r[7]=new Date();r[8]=Number(r[8])+1;r[10]=officer;
      sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);SpreadsheetApp.flush();
      version=r[8];
    }
    if(intakeLegacySubmittedStage_(r[4])){
      r[4]='Pending review';
      r[5]='Member confirmation was recorded. Society review is pending; no further confirmation is required.';
      sh.getRange(i+2,5,1,2).setValues([[r[4],r[5]]]);
      SpreadsheetApp.flush();
    }
    const adminAcceptingSubmittedRequest=action==='approve'&&['Correction requested','Awaiting email confirmation'].includes(r[4]);
    if(Number(r[8])!==Number(version)||(!adminAcceptingSubmittedRequest&&!['Pending review','Approval in progress','Approval email pending','Email verification requested','Email verification link pending',EPF_PU_EMAIL_STAGE_].includes(r[4]))) throw Error('Refresh the queue. This revision has changed.');
    function stage(s,n){r[4]=s;r[5]=n;r[7]=new Date();r[8]++;r[10]=officer;sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);SpreadsheetApp.flush();}
    if(action==='approve' && officeRecordsVerified!==true)throw Error('Confirm that member and nominee details were checked against Society and department office records.');
    if(action==='refuse-email'){
      if(!['Email verification requested',EPF_PU_EMAIL_STAGE_].includes(r[4]))throw Error('This request is not an email waiting for a decision.');
      return intakeRefuseEmail_(sh,r,d,provisionalRecord,intakeText_(reason,500),stage);
    }
    if(action==='reject-details'){
      if(!['Pending review','Awaiting email confirmation','Correction requested'].includes(r[4]))throw Error('This request can no longer be rejected.');
      const note=intakeText_(reason,500);
      let kept='';
      if(provisionalRecord){kept=epfPuTakeBackIntake_(r,provisionalRecord,note);d.provisional.state='TAKEN_BACK';r[9]=JSON.stringify(d);}
      stage(EPF_PU_DETAILS_REFUSED_,note);
      const done='The details were rejected'+(provisionalRecord?' and the details recorded before are in use again':'; nothing was changed in the registers')+'.'+kept;
      try { epfSendSocietyEmail_(r[2],'Your member and nominee details were not accepted','Dear Member,\n\nThe Society checked the member and nominee details you sent and could not accept them.\n\nReason: '+note+'\n\nThe details recorded before remain in use. You can ask for a new private link on the Society registration page and send the correct details.'); }
      catch(error) { return {success:true,message:done+' The email to the member could not be sent: '+(error&&error.message||error)}; }
      return {success:true,message:done+' The email to the member waits in Emails to be sent.'};
    }
    if(r[4]===EPF_PU_EMAIL_STAGE_){
      if(action!=='approve')throw Error('Choose final acceptance, or do not accept this email.');
      const match=intakeMatches_(epfReadTable_('Members',true).records,r[1]);intakeRequireMatch_(match);
      if(intakeRegisteredEmail_(match[0])!==r[2])throw Error('The registered email changed. Verify the record.');
      d.provisional.state='FINAL';r[9]=JSON.stringify(d);
      stage('Approved','Society gave the final acceptance for the email.'+emailEdits);
      try { if(emailCorrected)intakeSendLookup_(intakeDigits_(r[1]),r[2]);epfSendSocietyEmail_(r[2],'Your email registration is finally accepted','Dear Member,\n\nThe Society has checked your email registration for membership '+r[1]+' and given the final acceptance.'+(emailEdits?' The Society corrected some of the details you entered; please check them in My Profile.':'')+' You need not do anything.'); }
      catch(error) { return {success:true,message:'Final acceptance recorded. The email to the member could not be sent: '+(error&&error.message||error)}; }
      return {success:true,message:(emailEdits?'Your edits are saved. ':'')+'Final acceptance recorded. The email to the member waits in Emails to be sent.'};
    }
    if(r[4].startsWith('Email verification')){
      if(action!=='approve')throw Error('Choose Verify email.');
      const members=intakeTable_('Members',['Member ID','Mobile Number','Email ID']);
      const matches=intakeMatches_(members.records,r[1]);intakeRequireMatch_(matches);
      const current=intakeRegisteredEmail_(matches[0]);
      if(current && current!==r[2])throw Error('The registered email changed. Verify the record.');
      if(members.records.some(m=>m!==matches[0] && ['Email ID','Email','Email Address','Registered Email','Registered Email ID'].some(h=>String(epfReadCell_(m,h)||'').trim().toLowerCase()===r[2])))throw Error('Email is already registered to another member.');
      stage('Email verification link pending','Officer verified the proposed email; private link delivery pending.');
      epfSetRecordFields_(members,matches[0],{'Email ID':r[2]});
      SpreadsheetApp.flush();
      intakeSendLookup_(intakeDigits_(r[1]),r[2]);
      stage('Approved','Society approved the email and sent a private link.'+emailEdits);
      return {success:true,message:'The email is verified and recorded, and the private link was sent to the member.'};
    }
    if(action==='return' && ['Pending review','Approval in progress','Approval email pending','Awaiting email confirmation'].includes(r[4])){
      const note=intakeText_(reason,500);
      let kept='';
      if(provisionalRecord){
        kept=epfPuTakeBackIntake_(r,provisionalRecord,note);
        d.provisional.state='TAKEN_BACK';r[9]=JSON.stringify(d);
      }
      const freshKey=Utilities.getUuid()+Utilities.getUuid(),privateUrl=intakePrivateUrl_(freshKey);
      r[3]=epfHash_(freshKey);
      sh.getRange(i+2,4).setValue(r[3]);
      stage('Correction requested',note+' A fresh private link was issued to the member.');
      const failures=intakeDecisionNotices_(r,d,'correction',note+(provisionalRecord?' Until you send the corrected details, the details recorded before your update are in use again.':''),privateUrl,id);
      if(failures.length){
        const emailNote=note+' Email delivery failed for '+failures.join(' and ')+'.';
        r[5]=emailNote;r[7]=new Date();r[8]++;r[10]=officer;sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);SpreadsheetApp.flush();
      }
      return {success:true,message:'The member was asked to correct the details'+(failures.length?', but the email could not be sent to: '+failures.join(' and ')+'.':'. The email with a fresh private link waits in Emails to be sent.')+(provisionalRecord?' The provisional update was taken back until then.':'')+kept};
    }
    if(action!=='approve')throw Error('Choose a valid action.');
    if(r[4]!=='Approval email pending'){
      if(provisionalRecord&&!adminEditing){
        // Already in the registers since the member submitted it.
        epfPuNomineeNote_(epfPuIntakeMember_(r),provisionalRecord,'Submitted by the member; finally accepted against Society records by '+officer+'.');
      }else intakeRecordDetails_(r,d,id,{officer:officer,overwrite:adminAcceptingSubmittedRequest||adminEditing,beforeWriting:()=>stage('Approval in progress','Officer verified the submission against Society and department office records.')});
      if(provisionalRecord){d.provisional.state='FINAL';r[9]=JSON.stringify(d);}
      stage('Approval in progress','Details registered after Society and department record verification.');
    }
    stage('Approved',(adminEditing?'Administrator edited and ': '')+'Society verified and registered the member and nominee details. Decision notices were sent to the member and nominee.');
    const failures=intakeDecisionNotices_(r,d,'approved','', '',id);
    if(failures.length){
      r[5]='Society verified and registered the details. Email delivery failed for '+failures.join(' and ')+'.';
      r[7]=new Date();r[8]++;r[10]=officer;sh.getRange(i+2,5,1,7).setValues([r.slice(4,11)]);SpreadsheetApp.flush();
    }
    return {success:true,message:failures.length?'Details were recorded after verification, but email delivery failed for '+failures.join(' and ')+'. Check the member and nominee email addresses.':'The member and nominee details were verified and recorded. Decision emails were sent to the member and nominee.'};
  });
}

function intakeDigits_(value) {
  const digits=String(value||'').trim().replace(/^CS[\s-]*/i,'').replace(/[\s()+-]/g,'');
  return /^(?:91)?\d{10}$/.test(digits)?digits.slice(-10):'';
}
function intakeMatches_(rows,id) {
  const digits=intakeDigits_(id);
  return rows.filter(row=>{
    const existing=epfReadCell_(row,'Member ID');
    return String(existing).trim()===id || (digits && (intakeDigits_(existing)===digits || intakeDigits_(epfReadCell_(row,'Mobile Number'))===digits));
  });
}
function intakeLookupRecord_(mobile) {
  const rows=epfReadTable_('Members',false).records;
  const matches=intakeMatches_(rows,intakeMobileId_(mobile));
  return matches.length===1?matches[0]:null;
}
function intakeRegisteredEmail_(row) {
  const emails=[...new Set(['Email ID','Email','Email Address','Registered Email','Registered Email ID'].map(h=>String(epfReadCell_(row,h)||'').trim().toLowerCase()).filter(Boolean))];
  if(emails.length>1)throw Error('Conflicting registered email columns. Ask the Society to verify the Members row.');
  return emails[0]||'';
}
function intakeSendLookup_(mobile,email) {
  const cache=epfCache_(), sent='lookup-sent:'+epfHash_(mobile+email);
  if(cache.get(sent))return 'A private link was recently sent. Check your registered inbox.';
  const member=intakeLookupRecord_(mobile);
  if(!member)throw Error('Contact the Society to verify the mobile number.');
  const registeredEmail=intakeRegisteredEmail_(member);
  if(!registeredEmail||registeredEmail!==String(email||'').trim().toLowerCase())throw Error('The registered email changed. Contact the Society.');
  const links=intakeAccessLinks_(), memberId=String(epfReadCell_(member,'Member ID')||intakeMobileId_(mobile)).trim(), now=new Date();
  const token=Utilities.getUuid()+Utilities.getUuid();
  const linkRecord=epfAppendRecordUnlocked_(INTAKE_ACCESS_LINK_SHEET_,{'Link ID':Utilities.getUuid(),'Member ID':memberId,'Mobile Number':mobile,'Email':registeredEmail,'Token Hash':epfHash_(token),'Issued At':now,'Status':'ACTIVE','Submitted At':'','Replaced At':''});
  try {
    epfSendSocietyEmail_({now:true,to:registeredEmail,subject:'Open your Society member details',body:'This private link remains active until you submit your details or request a replacement link. Keep it private and use it only for your Society record.\n'+ScriptApp.getService().getUrl()+'?intake=1#lookup-'+token});
  } catch(error) {
    const refreshed=intakeAccessLinks_(), failed=refreshed.records.find(r=>String(epfReadCell_(r,'Link ID')||'')===String(linkRecord.values['Link ID']));
    if(failed)epfSetRecordFields_(refreshed,failed,{Status:'EMAIL_FAILED'});
    throw error;
  }
  links.records.filter(r=>String(epfReadCell_(r,'Member ID')||'').trim()===memberId&&String(epfReadCell_(r,'Status')||'').toUpperCase()==='ACTIVE'&&String(epfReadCell_(r,'Link ID')||'')!==String(linkRecord.values['Link ID'])).forEach(r=>epfSetRecordFields_(links,r,{Status:'REPLACED','Replaced At':now}));
  cache.put(sent,'1',90);
  return 'Private link sent. It remains active until you submit your details or request a replacement. Open it from your registered email.';
}
function intakeRequestPrefill(mobile) {
  return intakeLock_(()=>{
    const row=intakeLookupRecord_(mobile);
    if(!row)throw Error('Contact the Society to verify the mobile number.');
    const email=intakeRegisteredEmail_(row);
    if(!email)throw Error('Submit your email for Society verification.');
    return intakeSendLookup_(mobile,intakeEmail_(email));
  });
}
function intakeLoadPrefill(token) {
  if(!/^[a-f0-9-]{72}$/i.test(String(token)))throw Error('Invalid link.');
  const access=intakeLookupLink_(token), mobile=access.mobile, email=access.email, record=intakeLookupRecord_(mobile);
  if(!record||intakeRegisteredEmail_(record)!==email)throw Error('Member record changed. Contact the Society.');
  const id=String(epfReadCell_(record,'Member ID')).trim()||intakeMobileId_(mobile);
  const nomineeTable=epfReadTable_('Nominees',true);
  if(epfColumn_(nomineeTable.headers,'Member ID')<0)throw Error('Could not load your record. The Nominees tab is missing its Member ID column.');
  const nominees=intakeMatches_(nomineeTable.records.map(r=>Object.assign({},r,{'Mobile Number':''})),id).filter(r=>{const status=epfNormalize_(epfReadCell_(r,'Nominee Status'));return !status||status==='active';});
  if(nominees.length>1)throw Error('Multiple active nominees are recorded. Contact the Society for individual nomination review.');
  const nominee=nominees[0]||{}, profile={};
  for(const [k,[label,type]] of Object.entries(INTAKE_PROFILE_FIELDS_)){
    const v=epfMemberFieldValue_(k.startsWith('nom')?nominee:record,intakeProfileAliases_(k,label));
    profile[k]=v instanceof Date?Utilities.formatDate(v,'Asia/Kolkata','yyyy-MM-dd'):String(v??'');
  }
  return {...profile,mobile,member:intakeMobileId_(mobile),email,name:String(epfReadCell_(record,'Full Name')||''),employee:String(epfReadCell_(record,'Employee ID')||''),nominee:String(epfReadCell_(nominee,'Nominee Name')||''),relationship:String(epfReadCell_(nominee,'Relationship')||'')};
}

function intakeStart(mobile){
  const id=intakeMobileId_(mobile);
  const matches=intakeMatches_(epfReadTable_('Members',false).records,id);
  if(matches.length!==1)return {notFound:true,message:matches.length?'This mobile number matches multiple Society records. No registration has been started. Please raise a verification query below.':'No Society member record was found for this mobile number. New member registration is not available in this form. Existing members may raise a verification query below.'};
  const previous=epfReadTable_('Member Detail Intake',false).records.map(row=>INTAKE_FIELDS_.map(field=>epfReadCell_(row,field))).filter(r=>intakeDigits_(r[1])===mobile);
  if(previous.some(r=>String(r[4]).startsWith('Email verification')))return {message:'Your email verification request is awaiting Society action. You will receive a private link after approval.'};
  if(previous.some(r=>intakeStillOpen_(r[4])))return {message:'Your submission is already on file. Use the private link in your original Society email to view its status or edit pending details.'};
  if(intakeRegisteredEmail_(matches[0])){
    return {registeredEmail:true,message:'Registered email found. Click Submit to receive the private link to your saved details.'};
  }
  if(previous.some(r=>r[4]==='Approved'))return {message:'An approved submission exists. Contact the Society to confirm your registered email.'};
  return {first:true,ask:epfPuEmailAsk_(matches[0]),name:String(epfReadCell_(matches[0],'Full Name')||'').trim()};
}

function intakeSubmitMobileQuery(mobile,payload){
  const attemptedMobile=intakeDigits_(mobile),input=payload||{};
  if(!/^\d{10}$/.test(attemptedMobile))throw Error('Enter the 10-digit mobile number that did not match the Society register.');
  const memberId=String(input.memberId||'').trim(),employeeId=String(input.employeeId||'').trim();
  const name=intakeText_(input.name,150),email=intakeEmail_(input.email),reason=intakeText_(input.reason,500);
  if(!memberId&&!employeeId)throw Error('Enter either your Society Member ID or EPF Employee ID.');
  const result = intakeLock_(function(){
    const table=epfReadTable_('Members',true),records=table.records;
    const matches=records.filter(function(row){
      const rowId=String(epfReadCell_(row,'Member ID')||'').trim();
      const rowEmployee=String(epfReadCell_(row,'Employee ID')||'').trim();
      const rowName=String(epfReadCell_(row,'Full Name')||epfReadCell_(row,'Member Name')||'').trim();
      const rowEmail=intakeRegisteredEmail_(row);
      const idMatches=!memberId||rowId.toLowerCase()===memberId.toLowerCase()||!!intakeDigits_(rowId)&&intakeDigits_(rowId)===intakeDigits_(memberId);
      const employeeMatches=!employeeId||rowEmployee.toLowerCase()===employeeId.toLowerCase();
      return idMatches&&employeeMatches&&rowEmail===email&&rowName.toLowerCase()===name.toLowerCase();
    });
    if(matches.length!==1)throw Error('The supplied name, ID and registered email did not identify one existing Society record. No registration or record change was made. Check the details or contact the Society office.');
    const member=matches[0],registeredEmail=intakeRegisteredEmail_(member),registeredMobile=intakeDigits_(epfMemberFieldValue_(member,['Mobile Number','Mobile','Phone Number','Contact Number']));
    if(!registeredEmail)throw Error('There is no registered email address for this member record. Please contact the Society office; this query cannot be emailed securely.');
    if(registeredMobile===attemptedMobile)throw Error('This mobile number already matches the Society register. Return to the form and try again.');
    const registeredMemberId=String(epfReadCell_(member,'Member ID')||'').trim();
    const prior=intakeRows_(intakeRegister_()).find(function(row){return String(row[4])==='Mobile number query'&&String(row[1])===registeredMemberId&&intakeDigits_(JSON.parse(row[9]||'{}').attemptedMobile)===attemptedMobile;});
    if(prior)return {success:true,message:'A query about this mobile number is already awaiting Society review. No member registration has been started.'};
    const now=new Date(),id=Utilities.getUuid(),details={queryType:'MOBILE_NUMBER_MISMATCH',name:name,memberId:registeredMemberId,employee:rowEmployeeId_(member),email:registeredEmail,attemptedMobile:attemptedMobile,registeredMobile:registeredMobile,memberIdEntered:memberId,employeeIdEntered:employeeId,reason:reason};
    intakeRegister_().appendRow([id,registeredMemberId,registeredEmail,epfHash_(Utilities.getUuid()),'Mobile number query','Member reports that the entered mobile number differs from the Society register. Administrator verification is required.',now,now,1,JSON.stringify(details),'']);
    try{epfSendSocietyEmail_(registeredEmail,'Mobile number query received','A mobile-number verification query has been recorded for your Society membership. No details have been registered or changed. The Society will verify the request against its records and notify you of its decision.');}catch(ignoreMemberEmailError){}
    const societySetting=epfSettingRecord_(['SECRETARY_EMAIL','SOCIETY_EMAIL']);
    epfAdmin1SubmissionAlert_({
      category:'Member mobile-number verification query',
      memberId:registeredMemberId,
      reference:id,
      status:'Mobile number query – pending administrator verification',
      submitted:{attemptedMobile:attemptedMobile,memberIdEntered:memberId,employeeIdEntered:employeeId,reason:reason},
      queue:'Member details awaiting approval',
      alsoTo:societySetting && societySetting.value || ''
    });
    return {success:true,message:'Your verification query has been sent to the Society. No member registration or record update has been made. The Society will email its decision to the email address already registered for your membership.'};
  });
  return result;
}

function rowEmployeeId_(row){return String(epfReadCell_(row,'Employee ID')||'').trim();}

// proof = { birth: 'yyyy-mm-dd', employee: 'EPF Employee ID', notEmployee: true }:
// a recorded detail must match, a missing one is saved (epfPuEmailCheck_).
function intakeSubmitEmailRequest(mobile, proposedEmail, proof){
  const email=intakeEmail_(proposedEmail), id=intakeMobileId_(mobile);
  const requestId=Utilities.getUuid();
  let newlySubmitted=false, status='Email verification requested', checked='';
  const result=intakeLock_(()=>{
    const matches=intakeMatches_(epfReadTable_('Members',true).records,id);
    intakeRequireMatch_(matches);
    if(intakeRegisteredEmail_(matches[0]))throw Error('An email is already registered. Open the shared form again.');
    const sh=intakeRegister_(), history=intakeRows_(sh).filter(r=>intakeDigits_(r[1])===intakeDigits_(mobile));
    if(history.some(r=>intakeStillOpen_(r[4])))return 'A request is already awaiting Society review.';
    const now=new Date(),details={name:String(epfReadCell_(matches[0],'Full Name')||''),mobile:intakeDigits_(mobile)};
    const attempt=epfPuTryEmail_(matches[0],details.mobile,email,proof,history.some(r=>r[4]===EPF_PU_EMAIL_REFUSED_));
    details.check=checked=attempt.text;
    if(attempt.ok){
      try { intakeSendLookup_(details.mobile,email); }
      catch(error) {
        // An address that cannot be reached is not registered; the Society decides.
        epfPuUndo_(String(epfReadCell_(matches[0],'Member ID')||'').trim(),attempt.record,'');
        attempt.ok=false;details.check=checked=attempt.text+' But the email to this address could not be sent.';
      }
    }
    if(attempt.ok){
      status=EPF_PU_EMAIL_STAGE_;
      details.provisional={state:'ACCEPTED',at:now.toISOString(),record:attempt.record};
    }
    sh.appendRow([requestId,id,email,'',status,attempt.ok?'Accepted provisionally: the member can already log in with this email. '+attempt.text+' Final acceptance by the Society is pending.':'Verify the proposed email against Society records. '+details.check,now,now,1,JSON.stringify(details),'']);
    newlySubmitted=true;
    if(attempt.ok)return 'Your email is accepted provisionally. You can log in now with an Email OTP. A private link to your member details has also been sent to your email. The Society will check it and give the final acceptance.';
    return 'Email submitted for Society verification. After approval, check your inbox for the private link.';
  });
  if(newlySubmitted)epfAdmin1SubmissionAlert_({category:'Member email registration request',memberId:id,reference:requestId,status:status===EPF_PU_EMAIL_STAGE_?'Accepted provisionally – final acceptance pending':status,submitted:{proposedEmail:email,check:checked},queue:'Member details awaiting approval'});
  return result;
}
