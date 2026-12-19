// A nomination request retains every active nominee until an officer approves the full allocation.
function epfNominationRoster_(rows) {
  return rows.map(function (row) {
    const n = epfNomineeDisplay_(row);
    return {
      key: String(epfReadCell_(row, 'Nominee ID') || ('row-' + row._rowNumber)),
      name: String(n['Nominee Name']), relation: String(n.Relationship), gender: String(n.Gender),
      birth: epfDateInputValue_(n['Date of Birth']), email: String(n['Email ID']), phone: String(n['Mobile Number']),
      address: String(n.Address), guardian: String(n['Guardian Name']), guardianRelation: String(n['Guardian Relationship']),
      share: String(n['Nominee Share Percentage']), contact: String(epfReadCell_(row, 'Loan consent contact')).toUpperCase() === 'YES'
    };
  });
}

function epfNominationContact_(rows) {
  if (rows.length < 2) return rows[0] || null;
  const contacts = rows.filter(function (row) { return String(epfReadCell_(row, 'Loan consent contact')).toUpperCase() === 'YES'; });
  return contacts.length === 1 ? contacts[0] : null;
}

function epfNominationBasisPoints_(value) {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(String(value))) throw Error('Enter a positive percentage with up to two decimal places for each nominee.');
  const points = Math.round(Number(value) * 100);
  if (points < 1 || points > 10000) throw Error('Each nominee must have a share greater than zero and at most 100%.');
  return points;
}

function epfPrepareNomination_(memberId, input, activeRows) {
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw Error('Could not load your member record.');
  const status = epfCanonicalMaritalStatus_(epfReadCell_(member, 'Marital Status'));
  const registered = epfNominationRoster_(activeRows);
  if (epfHash_(JSON.stringify(registered)) !== input.snapshot) throw Error('The registered nominees have changed. Open the form again and review the current shares.');
  if (!Array.isArray(input.nominees) || !input.nominees.length) throw Error('Provide at least one nominee.');
  const reason = epfLimit_(epfRequired_(input.reason, 'Reason for nomination or share change'), 500, 'Reason');
  if (input.accepted !== true) throw Error('Accept the nominee terms before submitting.');
  const legalRequired = status === 'divorced' || status === 'widowed';
  if (legalRequired && input.legalAccepted !== true) throw Error('Confirm the legal and Society-record declaration.');
  const familyExceptionAccepted = input.familyExceptionAccepted === true;
  const existing = new Map(registered.map(function (n) { return [n.key, n]; }));
  if (existing.size !== registered.length) throw Error('The Society must reconcile duplicate Nominee IDs first.');
  const used = new Set(), persons = new Set(), emails = new Set();
  let total = 0, contacts = 0;
  const nominees = input.nominees.map(function (entry) {
    let n;
    const key = String(entry.key || '');
    if (key) {
      if (!existing.has(key) || used.has(key)) throw Error('A registered nominee does not match the current register.');
      used.add(key);
      n = Object.assign({}, existing.get(key));
    } else {
      n = { key: '' };
      ['name','gender','birth','relation','email','phone','address','guardian','guardianRelation'].forEach(function (field) {
        n[field] = epfLimit_(String(entry[field] || '').trim(), field === 'address' ? 500 : 150, field);
      });
      if (!n.name || !n.gender || !n.relation || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.email) || !intakeDigits_(n.phone)) throw Error('Complete the name, gender, relationship, mobile number and email for each new nominee.');
      const birth = new Date(n.birth + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(n.birth) || !Number.isFinite(+birth) || birth.toISOString().slice(0,10) !== n.birth || n.birth > Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd')) throw Error('Enter a valid date of birth for each new nominee.');
      epfValidateNomineeRelationshipForMaritalStatus_(status, n.relation);
      if (epfNomineeFamilyExceptionRequired_(status, n.relation) && !familyExceptionAccepted) throw Error('Confirm that the selected sibling, legal-heir, or other family nominee is supported by the relevant Society, department, or legal records.');
      epfValidateNomineeEmailAgainstMembers_(memberId, n.name, n.relation, n.email);
      if (epfAgeOnDate_(birth, new Date()) < 18 && (!n.guardian || !n.guardianRelation || epfNormalize_(n.guardian) === epfNormalize_(epfMemberFieldValue_(member, ['Full Name','Member Name','Name'])))) throw Error('For each minor, enter the guardian’s relationship and the name of a guardian other than the member.');
    }
    if (epfNomineeFamilyExceptionRequired_(status, n.relation) && !familyExceptionAccepted) throw Error('Confirm that the selected sibling, legal-heir, or other family nominee is supported by the relevant Society, department, or legal records.');
    const person = epfNormalize_(n.name) + '|' + n.birth;
    const email = n.email.trim().toLowerCase();
    if (persons.has(person) || (email && emails.has(email))) throw Error('A nominee or nominee email appears twice. Check the names and contact details.');
    persons.add(person); emails.add(email);
    const points = epfNominationBasisPoints_(entry.share);
    n.share = points / 100;
    n.contact = entry.contact === true;
    total += points;
    if (n.contact) contacts++;
    return n;
  });
  if (used.size !== existing.size) throw Error('Keep every registered nominee in the allocation. Use the separate review process for a replacement.');
  nominees.forEach(function (n) {
    epfValidateNomineeRelationshipForMaritalStatus_(status, n.relation);
    if (epfNomineeFamilyExceptionRequired_(status, n.relation) && !familyExceptionAccepted) throw Error('Confirm that the selected sibling, legal-heir, or other family nominee is supported by the relevant Society, department, or legal records.');
  });
  if (status === 'married' && (nominees.length !== 1 || !epfIsSpouseRelationship_(nominees[0].relation))) throw Error('A married member must keep one spouse nominee with 100% allocation.');
  if (nominees.filter(function(n){return epfIsSpouseRelationship_(n.relation);}).length > 1) throw Error('An additional nominee cannot be entered as a second spouse.');
  if (total !== 10000) throw Error(nominees.length === 1 ? 'A sole nominee must receive 100%.' : 'The shares of all nominees must total exactly 100%.');
  if (contacts !== 1) throw Error('Select one nominee as the contact for loan consent.');
  return {snapshot:input.snapshot, reason:reason, accepted:true, legalAccepted:legalRequired, familyExceptionAccepted:familyExceptionAccepted, nominees:nominees};
}

