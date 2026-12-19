# What is inside SOCIETYSOFT.zip

Read on 18 Dec 2026. The zip was unpacked into a temporary folder and only read; none of its code was run.

## What the zip is

It is a full development workspace for the Society portal: 1,781 files, 680 MB unpacked. It holds about 40 saved copies of two Google Apps Script projects, plus backups, previews, guides and data files.

| Project | Script ID starts | Newest copy in the zip | Notes |
|---|---|---|---|
| **New Unified Portal** | `1m8TGQSr…` | `_NewUnifiedPortal_SyncStage` (18 Dec 2026, 20:34); also `NewUnifiedPortal_AppsScript_Code_v79` | Same app as SOCIETY-APP, but further along |
| Older **Society Portal** (Version 60) | `1qw_3kiU…` | `Society_Portal_Corrected (2)` | Earlier generation |
| "rENEWEd uCs pORTAl" | none | 28 Nov 2026 | Plain `.gs` copy, with a 43 KB README |

Both projects use the same Master Database spreadsheet, `18ysWWxadLCcOMO9DqyK-BIwGrcZJvQiY61HVW-v3k7Q`, the one SOCIETY-APP uses.

## All features: the service menu

The newest copy's menu is identical to SOCIETY-APP's.

**Members**
- **My Profile:** Profile Details · Shares Details · Historical Tally Data · Nominee Details · Update My Details
- **My Loans:** Existing Loans · Apply for New Loan · Track Loan Application · Loan Sanction Letters · Confirm Historical Loan Details
- **Membership:** Refer New Member · Track New Membership · New Membership Confirmation Letter · Request Membership Withdrawal
- **Payment Intimations:** Share Contribution · Loan Processing Fee · Loan EMI · Advance EMI · Part Payment of Loan · Foreclosure of Loan Account
- **Enquiry / Grievance:** Status of Membership Withdrawal · Status of Loan Foreclosure · Withdrawal of Nominee
- **Society Governance:** Meetings & Society Rules

**Administrators**
- **Pending Society Actions:** Confirm active membership · Member details awaiting approval · Member Reminders · Payment Verification · Requests & Grievances · Verify Loan Applications · Membership Applications · Withdrawal Applications
- **Member Records:** Update Missing Member Details · Upload Tally Excel · Add Member · Member Directory
- **Dashboard:** Dashboard Overview · Member Report & Loan Report · Withdrawal Members Report (From – To)
- **Loans and Advances Management:** Process Loan Applications · Complete Tally Loan Details · Loan Disbursement Funds · Recovery Review
- **Receipts and Payments:** Share Receipts · Share Fees Receipts · Loan Principal Receipts · Interest on Loan Receipt · Payment of Advance · Payment of Share Contribution Against Withdrawal of Membership · Other Payments
- **Finance and Registers:** Share Management · Loan Transactions · Tally Ledger & Voucher History · Financial Statements & Tally Import · Governance Finance
- **Governance and Settings:** Meetings & Governance · Society Settings · Announcements · Users & Access

**Recovery officers:** Assigned Recovery Cases.

**Behind the menu** (described in the README):
- Email OTP sign-in, with optional SMS OTP through MSG91.
- Sanction letters.
- Scheduled loan reminders.
- Meeting notices and voting.
- Member email registration.
- Recovery cases.
- The Loan Account Ledger.
- The Loan Fund Register (opening budget, receipts and transfers by bank).
- The Tally import bridge.

## Features only in the newer copy

SOCIETY-APP has none of these yet. It doesn't call them either, so nothing in it is half-connected.

**New files**
| File | What it does |
|---|---|
| `PaymentAllocationReview.js` + `PaymentAllocationUI.html` | An administrator splits one received payment across Society heads: EMI instalments, festival advance repayment, legacy interest only, and loan balance. Each part gets its own reference, so accounting can be retried safely. |
| `PaymentReviewEditing.js` + `PaymentReviewUI.html` | An administrator reviews and edits a member's loan payment allocation. The original submission is kept. |
| `VerifiedEmiReconciliation.js` + `…UI.html` | Corrects which month a verified EMI receipt counts towards. It never re-posts money or changes amounts. |
| `MappingActionAlerts.js` + `…UI.html` | A read-only admin alert listing unresolved Tally mapping and reconciliation items already in the portal. |
| `_loan-disbursement-funds-preview.html` | A design preview of icons for the Loan Disbursement Funds page. |

