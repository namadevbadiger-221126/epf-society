
function doGet(e) {
  // Test members (TestMembers.js): the same page on their own made-up records.
  if (e && e.parameter && e.parameter.epfTest) return epfTestPage_(e);
  // ?guide=1 (old links to the removed User Guide) now opens the portal itself.
  if (e && e.parameter.intake === '1') {
    const intakeOutput = HtmlService.createHtmlOutputFromFile('MembersIntake').setTitle('Update member details').addMetaTag('viewport','width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    if (APP_CONFIG.APP_ICON_URL) {
      try { intakeOutput.setFaviconUrl(APP_CONFIG.APP_ICON_URL); } catch (ignore) {}
    }
    return intakeOutput;
  }
  const consentToken = e && e.parameter ? String(e.parameter.loanConsent || '') : '';
  if (consentToken) return epfRenderLoanEmailConsentPage_(consentToken);
  // Consent of the surety or nominee for a Smart Loan (EasyLoan.js).
  const easyLoanKey = e && e.parameter ? String(e.parameter.easyLoan || '') : '';
  if (easyLoanKey) return epfRenderEasyLoanConsentPage_(easyLoanKey);
  const loanFeeToken = e && e.parameter ? String(e.parameter.loanFee || '') : '';
  if (loanFeeToken) return epfRenderLoanFeeIntimationPage_(loanFeeToken);
  // Private link of one payment, from the emails about it (PaymentLink.js).
  const paymentKey = e && e.parameter ? String(e.parameter.payment || '') : '';
  if (paymentKey) return epfRenderPaymentLinkPage_(paymentKey);
  // Private link of one member: what is waiting for him or her (MemberLinks.js).
  const todoKey = e && e.parameter ? String(e.parameter.todo || '') : '';
  if (todoKey) return epfRenderMemberLinkPage_(todoKey);
  // Notices and agreements of a loan recovery case (RecoveryDigital.js).
  const recoverySignToken = e && e.parameter ? String(e.parameter.recoverySign || '') : '';
  if (recoverySignToken) return epfRenderRecoverySignPage_(recoverySignToken);
  // The page runs inside Apps Script's sandbox iframe, where window.location.search
  // does not contain the web-app URL's query string. Pass the parameters in from
  // the server so email deep links (?loanEmi=1, ?meetings=1, ?newMember=1, ...) work.
  const indexTemplate = HtmlService.createTemplateFromFile('Index');
  const urlParameters = {};
  if (e && e.parameter) {
    Object.keys(e.parameter).forEach(function (key) { urlParameters[key] = String(e.parameter[key]); });
  }
  indexTemplate.urlParametersJson = JSON.stringify(urlParameters).replace(/</g, '\\u003c');
  // Own web-app address for the "Get the app" button (app icon install page).
  var ownUrl = '';
  try { ownUrl = String(ScriptApp.getService().getUrl() || ''); } catch (ignore) {}
  // Workspace form /a/macros/<domain>/s/… asks for a Google sign-in; use the plain form.
  ownUrl = ownUrl.replace(/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\//, 'https://script.google.com/macros/s/');
  indexTemplate.appInstallJson = JSON.stringify({ page: APP_CONFIG.APP_INSTALL_PAGE_URL || '', app: /\/exec$/.test(ownUrl) ? ownUrl : '' }).replace(/</g, '\\u003c');
  const output = indexTemplate
    .evaluate()
    .setTitle(APP_CONFIG.APP_NAME)
    // maximum-scale: an iPhone does not enlarge the page by itself when a box is
    // tapped; members enlarge the content by pinching (MobileFitUI.html).
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    // The installed app icon (GitHub Pages launcher) shows the portal full
    // screen inside its own page, which needs this.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  var tabIcon = APP_CONFIG.APP_TAB_ICON_URL || APP_CONFIG.APP_ICON_URL;
  if (tabIcon) {
    try { output.setFaviconUrl(tabIcon); } catch (ignore) {
      try { if (APP_CONFIG.APP_ICON_URL) output.setFaviconUrl(APP_CONFIG.APP_ICON_URL); } catch (ignore2) {}
    }
  }
  return output;
}
/* V60 parity: epfSocietyEmailInlineImages_ */
function epfSocietyEmailInlineImages_() {
  if (typeof SOCIETY_EMAIL_BANNER_BASE64 !== 'string' || !SOCIETY_EMAIL_BANNER_BASE64) return {};
  try {
    return { societyPortalBanner: Utilities.newBlob(Utilities.base64Decode(SOCIETY_EMAIL_BANNER_BASE64), 'image/png', 'society-portal-title.png') };
  } catch (ignore) {
    return {};
  }
}

/* V60 parity: epfNomineeFamilyExceptionRequired_ */
function epfNomineeFamilyExceptionRequired_(maritalStatus, relationship) {
  const status = epfCanonicalMaritalStatus_(maritalStatus);
  const relation = epfNormalize_(relationship);
  return status === 'single' && ['brother','sister','legalheir','other'].indexOf(relation) >= 0;
}

function epfSendSocietyEmail_(toOrOptions, subject, body) {
  // Member clean-up (Member-wise Transactions) runs with emails switched off (owner, 21-12-2026).
  if (typeof EPF_SUPPRESS_EMAIL_ !== 'undefined' && EPF_SUPPRESS_EMAIL_) return { suppressed: true };
  const options = toOrOptions && typeof toOrOptions === 'object'
    ? Object.assign({}, toOrOptions)
    : { to:toOrOptions, subject:subject, body:body };
  // Test members (TestMembers.js): kept in "Test Emails", never sent.
  if (EPF_TEST_) return epfTestEmailSent_(options);
  // Dry run (DryRun.js): the email is listed in the report, never sent.
  if (EPF_DRY_RUN_ && !EPF_DRY_OUTBOX_) return epfDryEmailSent_(options);
  // Nothing goes out by itself (owner, 26-12-2026): it waits in Emails to be
  // sent. now: only a code or link somebody asked for, or a Send button (EmailOutbox.js).
  const now = options.now === true;
  delete options.now;
  return now ? epfMailSendNow_(options, '') : epfMailKeep_(options);
}

let EPF_MAIL_PORTAL_URL_ = '';   // the app an email was made in, while it is sent
function epfMailSendNow_(options, portalAddress) {
  if (EPF_DRY_RUN_) return epfDryEmailSent_(options);
  EPF_MAIL_PORTAL_URL_ = portalAddress || '';
  try { return epfMailCompose_(options); }
  finally { EPF_MAIL_PORTAL_URL_ = ''; }
}

function epfMailCompose_(options) {
  if (options.codeMail) return epfCodeMailCompose_(options);   // short code email (CodeEmail.js)
  const includePortalLink = options.includePortalLink !== false;
  delete options.includePortalLink;
  delete options.loanPaper;                                    // marks emails about loan papers (LoanPapers.js)
  const originalBody = String(options.body == null ? '' : options.body).trim();
  const hasGreeting = /\b(dear|hello|hi|respected|greetings)\b/i.test(originalBody.slice(0, 500));
  const portalUrl = EPF_MAIL_PORTAL_URL_ || ScriptApp.getService().getUrl();
  let textBody = (hasGreeting ? '' : 'Greetings from the Society.\n\n') + originalBody;
  if (options.recoveryOfficerCorrespondence === true) {
    if (!/\n\s*(?:regards|sincerely|yours faithfully|with thanks)\s*[,!]?\s*\n/i.test(textBody)) {
      textBody += '\n\nYours faithfully,\nLoan Follow-up Officer\nFor ' + APP_CONFIG.SOCIETY_NAME + ' (R)\n' + APP_CONFIG.SOCIETY_LOCATION;
    }
  } else {
    textBody = epfApplySocietyAdminSignature_(textBody);
  }
  // actionLink { url, label }: a private link for this message only, in place of the portal button.
  const actionLink = options.actionLink && /^https:\/\//.test(String(options.actionLink.url || '')) ? options.actionLink : null;
  delete options.actionLink;
  const htmlText = textBody;
  if (actionLink) textBody += '\n\n' + actionLink.label + ': ' + actionLink.url;
  else if (includePortalLink) textBody += '\n\nOpen Society Portal: ' + portalUrl;
  options.body = textBody;
  const subjectText = String(options.subject || 'Society update').trim();
  if (!/^(EPF Society|The EPF Employees|The Employees’ Provident)/i.test(subjectText)) options.subject = 'EPF Society – ' + subjectText;
  const emailContent = options.htmlBody ? String(options.htmlBody) : epfEmailHtml_(actionLink ? htmlText : textBody);
  options.htmlBody = epfSocietyEmailFrame_(emailContent, textBody, includePortalLink, actionLink);
  const inlineImages = epfSocietyEmailInlineImages_();
  if (Object.keys(inlineImages).length) options.inlineImages = Object.assign({}, options.inlineImages || {}, inlineImages);
  return epfDeliverSocietyEmail_(options);
}

// Society sender (owner, 20-12-2026): emails must come from the Society
// address, not the personal Google account that deployed the portal.
// Google sends as another address only when it is a verified "Send mail as"
// address of the deploying account (Gmail → Settings → Accounts → Send mail
// as). Then GmailApp sends From that address; otherwise MailApp sends with
// the Society name and Reply-To the Society address, so replies reach it.
// The address can be changed with the Settings row SOCIETY_SENDER_EMAIL.
const EPF_SOCIETY_SENDER_DEFAULT_ = 'accounts@epfcoopsocietyhubli.com';
const EPF_SOCIETY_SENDER_NAME_ = 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited';
let EPF_SENDER_CACHE_ = null;
function epfSocietySender_() {
  if (EPF_SENDER_CACHE_) return EPF_SENDER_CACHE_;
  let address = EPF_SOCIETY_SENDER_DEFAULT_;
  try { const setting = epfSettingRecord_(['SOCIETY_SENDER_EMAIL']); if (setting && /@/.test(String(setting.value || ''))) address = String(setting.value).trim(); } catch (ignore) {}
  let canSendAs = false;
  try {
    canSendAs = GmailApp.getAliases().some(function (a) { return String(a).toLowerCase() === address.toLowerCase(); }) ||
      String(Session.getEffectiveUser().getEmail() || '').toLowerCase() === address.toLowerCase();
  } catch (ignore) {}
  return (EPF_SENDER_CACHE_ = { address: address, canSendAs: canSendAs, name: EPF_SOCIETY_SENDER_NAME_ });
}

function epfDeliverSocietyEmail_(options) {
  const sender = epfSocietySender_();
  if (!options.name) options.name = sender.name;
  if (!options.replyTo) options.replyTo = sender.address;
  if (sender.canSendAs) {
    const extra = { from: sender.address, name: options.name, replyTo: options.replyTo, htmlBody: options.htmlBody };
    ['cc', 'bcc', 'attachments', 'inlineImages', 'noReply'].forEach(function (k) { if (options[k] != null) extra[k] = options[k]; });
    try { return GmailApp.sendEmail(options.to, options.subject, options.body || '', extra); }
    catch (error) { /* the address stopped being usable: fall back below */ }
  }
  return MailApp.sendEmail(options);
}

// Editor check: run it once from the Apps Script editor (it also asks for the
// Gmail permission the first time). The log says whether emails go out From
// the Society address or only with Reply-To.
function epfCheckEmailSender() {
  EPF_SENDER_CACHE_ = null;
  const s = epfSocietySender_();
  let aliases = [];
  try { aliases = GmailApp.getAliases(); } catch (e) { Logger.log('Gmail aliases could not be read: ' + e.message); }
  Logger.log('Society sender address: ' + s.address);
  Logger.log('"Send mail as" addresses of this account: ' + (aliases.length ? aliases.join(', ') : 'none'));
  Logger.log(s.canSendAs ? 'OK: emails will be sent FROM ' + s.address + ' (name "' + s.name + '").'
    : 'NOT YET: ' + s.address + ' is not a verified "Send mail as" address of this account. Emails go out from this account with the name "' + s.name + '" and Reply-To ' + s.address + '. Add it in Gmail → Settings → See all settings → Accounts → "Send mail as", confirm the code sent to that mailbox, then run this check again.');
  return s;
}

function epfSocietyCorrespondenceSignatory_() {
  let name = '', designation = '';
  try {
    const settings = epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS, false).records;
    const settingValue = function (keys) {
      const row = settings.find(function (item) {
        return keys.indexOf(epfNormalize_(epfReadCell_(item, 'Setting Name'))) >= 0 &&
          (!epfReadCell_(item, 'Status') || epfNormalize_(epfReadCell_(item, 'Status')) === 'active');
      });
      return row ? String(epfReadCell_(row, 'Setting Value') || '').trim() : '';
    };
    name = settingValue(['correspondencesignatoryname','societyadminname','secretaryname']);
    designation = settingValue(['correspondencesignatorydesignation','societyadmindesignation','secretarydesignation']);
  } catch (ignoreSettingsError) {}
  if (!name || !designation) {
    try {
      const users = epfReadTable_(EPF_PORTAL_SHEETS.USERS, false).records;
      const admin = users.find(function (row) {
        return typeof epfAdminAllowed_ === 'function' && epfAdminAllowed_(row) &&
          (!name || String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'User Name') || '').trim());
      });
      if (admin) {
        name = name || String(epfReadCell_(admin, 'Full Name') || epfReadCell_(admin, 'User Name') || epfReadCell_(admin, 'User ID') || '').trim();
        designation = designation || String(epfReadCell_(admin, 'Designation') || epfReadCell_(admin, 'User Designation') || epfReadCell_(admin, 'Position') || '').trim();
      }
    } catch (ignoreUserError) {}
  }
  return {
    name: name || 'Authorised Society Administrator',
    designation: designation || 'Society Administrator'
  };
}

function epfSocietyCorrespondenceSignatureFileId_() {
  try {
    const records=epfReadTable_(EPF_PORTAL_SHEETS.SETTINGS,false).records;
    const get=function(key) {
      const row=records.find(function(r) {
        return epfNormalize_(epfReadCell_(r,'Setting Name'))===epfNormalize_(key)&&
          (!epfReadCell_(r,'Status')||epfNormalize_(epfReadCell_(r,'Status'))==='active');
      });
      return String(row&&epfReadCell_(row,'Setting Value')||'').trim();
    };
    if(epfNormalize_(get('CORRESPONDENCE_SIGNATURE_ENABLED'))==='no')return '';
    const id=get('CORRESPONDENCE_SIGNATURE_FILE_ID')||get('PRESIDENT_SIGNATURE_FILE_ID');
    if(id){DriveApp.getFileById(id).getBlob();return id;}
  } catch(ignoreSignatureLookup) {}
  return '';
}

function epfApplySocietyAdminSignature_(body) {
  const source = String(body || '').trim();
  const signatory = epfSocietyCorrespondenceSignatory_();
  const expectedEnding = '\n\nRegards,\n' + signatory.name + '\n' + signatory.designation + '\n' + APP_CONFIG.SOCIETY_NAME + ' (R)\n' + APP_CONFIG.SOCIETY_LOCATION;
  if (source.slice(-expectedEnding.length) === expectedEnding) return source;
  const closing = /(?:^|\n)\s*(?:regards|sincerely|yours faithfully|with thanks)\s*[,!]?\s*(?:\n|$)/ig;
  let match, last = null;
  while ((match = closing.exec(source)) !== null) last = match;
  let letter = source;
  if (last) {
    const marker = last[0], tailStart = last.index + marker.length;
    const tail = source.slice(tailStart).trim();
    const genericLines = !tail || tail.split(/\r?\n/).every(function (line) {
      const value = line.trim();
      return !value || /^(?:the society office|for )?(?:the\s*)?(?:epf (?:staff|employees[’']?)|employees[’'] provident fund staff) co-operative credit society limited(?: \(r\))?$|^(?:authori[sz]ed signatory|society administrator|authorised society administrator|navanagar, hubballi\s*[–-]?\s*580025|designation:\s*.+)$/i.test(value);
    });
    if (genericLines) letter = source.slice(0, last.index).trim();
  }
  return letter + expectedEnding;
}

function epfSocietyEmailFrame_(content, plainText, includePortalLink, actionLink) {
  const escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  const logoUrl = String(APP_CONFIG.SOCIETY_LOGO_URL || APP_CONFIG.APP_ICON_URL || '').trim();
  const bannerUrl = String(APP_CONFIG.SOCIETY_PORTAL_TITLE_IMAGE_URL || '').trim();
  const logo = /^https:\/\//i.test(logoUrl)
    ? '<img src="' + escapeHtml(logoUrl) + '" width="54" height="54" alt="Society logo" style="display:block;width:54px;height:54px;border-radius:50%;border:2px solid #d3aa45;background:#fff;object-fit:contain">'
    : '<span style="display:inline-block;width:50px;height:50px;line-height:50px;text-align:center;border-radius:50%;border:2px solid #e5bd55;background:linear-gradient(145deg,#fff4c8,#d5a13d 55%,#f9e9ad);color:#07356f;font:bold 15px Arial,sans-serif;box-shadow:0 2px 5px #0003">EPF</span>';
  const inlineBannerAvailable = typeof SOCIETY_EMAIL_BANNER_BASE64 === 'string' && !!SOCIETY_EMAIL_BANNER_BASE64;
  const bannerSource = /^https:\/\//i.test(bannerUrl) ? bannerUrl : (inlineBannerAvailable ? 'cid:societyPortalBanner' : '');
  const banner = bannerSource
    ? '<img src="' + escapeHtml(bannerSource) + '" width="680" alt="Society portal title" style="display:block;width:100%;max-width:680px;height:auto;border:0">'
    : '';
  const source = String(plainText || '').trim();
  const hasGreeting = /\b(dear|hello|hi|respected|greetings)\b/i.test(source.slice(0, 500));
  const greeting = hasGreeting ? '' : '<p style="margin:0 0 14px;line-height:1.55">Greetings from the Society.</p>';
  const hasClosing = /\b(regards|sincerely|yours faithfully|with thanks)\s*[,!]?/i.test(source.slice(-700));
  const signature = hasClosing ? '' : '<p style="margin:20px 0 4px">Regards,</p><p style="margin:0;font-weight:bold;color:#123b68">The Society Office</p><p style="margin:2px 0 16px;color:#5c6874">' + escapeHtml(APP_CONFIG.SOCIETY_NAME) + ' (R)<br>' + escapeHtml(APP_CONFIG.SOCIETY_LOCATION) + '</p>';
  const appUrl = EPF_MAIL_PORTAL_URL_ || ScriptApp.getService().getUrl();
  const portalButton = includePortalLink === false && !actionLink ? '' : '<p style="margin:18px 0 4px"><a href="' + escapeHtml(actionLink ? actionLink.url : appUrl) + '" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#0d6859;color:#fff;text-decoration:none;font-weight:bold">' + escapeHtml(actionLink ? actionLink.label : 'Open Society Portal') + '</a></p>';
  const footer = includePortalLink === false
    ? 'This is an official Society OTP notification. Use the Society app screen where you requested this code. Never share the OTP with anyone.'
    : 'This is an official communication from the Society. Please use the private link or portal screen specified in this message and contact the Society office if any detail appears incorrect.';
  const safeContent = String(content || '').replace(/<body[^>]*>/i, '').replace(/<\/body>/i, '');
  const brandHeader = banner
    ? '<tr><td style="padding:0;background:#092c5c">' + banner + '</td></tr>'
    : '<tr><td style="padding:18px 22px;background:linear-gradient(110deg,#092c5c,#145d50 70%,#b56b35);color:#fff"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:13px;vertical-align:middle">' + logo + '</td><td style="vertical-align:middle"><div style="font-size:16px;font-weight:bold;line-height:1.35">' + escapeHtml(String(APP_CONFIG.SOCIETY_NAME || '').toUpperCase()) + ' (R)</div><div style="font-size:12px;color:#fff0bf;margin-top:4px">' + escapeHtml(APP_CONFIG.SOCIETY_LOCATION) + '</div></td></tr></table></td></tr>';
  return '<!doctype html><html><body style="margin:0;padding:20px;background:#f3f6f8;color:#202c38;font-family:Arial,Helvetica,sans-serif">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:680px;margin:0 auto;background:#fff;border:1px solid #d9e0e7;border-radius:14px;overflow:hidden">' + brandHeader + '<tr><td style="padding:24px 26px;font-size:14px;line-height:1.6;color:#23342f;text-align:justify">' + greeting + safeContent + signature + portalButton + '</td></tr><tr><td style="padding:12px 24px;background:#f6f4ef;color:#69737d;font-size:11px;line-height:1.45">' + footer + '</td></tr></table></body></html>';
}

function epfEmailHtml_(body) {
  const escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  const paragraphs = String(body || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).filter(function (paragraph) { return paragraph !== ''; });
  const content = paragraphs.map(function (paragraph) {
    const lines = escapeHtml(paragraph).replace(/\n/g, '<br>');
    return '<p style="margin:0 0 12px;text-align:justify;line-height:1.55;">' + lines + '</p>';
  }).join('');
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#23342f;text-align:justify;line-height:1.55;max-width:680px;margin:0 auto;">' + content + '</div>';
}

function epfJustifyDocument_(document) {
  const body = document && typeof document.getBody === 'function' ? document.getBody() : document;
  if (!body) return;
  let paragraphs=body.getParagraphs();
  if(typeof body.getNumChildren==='function'&&typeof body.getChild==='function'){
    paragraphs=[];
    for(let i=0;i<body.getNumChildren();i++){
      const child=body.getChild(i);
      if(child&&typeof child.getType==='function'&&child.getType()===DocumentApp.ElementType.PARAGRAPH)paragraphs.push(child.asParagraph());
    }
  }
  paragraphs.forEach(function (paragraph) {
    if (paragraph.getHeading() === DocumentApp.ParagraphHeading.NORMAL) {
      const alignment=paragraph.getAlignment();
      if(alignment!==DocumentApp.HorizontalAlignment.CENTER&&alignment!==DocumentApp.HorizontalAlignment.RIGHT)paragraph.setAlignment(DocumentApp.HorizontalAlignment.JUSTIFY);
      paragraph.setLineSpacing(1.15).setSpacingAfter(6);
      paragraph.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9.5).setForegroundColor('#293746');
    }
  });
  if (typeof body.getListItems === 'function') body.getListItems().forEach(function (item) {
    item.setAlignment(DocumentApp.HorizontalAlignment.JUSTIFY).setLineSpacing(1.15).setSpacingAfter(4);
    item.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9.5).setForegroundColor('#293746');
  });
}

