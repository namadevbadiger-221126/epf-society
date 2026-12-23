/* Field-by-field member-details review, clarification email preview, and acceptance. */
const EPF_MEMBER_REVIEW_FIELDS_ = [
  {key:'epfoJoiningDate', group:'Member', label:'Date of Joining EPFO', type:'date', names:['Date of Joining EPFO','Date of Joining','Joining Date','EPFO Joining Date','EPFO Date of Joining']},
  {key:'societyAdmissionDate', group:'Member', label:'Society Admission Date', type:'date', names:['Society Admission Date','Membership Date','Date of Admission','Member Since','Society Joining Date','Date of Society Admission','Date of Joining the Society']},
  {key:'residentialAddress', group:'Member', label:'Residential Address', type:'textarea', names:['Residential Address','Address']},
  {key:'basicSalary', group:'Member', label:'Basic Salary', type:'number', names:['Basic Salary','Basic Pay','Basic Salary (₹)','Monthly Basic Salary','Basic Pay Amount']},
  {key:'payMatrixLevel', group:'Member', label:'7th CPC Pay Level', type:'text', names:['7th CPC Pay Level','7 CPC Pay Level','Pay Matrix Level','Pay Level']},
  {key:'payMatrixCell', group:'Member', label:'7th CPC Pay Cell', type:'text', names:['7th CPC Pay Cell','7 CPC Pay Cell','Pay Matrix Cell','Pay Cell']},
  {key:'retirementDate', group:'Member', label:'Date of Retirement', type:'date', names:['Date of Retirement','Retirement Date','Date of Superannuation']},
  {key:'maritalStatus', group:'Member', label:'Marital Status', type:'text', names:['Marital Status']},
  {key:'nomineeName', group:'Nominee', label:'Nominee Name', type:'text', names:['Nominee Name']},
  {key:'nomineeGender', group:'Nominee', label:'Nominee Gender', type:'text', names:['Gender']},
  {key:'nomineeDob', group:'Nominee', label:'Nominee Date of Birth', type:'date', names:['Date of Birth']},
  {key:'nomineeRelationship', group:'Nominee', label:'Nominee Relationship', type:'text', names:['Relationship']},
  {key:'nomineeMobile', group:'Nominee', label:'Nominee Mobile Number', type:'tel', names:['Mobile Number']},
  {key:'nomineeEmail', group:'Nominee', label:'Nominee Email ID', type:'email', names:['Email ID']},
  {key:'nomineeAddress', group:'Nominee', label:'Nominee Address', type:'textarea', names:['Address']},
  {key:'nomineeGuardianName', group:'Nominee', label:'Guardian Name', type:'text', names:['Guardian Name']},
  {key:'nomineeGuardianRelationship', group:'Nominee', label:'Guardian Relationship', type:'text', names:['Guardian Relationship']},
  {key:'nomineeShare', group:'Nominee', label:'Nominee Share Percentage', type:'number', names:['Nominee Share Percentage']}
];

function epfMemberReviewString_(value, type) {
  if (value == null || value === '') return '';
  if (type === 'date') return epfDateInputValue_(value) || String(value).trim();
  if (value instanceof Date) return epfToClientValue_(value);
  return String(value).trim();
}

function epfMemberReviewNormalize_(value, type) {
  let text = String(value == null ? '' : value).trim();
  if (type === 'date') return text.slice(0, 10);
  if (type === 'email') return text.toLowerCase();
  if (type === 'tel') return text.replace(/\D/g, '');
  if (type === 'number') return text.replace(/,/g, '');
  return text.toLowerCase().replace(/\s+/g, ' ');
}

function epfMemberReviewMergeSubmissionHistory_(requestRow, latestDetails) {
  let history = [];
  try { history = JSON.parse(String(epfReadCell_(requestRow, 'Submission History') || '[]')); } catch (ignore) {}
  if (!Array.isArray(history)) history = [];
  const currentRevision = Number(epfReadCell_(requestRow, 'Request Revision')) || 1;
  const revisions = history.map(function (item) {
    return {revision:Number(item && item.revision) || 1, details:item && item.details && typeof item.details === 'object' ? item.details : {}};
  }).sort(function (a, b) { return a.revision - b.revision; });
  revisions.push({revision:currentRevision, details:latestDetails && typeof latestDetails === 'object' ? latestDetails : {}});
  const merged = {memberDetails:{}, nominee:{}}, sourceRevision = {memberDetails:{}, nominee:{}};
  revisions.forEach(function (revision) {
    ['memberDetails','nominee'].forEach(function (group) {
      const source = revision.details[group];
      if (!source || typeof source !== 'object') return;
      Object.keys(source).forEach(function (key) {
        const value = source[key];
        if (value == null || (typeof value === 'string' && !value.trim())) return;
        merged[group][key] = value;
        sourceRevision[group][key] = revision.revision;
      });
    });
  });
  return {
    memberDetails:merged.memberDetails,
    nominee:merged.nominee,
    memberDetailsSourceRevision:sourceRevision.memberDetails,
    nomineeSourceRevision:sourceRevision.nominee,
    revisionCount:Math.max(currentRevision, revisions.length)
  };
}