**New server features** (23) in shared files

*Administrator sign-in:*
- An SMS OTP option.
- Password sign-in, with a password the administrator sets after an email OTP.

*Payments:*
- An administrator can void a wrongly verified payment. The original rows are kept, the journal is reversed and the balances are restored.
- An administrator can re-verify a payment.
- The member sees a notice of the change and acknowledges it.

*Loans:*
- An administrator can approve or decline a loan eligibility relaxation.
- A "loan payment options" list for members: their regular loans and any opening balance.

*Historical (legacy) loans:*
- Members review a refreshed loan-terms notice and can comment.
- An admin dashboard count of legacy-loan cases.

*Other:*
- Members are told when a duplicate finance entry is found, and acknowledge it.
- An administrator can store a signature image for official letters.

**Only in SOCIETY-APP:** the loan and share summary cards (`getMyAccountSnapshot`) and `authorizeSocietyDocumentAccess`.

## UI and fonts

| | SOCIETY-APP (live, v12) | Newest copy in the zip |
|---|---|---|
| Body text | Fraunces (soft serif), Inter (sans) | **DM Sans** (400–800) |
| Headings | Fraunces | **Caveat** (handwriting script) |
| Society name | Inter, bold | **Audiowide** |
| Monospace | none | ui-monospace stack (figures, IDs) |
| Theme | Dark/light glass, teal and gold | Light only |
| Colours | Navy `#06101B`, teal `#35E8E0`, gold `#F2C46A` | Two palettes (see below) |
| Browser bar colour | `#070E16` | `#07356f` |

The newest copy has two colour palettes:
- **Teal-and-gold:** navy `#103f40`, deep navy `#061d3e`, green-teal `#13675d`, gold `#ffc72c`, page `#f3f5ef`, ink `#112b52`.
- **Warm "metallic":** charcoal `#3d3b43`, copper `#a35f43`, gold `#d4ad59`, page `#eef0f3`.

**Components in the newest copy** (from its stylesheet notes)
- "Stepwise vertical menu; action keys open in a three-column metallic grid."
- Raised piano-key action buttons, 142 px tall.
- A hanging member/administrator nameplate on the sign-in screen, under the Society seal.
- A regional banner with the motto, and handwritten script headings.
- Pill-shaped primary buttons with a navy-to-blue gradient and a gold border.
- A bottom bar fixed to the screen edge, with rounded top corners. The current tab is a raised copper-gold key.
- Prominent loan request rules, from the restored Version 60 look.

**Font trials** (`Portal_Font_Style_Preview.html`): Yatra One, Kalam, Caveat and Merriweather italic were compared as heading fonts, with DM Sans for body text. Caveat won.

**Installable site** (`EPF_Society_Installable_Site`) is a home-screen launcher like `launcher\` here:
- It has one "Open Society Portal" button, a manifest and a service worker.
- Its icons are 180, 192 and 512 px.
- It uses `display: standalone` and theme colour `#0b5147`.
- It points at a different deployment (`AKfycbySWXl…`), not the live one.

## Guides included

- `README.txt`: installation, SMS OTP setup and workflows.
- `DISBURSEMENT_WORKFLOW_TRIAL_GUIDE.md`
- `Finance_And_App_Icon_Setup.md`
- `Tally_Portal_Import_Bridge_Guide.md`
- `TALLY_HISTORY_MODULE_GUIDE.md`
- `CORRECTION_AND_INSTALL_GUIDE.md`
- `Branding_And_Guide_Setup.md`
- `Society_Portal_Member_Administrator_User_Guide.pdf`
- An email branding guide (inside a nested zip).

## Private data in the zip

The zip contains material that should not travel over WhatsApp. I did not open any of it.

- Member spreadsheets (`Member details.xlsx`, Tally workbooks).
- A bank statement PDF (`…SPM_PUNB…pdf`).
- A sanction letter.
- Small database files.
- `Portal_Preview_Chrome_Profile`, a saved browser profile that can hold sign-in cookies.

Keep it in one secure place, and delete copies from chats once they're saved.