function epfAppendSignatureBox_(body, label, name, designation, signatureFileId) {
  const authorisedSocietySignatory = /authori[sz]ed signatory|society administrator/i.test(String(label || ''));
  if (authorisedSocietySignatory && (!String(name || '').trim() || /^_+$/.test(String(name || '').trim()) || String(name).trim().toLowerCase() === 'authorised signatory')) {
    const signatory = epfSocietyCorrespondenceSignatory_();
    name = signatory.name;
    if (!String(designation || '').trim() || /^_+$/.test(String(designation || '').trim())) designation = signatory.designation;
  }
  const table = body.appendTable([['','']]);
  table.setBorderWidth(0.6);
  try { table.setBorderColor('#cbd5e1');table.setColumnWidth(0,225);table.setColumnWidth(1,225); } catch(ignoreTableLayout) {}
  const signatureCell=table.getCell(0,0),detailsCell=table.getCell(0,1);
  [signatureCell,detailsCell].forEach(function(cell){cell.setPaddingTop(9).setPaddingBottom(9).setPaddingLeft(10).setPaddingRight(10);});
  const labelParagraph=signatureCell.getChild(0).asParagraph();
  labelParagraph.editAsText().setText(String(label||'SIGNATURE').toUpperCase());
  labelParagraph.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  labelParagraph.editAsText().setBold(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#17365D');
  try {
    if (signatureFileId) {
      const image = signatureCell.appendImage(DriveApp.getFileById(signatureFileId).getBlob());
      image.setWidth(120);
    }
  } catch (ignore) {}
  if(!signatureFileId){
    const pending=signatureCell.appendParagraph('Signature image not configured');
    pending.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    pending.editAsText().setItalic(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(8).setForegroundColor('#667085');
  }
  const signer=String(name||'____________________________').trim();
  const title=String(designation||'____________________________').trim();
  const signerParagraph=detailsCell.getChild(0).asParagraph();
  signerParagraph.editAsText().setText(signer);
  signerParagraph.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  signerParagraph.editAsText().setBold(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(10).setForegroundColor('#293746');
  const designationParagraph=detailsCell.appendParagraph(title);
  designationParagraph.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#526174');
  const dateParagraph=detailsCell.appendParagraph('Date: ________________________');
  dateParagraph.editAsText().setFontFamily('Edu VIC WA NT Hand').setFontSize(9).setForegroundColor('#526174');
  if(signatureFileId){
    const note=body.appendParagraph('Signature image on file. This visual sign-off is not a certificate-based or cryptographic eSign.');
    note.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
    note.editAsText().setItalic(true).setFontFamily('Edu VIC WA NT Hand').setFontSize(8).setForegroundColor('#667085');
  }
  return table;
}

function epfRenderLoanFeeIntimationPage_(feeToken) {
  const page = HtmlService.createTemplateFromFile('LoanFeePage');
  page.tokenJson = JSON.stringify(String(feeToken || '')).replace(/</g, '\\u003c');
  page.portalJson = JSON.stringify(epfSafeCall_(epfRdBaseUrl_, '')).replace(/</g, '\\u003c');
  return page.evaluate().setTitle('Loan Processing Fee Intimation').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getSocietyInfo() {
  return {
    appName: APP_CONFIG.APP_NAME,
    societyName: APP_CONFIG.SOCIETY_NAME,
    location: APP_CONFIG.SOCIETY_LOCATION
  };
}


function getDatabaseStatus(token) {
  epfRequireAdmin_(token);
  const ss = epfGetSpreadsheet_();
  const expectedSheets = Object.values(APP_CONFIG.SHEETS);

  const missingSheets = expectedSheets.filter(
    name => !ss.getSheetByName(name)
  );

  const result = {
    connected: true,
    spreadsheetName: ss.getName(),
    totalSheets: expectedSheets.length,
    missingSheets: missingSheets
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function authorizeSocietyDocumentAccess_() {
  const spreadsheet = epfGetSpreadsheet_();
  const remainingMailQuota = MailApp.getRemainingDailyQuota();
  const temporaryDocument = epfDocumentCreate_('EPF Society authorization check');
  DriveApp.getFileById(temporaryDocument.getId()).setTrashed(true);
  return 'Spreadsheet, email, document and Drive access authorized. Email quota available today: ' + remainingMailQuota + '. The temporary document was moved to Trash.';
}
function epfMemberLoginContext_(input) {
  const value = String(input || '').trim();
  const isMobile = /^(?:CS-?)?\d{10}$/i.test(value);
  const rows = epfReadTable_('Members', true).records;
  const matches = isMobile
    ? epfLoginOpenRows_(intakeMatches_(rows, 'CS' + intakeDigits_(value)))
    : rows.filter(function (row) { return String(epfReadCell_(row, 'Member ID') || '').trim() === value; });

  if (matches.length !== 1) {
    if (isMobile) throw Error('Unable to identify one membership. Please contact the Society.');
    return { memberId: value, member: null };
  }

  const member = matches[0];
  const memberId = String(epfReadCell_(member, 'Member ID') || '').trim();
  if (!memberId) throw Error('The Society must complete your Member ID before login.');

  const status = String(epfReadCell_(member, 'Membership Status') || '').trim().toLowerCase();
  if (status && !epfPmMayLogin_(status)) return { memberId: memberId, member: null };
  // Closed members (CLM IDs) are visible to administrators only: never a member login.
  if (typeof epfIsClosedMember_ === 'function' && epfIsClosedMember_(member)) return { memberId: memberId, member: null };
  if (!status) {
    const mobile = intakeDigits_(epfReadCell_(member, 'Mobile Number')) || intakeDigits_(memberId);
    if (!mobile || intakeMatches_(rows, 'CS' + mobile).length !== 1) {
      return { memberId: memberId, member: null };
    }
  }
  return { memberId: memberId, member: member };
}

function resolveMemberLoginId_(input) {
  const value=String(input||'').trim();
  if (!/^(?:CS-?)?\d{10}$/i.test(value)) return value;
  const canonical='CS'+intakeDigits_(value);
  const matches=epfLoginOpenRows_(intakeMatches_(epfReadTable_('Members',true).records,canonical));
  if(matches.length!==1) throw Error('Unable to identify one membership. Please contact the Society.');
  const stored=String(epfReadCell_(matches[0],'Member ID')||'').trim();
  if(!stored) throw Error('The Society must complete your Member ID before login.');
  return stored;
}

function loginRecord_(memberId) {
  const rows = epfReadTable_('Members', true).records;
  const matches = rows.filter(row => String(epfReadCell_(row, 'Member ID')).trim() === memberId);
  if (matches.length !== 1) return null;
  const row = matches[0];
  const status = String(epfReadCell_(row, 'Membership Status') || '').trim().toLowerCase();
  if (status && !epfPmMayLogin_(status)) return null;
  if (typeof epfIsClosedMember_ === 'function' && epfIsClosedMember_(row)) return null;
  if (!status) {
    const mobile = intakeDigits_(epfReadCell_(row, 'Mobile Number')) || intakeDigits_(memberId);
    if (!mobile || epfLoginOpenRows_(intakeMatches_(rows, 'CS' + mobile)).length !== 1) return null;
  }
  return row;
}

// A closed member's old row (CLM ID) that shares a mobile number with a
// current membership must not block that member's login: when more than one
// row matches, closed rows are left out.
function epfLoginOpenRows_(rows) {
  if (!rows || rows.length < 2 || typeof epfIsClosedMember_ !== 'function') return rows || [];
  return rows.filter(function (row) { return !epfIsClosedMember_(row); });
}

function generateMemberEmailOTP(memberId, purpose) {
  const login = epfMemberLoginContext_(memberId);
  memberId = login.memberId;
  const member = login.member;
  if (!member) throw Error('Member login is unavailable. Ask the Society to verify the member record.');
  const email = intakeEmail_(intakeRegisteredEmail_(member));
  epfReserveOtpRequest_('MEMBER_EMAIL', memberId);
  epfPruneExpiredAuthProperties_();
  const passwordSetup = String(purpose || '').trim().toUpperCase() === 'PASSWORD_SETUP';

  const otp = epfNewOtpCode_();

  const expiry = new Date();
  expiry.setDate(expiry.getDate() + 1);
  expiry.setHours(0, 0, 0, 0);

  const key = 'EMAIL_OTP_' + String(memberId).trim();
  const salt = Utilities.getUuid();
  const otpRecord = {
    hash: epfMemberSmsOtpHash_(salt, otp),
    salt: salt,
    expiry: expiry.getTime(),
    attempts: 0
  };
  const properties = epfProps_();
  properties.setProperty(key, JSON.stringify(otpRecord));
  // Remove any OTP written by an older deployed version that used CacheService.
  epfCache_().remove(key);

  try {
    epfSendCodeEmail_(email, epfReadCell_(member, 'Full Name'), otp, passwordSetup ? 'PASSWORD' : 'LOGIN');
  } catch (error) {
    properties.deleteProperty(key);
    throw error;
  }

  return {
    success: true,
    message: passwordSetup
      ? 'Password setup/reset OTP sent to your registered email address.'
      : 'OTP sent to your registered email address.'
  };
}

function generateMemberPasswordSetupOTP(memberId) {
  return generateMemberEmailOTP(memberId, 'PASSWORD_SETUP');
}

// SMS OTP stays optional. Nothing is sent until the Society explicitly adds
// all MSG91 Script Properties and the member selects SMS OTP.
function epfMemberSmsOtpConfig_() {
  const props = epfProps_();
  const provider = String(props.getProperty('EPF_SMS_PROVIDER') || '').trim().toUpperCase();
  const authKey = String(props.getProperty('EPF_MSG91_AUTHKEY') || '').trim();
  const flowId = String(props.getProperty('EPF_MSG91_FLOW_ID') || '').trim();
  return {
    enabled: provider === 'MSG91' && Boolean(authKey) && Boolean(flowId),
    authKey: authKey,
    flowId: flowId
  };
}

function getMemberLoginOtpOptions() {
  return { smsEnabled: epfMemberSmsOtpConfig_().enabled };
}

// Run manually only if the Society chooses to configure MSG91. This prepares
// a request to prompt Apps Script for the external-request permission without
// contacting MSG91 or sending a billable SMS.
function authorizeMemberSmsOtpScope() {
  UrlFetchApp.getRequest('https://control.msg91.com/api/v5/flow', {
    method: 'post',
    contentType: 'application/json',
    payload: '{}'
  });
  return 'External request permission is ready. No SMS was sent.';
}

function epfMemberSmsOtpHash_(salt, otp) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + ':' + String(otp),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(digest);
}

function epfReserveMemberSmsOtp_(memberId) {
  const cache = epfCache_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw Error('Please wait a moment and request your OTP again.');
  try {
    const suffix = String(memberId).trim();
    const cooldownKey = 'SMS_OTP_COOLDOWN_' + suffix;
    if (cache.get(cooldownKey)) throw Error('Please wait one minute before requesting another SMS OTP.');
    const rateKey = 'SMS_OTP_RATE_' + suffix;
    const count = Number(cache.get(rateKey) || 0);
    if (count >= 5) throw Error('SMS OTP limit reached. Please try again after one hour or use Email OTP.');
    cache.put(rateKey, String(count + 1), 3600);
    cache.put(cooldownKey, '1', 60);
  } finally {
    lock.releaseLock();
  }
}

function generateMemberMobileOTP(memberId) {
  const login = epfMemberLoginContext_(memberId);
  memberId = login.memberId;
  const member = login.member;
  if (!member) throw Error('Member login is unavailable. Ask the Society to verify the member record.');
  const config = epfMemberSmsOtpConfig_();
  if (!config.enabled) throw Error('SMS OTP is not configured by the Society. Please use Email OTP.');

  const rawMobile = intakeDigits_(epfReadCell_(member, 'Mobile Number'));
  let mobile = rawMobile;
  if (mobile.length === 10) mobile = '91' + mobile;
  if (!(mobile.length === 12 && mobile.indexOf('91') === 0)) {
    throw Error('The Society record does not contain a valid Indian mobile number. Please contact the office.');
  }

  epfReserveOtpRequest_('MEMBER_SMS', memberId);
  epfReserveMemberSmsOtp_(memberId);
  const otp = epfNewOtpCode_();
  const payload = {
    template_id: config.flowId,
    realTimeResponse: '1',
    recipients: [{ mobiles: mobile, VAR1: otp }]
  };
  let response;
  try {
    response = UrlFetchApp.fetch('https://control.msg91.com/api/v5/flow', {
      method: 'post',
      contentType: 'application/json',
      headers: { authkey: config.authKey, accept: 'application/json' },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (err) {
    epfCache_().remove('SMS_OTP_COOLDOWN_' + String(memberId).trim());
    throw Error('SMS delivery could not be reached. Use Email OTP or try again later.');
  }

  const httpCode = response.getResponseCode();
  let result = {};
  try { result = JSON.parse(response.getContentText() || '{}'); } catch (ignore) {}
  const rejected = result && (String(result.type || '').toLowerCase() === 'error' || result.hasError === true || String(result.status || '').toLowerCase() === 'error');
  if (httpCode < 200 || httpCode >= 300 || rejected) {
    epfCache_().remove('SMS_OTP_COOLDOWN_' + String(memberId).trim());
    throw Error('The SMS provider did not accept the OTP request. Use Email OTP or contact the Society office.');
  }

  const salt = Utilities.getUuid();
  const expiry = Date.now() + 10 * 60 * 1000;
  epfCache_().put(
    'SMS_OTP_' + String(memberId).trim(),
    JSON.stringify({ hash: epfMemberSmsOtpHash_(salt, otp), salt: salt, expiry: expiry, attempts: 0 }),
    600
  );
  return { success: true, message: 'SMS OTP sent to your registered mobile number. It expires in 10 minutes.' };
}

function verifyMemberSmsOTP(memberId, enteredOTP) {
  const login = epfMemberLoginContext_(memberId);
  if (!login.member) return { success: false, message: 'Active membership could not be verified.' };
  return epfVerifyMemberSmsOtpRecord_(login.memberId, enteredOTP);
}

function epfVerifyMemberSmsOtpRecord_(memberId, enteredOTP) {
  epfOtpCheckAttempts_('MEMBER_SMS', memberId);
  const cache = epfCache_();
  const key = 'SMS_OTP_' + String(memberId).trim();
  const stored = cache.get(key);
  if (!stored) return { success: false, message: 'SMS OTP expired or not found. Request a new OTP or use Email OTP.' };
  const data = JSON.parse(stored);
  if (Date.now() >= Number(data.expiry || 0)) {
    cache.remove(key);
    return { success: false, message: 'SMS OTP has expired. Request a new OTP or use Email OTP.' };
  }
  if (Number(data.attempts || 0) >= 5) {
    cache.remove(key);
    return { success: false, message: 'Maximum OTP attempts exceeded. Request a new OTP.' };
  }
  if (epfMemberSmsOtpHash_(data.salt, String(enteredOTP).trim()) !== data.hash) {
    epfOtpFailed_('MEMBER_SMS', memberId);
    data.attempts = Number(data.attempts || 0) + 1;
    cache.put(key, JSON.stringify(data), Math.max(60, Math.floor((data.expiry - Date.now()) / 1000)));
    return { success: false, message: 'Incorrect SMS OTP. Please try again.' };
  }
  cache.remove(key);
  epfOtpSucceeded_('MEMBER_SMS', memberId);
  return { success: true, message: 'SMS OTP verified successfully.' };
}

function verifyMemberEmailOTP(memberId, enteredOTP) {
  epfOtpCheckAttempts_('MEMBER_EMAIL', memberId);
  const key = 'EMAIL_OTP_' + String(memberId).trim();
  const properties = epfProps_();
  const storedData = properties.getProperty(key);

  if (!storedData) {
    return {
      success: false,
      message: 'OTP expired or not found. Please request a new OTP.'
    };
  }

  let otpData;
  try {
    otpData = JSON.parse(storedData);
  } catch (error) {
    properties.deleteProperty(key);
    return { success: false, message: 'OTP record is invalid. Please request a new OTP.' };
  }

  if (Date.now() >= Number(otpData.expiry || 0)) {
    properties.deleteProperty(key);
    return {
      success: false,
      message: 'OTP has expired. Please request a new OTP.'
    };
  }

  if (Number(otpData.attempts || 0) >= 5) {
    properties.deleteProperty(key);
    return {
      success: false,
      message: 'Maximum OTP attempts exceeded. Request a new OTP.'
    };
  }

  if (epfMemberSmsOtpHash_(otpData.salt, String(enteredOTP).trim()) !== otpData.hash) {
    epfOtpFailed_('MEMBER_EMAIL', memberId);
    otpData.attempts = Number(otpData.attempts || 0) + 1;
    properties.setProperty(key, JSON.stringify(otpData));

    return {
      success: false,
      message: 'Incorrect OTP. Please try again.'
    };
  }

  properties.deleteProperty(key);
  epfCache_().remove(key);
  epfOtpSucceeded_('MEMBER_EMAIL', memberId);

  return {
    success: true,
    message: 'Email OTP verified successfully.'
  };
}

function createMemberLoginSession(memberId, enteredOTP, otpMethod) {
  const login = epfMemberLoginContext_(memberId);
  memberId = login.memberId;
  if (!login.member) {
    return { success: false, message: 'Active membership could not be verified.' };
  }
  const method = String(otpMethod || 'EMAIL').trim().toUpperCase();
  const verification = method === 'SMS'
    ? epfVerifyMemberSmsOtpRecord_(memberId, enteredOTP)
    : verifyMemberEmailOTP(memberId, enteredOTP);

  if (!verification.success) {
    return verification;
  }

  const token = Utilities.getUuid();

  epfCache_().put(
    'MEMBER_SESSION_' + token,
    String(memberId).trim(),
    21600
  );
  epfPuSessionStart_(token);
  epfRememberMemberSessionRow_(token, login.member);

  return {
    success: true,
    token: token,
    memberId: String(memberId).trim(),
    // Used only to greet the member by name on the portal home screen.
    displayName: epfMemberDisplayName_(login.member),
    message: 'Member authenticated successfully.'
  };
}

const EPF_MEMBER_PASSWORD_ITERATIONS_ = 600000;

function epfMemberPasswordPropertyKey_(memberId) {
  return 'MEMBER_PASSWORD_V1_' + String(memberId || '').trim();
}

function epfMemberPasswordFailureKey_(memberId) {
  return 'MEMBER_PASSWORD_FAILS_' + epfMemberSmsOtpHash_('EPF_MEMBER_PASSWORD_FAILS_V1', String(memberId || '').trim()).slice(0, 32);
}

function epfMemberPasswordNormalizeBase64Url_(value) {
  return String(value || '').trim().replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function epfMemberPasswordConstantTimeEqual_(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return mismatch === 0;
}

function epfMemberPasswordHmac_(verifier, message) {
  const keyBytes = Utilities.base64DecodeWebSafe(String(verifier || ''));
  // Apps Script exposes separate String/String and Byte[]/Byte[] overloads;
  // passing a String value with a byte-array key throws a signature mismatch.
  const valueBytes = Utilities.newBlob(String(message || '')).getBytes();
  const signature = Utilities.computeHmacSha256Signature(valueBytes, keyBytes);
  return epfMemberPasswordNormalizeBase64Url_(Utilities.base64EncodeWebSafe(signature));
}

function epfMemberPasswordFailureCount_(memberId) {
  return Number(epfCache_().get(epfMemberPasswordFailureKey_(memberId)) || 0);
}

function epfMemberPasswordRecord_(memberId) {
  const raw = epfProps_().getProperty(epfMemberPasswordPropertyKey_(memberId));
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    if (Number(record.version) !== 1 || record.algorithm !== 'PBKDF2-HMAC-SHA256' ||
        Number(record.iterations) !== EPF_MEMBER_PASSWORD_ITERATIONS_ ||
        !/^[A-Za-z0-9_-]{22}$/.test(String(record.salt || '')) ||
        !/^[A-Za-z0-9_-]{43}$/.test(String(record.verifier || ''))) return null;
    return record;
  } catch (error) {
    return null;
  }
}

function getMemberPasswordChallenge(memberId) {
  const login = epfMemberLoginContext_(memberId);
  memberId = login.memberId;
  if (!login.member) return { success: false, message: 'Member login is unavailable. Contact the Society or use Email OTP.' };
  if (epfMemberPasswordFailureCount_(memberId) >= 8) {
    return { success: false, message: 'Password sign-in is temporarily paused after repeated failures. Wait 15 minutes or sign in with Email OTP.' };
  }
  let record = epfMemberPasswordRecord_(memberId);
  // No password yet: the Member ID is the first password (FirstPassword.js).
  const first = !record && !!epfFirstPassword_(memberId);
  if (first) record = { salt: epfFirstPasswordSalt_(), iterations: 1 };
  if (!record) {
    return { success: false, code: 'PASSWORD_NOT_SET', message: 'No member password is set yet. Choose “Set or reset password using email OTP”, or sign in with Email OTP.' };
  }
  const challengeId = Utilities.getUuid();
  const nonce = Utilities.getUuid() + Utilities.getUuid();
  epfCache_().put(
    'MEMBER_PASSWORD_CHALLENGE_' + challengeId,
    JSON.stringify({ memberId: String(memberId).trim(), nonce: nonce, first: first ? record.salt : '' }),
    180
  );
  return {
    success: true,
    memberId: String(memberId).trim(),
    challengeId: challengeId,
    nonce: nonce,
    salt: record.salt,
    iterations: record.iterations
  };
}

function createMemberPasswordLoginSession(memberId, challengeId, proof) {
  const login = epfMemberLoginContext_(memberId);
  memberId = login.memberId;
  if (!login.member) return { success: false, message: 'Member login is unavailable. Contact the Society or use Email OTP.' };
  if (epfMemberPasswordFailureCount_(memberId) >= 8) {
    return { success: false, message: 'Password sign-in is temporarily paused after repeated failures. Wait 15 minutes or sign in with Email OTP.' };
  }
  const cache = epfCache_();
  const challengeKey = 'MEMBER_PASSWORD_CHALLENGE_' + String(challengeId || '').trim();
  const rawChallenge = cache.get(challengeKey);
  cache.remove(challengeKey);
  let challenge = null;
  try { challenge = rawChallenge ? JSON.parse(rawChallenge) : null; } catch (ignore) {}
  if (!challenge || String(challenge.memberId || '').trim() !== String(memberId).trim()) {
    return { success: false, message: 'Password check expired. Try signing in again or use Email OTP.' };
  }
  let record = epfMemberPasswordRecord_(memberId);
  const first = !record && challenge.first ? epfFirstPassword_(memberId) : '';
  if (first) record = { verifier: epfFirstPasswordVerifier_(first, challenge.first) };
  const suppliedProof = epfMemberPasswordNormalizeBase64Url_(proof);
  let valid = false;
  if (record && /^[A-Za-z0-9_-]{43}$/.test(suppliedProof)) {
    const expectedProof = epfMemberPasswordHmac_(record.verifier, challenge.nonce + ':' + String(challengeId).trim() + ':' + String(memberId).trim());
    valid = epfMemberPasswordConstantTimeEqual_(expectedProof, suppliedProof);
  }
  const failureKey = epfMemberPasswordFailureKey_(memberId);
  if (!valid) {
    const failures = epfMemberPasswordFailureCount_(memberId) + 1;
    cache.put(failureKey, String(failures), 900);
    return {
      success: false,
      message: failures >= 8
        ? 'Password sign-in is temporarily paused after repeated failures. Wait 15 minutes or sign in with Email OTP.'
        : 'Password did not match. Check it and try again, or use Email OTP.'
    };
  }
  cache.remove(failureKey);
  if (first) epfFirstPasswordUsed_(memberId);
  const token = Utilities.getUuid();
  if (first) cache.put('MEMBER_SESSION_FIRST_' + token, '1', 21600); // SwitchAccount.js asks for a code first
  cache.put('MEMBER_SESSION_' + token, String(memberId).trim(), 21600);
  epfPuSessionStart_(token);
  epfRememberMemberSessionRow_(token, login.member);
  return { success: true, token: token, memberId: String(memberId).trim(), displayName: epfMemberDisplayName_(login.member), message: 'Member authenticated successfully.' };
}

// The member's name for the portal greeting, from whichever name column the
// Members tab uses.
function epfMemberDisplayName_(member) {
  return String(epfMemberFieldValue_(member || {}, ['Full Name', 'Member Name', 'Name', 'Name of the Member']) || '').trim();
}

function epfGetMemberDisplayName(token) {
  try {
    const memberId = epfRequireMember_(token).memberId;
    return { success: true, displayName: epfMemberDisplayName_(epfGetMemberRecord_(memberId)) };
  } catch (error) {
    return { success: false, message: error && error.message || 'Name could not be loaded.' };
  }
}

function setMemberPasswordWithEmailOTP(memberId, enteredOTP, salt, verifier, iterations) {
  const login = epfMemberLoginContext_(memberId);
  if (!login.member) return { success: false, message: 'Member login is unavailable. Contact the Society.' };
  return epfStoreMemberPassword_(login.memberId, salt, verifier, iterations, function () { return verifyMemberEmailOTP(login.memberId, enteredOTP); });
}

// Checks and keeps the password data made in the browser. prove: the email code
// check, or nothing when the member has just proved the email (ProvisionalMember.js).
function epfStoreMemberPassword_(memberId, salt, verifier, iterations, prove) {
  salt = epfMemberPasswordNormalizeBase64Url_(salt);
  verifier = epfMemberPasswordNormalizeBase64Url_(verifier);
  if (!/^[A-Za-z0-9_-]{22}$/.test(salt) || !/^[A-Za-z0-9_-]{43}$/.test(verifier) || Number(iterations) !== EPF_MEMBER_PASSWORD_ITERATIONS_) {
    return { success: false, message: 'Secure password setup data is invalid. Reload the portal and try again.' };
  }
  try {
    if (Utilities.base64DecodeWebSafe(salt).length !== 16 || Utilities.base64DecodeWebSafe(verifier).length !== 32) {
      return { success: false, message: 'Secure password setup data is invalid. Reload the portal and try again.' };
    }
  } catch (error) {
    return { success: false, message: 'Secure password setup data is invalid. Reload the portal and try again.' };
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { success: false, message: 'Password setup is busy. Please try again.' };
  try {
    const verification = prove ? prove() : { success: true };
    if (!verification.success) return verification;
    const record = {
      version: 1,
      algorithm: 'PBKDF2-HMAC-SHA256',
      iterations: EPF_MEMBER_PASSWORD_ITERATIONS_,
      salt: salt,
      verifier: verifier,
      updatedAt: new Date().toISOString()
    };
    epfProps_().setProperty(epfMemberPasswordPropertyKey_(memberId), JSON.stringify(record));
    epfCache_().remove(epfMemberPasswordFailureKey_(memberId));
    return { success: true, message: 'Password saved. You may now use it as an alternative to Email OTP.' };
  } finally {
    lock.releaseLock();
  }
}

function validateMemberSession(token) {
  // Administrator's view-only mirror of a member's portal (AdminMemberView.js).
  if (typeof epfViewAsMemberId_ === 'function') {
    const viewedMemberId = epfViewAsMemberId_(token);
    if (viewedMemberId) return { success: true, memberId: viewedMemberId };
  }
  if (!token) {
    return {
      success: false,
      message: 'Login session not found. Please log in again.'
    };
  }

  const memberId = epfCache_()
    .get('MEMBER_SESSION_' + token);

  if (!memberId) {
    return {
      success: false,
      message: 'Your session has expired. Please log in again.'
    };
  }

  // Signed in with an email the Society did not accept (ProvisionalUpdates.js).
  if (epfPuSessionStopped_(token, memberId)) {
    return { success: false, message: 'Your session has expired. Please log in again.' };
  }

  if (!epfMemberSessionRecordActive_(token, memberId)) {
    return {
      success: false,
      message: 'Membership is not active. Please contact the Society.'
    };
  }

  return {
    success: true,
    memberId: memberId
  };
}


function getMyProfile(token) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  try {
    const member = epfGetMemberRecord_(session.memberId);
    if (!member) return { success:false, message:'Could not load your record.' };
    let balanceSummary = null;
    try { balanceSummary = epfMemberBalanceSummary_(session.memberId); } catch (ignoreBalanceReadError) {}
    return {
      success:true,
      profile:epfMemberProfileDisplay_(member),
      membershipPayment:typeof epfMemberMembershipPaymentSummary_ === 'function' ? epfMemberMembershipPaymentSummary_(session.memberId) : null,
      balanceSummary:balanceSummary
    };
  } catch (error) {
    return { success:false, message:error && error.message ? error.message : 'Could not load your record.' };
  }
}


function getMyLoans(token) {
  const session = validateMemberSession(token);

  if (!session.success) return session;
  const loans = epfMemberRowsById_(APP_CONFIG.SHEETS.LOANS, session.memberId)
    .map(row => {
      const loan = {};
      Object.keys(row).forEach(header => { if (header !== '_rowNumber') loan[header] = epfToClientValue_(row[header]); });
      return loan;
    })
    .filter(loan => typeof epfLoanIsOpen_ !== 'function' || epfLoanIsOpen_(loan));

  return {
    success: true,
    loans: loans,
    balanceSummary: typeof epfMemberBalanceSummary_ === 'function' ? epfMemberBalanceSummary_(session.memberId) : null
  };
}


/**
 * Figures for the two summary cards beside the Home page on wide screens:
 * the member's loans and shares at a glance, read from the same records the
 * Existing Loans and Shares Details pages use. Any part that cannot be read
 * comes back empty instead of failing the whole call.
 */
function getMyAccountSnapshot(token) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const memberId = session.memberId;

  let summary = null;
  try { summary = epfMemberBalanceSummary_(memberId); } catch (ignore) { summary = null; }
  let shareBalance = null;
  try { shareBalance = epfShareBalance_(memberId); } catch (ignore) { shareBalance = null; }

  // Loans: how much of the portal loans' disbursed amount has been repaid.
  // Tally opening balances have no original amount, so they count towards
  // the outstanding figure but not towards this share.
  let loanBase = 0, loanOutstanding = 0, portalAccounts = 0, dueToday = 0;
  try {
    epfGetMemberLoans_(memberId).forEach(function (loan) {
      portalAccounts += 1;
      const amount = Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0;
      const principal = Math.max(0, Number(epfReadCell_(loan, 'Outstanding Principal')) || 0);
      if (amount > 0) { loanBase += amount; loanOutstanding += Math.min(principal, amount); }
      // With the interest up to today, so it is the amount the loan page shows.
      const stored = principal + Math.max(0, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0) + Math.max(0, Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0);
      try { dueToday += Number(epfLoanDueSnapshot_(memberId, loan, new Date()).totalDue) || 0; } catch (ignore) { dueToday += stored; }
    });
  } catch (ignore) {}
  const loans = summary && summary.loans ? summary.loans : null;
  const hasTallyOpening = Boolean(loans && loans.tallyOpeningPrincipal > 0);

  // Shares: value at the end of each of the last six months. Before the
  // opening snapshot date only the opening balance is known.
  const history = [];
  if (shareBalance) {
    let rows = [];
    try {
      rows = epfMemberRowsById_(APP_CONFIG.SHEETS.SHARE_TRANSACTIONS, memberId).filter(function (row) {
        const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
        return !status || ['verified', 'approved', 'posted'].indexOf(status) >= 0;
      });
    } catch (ignore) { rows = []; }
    const openingDate = shareBalance.openingSharesAsOfDate;
    const today = new Date();
    for (let back = 5; back >= 0; back -= 1) {
      const monthEnd = new Date(today.getFullYear(), today.getMonth() - back + 1, 0, 23, 59, 59);
      let count = shareBalance.openingShares || 0;
      rows.forEach(function (row) {
        const date = epfParseLoanDate_(epfReadCell_(row, 'Transaction Date'));
        if (!date || date.getTime() > monthEnd.getTime()) return;
        if (openingDate && date.getTime() <= openingDate.getTime()) return;
        const quantity = Number(epfReadCell_(row, 'Number of Shares')) || 0;
        const type = epfNormalize_(epfReadCell_(row, 'Transaction Type'));
        count += (type.indexOf('withdraw') >= 0 || type.indexOf('refund') >= 0 || type.indexOf('redeem') >= 0) ? -quantity : quantity;
      });
      history.push({
        label: Utilities.formatDate(monthEnd, Session.getScriptTimeZone(), 'MMM'),
        value: Math.max(0, count) * 100
      });
    }
  }

  const contributions = shareBalance ? epfShareContributionMonths_(memberId, shareBalance) : null;
  return {
    success: true,
    loans: {
      outstanding: loans ? loans.currentPrincipal : null,
      totalDue: loans ? Math.round((loans.tallyOpeningPrincipal + dueToday) * 100) / 100 : null,
      accounts: portalAccounts + (hasTallyOpening ? 1 : 0),
      repaidPercent: loanBase > 0 ? Math.max(0, Math.min(100, Math.round((1 - loanOutstanding / loanBase) * 100))) : null,
      openingAsOf: loans ? loans.tallyOpeningAsOfDate : null
    },
    shares: shareBalance ? {
      held: shareBalance.shares,
      value: shareBalance.credit,
      openingAsOf: epfToClientValue_(shareBalance.openingSharesAsOfDate),
      history: history,
      lifeline: contributions.months,
      monthsSinceContribution: contributions.monthsSince
    } : null
  };
}

/**
 * Shares added in each of the last twelve months, from verified share
 * transactions. Months up to the opening balance date are marked unknown
 * unless a transaction proves a contribution, so they never look unpaid.
 */
function epfShareContributionMonths_(memberId, shareBalance) {
  let rows = [];
  try {
    rows = epfMemberRowsById_(APP_CONFIG.SHEETS.SHARE_TRANSACTIONS, memberId).filter(function (row) {
      const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
      return !status || ['verified', 'approved', 'posted'].indexOf(status) >= 0;
    });
  } catch (ignore) { rows = []; }
  const opening = shareBalance.openingSharesAsOfDate, today = new Date();
  const monthNumber = function (date) { return date.getFullYear() * 12 + date.getMonth(); };
  const added = {}, change = {};
  let latest = null;
  rows.forEach(function (row) {
    const date = epfParseLoanDate_(epfReadCell_(row, 'Transaction Date')), quantity = Number(epfReadCell_(row, 'Number of Shares')) || 0;
    if (!date || !quantity || date.getTime() > today.getTime()) return;
    const type = epfNormalize_(epfReadCell_(row, 'Transaction Type')), key = monthNumber(date);
    const out = type.indexOf('withdraw') >= 0 || type.indexOf('refund') >= 0 || type.indexOf('redeem') >= 0;
    if (!out && quantity > 0) { added[key] = (added[key] || 0) + quantity; if (latest === null || key > latest) latest = key; }
    if (!opening || date.getTime() > opening.getTime()) change[key] = (change[key] || 0) + (out ? -quantity : quantity);
  });
  const now = monthNumber(today), openingMonth = opening ? monthNumber(opening) : null, months = [];
  let held = Number(shareBalance.shares) || 0;
  for (let key = now; key > now - 12; key -= 1) {
    months.unshift({
      label: Utilities.formatDate(new Date(Math.floor(key / 12), key % 12, 15), Session.getScriptTimeZone(), 'MMM'),
      value: Math.max(0, held) * 100, added: added[key] || 0,
      known: Boolean(added[key]) || openingMonth === null || key > openingMonth
    });
    held -= change[key] || 0;
  }
  const from = latest !== null ? latest : openingMonth;
  return { months: months, monthsSince: from === null ? null : Math.max(0, now - from) };
}

function getMyShares(token) {
  const session = validateMemberSession(token);

  if (!session.success) return session;
  const member = epfGetMemberRecord_(session.memberId) || {};
  let transactions = [];
  try {
    transactions = epfMemberRowsById_(APP_CONFIG.SHEETS.SHARE_TRANSACTIONS, session.memberId)
      .filter(row => { const status = epfNormalize_(epfReadCell_(row, 'Verification Status')); return !status || ['verified', 'approved', 'posted'].indexOf(status) >= 0; })
      .filter(row => typeof epfMemberHistoryVisible_ !== 'function' || epfMemberHistoryVisible_(epfReadCell_(row, 'Transaction Date')))
      .map(row => {
        const transaction = {};
        Object.keys(row).forEach(header => { if (header !== '_rowNumber') transaction[header] = epfToClientValue_(row[header]); });
        return transaction;
      });
  } catch (ignore) {}
  let shareBalance = null;
  try { shareBalance = epfShareBalance_(session.memberId); } catch (ignore) { shareBalance = null; }
  const openingSnapshot = {
    'Opening Share Balance': epfToClientValue_(epfMemberFieldValue_(member, ['Opening Share Balance','Opening Shares','Share Opening Balance'])),
    'Opening Share Balance As Of Date': epfToClientValue_(epfMemberFieldValue_(member, ['Opening Share Balance As Of Date','Share Opening Balance Date']))
  };
  if ((!openingSnapshot['Opening Share Balance'] || !openingSnapshot['Opening Share Balance As Of Date']) && shareBalance) {
    if (!openingSnapshot['Opening Share Balance'] && shareBalance.openingShares) openingSnapshot['Opening Share Balance'] = shareBalance.openingShares;
    if (!openingSnapshot['Opening Share Balance As Of Date'] && shareBalance.openingSharesAsOfDate) openingSnapshot['Opening Share Balance As Of Date'] = epfToClientValue_(shareBalance.openingSharesAsOfDate);
  }
  // Historical Tally is optional.  A missing/inaccessible bridge must not
  // hide the member's already-available share register and opening snapshot.
  let tallyHistory = [];
  try {
    tallyHistory = typeof epfTallyHistoryRowsForAdmin_ === 'function'
      ? (epfMemberHistoryLimited_() ? epfTallyHistoryRowsForAdmin_({ memberId: session.memberId, from: EPF_MEMBER_HISTORY_FROM_ }, { historicalArchive: { records: [], missing: true } }) : epfTallyHistoryRowsForAdmin_({ memberId: session.memberId }, { earlier: epfTallyEarlierYears_() })).filter(function (row) {
          if (!epfMemberHistoryVisible_(row['Date'])) return false;
          const text = [row['Portal Account Head'], row['Group Name'], row['Ledger Group'], row['Tally Group'], row['Ledger Name'], row['Tally Ledger Name'], row['Member Ledger Role'], row['Receipt / Payment Category']].join(' ');
          return /share|capital|equity/i.test(text) && !/loan|advance/i.test(text);
        })
      : [];
  } catch (ignore) {}
  let receiptHistory = [];
  try {
    receiptHistory = typeof epfMemberReceiptHistory_ === 'function'
      ? epfMemberReceiptHistory_(session.memberId, ['Membership Fee', 'Share Contribution', 'Share Fee']).filter(function (r) {
          return typeof epfMemberHistoryVisible_ !== 'function' || epfMemberHistoryVisible_(r['Receipt Date'] || r['Transaction Date'] || r['Payment Date'] || r['Date']);
        })
      : [];
  } catch (ignore) {}
  const receiptsByNumber = {};
  receiptHistory.forEach(function (receipt) {
    const receiptNumber = String(receipt['Receipt Number'] || '').trim();
    if (receiptNumber) receiptsByNumber[receiptNumber] = receipt;
  });
  transactions.forEach(function (transaction) {
    if (String(transaction['Verification Status'] || '').trim()) return;
    const receipt = receiptsByNumber[String(transaction['Receipt Number'] || '').trim()];
    const receiptStatus = epfNormalize_(receipt && receipt['Verification Status']);
    if (receipt && ['verified','approved','posted'].indexOf(receiptStatus) >= 0) {
      transaction['Verification Status'] = 'VERIFIED · linked receipt';
    }
  });

  // The full summary also works out loan balances. A loan-side problem (for
  // example an opening loan moved to an account that is not found) must not
  // hide the member's shares, so fall back to the share figures alone.
  let balanceSummary = null;
  try {
    balanceSummary = typeof epfMemberBalanceSummary_ === 'function' ? epfMemberBalanceSummary_(session.memberId) : null;
  } catch (ignore) { balanceSummary = null; }
  if (!balanceSummary && shareBalance) {
    balanceSummary = { memberId: session.memberId, shares: {
      opening: shareBalance.openingShares,
      openingAsOfDate: epfToClientValue_(shareBalance.openingSharesAsOfDate),
      verifiedMovement: shareBalance.shares - shareBalance.openingShares,
      current: shareBalance.shares,
      value: shareBalance.credit,
      openingUnusable: shareBalance.openingSharesUnusable
    } };
  }

  return {
    success: true,
    transactions: transactions,
    receiptHistory: receiptHistory,
    membershipPayment: typeof epfMemberMembershipPaymentSummary_ === 'function' ? epfMemberMembershipPaymentSummary_(session.memberId) : null,
    openingSnapshot: openingSnapshot,
    tallyHistory: tallyHistory,
    balanceSummary: balanceSummary
  };
}


function getMyNominee(token) {
  const session = validateMemberSession(token);

  if (!session.success) return session;
  const nominees = epfMemberNomineeRows_(session.memberId, true).map(epfNomineeDisplay_);
  if (!nominees.length) nominees.push(epfNomineeDisplay_({}));

  return {
    success: true,
    nominees: nominees
  };
}



function getMyLoanApplications(token) {
  const session = validateMemberSession(token);

  if (!session.success) return session;

  const sheet = epfGetSpreadsheet_()
    .getSheetByName('Loan Applications');

  if (!sheet) {
    throw new Error('Loan Applications worksheet not found.');
  }

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const consentRows = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, false).records;
  const sanctionDispatchRows = epfReadTable_('Sanction Dispatch Register', false).records;

  const memberIdCol = headers.indexOf('Member ID');

  if (memberIdCol === -1) {
    throw new Error('Member ID column not found.');
  }

  const loanPapers = epfSafeCall_(function () { return epfPaperTableOf_(); }, { records: [] });
  const applications = data.slice(1)
    .filter(row =>
      epfMemberIdMatches_(row[memberIdCol], session.memberId)
    )
    .map(row => {
      const application = {};

      headers.forEach((header, index) => {
        application[header] = row[index];
      });
      delete application['Review Notes']; // the office's own notes
      if (application['Salary Month at Application'] instanceof Date) application['Salary Month at Application'] = Utilities.formatDate(application['Salary Month at Application'], Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM');

      const reply = typeof epfLoanReplyAdmin_ === 'function' ? epfLoanReplyAdmin_(String(application['Application ID'] || '').trim()) : null;
      application['Member Reply Status'] = reply && reply.status || 'NOT SUBMITTED';
      application['Member Reply Date'] = reply && reply.submittedAt || '';
      const checklist = typeof epfSanctionGetChecklist_ === 'function' ? epfSanctionGetChecklist_(String(application['Application ID'] || '').trim()) : null;
      const requiredDocs = checklist ? [
        checklist.agreement ? 'Loan agreement-cum-undertaking' : '',
        checklist.ecs ? 'ECS / NACH mandate' : '',
        checklist.nominee ? 'Additional nominee acknowledgement' : '',
        checklist.utilisation ? 'Utilisation certificate' : '',
        checklist.other ? String(checklist.otherText || 'Other document') : ''
      ].filter(Boolean) : [];
      if (String(application['Application Status'] || '').trim().toUpperCase() === 'DISBURSED') application['Loan Papers'] = epfSafeCall_(function () { return epfPaperSummary_(application['Application ID'], loanPapers); }, null);
      application['Post-Disbursement Required Documents'] = requiredDocs.join(', ');
      application['Post-Disbursement Documents URL'] = application['Post-Disbursement Documents URL'] || '';
      application['Post-Disbursement Documents Status'] = application['Post-Disbursement Documents Status'] || '';
      application['Post-Disbursement Deadline'] = '';
      const disbursedOn = new Date(application['Disbursement Date'] || NaN);
      if (requiredDocs.length && !isNaN(disbursedOn.getTime())) {
        disbursedOn.setDate(disbursedOn.getDate() + 30);
        application['Post-Disbursement Deadline'] = Utilities.formatDate(disbursedOn, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy');
      }
      const sanctionDispatch = sanctionDispatchRows.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(application['Application ID'] || '').trim(); });
      application['Sanction Letter Dispatch Status'] = sanctionDispatch ? String(epfReadCell_(sanctionDispatch, 'Dispatch Status') || '').trim().toUpperCase() : '';
      const consentState = epfLoanEmailConsentState_(application['Application ID'], application['Member ID'], consentRows);
      ['MEMBER','NOMINEE','SURETY'].forEach(function (type) {
        application[type + ' Email Consent'] = consentState[type.toLowerCase()].status;
      });

      return application;
    })
    .filter(application => {
      const status = application['Application Status'] = epfLoanApplicationStatusCanonical_(application['Application Status']);
      const activeStatuses = ['PENDING_CONSENT', 'PENDING_THREE_PARTY_CONSENT', 'PENDING_SOCIETY_SCRUTINY', 'INCOMPLETE_DETAILS', 'VERIFIED', 'PROCESSING', 'SANCTIONED_PENDING_PROCESSING_FEE', 'PROCESSING_FEE_RECEIVED', 'DISBURSEMENT_IN_PROGRESS'];
      if (activeStatuses.indexOf(status) >= 0) return true;
      if (status !== 'DISBURSED') return false;
      const hasPendingDocuments = !!String(application['Post-Disbursement Required Documents'] || '').trim() && !String(application['Post-Disbursement Documents URL'] || '').trim();
      const penaltyDue = Number(application['Post-Disbursement Delay Penalty Due']) || 0;
      const penaltyStatus = String(application['Post-Disbursement Penalty Status'] || '').trim().toUpperCase();
      const hasGeneratedLoanDocuments = !!(application['Loan Disbursement Advice PDF URL'] || application['EMI Schedule PDF URL'] || application['Member Loan Undertaking PDF URL'] || application['Department Loan Intimation PDF URL']);
      return hasPendingDocuments || (penaltyDue > 0 && penaltyStatus !== 'VERIFIED') || hasGeneratedLoanDocuments || !!application['Loan Papers'];
    });

  epfFlagResult_({ success: true, rows: applications }, 'tracking', session.memberId);
  // Dates become text: one Date inside the answer and the browser gets nothing.
  return epfClientSafe_({
    success: true,
    applications: applications,
    activeOnly: true
  });
}


function getLoanApplicationForm(token) {
  try {
    const session = validateMemberSession(token);
    if (!session.success) return session;

    const eligibility = epfCalculateLoanEligibility_(session.memberId);
    let requestType = { type: 'Fresh loan', latestLoanDate: null, reason: 'No current regular-loan date was available; Society review will confirm the request type.' };
    try { requestType = epfDetermineLoanRequestType_(session.memberId, eligibility); } catch (ignore) {}
    eligibility.loanRequestType = requestType.type;
    eligibility.latestLoanAvailedDate = requestType.latestLoanDate ? epfDateInputValue_(requestType.latestLoanDate) : '';
    eligibility.loanRequestReason = requestType.reason;
    const member = epfGetMemberRecord_(session.memberId);
    return epfClientSafe_({
      success: true,
      memberId: session.memberId,
      memberName: String(epfReadCell_(member, 'Full Name') || ''),
      salaryMonth: String(epfReadCell_(member, 'Salary Month') || ''),
      eligibility: eligibility,
      loans: epfGetMemberLoans_(session.memberId).map(function (loan) {
        return { loanAccountId: epfReadCell_(loan, 'Loan Account ID'), loanType: epfReadCell_(loan, 'Loan Type'), loanAmount: Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0, outstanding: Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0, outstandingInterest: Number(epfReadCell_(loan, 'Outstanding Interest')) || 0, outstandingPenalty: Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0, emi: Number(epfReadCell_(loan, 'EMI Amount')) || 0, repaymentMonths: Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 0, status: epfReadCell_(loan, 'Loan Status'), duePreview:epfLoanDueSnapshot_(session.memberId, loan, new Date()) };
      }),
      nominees: epfMemberNomineeRows_(session.memberId, true).map(epfNomineeDisplay_)
    });
  } catch (error) {
    return { success: false, message: error && error.message ? error.message : 'Loan eligibility could not be loaded. Check the Members, Shares, Loans, and Nominees registers.' };
  }
}

function getLoanSuretyDisplay(token, suretyMemberId) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const id = String(suretyMemberId || '').trim();
  if (!id) return { success:false, message:'Enter a surety member ID.' };
  const member = epfGetMemberRecord_(id);
  if (!member || String(epfReadCell_(member, 'Membership Status')).trim().toLowerCase() !== 'active') return { success:false, message:'No active Society member matches that ID.' };
  const suretySummary = epfGetSuretySummary_(id);
  return { success:true, memberId:String(epfReadCell_(member, 'Member ID')).trim(), name:String(epfReadCell_(member, 'Full Name') || '').trim(), suretySummary:suretySummary, suretyEligible:suretySummary.eligible };
}

function epfUpdateLoanNomineeFromApplication_(memberId, form) {
  if (String(form.nomineeUpdateConfirmation) !== 'true') throw new Error('Confirm the nominee update before continuing.');
  if (String(form.officeRecordsVerified) !== 'true') throw new Error('A Society officer must verify nominee details against office records before they are registered.');
  const societyAdminVerified = String(form.societyAdminVerified) === 'true' && !!String(form.officeRecordsVerifiedBy || '').trim();
  const memberTermsAccepted = String(form.nomineeTermsAccepted) === 'true';
  if (!memberTermsAccepted && !societyAdminVerified) throw new Error('Accept the nominee update terms before submitting nominee details.');
  const name = epfLimit_(epfRequired_(form.nomineeName, 'Nominee full name'), 150, 'Nominee name');
  const relationship = epfLimit_(epfRequired_(form.nomineeRelationship, 'Nominee relationship'), 80, 'Nominee relationship');
  const gender = epfLimit_(String(form.nomineeGender || '').trim(), 30, 'Nominee gender');
  const mobile = epfLimit_(epfRequired_(form.nomineeMobile, 'Nominee mobile number'), 40, 'Nominee mobile');
  const email = epfLimit_(epfRequired_(form.nomineeEmail, 'Nominee email address'), 150, 'Nominee email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid nominee email address.');
  const dob = form.nomineeDob ? new Date(form.nomineeDob) : null;
  if (!dob || isNaN(dob.getTime())) throw new Error('Enter a valid nominee date of birth.');
  const table = epfEnsureColumns_(APP_CONFIG.SHEETS.NOMINEES, ['Member ID','Nominee ID','Nominee Name','Gender','Date of Birth','Relationship','Mobile Number','Email ID','Address','Nominee Share Percentage','Nominee Status','Guardian Name','Guardian Relationship','Nominee Start Date','Nominee End Date','Nominee Date of Death','Nominee Change Reason','Nominee Change Reference','Nominee Terms Accepted','Nominee Legal Declaration Accepted','Nominee Verification Source','Nomination Accepted Date','Remarks']);
  const activeRows = table.records.filter(function (row) {
    const status = String(epfReadCell_(row, 'Nominee Status') || '').trim().toLowerCase();
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && (!status || status === 'active');
  });
  if (activeRows.length > 1) throw new Error('More than one active nominee row matches this account. Ask the Society to reconcile the nominee records.');
  const active = activeRows[0] || null;
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('The member record could not be verified.');
  const registeredMaritalStatus = String(epfReadCell_(member, 'Marital Status') || '').trim();
  const effectiveMaritalStatus = String(form.memberMaritalStatus || registeredMaritalStatus).trim();
  const maritalTransition = epfCanonicalMaritalStatus_(registeredMaritalStatus) + '>' + epfCanonicalMaritalStatus_(effectiveMaritalStatus);
  const maritalChanged = !!effectiveMaritalStatus && epfCanonicalMaritalStatus_(effectiveMaritalStatus) !== epfCanonicalMaritalStatus_(registeredMaritalStatus);
  const reason = String(form.nomineeUpdateReason || '').trim();
  const validReasons = ['Initial nomination','Marital status change','Nominee attained majority','Nominee deceased','Legal separation / divorce','Correction to Society record'];
  if (validReasons.indexOf(reason) < 0) throw new Error('Select a valid reason for the nominee request.');
  if (active && reason === 'Initial nomination') throw new Error('Select a reason for changing the nominee already on record.');
  const firstNominationForStatusChange = maritalChanged && ((['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && reason === 'Marital status change') || (maritalTransition === 'married>divorced' && reason === 'Legal separation / divorce') || (maritalTransition === 'married>widowed' && reason === 'Nominee deceased'));
  if (!active && reason !== 'Initial nomination' && !firstNominationForStatusChange) throw new Error('Select Initial nomination when no nominee is currently on record, or choose the supported status-change reason and provide its required reference.');
  if (registeredMaritalStatus && maritalChanged && ['single>married','divorced>married','widowed>married','married>divorced','married>widowed'].indexOf(maritalTransition) < 0) throw new Error('The online status-change workflow supports Single to Married, Divorced/Widowed to Married after remarriage, or Married to Divorced/Widowed. Contact the Society office for another status change.');
  epfValidateNomineeRelationshipForMaritalStatus_(effectiveMaritalStatus, relationship);
  if (['divorced','widowed'].indexOf(epfNormalize_(effectiveMaritalStatus)) >= 0 && String(form.nomineeLegalBindingAccepted) !== 'true' && !societyAdminVerified) throw new Error('Accept the legal and Society-record declaration for a divorced or widowed member.');
  if (registeredMaritalStatus && maritalChanged && ['single>married','divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && reason !== 'Marital status change') throw new Error('For a Single-to-Married or remarriage change, select Marital status change and enter the spouse as nominee.');
  if (registeredMaritalStatus && maritalChanged && maritalTransition === 'married>divorced' && reason !== 'Legal separation / divorce') throw new Error('For a Married-to-Divorced change, provide the legal separation or divorce order reference.');
  if (registeredMaritalStatus && maritalChanged && maritalTransition === 'married>widowed' && reason !== 'Nominee deceased') throw new Error('For a Married-to-Widowed change, provide the spouse death date and certificate reference.');
  epfValidateNomineeEmailAgainstMembers_(memberId, name, relationship, email);
  const minor = dob && epfAgeOnDate_(dob, new Date()) < 18;
  const guardianName = epfLimit_(String(form.nomineeGuardianName || '').trim(), 150, 'Guardian name');
  const guardianRelationship = epfLimit_(String(form.nomineeGuardianRelationship || '').trim(), 80, 'Guardian relationship');
  if (minor && (!guardianName || !guardianRelationship)) throw new Error('A nominee under 18 requires a guardian name and relationship.');
  const memberName = epfMemberFieldValue_(member, ['Full Name','Member Name','Name']);
  if (minor && epfNormalize_(guardianName) === epfNormalize_(memberName)) throw new Error('The guardian details must be different from the member’s own details.');
  if (!minor && (guardianName || guardianRelationship) && epfNormalize_(guardianName) === epfNormalize_(memberName)) throw new Error('The guardian details must be different from the member’s own details.');
  const oldIsSpouse = active && epfIsSpouseRelationship_(epfReadCell_(active, 'Relationship'));
  const sameName = active && epfNormalize_(epfReadCell_(active, 'Nominee Name')) === epfNormalize_(name);
  const sameNominee = sameName && (epfNormalize_(epfReadCell_(active, 'Relationship')) === epfNormalize_(relationship) || (oldIsSpouse && epfIsSpouseRelationship_(relationship)));
  const isRemarriage = ['divorced>married','widowed>married'].indexOf(maritalTransition) >= 0 && reason === 'Marital status change';
  if (oldIsSpouse && !sameNominee && !isRemarriage && ['Nominee deceased','Legal separation / divorce'].indexOf(reason) < 0) throw new Error('A spouse nominee can be replaced only with a nominee-death record, legal separation/divorce evidence, or a remarriage request for Society review.');
  const deathDateText = String(form.nomineeDeathDate || '').trim();
  const deathReference = epfLimit_(String(form.nomineeDeathCertificateReference || '').trim(), 150, 'Death certificate reference');
  const legalReference = epfLimit_(String(form.nomineeLegalReference || '').trim(), 150, 'Legal document reference');
  if (reason === 'Nominee deceased') {
    const deathDate = deathDateText ? new Date(deathDateText + (deathDateText.length === 10 ? 'T00:00:00' : '')) : null;
    if (!deathDate || isNaN(deathDate.getTime()) || deathDate.getTime() > new Date().getTime()) throw new Error('Enter a valid nominee date of death.');
    if (!deathReference) throw new Error('Enter the nominee’s death certificate reference.');
    if (active && sameName) throw new Error('Enter the replacement nominee details. A nominee recorded as deceased cannot remain the active nominee.');
  }
  if (reason === 'Legal separation / divorce' && !legalReference) throw new Error('Enter the legal separation or divorce order reference.');
  if (reason === 'Legal separation / divorce' && active && sameName) throw new Error('Enter the replacement nominee details after providing the legal separation or divorce order reference.');
  if (reason === 'Marital status change') {
    const from = String(form.maritalStatusFrom || '').trim(), to = String(form.maritalStatusTo || '').trim();
    const current = String(epfReadCell_(member, 'Marital Status') || '').trim();
    if (!from || !to || epfCanonicalMaritalStatus_(from) === epfCanonicalMaritalStatus_(to) || epfCanonicalMaritalStatus_(from) !== epfCanonicalMaritalStatus_(current)) throw new Error('The marital-status change must show the current registered status and the new status.');
    if (!form.memberMaritalStatus || epfCanonicalMaritalStatus_(form.memberMaritalStatus) !== epfCanonicalMaritalStatus_(to)) throw new Error('Enter the new marital status in Member details as well as in the nominee-change reason.');
    const transition = epfCanonicalMaritalStatus_(from) + '>' + epfCanonicalMaritalStatus_(to);
    if (['single>married','divorced>married','widowed>married'].indexOf(transition) < 0) throw new Error('Select Marital status change for a Single-to-Married or Divorced/Widowed-to-Married request. For divorce or widowhood, use the legal order or nominee-deceased reason and its supporting reference.');
  }
  if (reason === 'Legal separation / divorce' && (epfNormalize_(effectiveMaritalStatus) !== 'divorced' || (registeredMaritalStatus && epfNormalize_(registeredMaritalStatus) === 'married' && !maritalChanged))) throw new Error('Update the member status to Divorced and enter the legal separation or divorce order reference.');
  if (reason === 'Nominee deceased' && registeredMaritalStatus && epfNormalize_(registeredMaritalStatus) === 'married' && epfNormalize_(effectiveMaritalStatus) !== 'widowed') throw new Error('For a deceased spouse nominee, update the member status to Widowed and enter the death date and certificate reference.');
  if (reason === 'Nominee attained majority' && (!dob || epfAgeOnDate_(dob, new Date()) < 18)) throw new Error('Nominee attained majority can be selected only when the nominee is at least 18 years old.');
  const now = new Date();
  const share = String(form.nomineeSharePercentage || '').trim() ? Number(form.nomineeSharePercentage) : Number(epfReadCell_(active || {}, 'Nominee Share Percentage')) || 100;
  if (!(share > 0) || share > 100 || !isFinite(share)) throw new Error('Enter a nominee share percentage greater than zero and no more than 100.');
  const changes = { 'Member ID':memberId, 'Nominee Name':name, 'Gender':gender, 'Date of Birth':dob, 'Relationship':relationship, 'Mobile Number':mobile, 'Email ID':email, 'Address':epfLimit_(form.nomineeAddress, 500, 'Nominee address'), 'Nominee Status':'ACTIVE', 'Guardian Name':minor ? guardianName : '', 'Guardian Relationship':minor ? guardianRelationship : '', 'Nominee Start Date':now, 'Nominee Change Reason':reason, 'Nominee Change Reference':reason === 'Nominee deceased' ? deathReference + ' · Date of death: ' + deathDateText : (reason === 'Legal separation / divorce' ? legalReference : ''), 'Nominee Terms Accepted':memberTermsAccepted ? 'TRUE' : 'FALSE', 'Nominee Legal Declaration Accepted':String(form.nomineeLegalBindingAccepted) === 'true' ? 'TRUE' : 'FALSE', 'Nominee Verification Source':memberTermsAccepted ? 'MEMBER_SUBMISSION_AND_ADMIN_REVIEW' : 'SOCIETY_ADMIN_VERIFIED', 'Nomination Accepted Date':now, 'Remarks':(memberTermsAccepted ? 'Submitted by member and verified against Society and department office records by ' : 'Nominee values verified and entered by Society administrator against Society and department office records; member terms acceptance was not recorded. Verified by ') + (form.officeRecordsVerifiedBy || 'authorised Society officer') + '. Prior nominee rows are retained as inactive history.' };
  if (active) epfSetRecordFields_(table, active, { 'Nominee Status':'INACTIVE', 'Nominee End Date':now, 'Nominee Date of Death':reason === 'Nominee deceased' ? new Date(deathDateText + 'T00:00:00') : '', 'Nominee Change Reason':reason, 'Nominee Change Reference':changes['Nominee Change Reference'], 'Remarks':'Retained as prior nomination history; superseded after authorised Society review.' });
  epfAppendRecord_(APP_CONFIG.SHEETS.NOMINEES, Object.assign({}, changes, { 'Nominee ID':epfNewId_('NOM'), 'Nominee Share Percentage':share }));
  return { name:name, relationship:relationship, mobile:mobile, email:email };
}

function epfAgeOnDate_(birthDate, onDate) {
  const birth = new Date(birthDate), today = new Date(onDate);
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age;
}

function epfIsSpouseRelationship_(value) {
  return ['spouse','husband','wife','husbandwife'].indexOf(epfNormalize_(value)) >= 0;
}

function epfCanonicalMaritalStatus_(value) {
  const status = epfNormalize_(value);
  if (!status) return '';
  if (status === 'single' || status.indexOf('single') === 0 || status === 'unmarried' || status.indexOf('unmarried') === 0) return 'single';
  if (status.indexOf('widow') >= 0) return 'widowed';
  if (status.indexOf('divorc') >= 0) return 'divorced';
  if (status === 'married' || status.indexOf('married') === 0) return 'married';
  return status;
}

function epfValidateNomineeRelationshipForMaritalStatus_(maritalStatus, relationship) {
  const status = epfCanonicalMaritalStatus_(maritalStatus);
  const relation = epfNormalize_(relationship);
  const allowed = status === 'single' ? ['father','mother'] : (status === 'married' ? ['spouse','husband','wife','husbandwife'] : (status === 'widowed' || status === 'divorced' ? ['father','mother','son','daughter','brother','sister','other'] : []));
  if (!allowed.length) throw new Error('Select the member marital status recorded by the Society before submitting nominee details.');
  if (allowed.indexOf(relation) < 0) {
    if (status === 'single') throw new Error('For a single or unmarried member, select Father or Mother as nominee.');
    if (status === 'married') throw new Error('For a married member, the spouse must be entered as nominee.');
    throw new Error('Select an eligible nominee relationship and confirm the legal and office records for a divorced or widowed member.');
  }
  return true;
}

function epfValidateNomineeEmailAgainstMembers_(memberId, nomineeName, relationship, nomineeEmail, proposedMember) {
  const email = String(nomineeEmail || '').trim().toLowerCase();
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const member = proposedMember || epfGetMemberRecord_(memberId) || null;
  if (!member) throw new Error('The member record could not be verified.');
  const emailFields = ['Email ID','Email','Email Address','Registered Email','Registered Email ID'];
  const currentEmail = emailFields.map(function (field) { return String(epfReadCell_(member, field) || '').trim().toLowerCase(); }).find(Boolean) || '';
  if (email && currentEmail && email === currentEmail) throw new Error('A member cannot use their own registered email as their nominee email. Enter the nominee’s own email address.');
  const owners = members.filter(function (row) {
    return emailFields.some(function (field) { return String(epfReadCell_(row, field) || '').trim().toLowerCase() === email; });
  });
  if (!owners.length) return true;
  if (owners.length !== 1) throw new Error('This email is recorded for more than one member. Ask the Society to reconcile the email register.');
  const owner = owners[0];
  if (epfMemberIdMatches_(epfReadCell_(owner, 'Member ID'), memberId)) throw new Error('A member cannot use their own registered email as their nominee email.');
  const ownerStatus = epfNormalize_(epfReadCell_(owner, 'Membership Status'));
  const memberStatus = epfNormalize_(epfReadCell_(member, 'Membership Status'));
  if (ownerStatus !== 'active' || memberStatus !== 'active') throw new Error('A registered member email may be used by a nominee only when both spouses have active Society membership.');
  if (!epfIsSpouseRelationship_(relationship) || epfNormalize_(nomineeName) !== epfNormalize_(epfMemberFieldValue_(owner, ['Full Name','Member Name','Name']))) throw new Error('This email belongs to another Society member. It may be used here only for that active member’s spouse nominee, with the name matching the Society register.');
  return true;
}

function epfGetRegisteredLoanConsentDetails_(memberId, suretyMemberId) {
  const ss = epfGetSpreadsheet_();
  function records(sheetName) {
    const sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2) return [];
    const values = sh.getDataRange().getValues(), headers = values.shift().map(function (h) { return String(h).trim(); });
    return values.map(function (row) { const obj = {}; headers.forEach(function (h, i) { obj[h] = row[i]; }); return obj; });
  }
  const norm = function (v) { return String(v || '').trim().toLowerCase(); };
  const nomineeRow = records(APP_CONFIG.SHEETS.NOMINEES).find(function (r) {
    const status = norm(r['Nominee Status']);
    return norm(r['Member ID']) === norm(memberId) && (!status || status === 'active');
  });
  if (!nomineeRow) throw new Error('No active nominee is recorded for your member account. Ask the Society to update your nominee details before applying.');
  const suretyRow = records(APP_CONFIG.SHEETS.MEMBERS).find(function (r) {
    return norm(r['Member ID']) === norm(suretyMemberId) && norm(r['Membership Status']) === 'active';
  });
  if (!suretyRow) throw new Error('Enter the Member ID of an active Society member who has agreed to act as surety.');
  return {
    nominee: { name:nomineeRow['Nominee Name'], relationship:nomineeRow['Relationship'] || nomineeRow['Relationship to Member'], mobile:nomineeRow['Mobile Number'], email:nomineeRow['Email ID'] },
    surety: { memberId:suretyRow['Member ID'], name:suretyRow['Full Name'], mobile:suretyRow['Mobile Number'], email:suretyRow['Email ID'] }
  };
}

function validateLoanConsentDetails(token, nominee, surety) {
  const session = validateMemberSession(token);
  if (!session.success) return session;

  const ss = epfGetSpreadsheet_();

  function normalise(value) {
    return String(value || '').trim().toLowerCase();
  }

  function getRecords(sheetName) {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) throw new Error('Missing worksheet: ' + sheetName);

    const data = sheet.getDataRange().getValues();
    const headers = data.shift().map(h => String(h).trim());

    return data.map(row => {
      const record = {};
      headers.forEach((header, i) => record[header] = row[i]);
      return record;
    });
  }

  const nomineeRecords = getRecords(APP_CONFIG.SHEETS.NOMINEES);
  const memberRecords = getRecords(APP_CONFIG.SHEETS.MEMBERS);

  const nomineeMatch = nomineeRecords.some(record =>
    epfMemberIdMatches_(record['Member ID'], session.memberId) &&
    (!normalise(record['Nominee Status']) || normalise(record['Nominee Status']) === 'active') &&
    normalise(record['Nominee Name']) === normalise(nominee.name) &&
    normalise(record['Mobile Number']) === normalise(nominee.mobile) &&
    normalise(record['Email ID']) === normalise(nominee.email)
  );

  if (!nomineeMatch) {
    return {
      success: false,
      message: 'Nominee details do not match the existing Society records.'
    };
  }

  const suretyMatch = memberRecords.some(record =>
    normalise(record['Member ID']) === normalise(surety.memberId) &&
    normalise(record['Full Name']) === normalise(surety.name) &&
    normalise(record['Mobile Number']) === normalise(surety.mobile) &&
    normalise(record['Email ID']) === normalise(surety.email) &&
    normalise(record['Membership Status']) === 'active'
  );

  if (!suretyMatch) {
    return {
      success: false,
      message: 'Surety details do not match an active member record.'
    };
  }

  return {
    success: true,
    message: 'Nominee and surety details successfully verified.'
  };
}

function startLoanConsentOtp(token, applicationId, nominee, surety) {
  const validation = validateLoanConsentDetails(token, nominee, surety);
  if (!validation.success) return validation;

  const ss = epfGetSpreadsheet_();
  epfEnsureColumns_(APP_CONFIG.SHEETS.LOAN_CONSENTS, [
    'Consent ID','Application ID','Applicant Member ID','Consent Type','Contact Name','Relationship','Society Member ID',
    'Consent Proof URL','Contact Email','Member Match Status','OTP Hash','OTP Sent At','OTP Expiry At','OTP Attempts',
    'Consent Status','Consent Verified At','Consent Method','Created At','Remarks','OTP Verified At',
    'Consent Link Hash','Consent Link Expires At','Consent Link Status','Consent Link Verified At',
    'Consent Link Recipient Email','Consent Link Sent At'
  ]);
  const memberSheet = ss.getSheetByName('Members');
  const nomineeSheet = ss.getSheetByName('Nominees');

  const session = validateMemberSession(token);
  if (!session.success) return session;

  const memberData = memberSheet.getDataRange().getValues();
  const memberHeaders = memberData[0];
  const nomineeData = nomineeSheet.getDataRange().getValues();
  const nomineeHeaders = nomineeData[0];

  const memberCol = name => memberHeaders.indexOf(name);
  const nomineeCol = name => nomineeHeaders.indexOf(name);

  const suretyRecord = memberData.slice(1).find(row =>
    epfMemberIdMatches_(row[memberCol('Member ID')], surety.memberId) &&
    String(row[memberCol('Membership Status')] || '').trim().toLowerCase() === 'active'
  );

  const nomineeRecord = nomineeData.slice(1).find(row =>
    epfMemberIdMatches_(row[nomineeCol('Member ID')], session.memberId) &&
    (!String(row[nomineeCol('Nominee Status')] || '').trim() || String(row[nomineeCol('Nominee Status')] || '').trim().toLowerCase() === 'active') &&
    String(row[nomineeCol('Nominee Name')]).trim().toLowerCase() === String(nominee.name).trim().toLowerCase()
  );

  if (!suretyRecord || !nomineeRecord) {
    return { success: false, message: 'Registered consent contact not found.' };
  }

  const nomineeEmail = nomineeRecord[nomineeCol('Email ID')];
  const suretyEmail = suretyRecord[memberCol('Email ID')];

  if (!nomineeEmail || !suretyEmail) {
    return { success: false, message: 'Registered email address is missing.' };
  }
  const memberRecord = memberData.slice(1).find(row => String(row[memberCol('Member ID')]).trim() === String(session.memberId).trim());
  const memberEmail = memberRecord ? String(memberRecord[memberCol('Email ID')] || '').trim() : '';
  if (!memberEmail || memberEmail.indexOf('@') < 1) return { success:false, message:'Applicant member email address is missing from the Society register.' };

  try {
    epfSendLoanConsentCode_(session.memberId, applicationId, 'NOMINEE', nominee.name, '', nomineeEmail, nominee.relationship);
    epfSendLoanConsentCode_(session.memberId, applicationId, 'SURETY', surety.name, surety.memberId, suretyEmail, 'Surety');
    epfAppendRecord_(APP_CONFIG.SHEETS.LOAN_CONSENTS, {
      'Consent ID':Utilities.getUuid(), 'Application ID':applicationId, 'Applicant Member ID':session.memberId,
      'Consent Type':'MEMBER', 'Contact Name':String(memberRecord[memberCol('Full Name')] || ''),
      'Society Member ID':session.memberId, 'Contact Email':memberEmail, 'Member Match Status':'MATCHED',
      'Consent Status':'OTP_NOT_REQUIRED', 'Consent Method':'EMAIL_LINK', 'Created At':new Date(),
      'Consent Link Hash':'', 'Consent Link Expires At':'', 'Consent Link Status':'',
      'Consent Link Verified At':'', 'Consent Link Recipient Email':'', 'Consent Link Sent At':''
    });

    return {
      success: true,
      message: 'Separate nominee and surety OTPs have been sent to their registered email addresses.'
    };
  } catch (error) {
    return {
      success: false,
      message: 'OTP notification could not be completed: ' + error.message
    };
  }
}

// One row in Loan Consents and one email with a fresh code (valid 10 minutes).
function epfSendLoanConsentCode_(applicantId, applicationId, type, name, memberId, email, relationship) {
  const otp = epfNewOtpCode_();
  const salt = Utilities.getUuid();
  const hash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    otp + salt
  ).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');

  const now = new Date();
  const expiry = new Date(now.getTime() + 10 * 60 * 1000);

  epfAppendRecord_(APP_CONFIG.SHEETS.LOAN_CONSENTS, {
    'Consent ID':Utilities.getUuid(), 'Application ID':applicationId, 'Applicant Member ID':applicantId,
    'Consent Type':type, 'Contact Name':name, 'Relationship':relationship || '', 'Society Member ID':memberId || '',
    'Contact Email':email, 'Member Match Status':'MATCHED', 'OTP Hash':hash + ':' + salt,
    'OTP Sent At':now, 'OTP Expiry At':expiry, 'OTP Attempts':0, 'Consent Status':'OTP_SENT',
    'Consent Method':'EMAIL', 'Created At':now, 'OTP Verified At':'', 'Consent Link Hash':'',
    'Consent Link Expires At':'', 'Consent Link Status':'', 'Consent Link Verified At':'',
    'Consent Link Recipient Email':'', 'Consent Link Sent At':'', 'Remarks':''
  });

  epfSendSocietyEmail_({
    now: true,
    to: email,
    subject: 'Loan Application – Consent Verification',
    body:
      'Dear ' + name + ',\n\n' +
      'An OTP has been generated to verify your consent for a loan application submitted to ' +
      APP_CONFIG.SOCIETY_NAME + '.\n\n' +
      'Your OTP is: ' + otp + '\n\n' +
      'This OTP is valid for 10 minutes and can be used only once.\n' +
      'After OTP verification, you will receive a copy of the application and a separate link to record your consent. Provide the OTP to the applicant only if you are willing to review that application. Do not share it with anyone else.\n\n' +
      'If you did not expect this request, please contact the Society.'
  });
}

// The member's own application that still waits for the nominee's and surety's codes.
function epfLoanWaitingForCodes_(memberId, applicationId) {
  const id = String(applicationId || '').trim();
  const row = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (r) {
    return String(epfReadCell_(r, 'Application ID') || '').trim() === id && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId);
  });
  if (!row) throw new Error('This application was not found for your member account.');
  if (epfNormalize_(epfReadCell_(row, 'Application Status')) !== 'pendingconsent') throw new Error('This application no longer waits for the nominee and surety codes. Open Track Loan Application to see its stage.');
  return row;
}

// Track Loan Application -> "Send new codes": the earlier codes were lost or are
// over. Only the person whose code is not yet verified gets a new one, and the
// new code replaces the earlier one.
function epfMemberResendLoanConsentCodes(token, applicationId) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const row = epfLoanWaitingForCodes_(session.memberId, applicationId), id = String(epfReadCell_(row, 'Application ID') || '').trim();
    const rows = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records.filter(function (r) {
      return String(epfReadCell_(r, 'Application ID') || '').trim() === id && ['nominee', 'surety'].indexOf(epfNormalize_(epfReadCell_(r, 'Consent Type'))) >= 0;
    });
    const sent = rows.map(function (r) { return new Date(epfReadCell_(r, 'OTP Sent At')).getTime(); }).filter(function (n) { return n > 0; }), now = Date.now();
    if (sent.some(function (n) { return now - n < 60000; })) return { success:false, message:'Codes were sent less than a minute ago. Please wait one minute, then try again.' };
    if (sent.filter(function (n) { return now - n < 24 * 60 * 60000; }).length >= 12) return { success:false, message:'Too many codes were sent for this application today. Please try again tomorrow, or contact the Society office.' };
    const verified = checkLoanConsentCompletion(token, id);
    if (verified.nomineeConsent && verified.suretyConsent) return { success:true, nomineeConsent:true, suretyConsent:true, message:'Both codes are already verified. Send the consent links now.' };
    const contacts = epfGetRegisteredLoanConsentDetails_(session.memberId, epfReadCell_(row, 'Surety Member ID'));
    if (!rows.length) {
      const first = startLoanConsentOtp(token, id, contacts.nominee, contacts.surety);
      return Object.assign({ nomineeConsent:false, suretyConsent:false }, first);
    }
    const valid = validateLoanConsentDetails(token, contacts.nominee, contacts.surety);
    if (!valid.success) return valid;
    const to = [];
    if (!verified.nomineeConsent) { epfSendLoanConsentCode_(session.memberId, id, 'NOMINEE', contacts.nominee.name, '', contacts.nominee.email, contacts.nominee.relationship); to.push('nominee'); }
    if (!verified.suretyConsent) { epfSendLoanConsentCode_(session.memberId, id, 'SURETY', contacts.surety.name, contacts.surety.memberId, contacts.surety.email, 'Surety'); to.push('surety'); }
    return { success:true, nomineeConsent:verified.nomineeConsent, suretyConsent:verified.suretyConsent,
      message:'A new code was sent to the registered email of the ' + to.join(' and the ') + '. It is valid for 10 minutes. The earlier code no longer works.' };
  } catch (error) {
    return { success:false, message:error && error.message || 'New codes could not be sent.' };
  } finally { lock.releaseLock(); }
}

function verifyLoanConsentOtp(token, applicationId, consentType, enteredOtp) {
  const session = validateMemberSession(token);
  if (!session.success) return session;

  const sheet = epfGetSpreadsheet_()
    .getSheetByName('Loan Consents');

  const data = sheet.getDataRange().getValues();
  const headers = data[0];

  const col = name => headers.indexOf(name);
  const rowIndex = data.findLastIndex((row, index) =>
    index > 0 &&
    String(row[col('Application ID')]) === String(applicationId) &&
    String(row[col('Applicant Member ID')]) === String(session.memberId) &&
    String(row[col('Consent Type')]).toUpperCase() === String(consentType).toUpperCase()
  );

  if (rowIndex < 1) {
    return { success: false, message: 'Consent OTP record not found.' };
  }

  const row = data[rowIndex];
  const statusCol = col('Consent Status');
  const attemptsCol = col('OTP Attempts');
  const attempts = Number(row[attemptsCol]) || 0;

  if (String(row[statusCol]) !== 'OTP_SENT') {
    return { success: false, message: 'OTP already used or consent is not pending.' };
  }

  if (attempts >= 5) {
    sheet.getRange(rowIndex + 1, statusCol + 1).setValue('FAILED');
    return { success: false, message: 'Maximum OTP attempts exceeded.' };
  }

  const expiry = new Date(row[col('OTP Expiry At')]);

  if (new Date() > expiry) {
    sheet.getRange(rowIndex + 1, statusCol + 1).setValue('EXPIRED');
    return { success: false, message: 'OTP has expired. Request a new OTP.' };
  }

  sheet.getRange(rowIndex + 1, attemptsCol + 1).setValue(attempts + 1);

  const stored = String(row[col('OTP Hash')] || '').split(':');

  if (stored.length !== 2) {
    return { success: false, message: 'Invalid OTP record.' };
  }

  const salt = stored[1];
  const calculatedHash = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(enteredOtp).trim() + salt
  ).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');

  if (calculatedHash !== stored[0]) {
    return { success: false, message: 'Incorrect OTP. Please try again.' };
  }

  sheet.getRange(rowIndex + 1, statusCol + 1).setValue('OTP_VERIFIED');
  const otpVerifiedCol = col('OTP Verified At') >= 0 ? col('OTP Verified At') : col('Consent Verified At');
  if (otpVerifiedCol >= 0) sheet.getRange(rowIndex + 1, otpVerifiedCol + 1).setValue(new Date());

  return {
    success: true,
    message: consentType + ' email OTP verified. The application and consent link will be emailed next.'
  };
}


function checkLoanConsentCompletion(token, applicationId) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const records = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records.filter(function (row) {
    return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim() &&
      String(epfReadCell_(row, 'Applicant Member ID')).trim() === String(session.memberId).trim();
  });
  const statusFor = function (type) {
    const matching = records.filter(function (record) { return epfNormalize_(epfReadCell_(record, 'Consent Type')) === epfNormalize_(type); });
    const row = matching.length ? matching[matching.length - 1] : null;
    return row ? epfNormalize_(epfReadCell_(row, 'Consent Status')) : '';
  };
  const nomineeOtpVerified = ['otpverified','consentverified'].indexOf(statusFor('NOMINEE')) >= 0;
  const suretyOtpVerified = ['otpverified','consentverified'].indexOf(statusFor('SURETY')) >= 0;
  const linkConsentState = epfLoanEmailConsentState_(applicationId, session.memberId);
  const memberLinkConsent = linkConsentState.member.confirmed;
  const nomineeLinkConsent = linkConsentState.nominee.confirmed;
  const suretyLinkConsent = linkConsentState.surety.confirmed;
  const allLinksConsented = memberLinkConsent && nomineeLinkConsent && suretyLinkConsent;
  return {
    success:true,
    nomineeConsent:nomineeOtpVerified,
    suretyConsent:suretyOtpVerified,
    otpNomineeVerified:nomineeOtpVerified,
    otpSuretyVerified:suretyOtpVerified,
    memberLinkConsent:memberLinkConsent,
    nomineeLinkConsent:nomineeLinkConsent,
    suretyLinkConsent:suretyLinkConsent,
    allConsentsVerified:allLinksConsented,
    message:allLinksConsented ? 'The member, nominee and surety have all recorded consent.' : 'The application is waiting for the member, nominee and surety to click their consent links.'
  };
}

function epfCreateLoanApplicationConsentPdf_(application, member, nominee, surety) {
  const applicationId = String(epfReadCell_(application, 'Application ID') || '');
  const doc = epfDocumentCreate_('Loan Application – ' + applicationId);
  const body = doc.getBody();
  const amount = Number(epfReadCell_(application, 'Requested Loan Amount')) || 0;
  const festival = epfNormalize_(epfReadCell_(application, 'Loan Type')) === 'festivaladvance';
  body.appendParagraph(APP_CONFIG.SOCIETY_NAME).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('Member Loan Application').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendParagraph('Application ID: ' + applicationId);
  body.appendParagraph('Application date: ' + Utilities.formatDate(new Date(epfReadCell_(application, 'Application Date') || new Date()), Session.getScriptTimeZone(), 'dd-MMM-yyyy'));
  body.appendParagraph('Applicant: ' + String(epfReadCell_(member, 'Full Name') || '') + ' (' + String(epfReadCell_(application, 'Member ID') || '') + ')');
  body.appendParagraph('Loan type: ' + String(epfReadCell_(application, 'Loan Type') || ''));
  body.appendParagraph('Purpose: ' + String(epfReadCell_(application, 'Loan Purpose') || (festival ? 'Not applicable for Festival Advance' : 'Not provided')));
  body.appendParagraph('Requested amount: ₹' + amount.toLocaleString('en-IN') + (festival ? ' principal; one-time repayment ₹24,000 between day 45 and day 48' : ''));
  const term = Number(epfReadCell_(application, 'Repayment Period (Months)')) || 0;
  body.appendParagraph('Repayment term: ' + (festival ? 'One-time Festival Advance repayment; no monthly EMI term' : (term ? term + ' months' : 'Not provided')));
  if (!festival && epfLoanPolicyRecord_(application)) {
    body.appendParagraph('Consolidated amount for repayment: ₹' + Number(epfReadCell_(application, 'Consolidated Loan Amount') || 0).toLocaleString('en-IN'));
    body.appendParagraph((epfIsDepositLoan_(application) ? 'One payment on the last day, about ₹' : 'Indicative monthly EMI under existing rules: ₹') + Number(epfReadCell_(application, 'Calculated Monthly EMI') || 0).toLocaleString('en-IN') + '; subject to Society sanction.');
    body.appendParagraph('Salary month: ' + String(epfReadCell_(application, 'Salary Month at Application') || 'Requires confirmation'));
  } else if (!festival && amount > 0 && term > 0) {
    const monthlyRate = 8 / 1200;
    const estimatedEmi = Math.max(100, Math.round((amount * monthlyRate / (1 - Math.pow(1 + monthlyRate, -term))) / 100) * 100);
    body.appendParagraph('Indicative EMI: ₹' + estimatedEmi.toLocaleString('en-IN') + ' per month at 8% p.a., rounded to the nearest ₹100; final EMI is subject to Society sanction.');
  }
  body.appendParagraph('Basic salary per month: ₹' + (Number(epfReadCell_(application, 'Basic Salary at Application')) || 0).toLocaleString('en-IN'));
  body.appendParagraph('Salary slip: ' + (epfReadCell_(application, 'Salary Slip URL') ? 'Uploaded to Society records' : 'Not recorded'));
  body.appendParagraph('Pending departmental case / financial misappropriation declaration: ' + String(epfReadCell_(application, 'Combined Case or Misappropriation Declaration') || epfReadCell_(application, 'Financial Misappropriation Declaration') || 'Not provided'));
  const caseDetails = epfReadCell_(application, 'Pending Department Cases') || epfReadCell_(application, 'Financial Misappropriation Declaration');
  if (caseDetails && epfNormalize_(caseDetails) !== 'no') body.appendParagraph('Declaration details: ' + String(caseDetails));
  body.appendParagraph('Other bank loans and purpose: ' + String(epfReadCell_(application, 'Other Bank Loans and Purpose') || 'Not provided'));
  body.appendParagraph('Society records used for preliminary eligibility').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  body.appendParagraph('Eligibility amount at application: ₹' + (Number(epfReadCell_(application, 'Eligibility Amount')) || 0).toLocaleString('en-IN'));
  body.appendParagraph('Share credit: ₹' + (Number(epfReadCell_(application, 'Share Credit at Application')) || 0).toLocaleString('en-IN'));
  const existingLoans = epfGetMemberLoans_(epfReadCell_(application, 'Member ID'));
  const regularLoans = existingLoans.filter(function (loan) { return !epfIsFestivalLoan_(loan); });
  const festivalLoans = existingLoans.filter(epfIsFestivalLoan_);
  body.appendParagraph('Existing regular loan accounts').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  if (regularLoans.length) regularLoans.forEach(function (loan) {
    body.appendParagraph(String(epfReadCell_(loan, 'Loan Account ID') || 'Loan') + ' · ' + String(epfReadCell_(loan, 'Loan Type') || '') + ' · outstanding ₹' + epfLoanOutstandingAmount_(loan).toLocaleString('en-IN') + ' · EMI ₹' + (Number(epfReadCell_(loan, 'EMI Amount')) || 0).toLocaleString('en-IN') + ' · term ' + (Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 0) + ' months');
  });
  else body.appendParagraph('No open regular loan accounts.');
  body.appendParagraph('Festival Advance accounts (tracked separately)').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  if (festivalLoans.length) festivalLoans.forEach(function (loan) {
    body.appendParagraph(String(epfReadCell_(loan, 'Loan Account ID') || 'Festival Advance') + ' · outstanding ₹' + epfLoanOutstandingAmount_(loan).toLocaleString('en-IN') + ' · excluded from regular-loan eligibility deduction and monthly EMI totals');
  });
  else body.appendParagraph('No open Festival Advance accounts.');
  body.appendParagraph('Nominee: ' + String(nominee.name || '') + (nominee.relationship ? ' (' + nominee.relationship + ')' : '') + ' · ' + String(nominee.email || ''));
  body.appendParagraph('Surety: ' + String(surety.name || '') + ' (' + String(surety.memberId || '') + ') · ' + String(surety.email || ''));
  body.appendParagraph('Consent process').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  body.appendParagraph(epfEzIs_(application) ? 'Smart Loan: the member submitted this application with an email code' + (surety.memberId ? ', after the surety confirmed by email and the nominee was informed' : nominee.email ? ', after the nominee was informed by email' : '') + '. This copy is not a sanction or promise of a loan.' : 'This copy is being sent to the member, nominee and surety for review. Each recipient must use the individual consent link in their email and affirm consent. The application will be sent for Society scrutiny only after all three confirmations. This copy is not a sanction or promise of a loan.');
  body.appendParagraph('The Employees’ Provident Fund Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025');
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
  const pdf = folder.createFile(DriveApp.getFileById(doc.getId()).getAs(MimeType.PDF).setName('Loan Application – ' + applicationId + '.pdf'));
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdf;
}

function epfLoanConsentTokenHash_(token, salt) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token || '').trim().toLowerCase() + String(salt || '').trim())
    .map(function (byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
}

function epfFindLoanConsentByLinkToken_(token) {
  const consentTable = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true);
  const value = String(token || '').trim();
  if (!value) return null;
  for (let i = consentTable.records.length - 1; i >= 0; i -= 1) {
    const row = consentTable.records[i];
    const stored = String(epfReadCell_(row, 'Consent Link Hash') || '').trim().split(':').map(function (part) { return String(part || '').trim(); });
    if (stored.length === 2 && epfLoanConsentTokenHash_(value, stored[1]) === stored[0].toLowerCase()) return { table:consentTable, row:row };
  }
  return null;
}