function epfMemberReviewRequest_(adminToken, requestId) {
  epfRequireAdmin_(adminToken);
  const id = epfRequired_(requestId, 'Request ID');
  const table = epfReadTable_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, true);
  const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Request ID')).trim() === id; });
  if (!row || String(epfReadCell_(row, 'Request Type')).toUpperCase() !== 'MEMBER_DETAILS_UPDATE') throw new Error('Member detail update request was not found. Refresh the queue.');
  if (String(epfReadCell_(row, 'Request Status')).toUpperCase() !== 'PENDING') throw new Error('This request is no longer pending. Refresh the queue.');
  let details;
  try { details = JSON.parse(String(epfReadCell_(row, 'Request Details') || '{}')); }
  catch (ignore) { throw new Error('The submitted member details could not be read.'); }
  const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('The member record was not found in the Society register.');
  const activeNominees = epfMemberNomineeRows_(memberId, true);
  const activeNominee = activeNominees.length === 1 ? activeNominees[0] : null;
  const submissions = epfMemberReviewMergeSubmissionHistory_(row, details);
  const memberSubmission = submissions.memberDetails;
  const nomineeSubmission = submissions.nominee;
  const fields = EPF_MEMBER_REVIEW_FIELDS_.map(function (field) {
    const source = field.group === 'Member' ? memberSubmission : nomineeSubmission;
    let currentRaw = '';
    if (field.group === 'Member') {
      currentRaw = epfMemberFieldValue_(member, field.names);
    } else if (activeNominee) {
      currentRaw = epfMemberFieldValue_(activeNominee, field.names);
    }
    const current = epfMemberReviewString_(currentRaw, field.type);
    const submitted = epfMemberReviewString_(source[field.key], field.type);
    const hasCurrent = !!current;
    const hasSubmitted = !!submitted;
    const match = hasCurrent && hasSubmitted && epfMemberReviewNormalize_(current, field.type) === epfMemberReviewNormalize_(submitted, field.type);
    let comparison = 'No value supplied';
    if (match) comparison = 'Matches Society record';
    else if (!hasCurrent && hasSubmitted) comparison = 'Blank in Society record; member supplied a value';
    else if (hasCurrent && !hasSubmitted) comparison = 'Member left the recorded value unchanged';
    else if (!hasCurrent && !hasSubmitted) comparison = 'Blank in both records';
    else comparison = 'Differs from Society record; clarify before replacing';
    const requestSuggested = (!hasCurrent && !hasSubmitted) || (hasCurrent && hasSubmitted && !match);
    return {
      key:field.key, group:field.group, label:field.label, type:field.type,
      currentValue:current, submittedValue:submitted,
      submittedRevision:(field.group === 'Member' ? submissions.memberDetailsSourceRevision[field.key] : submissions.nomineeSourceRevision[field.key]) || 0,
      finalValue:hasSubmitted ? submitted : current,
      comparison:comparison, requestSuggested:requestSuggested
    };
  });
  const fingerprint = JSON.stringify({
    id:id, status:String(epfReadCell_(row, 'Request Status') || ''),
    revision:String(epfReadCell_(row, 'Request Revision') || '1'),
    details:String(epfReadCell_(row, 'Request Details') || ''),
    submissionHistory:String(epfReadCell_(row, 'Submission History') || '[]'),
    fields:fields.map(function (field) { return [field.key, field.currentValue]; }),
    activeNomineeCount:activeNominees.length
  });
  return epfPuReviewOverlay_(row, {
    id:id, memberId:memberId,
    memberName:String(epfMemberFieldValue_(member, ['Full Name','Member Name','Name']) || ''),
    memberEmail:String(epfMemberFieldValue_(member, ['Email ID','Email','Email Address','Registered Email','Registered Email ID']) || '').trim(),
    requestDate:epfToClientValue_(epfReadCell_(row, 'Request Date')),
    revision:Number(epfReadCell_(row, 'Request Revision')) || 1,
    validationWarnings:Array.isArray(details.validationWarnings) ? details.validationWarnings : [],
    memberSubmission:memberSubmission,
    nomineeSubmission:nomineeSubmission,
    nomineeReason:String(nomineeSubmission.nomineeUpdateReason || ''),
    nomineeTermsAccepted:String(nomineeSubmission.nomineeTermsAccepted || '') === 'true',
    submissionRevisionCount:submissions.revisionCount,
    activeNomineeCount:activeNominees.length,
    fields:fields, fingerprint:fingerprint
  });
}

function epfGetMemberDetailsReview(adminToken, requestId) {
  try { return Object.assign({success:true}, epfMemberReviewRequest_(adminToken, requestId)); }
  catch (error) { return {success:false, message:error.message || 'The member detail comparison could not be loaded.'}; }
}

function epfMemberReviewPreviewBody_(to, subject, body) {
  const portalUrl = ScriptApp.getService().getUrl() || '';
  const greeting = /\b(dear|hello|hi|respected|greetings)\b/i.test(String(body || '').slice(0, 500));
  let text = (greeting ? '' : 'Greetings from the Society.\n\n') + String(body || '').trim();
  text = epfApplySocietyAdminSignature_(text);
  if (portalUrl) text += '\n\nOpen Society Portal: ' + portalUrl;
  const baseSubject = String(subject || 'Society update').trim();
  return {
    to:String(to || ''),
    subject:/^(EPF Society|The EPF Employees)/i.test(baseSubject) ? baseSubject : 'EPF Society – ' + baseSubject,
    body:text,
    bannerNote:'The Society email banner and standard email styling will be included when sent.'
  };
}

function epfMemberReviewEmailHtmlPreview_(email) {
  const body = epfMemberReviewEmailBodyForSend_(email.body);
  const html = epfSocietyEmailFrame_(epfEmailHtml_(body), body, true);
  if (typeof SOCIETY_EMAIL_BANNER_BASE64 === 'string' && SOCIETY_EMAIL_BANNER_BASE64) {
    return html.replace(/cid:societyPortalBanner/g, 'data:image/png;base64,' + SOCIETY_EMAIL_BANNER_BASE64);
  }
  return html;
}

function epfMemberReviewEmailBodyForSend_(body) {
  return String(body || '').replace(/\n\nOpen Society Portal:\s*https?:\/\/\S+\s*$/i, '').trim();
}

function epfMemberReviewCachePreview_(kind, id, snapshot, data) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const entry = Object.assign({kind:kind, requestId:id, fingerprint:snapshot.fingerprint, createdAt:new Date().getTime()}, data || {});
  CacheService.getScriptCache().put('epf-member-review-preview:' + token, JSON.stringify(entry), 300);
  return token;
}

function epfMemberReviewReadPreview_(adminToken, requestId, token, kind) {
  epfRequireAdmin_(adminToken);
  const key = String(token || '').trim();
  const cached = key ? CacheService.getScriptCache().get('epf-member-review-preview:' + key) : '';
  if (!cached) throw new Error('This email preview expired. Prepare a fresh preview before sending.');
  let preview;
  try { preview = JSON.parse(cached); } catch (ignore) { throw new Error('The email preview could not be validated. Prepare a fresh preview.'); }
  if (preview.kind !== kind || String(preview.requestId) !== String(requestId)) throw new Error('The email preview does not match this member request. Prepare a fresh preview.');
  const current = epfMemberReviewRequest_(adminToken, requestId);
  if (current.fingerprint !== preview.fingerprint) throw new Error('The request or Society record changed after preview. Reload the review and prepare a fresh email preview.');
  return {key:'epf-member-review-preview:' + key, preview:preview, snapshot:current};
}

function epfMemberReviewSelectedFields_(snapshot, keys) {
  const unique = Array.from(new Set((Array.isArray(keys) ? keys : []).map(function (key) { return String(key || '').trim(); })));
  const selected = unique.map(function (key) { return snapshot.fields.find(function (field) { return field.key === key; }); }).filter(Boolean);
  if (!selected.length || selected.length !== unique.length) throw new Error('Select one or more valid fields for the member update email.');
  return selected;
}

