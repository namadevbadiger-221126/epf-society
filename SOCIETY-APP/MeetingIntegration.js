/* Society meetings, notices, resolutions, voting and rules library. */
const EPF_MEETING_SHEETS_ = {
  MEETINGS: 'Society Meetings',
  COMMUNICATIONS: 'Meeting Communications',
  RESOLUTIONS: 'Meeting Resolutions',
  VOTES: 'Meeting Votes',
  RULES: 'Society Rules Library',
  ACKNOWLEDGEMENTS: 'Rules Read Acknowledgements'
};
const EPF_MEETING_SCOPE_ALL_ = 'ALL_ACTIVE_MEMBERS';
const EPF_MEETING_SCOPE_BOARD_ = 'BOARD_COMMITTEE';
const EPF_MEETING_SCOPE_SELECTED_ = 'SELECTED_MEMBERS';

function epfMeetingEnsureSheet_(name, headers) {
  const ss = epfMeetingSpreadsheet_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0B3B70').setFontColor('#FFFFFF').setWrap(true);
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  } else {
    epfEnsureColumns_(name, headers);
  }
  return sheet;
}

function epfMeetingEnsureSheets_() {
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.MEETINGS, ['Meeting ID','Meeting Type','Title','Meeting Date','Meeting Time','Venue / Online Link','Notice / Invitation','Agenda','Recipient Scope','Selected Member IDs','Notice Status','Notice Sent At','Notice Sent By','Minutes','Minutes Recorded By','Meeting Status','Created By','Created At','Updated At']);
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.COMMUNICATIONS, ['Communication ID','Meeting ID','Member ID','Email','Communication Type','Delivery Status','Sent At','Error']);
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.RESOLUTIONS, ['Resolution ID','Meeting ID','Title','Question','Options JSON','Voting Opens At','Voting Closes At','Audience Scope','Status','Created By','Created At','Closed At','Status Updated By','Status Updated At']);
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.VOTES, ['Vote ID','Resolution ID','Member ID','Registered Email','Selected Option','Voted At']);
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.RULES, ['Rule ID','Title','Category','Document URL','Audience Scope','Selected Member IDs','Required Reading','Status','Published At','Published By','Created At']);
  epfMeetingEnsureSheet_(EPF_MEETING_SHEETS_.ACKNOWLEDGEMENTS, ['Acknowledgement ID','Rule ID','Member ID','Registered Email','Read At']);
}

function epfMeetingSheetRows_(name) {
  return epfReadTable_(name, true).records;
}

function epfMeetingDateText_(value, pattern) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? String(value) : Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', pattern || 'dd MMM yyyy');
}

function epfMeetingStatus_(row, field) {
  return String(epfReadCell_(row, field) || '').trim().toUpperCase();
}

function epfMeetingMemberRecord_(memberId) {
  return epfGetMemberRecord_(memberId);
}

function epfMeetingIsActiveMember_(record) {
  return !!record && epfNormalize_(epfReadCell_(record, 'Membership Status')) === 'active';
}

function epfMeetingMemberEmail_(record) {
  return String(record && (epfReadCell_(record, 'Email ID') || epfReadCell_(record, 'Email')) || '').trim();
}

function epfMeetingIsBoardMember_(record) {
  const possibleFields = ['Society Role','Board Position','Committee Role','Office Bearer','Society Position','Board / Committee','Board Member','Committee Member'];
  return possibleFields.some(function (field) {
    const value = epfNormalize_(epfReadCell_(record, field));
    if (!value || value === 'no' || value === 'false' || value === 'none') return false;
    return value === 'yes' || value === 'true' || /board|committee|director|president|secretary|treasurer|officebearer|chairperson|vicepresident/.test(value);
  });
}

function epfMeetingScopeAllows_(scope, selectedIds, member) {
  const memberId = String(epfReadCell_(member, 'Member ID') || '').trim().toUpperCase();
  if (!epfMeetingIsActiveMember_(member)) return false;
  if (scope === EPF_MEETING_SCOPE_ALL_) return true;
  if (scope === EPF_MEETING_SCOPE_BOARD_) return epfMeetingIsBoardMember_(member);
  if (scope === EPF_MEETING_SCOPE_SELECTED_) return (selectedIds || []).indexOf(memberId) >= 0;
  return false;
}

function epfMeetingSelectedIds_(value) {
  return Array.from(new Set(String(value || '').split(/[\s,;]+/).map(function (item) { return item.trim().toUpperCase(); }).filter(Boolean)));
}