function getLoanEmailConsentInfo(token) {
  const match = epfFindLoanConsentByLinkToken_(token);
  if (!match) return { success:false, message:'This consent link is invalid. Ask the member to request a new link from the Society.' };
  const row = match.row;
  const status = epfNormalize_(epfReadCell_(row, 'Consent Link Status'));
  const expiry = new Date(epfReadCell_(row, 'Consent Link Expires At'));
  if (status === 'consentverified') return { success:true, alreadyConsented:true, name:epfReadCell_(row, 'Contact Name'), role:epfReadCell_(row, 'Consent Type'), message:'Your consent was already recorded.' };
  if (status !== 'pending' || isNaN(expiry.getTime()) || Date.now() > expiry.getTime()) return { success:false, message:'This consent link has expired or is no longer active. Ask the member to request a new link.' };
  const appTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true);
  const application = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(epfReadCell_(row, 'Application ID')).trim(); });
  if (!application) return { success:false, message:'The linked loan application could not be found. Contact the Society.' };
  const member = epfGetMemberRecord_(epfReadCell_(application, 'Member ID')) || {};
  return {
    success:true, alreadyConsented:false,
    name:String(epfReadCell_(row, 'Contact Name') || ''),
    role:String(epfReadCell_(row, 'Consent Type') || ''),
    memberName:String(epfReadCell_(member, 'Full Name') || ''),
    memberId:String(epfReadCell_(application, 'Member ID') || ''),
    applicationId:String(epfReadCell_(application, 'Application ID') || ''),
    loanType:String(epfReadCell_(application, 'Loan Type') || ''),
    purpose:String(epfReadCell_(application, 'Loan Purpose') || ''),
    amount:Number(epfReadCell_(application, 'Requested Loan Amount')) || 0,
    term:String(epfReadCell_(application, 'Repayment Period (Months)') || ''),
    expiresAt:expiry.toISOString()
  };
}