function epfPreviewMemberDetailsClarification(adminToken, requestId, selectedKeys) {
  try {
    const snapshot = epfMemberReviewRequest_(adminToken, requestId);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(snapshot.memberEmail)) throw new Error('The member has no valid registered email address. Update the email through the verification process first.');
    const selected = epfMemberReviewSelectedFields_(snapshot, selectedKeys);
    const lines = selected.map(function (field) {
      return '• ' + field.label + '\n  Society record: ' + (field.currentValue || 'Blank') + '\n  Member submission: ' + (field.submittedValue || 'Not supplied') + '\n  Please confirm or complete this field.';
    });
    const body = 'Dear ' + (snapshot.memberName || 'Member') + ',\n\nThe Society reviewed your member/nominee details request (' + snapshot.id + '). Please sign in to the Society Portal and update or clarify only the fields listed below. You do not need to re-enter the other details.\n\n' + lines.join('\n\n') + '\n\nThe Society will check your response. This email does not itself update your records.';
    const email = epfMemberReviewPreviewBody_(snapshot.memberEmail, 'Please update selected Society record fields – ' + snapshot.memberId, body);
    const previewToken = epfMemberReviewCachePreview_('CLARIFICATION', snapshot.id, snapshot, {selectedKeys:selected.map(function (field) { return field.key; }), email:email});
    return {success:true, previewToken:previewToken, email:email, emailHtmlPreview:epfMemberReviewEmailHtmlPreview_(email)};
  } catch (error) { return {success:false, message:error.message || 'The member update email preview could not be prepared.'}; }
}

function epfSendMemberDetailsClarification(adminToken, requestId, previewToken) {
  try {
    const prepared = epfMemberReviewReadPreview_(adminToken, requestId, previewToken, 'CLARIFICATION');
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID','Member Clarification Fields','Member Clarification Sent At','Member Clarification Sent By','Member Clarification Email Status','Member Clarification Email Error']);
    const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Request ID')).trim() === String(requestId); });
    if (!row || String(epfReadCell_(row, 'Request Status')).toUpperCase() !== 'PENDING') throw new Error('This request is no longer pending. Refresh the queue.');
    const fields = prepared.preview.selectedKeys.join(', ');
    epfSetRecordFields_(table, row, {
      'Member Clarification Fields':fields, 'Member Clarification Sent At':new Date(),
      'Member Clarification Sent By':epfRequireAdmin_(adminToken).userId,
      'Member Clarification Email Status':'SENDING', 'Member Clarification Email Error':''
    });
    try {
      epfSendSocietyEmail_({to:prepared.preview.email.to, subject:prepared.preview.email.subject, body:epfMemberReviewEmailBodyForSend_(prepared.preview.email.body)});
      epfSetRecordFields_(table, row, {'Member Clarification Email Status':'SENT','Member Clarification Email Error':''});
    } catch (emailError) {
      epfSetRecordFields_(table, row, {'Member Clarification Email Status':'FAILED','Member Clarification Email Error':String(emailError.message || emailError).slice(0,1000)});
      throw new Error('The clarification email could not be sent: ' + (emailError.message || 'email service error'));
    }
    CacheService.getScriptCache().remove(prepared.key);
    return {success:true, message:'The member update email was sent for the selected fields only.'};
  } catch (error) { return {success:false, message:error.message || 'The member update email could not be sent.'}; }
}

function epfMemberReviewBuildFinalValues_(snapshot, values) {
  const source = values && typeof values === 'object' ? values : {};
  const finals = {};
  snapshot.fields.forEach(function (field) {
    const raw = Object.prototype.hasOwnProperty.call(source, field.key) ? source[field.key] : field.finalValue;
    finals[field.key] = String(raw == null ? '' : raw).trim().slice(0, field.key === 'residentialAddress' || field.key === 'nomineeAddress' ? 500 : 500);
  });
  finals.nomineeUpdateReason = String(Object.prototype.hasOwnProperty.call(source, 'nomineeUpdateReason') ? source.nomineeUpdateReason || '' : snapshot.nomineeReason || '').trim();
  return finals;
}