function epfMeetingRecipients_(scope, selectedValue) {
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const selected = epfMeetingSelectedIds_(selectedValue);
  if (scope === EPF_MEETING_SCOPE_SELECTED_ && !selected.length) throw new Error('Enter at least one Member ID for selected recipients.');
  const rows = members.filter(function (record) { return epfMeetingScopeAllows_(scope, selected, record); }).map(function (record) {
    return { memberId:String(epfReadCell_(record, 'Member ID') || '').trim(), name:String(epfReadCell_(record, 'Full Name') || 'Member').trim(), email:epfMeetingMemberEmail_(record) };
  }).filter(function (item) { return item.memberId && item.email.indexOf('@') > 0; });
  if (!rows.length) throw new Error('No active members with registered email addresses match this audience. Check the Members register or choose selected Member IDs.');
  return rows;
}

function epfMeetingAudienceForMember_(scope, selectedValue, memberId) {
  const member = epfMeetingMemberRecord_(memberId);
  return epfMeetingScopeAllows_(scope, epfMeetingSelectedIds_(selectedValue), member);
}

function epfMeetingFormat_(row) {
  return {
    meetingId:String(epfReadCell_(row, 'Meeting ID') || ''),
    meetingType:String(epfReadCell_(row, 'Meeting Type') || ''),
    title:String(epfReadCell_(row, 'Title') || ''),
    meetingDate:epfMeetingDateText_(epfReadCell_(row, 'Meeting Date'), 'yyyy-MM-dd'),
    meetingDateDisplay:epfMeetingDateText_(epfReadCell_(row, 'Meeting Date')),
    meetingTime:String(epfReadCell_(row, 'Meeting Time') || ''),
    venue:String(epfReadCell_(row, 'Venue / Online Link') || ''),
    notice:String(epfReadCell_(row, 'Notice / Invitation') || ''),
    agenda:String(epfReadCell_(row, 'Agenda') || ''),
    recipientScope:String(epfReadCell_(row, 'Recipient Scope') || ''),
    selectedMemberIds:String(epfReadCell_(row, 'Selected Member IDs') || ''),
    noticeStatus:String(epfReadCell_(row, 'Notice Status') || ''),
    minutes:String(epfReadCell_(row, 'Minutes') || ''),
    status:String(epfReadCell_(row, 'Meeting Status') || '')
  };
}