function submitLoanEmailConsent(token) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let completedApplicationId = '';
  try {
    const match = epfFindLoanConsentByLinkToken_(token);
    if (!match) return { success:false, message:'This consent link is invalid. Ask the member to request a new link from the Society.' };
    const row = match.row;
    const consentType = epfNormalize_(epfReadCell_(row, 'Consent Type'));
    if (['member','nominee','surety'].indexOf(consentType) < 0) return { success:false, message:'This consent link is not assigned to a valid application party.' };
    const status = epfNormalize_(epfReadCell_(row, 'Consent Link Status'));
    if (status === 'consentverified') return { success:true, alreadyConsented:true, message:'Your consent was already recorded.' };
    const expiry = new Date(epfReadCell_(row, 'Consent Link Expires At'));
    if (status !== 'pending' || isNaN(expiry.getTime()) || Date.now() > expiry.getTime()) {
      epfSetRecordFields_(match.table, row, { 'Consent Link Status':'EXPIRED' });
      return { success:false, message:'This consent link has expired. Ask the member to request a new one.' };
    }
    const applicationId = String(epfReadCell_(row, 'Application ID') || '').trim();
    epfSetRecordFields_(match.table, row, {
      'Consent Link Status':'CONSENT_VERIFIED', 'Consent Link Verified At':new Date(),
      'Consent Status':'CONSENT_VERIFIED', 'Consent Verified At':new Date()
    });
    const allRecords = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records.filter(function (record) {
      return String(epfReadCell_(record, 'Application ID')).trim() === applicationId;
    });
    const consented = function (type) {
      return allRecords.some(function (record) { return epfNormalize_(epfReadCell_(record, 'Consent Type')) === type && epfNormalize_(epfReadCell_(record, 'Consent Link Status')) === 'consentverified'; });
    };
    if (consented('member') && consented('nominee') && consented('surety')) {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Application Status','Review Notes']);
      const application = appTable.records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === applicationId; });
      if (application && epfNormalize_(epfReadCell_(application, 'Application Status')) !== 'pendingsocietyscrutiny') {
        epfSetRecordFields_(appTable, application, { 'Application Status':'PENDING_SOCIETY_SCRUTINY', 'Review Notes':'Member, nominee and surety email-link consents recorded. Ready for Society scrutiny.' });
        completedApplicationId = applicationId;
      }
    }
    return { success:true, message:completedApplicationId ? 'Your consent has been recorded. All three parties have now confirmed, and the application has been sent to the Society for scrutiny.' : 'Your consent has been recorded. The application will move to the Society after the other two parties confirm.' };
  } finally {
    lock.releaseLock();
    if (completedApplicationId) {
      try { epfSendSecretaryLoanApplicationNotice_(completedApplicationId); }
      catch (error) { Logger.log('Secretary notice failed for ' + completedApplicationId + ': ' + error.message); }
    }
  }
}