function epfMemberReviewNomineeFollowUpFields_(snapshot, finals) {
  const missing = [];
  const add = function (label) { if (missing.indexOf(label) < 0) missing.push(label); };
  const nomineeInScope = Number(snapshot.activeNomineeCount || 0) > 0 || (snapshot.fields || []).some(function (field) {
    return field.group === 'Nominee' && (!!String(field.submittedValue || '').trim() || !!String(finals[field.key] || '').trim());
  });
  if (!nomineeInScope) return missing;
  const required = [
    ['nomineeName','Nominee Name'], ['nomineeDob','Nominee Date of Birth'],
    ['nomineeRelationship','Nominee Relationship'], ['nomineeMobile','Nominee Mobile Number'],
    ['nomineeEmail','Nominee Email ID']
  ];
  required.forEach(function (item) {
    const value = String(finals[item[0]] || '').trim();
    if (!value) { add(item[1]); return; }
    if (item[0] === 'nomineeDob' && isNaN(new Date(value + 'T00:00:00').getTime())) add(item[1] + ' (valid date required)');
    if (item[0] === 'nomineeEmail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) add(item[1] + ' (valid email required)');
  });
  const dob = String(finals.nomineeDob || '').trim();
  const birth = dob && !isNaN(new Date(dob + 'T00:00:00').getTime()) ? new Date(dob + 'T00:00:00') : null;
  if (birth && epfAgeOnDate_(birth, new Date()) < 18) {
    if (!String(finals.nomineeGuardianName || '').trim()) add('Guardian Name (required for a nominee under 18)');
    if (!String(finals.nomineeGuardianRelationship || '').trim()) add('Guardian Relationship (required for a nominee under 18)');
  }
  const share = String(finals.nomineeShare || '').trim();
  if (share && (!(Number(share) > 0) || Number(share) > 100 || !isFinite(Number(share)))) add('Nominee Share Percentage (enter a value greater than 0 and no more than 100)');
  const reason = String(finals.nomineeUpdateReason || snapshot.nomineeReason || '').trim();
  const currentName = String(((snapshot.fields || []).find(function (field) { return field.key === 'nomineeName'; }) || {}).currentValue || '').trim();
  if (reason === 'Nominee deceased' && currentName && epfNormalize_(currentName) === epfNormalize_(finals.nomineeName || '')) add('Replacement Nominee Details (a deceased nominee cannot remain active)');
  if (reason === 'Legal separation / divorce' && currentName && epfNormalize_(currentName) === epfNormalize_(finals.nomineeName || '')) add('Replacement Nominee Details (the existing nominee cannot remain after legal separation / divorce)');
  if (reason === 'Nominee deceased') {
    const death = String((snapshot.nomineeSubmission || {}).nomineeDeathDate || '').trim();
    const reference = String((snapshot.nomineeSubmission || {}).nomineeDeathCertificateReference || '').trim();
    if (!death || isNaN(new Date(death + (death.length === 10 ? 'T00:00:00' : '')).getTime())) add('Nominee Date of Death');
    if (!reference) add('Death Certificate Reference');
  }
  if (reason === 'Legal separation / divorce' && !String((snapshot.nomineeSubmission || {}).nomineeLegalReference || '').trim()) add('Legal Separation / Divorce Order Reference');
  const maritalField = (snapshot.fields || []).find(function (field) { return field.key === 'maritalStatus'; });
  const registeredMarital = String(maritalField && maritalField.currentValue || '').trim();
  const marital = String(finals.maritalStatus || registeredMarital).trim();
  if (reason === 'Nominee deceased' && registeredMarital && epfNormalize_(registeredMarital) === 'married' && epfNormalize_(marital) !== 'widowed') add('Member Marital Status (Widowed, if verified)');
  if (reason === 'Legal separation / divorce' && epfNormalize_(marital) !== 'divorced') add('Member Marital Status (Divorced, if verified)');
  if (reason === 'Marital status change') {
    const submission = snapshot.nomineeSubmission || {};
    if (!submission.maritalStatusFrom) add('Previous Marital Status');
    if (!submission.maritalStatusTo) add('New Marital Status');
  }
  return missing;
}

function epfMemberReviewValidateFinal_(snapshot, finals) {
  const hasMemberSubmission = snapshot.fields.some(function (field) { return !!String(field.submittedValue || '').trim(); });
  const hasCurrentValue = snapshot.fields.some(function (field) { return !!String(field.currentValue || '').trim(); });
  const hasAdministratorChange = snapshot.fields.some(function (field) {
    return epfMemberReviewNormalize_(finals[field.key] || '', field.type) !== epfMemberReviewNormalize_(field.currentValue || '', field.type);
  });
  if (!hasMemberSubmission && !hasCurrentValue && !hasAdministratorChange) throw new Error('No member submission or Society-record values are available to verify. Enter the verified values before completing this request.');
  ['epfoJoiningDate','societyAdmissionDate','retirementDate'].forEach(function (key) {
    if (finals[key] && isNaN(new Date(finals[key] + 'T00:00:00').getTime())) throw new Error('Enter a valid date for ' + key + '.');
  });
  if (finals.maritalStatus && ['single','married','divorced','widowed'].indexOf(epfNormalize_(finals.maritalStatus)) < 0) throw new Error('Choose a valid marital status.');
  const salaryFields = snapshot.fields.filter(function (field) { return ['basicSalary','payMatrixLevel','payMatrixCell'].indexOf(field.key) >= 0; });
  const salaryReviewRequired = salaryFields.some(function (field) {
    return !!String(field.submittedValue || '').trim() || epfMemberReviewNormalize_(finals[field.key] || '', field.type) !== epfMemberReviewNormalize_(field.currentValue || '', field.type);
  });
  if (salaryReviewRequired) {
    const salary = epfMemberDetailsBasicSalary_({basicSalary:finals.basicSalary,payMatrixLevel:finals.payMatrixLevel,payMatrixCell:finals.payMatrixCell});
    if (salary) finals.basicSalary = String(salary);
  }
  if (String(finals.residentialAddress || '').length > 500 || String(finals.nomineeAddress || '').length > 500) throw new Error('Member and nominee addresses must be 500 characters or fewer.');
  const nomineeFields = EPF_MEMBER_REVIEW_FIELDS_.filter(function (field) { return field.group === 'Nominee'; });
  const nomineeChanged = nomineeFields.some(function (field) {
    return epfMemberReviewNormalize_(finals[field.key] || '', field.type) !== epfMemberReviewNormalize_(field.currentValue || '', field.type);
  });
  const followUpFields = epfMemberReviewNomineeFollowUpFields_(snapshot, finals);
  if (!nomineeChanged) return followUpFields;
  const submission = snapshot.nomineeSubmission || {};
  const validReasons = ['Initial nomination','Marital status change','Nominee attained majority','Nominee deceased','Legal separation / divorce','Correction to Society record'];
  let reason = String(finals.nomineeUpdateReason || submission.nomineeUpdateReason || '').trim();
  if (validReasons.indexOf(reason) < 0 || (snapshot.activeNomineeCount && reason === 'Initial nomination')) reason = snapshot.activeNomineeCount ? 'Correction to Society record' : 'Initial nomination';
  const name = finals.nomineeName || '';
  const relationship = finals.nomineeRelationship || '';
  const mobile = finals.nomineeMobile || '';
  const email = finals.nomineeEmail || '';
  const dob = finals.nomineeDob || '';
  if (name.length > 150 || relationship.length > 80 || mobile.length > 40 || email.length > 150 || String(finals.nomineeGender || '').length > 30 || String(finals.nomineeGuardianName || '').length > 150 || String(finals.nomineeGuardianRelationship || '').length > 80 || String(finals.nomineeAddress || '').length > 500 || String(submission.nomineeDeathCertificateReference || '').length > 150 || String(submission.nomineeLegalReference || '').length > 150) throw new Error('One or more nominee fields exceed the allowed length. Shorten the highlighted entry before accepting.');
  const member = epfGetMemberRecord_(snapshot.memberId);
  if (!member) throw new Error('The member record was not found.');
  const currentMaritalField = snapshot.fields.find(function (field) { return field.key === 'maritalStatus'; });
  const registeredMarital = String(currentMaritalField && currentMaritalField.currentValue || '');
  const marital = finals.maritalStatus || registeredMarital;
  const transition = epfCanonicalMaritalStatus_(registeredMarital) + '>' + epfCanonicalMaritalStatus_(marital);
  const maritalChanged = !!marital && epfCanonicalMaritalStatus_(marital) !== epfCanonicalMaritalStatus_(registeredMarital);
  const activeNameField = snapshot.fields.find(function (field) { return field.key === 'nomineeName'; });
  const activeRelationshipField = snapshot.fields.find(function (field) { return field.key === 'nomineeRelationship'; });
  const sameName = !!(activeNameField && activeNameField.currentValue && epfNormalize_(activeNameField.currentValue) === epfNormalize_(name));
  const sameNominee = sameName && !!activeRelationshipField && (epfNormalize_(activeRelationshipField.currentValue) === epfNormalize_(relationship) || (epfIsSpouseRelationship_(activeRelationshipField.currentValue) && epfIsSpouseRelationship_(relationship)));
  const isRemarriage = ['divorced>married','widowed>married'].indexOf(transition) >= 0 && reason === 'Marital status change';
  const oldIsSpouse = snapshot.activeNomineeCount === 1 && epfIsSpouseRelationship_(activeRelationshipField && activeRelationshipField.currentValue);
  if (name && oldIsSpouse && !sameNominee && !isRemarriage && ['Nominee deceased','Legal separation / divorce'].indexOf(reason) < 0) throw new Error('A spouse nominee can be replaced only with a nominee-death record, legal separation/divorce evidence, or a remarriage request for Society review.');
  const firstNominationForStatusChange = maritalChanged && ((['single>married','divorced>married','widowed>married'].indexOf(transition) >= 0 && reason === 'Marital status change') || (transition === 'married>divorced' && reason === 'Legal separation / divorce') || (transition === 'married>widowed' && reason === 'Nominee deceased'));
  if (!snapshot.activeNomineeCount && reason !== 'Initial nomination' && !firstNominationForStatusChange) throw new Error('Select Initial nomination when no nominee is currently recorded, or choose the supported status-change reason and provide its required reference.');
  if (registeredMarital && maritalChanged && ['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(transition) < 0) throw new Error('The member marital-status change is not supported by the online nominee workflow.');
  if (maritalChanged && ['single>married','divorced>married','widowed>married'].indexOf(transition) >= 0 && reason !== 'Marital status change') throw new Error('For a Single-to-Married or remarriage change, select Marital status change and enter the spouse as nominee.');
  if (maritalChanged && transition === 'married>divorced' && reason !== 'Legal separation / divorce') throw new Error('For a Married-to-Divorced change, provide the legal separation or divorce order reference.');
  if (maritalChanged && transition === 'married>widowed' && reason !== 'Nominee deceased') throw new Error('For a Married-to-Widowed change, provide the spouse death date and certificate reference.');
  if (relationship) epfValidateNomineeRelationshipForMaritalStatus_(marital, relationship);
  if (name && relationship && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) epfValidateNomineeEmailAgainstMembers_(snapshot.memberId, name, relationship, email);
  const birth = dob && !isNaN(new Date(dob + 'T00:00:00').getTime()) ? new Date(dob + 'T00:00:00') : null;
  const age = birth ? epfAgeOnDate_(birth, new Date()) : null;
  const guardianName = String(finals.nomineeGuardianName || '').trim();
  const guardianRelationship = String(finals.nomineeGuardianRelationship || '').trim();
  if (age != null && age < 18 && guardianName && !guardianRelationship) throw new Error('Enter the guardian relationship or leave it blank for member follow-up.');
  if (age != null && age < 18 && guardianName && epfNormalize_(guardianName) === epfNormalize_(epfMemberFieldValue_(member, ['Full Name','Member Name','Name']))) throw new Error('Guardian details must be different from the member’s own details.');
  const share = finals.nomineeShare ? Number(finals.nomineeShare) : 100;
  if (finals.nomineeShare && (!(share > 0) || share > 100 || !isFinite(share))) throw new Error('Enter a nominee share percentage greater than zero and no more than 100, or clear it for member follow-up.');
  if (reason === 'Nominee deceased') {
    const death = String(submission.nomineeDeathDate || '');
    if (death && !isNaN(new Date(death + 'T00:00:00').getTime()) && new Date(death + 'T00:00:00').getTime() > Date.now()) throw new Error('The nominee’s date of death cannot be in the future.');
  }
  if (reason === 'Marital status change') {
    const from = String(submission.maritalStatusFrom || ''), to = String(submission.maritalStatusTo || '');
    if (from && to) {
      if (epfCanonicalMaritalStatus_(from) === epfCanonicalMaritalStatus_(to) || epfCanonicalMaritalStatus_(from) !== epfCanonicalMaritalStatus_(registeredMarital) || epfCanonicalMaritalStatus_(marital) !== epfCanonicalMaritalStatus_(to)) throw new Error('The marital-status change must show the current registered status and the new status.');
      if (['single>married','divorced>married','widowed>married'].indexOf(epfCanonicalMaritalStatus_(from) + '>' + epfCanonicalMaritalStatus_(to)) < 0) throw new Error('Use the supported marital-status-change path for this nominee request.');
    }
  }
  if (reason === 'Nominee attained majority' && age != null && age < 18) throw new Error('Nominee attained majority can be selected only when the nominee is at least 18 years old.');
  return followUpFields;
}

function epfMemberReviewEmailChangeLines_(snapshot, finals) {
  return snapshot.fields.filter(function (field) {
    const submitted = field.submittedValue || '';
    const finalValue = finals[field.key] || '';
    const current = field.currentValue || '';
    return submitted || (finalValue && epfMemberReviewNormalize_(finalValue, field.type) !== epfMemberReviewNormalize_(current, field.type));
  }).map(function (field) {
    const submitted = field.submittedValue || 'Not supplied';
    const finalValue = finals[field.key] || field.currentValue || 'Not recorded';
    const adminEdited = epfMemberReviewNormalize_(submitted === 'Not supplied' ? '' : submitted, field.type) !== epfMemberReviewNormalize_(finals[field.key] || '', field.type);
    const revision = Number(field.submittedRevision || 0);
    return field.label + ':\n  Member submission' + (revision ? ' (revision ' + revision + ')' : '') + ': ' + submitted + '\n  Final Society record: ' + finalValue + (adminEdited ? '\n  Updated by: Society administrator after verification' : '\n  Result: accepted as submitted / already matching');
  });
}

function epfMemberReviewApplyPartialNomineeCorrection_(memberId, activeNominee, finalValues, admin, followUpFields) {
  if (!activeNominee) return null;
  const fields = [
    ['nomineeName','Nominee Name','text'], ['nomineeGender','Gender','text'], ['nomineeDob','Date of Birth','date'],
    ['nomineeRelationship','Relationship','text'], ['nomineeMobile','Mobile Number','text'], ['nomineeEmail','Email ID','email'],
    ['nomineeAddress','Address','text'], ['nomineeGuardianName','Guardian Name','text'],
    ['nomineeGuardianRelationship','Guardian Relationship','text'], ['nomineeShare','Nominee Share Percentage','number']
  ];
  const updates = {};
  fields.forEach(function (item) {
    const key = item[0], column = item[1], value = String(finalValues[key] == null ? '' : finalValues[key]).trim();
    if (!value || followUpFields.some(function (label) { return label.indexOf(EPF_MEMBER_REVIEW_FIELDS_.find(function (field) { return field.key === key; }).label) === 0; })) return;
    let stored = value;
    if (item[2] === 'date') {
      stored = new Date(value + 'T00:00:00');
      if (isNaN(stored.getTime())) return;
    } else if (item[2] === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return;
    else if (item[2] === 'number') {
      stored = Number(value);
      if (!(stored > 0) || stored > 100 || !isFinite(stored)) return;
    }
    const type = item[2] === 'email' ? 'email' : (item[2] === 'number' ? 'number' : (item[2] === 'date' ? 'date' : 'text'));
    const current = epfMemberReviewString_(epfMemberFieldValue_(activeNominee, [column]), type);
    if (epfMemberReviewNormalize_(current, type) !== epfMemberReviewNormalize_(value, type)) updates[column] = stored;
  });
  if (!Object.keys(updates).length) return null;
  const table = epfEnsureColumns_(APP_CONFIG.SHEETS.NOMINEES, ['Member ID','Nominee ID','Nominee Name','Gender','Date of Birth','Relationship','Mobile Number','Email ID','Address','Nominee Share Percentage','Nominee Status','Guardian Name','Guardian Relationship','Nominee Verification Source','Remarks']);
  const nomineeId = String(epfReadCell_(activeNominee, 'Nominee ID') || '').trim();
  const row = table.records.find(function (item) {
    return Number(item._rowNumber) === Number(activeNominee._rowNumber) || (nomineeId && String(epfReadCell_(item, 'Nominee ID') || '').trim() === nomineeId && epfMemberIdMatches_(epfReadCell_(item, 'Member ID'), memberId));
  });
  if (!row) throw new Error('The active nominee record changed while this review was open. Refresh and review the current record.');
  const priorRemarks = String(epfReadCell_(row, 'Remarks') || '').trim();
  updates['Nominee Verification Source'] = 'SOCIETY_ADMIN_PARTIAL_VERIFIED';
  updates['Remarks'] = (priorRemarks ? priorRemarks + '\n' : '') + 'Verified nonblank corrections recorded by Society administrator ' + admin.userId + '. Other blank required fields remain for member follow-up; no existing values were cleared.';
  epfSetRecordFields_(table, row, updates);
  return {partial:true, updatedFields:Object.keys(updates).filter(function (key) { return ['Nominee Verification Source','Remarks'].indexOf(key) < 0; })};
}

function epfPreviewMemberDetailsAcceptance(adminToken, requestId, values) {
  try {
    const snapshot = epfMemberReviewRequest_(adminToken, requestId);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(snapshot.memberEmail)) throw new Error('The member has no valid registered email address. Verify the member email before accepting this request.');
    if (snapshot.activeNomineeCount > 1) throw new Error('More than one active nominee is recorded. Reconcile the nominee register before accepting changes.');
    const finals = epfMemberReviewBuildFinalValues_(snapshot, values);
    const followUpFields = epfMemberReviewValidateFinal_(snapshot, finals);
    const lines = epfMemberReviewEmailChangeLines_(snapshot, finals);
    const followUp = followUpFields.length
      ? '\n\nThe Society administrator has completed this review using available Society and department records. No repeat confirmation is requested now. These fields remain incomplete in the nominee record and were not written as blank values:\n• ' + followUpFields.join('\n• ') + '\n\nWhen these details are available, update only the listed fields through My Profile → Update My Details. This request has been processed; the Society will review any later correction separately.'
      : '\n\nThe Society administrator has completed this review using available Society and department records. No further confirmation or resubmission is required for this request.';
    const body = 'Dear ' + (snapshot.memberName || 'Member') + ',\n\nThe Society has reviewed and processed your member/nominee details request (' + snapshot.id + '). The final values recorded are shown below. Values submitted by you and verified administrator edits are identified separately.\n\n' + (lines.length ? lines.join('\n\n') : 'The existing Society-record values were reviewed and retained.') + followUp + '\n\nPlease retain this email for your records. If you notice an error, contact the Society office and quote request reference ' + snapshot.id + '.';
    const email = epfMemberReviewPreviewBody_(snapshot.memberEmail, 'Member and nominee details review completed – ' + snapshot.memberId, body);
    const previewToken = epfMemberReviewCachePreview_('ACCEPTANCE', snapshot.id, snapshot, {finalValues:finals, followUpFields:followUpFields, email:email});
    return {success:true, previewToken:previewToken, email:email, followUpFields:followUpFields, emailHtmlPreview:epfMemberReviewEmailHtmlPreview_(email)};
  } catch (error) { return {success:false, message:error.message || 'The acceptance email preview could not be prepared.'}; }
}

function epfMemberReviewApply_(snapshot, finalValues, admin, adminNote) {
  const requestTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, [
    'Request ID','Member ID','Request Type','Request Details','Request Status','Eligibility Status','Decision Date','Decision By','Remarks',
    'Request Revision','Submission History','Admin Final Values','Admin Change Audit','Member Follow-up Required Fields','Accepted Email Status','Accepted Email Sent At','Accepted Email Error'
  ]);
  const request = requestTable.records.find(function (row) { return String(epfReadCell_(row, 'Request ID')).trim() === snapshot.id; });
  if (!request || String(epfReadCell_(request, 'Request Status')).toUpperCase() !== 'PENDING') throw new Error('This request was already reviewed. Refresh the queue.');
  const member = epfGetMemberRecord_(snapshot.memberId);
  if (!member) throw new Error('The member record was not found.');
  let details = {};
  try { details = JSON.parse(String(epfReadCell_(request, 'Request Details') || '{}')); } catch (ignore) {}
  const submissions = epfMemberReviewMergeSubmissionHistory_(request, details);
  const memberSubmitted = submissions.memberDetails;
  const nomineeSubmitted = submissions.nominee;
  const followUpFields = epfMemberReviewValidateFinal_(snapshot, finalValues);
  const changes = {};
  EPF_MEMBER_REVIEW_FIELDS_.filter(function (field) { return field.group === 'Member'; }).forEach(function (field) {
    const value = finalValues[field.key];
    if (!value) return;
    let existingName = Object.keys(member).find(function (name) { return field.names.map(epfNormalize_).indexOf(epfNormalize_(name)) >= 0; });
    if (!existingName) existingName = field.names[0];
    if (field.key === 'basicSalary') {
      const amount = Number(String(value).replace(/,/g, '').replace(/^₹\s*/, ''));
      if (!(amount > 0) || !isFinite(amount)) throw new Error('Enter a valid monthly Basic Salary greater than zero.');
      changes[existingName] = amount;
    } else if (field.key === 'maritalStatus') {
      if (['single','married','divorced','widowed'].indexOf(epfNormalize_(value)) < 0) throw new Error('Choose a valid marital status.');
      changes[existingName] = value;
    } else if (field.key === 'residentialAddress') {
      if (value.length > 500) throw new Error('Residential address must be 500 characters or fewer.');
      changes[existingName] = value;
    } else if (field.key === 'epfoJoiningDate' || field.key === 'societyAdmissionDate' || field.key === 'retirementDate') {
      const date = new Date(value + 'T00:00:00');
      if (isNaN(date.getTime())) throw new Error('Enter valid dates for the member service and retirement details.');
      changes[existingName] = date;
    } else {
      changes[existingName] = value;
    }
  });
  const salaryFields = snapshot.fields.filter(function (field) { return ['basicSalary','payMatrixLevel','payMatrixCell'].indexOf(field.key) >= 0; });
  const salaryReviewRequired = salaryFields.some(function (field) {
    return !!String(field.submittedValue || '').trim() || epfMemberReviewNormalize_(finalValues[field.key] || '', field.type) !== epfMemberReviewNormalize_(field.currentValue || '', field.type);
  });
  if (salaryReviewRequired && (finalValues.payMatrixLevel || finalValues.payMatrixCell)) {
    if (!finalValues.payMatrixLevel || !finalValues.payMatrixCell) throw new Error('Complete both 7th CPC pay level and pay cell before accepting the salary information.');
    const matrixSalary = epfMemberDetailsBasicSalary_({payMatrixLevel:finalValues.payMatrixLevel,payMatrixCell:finalValues.payMatrixCell});
    const salaryName = Object.keys(member).find(function (name) { return EPF_MEMBER_REVIEW_FIELDS_[3].names.map(epfNormalize_).indexOf(epfNormalize_(name)) >= 0; }) || EPF_MEMBER_REVIEW_FIELDS_[3].names[0];
    changes[salaryName] = Number(matrixSalary);
    finalValues.basicSalary = String(matrixSalary);
  }
  let membersWriteTable = null;
  if (Object.keys(changes).length) {
    const currentTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
    const missing = Object.keys(changes).filter(function (field) { return epfColumn_(currentTable.headers, field) < 0; });
    membersWriteTable = missing.length ? epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, missing) : currentTable;
  }

  const nomineeFields = EPF_MEMBER_REVIEW_FIELDS_.filter(function (field) { return field.group === 'Nominee'; });
  const activeNominees = epfMemberNomineeRows_(snapshot.memberId, true);
  if (activeNominees.length > 1) throw new Error('More than one active nominee is recorded. Reconcile those rows before updating nominee details.');
  const active = activeNominees[0] || null;
  const nomineeCurrent = {};
  nomineeFields.forEach(function (field) { nomineeCurrent[field.key] = active ? epfMemberReviewString_(epfMemberFieldValue_(active, field.names), field.type) : ''; });
  const finalNomineeDob = finalValues.nomineeDob || nomineeCurrent.nomineeDob;
  const finalNomineeBirth = finalNomineeDob ? new Date(finalNomineeDob + 'T00:00:00') : null;
  const finalNomineeAge = finalNomineeBirth && !isNaN(finalNomineeBirth.getTime()) ? epfAgeOnDate_(finalNomineeBirth, new Date()) : null;
  const guardianRequired = finalNomineeAge != null && finalNomineeAge < 18;
  const nomineeChanged = nomineeFields.some(function (field) {
    if (!guardianRequired && ['nomineeGuardianName','nomineeGuardianRelationship'].indexOf(field.key) >= 0) return false;
    return epfMemberReviewNormalize_(finalValues[field.key] || '', field.type) !== epfMemberReviewNormalize_(nomineeCurrent[field.key] || '', field.type);
  });
  let nomineeResult = null;
  if (nomineeChanged) {
    const reasonOptions = ['Initial nomination','Marital status change','Nominee attained majority','Nominee deceased','Legal separation / divorce','Correction to Society record'];
    let reason = String(finalValues.nomineeUpdateReason || nomineeSubmitted.nomineeUpdateReason || '');
    if (reasonOptions.indexOf(reason) < 0 || (active && reason === 'Initial nomination')) reason = active ? 'Correction to Society record' : 'Initial nomination';
    if (followUpFields.length && active && reason === 'Correction to Society record') {
      nomineeResult = epfMemberReviewApplyPartialNomineeCorrection_(snapshot.memberId, active, finalValues, admin, followUpFields);
    } else if (!followUpFields.length) {
      const nomineeName = finalValues.nomineeName || nomineeCurrent.nomineeName;
      const nomineeRelationship = finalValues.nomineeRelationship || nomineeCurrent.nomineeRelationship;
      const nomineeMobile = finalValues.nomineeMobile || nomineeCurrent.nomineeMobile;
      const nomineeEmail = finalValues.nomineeEmail || nomineeCurrent.nomineeEmail;
      const finalMarital = finalValues.maritalStatus || String(epfReadCell_(member, 'Marital Status') || '');
      epfValidateNomineeRelationshipForMaritalStatus_(finalMarital, nomineeRelationship);
      nomineeResult = epfUpdateLoanNomineeFromApplication_(snapshot.memberId, {
        nomineeUpdateConfirmation:'true', nomineeTermsAccepted:String(nomineeSubmitted.nomineeTermsAccepted || '') === 'true' ? 'true' : 'false',
        officeRecordsVerified:'true', societyAdminVerified:'true',
        nomineeLegalBindingAccepted:String(nomineeSubmitted.nomineeLegalBindingAccepted || ''),
        nomineeName:nomineeName, nomineeDob:finalValues.nomineeDob || nomineeCurrent.nomineeDob,
        nomineeGender:finalValues.nomineeGender || nomineeCurrent.nomineeGender,
        nomineeRelationship:nomineeRelationship, nomineeMobile:nomineeMobile, nomineeEmail:nomineeEmail,
        nomineeAddress:finalValues.nomineeAddress || nomineeCurrent.nomineeAddress,
        nomineeSharePercentage:finalValues.nomineeShare || nomineeCurrent.nomineeShare,
        nomineeGuardianName:guardianRequired ? (finalValues.nomineeGuardianName || nomineeCurrent.nomineeGuardianName) : nomineeCurrent.nomineeGuardianName,
        nomineeGuardianRelationship:guardianRequired ? (finalValues.nomineeGuardianRelationship || nomineeCurrent.nomineeGuardianRelationship) : nomineeCurrent.nomineeGuardianRelationship,
        nomineeUpdateReason:reason, maritalStatusFrom:String(nomineeSubmitted.maritalStatusFrom || ''),
        maritalStatusTo:String(nomineeSubmitted.maritalStatusTo || ''), memberMaritalStatus:finalMarital,
        nomineeDeathDate:String(nomineeSubmitted.nomineeDeathDate || ''),
        nomineeDeathCertificateReference:String(nomineeSubmitted.nomineeDeathCertificateReference || ''),
        nomineeLegalReference:String(nomineeSubmitted.nomineeLegalReference || ''),
        officeRecordsVerifiedBy:admin.userId
      });
    }
  }
  if (membersWriteTable) epfSetRecordFields_(membersWriteTable, member, changes);

  const audit = EPF_MEMBER_REVIEW_FIELDS_.filter(function (field) {
    return guardianRequired || ['nomineeGuardianName','nomineeGuardianRelationship'].indexOf(field.key) < 0;
  }).map(function (field) {
    const submitted = field.group === 'Member' ? memberSubmitted[field.key] : nomineeSubmitted[field.key];
    const recorded = snapshot.fields.find(function (item) { return item.key === field.key; }) || {};
    const original = recorded.beforeValue == null ? recorded.currentValue || '' : recorded.beforeValue;
    const finalValue = finalValues[field.key] || recorded.currentValue || '';
    const changedByAdmin = epfMemberReviewNormalize_(submitted || '', field.type) !== epfMemberReviewNormalize_(finalValue || '', field.type);
    if (!submitted && !finalValue) return null;
    return {field:field.label, memberSubmitted:String(submitted || ''), before:original, final:String(finalValue || ''), updatedByAdministrator:changedByAdmin};
  }).filter(Boolean);
  const now = new Date();
  const priorRemarks = String(epfReadCell_(request, 'Remarks') || '').trim();
  const priorFlags = Array.isArray(details.validationWarnings) ? details.validationWarnings.slice() : [];
  epfSetRecordFields_(requestTable, request, {
    'Request Status':'APPROVED','Eligibility Status':followUpFields.length ? 'VERIFIED_WITH_MEMBER_FOLLOW_UP' : 'VERIFIED','Decision Date':now,'Decision By':admin.userId,
    'Remarks':'Accepted after administrator field-by-field verification.' + (adminNote ? ' ' + adminNote : ''),
    'Admin Final Values':JSON.stringify(finalValues),
    'Admin Change Audit':JSON.stringify({at:now,by:admin.userId,fields:audit, resolvedSubmissionWarnings:priorFlags, priorRemarks:priorRemarks, submissionRevisionCount:submissions.revisionCount, memberFollowUpRequiredFields:followUpFields, nomineeRegisterUpdated:!!nomineeResult}),
    'Member Follow-up Required Fields':followUpFields.join(', '),
    'Accepted Email Status':'PENDING','Accepted Email Error':''
  });
  return {request:request, requestTable:requestTable, finalValues:finalValues, nomineeResult:nomineeResult, followUpFields:followUpFields, audit:audit, details:details, admin:admin, member:member};
}

function epfCompleteMemberDetailsUpdate(adminToken, requestId, previewToken, remarks, officeRecordsVerified) {
  try {
    if (officeRecordsVerified !== true) throw new Error('Confirm that the member and nominee values were checked against Society and department office records.');
    const prepared = epfMemberReviewReadPreview_(adminToken, requestId, previewToken, 'ACCEPTANCE');
    const admin = epfRequireAdmin_(adminToken);
    const adminNote = epfLimit_(remarks, 1000, 'Review remarks');
    const requestWrite = epfMemberReviewApply_(prepared.snapshot, prepared.preview.finalValues, admin, adminNote);
    epfPuFinalDetails_(requestId, prepared.snapshot.memberId, admin.userId);
    try {
      epfSendSocietyEmail_({to:prepared.preview.email.to, subject:prepared.preview.email.subject, body:epfMemberReviewEmailBodyForSend_(prepared.preview.email.body)});
      epfSetRecordFields_(requestWrite.requestTable, requestWrite.request, {'Accepted Email Status':'SENT','Accepted Email Sent At':new Date(),'Accepted Email Error':''});
    } catch (emailError) {
      epfSetRecordFields_(requestWrite.requestTable, requestWrite.request, {'Accepted Email Status':'FAILED','Accepted Email Error':String(emailError.message || emailError).slice(0,1000)});
      CacheService.getScriptCache().remove(prepared.key);
      return {success:true, emailSent:false, followUpFields:requestWrite.followUpFields, nomineeRegisterUpdated:!!requestWrite.nomineeResult, message:'The administrator decision was recorded and the verified member values were saved, but the email could not be sent: ' + (emailError.message || 'email service error') + '. Contact the member with the request reference.'};
    }
    CacheService.getScriptCache().remove(prepared.key);
    const savedMessage = requestWrite.followUpFields.length
      ? 'The administrator decision was recorded and verified member values were saved. ' + (requestWrite.nomineeResult && requestWrite.nomineeResult.partial ? 'Verified nonblank corrections were saved in the existing nominee record; blank required fields were preserved for later member follow-up.' : 'The nominee record was left unchanged because required fields are missing.') + ' The exact follow-up columns were saved and included in the email.'
      : (requestWrite.nomineeResult ? 'The administrator decision and verified member/nominee values were saved.' : 'The administrator decision was recorded; verified member values were saved and any existing nominee record was retained.');
    return {success:true,emailSent:true,followUpFields:requestWrite.followUpFields,nomineeRegisterUpdated:!!requestWrite.nomineeResult,message:savedMessage + ' No repeat confirmation is required for the details already accepted.'};
  } catch (error) { return {success:false,message:error.message || 'The member detail request could not be accepted.'}; }
}