function epfGetSocietyMeetings(token, role) {
  try {
    epfMeetingEnsureSheets_();
    const isAdmin = String(role || '').toUpperCase() === 'ADMIN';
    let memberId = '';
    if (isAdmin) epfRequireAdmin_(token);
    else memberId = epfRequireMember_(token).memberId;
    epfMeetingCloseExpiredVotes_();
    const meetings = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).filter(function (row) {
      if (isAdmin) return true;
      return epfMeetingStatus_(row, 'Notice Status') !== 'DRAFT' && epfMeetingAudienceForMember_(epfReadCell_(row, 'Recipient Scope'), epfReadCell_(row, 'Selected Member IDs'), memberId);
    }).map(epfMeetingFormat_).sort(function (a, b) { return String(a.meetingDate).localeCompare(String(b.meetingDate)); });
    const allResolutions = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.RESOLUTIONS);
    const votes = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.VOTES);
    const resolutions = allResolutions.filter(function (row) {
      if (isAdmin) return true;
      const status = epfMeetingStatus_(row, 'Status');
      if (['OPEN','CLOSED','PUBLISHED'].indexOf(status) < 0) return false;
      const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (item) { return String(epfReadCell_(item, 'Meeting ID')) === String(epfReadCell_(row, 'Meeting ID')); });
      return !!meeting && epfMeetingAudienceForMember_(epfReadCell_(row, 'Audience Scope'), epfReadCell_(meeting, 'Selected Member IDs'), memberId);
    }).map(function (row) {
      const resolutionId = String(epfReadCell_(row, 'Resolution ID'));
      const options = JSON.parse(String(epfReadCell_(row, 'Options JSON') || '[]'));
      const status = epfMeetingStatus_(row, 'Status');
      const voted = isAdmin ? false : votes.some(function (vote) { return String(epfReadCell_(vote, 'Resolution ID')) === resolutionId && String(epfReadCell_(vote, 'Member ID')) === memberId; });
      const resultVisible = isAdmin || status === 'PUBLISHED';
      const counts = {};
      if (resultVisible) {
        options.forEach(function (option) { counts[option] = 0; });
        votes.forEach(function (vote) { if (String(epfReadCell_(vote, 'Resolution ID')) === resolutionId && Object.prototype.hasOwnProperty.call(counts, String(epfReadCell_(vote, 'Selected Option')))) counts[String(epfReadCell_(vote, 'Selected Option'))]++; });
      }
      const opensAt = new Date(epfReadCell_(row, 'Voting Opens At')), closesAt = new Date(epfReadCell_(row, 'Voting Closes At'));
      return { resolutionId:resolutionId, meetingId:String(epfReadCell_(row, 'Meeting ID')), title:String(epfReadCell_(row, 'Title') || ''), question:String(epfReadCell_(row, 'Question') || ''), options:options, opensAt:epfMeetingDateText_(epfReadCell_(row, 'Voting Opens At'), 'dd MMM yyyy HH:mm'), closesAt:epfMeetingDateText_(epfReadCell_(row, 'Voting Closes At'), 'dd MMM yyyy HH:mm'), status:status, voted:voted, canVote:!isAdmin && status === 'OPEN' && Date.now() >= opensAt.getTime() && Date.now() <= closesAt.getTime() && !voted, counts:resultVisible ? counts : null, totalVotes:resultVisible ? votes.filter(function (vote) { return String(epfReadCell_(vote, 'Resolution ID')) === resolutionId; }).length : null };
    });
    const allAcknowledgements = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.ACKNOWLEDGEMENTS);
    const acknowledgements = isAdmin ? [] : allAcknowledgements.filter(function (row) { return String(epfReadCell_(row, 'Member ID')) === memberId; });
    const rules = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.RULES).filter(function (row) {
      return epfMeetingStatus_(row, 'Status') === 'PUBLISHED' && (isAdmin || epfMeetingAudienceForMember_(epfReadCell_(row, 'Audience Scope'), epfReadCell_(row, 'Selected Member IDs'), memberId));
    }).map(function (row) {
      const id = String(epfReadCell_(row, 'Rule ID'));
      return { ruleId:id, title:String(epfReadCell_(row, 'Title') || ''), category:String(epfReadCell_(row, 'Category') || ''), url:String(epfReadCell_(row, 'Document URL') || ''), audienceScope:String(epfReadCell_(row, 'Audience Scope') || ''), requiredReading:epfNormalize_(epfReadCell_(row, 'Required Reading')) === 'yes', acknowledged:acknowledgements.some(function (ack) { return String(epfReadCell_(ack, 'Rule ID')) === id; }), acknowledgementCount:allAcknowledgements.filter(function (ack) { return String(epfReadCell_(ack, 'Rule ID')) === id; }).length };
    });
    return { success:true, meetings:meetings, resolutions:resolutions, rules:rules };
  } catch (error) { return { success:false, message:error.message || 'Society meeting information could not be loaded.' }; }
}

function epfMeetingCloseExpiredVotes_() {
  const table = epfReadTable_(EPF_MEETING_SHEETS_.RESOLUTIONS, true), now = Date.now();
  table.records.forEach(function (row) {
    if (epfMeetingStatus_(row, 'Status') !== 'OPEN') return;
    const closesAt = new Date(epfReadCell_(row, 'Voting Closes At'));
    if (!isNaN(closesAt.getTime()) && closesAt.getTime() < now) epfSetRecordFields_(table, row, { 'Status':'CLOSED', 'Closed At':closesAt, 'Status Updated At':new Date() });
  });
}