function epfSendSecretaryLoanApplicationNotice_(applicationId) {
  const settingsSheet = epfGetSpreadsheet_().getSheetByName('Society Settings');
  if (!settingsSheet) throw new Error('Society Settings sheet is missing.');
  const settings = settingsSheet.getDataRange().getValues();
  const setting = settings.slice(1).find(function (row) { return String(row[1]).trim() === 'SECRETARY_EMAIL' && String(row[6]).trim().toLowerCase() === 'active'; });
  const secretaryEmail = String(setting && setting[2] || '').trim();
  const app = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (record) { return String(epfReadCell_(record, 'Application ID')).trim() === String(applicationId).trim(); });
  if (!app) throw new Error('Loan application record not found.');
  const notice = epfAdmin1SubmissionAlert_({
    category:'Loan application – all party consents completed', memberId:String(epfReadCell_(app, 'Member ID') || ''),
    reference:String(applicationId) + ':all-consents', status:'Pending Society scrutiny',
    submitted:{ loanType:epfReadCell_(app, 'Loan Type'), purpose:epfReadCell_(app, 'Loan Purpose'), requestedAmount:epfReadCell_(app, 'Requested Loan Amount') },
    queue:'Loan Verification', alsoTo:secretaryEmail
  });
  if (!notice.sent) throw new Error('No Admin-1 or secretary email alert could be sent.');
}

function epfRenderLoanEmailConsentPage_(token) {
  const rawToken = String(token || '').trim();
  const safeToken = /^[A-Fa-f0-9]{64}$/.test(rawToken) ? rawToken : '';
  const html = '<!doctype html><html><head><base target="_top"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>Loan Application Consent</title><style>body{font-family:Arial,sans-serif;background:#eef3fa;color:#12325b;margin:0;padding:24px}.card{max-width:620px;margin:30px auto;background:#fff;border-radius:16px;padding:26px;box-shadow:0 8px 28px #17355b22}h1{font-size:22px;color:#0b376e}p{line-height:1.5}.details{background:#f3f6fa;border-radius:10px;padding:14px;margin:18px 0}.check{display:flex;gap:10px;align-items:flex-start;margin:18px 0}.button{background:#075fbd;color:white;border:0;border-radius:9px;padding:13px 18px;font-weight:bold;cursor:pointer}.button:disabled{opacity:.5;cursor:wait}.message{margin-top:14px;color:#184b27}.error{color:#a52323}</style></head><body><main class="card"><h1>EPF Society Loan Application Consent</h1><p id="intro">Checking this individual consent link…</p><div id="details" class="details" hidden></div><label id="consentCheck" class="check" hidden><input id="confirm" type="checkbox"><span id="consentText"></span></label><button id="submit" class="button" type="button" disabled hidden>Confirm consent</button><p id="message" class="message" role="status"></p></main><script>var consentToken=' + JSON.stringify(safeToken) + ';var info=null;function fail(msg){var n=document.getElementById("message");n.textContent=msg;n.className="message error";}google.script.run.withSuccessHandler(function(r){if(!r||!r.success){document.getElementById("intro").textContent="Consent link unavailable.";fail(r&&r.message?r.message:"Could not load application details.");return;}info=r;document.getElementById("intro").textContent=r.alreadyConsented?"Your consent has already been recorded.":"Review the application details below before recording your consent.";if(r.alreadyConsented)return;var d=document.getElementById("details");d.hidden=false;d.textContent="Application "+r.applicationId+" · "+r.loanType+" · Member "+r.memberName+" ("+r.memberId+") · Requested ₹"+Number(r.amount||0).toLocaleString("en-IN")+(r.purpose?" · Purpose: "+r.purpose:"")+(r.term?" · Term: "+r.term+" months":" · Festival Advance: one-time repayment");var role=String(r.role||"").toUpperCase();document.getElementById("consentText").textContent=role==="SURETY"?"I have reviewed this loan application and consent to act as surety for this application. I understand the Society may contact me for verification.":role==="NOMINEE"?"I have reviewed this loan application and consent to the nominee-related processing and verification requested for this application.":"I have reviewed this loan application and confirm my request to submit it to the Society for scrutiny.";document.getElementById("consentCheck").hidden=false;document.getElementById("submit").hidden=false;}).withFailureHandler(function(e){fail(e&&e.message?e.message:"Could not load application details.");}).getLoanEmailConsentInfo(consentToken);document.getElementById("confirm").addEventListener("change",function(){document.getElementById("submit").disabled=!this.checked;});document.getElementById("submit").addEventListener("click",function(){var b=this;b.disabled=true;document.getElementById("message").textContent="Recording your consent…";google.script.run.withSuccessHandler(function(r){if(r&&r.success){document.getElementById("message").textContent=r.message||"Consent recorded.";document.getElementById("message").className="message";document.getElementById("consentCheck").hidden=true;b.hidden=true;}else{fail(r&&r.message?r.message:"Consent could not be recorded.");b.disabled=false;}}).withFailureHandler(function(e){fail(e&&e.message?e.message:"Consent could not be recorded.");b.disabled=false;}).submitLoanEmailConsent(consentToken);});</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Loan Application Consent');
}