function epfSubmitNominationAllocation_(member, input) {
  const memberId = member.memberId;
  const request = intakeLock_(function () {
    const allocation = epfPrepareNomination_(memberId, input, epfMemberNomineeRows_(memberId, true));
    const table = epfAssertColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request ID','Member ID','Request Type','Request Date','Request Details','Request Status']);
    const details = JSON.stringify(allocation);
    if (details.length > 49000) throw Error('This nomination exceeds the size of a single Society request. Contact the Society office.');
    const pending = table.records.find(function (r) { return epfMemberIdMatches_(r['Member ID'], memberId) && r['Request Type'] === 'NOMINEE_ALLOCATION' && r['Request Status'] === 'PENDING'; });
    if (pending) {
      if (pending['Request Details'] === details) return {success:true, recordId:pending['Request ID'], message:'This nomination request is already pending Society review.'};
      throw Error('A previous allocation is pending. Ask the Society to review that request first.');
    }
    const id = epfNewId_('MR');
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, {'Request ID':id,'Member ID':memberId,'Request Date':new Date(),'Request Type':'NOMINEE_ALLOCATION','Request Details':details,'Eligibility Status':'PENDING_REVIEW','Request Status':'PENDING','Remarks':'Nomination and percentage allocation submitted for verification.'});
    return {success:true, recordId:id, message:'Nomination submitted for Society review. Reference: ' + id};
  });
  return epfAdmin1AlertAfterSuccess_(request, {category:'Nominee allocation', memberId:memberId, submitted:{reason:input.reason}, queue:'Requests & Grievances'});
}