function epfCreateSocietyMeeting(token, data) {
  const admin = epfRequireAdmin_(token);
  epfMeetingEnsureSheets_();
  const input = data || {};
  const types = ['Board Meeting','Monthly Board of Directors Meeting','Monthly Meeting','Loan Sanction Committee Meeting','Annual General Body Meeting (AGM)','Special General Body Meeting (SGM)','Daily Society Affairs / Notice'];
  const type = epfRequired_(input.meetingType, 'Meeting type');
  if (types.indexOf(type) < 0) throw new Error('Choose a valid meeting or notice type.');
  const title = epfLimit_(epfRequired_(input.title, 'Title'), 180, 'Title');
  const dateText = epfRequired_(input.meetingDate, 'Meeting / effective date');
  const date = new Date(dateText + 'T00:00:00');
  if (isNaN(date.getTime())) throw new Error('Enter a valid meeting or effective date.');
  const time = String(input.meetingTime || '').trim();
  const scope = String(input.recipientScope || '').trim();
  if ([EPF_MEETING_SCOPE_ALL_,EPF_MEETING_SCOPE_BOARD_,EPF_MEETING_SCOPE_SELECTED_].indexOf(scope) < 0) throw new Error('Choose the recipient group.');
  const selected = String(input.selectedMemberIds || '').trim();
  epfMeetingRecipients_(scope, selected);
  const venue = epfLimit_(String(input.venue || '').trim(), 500, 'Venue or link');
  const notice = epfLimit_(epfRequired_(input.notice, 'Notice / invitation text'), 5000, 'Notice');
  const agenda = epfLimit_(String(input.agenda || '').trim(), 5000, 'Agenda');
  const id = epfNewId_('MTG');
  epfAppendRecord_(EPF_MEETING_SHEETS_.MEETINGS, { 'Meeting ID':id, 'Meeting Type':type, 'Title':title, 'Meeting Date':date, 'Meeting Time':time, 'Venue / Online Link':venue, 'Notice / Invitation':notice, 'Agenda':agenda, 'Recipient Scope':scope, 'Selected Member IDs':selected, 'Notice Status':'DRAFT', 'Meeting Status':'SCHEDULED', 'Created By':admin.userId, 'Created At':new Date(), 'Updated At':new Date() });
  return { success:true, meetingId:id, message:'Meeting notice saved as a draft. Review the details, then choose Send notice to email the registered recipients.' };
}

function epfMeetingEmailBody_(meeting, recipient) {
  return 'THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED\nNavanagar, Hubballi – 580025\n\n' + meeting.meetingType.toUpperCase() + '\n' + meeting.title + '\n\nDear ' + recipient.name + ',\n\n' + meeting.notice + '\n\nDate: ' + meeting.meetingDateDisplay + (meeting.meetingTime ? '\nTime: ' + meeting.meetingTime : '') + (meeting.venue ? '\nVenue / meeting link: ' + meeting.venue : '') + (meeting.agenda ? '\n\nAGENDA\n' + meeting.agenda : '') + '\n\nPlease review the applicable Society Act, registered Bye-laws, Rules and the notice issued by the Society. Where voting is enabled, sign in to the Member Portal using the email address registered with the Society and open Meetings & Society Rules.\n\nThis notice is issued by the Society for the recipient group shown in the portal. Please contact the Society office for clarification.\n\nYours faithfully,\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nAuthorised Signatory';
}

function epfSendSocietyMeetingNotice(token, meetingId) {
  const admin = epfRequireAdmin_(token), lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    epfMeetingEnsureSheets_();
    const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === String(meetingId); });
    if (!meeting) throw new Error('Meeting or notice was not found.');
    if (['CANCELLED','COMPLETED'].indexOf(epfMeetingStatus_(meeting, 'Meeting Status')) >= 0) throw new Error('A completed or cancelled meeting cannot be sent as a new notice.');
    const formatted = epfMeetingFormat_(meeting);
    const recipients = epfMeetingRecipients_(formatted.recipientScope, formatted.selectedMemberIds);
    const log = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.COMMUNICATIONS);
    const remainingQuota = MailApp.getRemainingDailyQuota();
    const pending = recipients.filter(function (recipient) {
      return !log.some(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === formatted.meetingId && String(epfReadCell_(row, 'Member ID')) === recipient.memberId && epfMeetingStatus_(row, 'Delivery Status') === 'SENT'; });
    });
    if (!pending.length) {
      epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.MEETINGS, true), meeting, { 'Notice Status':'SENT', 'Updated At':new Date() });
      return { success:true, message:'All current recipients already have a recorded sent notice.' };
    }
    if (remainingQuota < pending.length) throw new Error('Today’s email quota is too low for all remaining recipients (' + pending.length + ' required, ' + remainingQuota + ' available). Nothing was sent. Ask the administrator to retry after quota resets or use a smaller selected audience.');
    let sent = 0, failed = 0;
    pending.forEach(function (recipient) {
      const record = { 'Communication ID':epfNewId_('MAIL'), 'Meeting ID':formatted.meetingId, 'Member ID':recipient.memberId, 'Email':recipient.email, 'Communication Type':'MEETING_NOTICE', 'Delivery Status':'SENDING', 'Sent At':'', 'Error':'' };
      const appended = epfAppendRecordUnlocked_(EPF_MEETING_SHEETS_.COMMUNICATIONS, record);
      try {
        epfSendSocietyEmail_({ now:true, to:recipient.email, subject:'Society notice: ' + formatted.title, body:epfMeetingEmailBody_(formatted, recipient), name:'The Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
        epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'SENT', 'Sent At':new Date(), 'Error':'' });
        sent++;
      } catch (error) {
        epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'FAILED', 'Error':String(error.message || error).slice(0,500) });
        failed++;
      }
    });
    const status = failed ? (sent ? 'PARTIAL' : 'FAILED') : 'SENT';
    epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.MEETINGS, true), meeting, { 'Notice Status':status, 'Notice Sent At':sent ? new Date() : '', 'Notice Sent By':admin.userId, 'Updated At':new Date() });
    return { success:sent > 0, message:sent + ' notice email(s) sent; ' + failed + ' failed. ' + (failed ? 'Retrying will skip recipients already recorded as sent.' : 'The notice is recorded as sent.') };
  } finally { lock.releaseLock(); }
}