function notifySecretaryLoanApplication(token, applicationId, forceResend) {
  const issueLock = LockService.getScriptLock();
  issueLock.waitLock(30000);
  try {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Application ID','Member ID','Application Status','Review Notes','Application PDF URL','Consent Links Sent At','Consent Links Dispatch Status','Consent Links Dispatch Error']);
  const application = appTable.records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim() && String(epfReadCell_(row, 'Member ID')).trim() === String(session.memberId).trim(); });
  if (!application) return { success:false, message:'Loan application record not found for this member.' };
  if (epfNormalize_(epfReadCell_(application, 'Application Status')) === 'pendingsocietyscrutiny') return { success:true, message:'All three consent links have been completed and the Society has been notified.' };
  const consents = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records.filter(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim() && String(epfReadCell_(row, 'Applicant Member ID')).trim() === String(session.memberId).trim(); });
  const roleRow = function (type) { return consents.slice().reverse().find(function (row) { return epfNormalize_(epfReadCell_(row, 'Consent Type')) === epfNormalize_(type); }); };
  const nomineeRow = roleRow('NOMINEE'), suretyRow = roleRow('SURETY');
  let memberRow = roleRow('MEMBER');
  if (!nomineeRow || !suretyRow || ['otpverified','consentverified'].indexOf(epfNormalize_(epfReadCell_(nomineeRow, 'Consent Status'))) < 0 || ['otpverified','consentverified'].indexOf(epfNormalize_(epfReadCell_(suretyRow, 'Consent Status'))) < 0) return { success:false, message:'Verify both nominee and surety email OTPs before sending the application for three-party consent.' };
  const member = epfGetMemberRecord_(session.memberId);
  const memberEmail = String(epfReadCell_(member, 'Email ID') || '').trim();
  const nomineeEmail = String(epfReadCell_(nomineeRow, 'Contact Email') || '').trim();
  const suretyEmail = String(epfReadCell_(suretyRow, 'Contact Email') || '').trim();
  if ([memberEmail,nomineeEmail,suretyEmail].some(function (email) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); })) return { success:false, message:'A registered member, nominee or surety email address is missing or invalid.' };
  const serviceUrl = ScriptApp.getService().getUrl();
  if (!serviceUrl) return { success:false, message:'The web app deployment URL is unavailable. Deploy the web app, then retry sending consent links.' };
  const linkTable = epfEnsureColumns_(APP_CONFIG.SHEETS.LOAN_CONSENTS, ['OTP Verified At','Consent Link Hash','Consent Link Expires At','Consent Link Status','Consent Link Verified At','Consent Link Recipient Email','Consent Link Sent At','Consent Link Dispatch Status','Consent Link Dispatch Error']);
  if (!memberRow) {
    const memberValues = { 'Consent ID':Utilities.getUuid(), 'Application ID':applicationId, 'Applicant Member ID':session.memberId, 'Consent Type':'MEMBER', 'Contact Name':String(epfReadCell_(member, 'Full Name') || 'Member'), 'Society Member ID':session.memberId, 'Contact Email':memberEmail, 'Member Match Status':'MATCHED', 'Consent Status':'OTP_NOT_REQUIRED', 'Consent Method':'EMAIL_LINK', 'Created At':new Date(), 'Consent Link Hash':'', 'Consent Link Expires At':'', 'Consent Link Status':'', 'Consent Link Verified At':'', 'Consent Link Recipient Email':'', 'Consent Link Sent At':'' };
    const appended = epfAppendRecordUnlocked_(APP_CONFIG.SHEETS.LOAN_CONSENTS, memberValues);
    memberRow = Object.assign({ _rowNumber:appended.rowNumber }, memberValues);
  }
  let pdfFile;
  const existingPdfUrl = String(epfReadCell_(application, 'Application PDF URL') || '').trim();
  const pdfIdMatch = existingPdfUrl.match(/[-\w]{20,}/);
  if (pdfIdMatch) {
    try { pdfFile = DriveApp.getFileById(pdfIdMatch[0]); } catch (ignore) {}
  }
  if (!pdfFile) {
    const nominee = { name:epfReadCell_(nomineeRow, 'Contact Name'), relationship:epfReadCell_(nomineeRow, 'Relationship'), email:nomineeEmail };
    const surety = { memberId:epfReadCell_(suretyRow, 'Society Member ID'), name:epfReadCell_(suretyRow, 'Contact Name'), email:suretyEmail };
    pdfFile = epfCreateLoanApplicationConsentPdf_(application, member, nominee, surety);
    epfSetRecordFields_(appTable, application, { 'Application PDF URL':pdfFile.getUrl() });
  }
  const now = new Date();
  const expiry = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const parties = [
    { type:'MEMBER', row:memberRow, email:memberEmail, name:String(epfReadCell_(member, 'Full Name') || 'Member') },
    { type:'NOMINEE', row:nomineeRow, email:nomineeEmail, name:String(epfReadCell_(nomineeRow, 'Contact Name') || 'Nominee') },
    { type:'SURETY', row:suretyRow, email:suretyEmail, name:String(epfReadCell_(suretyRow, 'Contact Name') || 'Surety') }
  ];
  const pendingParties = parties.filter(function (party) { return epfNormalize_(epfReadCell_(party.row, 'Consent Link Status')) !== 'consentverified'; });
  if (!pendingParties.length) return { success:true, message:'All three parties have already recorded consent.' };
  const linkAcceptedByMailService = function (party) {
    const oldExpiry = new Date(epfReadCell_(party.row, 'Consent Link Expires At'));
    return epfNormalize_(epfReadCell_(party.row, 'Consent Link Status')) === 'pending' &&
      epfNormalize_(epfReadCell_(party.row, 'Consent Link Dispatch Status')) === 'senttomailservice' &&
      String(epfReadCell_(party.row, 'Consent Link Recipient Email') || '').trim().toLowerCase() === party.email.toLowerCase() &&
      !isNaN(oldExpiry.getTime()) && oldExpiry.getTime() > now.getTime();
  };
  const allLinksAccepted = pendingParties.every(linkAcceptedByMailService);
  if (allLinksAccepted && !forceResend) return { success:true, message:'The mail service previously accepted the individual consent emails. This does not confirm inbox delivery. If a recipient cannot find a link, check spam/junk or use Send consent links again.' };
  const outgoing = [];
  pendingParties.forEach(function (party) {
    if (epfNormalize_(epfReadCell_(party.row, 'Consent Link Status')) === 'consentverified') return;
    if (!forceResend && linkAcceptedByMailService(party)) return;
    const oneTimeToken = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    const salt = Utilities.getUuid();
    const url = serviceUrl + '?loanConsent=' + encodeURIComponent(oneTimeToken);
    const tokenHash = epfLoanConsentTokenHash_(oneTimeToken, salt) + ':' + salt;
    epfSetRecordFields_(linkTable, party.row, {
      'Consent Link Hash':tokenHash,
      'Consent Link Expires At':expiry, 'Consent Link Status':'PENDING',
      'Consent Link Recipient Email':party.email, 'Consent Link Sent At':'',
      'Consent Link Dispatch Status':'QUEUED', 'Consent Link Dispatch Error':''
    });
    const savedConsent = epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, true).records.find(function (row) {
      return row._rowNumber === party.row._rowNumber;
    });
    if (!savedConsent || String(epfReadCell_(savedConsent, 'Consent Link Hash') || '').trim() !== tokenHash || epfNormalize_(epfReadCell_(savedConsent, 'Consent Link Status')) !== 'pending') {
      throw new Error('The consent token could not be verified in the Society register, so no mismatched link was emailed. Please retry once.');
    }
    outgoing.push({ party:party, url:url });
  });
  const refreshedApp = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (row) { return String(epfReadCell_(row, 'Application ID')).trim() === String(applicationId).trim(); });
  const dispatchFailures = [];
  outgoing.forEach(function (item) {
    try { epfAddViewer_(pdfFile, item.party.email); } catch (ignore) {}
    const body = 'Dear ' + item.party.name + ',\n\n' +
      'The attached loan application is submitted by ' + String(epfReadCell_(member, 'Full Name') || session.memberId) + ' (' + session.memberId + '). Please review the application.\n\n' +
      'Application ID: ' + applicationId + '\n' +
      'Consent link (valid for 7 days and intended only for you):\n' + item.url + '\n\n' +
      'Open the link, review the summary, tick the confirmation and press “Confirm consent”. For security, do not forward the link. If you do not agree, do not confirm and contact the Society.\n\n' +
      'The application will be sent for Society scrutiny only after the member, nominee and surety have each recorded consent. This application copy is not a sanction letter.\n\n' +
      'Yours faithfully,\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025';
    try {
      epfSendSocietyEmail_({ now:true, to:item.party.email, subject:'Review and consent: Loan Application ' + applicationId, body:body, attachments:[pdfFile.getBlob()] });
      epfSetRecordFields_(linkTable, item.party.row, { 'Consent Link Dispatch Status':'SENT_TO_MAIL_SERVICE', 'Consent Link Dispatch Error':'', 'Consent Link Sent At':new Date() });
    } catch (mailError) {
      const errorText = epfLimit_(mailError && mailError.message ? mailError.message : 'Mail service rejected the request.', 500, 'Email error');
      epfSetRecordFields_(linkTable, item.party.row, { 'Consent Link Dispatch Status':'FAILED', 'Consent Link Dispatch Error':errorText, 'Consent Link Sent At':'' });
      dispatchFailures.push(item.party.type);
    }
  });
  const appUpdates = { 'Application Status':'PENDING_THREE_PARTY_CONSENT' };
  if (dispatchFailures.length) {
    appUpdates['Consent Links Sent At'] = '';
    appUpdates['Consent Links Dispatch Status'] = 'PARTIAL';
    appUpdates['Consent Links Dispatch Error'] = 'Email request failed for: ' + dispatchFailures.join(', ');
    appUpdates['Review Notes'] = 'Individual consent email dispatch was incomplete. Check Consent Link Dispatch Status on each role row and resend the outstanding links.';
  } else {
    appUpdates['Consent Links Sent At'] = new Date();
    appUpdates['Consent Links Dispatch Status'] = 'SENT_TO_MAIL_SERVICE';
    appUpdates['Consent Links Dispatch Error'] = '';
    appUpdates['Review Notes'] = 'Mail service accepted the application PDF and individual consent emails. Inbox delivery is not confirmed.';
  }
  epfSetRecordFields_(appTable, refreshedApp || application, appUpdates);
  if (dispatchFailures.length) return { success:false, message:'Email request failed for ' + dispatchFailures.join(', ').toLowerCase() + '. The consent token remains pending; use Send consent links again after checking the registered email and mail service. An accepted request is not proof of inbox delivery.' };
  return { success:true, message:'The mail service accepted the application PDF and individual consent emails for the member, nominee and surety. This does not confirm delivery to their inboxes. If a recipient cannot find a link, check spam/junk or use Send consent links again.' };
  } finally {
    issueLock.releaseLock();
  }
}

function epfCreateIncompleteLoanPdf_(applicationId, memberId, details, missing) {
  const member = epfGetMemberRecord_(memberId) || {};
  const doc = epfDocumentCreate_('Incomplete Loan Application – ' + applicationId);
  const body = doc.getBody();
  body.appendParagraph(APP_CONFIG.SOCIETY_NAME).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('Loan application receipt – details pending').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendParagraph('Application ID: ' + applicationId);
  body.appendParagraph('Member: ' + String(epfReadCell_(member, 'Full Name') || '') + ' (' + memberId + ')');
  body.appendParagraph('Submitted: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MMM-yyyy'));
  body.appendParagraph('This application is registered as INCOMPLETE DETAILS. It is not eligible for sanction until the missing information is supplied and verified by the Society.');
  body.appendParagraph('Details received').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  Object.keys(details).forEach(function (label) { body.appendParagraph(label + ': ' + (details[label] === '' || details[label] == null ? 'Not provided' : String(details[label]))); });
  body.appendParagraph('Details to provide or update').setHeading(DocumentApp.ParagraphHeading.HEADING3);
  (missing || []).forEach(function (item) { body.appendListItem(item); });
  body.appendParagraph('Please provide the above details through the Member Portal or contact the Society office. The Society will verify the information before processing the application.');
  epfJustifyDocument_(doc);
  doc.saveAndClose();
  const folders = epfDriveFoldersByName_('EPF Society Loan Applications');
  const folder = folders.hasNext() ? folders.next() : epfDriveCreateFolder_('EPF Society Loan Applications');
  const pdf = folder.createFile(DriveApp.getFileById(doc.getId()).getAs(MimeType.PDF).setName('Incomplete Loan Application – ' + applicationId + '.pdf'));
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  const email = epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email');
  epfShareSocietyFile_(pdf, email);
  return pdf.getUrl();
}

function epfEmailIncompleteLoanNotice_(member, applicationId, missing, pdfUrl) {
  const email = String(epfReadCell_(member, 'Email ID') || epfReadCell_(member, 'Email') || '').trim();
  if (!email || email.indexOf('@') < 1) throw new Error('The registered member email address is missing or invalid.');
  const items = (missing || []).map(function (item) { return '• ' + String(item); }).join('\n');
  const body = 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\n' +
    'Your loan application has been received and registered as INCOMPLETE DETAILS. It has not been sent for nominee or surety OTP consent and is not ready for Society scrutiny, sanction, or disbursement.\n\n' +
    'Application ID: ' + applicationId + '\n\nDetails to provide or update:\n' + (items || 'The Society must verify the member and eligibility records.') + '\n\n' +
    (pdfUrl ? 'Your application receipt and missing-details checklist: ' + pdfUrl + '\n\n' : 'The PDF checklist could not be generated. Please contact the Society with this Application ID.\n\n') +
    'Please submit updates through the Member Portal → My Profile → Update Missing Details where available, or contact the Society office. The Society must verify the updated records before the application can proceed.\n\n' +
    'Yours faithfully,\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited\nNavanagar, Hubballi – 580025';
  const options = { to:email, subject:'Loan application received – details required (' + applicationId + ')', body:body };
  if (pdfUrl) {
    const idMatch = String(pdfUrl).match(/[A-Za-z0-9_-]{25,}/);
    if (idMatch) {
      try { options.attachments = [DriveApp.getFileById(idMatch[0]).getBlob().setName('Loan application checklist – ' + applicationId + '.pdf')]; }
      catch (ignore) { /* Keep the PDF link in the email if Drive attachment access is unavailable. */ }
    }
  }
  epfSendSocietyEmail_(options);
  return email;
}

function epfDetermineLoanRequestType_(memberId, eligibility, loanType) {
  const key=epfLoanTypeKey_(loanType);
  if(key==='loanagainstdeposit'){ // Smart Loan: secured by the deposit, never joined to PLAN
    if(eligibility)Object.assign(eligibility,{existingSameTypePrincipal:0,existingSameTypeInterest:0,existingSameTypePenalty:0,loanBalanceMappingIssue:''});
    return {type:'Fresh loan',withinSixMonths:false,latestLoanDate:null,reason:'Loan against the member’s own deposit.',existingOutstanding:0};
  }
  const balances=epfRegularLoanBalanceSources_(memberId, eligibility && eligibility.excludeApplicationId);
  const rows=balances.sources.filter(function(row){return !key||epfLoanJoinsPlan_(key,row.loanType);});
  const principal=rows.reduce(function(sum,row){return sum+row.principal;},0);
  const member=epfGetMemberRecord_(memberId)||{};
  let latestLoanDate=null;
  rows.forEach(function(source){
    const date=epfParseLoanDate_(epfReadCell_(source.row,'Last Disbursement Date')||epfReadCell_(source.row,'Disbursement Date'));
    if(date&&(!latestLoanDate||date>latestLoanDate))latestLoanDate=date;
  });
  if(!key&&!latestLoanDate)latestLoanDate=epfParseLoanDate_(epfMemberFieldValue_(member,['Latest Regular Loan Availed Date','Date of Latest Loan Availed','Latest Loan Date','Date of Last Loan']));
  if(eligibility){
    eligibility.existingSameTypePrincipal=principal;
    eligibility.existingSameTypeInterest=rows.reduce(function(sum,row){return sum+row.interest;},0);
    eligibility.existingSameTypePenalty=rows.reduce(function(sum,row){return sum+row.penalty;},0);
    eligibility.loanBalanceMappingIssue=balances.unresolved;
  }
  const decision=balances.unresolved?{type:'Society verification required',withinSixMonths:false,latestLoanDate:null,reason:balances.unresolved}:epfPolicyRequestType_(principal,latestLoanDate,new Date());
  decision.existingOutstanding=principal;
  return decision;
}

// "2026-12" → "2026-11"; worked on the year-month text, so time zones and
// month lengths cannot shift it.
function epfPreviousMonthKey_(monthKey) {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return '';
  let year = Number(m[1]), month = Number(m[2]) - 1;
  if (month < 1) { month = 12; year -= 1; }
  return year + '-' + (month < 10 ? '0' : '') + month;
}
function epfMonthKeyLabel_(monthKey) {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  return m ? ['January','February','March','April','May','June','July','August','September','October','November','December'][Number(m[2]) - 1] + ' ' + m[1] : String(monthKey || '');
}