function epfReviewNominationAllocation(token, requestId, decision, remarks, verified) {
  try {
    const admin = epfRequireAdmin_(token);
    if (!['APPROVE','REJECT','REQUEST_EDIT'].includes(decision)) throw Error('Choose approve, request edit, or reject.');
    if (decision === 'APPROVE' && verified !== true) throw Error('Verify the nominees, percentages and supporting Society records before approval.');
    const note = epfLimit_(String(remarks || '').trim(), 1000, 'Remarks');
    if ((decision === 'REJECT' || decision === 'REQUEST_EDIT') && !note) throw Error(decision === 'REQUEST_EDIT' ? 'Enter the correction instructions for the member.' : 'Enter the reason for rejection.');
    return intakeLock_(function () {
      const requests = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS, ['Request Status','Eligibility Status','Decision Date','Decision By','Remarks']);
      const request = requests.records.find(function (r) { return r['Request ID'] === requestId && r['Request Type'] === 'NOMINEE_ALLOCATION'; });
      if (!request || request['Request Status'] !== 'PENDING') throw Error('This request is no longer pending. Refresh the list.');
      const changes = [];
      function cell(value) {
        return {userEnteredValue:typeof value === 'number' ? {numberValue:value} : {stringValue:String(value)}};
      }
      function update(table, row, fields) {
        Object.keys(fields).forEach(function (name) {
          const col = epfColumn_(table.headers, name);
          if (col < 0) throw Error('Missing worksheet column: ' + name);
          changes.push({updateCells:{start:{sheetId:table.sheet.getSheetId(),rowIndex:row-1,columnIndex:col},rows:[{values:[cell(fields[name])]}],fields:'userEnteredValue'}});
        });
      }
      const now = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss');
      const memberId = request['Member ID'];
      if (decision === 'APPROVE') {
        const active = epfMemberNomineeRows_(memberId, true);
        const allocation = epfPrepareNomination_(memberId, JSON.parse(request['Request Details']), active);
        const roster = epfNominationRoster_(active);
        const rows = new Map(roster.map(function(n,i){return [n.key,active[i]._rowNumber];}));
        const columns = ['Member ID','Nominee ID','Nominee Name','Gender','Date of Birth','Relationship','Email ID','Mobile Number','Address','Guardian Name','Guardian Relationship','Nominee Status','Nominee Start Date','Nominee Share Percentage','Loan consent contact','Nominee Terms Accepted','Nomination Accepted Date','Allocation Request ID'];
        const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.NOMINEES, columns);
        SpreadsheetApp.flush();
        const additions = [];
        allocation.nominees.forEach(function (n) {
          const values = {'Nominee Share Percentage':n.share,'Loan consent contact':n.contact?'YES':'NO','Allocation Request ID':requestId,'Nominee Terms Accepted':'TRUE','Nomination Accepted Date':now};
          if (n.key) { update(table, rows.get(n.key), values); return; }
          Object.assign(values, {'Member ID':memberId,'Nominee ID':epfNewId_('NOM'),'Nominee Name':n.name,'Gender':n.gender,'Date of Birth':n.birth,'Relationship':n.relation,'Email ID':n.email,'Mobile Number':n.phone,'Address':n.address,'Guardian Name':n.guardian,'Guardian Relationship':n.guardianRelation,'Nominee Status':'ACTIVE','Nominee Start Date':now});
          additions.push({values:table.headers.map(function (h) { return h in values ? cell(values[h]) : {}; })});
        });
        if (additions.length) changes.push({appendCells:{sheetId:table.sheet.getSheetId(),rows:additions,fields:'userEnteredValue'}});
      }
      update(requests, request._rowNumber, {'Request Status':decision==='APPROVE'?'APPROVED':(decision==='REQUEST_EDIT'?'CORRECTION_REQUESTED':'REJECTED'),'Eligibility Status':decision==='APPROVE'?'VERIFIED':(decision==='REQUEST_EDIT'?'CORRECTION_REQUIRED':'REJECTED'),'Decision Date':now,'Decision By':admin.userId,'Remarks':note || 'Nominee allocation verified against Society records.'});
      // Commit the allocation and its review status together, including on retries.
      Sheets.Spreadsheets.batchUpdate({requests:changes}, requests.sheet.getParent().getId());
      return {success:true, message:decision==='APPROVE'?'The verified nominee shares are now recorded.':(decision==='REQUEST_EDIT'?'Correction instructions were recorded for the member.':'Nomination request rejected with remarks.')};
    });
  } catch (error) { return {success:false, message:error.message}; }
}