function epfSaveSocietyMeetingMinutes(token, meetingId, minutes, status) {
  const admin = epfRequireAdmin_(token);
  epfMeetingEnsureSheets_();
  const meetingTable = epfReadTable_(EPF_MEETING_SHEETS_.MEETINGS, true);
  const row = meetingTable.records.find(function (item) { return String(epfReadCell_(item, 'Meeting ID')) === String(meetingId); });
  if (!row) throw new Error('Meeting was not found.');
  const text = epfLimit_(String(minutes || '').trim(), 10000, 'Minutes');
  if (!text) throw new Error('Enter the approved meeting minutes before saving.');
  const nextStatus = status === 'COMPLETED' ? 'COMPLETED' : String(epfReadCell_(row, 'Meeting Status') || 'SCHEDULED');
  epfSetRecordFields_(meetingTable, row, { 'Minutes':text, 'Meeting Status':nextStatus, 'Updated At':new Date(), 'Minutes Recorded By':admin.userId });
  return { success:true, message:'Meeting minutes saved in the Society Meetings register.' };
}

function epfCreateSocietyResolution(token, data) {
  const admin = epfRequireAdmin_(token); epfMeetingEnsureSheets_();
  const input = data || {}, meetingId = epfRequired_(input.meetingId, 'Meeting ID');
  const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId; });
  if (!meeting || epfMeetingStatus_(meeting, 'Notice Status') === 'DRAFT') throw new Error('Save and send the meeting notice before adding its resolution for member voting.');
  const title = epfLimit_(epfRequired_(input.title, 'Resolution title'), 180, 'Resolution title');
  const question = epfLimit_(epfRequired_(input.question, 'Resolution question'), 1000, 'Resolution question');
  const options = String(input.options || '').split(/[\n;|]+/).map(function (item) { return item.trim(); }).filter(Boolean);
  if (options.length < 2 || options.length > 6 || new Set(options.map(epfNormalize_)).size !== options.length) throw new Error('Provide 2 to 6 distinct voting options, one per line.');
  const opensAt = new Date(input.opensAt), closesAt = new Date(input.closesAt);
  if (isNaN(opensAt.getTime()) || isNaN(closesAt.getTime()) || closesAt.getTime() <= opensAt.getTime()) throw new Error('Enter valid voting open and close times; closing must be after opening.');
  const id = epfNewId_('RES');
  epfAppendRecord_(EPF_MEETING_SHEETS_.RESOLUTIONS, { 'Resolution ID':id, 'Meeting ID':meetingId, 'Title':title, 'Question':question, 'Options JSON':JSON.stringify(options), 'Voting Opens At':opensAt, 'Voting Closes At':closesAt, 'Audience Scope':epfReadCell_(meeting, 'Recipient Scope'), 'Status':'DRAFT', 'Created By':admin.userId, 'Created At':new Date() });
  return { success:true, resolutionId:id, message:'Resolution saved as draft. Open voting when the meeting is ready.' };
}