function createLoanApplicationForConsent(token, form) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  form = form || {};
  const memberRecord = epfGetMemberRecord_(session.memberId);
  if (!memberRecord || epfNormalize_(epfReadCell_(memberRecord, 'Membership Status')) !== 'active') return { success:false, message:'Only an active Society member can submit a loan application.' };
  const selectedPayMatrixLevel = String(form.payMatrixLevel || epfReadCell_(memberRecord, '7th CPC Pay Level') || '').trim();
  const selectedPayMatrixCell = String(form.payMatrixCell || epfReadCell_(memberRecord, '7th CPC Pay Cell') || '').trim();
  const selectedMatrixBasicSalary = selectedPayMatrixLevel && selectedPayMatrixCell && typeof epfSeventhCpcMatrixPay_ === 'function' ? Number(epfSeventhCpcMatrixPay_(selectedPayMatrixLevel, selectedPayMatrixCell)) || 0 : 0;
  const declaredBasicSalary = selectedMatrixBasicSalary || epfLoanBasicSalaryProfile_(memberRecord).amount || 0;
  const missing = [];
  let eligibility;
  let eligibilityFailure = '';
  try {
    if (typeof epfCalculateLoanEligibility_ !== 'function') throw new Error('Loan eligibility rules are not installed in this Apps Script project.');
    eligibility = epfCalculateLoanEligibility_(session.memberId, selectedMatrixBasicSalary || undefined);
  } catch (eligibilityError) {
    eligibilityFailure = eligibilityError && eligibilityError.message ? eligibilityError.message : 'The Society registers could not be read for eligibility verification.';
    eligibility = { memberId:session.memberId, monthsToRetirement:null, shareCount:0, shareCredit:0, openLoanCount:0, existingLoans:0, eligibleAmount:0, grossEligibleAmount:0, existingRegularOutstanding:0, existingFestivalOutstanding:0, basicSalary:declaredBasicSalary, registeredBasicSalary:0, salaryLimit:0, epfoServiceMonths:null, societyServiceMonths:null, nomineeFound:false, eligible:false, festivalEligible:false, missingData:true, ineligibilityReasons:[] };
    missing.push('Eligibility could not be verified: ' + eligibilityFailure + ' The Society must correct or verify the register data before this application can proceed.');
  }
  const loanType = String(form.loanType || '').trim();
  const allowedLoanTypes = ['Salaried Secured Loan','Short term Deposit Linked Loan','Festival Advance'];
  const validType = allowedLoanTypes.indexOf(loanType) >= 0;
  if (!validType) missing.push('Select a loan type.');
  const requestTypeDecision = epfDetermineLoanRequestType_(session.memberId, eligibility, loanType);
  const isFestivalAdvance = loanType === 'Festival Advance';
  const loanRequestType = isFestivalAdvance ? 'Fresh loan' : requestTypeDecision.type;
  if (!isFestivalAdvance && !(declaredBasicSalary > 0)) missing.push('Confirm or update your last-month basic salary using the pay level and cell.');
  const salaryMonth = epfNormalizeLoanSalaryMonth_(form.salaryMonth);
  if (!isFestivalAdvance && salaryMonth !== epfPreviousLoanSalaryMonth_(new Date())) return {success:false, message:'Only the immediately previous month salary slip is accepted. Select the month printed on that slip (' + epfPreviousLoanSalaryMonth_(new Date()) + ') and upload that slip before submitting.'};
  const loanPurpose = isFestivalAdvance ? 'Not applicable – Festival Advance' : String(form.loanPurpose || '').trim();
  const allowedPurposes = ['Education purpose','Medical emergency','Marriage related expenses','Repayment of Bank Loan','Housing needs – Plot purchase','Housing needs – Flat purchase','Others'];
  if (validType && !isFestivalAdvance && allowedPurposes.indexOf(loanPurpose) < 0) missing.push('Select the purpose of the loan.');
  const requestedAmount = isFestivalAdvance ? 23456 : (Number(form.loanAmount) || 0);
  const specialLoanRequested = !isFestivalAdvance && String(form.specialLoanRequest || '').toLowerCase() === 'true';
  const specialLoanJustification = specialLoanRequested ? String(form.specialLoanJustification || '').trim() : '';
  if (specialLoanRequested && specialLoanJustification.length < 10) missing.push('Provide a Special Loan justification of at least 10 characters.');
  if (!requestedAmount) missing.push(isFestivalAdvance ? 'Festival Advance amount is fixed at ₹23,456.' : 'Select the total loan requirement.');
  if (!isFestivalAdvance && requestedAmount && (requestedAmount > (specialLoanRequested ? 1500000 : 1000000) || requestedAmount % 1000 !== 0)) return { success:false, message:specialLoanRequested ? 'Enter a Special Loan request in multiples of ₹1,000, up to ₹15,00,000.' : 'Enter a standard loan amount in multiples of ₹1,000, up to ₹10,00,000 and within your verified eligibility.' };
  const repaymentChoice = isFestivalAdvance ? '' : String(form.repaymentChoice || '').trim();
  const emiDueDay = isFestivalAdvance ? '' : epfEmiDayGiven_(form.emiDueDay);
  const requestedEmiAmount = isFestivalAdvance ? '' : (Number(form.requestedEmiAmount) || '');
  const eligibilityRelaxationRequested = !isFestivalAdvance && String(form.eligibilityRelaxationRequested || '').toLowerCase() === 'true';
  const relaxationFlags = {
    SOCIETY_TENURE:eligibilityRelaxationRequested && String(form.relaxSocietyTenure || '').toLowerCase() === 'true',
    EPFO_TENURE:eligibilityRelaxationRequested && String(form.relaxEpfoTenure || '').toLowerCase() === 'true',
    RETIREMENT_LIMIT:eligibilityRelaxationRequested && String(form.relaxRetirement || '').toLowerCase() === 'true',
    REGULAR_ACCOUNT_LIMIT:eligibilityRelaxationRequested && String(form.relaxOther || '').toLowerCase() === 'true'
  };
  const relaxationCategories = Object.keys(relaxationFlags).filter(function (key) { return relaxationFlags[key]; });
  const eligibilityRelaxationReason = eligibilityRelaxationRequested ? String(form.eligibilityRelaxationReason || '').trim() : '';
  if (eligibilityRelaxationRequested && !relaxationCategories.length) return {success:false,message:'Select the specific eligibility condition you are asking the Society administrator to consider relaxing.'};
  if (relaxationFlags.SOCIETY_TENURE && relaxationFlags.EPFO_TENURE) return {success:false,message:'Only one minimum-tenure condition may be requested for relaxation: Society membership tenure or EPFO service tenure, not both.'};
  if (eligibilityRelaxationRequested && eligibilityRelaxationReason.length < 10) return {success:false,message:'Give at least 10 characters explaining why the requested eligibility relaxation is needed.'};
  if (relaxationFlags.SOCIETY_TENURE && !(Number(eligibility.societyServiceMonths) < 12)) return {success:false,message:'Society membership tenure is not below the current one-year rule in the Society record, so this relaxation does not apply.'};
  if (relaxationFlags.EPFO_TENURE && !(Number(eligibility.epfoServiceMonths) < 24)) return {success:false,message:'EPFO service is not below the current two-year rule in the Society record, so this relaxation does not apply.'};
  if (relaxationFlags.REGULAR_ACCOUNT_LIMIT && Number(eligibility.openLoanCount) < 3) return {success:false,message:'The three regular-loan account limit is not currently preventing this application.'};
  if (eligibility.societyServiceMonths != null && Number(eligibility.societyServiceMonths) < 12 && eligibility.epfoServiceMonths != null && Number(eligibility.epfoServiceMonths) < 24) return {success:false,message:'Both the Society and EPFO minimum-tenure rules are below their required periods. Because only one may be relaxed, meet one tenure requirement before submitting this application.'};
  eligibility.loanRequestType = loanRequestType;
  eligibility.loanRequestReason = requestTypeDecision.reason;
  eligibility.specialLoanRequested = specialLoanRequested;
  eligibility.specialLoanJustification = specialLoanJustification;
  const baselineLoanQuote = epfLoanPolicyQuote_(eligibility, requestedAmount, null, {mode:repaymentChoice, months:form.loanPeriod, emi:requestedEmiAmount});
  const nonRetirementGross = Math.max(0, Math.floor(Math.min(Number(eligibility.shareLimit) || 0, Number(eligibility.salaryLimit) || 0, Number(eligibility.societyLoanLimit) || 1000000, 1000000)));
  const currentGross = Number(eligibility.grossEligibleAmount) || 0;
  const totalExistingForRelaxation = Math.max(0, Number(eligibility.existingRegularOutstanding) || 0);
  const sameTypeExistingForRelaxation = eligibility.existingSameTypePrincipal == null ? totalExistingForRelaxation : Math.max(0, Number(eligibility.existingSameTypePrincipal) || 0);
  const otherTypeExistingForRelaxation = Math.max(0, totalExistingForRelaxation - sameTypeExistingForRelaxation);
  const withoutRetirementLimit = loanRequestType === 'Rebond / Refinance'
    ? Math.max(0, nonRetirementGross - otherTypeExistingForRelaxation)
    : Math.max(0, nonRetirementGross - totalExistingForRelaxation);
  const hasKnownRetirementMonths = eligibility.monthsToRetirement != null && Number.isFinite(Number(eligibility.monthsToRetirement));
  const maximumWithoutRelaxation = hasKnownRetirementMonths ? Number(baselineLoanQuote.maximumRepaymentMonths) : null;
  const repaymentTerm = Number(form.loanPeriod) || 0;
  const retirementBlocksTerm = hasKnownRetirementMonths && requestedAmount > 0 && maximumWithoutRelaxation < 84 && repaymentChoice === 'Term (months)' && repaymentTerm > maximumWithoutRelaxation;
  const retirementBlocksEmi = hasKnownRetirementMonths && requestedAmount > 0 && maximumWithoutRelaxation < 84 && repaymentChoice === 'Monthly EMI amount' && requestedEmiAmount > 0 && baselineLoanQuote.repaymentConflict && (baselineLoanQuote.reviewReasons || []).some(function (reason) { return /repay within \d+ months|maximum eligible term of \d+ months/i.test(String(reason || '')); });
  const retirementBlocksAmount = !specialLoanRequested && requestedAmount > Number(baselineLoanQuote.requestLimit || 0) && requestedAmount <= withoutRetirementLimit && currentGross < nonRetirementGross;
  const applicableRelaxations = {
    SOCIETY_TENURE: eligibility.societyServiceMonths != null && Number(eligibility.societyServiceMonths) < 12,
    EPFO_TENURE: eligibility.epfoServiceMonths != null && Number(eligibility.epfoServiceMonths) < 24,
    RETIREMENT_LIMIT: retirementBlocksTerm || retirementBlocksEmi || retirementBlocksAmount,
    REGULAR_ACCOUNT_LIMIT: Number(eligibility.openLoanCount) >= 3
  };
  const applicableRelaxationNames = Object.keys(applicableRelaxations).filter(function (name) { return applicableRelaxations[name]; });
  if (!isFestivalAdvance && applicableRelaxationNames.length && !eligibilityRelaxationRequested) return {success:false,message:'Your current eligibility shows a condition that blocks this application. Select the applicable relaxation request and give your reason before submitting.'};
  if (relaxationCategories.some(function (category) { return !applicableRelaxations[category]; })) return {success:false,message:'A selected relaxation condition does not currently block this application. Refresh the eligibility calculation and select only a displayed applicable condition.'};
  const quoteEligibility = Object.assign({}, eligibility);
  if (relaxationFlags.RETIREMENT_LIMIT) {
    // Only a proposed schedule is extended for review; the application stores
    // the unrelaxed Society eligibility snapshot until an administrator decides.
    quoteEligibility.retirementLimit = Number(eligibility.shareLimit) || 0;
    quoteEligibility.grossEligibleAmount = Math.max(0, Math.floor(Math.min(quoteEligibility.retirementLimit, Number(eligibility.salaryLimit) || 0, Number(eligibility.societyLoanLimit) || 1000000, 1000000)));
    quoteEligibility.eligibleAmount = Math.max(0, quoteEligibility.grossEligibleAmount - (Number(eligibility.existingRegularOutstanding) || 0));
    quoteEligibility.monthsToRetirement = Math.max(Number(eligibility.monthsToRetirement) || 0, 85);
  }
  const loanQuote = isFestivalAdvance ? null : epfLoanPolicyQuote_(quoteEligibility, requestedAmount, null, {mode:repaymentChoice, months:form.loanPeriod, emi:requestedEmiAmount});
  if (loanQuote && loanQuote.errors.length) return {success:false, message:loanQuote.errors.join(' ')};
  if (loanQuote && loanRequestType === 'Society verification required') missing.push(requestTypeDecision.reason);
  const retirementMonths = eligibility.monthsToRetirement;
  const actualMaximumRepaymentMonths = retirementMonths == null || !Number.isFinite(Number(retirementMonths)) ? 84 : Math.min(84, Math.max(0, Number(retirementMonths) - 1));
  const maximumRepaymentMonths = relaxationFlags.RETIREMENT_LIMIT ? 84 : actualMaximumRepaymentMonths;
  let repaymentMonths = '';
  if (!isFestivalAdvance && repaymentChoice === 'Term (months)') {
    repaymentMonths = Number(form.loanPeriod) || '';
    if (!Number.isInteger(repaymentMonths) || repaymentMonths < 1 || repaymentMonths > maximumRepaymentMonths) missing.push('Choose a repayment term of 1 to ' + maximumRepaymentMonths + ' months, ending at least one month before retirement.');
  } else if (!isFestivalAdvance && repaymentChoice === 'Monthly EMI amount') {
    if (!(requestedEmiAmount > 0)) missing.push('Enter the monthly EMI amount you can pay.');
    else if (requestedAmount > 0 && maximumRepaymentMonths > 0) {
      try { repaymentMonths = epfLoanPlanFromEmi_(loanQuote.consolidatedAmount, 8, requestedEmiAmount, maximumRepaymentMonths).months; }
      catch (emiError) { return { success:false, message:emiError.message || 'Increase the preferred EMI to fit within the retirement limit.' }; }
    }
  } else if (!isFestivalAdvance) missing.push('Choose whether to set repayment by term or by monthly EMI.');
  if (!(declaredBasicSalary > 0)) missing.push('The Society Members record has no current Basic Salary or usable 7th CPC pay level/cell. Ask the Society to update the member record from the latest salary slip.');
  if (eligibility.salaryMatrixMismatch) missing.push('The Members Basic Salary does not match the recorded 7th CPC pay-matrix level and cell. The Society must verify the designation, level, cell and latest salary slip.');
  const existingRegularOutstanding = requestTypeDecision.existingOutstanding;
  const latestLoanDate = requestTypeDecision.latestLoanDate;
  const latestLoanWithinSixMonths = requestTypeDecision.withinSixMonths;
  (eligibility.ineligibilityReasons || []).forEach(function (reason) {
    if (/missing or invalid|share balance is missing|nominee/i.test(reason) && missing.indexOf(reason) < 0) missing.push(reason);
  });
  const applicationDataBlockers = (eligibility.ineligibilityReasons || []).filter(function (reason) {
    return /missing or invalid|missing in Members|share balance is missing|opening share snapshot is missing|could not be verified|balance .*unresolved/i.test(String(reason || ''));
  });
  if (!eligibility.nomineeFound) applicationDataBlockers.push('No Society-approved active nominee is recorded. Update nominee details through My Profile and wait for Society approval.');
  if (applicationDataBlockers.length) return { success:false, message:'This loan application was not submitted because required Society-register data is missing or unverified: ' + applicationDataBlockers.filter(function (reason, index, all) { return all.indexOf(reason) === index; }).join(' ') };
  if (form.caseOrMisappropriation === 'Yes' && !String(form.caseOrMisappropriationDetails || '').trim()) missing.push('Provide details of the pending departmental case or financial misappropriation.');
  if (form.caseOrMisappropriation !== 'Yes' && form.caseOrMisappropriation !== 'No') missing.push('Answer Yes or No for pending departmental case or financial misappropriation.');
  if (form.otherBankLoans === 'Yes' && !String(form.otherBankLoanDetails || '').trim()) missing.push('Provide the lender, outstanding amount and purpose of other bank loans.');
  if (form.otherBankLoans !== 'Yes' && form.otherBankLoans !== 'No') missing.push('Answer Yes or No about other bank loans.');
  if (!form.salarySlip) missing.push('Upload your latest month salary slip.');
  if (String(form.loanDeclaration) !== 'true') missing.push('Confirm that the application information is true and complete.');
  if (!eligibility.nomineeFound) missing.push('Add complete nominee details, including name, mobile and email, in My Profile → Update Missing Details.');
  else if (form.nomineeChoice === 'Add or update nominee') {
    if (String(form.nomineeUpdateConfirmation) !== 'true' || !form.nomineeName || !form.nomineeRelationship || !form.nomineeMobile || !form.nomineeEmail) missing.push('Complete and confirm the nominee details to be added or updated.');
    const activeNominees = epfMemberNomineeRows_(session.memberId, true);
    if (activeNominees.length !== 1) return { success:false, message:'Submit a nominee request through My Profile → Update My Details and wait for Society approval before applying for a loan.' };
    const nominee = activeNominees[0];
    const sameDate = function (left, right) {
      if (!left || !right) return !left && !right;
      const a = new Date(left), b = new Date(right);
      return !isNaN(a.getTime()) && !isNaN(b.getTime()) && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    };
    const unchanged = epfNormalize_(form.nomineeName) === epfNormalize_(epfReadCell_(nominee, 'Nominee Name')) &&
      epfNormalize_(form.nomineeRelationship) === epfNormalize_(epfReadCell_(nominee, 'Relationship')) &&
      String(form.nomineeMobile || '').replace(/\D/g, '') === String(epfReadCell_(nominee, 'Mobile Number') || '').replace(/\D/g, '') &&
      String(form.nomineeEmail || '').trim().toLowerCase() === String(epfReadCell_(nominee, 'Email ID') || '').trim().toLowerCase() &&
      epfNormalize_(form.nomineeAddress) === epfNormalize_(epfReadCell_(nominee, 'Address')) &&
      sameDate(form.nomineeDob, epfReadCell_(nominee, 'Date of Birth'));
    if (!unchanged) return { success:false, message:'Nominee changes are held for office-record verification. Submit them through My Profile → Update My Details, wait for approval, then submit the loan application with the approved nominee.' };
  } else if (form.nomineeChoice && form.nomineeChoice !== 'Confirm existing nominee') {
    missing.push('Use the Society-approved nominee already on record. Submit nominee changes through My Profile → Update My Details and wait for approval before applying.');
  }
  const suretyMemberId = String(form.suretyMemberId || '').trim();
  let suretyRecord = null;
  let suretySummary = null;
  try { suretyRecord = suretyMemberId ? epfGetMemberRecord_(suretyMemberId) : null; }
  catch (suretyLookupError) { missing.push('Surety Society-register details could not be verified. Ask the Society to verify the surety details.'); }
  if (!suretyRecord || String(epfReadCell_(suretyRecord, 'Membership Status')).trim().toLowerCase() !== 'active') missing.push('Provide an active Society member as surety.');
  else {
    try {
      suretySummary = epfGetSuretySummary_(suretyMemberId);
      if (!suretySummary.eligible) missing.push('Select a surety with fewer than four existing surety commitments.');
    } catch (suretySummaryError) { missing.push('The selected surety’s loan accounts and existing commitments could not be verified. Ask the Society to check the Surety register.'); }
  }
  const hardReasons = (eligibility.ineligibilityReasons || []).filter(function (reason) {
    if (isFestivalAdvance && /only one active Festival Advance/i.test(reason)) return true;
    if (/at least two years/i.test(reason)) return !relaxationFlags.EPFO_TENURE;
    if (/at least one year/i.test(reason)) return !relaxationFlags.SOCIETY_TENURE;
    if (/no more than three (?:approved\/open )?regular loan accounts/i.test(reason)) return !relaxationFlags.REGULAR_ACCOUNT_LIMIT;
    return false;
  });
  if (hardReasons.length) {
    const bothTenuresFail = Number(eligibility.epfoServiceMonths) < 24 && Number(eligibility.societyServiceMonths) < 12;
    return { success:false, message:bothTenuresFail ? 'Both minimum-tenure conditions are below the current rules. Only one may be relaxed, so the member must first meet either the two-year EPFO service rule or the one-year Society membership rule.' : hardReasons.join(' ') + ' If the condition is eligible for Society consideration, select it and submit a reasoned relaxation request.' };
  }
  if (!isFestivalAdvance && Number(quoteEligibility.grossEligibleAmount) <= 0) return { success:false, message:'The verified share contribution or salary limit provides no positive loan eligibility, even after any permitted retirement-rule review. Share-based eligibility cannot be relaxed. Contact the Society office.' };
  const requestEligibility = loanRequestType === 'Rebond / Refinance' ? Number(eligibility.grossEligibleAmount || 0) : Number(eligibility.eligibleAmount || 0);
  if (!isFestivalAdvance && loanRequestType !== 'Rebond / Refinance' && eligibility.grossEligibleAmount > 0 && eligibility.eligibleAmount <= 0) return { success:false, message:'Existing regular-loan outstanding has used the available regular-loan eligibility. An eligibility-relaxation request cannot remove or bypass the recorded loan balance.' };
  // Retain the member's request. Any sanction is separately limited to verified
  // eligibility; a larger request is never treated as automatic approval.
  if (isFestivalAdvance && eligibility.grossEligibleAmount > 0 && requestedAmount > eligibility.grossEligibleAmount) return { success:false, message:'Festival Advance exceeds the current gross loan eligibility.' };

  let salarySlipUrl = '';
  if (form.salarySlip) {
    try { salarySlipUrl = epfSaveLoanSalarySlip_(form.salarySlip, session.memberId); }
    catch (error) { missing.push('Salary slip could not be saved; upload it again or provide it to the Society.'); }
  }
  const nomineeUpdate = null;
  let consentDetails = null;
  if (!missing.length) {
    try { consentDetails = epfGetRegisteredLoanConsentDetails_(session.memberId, suretyMemberId); }
    catch (error) { missing.push(error.message || 'Registered nominee or surety details could not be verified.'); }
  }
  if (!missing.length) {
    const validation = validateLoanConsentDetails(token, consentDetails.nominee, consentDetails.surety);
    if (!validation.success) missing.push(validation.message || 'Nominee or surety consent details could not be verified.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
      'Application ID','Member ID','Loan Type','Loan Request Type','Loan Purpose','Application Date','Requested Loan Amount','Repayment Period (Months)','Repayment Calculation Mode','Requested EMI Amount','EMI Due Day',
      'Application Status','Verification Remarks','Review Notes','Salary Slip URL','Pending Department Cases','Combined Case or Misappropriation Declaration',
      'Other Bank Loans and Purpose','Eligibility Amount','Gross Eligibility at Application','Net Eligibility at Application','Existing Loan Outstanding at Application','Latest Loan Availed at Application','Additional Loan Window Status','Basic Salary at Application','Share Credit at Application','Existing Open Loans','7th CPC Pay Level at Application','7th CPC Pay Cell at Application','Basic Salary Selection Source',
      'Surety Member ID','Surety Name','Nominee Updated During Application','Repayment Product Terms','Incomplete Details','Application PDF URL','Salary Month at Application',
      'Special Loan Requested','Special Loan Justification','Special Loan Status','Special Loan Requested Amount','Special Loan Approved Amount','Special Loan Per Spell Cap','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At','Special Approvals Needed','Special First Approved By','Special First Approved At','Special First Approved Amount','Special First Approval Remarks',
      'Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status','Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Eligibility Relaxation Decision History'
    ].concat(loanQuote ? Object.keys(epfLoanPolicyFields_(loanQuote)) : []));
    if (!table || !table.sheet) return { success:false, message:'Loan Applications sheet not found.' };
    if (!missing.length) {
      const currentSuretySummary = epfGetSuretySummary_(suretyMemberId);
      if (!currentSuretySummary.eligible) missing.push('The selected surety now has four active surety commitments. Select a different eligible Society member.');
    }
    const applicationId = 'LA-' + Utilities.getUuid().substring(0, 8).toUpperCase();
    const details = {
      'Loan type':loanType,
      'Loan request type':loanRequestType,
      'Purpose':isFestivalAdvance ? 'Not required for Festival Advance' : loanPurpose,
      'Requested amount':requestedAmount ? '₹' + requestedAmount.toLocaleString('en-IN') : '',
      'Repayment term':isFestivalAdvance ? 'One-time, day 45 to 48' : (repaymentMonths ? repaymentMonths + ' months' : ''),
      'Repayment preference':isFestivalAdvance ? 'One-time, day 45 to 48' : repaymentChoice + ', EMI due on the ' + epfEmiDayWords_(emiDueDay) + ' of every month',
      'Requested monthly EMI':requestedEmiAmount ? '₹' + Number(requestedEmiAmount).toLocaleString('en-IN') : '',
      'Basic salary per month':declaredBasicSalary ? '₹' + declaredBasicSalary.toLocaleString('en-IN') : '',
      'Salary month shown on the uploaded salary slip':salaryMonth || 'Not received',
      '7th CPC pay level selected':selectedPayMatrixLevel,
      '7th CPC pay cell selected':selectedPayMatrixCell,
      'Pending departmental case / financial misappropriation':form.caseOrMisappropriation || '',
      'Case or misappropriation details':form.caseOrMisappropriationDetails || '',
      'Other bank loans':form.otherBankLoans || '',
      'Other bank loan details':form.otherBankLoanDetails || '',
      'Surety member ID':suretyMemberId,
      'Eligibility relaxation requested':eligibilityRelaxationRequested ? relaxationCategories.join(', ') : 'No',
      'Member reason for relaxation':eligibilityRelaxationReason,
      'Nominee action':form.nomineeChoice || (eligibility.nomineeFound ? 'Existing Society-approved nominee reused' : 'Nominee details missing'),
      'Salary slip uploaded':form.salarySlip ? 'Yes' : 'No'
    };
    let pdfUrl = '';
    let pdfGenerationMessage = '';
    if (missing.length) {
      try { pdfUrl = epfCreateIncompleteLoanPdf_(applicationId, session.memberId, details, missing); }
      catch (pdfError) { pdfGenerationMessage = ' PDF generation failed: ' + (pdfError.message || 'Document or Drive access needs authorization.'); }
    }
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, Object.assign({}, loanQuote ? epfLoanPolicyFields_(loanQuote) : {}, {
      'Application ID':applicationId, 'Member ID':session.memberId, 'Loan Type':loanType, 'Loan Request Type':loanRequestType,
      'Salary Month at Application':salaryMonth,
      'Special Loan Requested':specialLoanRequested ? 'Yes' : 'No',
      'Special Loan Justification':specialLoanJustification,
      'Special Loan Status':specialLoanRequested ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED',
       'Eligibility Relaxation Requested':eligibilityRelaxationRequested ? 'Yes' : 'No',
       'Eligibility Relaxation Categories':eligibilityRelaxationRequested ? relaxationCategories.join('; ') : '',
       'Eligibility Relaxation Reason':eligibilityRelaxationReason,
       'Eligibility Relaxation Status':eligibilityRelaxationRequested ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED',
       'Eligibility Relaxation Decision Remarks':'', 'Eligibility Relaxation Decided By':'', 'Eligibility Relaxation Decided At':'', 'Eligibility Relaxation Decision History':'',
      'Special Loan Requested Amount':specialLoanRequested ? requestedAmount : '',
      'Special Loan Approved Amount':'', 'Special Loan Per Spell Cap':'', 'Special Loan Approval Remarks':'', 'Special Loan Approved By':'', 'Special Loan Approved At':'',
      // Requests made from 23-12-2026 need two administrators; older rows (blank) need one.
      'Special Approvals Needed':specialLoanRequested ? 2 : '', 'Special First Approved By':'', 'Special First Approved At':'', 'Special First Approved Amount':'', 'Special First Approval Remarks':'',
      'Loan Purpose':loanPurpose, 'Application Date':new Date(), 'Requested Loan Amount':requestedAmount,
      'Repayment Period (Months)':repaymentMonths, 'Application Status':missing.length ? 'INCOMPLETE_DETAILS' : 'PENDING_CONSENT',
      'Repayment Calculation Mode':repaymentChoice, 'Requested EMI Amount':requestedEmiAmount, 'EMI Due Day':emiDueDay,
      'Salary Slip URL':salarySlipUrl, 'Pending Department Cases':form.caseOrMisappropriation === 'Yes' ? (form.caseOrMisappropriationDetails || '') : 'No',
      'Combined Case or Misappropriation Declaration':form.caseOrMisappropriation || '',
      'Financial Misappropriation Declaration':form.caseOrMisappropriation === 'Yes' ? form.caseOrMisappropriationDetails : 'No',
      'Other Bank Loans and Purpose':form.otherBankLoans === 'Yes' ? (form.otherBankLoanDetails || '') : form.otherBankLoans,
      'Eligibility Amount':requestEligibility, 'Gross Eligibility at Application':eligibility.grossEligibleAmount, 'Net Eligibility at Application':eligibility.eligibleAmount, 'Existing Loan Outstanding at Application':existingRegularOutstanding, 'Latest Loan Availed at Application':latestLoanDate || '', 'Additional Loan Window Status':loanRequestType === 'Additional loan' ? (latestLoanWithinSixMonths ? 'Within six months' : 'Outside six months') : 'Not applicable', 'Basic Salary at Application':declaredBasicSalary,
      '7th CPC Pay Level at Application':selectedPayMatrixLevel,
      '7th CPC Pay Cell at Application':selectedPayMatrixCell,
      'Basic Salary Selection Source':selectedMatrixBasicSalary > 0 ? 'Member selection with uploaded salary slip for Society verification' : 'Existing Society record',
      'Share Credit at Application':eligibility.shareCredit, 'Existing Open Loans':eligibility.openLoanCount,
      'Surety Member ID':suretyMemberId,
      'Surety Name':suretyRecord ? String(epfReadCell_(suretyRecord, 'Full Name') || '') : '',
       'Review Notes':missing.length ? 'Incomplete application; ' + (pdfUrl ? 'see PDF for outstanding details.' : 'PDF generation failed; Documents and Drive authorization is required.') + ' Not ready for sanction.' : (eligibilityRelaxationRequested ? 'Member requested eligibility relaxation: ' + relaxationCategories.join(', ') + '. Administrator decision is pending; no eligibility rule is relaxed until explicitly approved.' : 'Awaiting nominee and surety OTP consents. Verify the entered current basic salary against the uploaded latest salary slip before sanction; the Members register salary is a reference only.'),
      'Nominee Updated During Application':nomineeUpdate ? 'Yes' : 'No',
      'Repayment Product Terms':isFestivalAdvance ? 'Fixed ₹23,456 principal; one-time repayment of ₹24,000 between day 45 and day 48 after disbursement.' : '',
      'Incomplete Details':missing.join('\n'), 'Application PDF URL':pdfUrl
    }));
    if (missing.length) {
      let notificationEmail = '';
      let notificationError = '';
      try { notificationEmail = epfEmailIncompleteLoanNotice_(memberRecord, applicationId, missing, pdfUrl); }
      catch (emailError) { notificationError = emailError && emailError.message ? emailError.message : 'Member email could not be sent.'; }
      return { success:true, incomplete:true, applicationId:applicationId, pdfUrl:pdfUrl, notificationSent:!!notificationEmail, message:'Your application has been registered as incomplete. ' + (pdfUrl ? 'A missing-details checklist is available as a PDF.' : 'The Society must authorize Documents and Drive access.') + ' It cannot proceed to OTP consent, Society scrutiny, or sanction until the Society verifies the required details.' + (notificationError ? ' Email notice could not be sent: ' + notificationError : '') + pdfGenerationMessage };
    }
    const otpResult = startLoanConsentOtp(token, applicationId, consentDetails.nominee, consentDetails.surety);
    if (!otpResult.success) return { success:false, applicationId:applicationId, message:otpResult.message || 'OTP delivery failed. Please contact the Society.' };
    return { success:true, applicationId:applicationId, consentRequest:otpResult };
  } finally { lock.releaseLock(); }
}


// memberId: the member shown on the screen (AdminPendingUI.html). The name must still be the one shown.
function confirmMissingMemberStatus(adminToken, memberId, shownName) {
  const admin = epfRequireAdmin_(adminToken), id = String(memberId || '').trim();
  if (!id) throw Error('Choose the member first.');
  return intakeLock_(function () {
    const table = epfReadTable_('Members', true);
    const matches = table.records.filter(function (r) { return String(epfReadCell_(r, 'Member ID') || '').trim() === id; });
    if (!matches.length) throw Error('No member has the Member ID ' + id + '.');
    if (matches.length > 1) throw Error('The Member ID ' + id + ' is on ' + matches.length + ' rows of the Members sheet. Correct that first; nothing was recorded.');
    const member = matches[0], name = String(epfReadCell_(member, 'Full Name') || epfReadCell_(member, 'Member Name') || '').trim();
    if (name !== String(shownName || '').trim()) throw Error('The record of ' + id + ' has changed. Open this page again and check the name; nothing was recorded.');
    const current = String(epfReadCell_(member, 'Membership Status') || '').trim();
    if (current.toLowerCase() === 'active') return name + ' (' + id + ') is already active.';
    if (current) throw Error('The recorded status of ' + name + ' is ' + current + '. Please review the Society record.');
    if (epfIsClosedMember_(member)) throw Error(name + ' (' + id + ') is a closed member; nothing was recorded.');
    const updated = epfEnsureColumns_('Members', ['Membership Status']);
    epfSetRecordFields_(updated, member, {'Membership Status':'Active'});
    try { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': admin.userId, 'Member ID': id, 'Action Performed': 'Active membership recorded for ' + name, 'Module': 'Confirm active membership', 'Record ID': id }); } catch (ignore) {}
    return 'Active membership recorded for ' + name + ' (' + id + ').';
  });
}

// One-time codes use Apps Script's random UUID generator and never Math.random.
function epfNewOtpCode_() {
  const limit = Math.floor(4294967296 / 900000) * 900000;
  let value;
  do { value = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16); } while (value >= limit);
  return String(100000 + value % 900000);
}
function epfOtpGuardKey_(scope, identity) {
  return 'EPF_OTP_GUARD_' + epfHash_(String(scope) + '|' + String(identity || '').trim().toLowerCase()).slice(0, 40);
}
function epfReserveOtpRequest_(scope, identity) {
  const cache = epfCache_(), key = epfOtpGuardKey_('SEND_' + scope, identity);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('Please wait before requesting another code.');
  try {
    if (cache.get(key + '_C')) throw new Error('Please wait one minute before requesting another code.');
    const count = Number(cache.get(key + '_H') || 0);
    const globalKey = 'EPF_OTP_GLOBAL_H', total = Number(cache.get(globalKey) || 0);
    if (count >= 5 || total >= 120) throw new Error('Code request limit reached. Please try again later.');
    cache.put(key + '_C', '1', 60);
    cache.put(key + '_H', String(count + 1), 3600);
    cache.put(globalKey, String(total + 1), 3600);
  } finally { lock.releaseLock(); }
}
function epfOtpCheckAttempts_(scope, identity) {
  const key = epfOtpGuardKey_('FAIL_' + scope, identity);
  if (Number(epfCache_().get(key) || 0) >= 5) throw new Error('Too many incorrect codes. Please try again in 10 minutes.');
}
function epfOtpFailed_(scope, identity) {
  const cache = epfCache_(), key = epfOtpGuardKey_('FAIL_' + scope, identity);
  cache.put(key, String(Number(cache.get(key) || 0) + 1), 600);
}
function epfOtpSucceeded_(scope, identity) {
  epfCache_().remove(epfOtpGuardKey_('FAIL_' + scope, identity));
}
// Bound transient property growth while keeping password verifiers intact.
function epfPruneExpiredAuthProperties_() {
  const props = epfProps_(), now = Date.now();
  if (now - Number(props.getProperty('EPF_AUTH_PRUNE_AT') || 0) < 86400000) return;
  const all = props.getProperties();
  Object.keys(all).forEach(function(key) {
    if (key.indexOf('EMAIL_OTP_') === 0) {
      try { if (Number(JSON.parse(all[key]).expiry || 0) <= now) props.deleteProperty(key); } catch (error) { props.deleteProperty(key); }
    } else if (key.indexOf('EPF_ADMIN1_NOTICE_') === 0) {
      const sent = Date.parse(all[key]);
      if (Number.isFinite(sent) && now - sent > 90 * 86400000) props.deleteProperty(key);
    }
  });
  props.setProperty('EPF_AUTH_PRUNE_AT', String(now));
}

