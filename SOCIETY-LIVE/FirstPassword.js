/*
 * First password (owner, 25-12-2026: "make a default password for all who have
 * not yet generated the password as his member id i.e prefix with CS").
 *
 * A member without a password signs in with the Member ID (CS + mobile number)
 * as the password, as often as wanted; no change is forced (owner, same day:
 * "there is no chance to misuse that"). From the moment the member sets an own
 * password (login page, email OTP) the Member ID never works again. Members
 * only: never for administrators, the Audit Cell or closed members.
 *
 * Anybody who knows the mobile number knows this password: wrong tries count as
 * for every password (8, then a pause) and the Audit Log keeps a line of every
 * sign-in with it. Settings row FIRST_PASSWORD = NO switches it off for all.
 */

// The first password of this member, or '' when there is none (any more).
function epfFirstPassword_(memberId) {
  const id = String(memberId || '').trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^CS\d{10}$/.test(id) || epfProps_().getProperty(epfMemberPasswordPropertyKey_(memberId))) return '';
  const setting = epfSettingRecord_(['FIRST_PASSWORD']);
  return setting && /^(no|off|false|0)$/i.test(String(setting.value).trim()) ? '' : id;
}

// What the browser works out from a typed password when the challenge says one
// round (PBKDF2, one block): HMAC-SHA256(password, salt + 00000001).
function epfFirstPasswordVerifier_(password, salt) {
  const block = Utilities.base64DecodeWebSafe(salt).concat([0, 0, 0, 1]);
  return epfMemberPasswordNormalizeBase64Url_(Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(block, Utilities.newBlob(password).getBytes())));
}

function epfFirstPasswordSalt_() {
  const hex = Utilities.getUuid().replace(/-/g, ''), bytes = [];
  for (let i = 0; i < 32; i += 2) { const b = parseInt(hex.slice(i, i + 2), 16); bytes.push(b > 127 ? b - 256 : b); }
  return epfMemberPasswordNormalizeBase64Url_(Utilities.base64EncodeWebSafe(bytes));
}

function epfFirstPasswordUsed_(memberId) {
  epfSafeCall_(function () { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': memberId, 'Member ID': memberId, 'Action Performed': 'Signed in with the first password (Member ID)', 'Module': 'Member login', 'Record ID': memberId }); }, null);
}