function epfSetSocietyResolutionStatus(token, resolutionId, status) {
  const admin = epfRequireAdmin_(token); epfMeetingEnsureSheets_();
  const table = epfReadTable_(EPF_MEETING_SHEETS_.RESOLUTIONS, true);
  const row = table.records.find(function (item) { return String(epfReadCell_(item, 'Resolution ID')) === String(resolutionId); });
  if (!row) throw new Error('Resolution was not found.');
  const current = epfMeetingStatus_(row, 'Status'), next = String(status || '').trim().toUpperCase();
  if (next === 'OPEN') {
    if (current !== 'DRAFT') throw new Error('Only a draft resolution can be opened for voting.');
    const closesAt = new Date(epfReadCell_(row, 'Voting Closes At'));
    if (isNaN(closesAt.getTime()) || closesAt.getTime() <= Date.now()) throw new Error('Voting close time must be in the future.');
  } else if (next === 'CLOSED') {
    if (current !== 'OPEN') throw new Error('Only open voting can be closed.');
  } else if (next === 'PUBLISHED') {
    if (current !== 'CLOSED') throw new Error('Close voting before publishing results.');
  } else throw new Error('Choose Open, Close, or Publish Results.');
  epfSetRecordFields_(table, row, { 'Status':next, 'Closed At':next === 'CLOSED' ? new Date() : epfReadCell_(row, 'Closed At'), 'Status Updated By':admin.userId, 'Status Updated At':new Date() });
  let emailNotice = '';
  if (next === 'OPEN' || next === 'PUBLISHED') {
    try { const delivery = epfNotifySocietyResolutionRecipients_(row, next === 'OPEN' ? 'RESOLUTION_VOTE' : 'RESOLUTION_RESULTS'); emailNotice = ' Email notice: ' + delivery.sent + ' sent, ' + delivery.failed + ' failed.'; }
    catch (error) { emailNotice = ' The portal status was updated, but email notice failed: ' + (error.message || error); }
  }
  return { success:true, message:(next === 'OPEN' ? 'Voting is open to the meeting’s registered recipients.' : next === 'CLOSED' ? 'Voting is closed. The administrator can review results.' : 'Resolution results are published to eligible members.') + emailNotice };
}

function epfNotifySocietyResolutionRecipients_(resolution, communicationType) {
  const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (item) { return String(epfReadCell_(item, 'Meeting ID')) === String(epfReadCell_(resolution, 'Meeting ID')); });
  if (!meeting) throw new Error('The resolution’s meeting was not found.');
  const recipients = epfMeetingRecipients_(epfReadCell_(resolution, 'Audience Scope'), epfReadCell_(meeting, 'Selected Member IDs'));
  const log = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.COMMUNICATIONS);
  const resolutionId = String(epfReadCell_(resolution, 'Resolution ID'));
  const pending = recipients.filter(function (recipient) {
    return !log.some(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === resolutionId && String(epfReadCell_(row, 'Member ID')) === recipient.memberId && String(epfReadCell_(row, 'Communication Type')) === communicationType && epfMeetingStatus_(row, 'Delivery Status') === 'SENT'; });
  });
  if (MailApp.getRemainingDailyQuota() < pending.length) throw new Error('The remaining daily email quota is too low for all resolution recipients.');
  const url = ScriptApp.getService().getUrl();
  if (!url) throw new Error('The deployed portal URL is not available.');
  const options = JSON.parse(String(epfReadCell_(resolution, 'Options JSON') || '[]'));
  const opening = epfMeetingDateText_(epfReadCell_(resolution, 'Voting Opens At'), 'dd MMM yyyy HH:mm');
  const closing = epfMeetingDateText_(epfReadCell_(resolution, 'Voting Closes At'), 'dd MMM yyyy HH:mm');
  let sent = 0, failed = 0;
  pending.forEach(function (recipient) {
    const entry = { 'Communication ID':epfNewId_('MAIL'), 'Meeting ID':resolutionId, 'Member ID':recipient.memberId, 'Email':recipient.email, 'Communication Type':communicationType, 'Delivery Status':'SENDING', 'Sent At':'', 'Error':'' };
    const appended = epfAppendRecord_(EPF_MEETING_SHEETS_.COMMUNICATIONS, entry);
    try {
      const subject = communicationType === 'RESOLUTION_VOTE' ? 'Voting is open: ' + String(epfReadCell_(resolution, 'Title')) : 'Resolution results published: ' + String(epfReadCell_(resolution, 'Title'));
      const body = 'THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED\nNavanagar, Hubballi – 580025\n\nDear ' + recipient.name + ',\n\n' + (communicationType === 'RESOLUTION_VOTE' ? 'Voting is open for the following Society resolution.' : 'The Society has published the result of the following resolution.') + '\n\n' + String(epfReadCell_(resolution, 'Title')) + '\n' + String(epfReadCell_(resolution, 'Question')) + '\n\n' + (communicationType === 'RESOLUTION_VOTE' ? 'Options: ' + options.join(' | ') + '\nVoting opens: ' + opening + '\nVoting closes: ' + closing + '\n\nSign in using the email address registered with the Society, then open Meetings & Society Rules to cast your vote.' : 'Sign in using the email address registered with the Society and open Meetings & Society Rules to review the published result.') + '\n\nOpen Member Portal: ' + url + '?meetings=1\n\nEach eligible member account may cast one vote. The Society will record the vote against the member account and its registered email.\n\nYours faithfully,\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nAuthorised Signatory';
      epfSendSocietyEmail_({ now:true, to:recipient.email, subject:subject, body:body, name:'The Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
      epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'SENT', 'Sent At':new Date(), 'Error':'' });
      sent++;
    } catch (error) {
      epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'FAILED', 'Error':String(error.message || error).slice(0,500) });
      failed++;
    }
  });
  return { sent:sent, failed:failed };
}