function epfRememberMemberSessionRow_(token, member) {
  if (member && Number(member._rowNumber) >= 2) epfCache_().put('MEMBER_SESSION_ROW_' + token, String(member._rowNumber), 21600);
}
function epfMemberSessionRecordActive_(token, memberId) {
  const cache=epfCache_(), key='MEMBER_SESSION_ROW_' + token, row=Number(cache.get(key));
  if (row >= 2) {
    const sheet=epfFindSheet_(EPF_PORTAL_SHEETS.MEMBERS);
    if (sheet && row<=sheet.getLastRow()) {
      const width=sheet.getLastColumn();
      const headers=sheet.getRange(1,1,1,width).getValues()[0];
      const idCol=epfColumn_(headers,'Member ID'), statusCol=epfColumn_(headers,'Membership Status');
      if (idCol>=0 && statusCol>=0) {
        const values=sheet.getRange(row,1,1,width).getValues()[0];
        if (String(values[idCol]||'').trim()===String(memberId).trim()) {
          const status=String(values[statusCol]||'').trim().toLowerCase();
          if (status) return epfPmMayLogin_(status);
        }
      }
    }
  }
  const member=loginRecord_(memberId);
  if (member) epfRememberMemberSessionRow_(token,member);
  return Boolean(member);
}


function epfMemberCompleteIncompleteLoanApplication(token, applicationId, salaryMonthInput) {
  const session = validateMemberSession(token);
  if (!session.success) return session;
  const id = epfRequired_(applicationId, 'Application ID');
  const now = new Date();
  const fullEdit = salaryMonthInput && typeof salaryMonthInput === 'object' && !Array.isArray(salaryMonthInput);
  const input = fullEdit ? salaryMonthInput : {salaryMonth:salaryMonthInput};
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, [
    'Application ID','Member ID','Loan Type','Loan Request Type','Loan Purpose','Application Status','Salary Month at Application','Salary Slip URL',
    'Basic Salary at Application','Requested Loan Amount','Repayment Calculation Mode','Repayment Period (Months)','Requested EMI Amount',
    'Surety Member ID','Surety Name','Pending Department Cases','Combined Case or Misappropriation Declaration','Financial Misappropriation Declaration',
    'Other Bank Loans and Purpose','Special Loan Requested','Special Loan Justification','Special Loan Status','Special Loan Requested Amount',
    'Special Loan Approved Amount','Special Loan Approval Remarks','Special Loan Approved By','Special Loan Approved At','Special Approvals Needed','Special First Approved By','Special First Approved At','Special First Approved Amount','Special First Approval Remarks',
    'Eligibility Relaxation Requested','Eligibility Relaxation Categories','Eligibility Relaxation Reason','Eligibility Relaxation Status',
    'Eligibility Relaxation Decision Remarks','Eligibility Relaxation Decided By','Eligibility Relaxation Decided At','Member Correction History',
    'Incomplete Details','Review Notes','Verification Remarks','Eligibility Amount','Gross Eligibility at Application','Net Eligibility at Application',
    'Existing Loan Outstanding at Application','Latest Loan Availed at Application','Additional Loan Window Status','Share Credit at Application','Existing Open Loans'
  ]);
  const row = table.records.find(function (record) { return String(epfReadCell_(record, 'Application ID') || '').trim() === id; });
  if (!row || !epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), session.memberId)) throw new Error('This application does not belong to your member account.');
  if (epfLoanApplicationStatusCanonical_(epfReadCell_(row, 'Application Status')) !== 'INCOMPLETE_DETAILS') throw new Error('This application is no longer waiting for incomplete details. Refresh the loan tracking page.');

  const allowedLoanTypes = ['Salaried Secured Loan','Short term Deposit Linked Loan','Festival Advance'];
  const allowedPurposes = ['Education purpose','Medical emergency','Marriage related expenses','Repayment of Bank Loan','Housing needs – Plot purchase','Housing needs – Flat purchase','Others'];
  const loanType = String(input.loanType || epfReadCell_(row, 'Loan Type') || '').trim();
  if (fullEdit && allowedLoanTypes.indexOf(loanType) < 0) throw new Error('Select a valid loan type.');
  const festival = epfIsFestivalLoan_({ 'Loan Type':loanType });
  const salaryMonth = epfNormalizeLoanSalaryMonth_(input.salaryMonth);
  const latestMonth = epfPreviousLoanSalaryMonth_(now);
  if (!festival && salaryMonth !== latestMonth) throw new Error('Only the immediately previous month salary slip is accepted (' + latestMonth + '). Select that month and upload its matching slip.');
  if (fullEdit && String(input.detailsConfirmed || '').toLowerCase() !== 'true') throw new Error('Confirm that the edited application information is accurate.');

  const oldSlipUrl = String(epfReadCell_(row, 'Salary Slip URL') || '').trim();
  let salarySlipUrl = oldSlipUrl;
  const replacementSalarySlip = fullEdit ? input.salarySlip : null;
  const edits = {};
  const changedFields = [];
  const setEdit = function (field, value) {
    if (String(epfReadCell_(row, field) == null ? '' : epfReadCell_(row, field)) !== String(value == null ? '' : value)) changedFields.push(field);
    edits[field] = value;
  };
  let basicSalary = Number(epfReadCell_(row, 'Basic Salary at Application')) || 0;
  let requestedAmount = Number(epfReadCell_(row, 'Requested Loan Amount')) || 0;
  let purpose = String(epfReadCell_(row, 'Loan Purpose') || '').trim();
  let repaymentMode = String(epfReadCell_(row, 'Repayment Calculation Mode') || '').trim();
  let repaymentMonths = Number(epfReadCell_(row, 'Repayment Period (Months)')) || 0;
  let requestedEmi = Number(epfReadCell_(row, 'Requested EMI Amount')) || 0;
  let suretyMemberId = String(epfReadCell_(row, 'Surety Member ID') || '').trim();
  let suretyName = String(epfReadCell_(row, 'Surety Name') || '').trim();
  let caseDeclaration = String(epfReadCell_(row, 'Combined Case or Misappropriation Declaration') || '').trim();
  let caseDetails = String(epfReadCell_(row, 'Pending Department Cases') || '').trim();
  let otherBankLoans = 'No';
  let otherBankLoanDetails = '';
  const savedOtherLoans = String(epfReadCell_(row, 'Other Bank Loans and Purpose') || '').trim();
  if (savedOtherLoans && !/^no$/i.test(savedOtherLoans)) { otherBankLoans = 'Yes'; otherBankLoanDetails = savedOtherLoans; }
  let specialRequested = String(epfReadCell_(row, 'Special Loan Requested') || '').trim().toLowerCase() === 'yes';
  let specialJustification = String(epfReadCell_(row, 'Special Loan Justification') || '').trim();
  let relaxationRequested = String(epfReadCell_(row, 'Eligibility Relaxation Requested') || '').trim().toLowerCase() === 'yes';
  let relaxationReason = String(epfReadCell_(row, 'Eligibility Relaxation Reason') || '').trim();
  let relaxationCategories = String(epfReadCell_(row, 'Eligibility Relaxation Categories') || '').split(/[;,]/).map(function (item) { return item.trim().toUpperCase(); }).filter(Boolean);
  const supportedCategories = ['SOCIETY_TENURE','EPFO_TENURE','RETIREMENT_LIMIT','REGULAR_ACCOUNT_LIMIT'];

  if (fullEdit) {
    if (!festival && !salarySlipUrl && !replacementSalarySlip) throw new Error('Upload the latest salary slip for the previous month before continuing.');
    if (!festival) {
      basicSalary = Number(input.basicSalary);
      requestedAmount = Number(input.loanAmount);
      purpose = String(input.loanPurpose || '').trim();
      repaymentMode = String(input.repaymentMode || '').trim();
      repaymentMonths = Number(input.repaymentMonths) || 0;
      requestedEmi = Number(input.requestedEmiAmount) || 0;
      if (!Number.isFinite(basicSalary) || basicSalary <= 0) throw new Error('Enter the basic salary shown on the uploaded latest salary slip.');
      if (!Number.isInteger(requestedAmount) || requestedAmount <= 0 || requestedAmount > (String(input.specialLoanRequested).toLowerCase() === 'yes' ? 1500000 : 1000000) || requestedAmount % 1000 !== 0) throw new Error('Enter a valid loan request in ₹1,000 increments within the applicable application limit.');
      if (allowedPurposes.indexOf(purpose) < 0) throw new Error('Select a valid loan purpose.');
      if (['Term (months)','Monthly EMI amount'].indexOf(repaymentMode) < 0) throw new Error('Select a repayment preference.');
      if (repaymentMode === 'Term (months)' && (!Number.isInteger(repaymentMonths) || repaymentMonths < 1 || repaymentMonths > 84)) throw new Error('Enter a repayment term between 1 and 84 months. The Society will verify the retirement limit.');
      if (repaymentMode === 'Monthly EMI amount' && !(requestedEmi > 0)) throw new Error('Enter a positive preferred monthly EMI amount.');
    } else {
      requestedAmount = 23456;
      purpose = 'Not applicable – Festival Advance';
      repaymentMode = '';
      repaymentMonths = 0;
      requestedEmi = 0;
    }
    suretyMemberId = String(input.suretyMemberId || '').trim();
    if (!suretyMemberId) throw new Error('Enter an active Society member as surety.');
    const suretyRecord = epfGetMemberRecord_(suretyMemberId);
    if (!suretyRecord || String(epfReadCell_(suretyRecord, 'Membership Status') || '').trim().toLowerCase() !== 'active') throw new Error('The surety ID must belong to an active Society member.');
    const suretySummary = epfGetSuretySummary_(suretyMemberId);
    if (!suretySummary.eligible) throw new Error('The selected surety is not currently eligible. Choose another active Society member.');
    suretyName = String(epfReadCell_(suretyRecord, 'Full Name') || '').trim();
    caseDeclaration = String(input.caseDeclaration || '').trim();
    caseDetails = String(input.caseDetails || '').trim();
    if (['Yes','No'].indexOf(caseDeclaration) < 0 || (caseDeclaration === 'Yes' && !caseDetails)) throw new Error('Complete the departmental-case / misappropriation declaration and details.');
    otherBankLoans = String(input.otherBankLoans || '').trim();
    otherBankLoanDetails = String(input.otherBankLoanDetails || '').trim();
    if (['Yes','No'].indexOf(otherBankLoans) < 0 || (otherBankLoans === 'Yes' && !otherBankLoanDetails)) throw new Error('Complete the other-bank-loan declaration and details.');
    specialRequested = !festival && String(input.specialLoanRequested || '').toLowerCase() === 'yes';
    specialJustification = String(input.specialLoanJustification || '').trim();
    if (specialRequested && specialJustification.length < 10) throw new Error('Provide at least 10 characters for the Special Loan justification.');
    relaxationRequested = !festival && String(input.eligibilityRelaxationRequested || '').toLowerCase() === 'true';
    relaxationCategories = supportedCategories.filter(function (key) {
      return key === 'SOCIETY_TENURE' ? String(input.relaxSocietyTenure).toLowerCase() === 'true' :
        key === 'EPFO_TENURE' ? String(input.relaxEpfoTenure).toLowerCase() === 'true' :
        key === 'RETIREMENT_LIMIT' ? String(input.relaxRetirement).toLowerCase() === 'true' : String(input.relaxOther).toLowerCase() === 'true';
    });
    relaxationReason = String(input.eligibilityRelaxationReason || '').trim();
    if (relaxationRequested && !relaxationCategories.length) throw new Error('Select the applicable eligibility condition for Society consideration.');
    if (relaxationCategories.indexOf('SOCIETY_TENURE') >= 0 && relaxationCategories.indexOf('EPFO_TENURE') >= 0) throw new Error('Only one tenure condition may be selected: Society membership tenure or EPFO service tenure.');
    if (relaxationRequested && relaxationReason.length < 10) throw new Error('Explain the eligibility relaxation request in at least 10 characters.');

    setEdit('Loan Type', loanType);
    setEdit('Loan Purpose', purpose);
    setEdit('Basic Salary at Application', basicSalary);
    setEdit('Requested Loan Amount', requestedAmount);
    setEdit('Repayment Calculation Mode', repaymentMode);
    setEdit('Repayment Period (Months)', repaymentMonths || '');
    setEdit('Requested EMI Amount', requestedEmi || '');
    setEdit('Surety Member ID', suretyMemberId);
    setEdit('Surety Name', suretyName);
    setEdit('Pending Department Cases', caseDeclaration === 'Yes' ? caseDetails : 'No');
    setEdit('Combined Case or Misappropriation Declaration', caseDeclaration);
    setEdit('Financial Misappropriation Declaration', caseDeclaration === 'Yes' ? caseDetails : 'No');
    setEdit('Other Bank Loans and Purpose', otherBankLoans === 'Yes' ? otherBankLoanDetails : 'No');
    setEdit('Special Loan Requested', specialRequested ? 'Yes' : 'No');
    setEdit('Special Loan Justification', specialJustification);
    setEdit('Eligibility Relaxation Requested', relaxationRequested ? 'Yes' : 'No');
    setEdit('Eligibility Relaxation Categories', relaxationRequested ? relaxationCategories.join('; ') : '');
    setEdit('Eligibility Relaxation Reason', relaxationRequested ? relaxationReason : '');
    const specialChanged = changedFields.some(function (field) { return /^Special Loan/.test(field); });
    if (specialChanged) {
      edits['Special Loan Status'] = specialRequested ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED';
      edits['Special Loan Requested Amount'] = specialRequested ? requestedAmount : '';
      edits['Special Loan Approved Amount'] = ''; edits['Special Loan Approval Remarks'] = ''; edits['Special Loan Approved By'] = ''; edits['Special Loan Approved At'] = '';
      edits['Special Approvals Needed'] = specialRequested ? 2 : ''; edits['Special First Approved By'] = ''; edits['Special First Approved At'] = ''; edits['Special First Approved Amount'] = ''; edits['Special First Approval Remarks'] = '';
    }
    const relaxationChanged = changedFields.some(function (field) { return /^Eligibility Relaxation/.test(field); });
    if (relaxationChanged) {
      edits['Eligibility Relaxation Status'] = relaxationRequested ? 'PENDING_ADMIN_REVIEW' : 'NOT_REQUESTED';
      edits['Eligibility Relaxation Decision Remarks'] = ''; edits['Eligibility Relaxation Decided By'] = ''; edits['Eligibility Relaxation Decided At'] = '';
    }
    const eligibility = epfCalculateLoanEligibility_(session.memberId, basicSalary, id);
    const requestDecision = festival ? {type:'Fresh loan', latestLoanDate:null, withinSixMonths:false} : epfDetermineLoanRequestType_(session.memberId, eligibility, loanType);
    edits['Loan Request Type'] = requestDecision.type || 'Fresh loan';
    edits['Eligibility Amount'] = requestDecision.type === 'Rebond / Refinance' ? eligibility.grossEligibleAmount : eligibility.eligibleAmount;
    edits['Gross Eligibility at Application'] = eligibility.grossEligibleAmount;
    edits['Net Eligibility at Application'] = eligibility.eligibleAmount;
    edits['Existing Loan Outstanding at Application'] = eligibility.existingRegularOutstanding;
    edits['Latest Loan Availed at Application'] = requestDecision.latestLoanDate || '';
    edits['Additional Loan Window Status'] = requestDecision.type === 'Additional loan' ? (requestDecision.withinSixMonths ? 'Within six months' : 'Outside six months') : 'Not applicable';
    edits['Share Credit at Application'] = eligibility.shareCredit;
    edits['Existing Open Loans'] = eligibility.openLoanCount;
    if (replacementSalarySlip) {
      salarySlipUrl = epfSaveLoanSalarySlip_(replacementSalarySlip, session.memberId);
      if (!salarySlipUrl) throw new Error('The replacement salary slip could not be saved. Try again or contact the Society.');
      if (salarySlipUrl !== oldSlipUrl) setEdit('Salary Slip URL', salarySlipUrl);
    }
  }

  const salaryReason = /salary month shown on the uploaded salary slip/i;
  const salarySlipUrlAvailable = !!salarySlipUrl;
  if (!salarySlipUrlAvailable && !festival) throw new Error('The Society has no saved salary slip for this application. Upload a replacement salary slip to continue.');
  if (fullEdit && String(epfReadCell_(row, 'Salary Month at Application') || '') !== String(festival ? '' : salaryMonth)) changedFields.push('Salary Month at Application');
  const missing = String(epfReadCell_(row, 'Incomplete Details') || '').split(/\r?\n/).map(function (item) { return item.trim(); }).filter(Boolean);
  if (!fullEdit && !missing.some(function (item) { return salaryReason.test(item); })) throw new Error('The Society checklist does not show a missing salary month for this application. Refresh the tracking page or contact the Society.');
  const remaining = missing.filter(function (item) {
    if (salaryReason.test(item)) return false;
    if (!fullEdit) return true;
    const low = item.toLowerCase();
    if (/salary slip/.test(low)) return !salarySlipUrlAvailable;
    if (/loan type/.test(low)) return allowedLoanTypes.indexOf(loanType) < 0;
    if (/purpose/.test(low)) return !festival && allowedPurposes.indexOf(purpose) < 0;
    if (/requested amount|loan requirement/.test(low)) return !(requestedAmount > 0);
    if (/basic salary|last.month basic/.test(low)) return !(basicSalary > 0);
    if (/repayment preference/.test(low)) return !festival && ['Term (months)','Monthly EMI amount'].indexOf(repaymentMode) < 0;
    if (/repayment (period|term)|maximum eligible term/.test(low)) return !festival && repaymentMode === 'Term (months)' && !(repaymentMonths > 0);
    if (/monthly emi/.test(low)) return !festival && repaymentMode === 'Monthly EMI amount' && !(requestedEmi > 0);
    if (/surety/.test(low)) return !suretyMemberId || !suretyName;
    if (/departmental|misappropriation/.test(low)) return !caseDeclaration || (caseDeclaration === 'Yes' && !caseDetails);
    if (/other.bank/.test(low)) return !otherBankLoans || (otherBankLoans === 'Yes' && !otherBankLoanDetails);
    if (/special loan.*justification/.test(low)) return specialRequested && specialJustification.length < 10;
    if (/eligibility relaxation/.test(low)) return relaxationRequested && (!relaxationCategories.length || relaxationReason.length < 10);
    if (/application declaration|confirm.*information/.test(low)) return String(input.detailsConfirmed || '').toLowerCase() !== 'true';
    return true;
  });
  const stamp = Utilities.formatDate(now, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm');
  const oldHistory = String(epfReadCell_(row, 'Member Correction History') || '').trim();
  const changedSummary = fullEdit ? (changedFields.length ? changedFields.join(', ') : 'Member reconfirmed application details') : 'Salary month ' + salaryMonth;
  const updates = Object.assign({}, edits, {
    'Salary Month at Application':festival ? '' : salaryMonth,
    'Member Correction History':(oldHistory ? oldHistory + '\n' : '') + stamp + ' | Member updated ' + changedSummary,
    'Incomplete Details':remaining.join('\n')
  });
  if (remaining.length) {
    epfSetRecordFields_(table, row, updates);
    return {success:true, incomplete:true, message:'Your corrections were saved to this existing application. These items still require Society review: ' + remaining.join(' ')};
  }
  let consentDetails;
  try { consentDetails = epfGetRegisteredLoanConsentDetails_(session.memberId, suretyMemberId || epfReadCell_(row, 'Surety Member ID')); }
  catch (error) {
    const detail = error && error.message || 'Registered nominee or surety details could not be verified.';
    updates['Incomplete Details'] = detail;
    updates['Verification Remarks'] = 'The member corrected the incomplete application. Society consent check still needs attention: ' + detail;
    epfSetRecordFields_(table, row, updates);
    return {success:true, incomplete:true, message:'The corrections were saved. The application remains open because the Society consent check needs attention: ' + detail};
  }
  const consentValidation = validateLoanConsentDetails(token, consentDetails.nominee, consentDetails.surety);
  if (!consentValidation.success) {
    const detail = consentValidation.message || 'Nominee or surety consent details could not be verified.';
    updates['Incomplete Details'] = detail;
    updates['Verification Remarks'] = 'The member corrected the incomplete application. Society consent check still needs attention: ' + detail;
    epfSetRecordFields_(table, row, updates);
    return {success:true, incomplete:true, message:'The corrections were saved. The application remains open because the Society consent check needs attention: ' + detail};
  }
  const consentRequest = startLoanConsentOtp(token, id, consentDetails.nominee, consentDetails.surety);
  updates['Application Status'] = 'PENDING_CONSENT';
  updates['Review Notes'] = 'The member edited the existing incomplete application. Awaiting nominee and surety email OTP consent; all loan eligibility and application details remain subject to Society review.';
  updates['Verification Remarks'] = consentRequest.success ? '' : 'Application details are complete; consent OTP could not be sent: ' + String(consentRequest.message || 'Contact the Society.');
  epfSetRecordFields_(table, row, updates);
  return {success:true, incomplete:false, applicationId:id, consentRequest:consentRequest, message:consentRequest.success ? 'Your corrections were saved to the existing application. Nominee and surety email OTP consent has started; no duplicate application was created.' : 'Your corrections were saved and the application details are complete, but consent OTP could not be sent. Contact the Society to continue this same application.'};
}

function epfNormalizeLoanSalaryMonth_(value) {
  const text = String(value == null ? '' : value).trim();
  let match = text.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (match) return match[1] + '-' + match[2];
  match = text.match(/^(\d{1,2})[\/\-. ](\d{4})$/);
  if (match) return Number(match[1]) >= 1 && Number(match[1]) <= 12 ? match[2] + '-' + String(Number(match[1])).padStart(2, '0') : '';
  match = text.match(/^([A-Za-z]+)[\s\/-]+(\d{4})$/);
  if (!match) return '';
  const months = {jan:1,january:1,feb:2,february:2,mar:3,march:3,apr:4,april:4,may:5,jun:6,june:6,jul:7,july:7,aug:8,august:8,sep:9,sept:9,september:9,oct:10,october:10,nov:11,november:11,dec:12,december:12};
  const month = months[match[1].toLowerCase()];
  return month ? match[2] + '-' + String(month).padStart(2, '0') : '';
}

function epfPreviousLoanSalaryMonth_(date) {
  const current = Utilities.formatDate(date || new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM').split('-');
  let year = Number(current[0]), month = Number(current[1]) - 1;
  if (month === 0) { year -= 1; month = 12; }
  return String(year) + '-' + String(month).padStart(2, '0');
}