function epfCastSocietyVote(token, resolutionId, choice) {
  const member = epfRequireMember_(token), lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    epfMeetingEnsureSheets_();
    const resolution = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.RESOLUTIONS).find(function (row) { return String(epfReadCell_(row, 'Resolution ID')) === String(resolutionId); });
    if (!resolution || epfMeetingStatus_(resolution, 'Status') !== 'OPEN') throw new Error('This resolution is not open for voting.');
    const now = new Date(), opens = new Date(epfReadCell_(resolution, 'Voting Opens At')), closes = new Date(epfReadCell_(resolution, 'Voting Closes At'));
    if (now.getTime() < opens.getTime() || now.getTime() > closes.getTime()) throw new Error('The voting period is not currently open.');
    const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === String(epfReadCell_(resolution, 'Meeting ID')); });
    if (!meeting || !epfMeetingAudienceForMember_(epfReadCell_(resolution, 'Audience Scope'), epfReadCell_(meeting, 'Selected Member IDs'), member.memberId)) throw new Error('Your member account is not included in this resolution’s voting group.');
    const memberRecord = epfMeetingMemberRecord_(member.memberId), email = epfMeetingMemberEmail_(memberRecord);
    if (!email || email.indexOf('@') < 1) throw new Error('Your registered email is missing from Members. Ask the Society to update it before voting.');
    const votes = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.VOTES);
    if (votes.some(function (row) { return String(epfReadCell_(row, 'Resolution ID')) === String(resolutionId) && String(epfReadCell_(row, 'Member ID')) === member.memberId; })) throw new Error('Your vote for this resolution has already been recorded. One vote per member is allowed.');
    const options = JSON.parse(String(epfReadCell_(resolution, 'Options JSON') || '[]'));
    if (options.indexOf(String(choice)) < 0) throw new Error('Select one of the listed voting options.');
    epfAppendRecordUnlocked_(EPF_MEETING_SHEETS_.VOTES, { 'Vote ID':epfNewId_('VOTE'), 'Resolution ID':resolutionId, 'Member ID':member.memberId, 'Registered Email':email, 'Selected Option':String(choice), 'Voted At':now });
    return { success:true, message:'Your vote has been recorded against your member account and registered email. You cannot vote again on this resolution.' };
  } finally { lock.releaseLock(); }
}

function epfAdminSaveSocietyRule(token, data) {
  const admin = epfRequireAdmin_(token); epfMeetingEnsureSheets_();
  const input = data || {};
  const title = epfLimit_(epfRequired_(input.title, 'Rule or document title'), 180, 'Title');
  const category = epfLimit_(epfRequired_(input.category, 'Category'), 100, 'Category');
  const url = epfRequired_(input.url, 'Document URL');
  if (!/^https:\/\//i.test(url)) throw new Error('Use a secure HTTPS link to the Society-approved document.');
  const scope = String(input.audienceScope || '').trim();
  if ([EPF_MEETING_SCOPE_ALL_,EPF_MEETING_SCOPE_BOARD_,EPF_MEETING_SCOPE_SELECTED_].indexOf(scope) < 0) throw new Error('Choose the reading audience.');
  const selected = String(input.selectedMemberIds || '').trim();
  const recipients = epfMeetingRecipients_(scope, selected);
  const id = epfNewId_('RULE');
  epfAppendRecord_(EPF_MEETING_SHEETS_.RULES, { 'Rule ID':id, 'Title':title, 'Category':category, 'Document URL':url, 'Audience Scope':scope, 'Selected Member IDs':selected, 'Required Reading':input.requiredReading ? 'Yes' : 'No', 'Status':'PUBLISHED', 'Published At':new Date(), 'Published By':admin.userId, 'Created At':new Date() });
  let notified = 0, failed = 0, notificationMessage = '';
  if (input.notify === true || String(input.notify).toLowerCase() === 'true') {
    const communicationLog = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.COMMUNICATIONS);
    const pending = recipients.filter(function (recipient) {
      return !communicationLog.some(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === id && String(epfReadCell_(row, 'Member ID')) === recipient.memberId && String(epfReadCell_(row, 'Communication Type')) === 'RULE_NOTICE' && epfMeetingStatus_(row, 'Delivery Status') === 'SENT'; });
    });
    if (MailApp.getRemainingDailyQuota() < pending.length) notificationMessage = ' Email notice was not sent because the remaining daily quota is too low; members can read the document in the portal.';
    else pending.forEach(function (recipient) {
      const entry = { 'Communication ID':epfNewId_('MAIL'), 'Meeting ID':id, 'Member ID':recipient.memberId, 'Email':recipient.email, 'Communication Type':'RULE_NOTICE', 'Delivery Status':'SENDING', 'Sent At':'', 'Error':'' };
      const appended = epfAppendRecord_(EPF_MEETING_SHEETS_.COMMUNICATIONS, entry);
      try {
        epfSendSocietyEmail_({ to:recipient.email, subject:'Society rules library: ' + title, body:'THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED\n\nDear ' + recipient.name + ',\n\nA Society-approved document has been added to the rules library.\n\n' + title + '\nCategory: ' + category + '\n' + (input.requiredReading ? 'Please read and acknowledge this document in the Member Portal.\n' : 'You may review this document in the Member Portal.\n') + '\nOpen document: ' + url + '\n\nFor The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nAuthorised Signatory', name:'The Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
        epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'SENT', 'Sent At':new Date(), 'Error':'' });
        notified++;
      } catch (error) {
        epfSetRecordFields_(epfReadTable_(EPF_MEETING_SHEETS_.COMMUNICATIONS, true), { _rowNumber:appended.rowNumber }, { 'Delivery Status':'FAILED', 'Error':String(error.message || error).slice(0,500) });
        failed++;
      }
    });
    if (failed) notificationMessage = ' Email notice: ' + notified + ' sent, ' + failed + ' failed; see Meeting Communications for delivery records.';
  }
  return { success:true, ruleId:id, message:'Society document published to the ' + scope.replace(/_/g, ' ').toLowerCase() + ' rules library.' + (notified ? ' The notices to ' + notified + ' registered member(s) wait in Emails to be sent.' : '') + notificationMessage };
}

function epfAcknowledgeSocietyRule(token, ruleId) {
  const member = epfRequireMember_(token); epfMeetingEnsureSheets_();
  const rule = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.RULES).find(function (row) { return String(epfReadCell_(row, 'Rule ID')) === String(ruleId) && epfMeetingStatus_(row, 'Status') === 'PUBLISHED'; });
  if (!rule || !epfMeetingAudienceForMember_(epfReadCell_(rule, 'Audience Scope'), epfReadCell_(rule, 'Selected Member IDs'), member.memberId)) throw new Error('This Society document is not available to your member account.');
  const records = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.ACKNOWLEDGEMENTS);
  if (records.some(function (row) { return String(epfReadCell_(row, 'Rule ID')) === String(ruleId) && String(epfReadCell_(row, 'Member ID')) === member.memberId; })) return { success:true, message:'Your reading acknowledgement is already recorded.' };
  const memberRecord = epfMeetingMemberRecord_(member.memberId), email = epfMeetingMemberEmail_(memberRecord);
  if (!email) throw new Error('Registered email is missing from Members.');
  epfAppendRecord_(EPF_MEETING_SHEETS_.ACKNOWLEDGEMENTS, { 'Acknowledgement ID':epfNewId_('READ'), 'Rule ID':ruleId, 'Member ID':member.memberId, 'Registered Email':email, 'Read At':new Date() });
  return { success:true, message:'Your acknowledgement of reading this Society document has been recorded.' };
}
