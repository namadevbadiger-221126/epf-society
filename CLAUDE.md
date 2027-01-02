# EPF Society portal: project brief

The Society: **THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY
LIMITED (R)**, Navanagar, Hubballi – 580025. **This is the registered name**
(owner, 27-12-2026, on a decision card: the name on the letterhead); it
replaces "The EPF Employees’ Co-operative Credit Society Limited" chosen on
20-12-2026. Every letter, PDF, email, link page and email sender name uses it
(`APP_CONFIG.SOCIETY_NAME`). Kept on purpose: `APP_CONFIG.SOCIETY_PAYEE_NAME`
(name in UPI requests when Settings has no payee name; a working QR is never
changed), and the name drawn on the login page and in the header of both apps,
the launchers and the app name, until the owner asks for them.

The owner works on this project from more than one device, only in Claude Code
cloud sessions. This file is how each new session knows the project without
being told again. Keep it up to date: when a decision is made or a task is
finished, update the relevant section in the same commit.

## Working rules (every session, every device)

- **At the start:** `git pull` so you have the latest version from GitHub.
- **After every edit or finished task:** commit with a clear message and push
  to the `main` branch. Do not leave changes only in the session.
- **At the end of every session that changed `SOCIETY-APP/`:** remind the
  owner, step by step, to update the live portal: (1) open Windows
  PowerShell; (2) paste
  `irm https://raw.githubusercontent.com/namadevbadiger-221126/epf-society/main/update-portal.ps1 | iex`
  and press Enter; (3) if the script says so, Apps Script editor → Deploy →
  Manage deployments → Edit → New version → Deploy; (4) paste any error back.
  Since 21-12-2026 step 4 is automatic: the script runs `clasp update-deployment`
  on the live deployment (the ID in the launcher link, …uCuUa46g; override with
  `%USERPROFILE%\epf.deployment.txt`) and prints the code stamp
  (`EPF_CODE_STAMP_`) that the Guided restart card should show.
  The owner's PC: Windows, no D: drive; clasp 3.4.1 is logged in; the project
  link is kept in `%USERPROFILE%\epf.clasp.json` (not in GitHub).
- **Both app copies:** before committing a change to `SOCIETY-APP/` or
  `SOCIETY-LIVE/`, run `python3 tools/check-app-copies.py` and fix any NEW
  DRIFT (or list it as on purpose, with the reason).
- **Version shown in the app:** before every commit that changes an app, run
  `python3 tools/set-version.py` (`minor` for a new feature, or a number). It
  sets the version, date and time (IST) in both apps and `EPF_CODE_STAMP_`.
- **Project size:** Apps Script refuses a project of about **10 MB** ("The
  project is too large to save"; 23-12-2026: 9.9 MB accepted, 10.4 MB refused
  for the Society app). Since 28-12-2026 both update
  scripts **pack the code on the owner's PC just before `clasp push`**
  (`tools/pack-app.js`: comments, spaces and names used only inside a function;
  nothing the app does): 8.27 MB → 6.80 MB, Society app 8.33 → 6.87. GitHub keeps
  the readable code; the Apps Script editor shows the packed one, one function on
  a line, so an error is found by its function name, not by the line number.
  Never pack in place in the repository. Packing fails → the full code is sent.
  The same check prints both sizes as sent, warns above 8 MB and fails above
  9.5 MB, also when a file cannot be packed. Test the packed code with
  `node tools/pack-app.js SOCIETY-APP --to=/tmp/pk/SOCIETY-APP`, then the dry-run
  runner with `--app=/tmp/pk/SOCIETY-APP`. Next places to make room, if needed:
  the dry-run tests (0.7 MB), the banner picture in `Styles.html` (0.4 MB). The cause
  was the two loan fund pictures (4.8 MB), now 290 px (shown at 58 px, look
  unchanged): both apps are about 6 MB. Never put large pictures in the code.
- **One session at a time**, so two sessions do not edit the same files.
- **This repository is PUBLIC** (it serves the launcher through GitHub Pages).
  Never commit member data, bank statements, Tally exports, real Excel/CSV
  files, passwords or login files (`.clasprc.json`, `.env`). Sample files must
  use made-up names and amounts and say so.
- Show the owner what will change and get approval before correcting real
  accounting data or deleting records.

## What is where

| Path | What it is |
|---|---|
| `index.html`, `manifest.webmanifest`, `sw.js`, `icons/` | Phone launcher, served by GitHub Pages. Opens the live portal. |
| `society/` | **Society app icon** for phones and PCs (GitHub Pages `…/epf-society/society/`): install page, manifest (standalone), icons in Society colours. See `society/HOW-TO-INSTALL.md`. |
| `SOCIETY-APP/` | Google Apps Script portal code (V8, timezone Asia/Kolkata). |
| `SOCIETY-APP/Config.js` | App settings, sheet names, Tally bridge spreadsheet ID. |
| `SOCIETY-APP/launcher/` | Source copy of the launcher, with `HOW-TO-PUBLISH.md`. |
| `SOCIETY-APP/Sample-Accounts-Book.xlsx` | Design of the new accounts book (made-up data). |
| `SOCIETY-APP/SOCIETYSOFT-findings.md` | Notes on the older SOCIETYSOFT.zip workspace and all portal features. |
| `SOCIETY-APP/backup-v12-before-merge/` | Old copy of the code; Git history makes it unnecessary. |
| `SOCIETY-APP/NewMember.js`, `NewMemberUI.html` | New member registration on one form (receipt read by itself; three short steps still offered); membership card on Home; administrator's page to correct and confirm the membership (both apps, same files). |
| `SOCIETY-APP/ProvisionalMember.js` | Provisional membership: opened when the form is sent, sign-in, first password, card, committee rule (both apps). |
| `SOCIETY-APP/TestMembers.js`, `TestMembersUI.html`, `TestPageUI.html` | **Test members**: three made-up members with test administrators, made and removed in one press, on Google Sheets of their own; "Fill this page" (both apps, same files). |
| `SOCIETY-APP/FirstPassword.js` | First password of a member without one = Member ID (CS + mobile) (both apps). |
| `SOCIETY-APP/EasyLoan.js`, `EasyLoanUI.html`, `EasyLoanButtonUI.html`, `EasyLoanConsentPage.html` | **Smart Loan** (ಸ್ಮಾರ್ಟ್ ಸಾಲ; "Easy Loan" until 25-12-2026): loan application by choosing, fee paid with it; floating button; surety / nominee page; fee refunds (both apps, same files). |
| `SOCIETY-APP/EasyLoanDeposit.js` | Loan against deposit: one payment within 1 to 3 months, reminders, adjustment with the deposit after a second approval (both apps, same file). |
| `SOCIETY-APP/LegacyDateCheck.js`, `LegacyDateCheckUI.html` | List of historical loan revisions whose dates may be one day early; look only (both apps, same files). |
| `SOCIETY-APP/AppFeedback.js`, `AppFeedbackUI.html` | Log out: on / off symbol, thanks and two questions answered by pressing; App Feedback page of the administrator (both apps, same files). |
| `SOCIETY-APP/MemberEnquiry.js`, `MemberEnquiryUI.html` | Enquiry / Grievance: member writes to the Society and reads the reply; office answers and decides nominee withdrawals (both apps, same files). |
| `SOCIETY-APP/StatusFlag.js`, `StatusFlagUI.html` | Status flag on everything a member gives (red / yellow / green / blue), and the Audit Cell's Member details list (both apps, same files). |
| `SOCIETY-APP/MemberIdChange.js` | Member ID corrected by the Audit Cell in every record; Tally read with the present ID (both apps). |
| `SOCIETY-APP/AmitaFontUI.html`, `fonts/amita-*` | English letters in Amita on every page (both apps, same file). |
| `SOCIETY-APP/AppVersionUI.html`, `tools/set-version.py` | Version, date and time (IST) at the bottom of every page (both apps). |
| `SOCIETY-LIVE/AnnouncementLineUI.html` | Letters and movement of the Society app's announcement line (Society app only). |
| `SOCIETY-APP/PaymentReviewRound.js` | Payment Verification in two rounds: ask the member to edit once, then Accept or Reject (both apps). |
| `SOCIETY-APP/AuditReview.js` | Audit of Accounted Records; Audit Cell sign-in (User Role "Auditor"), its reallocation final (both apps). |
| `SOCIETY-APP/SwitchAccount.js`, `SwitchAccountUI.html` | **Switch account**: a person who is member, administrator and Audit Cell goes from one to another without a new login; connected once per device and app (both apps, same files). |
| `SOCIETY-APP/MoneyMove.js`, `MoneyMoveUI.html` | **Show Money Move**: floating coin button and window: each payment divided by category, shares paid without the share fee pointed out; look only (both apps, same files). |
| `SOCIETY-APP/ShareCheck.js`, `ShareCheckUI.html` | **Members' Shares to Check**: every member whose number of shares does not agree, with the correct figure and its correction; joining payment put back after a PNB reset (both apps, same files). |
| `SOCIETY-APP/BankLineCheck.js`, `BankLineCheckUI.html` | Every recorded bank line against its entries: what is missing, too much, wrongly dated or without a member, put right in one press (both apps, same files). |
| `SOCIETY-APP/AuditNames.js` | Audit list: name of a loan payment (part payment / regular EMI) changed alone; many ticked records in one press; the member named on a fee (both apps). |
| `SOCIETY-APP/AuditLevels.js` | Audit Cell: the member the bank names, what stands now and after the change side by side, three audit levels, final approval with the member's code, narration changed (both apps, same file). |
| `SOCIETY-APP/MemberMove.js` | Payment recorded for the wrong member: moved to the right one, bank and cash (both apps). |
| `SOCIETY-APP/BulkRepayment.js` | Bulk repayment loans (no monthly EMI; interest to the chosen payment date), both apps. |
| `SOCIETY-APP/MemberExpense.js` | Society expense paid to a member: loan or expense is asked; a payment recorded as a loan is changed to the expense (both apps). |
| `SOCIETY-APP/LoanPayoutPlan.js` | Loan paid from PNB joins the member's open PLAN loan; list of older payouts to put on the loan (both apps). |
| `SOCIETY-APP/InterestStatement.js`, `InterestStatementUI.html` | Interest on Loans (read only): interest earned statement, working of each receipt, legacy interest of each loan (both apps). |
| `SOCIETY-APP/AdminPendingCases.js`, `AdminPendingUI.html` | Pending work on Administrator Home: folded lines, a radio button for each case (both apps, same files). |
| `SOCIETY-APP/AdminLevel.js`, `AdminLevelUI.html` | Office sign-ins: level signed in as on every page, whose turn each waiting case is, "Before you press" above the buttons (both apps, same files). |
| `SOCIETY-APP/SocietyHealth.js`, `SocietyHealthUI.html` | ***Society Wealth Card*** ("health card" until 27-12-2026) on Administrator Home: turning tiles with a liquid line: shares and loans, interest, cash, PNB, KCC (both apps, same files). |
| `SOCIETY-APP/ReceiptSplit.js`, `ReceiptSplitUI.html` | Tally receipt divided wrongly between shares, share fee and loan: corrected on 01-10-2026 after a second administrator approves (both apps). |
| `SOCIETY-APP/LoanToShares.js`, `LoanToSharesUI.html` | Payment from 01-10-2026 recorded on the loan although it was for shares / share fee: moved after a second administrator approves (both apps). |
| `SOCIETY-APP/SharesToLoan.js` | The other direction: payment recorded as shares although it was for the loan. One screen for both, "Move a Payment: Shares ↔ Loan" (`LoanToSharesUI.html`) (both apps, same files). |
| `SOCIETY-APP/AskBoxUI.html` | Questions and messages in a box on the page (`epfAsk_`, `epfConfirm_`, `window.alert`) in place of the browser's own small windows (both apps, same file). |
| `SOCIETY-APP/StatementFiles.js` | **Uploaded statement files**: "Remove this file" takes away one upload and everything recorded from it; one copy of a bank line kept by itself (both apps, same file). |
| `SOCIETY-APP/StatementFirst.js` | Reconciliation from the bank statement alone: every open line recorded in one press; statement money cannot be taken out; purpose changed by Admin-2 only (both apps, same file). |
| `SOCIETY-APP/MemberLinks.js`, `MemberLinksUI.html`, `MemberLinkPage.html` | **Private Links to Members** in bulk by email and WhatsApp; **WhatsApp to be sent**; the member's page `?todo=` (both apps, same files). |
| `SOCIETY-APP/EmailOutbox.js`, `EmailOutboxUI.html` | **Emails to be sent**: every email waits here until an administrator presses Send (both apps, same files). |
| `SOCIETY-APP/PaymentNumbers.js`, `PaymentNumbersUI.html` | One payment number, one payment: list of numbers on two payments, checked with bank and books; own number for each (both apps, same files). |
| `SOCIETY-APP/BankProof.js`, `BankProofUI.html` | A payment is confirmed only against the uploaded bank statement; one payment for several purposes told apart from a duplicate; refused payments checked; member details on pressing a Member ID or ledger name (both apps, same files). |
| `SOCIETY-APP/HeadMove.js` | Correct the Head of a Receipt or Payment: any head to any other, second approval (screen in `LoanToSharesUI.html`) (both apps, same files). |
| `SOCIETY-APP/LoanProvisionalShares.js` | Loan eligibility with share payments not yet confirmed from the bank; payout waits for them (both apps, same file). |
| `SOCIETY-APP/EmiRevision.js`, `EmiRevisionUI.html` | Revise Monthly EMI: wrong, missing or changed EMI, months worked out again, second approval (both apps, same files). |
| `SOCIETY-APP/LoanPayoutOpen.js`, `LoanPayoutOpenUI.html` | **Loans Paid, Not Yet on the Account**: loans the Society has paid that do not show on the member's loan; the payout page's balances, later entries and bank line (both apps, same files). |
| `SOCIETY-APP/PaymentVoucher.js`, `PaymentVoucherUI.html` | **Payment Vouchers** for loans paid out and every other payment; bank challan (two copies); PPS form for a cheque of ₹5 lakh or more (both apps, same files). |
| `SOCIETY-APP/LoanPapers.js`, `LoanPapersUI.html` | **Loan papers** after a payout: letter, schedule and forms on the letterhead as PDFs; member returns them, Loan Follow-up Officer checks; letterhead names; reminders (both apps, same files). |
| `SOCIETY-APP/DocumentPenalty.js` | Charge for late loan documents: ₹100 a day from the 31st day, waiver request first, then a separate payment (both apps). |
| `SOCIETY-APP/LatePenalty.js` | Late penalty: waiver request first, then paid only as a separate penalty payment; follows the total overdue (both apps). |
| `SOCIETY-APP/ShareDue.js` | Share payment that is less than the price: create the due (share value + fee) or record the rest as cash; share fee paid later (both apps). |
| `SOCIETY-APP/PartPayment.js` | Part payments kept until the rest is paid (Member Payment Credits), member told, completed by bank or cash (both apps). |
| `SOCIETY-APP/MemberPay.js`, `MemberPayUI.html` | Member payments: pay / upload without login, amount QR with the Society logo, receipt checks, acceptance by itself after the bank match (both apps). |
| `SOCIETY-APP/LoanFeePage.html`, `ReceiptCopyUI.html` | Processing fee page of the sanction letter's link; clean copy of a receipt for the second reading (both apps, same files). |
| `SOCIETY-APP/ProvisionalUpdates.js` | A member's email registration, profile and nominee update: in use at once, final acceptance by the administrator, earlier values kept to take it back (both apps). |
| `SOCIETY-APP/ProvisionalPayments.js` | Payments a member submits, shown at once as "Received, subject to bank check"; worked out only, never posted (both apps). |
| `SOCIETY-APP/PaymentLink.js`, `PaymentLinkPage.html` | Private link in the payment emails: opens that one payment without login (both apps). |
| `SOCIETY-APP/RecoveryDigital.js`, `RecoveryDigitalUI.html`, `RecoverySignPage.html` | Loan recovery without paper: notice approved and signed by one-time code, secure link for the member / surety / employer (both apps). |
| `SOCIETY-APP/TallyEarlierYears.js`, `TallyEarlierYearsUI.html` | Tally years 01-04-2020 to 31-03-2026 for administrators, display only (both apps). |
| `SOCIETY-APP/PnbReset.js` | PNB reset from 01-10-2026 and month-by-month statement upload (both apps). |
| `SOCIETY-APP/DryRun.js`, `DryRunTests.js` | **Dry-run tests** (also in `SOCIETY-LIVE/`): editor functions `epfDryRunAll` etc. See "Dry-run tests" below. |
| `SOCIETY-APP/TEST-PLAN.md` | Owner's step-by-step test list: dry run, look-only portal checks, Tally test-company import. |
| `tests/dryrun-local/` | Node runner for the dry-run scenarios with made-up workbooks (cloud sessions; not sent to Apps Script). |
| `SOCIETY-LIVE/` | **Society edition**: the Society app (Apps Script project of accounts@) with every feature of `SOCIETY-APP/`, in the Society app's own look. Sent by `update-society-app.ps1`. |
| `tools/pack-app.js`, `tools/vendor/` | Packs the code before it is sent to Apps Script (run by both update scripts); acorn and terser, unchanged copies with their licences. |
| `tools/check-app-copies.py` | Lists code that differs between `SOCIETY-APP/` and `SOCIETY-LIVE/`; allowed differences in `tools/app-copies-allowed.json`. |

Live portal (Apps Script deployment "Renewed"), opened by the launcher:
`https://script.google.com/macros/s/AKfycbxy7fZAskM0aEsoZaHgDebpsnuQpCDqtBoUcctnnJfEwbK7271zi7X4ULlj2i9CuUa46g/exec`

Code in GitHub does not change the live portal by itself: it must be sent to
Apps Script (by hand, with `clasp push`, or a future GitHub Action).

## Style decisions

- **Three looks: Light / Dark / Crystal** (owner, 21-12-2026: "restore the
  version with 3 themes"). Brought back from Apps Script **Version 45**
  (21-12-2026 00:30), which another session had sent straight to Apps Script
  without GitHub: `ModernTheme.html` (Aqua crystal + "Three looks" block,
  `html[data-look=light|dark|crystal]`), `FoldTopUI.html` (folding at the top
  of every page), `GatewayUI.html` (Light / Dark / Crystal buttons on the
  login page), `MemberHomeUI.html`, the look switch in `Index.html`
  (`epfSetLook`, `#lookPick`, key `epfTheme`, `data-theme` stays light/dark
  for older styles) and the app name in `Config.js`. Every feature added
  after Version 45 (Member-wise Transactions, clean-up, dry run) is kept.
  Personal portal only: the accounts@ Society app is not to be touched.
  Same day (owner: Light "flashes to the eyes, make it dull, don't change
  colour"): `#lightDim` at the end of `ModernTheme.html` lays a #E0E0E0
  multiply layer over the whole page in the Light look (white → about 88 %,
  every colour dimmed equally, clicks pass through; open dialogs get
  `brightness(.88)`). Dark and Crystal unchanged.
  Same day (owner: "Light, but the options below like Crystal"):
  `#lightCrystalOptions` in `ModernTheme.html` gives the Light look the
  Crystal option cards (cut-glass facets `--lk-cut`, gold edge light
  `--lk-glint`, thin gold rim), the Crystal hexagon icon art with light-gold
  glyphs (`--cx-ii`), and the gold tile bars; page, text and buttons stay
  Light.
  **Kannada font = Nudi 06** (owner, 21-12-2026, both apps):
  `NudiFontUI.html` (same file in SOCIETY-APP and SOCIETY-LIVE, included
  last in each `Index.html`) gives every font name the portal uses a
  Kannada-only face per weight pointing to the installed Nudi Unicode 06
  font (`local("NudiUni06e")` and variants), so Kannada letters use Nudi
  wherever it is installed. Owner chose "all phones too": where Nudi is
  not installed each face falls back to
  `fonts/nudi-uni-06e-kannada.woff2` on GitHub Pages (Kannada-only subset
  of NUDI UNI 06E.ttf, 37 KB; Nudi has no bold, so bold Kannada shows
  regular). Tested in
  Chromium: the local face wins over web fonts at 400 and 700, and falls
  back when missing. A weight range (100 900) on these faces made Chrome
  ignore them, so keep one face per weight.
  **Society logo = press button of every option** (owner, 22-12-2026,
  personal portal only): the three looks had hidden it (`display:none`).
  `LogoPressUI.html` (included after ModernTheme) brings it back on the home
  options, option lists and login options (`.opt i` in GatewayUI). Only a
  press on the logo opens the option; elsewhere on it shows "ಮುಂದುವರಿಯಲು
  ಲೋಗೋ ಒತ್ತಿ / Click on the logo to proceed" and lights the logo
  (`epfLogoPress_`). Keyboard and screen readers open it directly. Colours of
  the looks unchanged. Checked in a browser preview; not yet in Apps Script.
  **Floating Society QR button** (owner, 22-12-2026, personal portal only):
  `SocietyQrUI.html` (after LogoPressUI) puts a gold "Society QR" button at
  the bottom left of every login step; it stays while the page scrolls, moves
  gently up and down (not with reduced motion), and is gone after sign-in. It
  opens the bank's own QR (no amount) with the UPI ID to copy; server
  `epfGetPublicPaymentQr` (PortalIntegration, both copies, no login: payee
  name, UPI ID and QR picture only). Unlike the options, the whole button
  presses. Not yet tested in Apps Script.
  **Amount QR fixed** (22-12-2026, both apps): UPI apps refused every
  request with an amount ("Receiver's UPI ID or VPA is not available")
  because the Society's UPI ID is a merchant ID and our request left out what
  the bank's own QR carries. The owner paid ₹1 on test QRs with `mc=5021` and
  `mode=02` (with and without note / reference): all accepted.
  `buildSocietyUpiPaymentRequest_` (Scripts) now adds them; the code comes
  from Settings `PAYMENT_UPI_MERCHANT_CODE` (0000 = not a merchant ID), else
  `APP_CONFIG.SOCIETY_UPI_MERCHANT_CODE`. Opening the UPI app from a button
  sends `mode=04` instead; that route is not yet tried on a phone. **Any new
  amount QR must use this function.**
  Member payments redesign: built the same day, see "member payments rebuilt".
  The bullets below describe the earlier two-mode look and are partly
  replaced by this.
- Look agreed 19-12-2026 (latest owner's requests):
  - **Login first page ("home screen")**: the nameplate look. Card with gold
    rim: **plain steel grey** in dark mode (bright gold lettering; the stone grain was removed 20-12-2026 at the owner's request, card and nameplate now match the page sides), **light pink**
    in light mode (deep gold-brown lettering); the nameplate above it is
    plain steel grey in dark mode and white in light mode; **Algerian** gold lettering (pre-drawn `ART` SVGs:
    Society name plate, "Together We Grow…", "Save Time-ly, Share Time-ly"),
    the wooden "Serve / Secure Digitally" lamp sign, a little **Kalam** for
    the welcome line "Hearty welcome to the Society Application Portal"
    (Kannada below), gold "Log in" (ಲಾಗಿನ್) and App Preview buttons with the
    Society logo. No User Guide option. Photo banner keeps its 3:1 shape.
  - **Page background**: dark mode **steel grey** (#2B3136 → #9AA2A9), light
    mode **light pink** (see the first bullet). The light/dark switch stays.
  - **Text colours by mode** (ModernTheme "Mode colours" block; GatewayUI
    `MODERN` for step panels and the inner name board):
    - Light mode: light glass cards, dark ink text; tile/option names in dark
      gold-black (#3E2E08); headings in dark sky blue (#0B3D6B) with 3D depth.
    - Dark mode (the opposite): dark glass cards, light text (#F3EEE6);
      tile/option names light gold (#F6D98E); headings light sky blue
      (#A8DBFF); labels gold. Input boxes and light buttons keep dark text.
    - White only on black surfaces (buttons, table headers, share card).
  - **Inner pages and step panels** (`SOCIETY-APP/ModernTheme.html`, included
    last in `Index.html`): glass cards, black/pink pill buttons, Poppins text,
    headings in Lobster with a 3D extruded effect, coloured by mode (above). No underline highlighter (it drew
    stray lines on iPhone Safari).
  - Login styles live in the `MODERN` block of `GatewayUI.html`. Version 19
    (Apps Script, before the first clasp push) was compared 19-12-2026: all
    its features are present; its own gateway look differed (gold Kalam).
  - Logos load from the Drive image address in `Config.js` (not reachable
    from cloud previews; the preview uses `icons/icon-512.png`).
  - **Readability block (20-12-2026, owner's request)** at the end of
    `ModernTheme.html`: table headings white on a black band in both modes;
    dark-mode tables dark with light text (they were light grey with white
    text); dark-mode errors light red, money in/out light green/red; light
    buttons always dark text, the chosen tab/chip black with white text;
    dialogs follow the mode; small tags on a white fill. Checked with a
    contrast scan of Administrator Home, a form and Cash & Bank in both modes
    (no text under 4:1 left).
  - **Loading** (same date): the Society logo now fills the centre of the
    turning ring (round, all sides) on the first wheel and on in-page
    "Loading…" rings; while any "Loading / Checking / Saving / Recording…"
    line is on the page, a black **"Please wait · …" bar** stays at the
    bottom of the screen and the pointer shows busy (`showBusy` in
    `GatewayUI.html`, `#epfBusy` styles in `ModernTheme.html`).
  - **Cursor follows the page** (same date): when a page's content is
    replaced, its heading is brought into view and gets the keyboard focus
    (observer in `Scripts.html`); clicking the "Please wait" bar scrolls to
    the loading line; Cash & Bank "Record…" forms scroll into view with the
    first box focused, and its result message is scrolled into view; a clear
    gold focus ring shows the keyboard position in both modes.
  - **"Society updates" strip** (owner, 20-12-2026: make it like the Society
    app): Caveat handwriting (font added to Index), real announcements large
    (clamp 30–44 px) and running across the strip (`announcement-marquee`,
    4 s, slower for long text: half width / 70 px per s), status lines 22 px
    and still; colours follow the mode (block at the end of ModernTheme,
    size in `setAnnouncementContent_` in Scripts).
  - Input boxes, lists and text areas: dark text on a light box in both
    modes, also inside tables (fixed 20-12-2026: in dark mode the table's
    light text colour reached the boxes inside Cash & Bank forms). Long bank
    narrations wrap so the "In the portal" column is not cut off.
- Other shared screens use the **User Guide** style.
- Text alignment: short lines centred; paragraphs justified.
- Kannada labels sit alongside English where the portal already has them.

## Accounting design (agreed)

- Records start **01-04-2020**; one continuous book, no separate history area.
- Use Tally's **account groups and voucher types** as they are.
- Member ledgers carry aliases:
  - **SPAN-<id>**: share account (Capital Account)
  - **PLAN-<id>**: loan account (Loans & Advances, asset). As built in
    `MemberAccounts.js`, every loan of a member sits inside the one PLAN
    account; each loan keeps its own internal `LA-...` ID in the Loans tab
  - **FIXD-<id>**: fixed deposit (Loans, liability)
- Share fees, loan processing fees and membership fees go to **income
  ledgers**, not to member ledgers.
- Closed, inactive and society-only Tally ledgers are kept apart from member
  accounts.
- Outputs for audit: Day Book, Trial Balance, Receipts & Payments, Income &
  Expenditure, Balance Sheet, member account statements, and a **Tally
  upload** sheet so entries can be imported back into Tally.

## Loan accounts from Tally (decided and built 19-12-2026)

- **PLAN-<id> is the member's one loan account** (the loan ID). Every loan
  paid out (Fresh, Additional, Renewal) adds to its single balance and every
  principal repayment reduces it. The system-generated `LA-…` number is only
  the **application/sanction ID** of each loan, not a separate account.
- **Festival Loan is the only loan kept outside PLAN**: its own account **FLAN-<id>**.
- **Every active member has all 4 accounts** whatever the balance: SPAN,
  PLAN, FIXD and **FLAN-<id>** (Festival Loan account).
- Old loans are **not typed in by hand**: disbursements come from Tally
  Payment vouchers on the member's loan ledger; manual legacy rows are linked
  to them, never duplicated, and changes are shown for approval first.
- Exception: one member's loan predates 2020 (only the opening is in Tally);
  their fresh loan in the Oct–Dec 2026 gap will be re-entered.
- Interest: Tally posts it monthly (Journal / "Interest on advance"
  voucher). Never recalculate before April 2026; for each member, portal
  interest starts only after the latest Tally interest entry on that loan
  account.
- Built in `SOCIETY-APP/TallyAccountSetup.js` and the admin screen
  **Member Records → Member Accounts (SPAN, PLAN, FIXD, FLAN)** ("Preview
  from Tally", then "Apply"). Apply: assigns any missing SPAN/PLAN/FIXD/FLAN
  numbers (columns `FIXD Number`, `FLAN Number` in Members; CLM IDs give
  `PLAN-CLM0001` etc.; "Not a member" rows get none), opens ONE Loans row per
  member with a Tally debit balance and no open regular loan row (Loan
  Account ID = PLAN number, Opening Principal = Tally ledger closing
  30-09-2026 incl. interest posted, Opening Balance Date 01-10-2026,
  `Legacy Interest Through Date` = latest Tally `Interest_on_advance` date,
  EMI = the usual receipt amount or blank, rate 8 % unless the member row
  says otherwise, Source "Tally account setup", Refreshed Terms Notice
  Required YES), and writes each Tally "Pay Advance" once to the sheet
  **PLAN Loan History** (Application ID `TALLY-<voucher>-<yyyyMMdd>`).
  Members with an open loan row are only reported (difference shown);
  credit balances go to the Mismatch review. Dry run on the real bridge
  19-12-2026: 40 to open, 4 already linked, 30 repaid, 2 overpaid, 7 Tally
  IDs not in Members, 6 loan ledgers without Member ID. Older portal loan
  rows keep their `LA-…` Loan Account IDs.
- 19-12-2026: **new portal loans join PLAN** (`epfDisburseLoan` in
  `PortalIntegration.js`). A regular (non-Festival) loan's first spell:
  if the member has no PLAN row, the new Loans row gets Loan Account ID =
  PLAN number; if the PLAN row exists and is closed, or open and one of the
  regular balances being consolidated, it is **topped up** (other open
  regular rows are moved into it first by `epfTransferLoanBalances_`;
  then Application ID = the new application, old ones kept in `Previous
  Application IDs`, balances/terms/EMI from the sanction, Opening Balance
  Date = disbursement date so older interest is not charged again).
  **Owner, 22-12-2026 ("yes"): every new regular loan joins PLAN whatever
  its loan type** (`epfLoanJoinsPlan_` in LoanConsolidation.js, used by
  `epfLoanConsolidationPlan_` and `epfDetermineLoanRequestType_`); only a
  Festival Advance stays apart. Loans already open as separate LA- rows are
  not joined by themselves (listed in Cash & Bank → Balances). Sanctions
  made before this that left out a loan of another type are refused at
  payout with "The existing PLAN loan principal or sanction changed": update
  the sanction. Dry-run check in `epfDryRunPlanTopUp`. Second spells still use the row found by Application ID. Each
  portal payout is also written to **PLAN Loan History**. Festival loans
  are unchanged (their own row; FLAN number shown). Not yet tested in Apps
  Script.

## Portal is the record; Tally only receives (decided 19-12-2026)

- From now on **no more imports from Tally**: the portal spreadsheet is the
  book of record and entries go **out** to Tally. The Tally bridge is read
  only by the one-time Member Accounts setup, which also registers each
  member's Tally ledger names on the Members sheet (`Tally Share Ledger`,
  `Tally Loan Ledger`, `Tally FD Ledger`, `Tally Festival Loan Ledger`).
- **Tally Download** (`SOCIETY-APP/TallyExport.js`, `TallyExportUI.html`;
  Administrator → Finance and Registers → Tally Download (date range)):
  posted Journal entries between From and To become Tally vouchers
  (Receipt, Payment, Pay Advance for loans paid out, Contra, Journal), as
  Tally XML (Gateway → Import → Transactions; REMOTEID `EPFPORTAL-<journal
  id>` so a re-import does not duplicate) and a CSV in the bridge's "Tally
  Voucher Upload" layout. Tally-style interest (default): the EMI is
  credited to the member's loan ledger and the interest goes in a separate
  `Interest_on_advance` voucher to "<FY> INTEREST ON ADVANCES". Society heads
  use the sheet **Tally Export Ledger Map** (auto-created: Bank → Punjab
  National Bank A/c, Share Fee Income → Share Fees, Membership Fee Income →
  MEMBERS ENTRY FEES, Loan Processing Fee Income → Loan Processing Fees,
  etc.; unknown heads are added for the admin to name). Members with no
  Tally ledger get one in the file (S/L/FD/FL + name, alias SPAN/PLAN/FIXD/
  FLAN), registered on the Members sheet when the admin presses "Mark as
  sent to Tally" (sheet **Tally Export Log**; later downloads leave those
  entries out). Memo rows (Loan Fund Control) are left out; a reversal in
  the same dates cancels its original. Not yet tested in Apps Script or by
  an import into Tally.

## Data cleaning (decided 19-12-2026)

- Data is cleaned **outside the portal**, in a separate cleaning workbook
  (Google Sheets), then uploaded. Each row has an action: Keep, Edit,
  Merge with, Delete, Mark Closed, Mark Active, with reason, decided by and
  date. Delete is not allowed when a row has a balance (merge instead), and
  group totals must stay equal to Tally at 30-09-2026.
- **Closed members** keep their share and loan accounts, visible to
  administrators only. They get a **self-generated Member ID** `CLM-0001`,
  `CLM-0002`, … (never reused), with `SPAN-CLM0001` / `PLAN-CLM0001`.
  Active members keep `CS` + 10-digit mobile.
- Mismatches and duplicates must always offer **Edit, Transfer or Remove**
  (plus Keep). Transfer moves an amount to another account (e.g. an
  overpayment to "Payable to member", a fee in the share ledger to fee
  income) and must not leave a balance in credit; Remove is only for
  duplicates or test values that are not in Tally. The same choices are
  wanted in the portal's administrator screens.
- **Every member gets a FIXD account** (`FIXD-<id>`), even with a zero
  balance, alongside SPAN and PLAN.
- Portal users who are not Society members (ADMIN-2 Vishwas Badiger, the
  Recovery Officer, the Software Professional) are marked **Not a member**:
  no SPAN/PLAN/FIXD; their logins stay in Users & Access.
- Mismatch rules found 19-12-2026: portal `Opening Share Balance` is a count
  of Rs 100 shares; a Tally loan ledger with a CREDIT balance means the member
  overpaid and must not show as dues; an opening with an open Loans row and
  a blank "Regular Loan Snapshot Transferred To" is counted twice.
- 19-12-2026: portal screen **Administrator → Finance and Registers →
  Mismatch & Duplicate Review** added (`SOCIETY-APP/MismatchReview.js`,
  `MismatchReviewUI.html`). It lists share/loan mismatches against Tally,
  loans counted twice and duplicate receipts, and offers Edit, Transfer,
  Remove, Link (loan) and Keep. Transfers post a journal (source type
  `MISMATCH_TRANSFER`); overpaid loans also add a Member Payment Credit.
  Every decision is written to the auto-created sheet
  **Mismatch Resolution Log**, which hides resolved cases. Not yet tested
  in Apps Script.
  Fixed 19-12-2026 after live use: receipt dates show the full year
  (dd-Mon-yyyy); voiding a payment that was **split across heads** (Journal
  Source IDs `PI-…-S01`, `-S02` from PaymentAllocationReview) now reverses
  each part's Journal entry instead of stopping with "Journal entry was not
  found" (shared `epfVoidVerifiedPaymentRecord`, so Cash & Bank Remove
  benefits too). A duplicate with no Journal row at all may be voided only
  from the Duplicate Review (`EPF_VOID_ALLOW_MISSING_JOURNAL_`).
  Also fixed: duplicate receipts are grouped **one case per payment pair**
  (member + bank reference, all heads together, e.g. share fee + share
  contribution), the case lists each payment intimation with its status, and
  a payment already **rejected / withdrawn / closed by the member** is
  preselected for Remove. Voiding such a rejected payment is allowed only
  from the Duplicate Review (it reverses the receipts it left in the books).
- 19-12-2026: **Member Portfolio** added (`SOCIETY-APP/MemberPortfolio.js`,
  `MemberPortfolioUI.html`). Members: My Profile → My Portfolio. Admins:
  Member Records → Member Portfolio (search by Member ID or name). Shows
  Share, Loan and FD accounts with date-wise transactions, From/To dates,
  closing balances, loans availed, repayments, interest, FD deposit dates
  and a balance graph per account. Read-only. Source: Tally bridge
  `Portal Opening Import` (01-04-2026) + `Portal Voucher Import` (to
  30-09-2026), then portal `Share Transactions` and `Loan Account Ledger`
  from 01-10-2026. Opening + vouchers reproduce Tally's 30-09-2026 closing
  for all 172 mapped member ledgers. Do not use `Finance Tally Opening
  Import` Opening Dr/Cr for member balances: shares and loans are on the
  reversed side there. History before 01-04-2026 shows only as the opening
  until earlier Tally years are loaded (see 23-12-2026, Tally years from
  2020). Admins also see the Members-sheet
  figures with any difference.
  **Owner's standing requirement: the administrator portal must show
  everything.** 19-12-2026: the admin Member Portfolio page also loads an
  **all-member register** (`epfAdminGetAllMemberAccounts` in
  `MemberPortfolio.js`): every member with SPAN, PLAN, FIXD and FLAN numbers
  and balances, shares, last entry, the 6 most recent entries (Tally and
  portal), the open portal loan record when it differs from the ledger,
  "Paid in excess", Tally member IDs not in the Members sheet (marked), a
  search box, totals and a CSV download; "Full portfolio" opens the member.
  A dry run on 19-12-2026 gave share and loan totals equal to Tally for the
  mapped member ledgers.
- 19-12-2026: **View Member Portal** for administrators (Member Records →
  View Member Portal; `AdminMemberView.js`, `AdminMemberViewUI.html`). The
  admin picks a member and the portal switches to that member's own screens
  (a mirror of the member's saved record; no member password or code), with
  a black bar "Viewing … · view only", **Refresh** and **Back to
  administrator**. Calls carrying the view token go through
  `epfAdminViewAsMemberCall`, which runs only member READ functions listed
  in `EPF_VIEW_AS_ALLOWED_` (validateMemberSession accepts the view token
  only inside that call); anything else (submit, upload, consent, vote) is
  refused in the browser and on the server. Each opening is written to the
  Audit Log. What a member is still typing is not visible; saved entries
  show on Refresh. New member read functions must be added to the list.
- 19-12-2026: **members see history only from 01-04-2026**; the
  administrator's own screens are not limited. Member-side: My Portfolio
  (From is at least 01-04-2026, no pre-April loan archive), Tally history
  (`epfGetMemberTallyHistory`: From at least 01-04-2026, no archive), Shares
  Details (`getMyShares`: share transactions, Tally rows and receipts dated
  before 01-04-2026 are left out; the 01-04-2026 opening still shows).
  Helper `epfMemberHistoryVisible_` / `EPF_MEMBER_HISTORY_FROM_` in
  `PortalIntegration.js`. View Member Portal shows the **full history**
  (owner's choice): `epfMemberHistoryLimited_()` is false inside an admin's
  view call; the admin's Member Portfolio and register also show everything.
- 19-12-2026: **Cash & Bank Book** added (`SOCIETY-APP/CashBankBook.js`,
  `CashBankBookUI.html`; Administrator → Finance and Registers → Cash & Bank
  Book). Three tabs:
  - **Balances:** Cash in Hand, Punjab National Bank and KCC Bank from
    01-10-2026; opening = Tally closing at 30-09-2026, read from the bridge.
    Also the PNB statement against the book (as on the last statement
    balance date) and the loan fund register against the book balance
    ("Set fund equal to book" adds a MEMO row, no journal).
  - **Cash Book:** each cash receipt entered in the portal, to Confirm
    (received from whom) or Remove (voids the payment intimation, or posts
    a `CASHBANK_REVERSAL` journal; fund budgets also get a Reversal row).
    "Record cash deposited into PNB" posts a contra entry.
  - **PNB Statement:** upload uses the existing bank import (archive
    "Reconciliation Queue"). Lines match portal entries by direction, same
    amount, within 7 days, reference digits preferred; "Confirm matched
    lines" marks them RECONCILED. Missing lines are recorded by category:
    member payment (shares, EMI or part payment, processing fee; split and
    verified), cash deposit or withdrawal, expenditure, bank interest,
    suspense. Journal source IDs `BANKROW-<id>`.
  - Every decision goes to the sheet **Cash Bank Review Log**. "Bank" and
    "Punjab National Bank" in the Journal are both the PNB account. Not yet
    tested in Apps Script. Never commit the real bank statement.
- 19-12-2026: **Bank line suggestions** (`SOCIETY-APP/CashBankSuggest.js`):
  reads PNB narrations (UPI, IMPS, NEFT, RTGS, cash, charges, interest, own
  account), finds the payer from member mobile, UPI ID, name and bank, and
  learned Tally payees, and suggests a split (loan, shares + share fee,
  processing fee) from the member's Tally receipt history. New posting kinds:
  MEMBER_LEDGER, LOAN_PAID, OWN_ACCOUNT, and BANK_BULK (25 rows per call).
  The PNB Statement tab shows each line's suggestion (confidence High /
  Medium / Low, member, reason) with "Record as suggested", a "Suggested"
  filter, tick boxes (High ticked by default) and **Record ticked
  suggestions** (sent 25 at a time; the server re-works each suggestion and
  lists any line not recorded with the reason). OWN_ACCOUNT (FD/KCC) is
  one line at a time. "Something else…" opens the category form, now with
  Tally-style member payment (loan/shares/fee split), Tally-style loan paid
  and FD/KCC transfer, prefilled from the suggestion. Not yet tested in
  Apps Script.
- 19-12-2026 (after live use): Cash & Bank showed "You do not have
  permission to access the requested document" and the mapping summary said
  the **bank statement archive spreadsheet** (Settings
  `BANK_STATEMENT_ARCHIVE_SPREADSHEET_ID`) cannot be opened by the portal
  account (web app runs as the deploying account). Now: the book loads
  without it and shows the problem with the archive ID; errors name the
  step that failed; editor function **`epfCheckSpreadsheetAccess`** logs
  which spreadsheets the portal account can open (Master Database, Tally
  bridge, every `…SPREADSHEET_ID` setting); a **"Start a new bank statement
  archive"** button (action `NEW_ARCHIVE`, reason required, only when the old
  one really fails to open; old ID kept in the setting's Description and the
  Cash Bank Review Log). The Cash & Bank intro is now plain numbered steps.
- 20-12-2026: **one bank line for several members** (owner's request):
  Record… → "Paid for two or more members, or one member for several
  purposes (split)" (`epfCbPostSplit_` in `CashBankSuggest.js`, kind
  `SPLIT_MEMBERS`). One line per member and purpose; each line's For list
  offers that member's loans (EMI / part payment), shares, processing fees,
  and "Loan into PLAN, Tally-style" when the member has no portal loan. Lines
  must add up to the bank amount; a preview shows every member's postings
  before "Record for all". Portal loans go through verified payment
  intimations (at most two purposes per member); Tally-style lines post one
  journal per member (IDs `BANKROW-<id>-M1`, `CBL-<id>-M1`, `SHR-<id>-M1`).
  Everything is checked before posting; the bank line is marked once with
  all linked IDs. Not yet tested in Apps Script.
  Made easier to find (owner said the split was "not fixed"): every
  money-in line has its own **"Split between members…"** button, and the
  Member payment form has a "more than one member → split" button.
- 20-12-2026: **Quick entry** on the PNB Statement tab (owner: recording was
  slow, no bulk selection, splits needed members AND ledgers). "Quick
  entry" shows every open line with its own small editor: one or more lines,
  each a Member (then For: portal loan EMI, shares, processing fee, Tally-
  style loan into PLAN; money out: loan paid into PLAN) or a Ledger (money
  in: Cash in Hand, PNB FD, KCC, Interest on Bank Deposits, Other Incomes,
  fee incomes, Suspense; money out: expense heads, Cash in Hand, FD, KCC,
  Suspense), prefilled from the suggestion. A line ticks itself when it adds
  up; "Record ticked lines" sends 10 per call (`BANK_BATCH`,
  `epfCbBatchPost_`) and marks each line on the screen. One server routine
  records any mix (`epfCbPostLines_` in `CashBankSuggest.js`; member
  journals `-M1…`, ledger journal `BANKROW-<id>-L` or `BANKROW-<id>` when
  ledger-only). Recording no longer reloads the whole book: lines are
  marked on the screen and balances refresh when another tab is opened.
  A loan payment beyond whole EMIs is no longer refused: whole EMIs stay
  EMI and the rest is a part payment on the same loan
  (`epfCbSplitLeftover_`). Not yet tested in Apps Script.
- 20-12-2026: **Payment Verification → Review payment allocation** (owner:
  a foreclosure paid with interest the member worked out was refused as
  "exceeds the remaining loan balance"). A Foreclosure, Part payment or
  Administrator split component now has **Extra interest – worked out outside
  the portal, not yet charged**; on a foreclosure above the total due a button
  takes the excess as extra interest. It is added to the interest due for that
  payment only, paid as interest (never principal), shown in the preview and
  written in the loan transaction remarks with the admin ID
  (`reviewExtraInterest` in `PaymentAllocationReview.js` and
  `epfLoanPaymentAllocation_` in `PortalIntegration.js`; only the admin review
  can set it). The dialog is laid out in numbered sections (What the member
  sent, Payment as verified, Where the money goes with dues as small boxes,
  Reason and confirm, Check and accept), payment heads grouped (Loan
  repayment, Loan special cases, Shares and fees), readable in both modes.
  Not yet tested in Apps Script.
  Same day (owner: the extra interest was for April–July, a period never
  charged): Extra interest now needs **Interest period from / to** (To not
  after the payment date). The period goes into the loan transaction remarks
  ("Extra interest ₹… for 01-04-2026 to 31-07-2026, not charged earlier"),
  the Interest on Loan receipt Particulars and so the Journal line. For a
  payment accepted before this, Payment Verification → Recent records shows
  "Extra interest: period not recorded" and an **Interest period…** button
  (`epfAdminSetExtraInterestPeriod`: preview of every changed description,
  then apply; amounts unchanged; Payment Reverification Log "INTEREST PERIOD
  SET").
- 20-12-2026: **same money recorded twice / bank line already in the portal**
  (owner's case: a member's part payment verified AND an office "Interest on
  Loan" receipt with the same UPI reference). Payment Verification → Recent
  member payment records: rows of the same member with the same bank reference
  are marked ⚠; an office receipt (source RECEIPT, made by Accounting entries,
  Journal source type `ADMIN_RECEIPT`) gets **Remove this duplicate receipt**
  (`epfVoidStandaloneReceipt` in `PortalIntegration.js`: reason ≥ 10 chars,
  Journal reversal `RECEIPT_REVERSAL`, receipt kept as VOIDED, Payment
  Reverification Log "PAYMENT VOIDED", any bank statement line linked to it
  goes back to "to do"). Receipts of a member payment or of another routine
  are refused. Buttons renamed "Checked: correct" / "Note a problem (no
  change)" with numbered help. Cash & Bank → PNB Statement: every open line has
  **Already in the portal – link…** (`LINK_EXISTING`, `epfCbLinkExisting_` in
  `CashBankBook.js`): tick the portal entries offered (same reference, or same
  amount within 45 days; `links` from `epfCbLinkCandidates_`) or type a
  receipt / payment / journal number; they must add up to the bank amount;
  nothing is posted, the line is marked MATCHED_BOOK (log `BANK_LINK`); a
  payment awaiting verification is verified first. Open lines are now grouped
  (same amount in portal, same reference in portal, suggested, not in portal)
  and reconciled lines are folded into "Reconciled lines (n)"; confirming some
  matches marks only those on screen (no reload; server returns `doneIds`).
  Not yet tested in Apps Script.
- 20-12-2026 (owner: "Checked correct" was confusing): each recent payment
  row now shows one clear next step. Not yet checked → **Verify and submit**
  (prefilled remark); once verified the row shows a green **✓ Checked
  correct** badge with date, admin and remark, and the other actions fold
  under "Other actions". An office receipt duplicating another entry shows
  only **Remove this duplicate receipt** (button reads "Removing… please
  wait" while the server works); its twin member payment is verified on its
  own row. Problem noted → red badge and "Problem solved – verify and
  submit". Removed / rejected rows show a grey label. Server adds
  `Review State` / `Review Note` (latest MATCHED or DISCREPANCY FLAGGED log;
  dates as dd-MM-yyyy HH:mm).
  Follow-up (owner: the row kept coming back after "Checked: correct"): two
  member payments with the same reference, one made by the office from a PNB
  line (`From Bank Line` = the PI's Upload Reference when its Member Note
  says it came from the statement). That one now shows **Remove this
  duplicate payment** (void with a prefilled reason; the void already reopens
  the linked bank line), the member's own payment shows Verify and submit.
  Two real-looking payments get Verify + Void side by side. Cash & Bank now
  refuses to record a member payment from a bank line when the same member's
  money with the same bank reference is already in the Journal
  (`epfCbAlreadyRecorded_`, checked before posting; not in the "record the
  difference" route) and says to use "Already in the portal – link…".
  Fix (owner: Link did nothing, the line stayed): the typed-number box had
  the whole entry text pasted in ("Entry PI-… · name · date"), so the server
  refused "Entry" as not found and the error showed only at the top of the
  page. Now only number-like tokens (RCP-…, PI-…, JE-…) are taken, each once,
  numbers already ticked are dropped, and errors / "Linking… please wait"
  show inside the link form.
- 20-12-2026: **current balances beside bank suggestions** (owner's
  request): each suggested member on the PNB Statement shows "Now: Shares n
  (₹…) · Loan PLAN-… ₹… principal (+ interest / penalty) (as on …)", or the
  Tally loan balance at 30-09-2026 when the member has no portal loan
  (`epfCbBalanceBook_` in `CashBankBook.js`, sheets read once per book). The
  Record… member form shows shares and each portal loan's principal and
  payable-now amount once the member is chosen.
- 20-12-2026: **member paid more than the payment the portal accepted**
  (owner: bank ₹14,525, intimation accepted for ₹14,000; such cases to be
  re-verified). Link candidates now also include the same payer's entries for
  a smaller amount within 45 days (`samePayer`). PNB Statement has a filter
  and a group **"Amount differs from the payment the portal accepted –
  re-verify"** showing portal / bank / difference. In "Already in the portal –
  link…" ticking the smaller payment opens **Difference to record** (Quick-entry
  lines: member for shares / loan / fee / Tally loan, or a ledger), prefilled
  with the payer and shares when the difference is a multiple of ₹105. Server:
  `epfCbLinkExisting_` accepts `restLines`; `epfCbPostLines_(…, opts)` records
  only the difference (`alreadyTotal`, `alreadyIds`) and marks the bank line
  with the linked IDs plus the new ones. The accepted payment itself is not
  changed or posted again. Not yet tested in Apps Script.
- 20-12-2026: **late penalty is never taken from a payment automatically**
  (owner: the penalty is not yet decided by the Society meeting; the waiver
  option exists for that). `epfLoanPaymentAllocation_` assesses the penalty
  (it stays in Outstanding Penalty) but pays interest then principal only;
  penalty is collected only when an administrator enters it in an
  "Administrator split" (CUSTOM) allocation, or it is waived. Foreclosure
  needs principal + interest only and closes the loan with the penalty kept
  pending (noted in the Loan Closure Reason). The smart payment plan and Cash
  & Bank suggestions no longer deduct penalty (`payoff` =
  `payableWithoutPenalty` from `epfLoanDueSnapshot_`), and member/admin texts
  say the penalty stays pending until the Society decides. Payments already
  posted are unchanged.
  Same day, **Move penalty to loan EMI** (owner: money already recorded as
  penalty should go to the member's loan EMI). Payment Verification → "Late
  penalty taken from payments" → Show… lists every Journal entry that
  credited Penalty Income for a member (`epfAdminListPenaltyTaken` in
  `PenaltyMove.js`). "Move to loan EMI…" asks amount (part allowed) and
  reason, shows a preview, then `epfAdminMovePenaltyToLoan` posts Journal
  `PENALTY_TO_LOAN` (source `<JRN>-PM`, `-PM2`…; Dr Penalty Income, Cr Loans
  Receivable). For a portal loan payment its Loan Transactions / Loan Account
  Ledger / Payment Allocations rows move the amount from penalty to principal
  (EMI month allocation topped up to the EMI first) and the penalty goes back
  to Outstanding Penalty (pending, Society to decide). For other receipts
  (office receipts, Cash & Bank) a new verified repayment row is added to the
  member's open portal loan (EMI month asked, blank = part payment), or only
  the Journal when the member has no portal loan. Loans row principal is
  reduced; receipts and the original Journal stay, the penalty receipt gets a
  note; log "PENALTY MOVED TO LOAN". Tested with made-up data in a stub; not
  yet tested in Apps Script.
- 20-12-2026 (owner: after pressing Record the error appeared at the top of
  the page and the screen did not move to it): every Cash & Bank button that
  calls the server (`cbAction_`) now shows "Checking… / Recording… please
  wait" on the button and the result or error in a line right under that
  button (`cbLocalNote_`), scrolled to the middle of the screen; the top line
  keeps a copy.
- 20-12-2026 (owner's screenshot: Payment Verification refused an October EMI
  with "already has a verified transaction dated after the selected payment
  date"): the rule stays (loan payments must go in date order), but the
  message now lists the later entries (date, type, amount, LTX ID, payment
  ID) and says when one of them is a later loan payout / top-up whose carried
  balance left this payment out. **Decided by the owner 21-12-2026: an
  old payment dated before a later loan payout / top-up is recorded after
  the top-up as a principal reduction** (not reworked at its real date, not
  refused). Built (both apps): Payment Verification → Review payment
  allocation → the "What to do" box offers **Record it after the top-up
  (principal reduction)** when the blocking entry is a payout / top-up; it
  turns the loan line into a Part payment with `afterTopUp` (server:
  `d.reviewAfterTopUpBy`, administrator review only, Part payment lines
  only, no extra interest). `epfAfterTopUpPlacement_` (PortalIntegration)
  requires a verified payout / top-up after the payment date and places it
  on the loan's latest verified entry date (or As Of date, never future);
  `epfLoanPaymentAllocation_` then pays all to principal, assesses no
  penalty, and works out the interest charged meanwhile (principal × rate ×
  days / 365, `epfAfterTopUpSummary_`), shown in the preview and written in
  the Loan Transactions remarks. Loan rows use `details.loanPostingDate`
  (`loanRowDate()` in `epfPostLoanPayment_`); receipt and Journal keep the
  bank date. Crediting that interest is left to the Society. Dry run
  `epfDryRunPaymentAfterTopUp` (12 checks; all 309 pass in both apps).
  Code stamp 22-12-2026 01:55. Not yet tested in Apps Script.
- 20-12-2026 (owner's rule: **the bank record is final**; a member may submit
  the same money twice with different dates, one matched to the bank and one
  not; accepted payments not in the bank are to be listed separately and
  removed; errors must give the exact reason and the options):
  - Cash & Bank → PNB Statement: filter **"In portal, not in bank"** and a
    section at the end of the tab (`cbNotInBankHtml_`): 1. same member, same
    amount is in the bank on another date – probably submitted twice
    (**Remove this duplicate**); 2. not found in the bank at all (Remove –
    not received…); 3. payments out not in the bank (info); entries after the
    last uploaded statement date are folded (cannot be checked yet). Server:
    PNB rows get `afterStatement`, `canRemove`, `twin`; "in the bank" also
    counts a statement line linked by payment ID or receipt number
    (`inBankEntry`). Remove uses action `BOOK_REMOVE` (=`epfCbCashRemove_`,
    now for Cash and PNB; member payments are voided, office receipts go
    through `epfVoidStandaloneReceipt`, Cash & Bank entries are reversed).
  - Payment Verification → Review payment allocation: when a later loan entry
    blocks the payment, a **What to do** box checks the PNB statement for this
    payment and each later payment named in the error
    (`epfAdminPaymentBankCheck` in `CashBankBook.js`: linked line or same
    reference = in the bank; a same-amount line within 5 days is shown as
    "possible"), gives the advice (keep the one in the bank) and buttons:
    Reject this payment, Remove the later payment, Open Cash & Bank (in
    portal, not in bank). Tested in the browser with made-up data; not yet
    tested in Apps Script.
- 20-12-2026: **Ask for help box** (owner: a member or administrator types a
  doubt and gets an instant "go to this option and do this" answer).
  `SOCIETY-APP/HelpAssistantUI.html` (included in `Index.html`): a gold-rimmed
  "? Help" button at the bottom right of every screen (login page too) opens
  a panel; answers come from the built-in guide `EPF_HELP_TOPICS_` (topic:
  who = member / admin / all / login, path, steps, note, the screen's action
  and title, extra search words). Word matching, top 3 answers, "Common
  questions" chips, and an **Open …** button that opens the screen (only when
  that screen is in the user's menu; `setup` picks the Cash & Bank tab /
  "In portal, not in bank" filter). No internet service, no cost. **When a
  screen or rule changes, update its help topic in the same commit.**
- 20-12-2026 (owner: "Remove this duplicate receipt" kept coming back after
  2–3 clicks): `epfVoidStandaloneReceipt` refused every retry once an earlier
  attempt had posted its RECEIPT_REVERSAL but stopped before marking the
  receipt ("made by another routine (ADMIN_RECEIPT, RECEIPT_REVERSAL)").
  Its own reversal is now ignored when checking, and the retry finishes
  (the existing reversal is reused, nothing is reversed twice). The button
  now shows the result or the refusal reason on the row itself, not only in
  a pop-up.
- 20-12-2026 (owner: "Link and record the difference" stopped part-way with a
  later-loan-entry error and left an unverified payment; and asked for the help
  box to explain such errors):
  - Cash & Bank checks the loan date order **before** recording anything
    (`epfCbLoanOrderProblem_` in `CashBankBook.js`, called in
    `epfCbPortalReceipt_` and in `epfCbPostLines_` checks): the message lists
    the later entries and says what to do. If a payment created from a bank
    line still cannot be verified, it is withdrawn at once (REJECTED with the
    reason) so nothing is left half-done.
  - Help box: error topics (`err` pattern) for the common messages (later
    loan entry, stopped part-way, already in the portal, exceeds balance,
    foreclosure short, amounts do not add up, administrator split, EMI month,
    receipt from another routine, permission, reason too short, member not
    found, session expired). Every red error (`.is-error`, `.pa-err`) gets a
    **"? What to do"** button under it that shows the matching answer right
    there, also inside pop-up dialogs (`epfHelpWatchErrors_`).
  - A copied error message can be pasted into the Help box: error topics are
    matched first (the box says "Type your doubt, or paste the error message").
  - Clicking a red error message (or Enter on it) opens the Help box with the
    message filled in and its answer shown; inside a pop-up dialog the answer
    opens in place. Nothing reloads, so the user stays signed in and on the
    same screen.
  - Members get member answers only (no record numbers, no spreadsheet);
    an unknown error tells them to report it through Enquiry / Grievance and
    not to submit the payment again. Administrators also get **Check the
    records in the spreadsheet**: one button per number in the message
    (PI-, LTX-, RCP-, JRN-, LA-/PLAN-/FLAN-, CS…/CLM-) opening its row in a
    new tab (`epfAdminLocateRecord` in `SOCIETY-APP/HelpLocate.js`,
    read-only, administrator session required).
- 20-12-2026 (owner: show the member's current balance and recent receipts
  against a bank line): every open PNB line whose member is known (suggested,
  payer in the narration, matched or linked entry) shows a member box: name,
  "Now: Shares … · Loan … principal (+ interest / penalty)" and the last 5
  receipts (date, amount, head, PI/RCP number, reference, in bank / not in
  bank yet / cash). Server: `x.member` on statement rows and
  `epfCbRecentReceipts_` in `CashBankBook.js`; the Record… member form also
  lists the recent receipts (`recent` from `epfAdminCashBankMemberOptions`).
- 20-12-2026 (owner: recording takes too much time): **speed**. The Master
  Database is opened once per server call (`EPF_SPREADSHEET_CACHE_` in
  `epfGetSpreadsheet_`), not once per sheet read; adding a row reads only the
  header row (`epfAppendRecordUnlocked_`), not the whole sheet; the bank
  statement archive is opened and its sheets checked once per call
  (`EPF_FINANCE_ARCHIVE_CACHE_`; its queue rows are still read fresh). Cash &
  Bank shows "Done in N s." under the button after a save. Still slow by
  nature: the member email on verification and full reads of large sheets.
  Not yet tested in Apps Script.
- 20-12-2026 (owner: two statement files with overlapping dates were
  uploaded, so many lines were in the archive twice and errors followed; the
  owner had already reconciled without knowing from which copy): the upload
  skipped a line only when file name AND row were the same. Now
  `epfBankLineFacts_` / `epfBankLineSame_` (FinancialStatementsIntegration.js)
  compare the bank line itself: same account, date, in/out and amount, then
  equal running balance when both have one (different balances = two real
  transactions), else same reference, else same narration (letters/digits
  only). The upload skips such lines from any earlier file and names a few.
  Cash & Bank → PNB Statement shows a red box **"Same bank line uploaded
  twice"** (`epfCbStatementRepeats_` in CashBankBook.js; copies from the same
  upload are never paired): the copy kept is the one already recorded/linked,
  else the one uploaded first; Preview → "Set aside the copies" (action
  `BANK_REPEATS`, reason ≥ 10 chars) marks the extra copy Status DUPLICATE,
  decision REPEATED_UPLOAD (row stays, nothing posted; log
  BANK_REPEAT_SET_ASIDE). DUPLICATE rows are no longer bank lines anywhere in
  Cash & Bank. When both copies were recorded, the extra booking then shows
  under "In portal, not in bank" for removal. Help topic added. Tested with
  made-up lines; not yet tested in Apps Script.
- 20-12-2026 (owner: a member paid the share contribution without the share
  fee; keep a share fee due account and, when paid, account it as share fee
  received): **Share Fee Receivable** (`SOCIETY-APP/ShareFeeDue.js`; Tally
  map "Share Fees Receivable", Sundry Debtors). Accounting **confirmed by the
  owner 20-12-2026**: share fee is income when the shares are allotted,
  whether paid or not; if unpaid it is due from the member: shares without
  the fee → Dr Share Fee Receivable / Cr Share Fee Income (₹5 a share); fee
  received later → Dr Bank / Cr Share Fee Receivable. A member's due = Journal
  balance of that account for the Member ID (`epfShareFeeDues_`). Cash & Bank
  member purposes `SHARES_NOFEE` (₹100 a share, groups of 5) and
  `SHARE_FEE_DUE` (not more than the due) in Record… / Quick entry / split;
  they post Tally-style through `epfCbLedgerPrepare_`/`epfCbLedgerPost_` as a
  separate group of `epfCbPostLines_`. Balances tab: "Share fees due from
  members" (list, `epfAdminShareFeeDues`) and "Add a share fee due" for shares
  already recorded without the fee (`epfAdminShareFeeDueAdd`, preview,
  Journal `SHARE_FEE_DUE`). Member boxes show "Share fee due ₹…". Payment
  Verification (member intimations) still takes shares at ₹105; not changed.
  Same day (owner's screenshots): every money-out PNB line has **"Loan paid to
  a member…"** (opens the Tally-style loan form with the Member box; the
  option existed only inside "What is this?"); recent receipts with the same
  amount and reference twice are flagged (same bank line recorded on both
  uploads); removing a Cash & Bank entry (`epfCbCashRemove_`) now also marks
  its Share Transactions / Loan Account Ledger rows (Receipt Number = journal
  ID) REVERSED, so shares and loan balances stop counting it. Tested with
  made-up data; not yet tested in Apps Script.
- 20-12-2026 (owner: "somewhere it accepts the duplicate, somewhere it says
  already in the records"): the same-reference check (`epfCbAlreadyRecorded_`)
  was missing on the Tally-style member route (`epfCbPostMemberLedger_`, used
  by "Record as suggested" and ticked suggestions); added. New
  `epfCbOtherCopyProblem_` (CashBankBook.js) refuses to record or link a bank
  line whose copy from another upload is already recorded/linked, with the
  way out (set the copy aside); called in `epfCbFindStatementRow_` and in the
  bulk and batch loops, so every recording route checks the same way.
- 20-12-2026 (owner: recording and verifying a shares receipt still slow; and
  "Remove this duplicate" refused with "A later or same-day verified movement
  exists on this loan account"):
  - **Speed.** A test with an in-memory sheet stub showed one Cash & Bank member
    receipt doing 40–86 full sheet reads. Now each sheet is read once per
    server call until something is written (`EPF_READ_CACHE_` in
    `epfReadTable_`, records copied on return; meeting sheets not cached). To
    be safe whatever code writes, `epfGetSpreadsheet_` returns the Master
    Database wrapped by `epfWatchWrites_` (Proxy): any set…/clear…/delete…/
    insert…/append… call on it, its sheets or ranges empties the cache first;
    the helper writers and `epfJournalPost_` empty it too. Cash & Bank
    Journal entries are also worked out once per call
    (`EPF_CB_JOURNAL_CACHE_`). Same stub run with and without the cache gave
    identical sheets; reads fell 86→55, 79→41. Each Cash & Bank action now
    returns `timing` (sheet reads, Journal postings, emails, slowest steps;
    `epfProfileStart_`/`epfProfileSummary_`), shown after "Done in N s".
  - **Duplicate in the middle of a loan.** `epfVoidVerifiedPaymentRecord`
    refuses to void a loan payment with a later/same-day verified movement.
    Cash & Bank BOOK_REMOVE now checks on the server that the same member's
    same amount is in the bank under another payment (`epfCbBankTwin_`: linked
    to a statement line, within 62 days, split parts added up) and then sets
    `EPF_VOID_DUPLICATE_SHIFT_`: the copy is voided, the Loans row gets back
    the principal/interest it took off (As Of date unchanged, closed loan
    reopened if needed), and every later Loan Transactions row's New
    Outstanding Principal/Interest is raised by the same amounts with a note.
    The message gives the interest not charged meanwhile (principal × rate ×
    days / 365) to take as Extra interest if the Society wants. Ordinary voids
    keep the old rule. Help topic for the error added. Tested with made-up
    data in the stub; not yet tested in Apps Script.
- 20-12-2026 (owner: a payment split into shares and loan EMI showed as "not
  in bank" and could not be removed): one bank amount recorded in the portal
  as two or more payments. `epfCbBook_` now looks, for each open money-in line
  without a same-amount match, for the member's (payer / suggested / same
  reference) unmatched receipts within 7 days whose total equals the line
  (up to 10 entries, smallest set): the line gets `parts` and those entries
  are offered in its link list pre-ticked (`part`); the PNB rows get `partOf`
  and no Remove. "In portal, not in bank" shows them first as "Received in ONE
  bank amount, recorded here in parts – link, do not remove" with **Link to
  the bank line…** (opens that line's link form with the parts ticked).
  Tested with made-up data in the stub; not yet tested in Apps Script.
- 20-12-2026 (owner asked whether the Help box covers everything recent):
  checked all topics; added the missing ones (errors "uploaded twice and the
  other copy is already recorded" and "share fee paid is more than due";
  slow recording / "Done in N s"; member balance and recent receipts beside a
  bank line; what the Recent member payment records buttons mean). Search
  test with typed questions and pasted errors found the right topic each time.
- 20-12-2026 (owner: emails must come from the Society address
  accounts@epfcoopsocietyhubli.com, not the owner's personal Google account):
  every portal email goes through `epfSendSocietyEmail_` (Main.js), now via
  `epfDeliverSocietyEmail_`: if the address (Settings row
  SOCIETY_SENDER_EMAIL, default accounts@epfcoopsocietyhubli.com) is a
  verified Gmail "Send mail as" address of the deploying account (or is that
  account), GmailApp sends From it; otherwise MailApp sends with the name
  "The EPF Employees' Co-operative Credit Society Ltd" and Reply-To the
  Society address. Editor function `epfCheckEmailSender` logs which applies
  and asks for the new Gmail permission (must be run once after the update,
  or GmailApp calls are refused; email then falls back to MailApp). Long-term
  alternative: deploy the portal from the Society's own Google account.
  Same day, owner's choice: the Society name is corrected everywhere to the
  registered name, "The EPF Employees’ Co-operative Credit Society Limited"
  (typographic ’ so JS strings need no escaping; capitals "THE EPF
  EMPLOYEES’ …" where the text was in capitals): Config.js `SOCIETY_NAME`
  and 48 typed copies in letters, sanction letters, meeting notices,
  reminders, recovery notices, signatures and the logo alt text. The
  signature clean-up pattern in Main.js accepts both the old and new name.
  Do not reintroduce "EPF Staff …". **Replaced 27-12-2026**: see the registered
  name at the top of this file.
  Same day the owner set it up: accounts@epfcoopsocietyhubli.com is a Google
  Workspace account; it was added to the deploying Gmail as "Send mail as"
  through smtp.gmail.com:587 (TLS) with an App password of accounts@ (2-Step
  Verification on), confirmed from the accounts@ inbox; epfCheckEmailSender
  run afterwards. If the App password is ever revoked, Gmail stops sending as
  accounts@ and the portal falls back to Reply-To.
- 19-12-2026: detail pages no longer show the administrator loan-queue
  buttons and alert panels (historical loan actions, Society actions,
  Mapping and reconciliation) above the page; they stay on the Administrator
  Home and on Verify/Process Loan Applications (`setDetailContextFor_` in
  `Scripts.html`, `data-focus` CSS in `Styles.html`).
- 19-12-2026: **Loan application fixes** (taken from another session's log,
  no style changes): only member-facing eligibility rows; share top-up prompt
  when the request is over the limit; Special Loan option only when more
  shares cannot cover it; worked examples collapsed by loan status; "Refresh
  latest Society data" button; rejected payment corrections can be closed by
  the member; a new application needs the previous month's salary slip; an
  INCOMPLETE_DETAILS application can be edited from Track Loan Application
  (same row, `Member Edit History`). Nominee update: guardian fields only for
  nominees under 18; nominee values that just repeat the record are ignored;
  the administrator can accept nominee changes without the terms flag.
- 21-12-2026 (owner: transactions mixed up by members submitting twice, two
  overlapping statement files reconciled out of order, EMI months out of
  order): **Member-wise Transactions** (`SOCIETY-APP/MemberTransactions.js`,
  `MemberTransactionsUI.html`; Finance and Registers → Member-wise
  Transactions; both apps). All members first (most to fix on top, CSV), then
  one member: every PNB line that belongs to the member (linked entry, Member
  ID on the line, or payer in the narration), portal entries that moved PNB /
  Cash, submitted payments, from 01-10-2026, grouped per bank amount, each
  with To fix / To check / OK and a suggestion + button to Cash & Bank or
  Payment Verification: recorded twice/thrice (keep the one with the bank
  reference, remove the rest), copy from the second statement file, already in
  portal → link, member submitted again while waiting, not in bank, cash not
  confirmed, bank lines with no member (loan paid without a name). Also the
  EMI months recorded per loan in date order (month twice, out of order,
  missing). Tested with made-up data; not yet tested in Apps Script.
  Same day (owner: read-only is not enough; EMI due date moved only recently
  from the last week of the month to the 5th, so late penalty must not apply
  yet; clean duplicates without emailing members; two-level review; audit):
  - **Late penalty is off** unless the Settings row `LATE_PENALTY_START_DATE`
    holds a date (then only EMIs due on or after it). `epfLatePenaltyApplies_`
    (MemberTransactions.js) gates the 3 penalty calculations in
    PortalIntegration (schedule, projected, per payment) and the reminder
    late fee. Changed from the Late penalty box on Member-wise Transactions.
  - Actions on the member page, each only **prepared** by one administrator
    with a reason and carried out when a **different** administrator approves
    (sheet **Member Cleanup Requests**, `epfAdminPrepareCleanup` /
    `epfAdminDecideCleanup`; the "what will change" text is worked out again
    on approval and must be the same): Remove a duplicate / wrong booking not
    in the bank (`epfCbCashRemove_`), Reject a payment submitted twice,
    **Put EMI months in date order** (`epfAdminReorderEmiMonths`: earliest
    receipt pays the oldest month from the start month; only EMI Month /
    EMI Months / EMI Month Allocation Details change; Verified EMI Allocation
    Audit), Move penalty taken to the loan EMI (PenaltyMove), **Cancel
    pending late penalty** (one loan or all members: Outstanding Penalty 0,
    "Penalty Waiver" rows in Loan Transactions and the loan ledger, no
    Journal), Set the penalty start date. Approval runs with
    `EPF_SUPPRESS_EMAIL_` (checked at the top of `epfSendSocietyEmail_`), so
    no email goes to the member; apply paths refuse to run outside an
    approval (`EPF_MT_APPROVING_`).
  - **Clean-up Audit** (Finance and Registers): every request with preparer,
    approver, change and result; Checked / Open again with notes; CSV.
  Tested with made-up data (stub + browser); not yet tested in Apps Script.
  Same day (owner: no correction / reverification email; show the member on
  their phone what happened): My Loan Account shows **Corrections made in
  your account** (`epfGetMyAccountChanges`, member read function, also in
  `EPF_VIEW_AS_ALLOWED_`; `hubLoadAccountChanges_` in MemberHubUI): every
  DONE clean-up request of the member, plus their "Penalty Waiver" rows from
  an all-members cancel (matched by `(MCR-…)` in Remarks), with date, plain
  words, amount and the change; the admin's reason is not shown.
- 21-12-2026 (owner: cleaning one by one takes longer than uploading again;
  chose "Everything, loan payouts too"; "Dont touch tally related historical
  data"): **PNB reset + month-by-month statements** (`SOCIETY-APP/PnbReset.js`,
  both apps). Cash & Bank → PNB Statement → **Start again: reset all PNB
  records from 01-10-2026**: Preview (`epfAdminPnbResetPreview`), Prepare
  (clean-up request action `PNB_RESET`), a **second administrator** approves
  in Member-wise Transactions → Waiting for approval, no email. On approval
  (`epfPnbResetApply_`): a Drive copy of the Master Database and the statement
  archive first (stops if it fails); every portal Journal entry dated from
  01-10-2026 that moved PNB gets a `PNB_RESET_REVERSAL` (dated like the entry;
  penalty moves from those payments too); verified payments VOIDED, waiting
  bank payments REJECTED, office receipts / loan transactions / loan ledger /
  share rows / allocations / credits marked, Loans balances set back by what
  those entries did (a loan opened by a reset payout → CANCELLED), fee
  applications back to processing-fee pending; PNB statement lines Status
  **RESET** (no longer bank lines; they no longer block a re-upload). Every
  record is listed in sheet **PNB Reset Register**; Settings `PNB_RESET_AT`.
  Never touched: entries before 01-10-2026, Tally sources (TALLY/OPENING/
  SNAPSHOT/LOAN_ROW/LEGACY/IMPORT/MISMATCH, `TALLY-` IDs), the Tally bridge,
  PLAN Loan History, "Finance Tally Voucher Import", cash-only entries.
  Reset loan payouts: their re-uploaded bank line shows **Put back the loan
  payout** (action `RESTORE_PAYOUT`, `epfPnbRestorePayout_`: same amount within
  15 days; Journal `PNB_RESTORED_PAYOUT`, rows back to VERIFIED, loan balance
  back, cancelled loan active). The upload is now **month by month from
  October 2026** (`epfCbUploadMonth`, `epfPnbStatementMonths_`): the screen
  asks for the next month; a month needs every earlier month uploaded in full
  (uploads before the last reset do not count); the running month is uploaded
  again at month end. Members see a note in My Loan Account (Corrections).
  Dry-run scenario `epfDryRunPnbReset` (28 checks); not yet run in Apps
  Script.
  Same day (owner: "make it automatic navigation … only accept or deny"):
  **Guided restart** card at the top of Cash & Bank (opens on the PNB
  Statement tab by itself; `epfPnbGuideState_` → book `guide`; UI
  `cbGuideHtml_` / `cbWireGuide_`). Stages: START (preview, Accept =
  prepare, Deny = hide on this device, localStorage `epfPnbGuideNo`),
  WAITING (preparer can only withdraw: decision `WITHDRAW` in
  `epfAdminDecideCleanup`), APPROVE (second admin Accept / Deny), DONE
  (check, then each pending bank line oldest first with its proposal:
  Put back payout / confirm match / record suggestion; Deny skips; no
  proposal → Record it by hand…; when none left, the next month's upload).
  No theme change (existing classes only). Dry run 31 checks.
  Same day (owner): the monthly upload has **Open PNB corporate login**
  (`cbPnbLoginHtml_` / `cbWirePnbLogin_`; address = Settings row
  `PNB_LOGIN_URL` if https, else https://ibanking.pnb.bank.in/,
  `epfPnbLoginUrl_`), with the month's dates to download; when the owner
  comes back to the portal tab it opens the upload box and points to the
  file box. The download itself happens on PNB's site.
  Same day (owner: upload only after cleaning; upload by dates too; refuse a
  file that leaves dates out): every statement upload needs the reset done
  (`epfPnbUploadReady_`; the form shows only the PNB login and a note
  before it). **By dates** (`epfCbUploadRange`): From must be on or before
  the day after the last saved date (coverage from 01-10-2026 over the
  Statement Upload Log after the reset, `coveredTo` / `nextFrom` in the
  months info), else "Dates missing: … to …"; when the file starts exactly
  on that day its first day's opening balance must equal the saved closing
  balance (`epfPnbClosingBefore_`, `opts.prevClosing` checked in
  `epfFinanceImportBankStatementBridge` before anything is written; skipped
  when a day's order cannot be told). Dry run 39 checks.
  Fix (owner, after the real reset: October's first line was refused as
  "uploaded twice … already recorded as PI-…"): `epfCbOtherCopyProblem_` and
  `epfCbBankTwin_` now ignore lines with Status RESET (they only skipped
  PENDING/DUPLICATE). The refusal happened before posting, so nothing was
  counted twice. Dry run 42 checks.
  Owner still saw it after deploying: `epfCbOtherCopyProblem_` now also lets
  a line through when the other copy's linked entries are no longer live
  (`epfCbLinkedStillLive_`: no unreversed Journal entry moving PNB for those
  numbers). The Guided restart card shows "(code of …)" from
  `EPF_CODE_STAMP_` (PnbReset.js) so the owner can see which code is live;
  bump it with each change to these screens. Dry run 43 checks.
  Fix (owner, 21-12-2026: after the 23:05 code, Accept on the 01-10-2026 line
  was refused "payment date is earlier than this loan account's recorded
  balance date"): the reset set principal back but left each loan's
  `Outstanding As Of Date` (and October interest) at its last reset payment
  (e.g. 27-10-2026). Now `epfPnbLoanBefore_` gives a loan's state just before
  its first reset entry (last kept verified Loan Transactions row before that
  date with its New Outstanding figures, else Opening Balance Date / Opening
  Principal / Opening Interest); the reset sets date, interest and penalty to
  it (principal must agree within ₹1, else a warning). For the reset already
  carried out: the Guided restart card first shows **Set n loan balances back
  to before the reset** (`loanFix` in the guide state, `epfPnbLoanDatePlan_`;
  Accept = action `LOAN_DATE_FIX`, `epfPnbLoanDateFix_`: only As Of date,
  Outstanding Interest / Penalty change; register Kind LOAN_DATE_FIX; loans
  with kept entries on/after that date or a principal difference are listed
  to check by hand). Put back payout now moves the loan's date to the payout
  date, adding interest on the old principal up to it. Code stamp
  22-12-2026 00:00. Dry run 51 checks.
  Then (owner: a 28-10-2026 loan closure could not be recorded, "the interest
  calculated from the date of latest interest record is missing"; "it is only
  legacy interest balance", never "extra interest"): the before-reset state of
  a loan opened from Tally is dated the Tally closing (day before Opening
  Balance Date, 30-09-2026) and carries its **legacy interest balance**
  (`epfPnbLegacyInterest_`: stored Opening Interest / Legacy Interest Balance
  at Opening / Base + Calculated Addition, else worked out by
  `epfLegacyLoanTallyInterestCalculation_` from Legacy Interest Through Date
  to 30-09-2026; Tally bridge read once per plan, `epfPrWithBridgeMemo_`).
  The guide step (now "Put n loan balances right") covers every open loan
  opened 01-10-2026, not only reset ones: SET (no payment since) or CATCHUP
  (payments already recorded again without it: left-out legacy interest +
  01-10-2026's interest added to Outstanding Interest once, register Kind
  LEGACY_INTEREST_CATCHUP). Legacy fields are stored on the Loans row.
  Bug fixed: the legacy calculation's group test missed "Loans & Advances"
  (now `epfIsLoansAndAdvancesGroup_`). Bank line proposal **Loan closure**
  (`epfCbLoanClosure_` in CashBankSuggest): when the amount is at least the
  payoff on the bank date, text shows interest (with the legacy interest
  balance) + principal and BANK_BULK records a foreclosure; more than the
  payoff → shares if a ₹525 multiple, else no proposal and the card says how
  much more. Journal: `epfJournalPost_` never reuses a REVERSED entry for the
  same source (bank line removed and recorded again): the new one gets
  Source ID `…-R1`, `-R2`. Code stamp 22-12-2026 00:45. Dry run
  `epfDryRunPnbLegacyInterest` 17 checks; all 254 pass in both apps. Not done yet: the reset leaves kept loan rows' "balance after"
  figures as they were; a reset PLAN top-up keeps the EMI/rate it set.
- 22-12-2026 (owner: only two lines left to reconcile but the statement
  against the book showed ₹3.6 lakh "receipts in the portal not yet in the
  statement"): the reconciliation counted an entry as in the bank only by its
  journal ID, but lines recorded by Accept / Record are linked by payment ID
  (PI-…, journal Source ID PI-…-S01). Now `epfCbReconcile_` (CashBankBook.js)
  uses journal ID, Source ID or its PI base, only for lines dated up to the
  statement date; every figure lists its items (folded on the Balances tab,
  `cbBrsDetailsHtml_`), and "Where the difference comes from" shows (1) the
  statement's own balance at 30-09-2026 (first line from 01-10-2026) against
  Tally, (2) lines marked done whose linked portal entries add up to another
  amount, (3) one entry linked to two lines. Code stamp 22-12-2026 01:00.
  Same day (owner: "clicking option on error … routed to spreadsheet also and
  help icon"): `epfAdminLocateRecord` (HelpLocate.js) also finds BANKREC-
  bank lines (bank statement archive, Reconciliation Queue; also the
  fallback for an unknown number), BANKROW-/CBL- (Journal Source ID, prefix),
  SHR-, MCR- (Member Cleanup Requests), PRS- (PNB Reset Register). In
  HelpAssistantUI, any element with `data-eh-loc="<number>"` opens that row
  (one delegated click handler, `epfHelpLocate_`) and any button with
  `data-eh-ask="<text>"` shows the help answer in place (`epfHelpExplain_`,
  also used by "? What to do"). Red errors watched now include
  `.legacy-status-error`, `.member-record-error`, `.error-message`
  (`EPF_HELP_ERROR_SELECTOR_`). The Balances reconciliation uses both: every
  entry / bank line number is a link, each figure has "? What this means"
  (new help topics). Code stamp 22-12-2026 01:15.
  Same day (owner: "Remove line" in the split form did nothing, so ₹1,000 was
  entered as two ₹500 lines for one loan): Remove line now works down to one
  line (the last is only cleared); `epfCbPostLines_` joins lines of the same
  member, purpose, loan and fee application before grouping, so 2 × ₹500 is
  one ₹1,000 payment (before, the portal-loan route refused it: "Choose a
  different purpose for the remaining amount", nothing posted). Dry-run check
  in `epfDryRunPortalLoanEmi`. Code stamp 22-12-2026 01:30.
  Same day (owner: "Yesterday option was good and it was recorded properly as
  extra interest … change as legacy interest only"): the Payment
  Verification "Extra interest" is now labelled **Legacy interest balance**
  everywhere (allocation dialog, new Loan Transactions / Receipts / Journal
  texts, Interest period…, help); older saved texts are shown with the new
  words by `epfLegacyInterestLabel_` in `epfRowsResult_` (display only) and
  every parser accepts both. The same recording is offered on bank lines:
  when a Tally loan without its legacy interest balance is closed with more
  than the payoff (not a ₹525 multiple, at most a year's interest), the
  proposal is `LOAN_CLOSURE_LEGACY` ("Loan closure … + legacy interest
  balance ₹… for <day after Legacy Interest Through Date> to <balance
  date>"); Accept (`epfCbClosureLegacy_`, CashBankSuggest.js) makes a
  Foreclosure payment and runs `epfAdminPreviewPaymentAllocation` /
  `epfAdminAcceptPaymentAllocation` with that amount as the allocation's
  extra interest, i.e. exactly the Payment Verification route; withdraws
  the payment if it cannot be posted. The guide's "Put loan balances right"
  Deny now goes on to the bank lines (`cbGuideLoanFixLater_`). Also fixed:
  `epfCbReconcile_` had doubled backslashes in two regexes, so split
  payments (PI-…-S01) were still counted as not in the statement. Dry run
  `epfDryRunClosureLegacyInterest` (9 checks). Code stamp 22-12-2026 01:45.
  Same day (owner: PNB statements list the newest transaction first, so the
  bank opening was taken partway through 01-10-2026 and the statement
  closing from the wrong end; difference −₹63,325): `epfCbBankOrder_`
  (CashBankBook.js) puts statement lines in the bank's own order, oldest
  first: by date, then inside a day the order the running balances follow
  (file order forwards, backwards or the chain built from the balances,
  whichever fits best, also against the previous day's closing; the files'
  direction is read from their line numbers against the dates). Used for the
  reconciliation (opening at 30-09-2026 = before the first 01-10-2026 line,
  statement balance = after the last line), the PNB Statement list and
  `epfPnbClosingBefore_` (closing for the next upload's opening check). Dry
  run `epfDryRunBankOrder` (6 checks, made-up newest-first file). Code stamp
  22-12-2026 02:05.
  Same day (owner: the split form's For list had only member purposes, no
  loan interest, legacy interest balance or ledger): each portal loan now
  also offers **Interest on loan …** (`LOANINT`, joined into the loan
  payment) and **Legacy interest balance on …** (`LEGACY`), in the split form
  and Quick entry; the split form also lists **Society ledgers** (no member).
  A member group with a LEGACY line goes route `ALLOC` (`epfCbAllocLines_` /
  `epfCbAllocPost_` in CashBankSuggest.js): one Payment Verification
  allocation per member (Foreclosure when what is left after the legacy
  interest balance closes the loan, else Part payment; shares / processing
  fees as allocation lines), the legacy interest balance as the line's
  extra interest with its period (`epfCbLegacyPeriod_`), posted before the
  other groups; refused → payment withdrawn. Dry run
  `epfDryRunSplitLegacyInterest` (7 checks). Code stamp 22-12-2026 02:20.
  Same day (owner: ₹100 came by UPI towards shares, the rest of the share
  contribution was paid in cash): member purpose **Shares – part paid here,
  the rest in cash** (`SHARES_CASH`, Quick entry and split form; extra boxes
  shares / cash date / cash receipt no.). `epfCbShareCashPrepare_` /
  `epfCbShareCashPost_` (CashBankSuggest.js): total = shares × ₹105, line
  amount = bank part; Journal `BANKROW-<id>` (Dr Bank) on the bank date and
  `CASHSHR-<id>` (Dr Cash in Hand, reference = cash receipt) on the cash
  date, Share Capital first then Share Fee Income; ONE Share Transactions row
  for all shares dated the later date (Payment Mode "Bank + Cash"); the cash
  entry is logged CASH_CONFIRM. Refused when the same cash for the member is
  already in the Cash Book (31 days). Dry run `epfDryRunSharesPartCash`
  (7 checks). Code stamp 22-12-2026 07:45.
  Same day (owner: membership application fees paid at the old ₹25 rate):
  member purpose **Membership (entry) fee – old ₹25 or ₹100**
  (`MEMBERSHIP_FEE`, Quick entry and split form), Tally-style through
  `epfCbLedgerPrepare_` / `epfCbLedgerPost_` (fee group): Dr Bank, Cr
  Membership Fee Income with the Member ID on the Journal; at most ₹100.
  The ₹100 rule for NEW membership applications (payment check and final
  approval in PortalIntegration.js) is unchanged. Dry run checks added to
  `epfDryRunSharesPartCash` (10). Code stamp 22-12-2026 08:00.
  Same day (owner: a member's partial payment that matches nothing must be
  recordable, telling the member what is still to be paid): **Part payment
  – keep it until the rest is paid** (`SOCIETY-APP/PartPayment.js`, both
  apps; member purpose `PART_HOLD` with `holdFor` SHARES / MEMBERSHIP /
  PROCFEE and optional `fullAmount`, default shares = next ₹525, membership
  = ₹100). Uses the existing **Member Payment Credits** sheet and Journal
  account `Member Payment Credits - <head>` (money kept for the member):
  Dr Bank / Cr that account, a PCR row (new columns Full Amount Due,
  Journal Entry ID, Bank Line); nothing to shares or fee income yet. The
  member gets an email ("₹… still to be paid") and My Loan Account shows
  **Part payments – still to be paid** (`partPayments` in
  `epfGetMyAccountChanges`). Completing: bank line purpose `HELD_DONE`
  ("Rest of the part payment for …"; kept + new must make whole shares /
  at most ₹100 fee), or Balances → **Part payments kept for members** →
  Rest paid in cash… (action `HELD_CASH`, journal `CASHHELD-<PCR>`): one
  Journal entry Dr Bank or Cash + Dr Member Payment Credits / Cr Share
  Capital + Share Fee Income (one share register row) or the fee income;
  credits marked APPLIED; member emailed. A member's own Upload a Payment
  for the same head already uses the kept part (Payment Verification).
  Remove in Cash & Bank: a used kept part is refused until the completing
  entry is removed; removing a completion gives the kept part back
  (`epfPpBeforeRemove_` / `epfPpAfterRemove_` in `epfCbCashRemove_`). Loan
  EMIs are not kept (a short loan payment is a part payment of the loan, as
  before). Dry run `epfDryRunPartPayment` (23 checks; all 355 pass in both
  apps). Code stamp 22-12-2026 08:30. Not yet tested in Apps Script.
- 22-12-2026 (owner, point 5: repayments "without interest for some, with
  interest for some", taken as part payment instead of EMI / advance EMI, EMI
  overdue for the same member; new loans after 30-09-2026 not added to the
  active PLAN loan, so interest on the wrong principal). Causes found in the
  code: (1) `epfPlanLoanPayment_` took only whole due EMIs and
  `epfCbSplitLeftover_` made the rest a separate "Part Payment of Loan" on the
  same date (the first part took all the interest, the second showed none; the
  next month stayed unpaid); (2) "Loan paid to a member…" / Quick entry LOAN_PAID
  (`CASHBANK_LOAN_PAID`) wrote only the Journal and the loan ledger, never the
  Loans row. Fixes (both apps): `epfPlanLoanPayment_` (SmartPayment.js) now
  fills due months, then the next months, the last part paid, in ONE payment
  (type Advance EMI when any month is not yet due, else Loan EMI; `partialMonth`);
  Part payment only when no month is open, ECS, or beyond all open months.
  `SOCIETY-APP/LoanPayoutPlan.js`: `epfLpPlan_` / `epfLpApply_` put a PNB payout
  on the member's open regular loan (the PLAN row, else the only one; two open
  loans → not joined, listed): Loan Transactions "Disbursement" row (Receipt
  Number = payout journal, remark `PAYOUT_UNDO {…}`), principal + payout, Loan
  Amount Disbursed, Last Disbursement Date; payout on/after As Of → interest on
  the old principal to the payout date first and As Of = payout date; payout
  before As Of (payments already recorded) → its interest to As Of added once.
  Used by the PAID route of `epfCbPostLines_`, `epfCbPostLoanPaid_` and
  `epfPnbRestorePayout_` (CASHBANK_LOAN_PAID). Cash & Bank Remove undoes it
  (`epfLpBeforeRemove_` refuses while later loan entries exist,
  `epfLpAfterRemove_`). Older payouts: Balances → **Loans paid from PNB, not
  yet on the member's PLAN loan** (`epfAdminLoanPayoutCheck`: payouts from
  01-10-2026 not on a loan + members with 2+ open regular loans), Preview /
  Add to the loan one by one (action `PAYOUT_TO_LOAN`, log PAYOUT_TO_LOAN).
  EMI is not changed by a top-up. Payments already recorded are unchanged.
  Later the same day the owner chose that a portal sanction of another loan
  type joins PLAN too (see "new portal loans join PLAN"); code stamp
  22-12-2026 22:20. Dry run
  `epfDryRunLoanPayoutIntoPlan` (17 checks) + EMI checks in
  `epfDryRunPortalLoanEmi`; all 23 scenarios pass in both apps. Code stamp
  22-12-2026 14:00. Not yet tested in Apps Script.
- 22-12-2026 (owner: "first complete loan payment and receipt of EMI and
  advance EMI mapping"): **part payments counted as EMI / advance EMI**
  (both apps, MemberTransactions.js). The Audit Cell reallocation cannot do
  it (it refuses a loan with later payments and re-posts money). "Put EMI
  months in date order…" on Member-wise Transactions now also takes verified
  `Part Payment` rows from 01-10-2026 (`epfMtReorderPlan_(…, convertIds)`;
  preview default = all ticked, `'ALL'`): receipts pay months in date order,
  due first, then advance; a converted row gets Transaction Type `EMI
  Payment` or `Advance EMI Payment` (a month later than the payment month),
  EMI months, and a Remarks note. Money, interest, principal, Journal, Loans
  row, receipts and Payment Allocations are unchanged (both types are
  interest to the receipt date first, then principal). Unticked rows stay
  part payments; never offered: bulk loans, after-top-up principal
  reductions, legacy-interest-only (`epfMtPartKeepReason_`). Member view
  points out part payments with no EMI month. Prepared → second
  administrator approves (REORDER_EMI with `convert` in Details), no email;
  audit rows in Verified EMI Allocation Audit. Order of work: payouts onto
  PLAN first (Cash & Bank → Balances list), then this per member. Dry run
  `epfDryRunPartPaymentToEmi` (19 checks; all 531 pass in both apps). Code
  stamp 22-12-2026 23:55. Not yet tested in Apps Script.
- 22-12-2026 (owner's rule for loan receipts): **interest first, then whole
  EMIs, the rest a part payment** (both apps). `epfPlanLoanPayment_`
  (SmartPayment.js): interest to the receipt date first (legacy interest
  balance first, unpaid interest carried forward with no interest on it),
  then whole EMIs: oldest unpaid due month, else the current month (then the
  next) as advance EMI; money that does not make up a regular EMI is a part
  payment of the loan in the SAME receipt (no second row;
  `epfCbSplitLeftover_` no longer splits). `EPF_EMI_SHORT_TO_MONTH_` = false
  (true = old partial-month booking). "Put EMI months in date order" follows
  it (only whole EMIs get a month; an EMI receipt short of an EMI becomes a
  Part Payment). **Overdue shown** (coordinator's choice for the owner, who
  had not answered): `LoanOverdue.js` (both apps) – total EMI due to the date
  less total paid towards the loan since the schedule start (less penalty and
  legacy interest paid), oldest month first, display only
  (`EPF_OVERDUE_BY_TOTAL_`). Used by `epfLoanDueSnapshot_` (scheduledEmiArrears,
  missed months, new `overdueMonths`), reminders, Member loan hub, recovery
  check and Interest on Loans. Booking (`emiPenaltyMonths`) and the late
  penalty schedule are unchanged; if a penalty start date is ever set, the
  penalty still follows the booked months. Dry runs
  `epfDryRunInterestCarryForward`, `epfDryRunOverdueByTotal`; all 613 pass in
  both apps. Code stamp 23-12-2026 00:55. Not yet tested in Apps Script.
- 22-12-2026 (owner approved the drawings, "complete this task"; also "dont
  delete or edit irrelevant to this"): **member payments rebuilt** (both apps,
  each in its own colours; `MemberPay.js`, `MemberPayUI.html`, payment part of
  `MemberHubUI.html`, `SmartPayment.js`).
  - **First page**: Society QR (no amount, Society logo in its centre) beside
    **Pay without login**. That window asks mobile, one of four purposes and
    amount, shows the amount QR / opens the UPI app, and takes the receipt
    (`epfPublicPaymentUpload` / `epfPublicPaymentSubmit`, rate limited). It
    never shows name, dues or balance; those go to the registered email after
    acceptance. No email code (owner). The floating Society QR button is now
    in the Society app too (`SOCIETY-LIVE/SocietyQrUI.html`; on phones it is
    round, beside Help, on the first page because that page fits one screen).
  - **Logged in** (Upload a Payment): "Pay now" shows dues as of today
    (`epfGetMemberPayScreen`): EMI, part payment by −/+ ₹500, close; shares;
    share fee still to pay; processing fee due or **already received** with
    its receipt details; festival advance. An uploaded receipt is read, not
    typed; the balance before (interest to the date paid) and after is shown
    before Submit.
  - **Receipt checks**: receiver not the Society, unclear, failed or pending
    → refused, with "Ask the office to check it"; payer with another name →
    asked who paid, name kept (`Payer Name`). Changed amount or typed
    reference → office check.
  - **Shares**: ₹500 a group without the fee is taken; the fee stays in Share
    Fee Receivable when accepted (`SFD-<PI>`), member emailed at once,
    purpose SHAREFEE pays it. Less than ₹525 is a kept part payment. The
    Cash & Bank rules for shares are unchanged (`options.shares.anyAmount`).
  - **Confirmation = Settings row `PAYMENT_CONFIRM_BY`**: BANK_STATEMENT
    (default) accepts a waiting payment by itself when bank reference and
    amount equal an open PNB line within 3 days (after each statement upload,
    on submit, or Cash & Bank → PNB Statement → "Accept matched member
    payments"; user PORTAL-AUTO); OFFICE switches it off. Splits, office
    checks, another payer, two lines or a used reference are left to the
    office with the reason.
  - **Cash is only in the administrator login**: removed from the member
    payment forms and refused by the server. 
  Dry run `epfDryRunMemberPayments` (36+ checks; all 391 pass in both apps);
  screens checked in a browser with made-up data, QR codes decoded. Code stamp
  22-12-2026 09:45. Not yet tested in Apps Script.
  Same day, after the owner's first use (this replaces the bullets above where
  they differ; both apps):
  - **Without login** the mobile number alone now shows the amounts to be paid
    now (`epfPublicPaymentDues`: EMI due, share fee, processing fee, festival
    balance, rest of a share part payment). Never the name, PLAN balance or
    account numbers. The office's email after recording tells the member to
    check it and how to dispute it.
  - **Share fee payable** (`SHAREFEE`) can always be chosen when paying and
    uploading; without a recorded fee it goes to the office check.
  - After an upload: what was read, the checks with ✓ / ✗ (`checks`),
    refused → "Upload the correct receipt"; recorded payments that look the
    same (`similar`: same reference, or same amount within 7 days) are listed
    and need the "separate payment" tick (`separatePayment`, also checked on
    the server). That sentence is read out by a running highlight
    (`window.epfReadAlong_` in `MemberPayUI.html`; still with reduced motion).
  - **Older payment forms**: choosing a receipt changes the form to "Already
    paid" and continues on the upload screen (`hubOlderFormReceipt_`).
  - **Correction round**: a payment the office sent back
    (`PaymentReviewRound.js`) shows first on Upload a Payment with "Edit and
    send again" (`epfMemberPaymentForEdit`, submit with `resendOf`): same PI,
    PENDING, Review Round 2, Correction History; never accepted by itself.
  - **Cash** is gone from the new-member admission form too; the administrator
    has "Received in cash at the office" (cash receipt number) in the
    new-member payment review.
  - **Society logo = press button in the Society app too**
    (`SOCIETY-LIVE/LogoPressUI.html`, its own colours); group headings still
    open by a press anywhere.
  Dry run `epfDryRunMemberPayments` 48 checks; all 441 pass in both apps.
  Code stamp 22-12-2026 14:15. Not yet tested in Apps Script.
  23-12-2026 (owner: show the interest and the latest transactions when paying
  a loan, the share balance and its latest transactions when paying shares;
  both apps, after login only): Pay now and the upload screen show the loan's
  interest in the order it is paid (`interestParts` on each loan of
  `epfSmartPaymentOptions_`, from `epfPayInterestParts_`: legacy, carried
  forward, new with dates, days and rate; adds up to the interest shown, else
  one line), EMI due and the loan's last 5 transactions; for shares the balance
  at ₹100 a share and the last 5 share transactions, also on the older share
  form. Transactions come from `epfGetMyPayTransactions` (member read function,
  in `EPF_VIEW_AS_ALLOWED_`; portal entries, then Tally from 01-04-2026) after
  the screen opens. **Never call it, or return `options`, from the functions
  that work without login.** Dry run: 51 member-payment checks, all 682 pass in
  both apps. Code stamp 23-12-2026 05:00. Not yet tested in Apps Script.
  Same day (owner chose "A"): **payments accounted provisionally** (both apps,
  `ProvisionalPayments.js`). A submitted payment whose receipt was read and that
  needs no office check shows at once as "Received, subject to bank check" with
  the balance after it (Pay now, latest transactions, My Loan Account, Shares
  Details). **Nothing is posted**: the state is worked out from the PENDING
  Payment Intimations row (`epfPvState_`), so the real entry can never count it
  twice, and Journal, Tally export, interest statement and reconciliation do not
  see it. Dues, next EMI and EMI reminders leave the money out; follow-up
  reminders and notices are refused while it is unconfirmed. It goes away when
  accepted, rejected or sent back, or when the PNB statement covers the payment
  date + 3 days without it (new columns `Bank Check` NOT_FOUND / DIFFERS and
  `Bank Check At`; the reason shows after login, no email for it). Payment
  Verification shows `Member Sees`. Without login only "received" is said, no
  balance. **Shares Details is portal action `shares`; `loadMyShares` /
  `getMyShares` are not used by any screen.** Dry run
  `epfDryRunProvisionalPayments` (26 checks). Code stamp 23-12-2026 07:00. Not
  yet tested in Apps Script.
  Same day (owner: the confirmation email with a "private link for accessing
  particular details only"): **private link of one payment** (both apps,
  `PaymentLink.js`, `PaymentLinkPage.html`, `?payment=<64 hex>`). The emails
  "payment recorded", "please correct", receipt, voided and reopened carry it in
  place of the portal button (`actionLink` of `epfSendSocietyEmail_`). It shows
  that payment, its live status and its receipt, "Edit and send again" only when
  the office asked, and "Something is wrong" (goes to Requests & Grievances;
  columns `Member Report`, `Member Report At`; a waiting payment becomes an
  office check). Not a login: no name, account, balance or other payment, and
  **nothing returned to that page may contain them**. Sheet **Payment Links**
  keeps only the key's hash; it ends after 30 days or when the registered email
  changes. No code (owner). Loan consent, processing fee, member details and
  recovery emails already open only their own item; reminders and meeting
  emails open the login first. Dry run `epfDryRunPaymentLink` (25 checks). Code
  stamp 23-12-2026 08:00. Not yet tested in Apps Script.
- 23-12-2026 (owner: a member pays ₹100 as shares with no such due; create the
  due of ₹400 + ₹25, or record the rest as cash and send a receipt split into
  cash and bank): **balance of a share payment** (both apps, `ShareDue.js`).
  Payment Verification → Review payment allocation, and a PNB line in Cash &
  Bank, ask what happened to the balance: **Paid in cash** (cash date and
  receipt number; shares recorded, one email with bank and cash amounts) or
  **Not paid: create the due**. The bank part stays in Member Payment Credits
  and **the shares count only when the full ₹525 is received** (Claude's
  choice, told to the owner). Dues show as share contribution and share fee
  (`epfShareRest_`) at the top of the member's Upload a Payment, in Pay now,
  in My Loan Account and in Balances. Share payments under ₹100 are not
  accepted by themselves. New allocation type **Share fee for shares paid
  earlier** ("Take as share fee"): with its tick it notes the missing fee and
  settles it, no shares added, nothing asked of the member. Balances → Show
  share fees due also lists shares recorded without a fee and never noted
  (`epfShareFeeNotNoted_`), with Add. A void gives a used kept part back. Dry
  run `epfDryRunShareDue` (41 checks). Code stamp 23-12-2026 11:00. Not yet
  tested in Apps Script; the owner's ₹25 payment is for the owner to accept.
- 23-12-2026 (owner: a cheque paying a member back for Society meeting
  expenses "was shown in the loan payment"): **Society expense paid to a
  member** (both apps, `MemberExpense.js`). Cause: PNB prints only the payee's
  name for a cheque, and `epfCbSuggest_` proposed every payment out to a named
  member as a loan, so Accept in the Guided restart put it on PLAN; the
  earlier Expenditure entry had been reversed by the PNB reset. Now an expense
  recorded before for the same amount and date, or words like "meeting", is
  proposed; otherwise the administrator must choose loan or expense
  (`BANK_BULK` refuses a loan without `loanConfirmed`). "Society expense…" on
  every money-out line, in Quick entry and in the guide, with "Paid to". A
  line already recorded as a loan (Reconciled filter): "This was a Society
  expense, not a loan…" (action `PAYOUT_TO_EXPENSE`, preview, reason): loan
  entry reversed, loan balance back (also with later EMIs: later balances
  shifted, interest charged meanwhile only told, the Society decides), same
  bank line recorded as the expense. A linked entry whose Journal rows are
  gone is marked "not in the books any more" and recorded again the same way.
  The PNB reset only marks Journal rows reversed; the one screen that deletes
  them is Finance → test-data cleanup (sheet `Test Data Cleanup Log`). Dry run
  `epfDryRunMemberExpense` (32 checks; all 765 pass in both apps). Code stamp
  23-12-2026 09:00. Not yet tested in Apps Script; the owner's own entry is
  not corrected.
- 23-12-2026 (owner: bank and cash balance, interest received against earned
  and shares growing "should show like a health card … in left side with 4d
  tile with clicking button of society logo in the bottom center"):
  **Society health card** (both apps, `SocietyHealth.js`,
  `SocietyHealthUI.html`, identical files; colours come from `--cx-…` or the
  Society values after the comma). Left column of Administrator Home from
  1280 px; four in a row above the options on a small window, two by two on a
  phone. The logo turns a tile over to its working and a button to the full
  page. Administrators only (not Audit Cell, App Preview or members; owner's
  choice). Read only, and **no rule of
  its own**: `epfAdminSocietyHealth(token, part)` = Cash & Bank balances,
  `epfIsBuild_` from 01-10-2026, and `epfAllMemberAccounts_` (new
  `shareMonths`). Three calls after Home opens, read again after 3 minutes or
  Refresh. In the Society app the three Dashboard buttons stand one below the
  other while the card is beside them. Dry run `epfDryRunSocietyHealth`
  (15 checks). Code stamp 23-12-2026 10:00. Not yet tested in Apps Script.
  Same day (owner, after first use: August and September share figures not
  correct; interest from April; each bank apart with the fund disbursement
  logo; card stays administrators only): five tiles. **PNB and KCC apart**,
  logo taken from `loanFundBalanceCardsHtml_`. **Interest from 01-04-2026** =
  Tally interest vouchers + legacy interest to 30-09-2026 + portal; Tally does
  not split receipts, so what was received there is worked out interest first,
  Receipt vouchers only (`epfIsTallyReceived_`, also a column on Interest on
  Loans). **Shares**: ₹100 a share only; the rest of an entry (`epfShNotShare_`:
  a fee inside a multiple of ₹105, or not whole ₹100s) is on its own line "Not
  share value", and both together = Member Portfolio. "Check the months" lists
  every share entry of a month (part `SHARE_ENTRIES`). The live figures had
  ₹275 over whole shares in each of the two months; the entries were not seen
  from here, so the cause (probably share fee booked with the shares in Tally)
  is not confirmed. Tally is not changed. Dry run 19 checks; all 909 pass in
  both apps. Code stamp 23-12-2026 17:00. Not yet tested in Apps Script.
- 23-12-2026 (owner: "Yes please" to linking the equal ones together): **loans
  counted twice linked in one go** (both apps, `MismatchReview.js` /
  `MismatchReviewUI.html`). Top of Mismatch & Duplicate Review: "Same loan in
  Tally and in the portal" → Show the list, untick if wanted, one reason, Link
  (`epfAdminLinkEqualLoans`). Offered only when three amounts are equal to the
  paisa: Members opening, Tally ledger at 30-09-2026 and Opening Principal of
  the member's ONLY open loan (less Opening Correction Amount), with an opening
  date not after 01-10-2026 (`epfMismatchLinkNote_`; otherwise the reason shows
  on the case and it is decided singly). Worked out again on the server; a
  changed case is skipped. Writes the link and one log row per member, the same
  as a single LINK; no amount, Journal or email. Dry run
  `epfDryRunLinkEqualLoans` (19 checks; all 1,094 pass in both apps); screen
  checked in a browser with made-up data. Code stamp 23-12-2026 23:30. Not yet
  tested in Apps Script.
- 23-12-2026 (owner: email registration, profile and nominee updates of
  existing members "be now automatic approval … provisionally it should be
  accepted", the administrator gives the final acceptance): **member updates
  accepted provisionally** (both apps, `ProvisionalUpdates.js`). Update My
  Details and the private-link form are written to Members / Nominees on
  submission; the request stays pending and keeps before / after of every field
  (Member Requests columns `Provisional Status`, `Provisional Accepted At`,
  `Provisional Changes`; `provisional` in the Details of Member Detail Intake).
  Final acceptance records nothing twice. Reject / correction / "Reject this
  email" puts the earlier values back (a field changed again later is left
  and named; an added nominee row becomes INACTIVE, never deleted) and emails
  the member. A submission that breaks a rule, or a changed mobile number or
  Employee ID already on record, waits as before. **New email** (owner, final
  version the same day): the member also enters the date of birth and / or the
  EPF Employee ID (17 characters, two letters + 15 digits, characters 3 to 8 =
  DDMMYY of birth). A detail **on record must match**, else it waits for the
  administrator (one try; a wrong format can be corrected). A detail **missing
  on record is saved as entered** and the email is accepted at once; a member
  who is not an EPFO employee enters the date of birth. When nothing could be
  compared it is marked NOT COMPARED, first in the administrator's list. The
  ID format is for employees only: other IDs on record are not wrong and are
  never changed. **The administrator can Accept, Edit and accept, or Reject**
  (email requests: `epfPuEditEmail_` corrects email, date of birth, Employee
  ID; details by private link: edit boxes, and `reject-details` = stage
  "Details not accepted"; Requests & Grievances already had all three).
  A rejected or corrected email ends its sign-ins and removes a password made
  with it; a rejected one also takes back details sent from it. Loan
  application lists show "Member Details Check". Also fixed: "Decision
  recorded." shown as an error; the audit's empty "before". New nominees of NEW
  members and nomination splits are unchanged. Dry run
  `epfDryRunMemberUpdates` (47 checks; all 868 pass in both apps). Code stamp
  23-12-2026 13:00. Not yet tested in Apps Script.
- 23-12-2026 (owner's screenshot, Society app: "Eligibility details could not be
  loaded", loan application not submitted): `epfGetLoanEligibilityPreview` and
  `getLoanApplicationForm` returned the opening share date as a Date inside the
  answer. **google.script.run gives the browser an empty answer when a Date is
  anywhere inside a returned object** (`epfToClientValue_` changes only a value
  that is itself a date). Now text, and both go through `epfClientSafe_`
  (PortalIntegration, both apps): use it for any answer that may carry sheet
  values. It affected every member with a dated opening share balance; the
  Society app then switched Submit off. The Society form also shows the surety's
  name and commitments again (`showSurety`). Dry run
  `epfDryRunLoanApplicationForm` (27 checks, also looks for dates in 13 other
  member screens). Code stamp 23-12-2026 14:00. Not yet tested in Apps Script.
  Same day (owner: above the amount line show the outstanding, the eligibility
  as per shares and how to enter the maximum in full thousands; above that,
  "request for special provision"): **amount guide and special provision**
  (both apps). `loanAmountGuide_` / `loanAmountGuideHtml_` /
  `loanAboveMaximumHtml_` in `LoanApplicationUI.html` (mirror
  `epfLoanPolicyQuote_`; the server checks again). Any amount above the maximum
  now offers the existing Special Loan request (new wording "special
  provision") right under the amount, also when more shares would cover it
  (the share notice still shows). Limits are unchanged: a member may ASK up to
  ₹15,00,000 in total, but `epfAdminApproveSpecialLoanException` refuses more
  than the shares support until the shares are added (owner confirmed
  23-12-2026: the share limit stays). **Two different administrators** must
  approve a special request (owner, same day): columns `Special Approvals
  Needed` (2 on requests sent from this version; blank = older request, one
  approval) and `Special First Approved By / At / Amount`, `Special First
  Approval Remarks`; the status stays PENDING_ADMIN_REVIEW until the second,
  who may approve the same amount or less; either can decline. The new request
  and the old "Special Loan" request are the same record. Dry run now 37
  checks. Code stamp 23-12-2026 16:00. Not yet tested in Apps Script.
- 23-12-2026 (owner's screenshot: a payout refused with "Verify the separate
  principal, interest and penalty balances", "above details is of another loan
  account"; choose which case to process; remove a duplicate application):
  **loan payout on a running loan, case list, duplicate removal** (both apps).
  Two causes: (1) `Loan Policy Version` ("2026-12-10") is turned into a DATE by
  Google Sheets, so `epfLoanPolicyRecord_` was false for every application and
  the page hid the running loan and its tick box; it now accepts the date (this
  also makes a rebond pay only its new money). (2) `Scripts.html` did not send
  the tick and signature to `epfDisburseLoan`. **Any text that looks like a date
  comes back from a sheet as a Date.** The page now shows "This loan: what is
  paid now" apart from "The member already has a running loan"
  (`loanPayoutSummaryHtml_`), worked out to the payout date, again when the date
  changes. Interest on the old principal up to the payout date is now carried in
  (it would have been lost). EMIs paid since the sanction do not stop the payout
  (new money and EMI unchanged); a principal that went UP does
  (`epfLoanConsolidationProblem_`, shown before pressing). Verify / Process Loan
  Applications: one list with the next step, Open shows one case
  (`epfChooseLoanCase_`); a member with two applications waiting is marked and
  the case has "Remove this duplicate application" (`epfLoanDuplicateBox_`,
  `epfAdminResolveLoanDuplicate`: DUPLICATE_VOID, row kept, no email, any
  purpose; refused when money such as the processing fee is on it). Dry run
  `epfDryRunLoanOnRunningLoan` (22 checks; all 931 pass in both apps). Code
  stamp 23-12-2026 18:00. Not yet tested in Apps Script.
  Same day (owner: the documents date "shows as optional but without clicking
  and typing it will not continue"): the paper-documents box on the sanction
  page came before the terms and its buttons refused an empty date. It is now
  folded under the checklist ("Paper documents received at the office?"), and
  an empty date only saves the remark. The payout page shows the documents'
  last date: 30 days from the first payout, ₹100 a day from the 31st day
  (existing rule, `epfPostDisbursementDeadline_`). Dry run 25 checks; all 934
  pass in both apps. Code stamp 23-12-2026 19:00.
- 23-12-2026 (owner: "Per day 100 from date of disbursement"): **charge for
  late loan documents** (both apps, `DocumentPenalty.js`). 30 days from the
  disbursement date, then ₹100 a day from the 31st day until the documents are
  submitted. The documents are taken without payment; the member sends a waiver
  request (with them or later); Payment Verification → "Late loan documents:
  waiver requests" decides the amount to pay (₹0 = waived), then the member pays
  it separately. Before, the portal asked for the payment with the upload, and
  that payment always failed (no payment intent was sent). Only loans
  disbursed from **23-12-2026** (Settings `DOCUMENT_PENALTY_FROM_DATE` changes
  it): **whether older loans are covered is not decided**. Sanction letter
  texts changed to match. Not the late EMI penalty, which stays off. Dry run
  `epfDryRunDocumentPenalty` (31 checks; all 965 pass in both apps). Code
  stamp 23-12-2026 20:00. Not yet tested in Apps Script.
- 23-12-2026 (owner: Tally receipts of one member divided ₹275 shares +
  ₹9,750 loan; "has to be recorded as 9500 for loan and 525 for share"):
  **Tally receipt split correction** (both apps, `ReceiptSplit.js`). Mismatch
  Review's Transfer could not do it (it moves a difference OUT of the share
  account and changes neither shares nor loan). End of Mismatch & Duplicate
  Review: every Tally receipt (01-04 to 30-09-2026) whose share amount is not
  whole ₹100 shares, with a suggestion (₹500 + ₹25 fee, rest to the loan), or
  all receipts of one member; Show the effect, then Prepare (Member Cleanup
  Requests, action `TALLY_SPLIT`), approved by a second administrator, no email,
  member sees it under Corrections. **Tally is not changed**: one Journal
  `TALLY_SPLIT_CORRECTION` dated 01-10-2026 (Dr Loans Receivable, Cr Share
  Capital + Share Fee Income; no bank or cash), one Share Transactions row, a
  `CORRECTION` row in Loan Account Ledger, and the loan's Opening Principal,
  Outstanding Principal and later "balance after" figures (Loans columns
  `Opening Correction Amount` / `Note`). **No Loan Transactions row on purpose**:
  it would block older receipts (date order). Legacy interest stays on Tally's
  balance. Interest on the difference from the receipt dates to the loan's
  balance date is shown and added only when ticked (Claude's choice; told to the
  owner). Sheet **Tally Split Corrections**; correcting a receipt again posts
  only the new difference, so a mistake can be put back. The health card puts
  the correction on the receipt's own month (`epfRsFoldShares_`). ₹525 = ₹500
  shares + ₹25 fee fits the member's share account (it then comes to whole
  shares) but the owner has not said it in words. Dry run `epfDryRunTallySplit`
  (41 checks; all 1,006 pass in both apps). Code stamp 23-12-2026 21:00. Not yet
  tested in Apps Script; the owner's own receipts are for the owner to correct.
  Same day (owner: "the amount paid for share and share fee credited to loan
  account … be diverted to share account, is there provision in admin-2"):
  **loan payment moved to shares** (both apps, `LoanToShares.js`) for payments
  recorded from 01-10-2026; before, only the Audit Cell could, and not with
  later payments on the loan. Mismatch & Duplicate Review → "Loan payments that
  were for shares": payments that look like it are listed, or all of one member.
  Any administrator (since 26-12-2026 only Admin-2) prepares (action `LOAN_TO_SHARES`), another approves; no
  email. The payment is **not** voided: one Journal `LOAN_TO_SHARES` on the
  payment's date (no bank or cash), principal first and interest only beyond it;
  loan transaction, ledger, receipts, EMI months and later balances follow; a
  payment moved wholly gets status `MOVED_TO_SHARES`. Interest since then is
  shown, charged only when ticked. Sheet **Loan To Shares Corrections**. 0 and 0
  = put back. While moved, void / remove / reallocate are refused
  (`epfLsRequireNotMoved_`); the PNB reset takes the move along. Dry run
  `epfDryRunLoanToShares` (69 checks; all 1,075 pass in both apps). Code stamp
  23-12-2026 22:00. Not yet tested in Apps Script.
  Same day (owner: second administrator "not getting approval … already
  recorded", the MCR number "goes to spreadsheet"): most likely cause (message
  not seen): the second administrator pressed Prepare again on the same screen
  and was refused with "The same change is already waiting for approval (MCR-…)";
  approving was only on Member-wise Transactions. Now the payment / receipt in
  both lists shows **Approve or reject…** in place of Prepare, and **an MCR
  number anywhere opens the request in the portal** (`mtOpenRequest_`,
  `epfAdminGetCleanup`) with its real status, not the sheet row. Status is
  worked out from the books for these two corrections (`epfMtReqState_`,
  `epfMtPosted_`): done although the answer was lost → noted, nothing posted;
  nothing posted → can be approved again; cut off part-way (Journal without
  correction row) → neither approved nor prepared again, **checked by hand**.
  Two presses at once: only one is taken (lock in `epfAdminDecideCleanup`). The
  preparer has Withdraw. All 1,115 checks pass in both apps. Code stamp
  24-12-2026 00:30. Not yet tested in Apps Script.
- 21-12-2026 (owner: "audit the accounted record … reallocated by the auditor
  with a specific reason … in a professional manner"): **Audit of Accounted
  Records** (`SOCIETY-APP/AuditReview.js`, `AuditReviewUI.html`; Finance and
  Registers → Audit of Accounted Records; both apps). Lists every receipt in
  the books from 01-10-2026 (PNB and cash, one record per payment; PI-…-S01/
  -S02 parts together) with its audit status. Opening one shows the complete
  record: bank line (narration, who reconciled), the member's submission,
  Journal lines, receipts, share / loan transaction / loan ledger rows, the
  member's balances now and the audit history. Decisions: **Verified –
  correct** (4 checks must be ticked + remark), **Raise a query** (the office
  answers on the record), **Reallocate** (reason category, new allocation in
  Cash & Bank line form with the same total, justification ≥ 30 chars,
  evidence). **Test run** = the whole reallocation on an in-memory copy of the
  books (`epfAuditSandbox_`, DryRun.js, works nested inside a dry run) and
  shows the net effect per account; then Send for approval = Member Cleanup
  Requests action `REALLOCATE`, approved by a **different administrator**
  (no email, member sees it under Corrections). On approval it is tested on a
  copy again, then the original is reversed through its own routine (payment
  void / office receipt void / Cash & Bank reversal), the bank line is set
  back to open and recorded again with `epfCbPostLines_` (other entries on
  the same line kept via `alreadyIds`; new option `idTag` makes new
  BANKROW/CBL/SHR IDs so the reversed ones are not reused). Only PNB money
  linked to a statement line can be reallocated (later payments on the same
  loan: see 26-12-2026). Sheet **Audit
  Review Register** (VERIFIED, QUERY, QUERY_ANSWERED, REALLOCATION_PREPARED,
  REALLOCATED, NEW_FROM_REALLOCATION; CSV). Dry-run scenario
  `epfDryRunAuditReallocation` (44 checks). Not yet tested in Apps Script.
  22-12-2026 (owner chose "Separate Auditor login"): **Audit Cell sign-in**.
  A Users & Access row with User Role "Auditor" (or "Audit Cell"), Login
  Status Active (`epfIsAuditorRecord_` in PortalIntegration.js; never an
  administrator row) signs in through the office sign-in (login responses
  carry `role: 'AUDITOR'`); the portal then shows only Audit of Accounted
  Records (`adminIsAuditor_`, `auditorTiles` in Scripts.html, title "Audit
  Cell", no admin alerts). On the server `epfRequireAdmin_` refuses an
  auditor session ("This is an Audit Cell sign-in…") unless
  `EPF_AUDIT_SCOPE_` is set by `epfAuditRun_` (AuditReview.js), so the
  routines the audit calls accept it only there. Verify, query, test run and
  reallocate are **Audit Cell only**; administrators read the records and
  answer queries. The Audit Cell's reallocation is **final**
  (`epfAdminAuditReallocate`: test on a copy, then carried out at once, no
  second approval, no email; logged in Member Cleanup Requests as REALLOCATE,
  DONE, Reviewed By "Audit Cell – final (…)"; a failure is written as
  REALLOCATION_FAILED). Reallocations administrators prepared earlier can
  still be approved by a second administrator. Help topics added. Dry run
  `epfDryRunAuditReallocation` reworked (44 checks).
- 22-12-2026 (owner: "Administrator 1 can review the case either accept or
  ask to edit 1st time; second time only accept or reject"): **payment review
  in two rounds** (`SOCIETY-APP/PaymentReviewRound.js`, both apps). Payment
  Verification shows **Review and accept** + **Ask the member to edit**
  (`epfAdminAskPaymentCorrection`: note ≥ 10 chars; Payment Intimations
  Verification Status = CORRECTION_REQUESTED, Verification Remarks = note,
  Review Round = 1, Correction Requested By / At; nothing posted; member
  emailed). The row then shows "Waiting for the member to correct it" with
  "Reject (member did not correct it)" (`epfReviewPaymentIntimation` accepts
  REJECTED from CORRECTION_REQUESTED). The member side (MemberPay.js,
  `epfMemberPaymentResend`, built by the member-payments work) sets PENDING,
  Review Round 2, Resubmitted At, Correction History; then only Review and
  accept or Reject (a second ask is refused). Bank auto-acceptance leaves
  round-2 payments to the office. The existing reconciliation is unchanged.
  Dry run `epfDryRunPaymentReviewRounds` (19 checks; all 429 pass in both
  apps). Not yet tested in Apps Script.
- 22-12-2026 (owner: "digital process only and no physical papers signatures
  only through digital sign and otp consent"; also agreed to the earlier
  advice): **loan recovery without paper** (both apps; `RecoveryDigital.js`,
  `RecoveryDigitalUI.html`, `RecoverySignPage.html`, changed
  `RecoveryIntegration.js`). The officer (label now **Loan Follow-up
  Officer**; role code `RECOVERY_OFFICER` kept, "Loan Follow-up Officer" also
  accepted) only prepares a notice. A **different** person, an administrator,
  reads it in Recovery Review, enters the legal adviser's approval and signs
  with an emailed code (bound to the text); only then are the PDF made and the
  email sent. Overdue amount and full balance are separate; late charge Nil
  while penalty is off. Surety gets a separate letter without the full
  balance; nominees get nothing. Each document has a link
  (`?recoverySign=<64 hex>`, only its hash stored) opened with a code: opening
  time, reply (pay on a date, plan, salary, dispute) and agreements (second
  code) are stored with SHA-256 in sheet **Recovery Digital Records**.
  Agreements: repayment plan; employer's consent, then salary deduction (that
  order is enforced, s.34). A dispute blocks the notice until the
  administrator's answer is emailed. BULK loans are never in the list; 1–2
  missed EMIs show as an early list. **A portal code is not an Aadhaar eSign
  or DSC** and every signed PDF says so; the legal adviser must say whether
  the salary agreement and employer's consent need one. Bugs fixed:
  `epfReadCell_` turned "Outstanding Confirmed As Of" into a number, so every
  reminder / notice was refused as "snapshot is out of date" (`asof` now a
  date field); recovery boxes were white with light text in Dark / Crystal.
  Dry run `epfDryRunRecoveryDigital` (69 checks; all 512 pass in both apps);
  screens checked in a browser with made-up data. The reminder's PDF, real
  PDFs and emails are not covered. Not yet tested in Apps Script.
- 23-12-2026 (owner: "interest earned statement of all members"; "everybody is
  asking how it is calculated and from where"; "how much legacy interest is
  calculated against each member"): **Interest on Loans** (both apps;
  `InterestStatement.js`, `InterestStatementUI.html`; Finance and Registers →
  Interest on Loans: Earned, Working, Legacy). Read only. (1) Statement for any
  dates: due at start + earned − received = due at end. Received = Interest
  Income in the Journal; due = `epfLoanDueSnapshot_`, and for a date before the
  loan's balance date it is worked back through verified Loan Transactions
  (`epfIsWorkBack_`); April–September 2026 = interest vouchers in the Tally
  bridge, own column. Notes name payouts not yet on PLAN, Journal ≠ loan
  record, Tally-style receipts. (2) Working of each receipt from 01-10-2026
  (dates, days, principal, rate, legacy on its own line, split), worked out
  again from the recorded balances; differences of ₹1 or more shown, nothing
  changed; print sheet for the member. (3) Legacy interest of every open loan:
  dates, principal, days, worked out, on the loan, paid, left
  (`epfLegacyLoanTallyInterestCalculation_` now also returns `parts`, figures
  unchanged). Members see their own loan's interest since 23-12-2026 (below). Dry run
  `epfDryRunInterestStatement` (36 checks; all 584 pass in both apps). Code
  stamp 23-12-2026 01:00. Not yet tested in Apps Script.
  Same day (owner: "show the due and receipt with interest in a systematic
  table and tabular manner"): the middle view is now **Dues, receipts and
  interest**: one table per loan in date order (EMI month and due, receipt date,
  received, days, interest, legacy interest in its own column, principal,
  principal left, booked as, EMI still due, totals), unpaid months as "Not
  received" lines, payouts as their own line; the working of each receipt folds
  under it. Same table for all members ("Only EMIs still due"), on the landscape
  print sheet and in the CSV. `epfIsEmiDues_` reads the months RECORDED on the
  receipts and the portal's own due dates, so it follows any mapping rule;
  overdue agrees with the member's loan screen. Dry run now 44 checks. Code
  stamp 23-12-2026 01:30.
  Same day (owner: "As member can get download interest statement from 1st april
  to till date as the amount booked under interest on advance voucher and this
  new calculated"): **member's own interest statement** (both apps). My Loan
  Account → Show my interest statement → PDF or CSV; administrators: member's
  page in Dues, receipts and interest → "Interest statement from 01-04-2026",
  or View Member Portal. `epfGetMyInterestStatement` (in
  `EPF_VIEW_AS_ALLOWED_`; own loans only) / `epfAdminMemberInterestStatement`,
  one builder `epfIsStatement_`. A = Interest_on_advance vouchers
  01-04 to 30-09-2026 (already inside the principal, so never in "Interest
  due"); B = legacy interest from the day after Tally's last entry; C = portal
  interest from 01-10-2026, with paid and carried-forward due. A date that does
  not meet, or legacy interest not on the loan, is a note (no amount to the
  member). PDF = HTML converted by Google (`getAs`), nothing saved in Drive;
  if that fails the page opens to print. Dry run now 57 checks. Code stamp
  23-12-2026 02:30. The PDF is not yet tested in Apps Script.
  Same day (owner: "Yes please fix"): **voiding a loan payment put its legacy
  interest back twice** ("Interest Amount" + "Legacy Interest Paid", though the
  first already includes the second). Fixed in both apps:
  `epfLoanTxInterestTaken_` (PortalIntegration; used by both void routes and by
  PnbReset) = Interest Amount less legacy interest an administrator entered for
  that payment only (it was never on the loan). New voids write "Interest put
  back ₹…" in the Loan Transactions remarks. Loans left too high by an earlier
  void are LISTED, not changed: Interest on Loans → Legacy interest → "Too much
  interest after a payment was removed" (`epfIsVoidCheck_`: too much now due /
  taken from later receipts / not known). **Correct them only after the owner
  approves.** Dry run `epfDryRunVoidLegacyInterest` (21 checks; all 647 pass in
  both apps). Code stamp 23-12-2026 03:30. Not yet tested in Apps Script.
- 23-12-2026 (owner: "Interest on interest should not be … penalty … should
  not be recovered automatically … paid separately … before that, each member
  should be asked to submit waive off request"; coordinator's reading):
  **late penalty rule** (both apps, `LatePenalty.js`). (1) No interest on
  interest (unchanged). (2) Penalty on its own line (Outstanding Penalty).
  (3) Never taken from a loan payment; paid only as a **separate payment**:
  allocation mode `PENALTY_ONLY` (member purpose `PENALTY` "Late penalty
  (separate payment)" in Upload a Payment, offered only when payable;
  Payment Verification kind "Late penalty only"); an Administrator split may
  hold penalty only (`epfPenaltyPaymentCheck_` in `epfLoanPaymentAllocation_`).
  (4) **Waiver request first**: `epfPenaltyWaiverState_` → NONE / ASK /
  WAITING / PAYABLE / DECIDED; payable only when a request made on/after the
  latest assessment (Penalty Due) was decided (approved, partly or rejected);
  the ₹500 floor for waiver requests is gone. Snapshot gives `penaltyWaiver`
  and `penaltyPayableNow`; loan due panel, pay-now box, EMI reminder (penalty
  never in the amount asked) and recovery notice (late charge only when
  PAYABLE) follow it. **Penalty follows the total overdue**: in
  `epfLoanEmiPenaltySchedule_` a month's penalty ends the day the total paid
  since the schedule start covered it (`coveredOn`), and an EMI payment
  assesses the penalty pending on any month, not only the booked ones; so
  nothing overdue = no penalty. Penalty stays OFF until
  `LATE_PENALTY_START_DATE` is set (Society to decide date and amount). Not
  decided yet: what happens when a member never sends a waiver request (such
  a penalty is simply never asked for). Dry run `epfDryRunLatePenaltyRule`
  (28 checks; all 675 pass in both apps). Code stamp 23-12-2026 04:00. Not
  yet tested in Apps Script.
- 21-12-2026 (owner: some members pay in bulk, not monthly; interest to be
  worked out to the payment date the member chooses): **Bulk repayment
  loans** (`SOCIETY-APP/BulkRepayment.js`, `BulkRepaymentUI.html`; both apps).
  Administrator: Member Records → Bulk Repayment Loans (no monthly EMI) →
  Change… (reason ≥ 10 letters) sets Loans column `Repayment Pattern` = BULK
  (blank = monthly EMI; also `… Set By / Set At / Reason`, Audit Log row);
  "Interest to a date…" shows the quote. For a BULK loan
  (`epfLoanIsBulk_`, never Festival): no EMI months, nothing overdue, no EMI
  reminder, no late EMI penalty (`epfLoanDueSnapshot_` returns
  `bulkRepayment`, no penalty schedule; allocation skips penalty). Quote
  `epfBulkRepaymentQuote_` = `epfLoanPaymentAllocation_` in preview mode
  (amount 0) at the payment date, so quote and posting agree; future date =
  today's figures + daily interest; lines: **legacy interest balance (from
  Tally)** on its own line (`epfReviewLegacyInterest_`), interest from the
  day after the last verified repayment (or balance date) to the payment
  date, principal. Member: My Loan Account shows the bulk loan with "Work out
  the interest to a payment date" (`epfGetMyBulkRepaymentQuote`, in
  `EPF_VIEW_AS_ALLOWED_`); Upload a Payment / Cash & Bank: `epfPlanLoanPayment_`
  records a bulk loan payment as Part Payment (Foreclosure when it clears the
  loan) with the quote text; more than the payoff is refused (choose where
  the rest goes). Help topics added. Dry run `epfDryRunBulkRepayment`
  (28 checks; all 285 pass in both apps). Not yet tested in Apps Script.
- 23-12-2026 (owner: the administrator's Tally history must start 01-04-2020;
  it began 01-04-2026 like the member's): **Tally years from 2020** (both
  apps, `TallyEarlierYears.js`, `TallyEarlierYearsUI.html`). Cause: the Tally
  bridge itself has no vouchers before 01-04-2026. Tally Ledger & Voucher
  History has "Add the Tally years from 01-04-2020": the owner's archive
  workbook is read in the browser and sent in parts to a separate new
  spreadsheet (Settings `TALLY_EARLIER_YEARS_SPREADSHEET_ID`, shared by both
  apps, so it is loaded once). It is used only when every ledger comes exactly
  to the bridge's opening of 01-04-2026; ledgers with no opening are named
  "Not compared". The Tally bridge is never written. **Display only**: the
  opening at 01-04-2020 is worked back from 01-04-2026, so present balances,
  loans and interest never use these rows. Shown in Member Portfolio, Tally
  history (new Financial year list, "Show 500 more") and View Member Portal;
  members still see from 01-04-2026. Dry run `epfDryRunTallyEarlierYears`
  (17 checks; all 548 pass in both apps); also tried in a browser with the
  owner's own archive (353 ledgers agree). Code stamp 23-12-2026 00:45. Not
  yet tested in Apps Script; the owner has still to load the file.
  26-12-2026 (owner: Tally details for a member from 01-04-2026 only, the
  administrator sees all with a choice of financial year; the message said
  01-04-2026 for both, read as 01-04-2020 for administrators): one
  **Financial year** list (`epfFinancialYearPick_`, Scripts.html, 2020-21 to
  the running year, loads by itself) on Tally Ledger & Voucher History,
  Member Portfolio and both screens inside View Member Portal. Members get no
  such list and their date boxes start at 01-04-2026 (the server already
  refused earlier dates). In a past year Member Portfolio shows that year's
  loan movement, labels the totals "(all years)" and leaves out the
  comparison with today's Members-sheet figures. Dry run 19 checks. Version
  2.16.2. Not yet tested in Apps Script.
- 23-12-2026 (owner: "Does all this changes can search in search box and ask
  help?"): **search box and Help find features, not only screen names** (both
  apps, `HelpAssistantUI.html`). The search box used to match only option
  titles. `epfSearchPortal_` (used by the header search in `Scripts.html` and
  by `SocietyExtras.html`) gives screens first (by name, then by
  `EPF_SCREEN_WORDS_`), then "How to" Help answers, which open in the Help box
  with the Open button. The Help box also lists matching screens (the personal
  portal has no search box under 1024 px). Results and answers appear only in a
  sign-in that has the screen (`epfHelpAllowed_`; roles admin, auditor,
  recovery, member, login). **A new screen needs its words in
  `EPF_SCREEN_WORDS_`; a new feature needs a Help topic; nothing else.** Checked
  in a browser with made-up sign-ins. Code stamp 23-12-2026 23:00. Not yet
  tested in Apps Script.
- 24-12-2026 (owner: an accepted new member was stopped with "nominee DOB is
  invalid or missing", could not submit nor save an incomplete form; "change
  the new member registration step for easy going"): **new member registration
  in three steps** (both apps, `NewMember.js`, `NewMemberUI.html`). Cause:
  payment and nominee were one form; it was saved but shown in red and then
  locked, and the administrator's admission refused the same missing date. Now
  Your details, Payment and Nominee are saved one by one, in any order,
  incomplete allowed; the applicant logs in again with the mobile number and
  sees only what is left. Dates are day / month / year lists
  (`epfNmDay_`). The referral asks only name, mobile, email and the yes / no
  questions; nominee questions are gone from it. Administrator (Membership
  Applications): "Still To Be Done" column, **Email what is left**, **Received
  in cash at the office**, **Check details & open membership** (every field can
  be corrected; `Office Corrections` keeps the change). A missing nominee
  detail stops the opening unless "Open the membership now, nominee details
  later" is ticked (Claude's choice): then the welcome email says what to give,
  and the member adds it in Update My Details. **Verified payment is still
  needed.** A mobile of a current member or of an open application is refused at
  the referral. Applications already waiting go on in the new steps with what
  they saved. Dry run `epfDryRunNewMember` (51 checks; all 1,166 pass in both
  apps); screens checked in a browser with made-up data. Code stamp 24-12-2026
  02:00. Not yet tested in Apps Script.
- 23-12-2026 (owner: one form with payment, screenshot read, "automatically be
  registered", provisional badge until the administrator accepts; payments
  "accepted by admin-1 and confirmed by Audit cell"; "Member's Permenant
  accounts not loan accounts"; **"dont delete the existing only to be add on or
  modify in a complete manner"**, a standing rule): **provisional membership**
  (both apps, `ProvisionalMember.js`, `epfNewMemberSubmit` /
  `epfNewMemberReadReceipt` in `NewMember.js`, `NewMemberUI.html`).
  - **One form**: payment (To be paid / Paid, QR with the amount; IMPS, NEFT and
    internet banking also accepted), own details, nominee. A receipt that was
    read counts as Paid; only unread fields are asked. **A receipt with another
    amount than ₹625, ₹1,150, … is refused at the upload** (also in the three
    steps, which are kept). Missing things are shown as remarks: Correct it, or
    Send as it is.
  - Sending opens the membership: Members row with status **Provisional**, no
    Date of Admission, password, Home card (Member ID, SPAN, shares subject to
    bank check, loan from when). `Active` rules leave a provisional member out
    of loans, surety, voting and reminders. Not opened by itself (goes to the
    office) without payment, when the receipt is not to the Society or failed,
    or when the reference or mobile number is already used.
  - `epfCompleteMembershipAdmission` turns the same row into Active
    ("Confirmed"). **Date of Admission = day the payment was accepted**, so the
    year before a loan counts from there. `Hubballi Jurisdiction` No = committee
    date and resolution needed; Yes = not needed (owner).
  - **A bank match alone no longer accepts a member payment**
    (`PAYMENT_CONFIRM_BY` default ADMIN; BANK_STATEMENT = as before): found in
    the statement → marked FOUND, the administrator accepts (one by one or
    "Accept matched member payments"), then the Audit Cell's Verified shows
    "Confirmed" to the member. Every payment sent from 23-12-2026 shows as
    provisional at once (`EPF_PV_ALL_FROM_`), also those for the office check.
  - **All member requests**: the form asks with `askRemarks`; the remark is
    shown with Correct it / Send as it is (`offerSubmitAsIs_`). The valid part
    of a details update is taken provisionally (`epfPuAcceptParts_`).
  - Option **My Loan Account is now My Permanent Accounts**, heading "Member's
    permanent accounts" (action `my-loan` unchanged). Optional nominee
    questions are back on the referral form.
  - **Not decided by the owner**: what happens when a payment is never found in
    the bank; nothing is cancelled by itself. The Audit Cell needs a Users &
    Access row with User Role "Auditor".
  Dry run `epfDryRunProvisionalMember` (62 checks; all 1,228 pass in both apps);
  screens checked in a browser with made-up data. Code stamp 24-12-2026 04:00.
  Not yet tested in Apps Script.
- 23-12-2026 (owner: "the payment details upload be simplified in all side of
  the portal"; "want to pay option be removed paid or tobe paid option be shown";
  QR "with the due amount only on the basis of payment case", internet banking and
  IMPS also; a receipt whose amount does not match "should be rejected that level
  itself"): **one payment screen everywhere** (both apps). Loan EMI, Advance EMI,
  Part Payment, Foreclosure, Share Contribution, Processing Fee (menus), reminders,
  email links, pending actions, loan pages and corrected payments all open
  `openPaymentFor_` → `openSmartPayment_` (MemberHubUI) with purpose, loan or
  application chosen (`HUB_PAY_ENTRY_`). **Any new payment button must use it.**
  "To be paid" = dues and the amount QR on the page (`epfPay.amountQr`), then
  internet banking / NEFT / IMPS; "Paid" = upload. Society account and IFSC come
  from Settings `PAYMENT_BANK_ACCOUNT_NUMBER`, `PAYMENT_BANK_IFSC` (optional
  `PAYMENT_BANK_NAME`), after login only; until entered, members are told to ask
  the office. **Amount rule**: when the member chose an amount to pay, a receipt
  for another amount is refused at upload (`epfPayRefuseAmount_`), and a changed
  amount is refused on submit; "I paid another amount" starts again without it. An
  unread amount, date or reference is asked for, never a reason to refuse. No
  receipt: "Type the details" (`epfSmartPaymentTyped`, Uploaded Through TYPED).
  Dues for a later day (`epfGetMemberPayScreen(token, day)`). The older typed form
  is kept as "Detailed form" (EMI months, legacy interest only). The late documents
  charge form reads its receipt too. Dry run `epfDryRunOnePaymentScreen` (23
  checks; all 1,251 pass in both apps). Code stamp 24-12-2026 05:00. Not yet
  tested in Apps Script.
- 23-12-2026 (owner: "if any information displays on the portal should be like
  Member input only: Provisional information, Admin-I Reviewed & Accepted,
  Admin-2 Confirmed … Red … Yellow … Green or Blue for Revised"; "4d style like
  on off style"; no effect on theme, colour or style): **status flags** (both
  apps, `StatusFlag.js`, `StatusFlagUI.html`). `epfFlagHtml(state)` = tray of
  three raised switches, the stage reached lit; `{compact:true}` = one switch
  for lists. It only shows, never changes anything. All its styles are written
  on the flag itself so nothing else changes. States PROVISIONAL, ADMIN1,
  ADMIN2, REVISED are **worked out** from the records and the Audit Review
  Register, never stored. **Records from before 23-12-2026 have no flag**, nor
  do refused ones. On profile and nominee only what the member changed is
  flagged. Any new screen that shows information given by a member must show
  it: lists through `epfRunPortalAction` get `_Flag` by record number by
  themselves (`epfFlagResult_`); other functions use `epfFlagIndex_()`.
  Only payments had an Audit Cell step, so Audit of Accounted Records has
  **Member details**: profile, nominee, email, membership, loan application and
  requests an administrator accepted; Audit Cell only: Confirm (green), Correct
  the details with a reason (blue, written to Members / Nominees), Ask the
  office. Without an Audit Cell login everything stays yellow. Dry
  run `epfDryRunStatusFlags` (36 checks; all 1,288 pass in both apps); screens
  checked in a browser with made-up data. Code stamp 24-12-2026 06:00. Not yet
  tested in Apps Script.
  Same day (owner: "Yes everything can be done by audit cell"): the Audit Cell
  also corrects **email, mobile, Member ID, admission date and nominee shares**
  ("Also on this member's record"), and may correct a decided record again.
  Shares must total 100 %. Every filled heading of the same detail is kept equal
  (`EPF_FLAG_SAME_`). Email: signed out, password removed. No email is sent; the
  screen says what to tell the member. **Member ID** (`MemberIdChange.js`):
  asked twice with a count, then renamed in every "… Member ID" column of the
  Master Database and bank archive, password moved, sheet **Member ID Changes**
  (STARTED / DONE / TAKEN BACK; a stopped one is finished on the next opening).
  Tally sheets are never written: `epfMidRead_` shows their old ID as the
  present one. SPAN / PLAN / FIXD / FLAN stay. Refused when other records already
  carry the new ID or a clean-up request waits. Not correctable: membership
  status, application ID, referral. Dry run `epfDryRunAuditCorrectsAll` (38
  checks). Not yet tested in Apps Script.
- 23-12-2026 (owner): **version, date and time in the app** (both apps,
  `AppVersionUI.html`): "Version 2.0.0 · Updated 23 Dec 2026, … IST" at the
  bottom of every page, the login page too. The owner can compare it with
  GitHub after an update. **Audit Cell on the login page** (Log in → No →
  Audit Cell): the same office sign-in; the role "Auditor" in Users & Access
  decides what opens. **Announcement line** ("the font style was italic now
  normal and was moving now stopped", accounts@ app): the app's code for it had
  not changed since 20-12-2026. Likely causes, not proven: Google's Caveat font
  did not arrive, and the device had animations switched off (the strip stopped
  for `prefers-reduced-motion`). In the Society app the letters are now inside
  the app (Caveat, SIL Open Font License) and the line moves there too; long
  notices run at a readable speed; in both apps the last notices keep running
  when a new reading fails. Checked in a browser with made-up notices; not yet
  in Apps Script.
- 23-12-2026 (owner: "certain changes were to attend by admin 2 login the same
  can be performed by the audit cell?", then "decide at your end but it shoud be
  feasible"; Claude's choice, told to the owner): **the Audit Cell gives the second
  approval as well as a second administrator** (both apps, `AuditReview.js`,
  `AuditReviewUI.html`). Audit of Accounted Records → **Waiting for approval**:
  every Member Cleanup Request (all `EPF_MT_ACTIONS_`, PNB reset too) and special
  provision loans that have the first approval. `epfAdminDecideCleanup` and
  `epfAdminGetCleanup` accept both sign-ins; `epfAdminAuditDecideSpecial` is the
  Audit Cell's only. Whoever comes first decides; Reviewed By / Special Loan
  Approved By show "Audit Cell (<User ID>)" (`epfAuditWho_`). The Audit Cell never
  prepares, never gives a first approval, and is refused when its sign-in has the
  same email as the one who prepared (the same mobile alone is allowed since 26-12-2026). **Recovery notices stay with an
  administrator** (a letter of the Society). **A new two-person approval should go
  through Member Cleanup Requests, so it appears there by itself.** Dry run
  `epfDryRunAuditApproves` (39 checks; all 1,365 pass in both apps); PNB reset,
  receipt split and loan to shares were also run once with the Audit Cell
  approving. Not yet tested in Apps Script.
- 23-12-2026 (owner: "In floating QR code it should ask to enter mobile number and
  after that tobe shown the due … no need to press any button. And in each upi
  payment the amount showing is mandatory"; "colour style dont change"): **every
  UPI QR carries its amount** (both apps). The floating Society QR button and Pay
  without login open one window (`MemberPayUI.html`, `epfPay.open`; the button
  passes its own window colours): mobile number → dues by themselves → choose one,
  or enter another amount → the QR comes by itself and changes while typing. The
  bank's QR without an amount is no longer shown anywhere: the QR picture on the
  first page is a door to that window (its squares hold a sentence, not a
  payment), and the older "Detailed form" makes its amount QR by itself. Without
  login a receipt needs the chosen amount first (`expected`, kept with the
  upload): another amount, read or typed, is refused, also for the office check.
  Part payments still work (owner agreed earlier: compared with the amount the
  member chose). **Never show a QR without an amount.** Dry run
  `epfDryRunOnePaymentScreen` 26 checks; QR codes decoded in a browser test. Not yet
  tested in Apps Script.
- 23-12-2026 (owner: "uploading of bank statement should not be allowed for current
  date … only upto previous day from next date of last uploaded"): **statement
  upload dates** (both apps, `epfBankCheckUploadDates_` in `PnbReset.js`, called
  inside `epfFinanceImportBankStatementBridge`, so every upload screen and every
  bank follows it). From = the day after the last uploaded date, To = yesterday at
  the latest; a gap, an uploaded date or today is refused with the dates to use. By
  month takes only the days not uploaded yet. Claude's choices so the monthly
  catching-up is never stuck: an older last upload whose To date was the day it was
  made counts only up to the day before (that day is asked again, saved lines are
  skipped); From may go back to the day after the last saved bank line when a file
  ended before its To date; a file whose lines are all saved completes its days. The
  opening balance check now runs on every PNB route. Checks are in
  `epfDryRunPnbReset` (77; all 1,391 pass in both apps). Not yet tested in Apps
  Script.
- 23-12-2026 (owner: "41 historical loan action pending … mapping and
  reconciliation 931 … should be in folded form not this much big"; "a radio button
  be given per case"): **pending work on Administrator Home is folded** (both apps,
  `AdminPendingCases.js`, `AdminPendingUI.html`). Each box is one line with its
  count; inside, every case has a radio button that opens that case
  (`epfPendingFold_`, `epfPendingCases_`, `epfPendingOpen_`: **use these for any new
  pending box**). Member details awaiting action shows a list, one case at a time;
  those waiting for the member are listed apart. `epfAdminPendingQueues_` gives the
  cases, and the count is their number. **What the counts are** (unchanged, nothing
  cleared): 41 = 40 old Tally loans whose terms the member has not confirmed (Loans
  rows opened by the Tally account setup) + 1 signed; 931 = 869 Tally preview rows
  never accepted + 21 mapping exceptions + the same 41 again. Clearing old preview
  rows waits for the owner. Also fixed: a list where no case needed action came up
  empty (`epfTabulateViewOnlyRows_`). Dry run `epfDryRunPendingCases` (16 checks;
  all 1,410 pass in both apps). Not yet tested in Apps Script.
- 23-12-2026 (owner's genuine ₹525 CRED receipt: "not reading properly and even the
  date is different not allowing … uploaded picture be shown … there is no option to
  type is this is a separate payment"): **receipt reading and the separate payment
  tick** (both apps, `SmartPayment.js`, `MemberPay.js`, `MemberPayUI.html`,
  `MemberHubUI.html`, new member form). Proven: without login the tick was shown only
  when the match was found at the upload; with an amount that could not be read it was
  found at Send, and then there was no tick. Now a refusal at Send returns `similar`
  and the tick opens above Send. A payment of **another day with another 12-digit UPI
  reference** is a separate payment and is not asked about; same day, or a reference
  that cannot be compared, still is. Reading: an amount alone on a line without a
  readable ₹ sign counts when it is the amount the member chose (`expected`), else it is
  only a hint (`amountSeen`); "TXN ID" and "<name> paid" are known; the name cut short
  "Employees Provident Fund Sta…" is the Society. When something is missing, a clean
  black and white copy made on the device (`hubCleanCopy_`, never stored) is read as
  well (`epfReadProofText_`), and the same file chosen again is read afresh (before,
  the failed reading was kept). The uploaded picture is shown back everywhere. Dry run
  `epfDryRunOnePaymentScreen` 36 checks. The owner's receipt was read in full by a test
  reader (tesseract), not yet by Google Drive in Apps Script.
  24-12-2026 (owner's genuine ₹10,000 CRED receipt refused as ₹1.55, from "PAID IN
  1.55s TO"): the amount is now looked for line by line (`epfReceiptAmounts_`,
  `epfReceiptAmount_(text, expected)` in SmartPayment.js). Left out: times, cashback
  and offers, balances, coins, charges, account digits (`EPF_NOT_PAID_`). The chosen
  amount is looked for first, then the amount alone on its line; two amounts that
  cannot be told apart are asked, not refused. Before a receipt is refused for its
  amount it is read once more from the clean copy (`epfReceiptGaps_`). **A new kind of
  receipt that is misread: add its made-up text to `epfDryRunOnePaymentScreen`** (42
  checks). Not yet read by Google Drive in Apps Script.
  Same day (owner: is it fixed for all uploads?): two places were missing, now done in
  both apps. The **processing fee page of the sanction letter's link** (`?loanFee=`, now
  `LoanFeePage.html`, same colours) reads and checks the receipt like the others
  (`epfReadLoanFeeReceiptByLink`, submit through `epfPaySubmit_`), Cash is gone, typed
  details stay possible. The private payment link sends the clean copy for the second
  reading. `hubCleanCopy_` moved to `ReceiptCopyUI.html`, shared by the portal and both
  link pages. **Bug found: that fee link always said "expired"** because
  `epfReadCell_` turned "Processing Fee Link Expires At" into a number (a column name
  with "fee" and a date in it): "…Expires At" is now a date field. Dry run
  `epfDryRunLoanFeeLink`. Not yet tested in Apps Script.
- 24-12-2026 (owner's 13 points; "seperate tile", "Dont touch the existing one",
  "same tile which is created for QR code... floating style only"): **Easy Loan**
  (ಸುಲಭ ಸಾಲ; both apps, same files). "Apply for New Loan", its applications and
  their processing are unchanged: every new rule holds only for applications with
  `Applied Through` = EASY_LOAN.
  - **Floating button** like the Society QR button (colours and font read from
    it): login page and a member's Home / option pages. Before sign-in it starts
    the login (`epfGateStart_`) and opens by itself afterwards. Action `easy-loan`
    is not in the menu: `epfHelpFloating_` tells search and Help about it.
  - **Steps**: loan → salary slip → about you → amount → preview → fee → consent →
    submit. Choices are kept in sheet **Easy Loan Drafts**; the application row is
    made only at submission, with fee paid, consents given and the email code.
    Changing the amount after a consent cancels the consents.
  - **Regular loan**: 2 years of government service; earlier service in another
    department counts when declared (Admin-1 presses "Earlier service checked").
    Additional within 6 months of the last payout (fee on the new money), rebond
    after it (fee on old balance + new money). **Against deposit**: 90 % of the
    member's own fixed deposit, 8 %, no surety, no salary or service limit, apart
    from PLAN (repayment: see below). **Festival**: active member, shares cover
    ₹23,456, no surety, no nominee (owner, 24-12-2026), no fee, repaid on day 45 to 48; retired members give their pension.
  - **Fee** is kept for the member (`Member Payment Credits - Loan Processing Fee`)
    and becomes income at the sanction; too much paid goes on the loan at payout.
    Not sanctioned or cancelled: the member chooses shares (rest now or later), the
    running loan, or the bank (Loans and Advances Management → **Easy Loan: Fee
    Refunds**, recorded by an administrator who did not reject it).
  - **Festival advance only from the KCC Bank Account fund** (owner, 25-12-2026;
    also for applications made with Apply for New Loan): `epfFestivalFundCheck_` in
    `epfDisburseLoan`; the payout page offers only that fund. Other loans and
    advances already paid are unchanged.
  - **Payout by a second administrator** than the one who verified / sanctioned
    (festival too: Verify first); the Audit Cell confirms afterwards.
  - The slip reader (`epfEzParseSlip_`) knows the HR portal's slip. **A real slip
    must never be put in GitHub.**
  - **Loan against deposit, repayment** (owner, 24-12-2026; `EasyLoanDeposit.js`):
    one payment, at most three months from the disbursement; the member chooses 1, 2
    or 3 months and own money or the deposit. No EMI (`epfLoanIsBulk_` is true for
    it); Loans columns `Repay By Date`, `Repay From`. Not repaid by the last day, or
    the deposit chosen → **adjusted with the deposit**: Loans and Advances
    Management → Easy Loan: Deposit Loans, action `DEPOSIT_ADJUST` of Member Cleanup
    Requests (second administrator or Audit Cell). Journal `DEPOSIT_ADJUSTMENT`: Dr
    Member Fixed Deposits, Cr Interest Income + Loans Receivable; the member IS
    emailed. A portal entry on "Member Fixed Deposits" now moves the deposit balance
    in Member Portfolio and the register (`epfEzdDepositMoves_`); Tally is not
    touched. Reminders: 15 days before the last day and once after it. No maturity
    date is used ("not fixed yet").
  - **Surety confirms, nominee is only informed** (owner, 24-12-2026: per the Act,
    "with quoting the sections"). Lines in `EPF_EZ_DUTIES_`: KCS Act 1959 ss. 24, 34,
    35, 70; Rules 1960 rule 11; Contract Act 1872 ss. 126, 128, 133, 135, 140, 141,
    145. **Quote only a section whose text was read** (ss. 60, 99, 101 could not be
    read, so they are not quoted). The nominee presses "I have read this" and cannot
    refuse; the submission still waits for it. The legal adviser has still to read it.
  Dry run `epfDryRunEasyLoan` (99 checks; all 1,542 pass in both apps); the screens
  were run in a browser on the dry-run books in both apps, to submission, refund
  and festival verification. Reading by Google Drive, emails and the sanction
  letter are not covered. Not yet tested in Apps Script.
- 25-12-2026 (owner: "Smart Loan I prefer and option icon is quick loan"): **Easy
  Loan is now called Smart Loan** (ಸ್ಮಾರ್ಟ್ ಸಾಲ) with a lightning and rupee icon, both
  apps: button, screens, administrator options, emails, Help and search (the old
  name still finds it). **Kept on purpose**, so saved applications go on working:
  file and function names, action `easy-loan`, `Applied Through` = EASY_LOAN, sheet
  Easy Loan Drafts, columns `Easy Loan Payments` / `Easy Loan Details Key`, Journal
  source types. Older entries in this file say Easy Loan. Not yet tested in Apps
  Script.
- 25-12-2026 (owner: "upi payment with the amount is failed and for iphone … only whatsapp
  is opening"; "provide BHIM, Google Pay, Phonepe, Cred"): **the member chooses the UPI
  app** (both apps, `MemberPayUI.html`: `UPI_APPS`, `appLink`, `saveQr`; also used by the
  older Detailed form). An iPhone never asks which app: `upi://` opens one of its own
  choice, so each app has its own address there; Android names the package. Buttons:
  Google Pay, PhonePe, BHIM, CRED, Paytm, Navi, Amazon Pay, super.money, Another. Links
  (`mode=04`) now carry a new `tr` for every try (NPCI linking rules: mandatory for a
  merchant). Likely cause of the refusal, **not proven**; a bank may allow its merchant QR
  for scanning only. So the page also has **Save the QR picture** (the proven `mode=02` QR
  as PNG, to choose in the UPI app under Scan, gallery). If links are still refused, do
  not change the QR: it works. iPhone addresses come from payment companies' lists, not
  tried on a phone.
  Same day (owner: "No option for payment", "My main issue was that only"): the UPI app names
  are now shown on **every** device. On a computer a press gives that app's steps (open it on
  the phone, Scan, this QR) and a link in case it is a phone (`computerSteps`); Android "Desktop
  site" counts as a phone (`onPhone`). Under the phone buttons, when an app refuses: copy the
  UPI ID and type the amount, the saved QR (NPCI limits a shared QR to ₹2,000 for non-verified
  offline merchants), or scan from another screen. Only scanning is proven with this UPI ID.
  Same day (owner tried Amazon Pay from the phone page: "payment failed", although the link had
  its reference): **links that open the app with the payment are off** (both apps). NPCI rule 7.9
  (UPI consolidated circular 2026): "Payee PSP shall not allow intent-based transactions for
  offline non-verified merchants"; the Society's UPI ID is a PNB shop QR, so this is the likely
  cause (the app's own message was not seen). Do not send another `mode` to get round it. The app
  names stay and show steps (`appSteps`): saved QR up to ₹2,000, copied UPI ID above it, or scan
  from another screen. Settings row `PAYMENT_UPI_APP_LINKS` = YES turns the links on once PNB has
  enabled UPI intent (online merchant). Copied UPI ID and saved QR are not yet tried by the owner.
  Four apps show at a time, the rest under "More apps" (owner: "dont show many payment agency").
  Same day (owner: "make option with the app to direct share with Sahakari"): **receipt
  shared straight from the UPI app** (Android, installed ಸಹಕಾರಿ icon). `share_target` in
  both launchers' manifests; `sw.js` keeps the file on the phone (cache `epf-shared-…`, at
  most 30 minutes); `index.html` hands it to the portal frame by `postMessage` (only to
  `*-script.googleusercontent.com`); `MemberPayUI.html` accepts it only from
  `LAUNCHER` and puts it into the receipt box (`giveShared`), signed in or without
  login. **LAUNCHER must change if the GitHub Pages address changes.** Nothing is recorded
  before Submit. iPhone has no such thing for home-screen apps (WebKit bug 194593 open).
  The launcher files are live as soon as they are on `main`; the portal part needs the
  Apps Script update. Run end to end in Chromium with made-up data, both apps, not on a
  phone.
- 25-12-2026 (owner: "some options are not reach the complete action format"; chose
  the three that stop work): **options finished to the end** (both apps).
  - **Track Loan Application** opened the general list, which has no buttons, and
    `getMyLoanApplications` lost its answer on dates. Now `showPage('tracking')` =
    `loadApplicationTracking` for members: undertaking and repayment choice, checklist
    papers, late-documents waiver, housing utilisation certificate (had no button),
    incomplete application edited and sent again, consent codes and links.
  - **Codes of the nominee and surety** could be entered only right after Submit. Now
    "Enter or resend the codes" → "Send new codes" (`epfMemberResendLoanConsentCodes`:
    only the person not yet verified, once a minute, 12 a day; the old code stops), and
    "Send consent links again" while the three consents are awaited.
  - **Recovery Review** stayed empty as soon as one loan had three missed EMIs (dates in
    the answer); the assign, reconfirm and close buttons are off while they work.
  - **An option is finished only when its answer has no Date (`epfClientSafe_`), every
    stage has its button, and Help says the same.** Help topics were changed with it
    (owner: "everything should be fixed in help box").
  Dry run `epfDryRunLoanTracking` (25 checks; all 1,567 pass in both apps); screens run to
  the end in a browser with made-up data. Not yet tested in Apps Script.
  Same day (owner: "some more others are tobe checked"): every button of every option was
  pressed once in both apps with made-up data. Corrected from it (both apps):
  - **Revise historical loan record** filled its dates one day too early (`toISOString` on an
    Indian date), so saving a revision could shift the loan date, balance date or legacy
    interest date by a day. **Never use `toISOString()` for a date shown or saved.**
    Revisions saved before are not checked or changed; the owner has to look at them.
  - **Enquiry / Grievance had no place to write**, although Help and several notices send
    members there, and a **nominee withdrawal** could be sent but the office had no button.
    `MemberEnquiry.js`, `MemberEnquiryUI.html`: Write to the Society (action
    `member-enquiry`), reply in Requests & Grievances by email and on the member's page;
    withdrawal accepted (nominee INACTIVE, never deleted; the only nominee cannot be
    withdrawn, Claude's choice) or not accepted with a reason.
  - Payout, member lists, corrections and historical revision show a message when no answer
    comes; reminder subjects in plain words; a completed meeting has no notice button; the
    Tally account setup is written to the Audit Log.
  Dry run `epfDryRunMemberEnquiry` (29 checks; all 1,596 pass in both apps). Not yet tested
  in Apps Script. Not pressed to the end: real files read by Google, real emails, Tally import.
  Same day: **list of the revisions that may hold such an early date** (both apps,
  `LegacyDateCheck.js`, `LegacyDateCheckUI.html`; fold at the top of Legacy loan account
  review). The case keeps neither the earlier dates nor how often it was revised, so each
  loan date, balance date and interest date is compared with the loan row when the case was
  made (Source Balance Key), Tally vouchers, PLAN Loan History and 30-09-2026; 1 to 5 days
  early is listed. After acceptance the dates of the Loans row count. **Look only**: there is
  no screen yet to correct an accepted loan; the owner first says which dates are wrong. Dry
  run `epfDryRunLegacyRevisionDates` (11 checks; all 1,607 pass in both apps). Not yet
  tested in Apps Script.
  Same day (owner: UPI intent "is already enabled and working earlier"): **the earlier app link
  is put back** (version 2.11.5, both apps; replaces "links … are off" above). Until 22-12-2026
  the link held UPI ID, name, amount, INR and note only. Claude then added `mc` + `mode=04`
  together with the QR correction, and `tr` on 25-12-2026; neither was tried on a phone first.
  `appLink` in `MemberPayUI.html` now sends exactly the earlier fields; the QR keeps
  `mc=5021`, `mode=02`. Settings `PAYMENT_UPI_APP_LINKS` = NO shows steps instead. `upi-test/`
  (GitHub Pages; UPI ID typed by the tester, not kept) tries four links with ₹1: delete it when
  the owner confirms. **Never change a payment link or QR that works without a ₹1 test first.**
  Later the same day (owner, after updating): the payment "with amount is failed in both apps", so
  the restored link is refused too. Refused so far: the plain link, `mc` + `mode=04`, and the same
  with `tr`; accepted: scanned QR only (`mc=5021`, `mode=02`). App's message not seen. Not tried:
  `mc` without `mode` (tests 2 and 3 of `upi-test/`), saved QR, typed UPI ID. No further link change
  without a paid ₹1 test, or the sample intent link from PNB.
  Same day: the owner ran all four tests in Amazon Pay; all refused, "the receiver's upi id not available"
  (the same words as the QR of 22-12 without merchant details). The UPI ID itself is live: scanned QRs were paid.
  All four had sent the `@` as `%40` and another payee name than the bank's QR. The page now has tests 5 and 6
  with plain `@` and the bank's name, and a typed UPI ID check. The 2.6.1 link had plain `@` and was refused
  too, so PNB allowing this ID for scanning only stays the likelier cause; the owner is to ask PNB.
  Then the owner said more exactly: the first test "upi not available", the others "transaction failed due to
  some technical error" (read as tests 1 to 4). So with `mc` the UPI ID is found, also with `%40`, and the payment
  is refused later. Tests 5 and 6 are therefore unlikely to help; PNB has to say why, from the UPI reference.
  Then the owner sent a PhonePe receipt of 24-12-2026, 17:11 IST: ₹5 paid, note made by Pay without login. All code
  from 22-12 to version 2.6.0 sent plain `@`, bank's name, note, `mc=5021`; the QR with `mode=02` (unchanged today), the
  button as a plain `upi://` link with `mode=04` and no `tr`. **Whether it was scanned or the button is not known.** That
  button link was never on the test page: `upi-test/` tests 7 and 8 are it (7 = any app, 8 = named app). No app changed.
  Then the owner confirmed: that ₹5 was paid with **Open my UPI app in the accounts@ app** (PhonePe). **So links work with this
  UPI ID; the button's link of versions up to 2.6.0 is back in both apps**: `appLink` = the QR's request with `mode=04`, plain
  `upi://`, no `tr`; button "Open my UPI app" first, app names (same request) under it. Replaces the 2.11.5 link and the
  "scanning only" explanation above. Google Pay and Amazon Pay have not been tried with exactly this link.
  Owner after updating to 2.15.1: **CRED pays, the other apps do not** (which button, phone and message not yet known). Every
  button sends the same request, so the bank accepts it; the refusal is likely each app's own check (not proven). Next: ₹5 in
  PhonePe with Open my UPI app, as on 24-12. Keep the link as it is: CRED works with it.
  Owner's test: it is an **iPhone**, and Open my UPI app opened **WhatsApp**, so PhonePe never got the payment. Every plain `upi://`
  address does that there; 2.15.1 had put that button first on iPhones too (Claude's mistake). Version 2.15.2 (both apps): on an
  iPhone the app names come first, and the plain address is only "Another UPI app" under More apps. No link changed; Android unchanged.
  Not known: whether PhonePe / Google Pay / BHIM pay from their own names on the iPhone, and which phone paid on 24-12.
  Then the owner: "try with its earlier version also". Version 2.15.4 (both apps): **the payment page is again the one of 24-12-2026**
  (commit 8c308d5): QR, UPI ID, one line, the button (same anchor and link). Two differences: on an iPhone the app names stand in the button's
  place, and what was added later is folded under "Other ways to pay" (open on a computer). Do not add to this page unasked.
  26-12-2026 (owner's four screenshots, iPhone): the page in them is **version 2.15.1** of the personal portal, so 2.15.4 was not live there.
  Google Pay with that link (today 9:24): "Receiver's UPI ID or VPA is not available", although it showed the bank's verified name; CRED
  and PhonePe paid with the same link. The Amazon Pay and 11:16 PM pictures are of older links. Version 2.15.6 (both apps): the plain `upi://` address
  is never offered on an iPhone (payment page and Detailed form), so WhatsApp cannot get it. No link or QR changed. The logo does not
  disturb the QR: read back by two readers with and without it. Why Google Pay is refused is for PNB / Google Pay to say.
  Same day (owner: "folded option to select upi pay apps", "the upi code be moving coloured", Google Pay and Amazon Pay
  "if it does not work no use of this option"; both apps): **short payment page**. Under the QR one folded line "Pay with a UPI
  app", below it the UPI ID in moving colours (the look's own colours) with a large "Copy the UPI ID"; "Other ways to pay" and
  "More apps" are gone. A link is sent only for apps that paid with it (`LINK_PAYS` in `MemberPayUI.html`: PhonePe, CRED; on
  Android through Open my UPI app); Google Pay, Amazon Pay, BHIM and any other app show steps for the QR picture and the UPI ID,
  also in the Detailed form. **Add an app to `LINK_PAYS` only after a paid ₹1 test.** Link and QR unchanged. The saved QR and
  the copied UPI ID have not yet been tried by the owner in Google Pay or Amazon Pay.
  Same day: the owner sent PNB's own QR (a printed "Scan & Pay" shop QR). Read from it: same UPI ID, `mc=5021`, `cu=INR`, `mode=02`,
  empty `tn` / `am` / `url`, no `tr`, no `sign`. The portal's QR has the same with the amount and note filled in; the app link differs
  only in `mode=04` (opened by a link). `mode=02` in a link would call it a scan: do not do that. Google's guide also shows `tr`,
  which our link leaves out; `mc` + `mode=04` + `tr` was never tried in Google Pay. `upi-test/` is now this one ₹1 test. Paid →
  add `tr` for Google Pay only; refused → PNB has to answer.
  Same day: six more screenshots of the owner. Failed from links: Amazon Pay and Google Pay 25-12 about 20:12, Amazon Pay 23:25,
  PhonePe 23:45 and 26-12 00:27 ("The receiver is not accepting payments on this UPI ID"), Google Pay 26-12 09:24. The PhonePe
  link of 00:27 held the same details as that of 24-12, so our page did not cause that one. The Google Pay payment of 22-12 was one
  of the **scanned** test QRs, not a link. CRED was reported paid by link about midnight of 25-12, between two PhonePe failures
  (receipt not seen), so "every app stopped at 20:00" is not proven. Open: has PNB stopped the UPI ID, or only links? The PNB statement
  tells (any UPI receipt since 25-12 20:00). The question is with PNB; **no more ₹1 tests until PNB answers** (`upi-test/` too).
  Same day (owner: "the 22nd was fixed at your level … left later"): read from git, version by version. The ₹1 paid 22-12 at 9:03 was the
  test QR "Portal test 3", 2 minutes before the portal's fix (`ef857c5`, 9:05). The amount QR has had the same details in every version since.
  The button: 22-12 9:05 to 25-12 18:21 = QR details with `mode=04`; 2.6.1 to 2.11.4 the same + `tr`; 2.11.5 to 23:39 without `mc` / `mode`
  (our two wrong changes); from 2.15.1 the 22-12 request again. So there is no older working link left to put back.
  26-12 morning, owner's iPhone, same bank account: app button 9:58 refused in PhonePe (₹5) and CRED ("payments are not allowed to this UPI
  address"); PNB's own QR scanned in PhonePe 10:03, ₹1 **paid**. So the UPI ID is live; what is refused is a payment opened by a link (likely
  UPI intent not enabled for this ID, PNB to confirm; the PhonePe payment of 24-12 by the button is not explained by it). No test asked.
  Same day (owner: "dont go prolong with a same issue"; version 2.15.8, both apps): **the buttons that open a UPI app are off**, also in
  the Detailed form. The page says "Scan this QR with any UPI app", a fold gives the steps for the same phone (QR picture up to ₹2,000, or
  the UPI ID), then the moving UPI ID to copy. Settings `PAYMENT_UPI_APP_LINKS` = **YES** brings the buttons back (blank = off; replaces
  "NO switches them off"), once PNB has enabled link payments. QR and link unchanged. **UPI is closed: no tests, no changes unless the owner
  writes about it or PNB answers.**
  Same day (owner did not accept closing it): the pages really served were read as an iPhone reads them. Personal portal live = 2.15.7, same payment
  code as git, no failed deployment; both launchers same as git. accounts@ app not read: its live address is not in the repo (the address in the old
  reminder pages is an older app without this payment page). Pressed in a browser, "Open my UPI app" sends the same link in the same way as on 24-12.
  **Missed before:** on an iPhone the named buttons (since 25-12) start PhonePe at its own address (`phonepe://pay?`), not the general `upi://pay?` of 24-12.
  Not proven as the cause; a general address opens WhatsApp on the owner's iPhone, and no page can choose the app there. Nothing changed.
  Then the owner remembered: the PhonePe payment of 24-12 was made on an **Android** phone; the failures looked at since are from the iPhone. Version 2.15.9
  (both apps): **Android phones have the button "Open my UPI app" again**, the same link as on 24-12 (any app, the phone asks which); **iPhones and computers
  have no such button**: QR, steps, UPI ID to copy. Also in the Detailed form (`epfPay.onAndroid`). `LINK_PAYS` and the named app buttons are gone. Settings
  `PAYMENT_UPI_APP_LINKS` = NO takes it off on Android too (replaces "blank = off, YES brings back"). QR and link unchanged. Likely an iPhone limit, not
  proven for every app; only PhonePe has paid from Android. No tests to be asked.
  Same day (owner: CRED paid from the iPhone on 25-12, "could it be restore for iphone?"; "my problem is here automatic amount adding"; version 2.15.10,
  both apps): **iPhones have one app button, "Pay with CRED"** (`credpay://upi/pay?`, the same link as in 2.15.1; `epfPay.appButton()` decides the button of
  each device; Android unchanged). CRED also refused one payment on 26-12 morning. Google Pay and PhonePe were refused from the iPhone every time and are not
  offered there; Google Pay's payment of 22-12 was a scan. **The amount stands large beside the UPI ID to copy** ("Amount to type"): only the QR and the app
  button carry it by themselves. An Android phone on "Desktop site" keeps its button (checked). `PAYMENT_UPI_APP_LINKS` = NO takes both buttons off.
  Same day (owner, personal portal live = 2.15.10: CRED and Google Pay on the iPhone fail when opened from the page, but **"Pay again" on that failed payment in
  the app's history is paid**). So payee, amount, app and phone are fine; what is refused is the first payment because it was opened by a link. No single detail
  is left to remove: links without `mc` / `mode` (2.11.5, test 1), with `mc` only, `mc` + `tr`, `mode=04`, `mode=04` + `tr` were all refused (mostly tried in Amazon Pay and Google Pay, not every one in every app); NPCI rule 7.9 has
  the payee's bank refuse link payments for an offline non-verified merchant (likely cause, only PNB can confirm or change it). **Do not send `mode=00` or `02` in
  a link**: it would call a link payment something else. Version 2.15.11 (both apps): iPhone has Pay with CRED and Pay with Google Pay (`epfPay.appButtons()`), and
  under the buttons, on Android too, the "Pay again" way with the warning to wait when the app says pending. Link and QR unchanged. No ₹1 test asked.
  26-12-2026 evening (owner: open the apps without the amount, details in the remarks?): the NPCI linking rules allow it ("If 'am' is not present then field is editable"; `tn` = remarks). Whether PNB
  accepts it is not known: it is still a payment opened by a link. `upi-test/` is now this one ₹1 test (present link less `am`), with a second way that only copies the UPI ID and opens the app (no payment in the link).
  The portal's QR and link already carry the purpose (after login also the mobile number) as the note. How much of it reaches the PNB narration is not known; `epfCbParseNarration_` reads up to the UPI ID only. No app changed.
  Same evening, owner after the test: "not working dont add this". **The link without the amount is not added to any app.** The owner will look through the older versions that worked and say which one; until then no
  change to the payment page, link or QR, and no test is asked.
- 25-12-2026 (owner: "I dont want to type"): **Test Members** (both apps, Member Records →
  Test Members). Suresh Kamble, Girija Hegde, Manjunath Patil (Employee ID TEST001 to TEST003,
  Member ID CS9000000001 to 3), two test administrators and a test Audit Cell. **They are never
  in the Society's sheets**: Create makes separate spreadsheets (headings, settings and Tally
  ledger map only) in the Drive folder "EPF TEST RECORDS…"; the page `?epfTest=<key>` sends
  every call through `epfTestCall`, and while `EPF_TEST_` is set `epfOpenById_` opens the test
  copy, emails go to the sheet Test Emails, cache and properties have a prefix and files go to
  the test folder. Remove bins only that folder. **New code must use `epfCache_`, `epfUserCache_`,
  `epfProps_`, `epfAddViewer_`, `epfOpenById_` and the Drive helpers, never the Google services
  directly**, or a test would touch real data. Each app has its own test book. The bar's "Fill
  this page" fills empty boxes and makes receipt / salary slip pictures marked TEST. Manjunath
  joined 25-11-2024, so his two years are already over (button "Under 2 years’ service" in his bar makes him join half a year ago).
  Dry run `epfDryRunTestMembers` (18 checks). Not yet tested in Apps Script.
- 25-12-2026 (owner: "make a default password for all who have not yet generated the password
  as his member id i.e prefix with CS"; asked about the risk: "there is no chance to misuse
  that"): **first password = Member ID** (both apps, `FirstPassword.js`), for members without a
  password only; no change is forced; it ends when the member sets an own password. Not for
  administrators, Audit Cell or closed members. 8 wrong tries pause it, the Audit Log keeps each
  sign-in, Society Settings `FIRST_PASSWORD` = NO switches it off. Login without an email on
  record is now possible with it. Dry run `epfDryRunFirstPassword` (11 checks). Not yet tested
  in Apps Script.
- 25-12-2026 (owner: "nowhere it is shown which level I have logged in", "what effect will happen after
  processing", "whether it is needed to attend at admin-1 level or 2"): **levels shown** (both apps,
  `AdminLevel.js`, `AdminLevelUI.html`). It only tells; **no right was changed**.
  - Line "Signed in as Admin-1 / Admin-2 / Admin-2 (Audit Cell) / Loan Follow-up Officer" at the top of
    every page. Admin-2 = User ID (or User Role / Access Level) ending in ADMIN-2; Audit Cell = User Role
    "Auditor"; every other administrator is Admin-1. Both have equal rights as before; what the portal
    enforces is that the second step is done by another person.
  - Society actions on Home stand in three parts: for you, for the other level, waiting for the member. Two
    new queues: changes waiting for the second approval (opens the request), loan notices to sign. The same
    mark (`_Level`) is on the loan, payment, request and membership lists. **A new queue or stage needs its
    turn: `epfLvTurn_` / `epfLvLoan_`.** Paying out ordinary loans is marked Admin-2 (owner's rule of
    24-12-2026) but the portal still lets any administrator do it; only Smart Loan refuses the same person.
  - "Before you press" above the buttons: what is recorded, whether the member gets an email, what is next.
    **A new button that decides something needs its line in `EPF_LEVEL_ACTIONS_`.**
  Dry run `epfDryRunAdminLevels` (24 checks; all 1,673 pass in both apps); screens looked at in a browser
  with made-up data. Not yet tested in Apps Script.
- 25-12-2026 (owner: "logout option be fixed with on off symbol style with thanks giving … feed back not
  mandatory … simple and easy click only"): **Log out with thanks and feedback** (both apps, same files).
  The header button is an on / off symbol (`EPF_POWER_ICON_` in Scripts.html) and calls `epfPowerOff_`
  (`AppFeedbackUI.html`): it logs out **first**, then thanks in the window of `MemberPayUI.html`
  (`epfPay.card`, so the portal's own colours; use it for any new small window). Members may press what was
  difficult and what they liked most; suggestion words only if they wish. Nothing depends on it. After an
  answer the same device is not asked for 30 days ("Give feedback" stays). Office sign-ins only get the
  thanks. The answer is sent with the session just closed on the device, at most 5 a day for one member.
  Sheet **App Feedback** (made at the first answer); Member Records → **App Feedback** (`AppFeedback.js`):
  counts, latest 100 with the member's name, "Mark all shown as reviewed" (red flag becomes yellow). The
  answer codes stand in both files: change them together. Other code that must log out without this window
  goes on calling `logout()`. Dry run `epfDryRunAppFeedback` (17 checks; all 1,690 pass in both apps);
  pressed through in a browser with made-up data. Not yet tested in Apps Script.
- 25-12-2026 (owner: pending case list "visible in a single screen or scroll down if details is more … list hides
  side details", "option if want to see individual also"): **case lists fit the screen** (both apps,
  `AdminPendingUI.html`). `epfCaseTable_(wrap)` keeps a list as a table while its columns fit, else each case is a
  block with the name of each detail above it; it scrolls down only. `epfCaseBar_` puts "All in one list / One case at
  a time" (Previous, Next) above two or more cases. Used on Home's pending lists, Mapping and reconciliation cases,
  loan applications, Payment Verification, historical loan confirmations and every "Cases for viewing" list
  (`epfCaseLists_`, called at the end of `renderPortalData`). **A new pending list must use them.** Not changed: ledgers and
  registers such as Member-wise Transactions, which still scroll sideways on a phone. No server code changed. Checked in
  a browser at 390 and 1300 px with made-up data; not yet tested in Apps Script.
  26-12-2026 (owner's screenshot: remarks unreadable, a tall block, top line lost on scrolling): the "possible earlier
  payment" note had a fixed pale background under the dark look's light text; it now uses `.payment-member-note`
  (**no fixed colours in notes**). In case lists a remarks cell takes the whole width, one payment on a line, at most
  about five lines high with scrolling inside. The All in one list / One case at a time line stays at the top while
  scrolling (`ap-stuck`), and Previous / Next starts the case at its first line. Checked in Crystal, Light and the Society app at
  390 and 1300 px with made-up data.
- 27-12-2026 (owner: the code email "in simple lines and otp be displayed in notification only"; chose "Yes, in all three apps" on a card, then
  "With ring moving logo below the message"): **short code email** (both apps, `CodeEmail.js`, same file; version 2.40.0). `epfSendCodeEmail_(to, name,
  code, kind)` (LOGIN, PASSWORD, OFFICE, RECOVERY) for the member login and password codes (`generateMemberEmailOTP`), the office code and the Loan
  Follow-up Officer code. **The code stands first in the subject** (`123456 ಲಾಗಿನ್ ಕೋಡ್ · Login code – EPF Society`), so the phone's notification shows it.
  Body: ನಮಸ್ಕಾರ, the code and one line in Kannada, then the same in English, the Society's name; below it the Society logo with a turning gold ring
  (GIF about 20 KB inside the mail, `EPF_CODE_RING_GIF_`; Outlook on a computer shows it standing still). `epfMailCompose_` hands a mail with `codeMail`
  to `epfCodeMailCompose_`: no greeting, signature, frame or portal link is added and the subject is kept. Goes at once (`now`), as before. Validity
  unchanged (member codes till midnight, office codes 10 minutes). The Unified Vishwas Portal takes the same file. Checks in `epfDryRunEmailOutbox`.
  Not yet tested in Apps Script or seen in a real inbox.
- 27-12-2026 (owner: "I asked to create new project … transfer these all new portal related to that project and retained the existing here"):
  **the Unified Vishwas Portal (simple member app, face login, its icon page) is NOT in this repository.** It has its own repository
  `Unified-Vishwas-Portal`, its own Apps Script project and its own link. Version 2.36.0 had put it inside the two apps by mistake (Claude's);
  2.36.1 took it out again completely, so both apps are as in 2.35.0. **Never add it here again.** It uses the same Society records and a copy of the
  rules of `SOCIETY-APP/` (`.js` files): when a rule changes here, its rules have to be taken over there too (`tools/take-rules.js` there). Payment
  numbers made by it carry the letter V or W.
- 26-12-2026 (owner's six screenshots, points 1, 2 and 6): **three screens put right**.
  - **Confirm active membership** (both apps) was an empty form with a mobile number box and named nobody. It now lists
    the members whose Membership Status is empty (`epfAdminMembersWithoutStatus`, AdminPendingCases.js; screen in
    AdminPendingUI.html), shows the chosen member's details, and tick and button carry the name.
    `confirmMissingMemberStatus(token, memberId, shownName)` refuses another name or an ID on two rows, and writes the
    Audit Log. The same members are in the pending work on Home ("Active membership to confirm"), so that count goes up.
  - **Text not visible in Dark and Crystal** (personal portal only): about 40 kinds of boxes from the first design had a
    fixed white or cream background under the look's light text (historical loan page, reminders, Tally loan
    summary, nominee notices, signature box and others). Block `#darkBoxes` at the end of `ModernTheme.html` gives them
    the look's own card colour; no new colour, Light unchanged. **A new box uses `var(--cx-soft)` and `var(--cx-ink)`,
    never a fixed colour.** Also there: second buttons that send a form were gold with pale text; the "Close and
    return" button let the text under it show through. A plain label now stands above its box in two-column forms.
  - **Account numbers** in Member's permanent accounts (both apps) follow the width of their tile (`cqi`).
  Every administrator and member option was opened with made-up data and its contrast measured. Dry run
  `epfDryRunPendingCases` 22 checks; all 1,783 pass in both apps. Not yet tested in Apps Script.
- 26-12-2026 (owner's screenshots: "no option to fix revised emi", "payment made was against share contribution but it is
  booked as loan repayment … make an option for such diversion", "only one loan but it is showing two"): **EMI, payments moved
  both ways, one loan counted once** (both apps).
  - **Revise Monthly EMI** (Member Records; also from Member Portfolio → Loan). Likely cause of the wrong details: EMI and
    months are stored apart and nothing worked one out from the other; loans opened from Tally without a regular receipt amount
    had EMI 0 and no screen to enter it. Loans whose EMI and months do not fit are listed first. "Recorded wrongly" = whole
    loan; "changed from a month" keeps the older EMI in Loans column `EMI History`. **Use `epfLoanEmiOf_(loan)(month)`, not
    `EMI Amount`, wherever a past month's EMI is needed.** Action `REVISE_EMI` of Member Cleanup Requests; no money changes.
    The historical loan forms point out months that do not fit the EMI and offer the right number.
  - **Move a Payment: Shares ↔ Loan** (Finance and Registers; also from reconciled lines in Cash & Bank and "Other actions" in
    Payment Verification). New direction `SHARES_TO_LOAN` (sheet **Shares To Loan Corrections**): payments from 01-10-2026, one
    Journal on the payment's date without bank or cash, interest first and the rest principal, also with later loan entries
    (interest charged meanwhile is given back only when ticked), a part payment on the loan, closes it when nothing is left.
    0 and 0 = put back. While moved, void / remove / reallocate are refused; the PNB reset takes it along.
  - **One loan shown as two / total too high on Home**: the Tally opening on the Members sheet was added to the PLAN loan that
    already contains it, until the two are linked. `epfOpeningInsideLoan_` counts it once (display only; "Link" in Mismatch
    Review stays). Home's total due now has the interest to today, like the loan page.
  Dry runs `epfDryRunEmiRevision` (25 checks), `epfDryRunSharesToLoan` (62); all 1,777 pass in both apps; screens tried in a
  browser with made-up data. No member record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner's recording: in Payment Verification "the selected payment is different … member details shown was different"):
  **two payments with one number** (both apps, `PaymentNumbers.js`). Cause: the short number PI-yyMM-NNNN was counted in Script
  Properties, which each app has for itself, while both write into the same Payment Intimations sheet. Every lookup by number took
  the first of the two, so an acceptance could go to the other payment. **Never number records of the shared sheets with a counter
  of one app.** New numbers: PI-2612-P0004 (personal portal), PI-2612-A0004 (accounts@ app); never the letter S (`-S01` is a part of a
  payment). A number already taken is never saved again.
  - On a shared number nothing is accepted, rejected, sent back or voided (`epfPnOne_`; **call it in any new routine that decides a
    payment by its number**, and join allocations with `epfPnAllocations_(row, list)`, by number and member).
  - Top of Payment Verification: "Payments that share one number": each payment with what the bank statement and the books say (Correct /
    To check / Wrong), and "Give each payment its own number": the one in the books, else the first, keeps it. Only numbers
    change; sheet **Payment Number Changes**; an accepted payment that was not received is voided by the owner.
  - The list and the page that opens now name the member.
  Dry run `epfDryRunSharedNumbers` (34 checks); all pass in both apps; pressed through in a browser with made-up data. The live sheet was not
  seen; not yet tested in Apps Script.
- 26-12-2026 (owner: "the only confirmation starts by uploading statements", "single payment for multiple purpose", "other receipts
  and payment also want to fix", "allowed for applying loan eligibility even if the member intimation only"): **confirmed by the bank
  statement, any head corrected, shares count for the loan at once** (both apps).
  - **Members can always send a payment**; it shows to them at once as provisional, as before. Only the CONFIRMATION waits for the
    uploaded statement (`epfBpRequire_` in every routine that accepts a bank payment; without a readable reference the administrator
    chooses the bank line). Only cash is confirmed by hand. **Any new way to accept a payment must call it.**
  - One bank line recorded in parts (shares + fee, loan + shares) is ONE payment; a real duplicate is settled in one place, top of
    Payment Verification. Rejected, removed and sent-back payments are compared with the bank; one whose money came can be reopened.
  - Finance and Registers → **Correct the Head of a Receipt or Payment** (action `HEAD_MOVE` of Member Cleanup Requests): from 01-10-2026,
    no bank or cash moves. Not possible, with the reason shown (Claude's choice): to penalty or document charge, bank ↔ cash, to
    another member (possible since 26-12-2026, MemberMove.js), payouts sanctioned in the portal, joining payments; one correction at a time (put back first).
  - **Health card, PNB**: balance as per the uploaded statement, the Society's books on that same day and the difference (same figures
    as Cash & Bank → Balances); the books to today are on the back.
  - **Loan eligibility counts share payments sent but not confirmed** (`epfCalculateLoanEligibility_`, one place; which count =
    ProvisionalPayments.js; one bank reference once), named to member and administrator with the amount on confirmed shares alone.
    Claude's choice, told to the owner: application and sanction go on, the **payout** is refused until confirmed shares reach
    `Share Value Needed at Sanction` (`epfWsPayoutProblem_`; festival advance too). **A new route that saves a sanction must call
    `epfWsSaveNeed_`.** Use `epfShareBalance_` for confirmed shares, never for eligibility.
  Dry runs `epfDryRunBankProof` (42 checks), `epfDryRunHeadMove`, `epfDryRunWaitingShares` (21); screens tried in a browser with
  made-up data. No record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner: the Audit Cell's code "sends to gmail id"; "audit cell is showing as logged in as admin"; "Dont show
  everything in all levels like what is showing in admin 1"): **each level has its own sign-in, page and cases** (both apps,
  `AdminLevel.js`, `AdminLevelUI.html`). Cause: the Audit Cell row has the same mobile number as ADMIN-1, and `epfFindAdmin_` took
  the first row, so code and session were ADMIN-1's.
  - **Sign-in**: `epfOfficeWho(typed, door)` asks which row is meant before the code (door Administrator or Audit Cell; two left →
    the person chooses), the page goes on with the User ID and shows the covered email. `epfFindAdmin_` never picks one of two
    silently. A User ID can be typed. Two rows with one User ID are refused in words.
  - **Level from the role**: "audit" in User Role, Access Level or User ID = Audit Cell, also beside "admin" (unless no other
    administrator exists); then a role / access level naming admin 2; the User ID ending only after that.
  - **Own page**: Admin-2 sees only `EPF_LEVEL_TILES_.ADMIN2` and "Show all administrator options" (for this sign-in); the Audit Cell its six
    options, and lands on Home. Home (`epfLoadOfficeHome_`; **use it for any new Home box**) lists only the own cases; the other level's
    are a number; Admin-1 also has the members' part folded. The loan list hides what is not the own step behind a button.
  - **New queues**: accepted payments / member details to confirm (yellow flag), queries to answer, penalty waivers. **An Admin-2
    administrator may now confirm and ask too** (`epfAuditRun_(…, 'SECOND')`), never what the same person accepted
    (`epfLvOwnWork_`); correcting and reallocating stay with the Audit Cell (Claude's choice, told to the owner).
  - **Same mobile, different email** (owner, 26-12-2026, on a decision card): the Audit Cell with the mobile number of an administrator but
    its own User ID and email counts as another person and gives the second approval (`epfAuditSamePerson_`). The same email, or no email of
    its own, is still refused. This holds for the Audit Cell only. The whole address is compared: the owner's two have the same name at two mail services.
  Dry run `epfDryRunOfficeSignIn` (39 checks). The login was run to the end in a browser in both apps. Not yet tested in Apps Script.
- 26-12-2026 (owner's screenshots from live use: linking refused because of a shared number; his own ₹1 on the statement refused on the
  loan): **two stops removed in Cash & Bank** (both apps).
  - The red message about a number on two payments has the button "Give each payment its own number" right under it, on every screen
    (`epfPnErrorButton_`, called by `epfHelpWatchErrors_`).
  - Money received up to ₹10 (`EPF_CB_TEST_MAX_`) is proposed as a **test payment** (kind `TEST_PAYMENT`): Dr Bank, Cr Suspense Account, no
    member, no email. Before, a ₹1 test was proposed as a loan EMI. Suspense, because the money is in the bank and the balance must agree
    (Claude's choice, told to the owner); it can be moved with Correct the Head → Entries without a member.
  - The date order rule for loan payments is unchanged.
  Checks are in `epfDryRunPortalLoanEmi` (29; all 1,962 pass in both apps). Not yet tested in Apps Script.
- 26-12-2026 (owner: "Ignore the Payment intimation and run based on the bank statements"; "after reconciliation the bank statement
  record only final only thing the admin 2 can change the payment purpose"; "i want to finish reconciliation easily"): **the bank
  statement is the record** (both apps, `StatementFirst.js`). The repeated stops came from our design, which treated the member's
  message as the authority. This replaces the earlier entries where they differ:
  - Cash & Bank → PNB Statement → **Record all n lines now** (action `BANK_AUTO`, six lines a call, the page goes on by itself). A member's
    message is provisional until its date is reconciled and is only a hint for the purpose; it never blocks. The same amount twice on a day,
    a shared number, another member's message and a loan payment older than later entries (`epfSfPlace_`: principal reduction after the
    latest entry) are all recorded. Not clear → Suspense. What was unsure stands under **To look at later** ("It is right", or Admin-2
    "Change the purpose…"). Only guard: one line is never recorded twice.
  - A message not on the reconciled statement becomes `NOT_RECEIVED_IN_BANK` by itself and is not counted; the member sees it.
  - Money linked to a statement line cannot be voided or removed (`epfSfRequireNotFinal_`; own routines wrap their voids in `epfSfFree_`).
    Head / shares / loan moves are prepared by **Admin-2 only** and approved by another person (`epfSfPurposeOnlyAdmin2_`; when no Admin-2
    sign-in exists, any administrator).
  - **Never add a confirmation, a warning or a refusal to this path**: record it and put it on the list for later.
- 26-12-2026 (owner: "Dont send any email directly when submits any record … show it in a separate folder option as email tobe sent"):
  **Emails to be sent** (both apps, `EmailOutbox.js`; Member Records, and Admin-2's page). `epfSendSocietyEmail_` puts every email into the sheet
  Emails To Be Sent; tick and Send, or Leave unsent (can be put back). The daily reminders wait there too. **Only a call with `now: true` goes
  at once**: a code or private link somebody asked for to go on, and a button that is only for sending (reminder, meeting notice, signed loan
  notice, reviewed sanction letter, "Email what is left"); Claude's choice, told to the owner. **New emails must not use `now` otherwise, and
  no text may say "emailed" for a waiting one.** Status columns such as "Email Status: SENT" in older sheets then mean "given to that folder".
  An attachment waits in the Drive of the app that made it, so such an email is sent from that app.
  Dry runs `epfDryRunStatementFirst` (20 checks, sixteen made-up lines), `epfDryRunEmailOutbox` (13); all 1,995 pass in both apps; both
  screens pressed through in a browser with made-up data. No record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner: a part payment "has tobe shifted to regular emi but it is not allowing to change nomenclature only"; "select multiple cases
  at a time"): **Audit of Accounted Records without stops** (both apps, `AuditNames.js`).
  - **Change only the name** (part payment ↔ regular EMI, with the month): one press, no Journal, no figure, no approval, later payments do not matter.
    Audit Cell and Admin-2. Decision `RENAMED` in the Audit Review Register (does not count as audited) and Verified EMI Allocation Audit. Reallocate
    with the money staying on the same loan opens this instead. The payment that closed a loan keeps its name.
  - **Tick boxes** in the list: Confirm the ticked as correct, Name the ticked "Regular EMI" (earliest payment first, next month without an EMI). The
    answer names every record not done, with the reason.
  - **Reallocate with later payments on the loan** is no longer refused: the later payments stay, their balances follow, a closed loan opens again if
    money is owed, and the test run shows the loan before and after. "Loan into PLAN (Tally-style)" is recorded on the member's portal loan when
    there is one (it wrote no loan balance before).
  Dry run `epfDryRunAuditNames` (22 checks; all 2,020 pass in both apps); screens pressed through in a browser with made-up data. No record was
  changed; not yet tested in Apps Script.
- 26-12-2026 (owner: "No any other options at all, earlier it was the provision to reallocate"; ₹625 received, ₹525 recorded, "not verifying with the bank
  statement"; "allow audit cell to move or divert dont stop them"; "Dont skip anything fix it properly"): **the Audit Cell moves anything at once; the pieces of
  one bank payment are checked** (both apps, `BankLineCheck.js`, `AuditReview.js`).
  - Our mistake in 2.22.0: the new Tick column pushed the Open button out of the screen, and Reallocate is inside the record. Open and Reallocate now stand
    right after the tick. **On a wide table the buttons belong in the first column.**
  - **Bank payments that do not agree with what is recorded** (Audit of Accounted Records; Cash & Bank → PNB Statement): every recorded line against its entries;
    missing, too much, removed later, counted twice, more than 3 days from the bank date, a fee without a member. "Put it right" records only the missing part, on the
    bank's date. An opened record shows "Records that belong together".
  - **Reallocate = one press for the Audit Cell** (standing rule: never stop it from moving or diverting): no compulsory reason, justification, evidence or test run; shares
    not in whole groups are kept as a part payment; what is not named goes to Suspense; a head corrected before is put back by itself; an older waiting proposal is
    replaced; recorded on the bank's date. Cash, unlinked entries and payments out: Correct the Head opens on the record and is done at once (`epfAuditHeadNow_`).
    Still not possible: bank ↔ cash, payouts sanctioned in the portal, penalty / document charge. (Cash of another member: possible since MemberMove.js.) Admin-2's corrections still need a second person.
  - Bug found: a payment whose head was corrected and put back could never be voided or reallocated (its voided receipt line and correcting share row counted against it).
  Dry run `epfDryRunBankLinePieces` (28 checks; all 2,047 pass in both apps); screens pressed through in a browser with made-up data. No record was changed; not yet tested in
  Apps Script.
- 26-12-2026 (owner: a ₹100 loan processing fee stood in another member's name; "the loan processing fees is an income ledger … but in the narration it should
  be mentioned", "if it affected member account that is also wrong and it needs to change"): **"Another member…" on every record** of Audit of Accounted Records
  (both apps, `AuditNames.js`, `MemberMove.js`).
  - **Only a fee** (income of the Society): nothing is posted. Member ID and narration, receipt, payment and bank line name the right member (`epfAdminAuditFeeMember`,
    decision `MEMBER_NAMED`; at once for the Audit Cell and Admin-2). What the bank wrote stays. If the fee stood on a loan application, it is due again there and
    paid on the right member's waiting application; an application that went on is only named in the message.
  - **Loan, shares, deposit, kept part payment, loan paid from the bank**: action `MEMBER_MOVE`, sheet **Member Moves**. Taken back through its own routine and
    recorded again with `epfCbPostLines_` for the right member: same heads, date, bank or cash (`EPF_CB_PLACE_` tells the posting routines where the money is).
    Later payments stay. Tried on a copy first; what the right member cannot take goes to Suspense and is named, never a refusal. Audit Cell at once; Admin-2's
    waits for another person. Both members see it under Corrections, without the other's name.
  - Not possible: payouts sanctioned in the portal, a new member's joining payment, KCC entries, other office payments out.
  Dry run `epfDryRunMemberMove` (45 checks); screen pressed through in a browser with made-up data. No record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner: a member who joined in December showed ₹1,30,500 of shares instead of ₹20,500; "Dont skip anything fix it properly"; wrong openings to be shown to
  the owner before any is removed): **shares counted once** (both apps, `ShareCheck.js`). Two causes. (1) Our mistake in the PNB reset: it reversed a new member's joining payment
  (`NEW_MEMBERSHIP_PAYMENT`) but left its share row and receipts, so recording the bank line again counted the joining shares twice. (2) An opening share balance on the Members
  sheet that Tally does not have (worked out from the list the owner sent; the cell itself was not seen, and who entered it is not known).
  - The reset now takes joining shares and receipts along. When the bank line comes again (Record all lines, or as suggested), the joining payment is **put back**
    (`epfScRestore_`), not recorded anew; recorded by hand as shares, the joining shares stop counting (`epfScAfterLine_`, called in `epfCbMarkRow_`). A joining entry posted again
    has Source ID `<application>-R1`: **compare with `epfScBase_(sourceId)`**.
  - **Members' Shares to Check** (Finance and Registers, top of Mismatch & Duplicate Review, Admin-2 and Audit Cell pages): shows now, correct, each reason with a tick (set only when
    certain). Action `SHARE_COUNT` of Member Cleanup Requests, sheet **Share Count Corrections** with what was there before; Audit Cell at once; no email. "Only to look at" = the share
    register and the money of the books differ from 01-10-2026, or number and amount do not fit.
  Dry run `epfDryRunShareCheck` (35 checks; all 2,127 pass in both apps); screen pressed through in a browser with made-up data. No record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner: "for a small mistake of bank statement upload instead of removing a file data and to allow only one file you are creating and adding too much
  work"; "I want removing option"): **a wrong statement file is removed in one press** (both apps, `StatementFiles.js`).
  - Cash & Bank → PNB Statement → **Uploaded statement files** → Remove this file (action `FILE_REMOVE`, a few recorded lines a call; the page goes on by itself). One press when
    nothing is recorded yet; else one "Yes, remove it" (Claude's choice). Its lines get Status RESET with decision FILE_REMOVED (so every screen already leaves them out), what was recorded
    FROM them is reversed through its own routine (later loan payments stay), its dates can be uploaded again (`epfSuGone_`). A line another file has too stays, once. What was not made
    from the file (payment sent by the member, portal payout, joining payment) stays in the books and joins the right file again. Any administrator; no second approval, no email. Nothing is deleted.
  - **One copy of a bank line**: extra copies are set aside by themselves when Cash & Bank opens (`epfSuTidy_`); the red list with Preview and reason is gone. Only when both
    were recorded there is one button, "Take out the second recording" (`COPIES_OUT`).
  - **Duplicate receipt/payment review** (Financial Statements): the status VOIDED was not recognised (only VOID), so pairs left over from the PNB reset were listed. A case with a cancelled record
    is no case (`epfFinancePendingDuplicates_`, also for the count on Home). No reason is asked, no choice box: three buttons.
  - Red errors: "? What to do" shows only an answer written for that message or one that fits well (`forError`); before, it showed the answer of another error.
  - **Never ask for a reason with `window.prompt`**: on some devices that window does not open inside the app. **Never make the owner review copies one by one.**
  Dry runs `epfDryRunRemoveFile` (17 checks), `epfDryRunCashBankRepeatUpload` (7). No record was changed; not yet tested in Apps Script.
- 26-12-2026 (owner: "there is asking to enter reason but where is option?"): **every question stands in a box on the page** (both apps, `AskBoxUI.html`). The browser's own small windows
  (`prompt`, `confirm`) most likely do not open on the owner's device when the portal runs inside the app (inferred: the answer came back empty at once). All 98 places now use
  `await epfAsk_(text, ready)` (text, or null when cancelled) and `await epfConfirm_(text)`, in `async` functions; `window.alert` shows in the same box. The questions and rules are unchanged. **Never use
  `window.prompt` or `window.confirm` in new code; read `event.currentTarget` before the first `await`.** Tried in Chromium with made-up data in all looks; not on the owner's device.
- 27-12-2026 (owner: "all options should only be opened if click on logo button", "Not required for processing options", "after seeding mobile number and
  clicking on continue it takes time"; no theme or colour change): **the Society logo on everything that opens an option** (both apps, `LogoPressUI.html`, version 2.27.0).
  - The list `ADD` there draws the logo on share / loan tiles, group headings, My profile and nominee, Smart Loan, Society QR, buttons that open another option inside a page,
    pending work, search results, Help "Open …", the health card's Open buttons; only a press on it opens (keyboard and screen reader as before). **A new button that opens an
    option needs only `data-lp`** (a menu option has it already). Never on Continue, Save, Submit, Back, tabs, bottom bar, Log out, Help, radio lists, payment QR.
  - Its layout rule sets `display`: a button that is hidden by a style and not by `hidden` must be left out of it (as `.intake-entry` is).
  - **Continue goes on at once**: the number is asked about while it is typed (`epfAhead_`, Scripts.html) and the next step opens without waiting; a number that cannot log in
    still gets its own page when the answer comes, and a code is sent only after it. Office sign-ins wait for the answer, with "Checking…" on the button.
  - Fonts of the options were compared: none had to be changed.
  Pressed by mouse and touch on and beside every logo in both apps with made-up data. Not yet tested in Apps Script.
- 27-12-2026 (owner: "the audit can edit any transactions any time even its own approval can also be changed"; "show existing after change side by side with a table"): **the Audit Cell corrects anything, in
  three levels** (both apps, `AuditLevels.js`, `AuditReviewUI.html`, version 2.28.0).
  - **Causes.** Login: each office sign-in has its own password in each app's own storage, and until 2.18.0 the Audit Cell's mobile number opened ADMIN-1's row, so an earlier password was saved for ADMIN-1 (which of the two
    reasons applies cannot be seen from here). "(ledger)": Record all lines puts unclear lines into Suspense or a fee without a member, although the narration names the payer.
  - A record without a member shows the person the bank names, "Put on this member…", and the form is filled in. Name, Member ID or mobile number can be typed. **What does not fit is never a dead end**: the reason is shown, a second
    press records it (rest to Suspense with the person's name).
  - **Now | After the change** table while typing, after Show the effect (with shares and loan balances), and Before | Now when done. **A new correction must return `compare` (`epfAlCompare_`) and draw it with `arSide_`.**
  - Decisions: Level 1 VERIFIED, Level 2 DISPUTED or NEW_FROM_REALLOCATION, Level 3 FINAL (six-digit code emailed to the member at once, six hours, void when the record changes). Any later correction opens a
    final record again (`epfAlReopen_`). EDITED = narration only. `EPF_AL_ASIDE_` lists decisions that are not a level.
  - Password not set: the login page says so, sends the code by itself, offers the typed password as the new one and signs in.
  - **Do not use `data-go` on a button that is not an option**: the logo rule then swallows the press.
  Dry run `epfDryRunAuditLevels` (43 checks; all 2,184 pass in both apps); screens and login pressed through in a browser with made-up data. No record was changed; not yet tested in Apps Script.
- 27-12-2026 (owner: "background watermark be stayed on screen even if the page moves", then "Fix all the issues"): **background held still** (both apps).
  The logo was `position:fixed` already, but the solid boxes covered it (on a computer the accounts@ app's frame hid it wholly). It now lies over the
  page content (`z-index:1`, same size, place and faintness), under menu bars and windows; clicks pass through; not on paper. Crystal look: the golden
  shine moved with the page on every device; it now stands on a still layer (`html::before`; the sign-in page lets it show through). Dark and Crystal
  still have no logo watermark (owner, 21-12-2026). Blocks `#stillBackground` (ModernTheme), `#stillWatermark` (SocietyExtras). Checked in Chromium and
  Linux WebKit, not on a real iPhone. Not yet in Apps Script.
- 27-12-2026 (owner: "members made payment including without share fees but loan emi and shares contribution … show the category with different colours"; approved after previews:
  "change its name as Show Money Move and add with the app"): **Show Money Move** (both apps, `MoneyMove.js`, `MoneyMoveUI.html`). **Look only**: nothing is posted, Tally is not touched.
  - **Window**: opens on September 2026 (the last Tally month); months from 01-04-2026. Shares, share fee, regular EMI, part payment, interest, processing fee, membership fee, other. Colour only on
    the FIGURES and only in this window (owner took back the idea of colouring the whole app). Administrators and Audit Cell: anybody, with search; a member: own payments (`epfGetMyMoneyMove`, in
    `EPF_VIEW_AS_ALLOWED_`).
  - **Share fee not paid** = ₹5 a share, less every fee of the member in these months: a fee of another day covers it, ₹105 a share in Tally's share account holds it, a fee for several members on one receipt is
    only said. Fees recorded without a member are named to the office. Payments not yet in the books are shown as provisional and never as missing.
  - Tally writes no interest on a receipt: interest first, then the usual EMI (the loan amount the member paid at least twice, else the loan's EMI), the rest part payment. From 01-10-2026 the books, with later
    corrections of the head on the payment itself.
  - **Coin** (owner's design): Society logo in the loading ring, crystal, tossed when untouched, turning backward while it reads. On every page for administrators and Audit Cell, for members where Smart Loan
    is; on the banner, else in free space, never on an option (no free place = out of sight till the page moves); can be dragged (`epfMoneyMoveAt` on the device). It takes `PRESS` elements as options:
    a new kind of button must be a real button or link.
  - **Same day, after live use** (owner: "restricted to tally data and it does not have any existing status"): it opens on **01-10-2026 to today** (replaces September 2026; the
    portal's payments were there before, but only in the month list). Beside the payments stands the position now: shares, loan, and for an opened member interest to today and EMI overdue
    (`epfAdminMoneyMoveDues`). Every payment of the books has its status flag, **in this window also those from before 23-12-2026** (in the books = at least Admin-1), and where it was paid. A member who paid
    nothing is found by name. "Not yet put on a member" = bank money recorded without a member (Suspense, fees). What could not be read is said at the top, not hidden at the end.
  - **Then** (owner: "fix show money move only to show the present details and it should be shown correct data"): the list has only the present period and its months; the Tally months stand as
    two "Earlier" entries at its end. **One payment counts once**: a member's waiting message is left out when the same money is in the books (`epfMvOnce_`: same reference, or same amount within 3 days
    without two different UTRs), or was sent twice. Office sign-ins: shares without what is certainly counted twice (`epfScItems_`, "Recorded as …"), and **To check** for shares that do not agree and for
    payments that do not agree with the bank statement (`epfBlNotes_`, or on no line of it). Pointed out only; nothing is corrected from this window. A member's own shares are as recorded until corrected.
  Dry run `epfDryRunMoneyMove` (29 checks). Window and coin pressed through in a browser with made-up data in both apps (216 places, never on an option). Not yet tested in Apps Script or on a phone.
- 27-12-2026 (owner: "some places kannada is placed after english. It would be first"; "Society health card be shown with different style which shows the complete picture on its
  display only", Kannada line "Sanghada abhivriddi disha"; "use Wealth Card instead of health card", first letters capital, italic; version 2.30.0, both apps):
  - **Kannada stands first, English after or under it**, everywhere: login questions, payment window, Smart Loan, new member form, feedback, Help heading, the payment link and loan notice
    pages, the consent code email. **Any new line with both languages puts Kannada first.** Sizes, fonts and colours unchanged.
  - ***Society Wealth Card*** (always this name, italic; ಸಂಘದ ಅಭಿವೃದ್ಧಿ ದಿಶಾ above it): the five turning tiles are now **one card with every figure on it** (replaces the tile
    descriptions above). Bank and cash = total in the Society's books, with PNB, KCC and cash; under it the PNB statement as per bank / as per Society / difference. Interest received,
    earned, left in loans, still to receive. Shares with what was added in each month (last twelve). "Working" unfolds what stood on the back of a tile; Open (on the logo) goes to
    the full page. 358 px at the left from 1280 px, above the options on smaller screens. File, function and `sh-` names are kept. Figures and server code unchanged; administrators only.
  Dry runs: all 2,184 pass in both apps; screens looked at in a browser with made-up data in all looks. Not yet tested in Apps Script.
- 27-12-2026 (owner, after seeing that card: "show shares vs Loans, Interest receivable vs received Cash in hand, PNB and kcc … medium size line … connected with a dot and the existing cash, bank related icon and tile style
  should be stayed"; "Laxmi image was missing"; "Cash in hand be on top after lines and the lines are like flowing light"; "dots … relative to the fund balance"; version 2.31.0, both apps): ***Society Wealth Card* = the five
  turning tiles again, with lines** (replaces the one-card description just above; name and Kannada line stay).
  - Order: Shares and loans, Interest earned (receivable) and received, **Cash in Hand with Goddess Lakshmi**, PNB, KCC. Each has a line per figure in its own colour (`--l-…`, those of Show Money Move), a dot at each month
    end from 31-03-2026 to today, light flowing along it (still with reduced motion). Every line is measured from zero (dot height = balance); dot size compares the three funds. Press a month = its figures.
  - The logo turns a tile over: working, table of the month ends, Open, Check the months, as in the first version.
  - Server: each part also returns its month ends (`months`, for shares `lines`); the last is the figure of the tile. Loans = loan + festival total of Member Portfolio. Read only.
  - The Society app reads its Lakshmi picture from the server once (`loadLoanFundVisualAssets_`).
- 27-12-2026 (owner: "I did not ask to put dots on the line … it should be a straight line different colour which should indicate the status"; chose from previews; "show in single line but the names are to be above below";
  "liquid style"; "with the existing features and looks these are like additional"; version 2.34.0, both apps): **one straight line of liquid on the front of each tile** (`liquid`, `pool` in `SocietyHealthUI.html`).
  - Shares and loans share one line, interest received and earned another; the one with the higher per cent since the month end three months before stands above the line with its progress, the other below. Dark = before,
    bright = progress, empty glass = went down, violet end = interest still to receive. Cash, PNB and KCC keep their own tiles, each with its own line. Drawn on a canvas; ripples when touched; runs only while it is on the screen.
  - The dotted lines of 2.31.0 with "press a month" are now on the back of the tile, above the table. No figure, rule or server code changed.
- 27-12-2026 (owner: "whose accounts are in both like member, admin, audit … swich directly without login … register … only for first time"; chose "Build it, direct everywhere" on a decision card): **Switch
  account** (both apps, `SwitchAccount.js`, `SwitchAccountUI.html`, version 2.35.0). Button "ಖಾತೆ ಬದಲಿಸಿ · Switch account" in the line "Signed in as"; members get that line only when they have another account.
  - **Connected once** with the code to the OTHER account's email, or its own password (the login routines check both). The device keeps a random key (localStorage `epfSwitchKeys`, so each app and each phone
    has its own connection); sheet **Linked Sign-ins** keeps only its hash. After that the Society logo of an account opens it at once, the Audit Cell too.
  - One member, one administrator, one Audit Cell. **Never two administrators** (one approves the work of the other). Audit Cell and administrator with the same email are refused. A changed email, role or closed
    sign-in ends the connection. Not for the Loan Follow-up Officer, App Preview, View Member Portal or the test page.
  - Signed in with the **first password** (Member ID): the code or password of the office account is asked each time (cache `MEMBER_SESSION_FIRST_<token>`). The first password itself is unchanged.
  - No right changes by switching. Every switch is in the Audit Log; a second approval given after a switch gets a line "Decided … after switching from …" (`epfSwDecided_`): **use it in any new second approval that does not go through `epfAdminDecideCleanup`**.
  - The switch script puts a thin guard round `google.script.run`: answers still on their way for the account left behind are dropped.
  Dry run `epfDryRunSwitchAccount` (37 checks; all pass in both apps); pressed through in a browser with made-up data, phone and computer. Not yet tested in Apps Script.
- 27-12-2026 (owner: "save QR picture is working great"; hide the CRED / Google Pay / PhonePe buttons, that picture first, "I have paid button not working", "highlight the button
  which is to be clicked next"; version 2.37.0, both apps): **payment page: Save the QR picture first**. Order everywhere (Pay without login, Upload a Payment, Smart Loan fee, new
  member, Detailed form): amount, QR, Save the QR picture (now also above ₹2,000), "I have paid", then one closed fold **Other ways to pay** (UPI ID, app buttons, internet banking).
  This replaces the open UPI ID and app buttons of 26-12. QR and link unchanged.
  - Causes found for "I have paid": in Smart Loan the QR window stayed open over the receipt box; on the new member's payment step it only closed. `epfPay.showQr` now always closes
    itself, then `paid()` brings the receipt box: **every caller passes `paid`**. The other pages worked in the test; which page the owner used was not said.
  - **Next button**: a moving ring (`next()` in `MemberPayUI.html`, class `pay-next` on portal pages): Save the QR picture → I have paid → choose the receipt → Send / Submit. On a
    computer it starts at "I have paid", because the QR is scanned there. A new payment step must light its next button.
  - English font: not changed; the owner asked for a preview of fonts with a Kannada / Sanskrit look first.
  Pressed through in a test browser (iPhone and Android sizes, made-up data); no server code changed. Smart Loan's own page was not pressed. Not yet tested in Apps Script.
- 27-12-2026 (owner, from a preview of 14 fonts: "13 Amita be used for both alongwith"; "display in sanskrit आवृत्ति (āvṛtti) as it is"; version 2.38.0, both apps):
  **English letters and figures are in Amita**, headings and ordinary text, on every page, the link pages too; Kannada stays Nudi 06, colours and sizes unchanged.
  `AmitaFontUI.html` (same file, included after NudiFontUI) gives every font name the portal uses an Amita face, so no other style was touched; files `fonts/amita-*-latin.woff2` on
  GitHub Pages. Caveat, Lobster and Grenze get it smaller (`size-adjust`), so their lines keep their width. Unchanged: the Society name of the accounts@ app (Audiowide), record numbers in
  fixed-width letters, printed letters and emails. **A new font name needs its faces there; better, use one already listed.** To go back, remove the include (and `Amita` in
  `AnnouncementLineUI.html`, `MembersIntake.html`). The version line reads "आवृत्ति (āvṛtti) 2.38.0 · Updated …"; its letters are inside `AppVersionUI.html`. Checked in a browser at 360, 390 and
  1366 px with made-up data; not yet in Apps Script or on an iPhone.
- 27-12-2026 (owner: "1st Save the QR picture with pay with option design … as jpg, png pdf like for copy or download. 2nd Copy the UPI ID … both app option be fixed below in hiden mode coming
  soon style … above the pay with app be I have paid and currently this option is not working properly"; version 2.39.0, both apps): **payment page, final order** (replaces 2.37.0): QR → Save the QR
  picture (JPG / PNG / PDF / Copy) → Copy the UPI ID → I have paid → folded: internet banking (after login), then PhonePe / Google Pay / CRED "Coming soon", not pressable, on Android too.
  - **"I have paid" now opens the phone's pictures in the same press** (`epfPay.pick`); before, it only moved the page to a receipt box, which looked like nothing happened (likely cause; the owner
    did not say which page). Same on Pay without login, Upload a Payment, Smart Loan fee, new member, Detailed form (which had no such button).
  - One block for every page: `epfPay.ways(place, { amount, note, paid })` in `MemberPayUI.html`; the window uses the same `payHtml`. **A new payment page uses it, and calls `pick` in `paid`.**
  - QR and link unchanged; `APPS_SOON = false` there brings the app buttons back. JPG, PNG and PDF were read back: same request as the QR. A UPI app reads only a picture, not a PDF.
  Pressed through in a test browser (iPhone, Android, computer; made-up data). Not yet tested in Apps Script or on a real phone.
- 27-12-2026 (owner: "sending private links which profile updation pending, payment pending etc... through email and whatsapp message with whatsapp business account in bulk"; version 2.41.0, both apps):
  **private links in bulk** (`MemberLinks.js`). Member Records → **Private Links to Members**: everybody with something pending (profile or email, nominee, EMI, processing or share fee, rest of a
  share payment, payment to correct, loan papers), tick, Email and / or WhatsApp. One link for each member with everything pending on it (`?todo=<64 hex>`, 30 days, ends when the email or mobile on record changes);
  what is done goes from the page by itself. Sheet **Member Private Links** keeps only the key's hash.
  - **Nothing goes by itself**: emails wait in Emails to be sent, WhatsApp messages in **WhatsApp to be sent** (sheet WhatsApp To Be Sent; the key is blanked after sending).
  - The page is not a login: no name, Member ID, account or loan balance; only what is pending and its amount. Details open the existing private details page, payments the usual window (`epfPay.open({ link, … })`, member
    known from the link). QR and link unchanged. **Nothing returned to that page may contain a name or balance.**
  - WhatsApp two ways: one by one (opens the chat with the words ready, free, needs nothing), or all at once through Meta's Cloud API: Phone number ID, WhatsApp Business Account ID and permanent token entered on the screen
    (Script Properties of that app, never in the sheet or returned to a page), wording approved by Meta (template name for each app, because the app's address is in it). `epfWaFetch_` is the only door to Meta; refused on
    the test page. No answer from Meta = "may have reached", never sent again by itself. Delivery and reading are not shown. The token box is no `<form>`, so drafts never offer to keep it.
  - **A new kind of pending work for members needs its line in `EPF_ML_KINDS_`.** WhatsApp login codes are not built (only offered to the owner).
  Dry run `epfDryRunMemberLinks` (36 checks); pressed through in a browser with made-up data. Not yet tested in Apps Script or with Meta.
- 28-12-2026 (owner: papers after a disbursement "be prepared and provided through email in pdf format … within 30 days"; "the Loan follow up officer will look after all the document related matter"; no permanent
  staff and no office assistant possible, office bearers are honorary; version 2.42.0, both apps): **loan papers** (`LoanPapers.js`). **Never plan a step that needs staff: the portal and the officer carry the work.**
  - **At the payout** (loans paid from 28-12-2026, `EPF_PAPER_FROM_`): disbursement letter, repayment schedule, list, undertaking, Paper 1 utilisation certificate, 2 ECS / NACH mandate (only account number and IFSC by
    hand), 3 intimation to the office (CCS (Conduct) Rules, r. 18(3)); 5 bond by itself when `Hubballi Jurisdiction` = No; 4 security cheque, 5, 6 salary deduction when ticked on the payout page. Festival: undertaking and intimation. PDFs
    are HTML converted by Google (`getAs`), tables only. The payout never waits for a paper (owner). One sheet **Loan Papers**, a row a paper.
  - **Member**: Track Loan Application → Open the loan papers (also instead of the combined upload; older loans keep the old buttons). **Officer** (own sign-in → Loan Papers of Members; administrators may too): Accept, Ask to correct, Original
    received, Ask for a paper later, Make the PDFs again, Send the waiting emails (only those marked `loanPaper`). Not needed = administrator. Admin-2 / Audit Cell confirm all in one press; nothing waits for it. Papers show on
    Admin-1's Home only when left for 7 days or when no officer has a sign-in.
  - Reminders wait on day 15, 25 and 30. The ₹100 a day follows DocumentPenalty.js when the last payout paper has come; papers asked later carry no charge.
  - **First EMI** (owner): payout after the 25th → the EMI date in the month after next (`epfNextEmiDate_`, `EPF_FIRST_EMI_AFTER_DAY_`). Loans already paid keep their date.
  - **EMI date chosen by the member** (owner, 28-12-2026, version 2.44.0): 1st, 5th (usual), 10th, 15th or 20th (`EPF_EMI_DAYS_`; the list is Claude's choice), in Smart Loan and Apply for New Loan;
    the payout page shows it and can change it. Kept in `EMI Due Day` (Loan Applications, Loans); it is the due date in schedule, papers, ECS mandate, dues, reminders, late charge and recovery. The rule of the 25th holds
    for that day too. Loans already paid, and rows without a day, stay on their date (5th). **Never write "the 5th" in new code: `epfEmiDay_(row)`, `epfNextEmiDate_(date, day)`.** A second part keeps the loan's day; a new loan
    joined with a running one takes the new day for the whole loan. Dry run `epfDryRunEmiDay` (16 checks; all 2,413 pass in both apps); screens looked at in a browser. Not yet tested in Apps Script.
  - **Letterhead names** are in the sheet Society Letterhead (Loan Papers → Letterhead), **never in this repository**.
  - **ECS mandate through PNB** (owner, 28-12-2026): Paper 2 follows PNB's own mandate form (read as text only): sponsor bank PNB, the Society collects, the member's account with any bank (SBI, HDFC, ICICI …), period
    ends with the last EMI. PNB's codes and utility code are for the owner to get and enter under Letterhead; **never print the utility code of PNB's own loan form**. PNB wants cheque size; ask the branch for its form.
  - **Rule of the letterhead** (owner, 28-12-2026, version 2.42.1): names of office bearers and directors only on the first page of a letter of the Society (`epfPaperLetter_`); its later pages and
    enclosures carry heading and foot only (`epfPaperForm_`); **every paper the member gives is on plain paper** (`epfPaperPlain_`), addressed to the Society. Any new letter or form follows it.
  - A list of cards with the same buttons gets `data-one-note`, so "Before you press" stands once above it.
  - Papers 4, 5 and 6 still have to be read by the legal adviser; Bye-laws and EPFO staff regulations were not read. The bank's utility code for NACH is not known.
  Dry run `epfDryRunLoanPapers` (46 checks); screens and papers looked at in a browser with made-up data. Google's own PDF (Kannada letters) not yet seen: press "Preview the papers" first. Not yet tested in Apps Script.
- 28-12-2026 (owner: "While disbursing the loan amount and any other payments, prepare payment voucher. For Bank Payment prepare payment voucher challan, if the amount is 5 lakh and above prepare PPS form"; version 2.43.0, both apps): **Payment Vouchers**
  (`PaymentVoucher.js`; sheet Payment Vouchers; numbers PV/26-27/P0001, letter A in the accounts@ app). Finance and Registers, Admin-2's and the Audit Cell's page, a box on the loan payout page, pending work on Home.
  - Admin-1 prepares (payee's bank details come from the member's record), prints, signs, pays. Admin-2 / Audit Cell approves, all in one press, never what the same person prepared. **Approval never holds up a payment** (Claude's choice).
  - The challan (bank's copy, Society's copy) is for a payment through a bank. **PPS only when a cheque is used**: from ₹5 lakh by itself, from ₹50,000 on request (PNB: optional from ₹50,000, compulsory in clearing from ₹5 lakh, at least one working day before;
    `ppay.pnb.bank.in/PPS_Content_Website.pdf`). Details of a cheque not yet given to the bank are pending work of Admin-1.
  - **A PNB voucher posts nothing**: it becomes paid when the statement line or the loan payout is recorded, and gives that line its purpose. Cash and KCC: "Paid: record it" posts Journal `CASHBANK_VOUCHER`. Payments in the books from 28-12-2026
    without a voucher get one by themselves; earlier ones from 01-10-2026 in one press.
  - The Society's account number, branch and SOL ID are typed once on the screen (Settings `VOUCHER_BANK_PNB` / `_KCC`), **never in the repository**.
  - **Letterhead rule of the owner, for every paper of the portal**: the first page has the full letterhead with the names of office bearers and directors; later pages have the header and footer only; papers a member submits are plain (`epfVchSheet_`).
  - Column names there avoid "paid", "fee" and "amount" for dates and text, because `epfReadCell_` turns such columns into numbers.
  Dry run `epfDryRunPaymentVouchers` (49 checks); screens and papers looked at in a browser with made-up data. PNB's own printed RTGS form was not seen. Not yet tested in Apps Script.
- 29-12-2026 (owner: payout refused with "Required worksheet Bank Details Change Log was not found"; "some member's disbursement not yet reflecting"; "One more loan application is not opening and the fund is not tallied"; "I tried with different member but the below details remain same"; version 2.45.0, both apps):
  **loan payouts put right** (`LoanPayoutOpen.js`). Our mistakes, each: no code ever made that sheet; unfinished entries were kept by page, not by case, so one member's account number, cheque number and date were filled in for the next member.
  - **Payout page**: never keeps unfinished entries (`data-no-draft` on a form; all other administrator forms keep them per case, `epfDraftCase_`). The list of bank detail changes is made when missing and never stops a payout.
    A payout dated before entries already on the running loan is taken: they stay, the interest of the new money up to the last entry is added once (`epfLoPayoutBalance_`).
  - **Funds = the Society's books**, as in Cash & Bank (`epfLoanFundsNow_`). The Loan Fund Register was a list of its own that loans recorded from the bank statement never reached; it counts only for Transfer of Loan Account now.
  - **The bank line first**: when the statement already shows the payment (also in Suspense), the page says so, offers its date and records the payout from that line, so the money is counted once.
  - **Loans Paid, Not Yet on the Account** (Loans and Advances Management, Admin-2's page, Home; same list in Cash & Bank → Balances): in Suspense, sanctioned loan already paid, recorded twice, in the books only (PLAN is opened when there is none; EMI is entered with Revise Monthly EMI),
    stopped part-way (finished, or opened again). One press, tried on a copy of the books first; any administrator (Claude's choice, told to the owner).
  - **An application is marked DISBURSED before its PDFs are made**, so a failing PDF cannot leave a payout half-way.
  Dry run `epfDryRunLoanPayoutsOpen` (37 checks; all 2,450 pass in both apps); payout page and list pressed through in a browser with made-up data. No real record was changed; not yet tested in Apps Script.
- 31-12-2026 (owner: receipts to the right account refused because the member had saved another name, "paid through yono but it is shown as paid to yono"; loan EMI and shares paid together, "there is no option";
  new bank QR with MCC 6012; version 2.46.0, both apps): **receipts by account digits, one payment for loan and shares**.
  - **Receipt**: another payee name is accepted when the last 4 digits of the account on the receipt are those of the Society (`epfPayeeCheck_`; account from Settings `PAYMENT_BANK_ACCOUNT_NUMBER`, else the bank details of Payment
    Vouchers; with neither, the office checks it). App names (`EPF_APP_NAMES_`: YONO, BHIM …) are never payer or payee: a new app name goes there.
  - **Purpose LOANSHARES** "Loan EMI and share contribution together" in Upload a Payment, Pay without login and the private payment link: the member chooses the number of shares (₹105 each), the rest is the loan's. One payment
    number, **two rows in Payment Allocations** (the loan part first: a void needs that order), note "TWO PURPOSES". Review payment allocation opens with both filled in; new kind `LOAN_PAID` = interest first, whole EMIs, rest
    part payment, worked out by the portal. Accept and Record all lines book both parts together.
  - **MCC 6012**: uploading a QR picture changes nothing, because the portal draws its own amount QR from Settings (`PAYMENT_UPI_ID`, `PAYMENT_PAYEE_NAME`, `PAYMENT_UPI_MERCHANT_CODE`, default 5021). `upi-test/` is now one ₹1 test
    with 6012 (QR and app link). **Settings are changed only after that ₹1 was paid.** Whether links work with 6012 is not known; the new QR was not seen yet.
  Dry run `epfDryRunLoanAndShares` (36 checks; all 2,491 pass in both apps); member, office and no-login screens pressed through in a browser with made-up data. Not yet tested in Apps Script.
- 31-12-2026 (owner: "The saved qr code scans and paid successfully", enable the apps, "google pay and credpay only be shown directly", the others in a "drop down list"; version 2.47.0, both apps): **UPI app buttons are on
  again** (replaces "Coming soon"). On a phone, under "I have paid": Pay with Google Pay, Pay with CRED, then the list "Other UPI apps" (PhonePe, BHIM, Amazon Pay, Paytm, Navi, super.money; Android also "Another UPI app").
  `APPS_FIRST`, `APPS_MORE`, `appsHtml` in `MemberPayUI.html`; `APPS_SOON` is gone. The link is the same as before (QR's request, `mode=04`); it takes UPI ID and MCC from Settings, so a new MCC reaches QR and buttons
  together. Default MCC stays 5021. Not known: which QR the owner paid (portal's or `upi-test/` with 6012), and whether the bank now takes payments opened by a button. Settings `PAYMENT_UPI_APP_LINKS` = NO takes the buttons off.
- 31-12-2026 (owner: "if the payment receipt already uploaded with different date also was not allowed, did it fix?"; "if anybody uploaded the same it is also be accepted but with star mark that will be confirmed after reconciliation"; app buttons:
  "If the same is paid after saving the image will accept but when directly tried it is failed"; version 2.48.0, both apps): **a payment sent again is accepted with a star ★** (`epfPayCopies_`, `epfPayStar_` in `MemberPay.js`).
  - **Nothing is refused as a duplicate any more**, on any upload screen (login, without login, email link, processing fee link, Smart Loan, older form). Same receipt, same bank reference, or same amount and day without the tick → saved with "★ SENT AGAIN: looks like PI-…" in the
    Member Note, state `STAR` (`epfPvState_`): not counted a second time, never accepted by itself. The tick "separate payment" is optional and only takes the star off when receipt and reference differ. **Never bring a refusal back here.**
  - An earlier payment that was rejected, voided or not received in the bank (`epfPayCounts_`) is no reason for a star: before, it blocked the corrected one.
  - **Settled by the bank statement** (`epfSfSweep_`): one bank line → the copy closes as the same payment (no "not received" message); a line of its own → recorded like any payment.
  - **UPI app buttons are off again** (replaces 2.47.0): the saved QR is paid, payments opened by a button are refused, now also on the last day of the year. Settings `PAYMENT_UPI_APP_LINKS` = YES brings them back when the bank has allowed them (Google Pay, CRED, list of others). QR and link unchanged.
  - **WhatsApp message for everybody** (top of Private Links to Members, `epfMlPayMessage_`): link `/exec?pay=1` opens Pay without login (mobile number, then pay by QR or upload the receipt); Open in WhatsApp or Copy; nothing goes by itself, the link holds nothing private.
  Dry run `epfDryRunSentAgain` (13 checks; all 2,504 pass in both apps); upload with a star, the link and the message pressed through in a browser with made-up data. Not yet tested in Apps Script.
- 02-01-2027 (owner, on 2.48.0: a receipt with a different date still "not fixed properly"; version 2.49.0, both apps): **the refusal that was left**. Proven with made-up data: while an earlier payment was still waiting, a second loan
  payment of another date was refused ("Select the oldest unpaid EMI months"), because its month was chosen counting the waiting payment but checked against the books alone. Now the portal's own month is taken (`planned`), and when the
  office accepts in another order the months are worked out again (`epfPayFitMonths_`).
  - **A paid payment is never sent away for its purpose**: fee period over, fee already received or being checked → saved with "OFFICE CHECK: … not placed by itself: <reason>" (`epfPaySubmit_`; only Smart Loan keeps its own rule, `keepPurpose`). Still refused, as the owner decided:
    not to the Society, failed or pending, another amount than chosen.
  - A receipt date without a year ("31 Dec") = the latest such day. Without login: 20 receipts an hour for one number (was 6).
  - **WhatsApp message**: link, the Society's UPI ID from Settings (and `PAYMENT_UPI_NUMBER` when the bank gave a UPI number), receipt through the same link. "Number for payment" is read as the UPI ID; told to the owner.
  180 made-up combinations (purpose, date, same / other member, with / without login) go through. Checks in `epfDryRunSentAgain`. Not yet tested in Apps Script.
- `clasp` is not set up in cloud sessions (no login, no `.clasp.json`): the
  owner runs `update-portal.ps1` (repo root) on their PC. First clasp push
  done 19-12-2026 (50 files).
- 19-12-2026: admin sign-in lookup (`epfFindAdmin_`) also matches a mobile
  number on its last 10 digits (+91, leading 0, spaces); the "password
  sign-in is unavailable" message now says the email/mobile is not an active
  administrator in Users & Access (that is what it always meant).
- 21-12-2026: **closed members' accounts, administrators only**
  (both apps, `SOCIETY-APP/` and `SOCIETY-LIVE/`, owner's choice). `epfIsClosedMember_` / `epfClmKey_` in
  `MemberAccounts.js`: closed = Member ID `CLM-…`, or Membership Status
  containing closed / withdrawn / resigned / retired / deceased / inactive /
  ceased / terminated / expelled / removed / left (status words are a guess;
  "Not a member" is never closed). `epfMemberIdMatches_` treats CLM-0001,
  CLM0001 and CLM-1 as the same member. Login: closed rows never sign in, and
  a closed row sharing a mobile with a current membership no longer blocks
  that member (`epfLoginOpenRows_` in `Main.js`). Member Portfolio register:
  "Show" list (All / Active / Closed / In Tally not in Members / Not a
  member), Closed tag, closed totals line (`closedTotals`), "Closed" column
  in the CSV; "Not a member" rows get no account numbers. Full portfolio of a
  closed member shows a "Closed member, administrators only" banner. Member
  pickers (Member Portfolio, View Member Portal) mark "(closed)". Help topic
  added. Tested with made-up data in a stub and a browser preview; not yet
  tested in Apps Script.

## Society edition (merged 20-12-2026)

- Owner's request: bring every feature of this portal into the older
  **Society app** (Apps Script project kept with the Society's
  accounts@ Google account, cloned by the owner to
  `%USERPROFILE%\society-app-download`), keeping the Society app's theme,
  option buttons and fonts; no dark/light mode. Same Master Database and
  Tally bridge, so both apps read and write the same records.
- Code: `SOCIETY-LIVE/` (57 files). Look = the Society app's `Styles.html`
  and `Index.html` (one light theme, DM Sans text, Audiowide only for the
  Society name, charcoal / gold / copper, metal "piano" option buttons,
  bottom bar). `<html data-theme="light">` is fixed so the newer screens
  use their light colours. `SocietyExtras.html` (included last) adds: the
  Society logo in a turning gold ring in place of "Loading… / Checking…"
  lines, the "Please wait · …" bar at the bottom while the portal works,
  a **search box for the portal's options** above the option panels, and
  Society colours/fonts for the newer screens (Help box, Cash & Bank, My
  Loan Account, Upload a Payment, Member Accounts). Fonts Poppins / Inter
  in the copied UI files are replaced by DM Sans, black #141012 by #3d3b43.
- 20-12-2026 (owner): **loading** = the Society emblem inside a wheel of
  lights (gold ring, 16 bulbs lighting in turn; `.sx-wheel` in
  `SocietyExtras.html`) on the first page load (`#epfWait` in Index) and in
  place of every "Loading… / Checking…" line; **every option button** has
  the Society emblem as its round gold press button beside its own icon,
  and each option group's arrow is the emblem too. The **User Guide was
  removed** from the Society edition (help = ? Help box + option search):
  no "User_Guide…" label, the logo is not a link, `UserGuide.html` deleted,
  and `?guide=1` in old links simply opens the portal.
- 20-12-2026 (owner, after the first test: "the login page is in the old
  style"): this portal's **login gateway** is now in the Society edition
  too (`SOCIETY-LIVE/GatewayUI.html`, made from `SOCIETY-APP/GatewayUI.html`
  by `gw_society.py`-style edits): name plate, photo banner, "Serve / Secure
  Digitally" lamp sign, welcome lines with Kannada, Log in / App Preview,
  member-or-office question, mobile → method → code/password steps, new
  member welcome, and the short opening scene when an option opens. Society
  colours: page #f6efe2 → #eef0f3, cards in the header gradient (charcoal →
  plum → copper) with gold rim, gold-copper metal buttons, white step
  panels with Caveat headings, DM Sans text; no light/dark button; the
  Society header keeps its own name and logo inside the portal (the
  gateway's header name board, ribbon menus and loading parts are left
  out; loading comes from SocietyExtras). Help button sits at the bottom
  on the login page. Preview with made-up data: no page errors.
- Same day, owner: "Don't change the colour theme of the login, only the
  options and features". So the Society app's **original login page is
  back** (its colours, Member Login / Administrator Login plate, Serve /
  Secure Digitally, Email OTP / Password, Register my email, Accepted new
  member, App Preview). In `SOCIETY-LIVE/GatewayUI.html` the gateway is
  built but not shown (`KEEP_SOCIETY_LOGIN = true`); what stays from it: the
  opening scene when an option opens, the emblem wheel while logging in.
  Added to the Society login (`SocietyExtras.html`): the **mobile check**
  before a code is sent (`epfGatewayCheckMobile`: found → code sent; no
  email → box to send an email address (`intakeSubmitEmailRequest`); not in
  members list / waiting / contact office → a clear message). The **option
  search** now sits in the header under the portal name on every page after
  sign-in (hidden on the login page).
- 20-12-2026 (owner, after testing: "login page not changed the steps"):
  the Society login now goes **in steps** like this portal, inside the
  Society login card and in its colours (`SocietyExtras.html`, "Login in
  steps"; the old one-shot mobile check is replaced): 1 Who is logging in
  (Member / Society office) → 2 mobile number (or office email/mobile) →
  Continue (members checked by `epfGatewayCheckMobile`: no email → send an
  email; not in the list → "Are you an accepted new member?" →
  `epfGatewayStartNewMember` / `epfGatewayVerifyNewMember` → welcome → the
  new member form; waiting → message) → 3 Email OTP / SMS OTP / Password →
  4 code or password with the Society's own buttons. Numbered step dots,
  Back on every step, nameplate still flips Member/Administrator,
  `?recovery=1` and `?newMember=1` still work, logout returns to step 1.
  The card's own method radio boxes are hidden (the step buttons replace
  them). Help topic "How do I log in?" updated. Preview: no page errors.
- 20-12-2026 (owner: "all other functionality and view … with the existing
  colour, font style and theme"): the personal portal's **Home** is now in
  the Society edition (`SOCIETY-LIVE/SocietyHomeUI.html`, included before
  SocietyExtras; code from `SOCIETY-APP/MemberHomeUI.html` and the greeting
  parts of its Scripts): greeting card under the photo banner ("Good
  morning, <name>", **My profile and nominee** opens profile and nominees in
  place), the "n items need your attention · Show me" line (counts the
  Society alert boxes), the member's **Shares / Loans / Repaid** strip and
  share tile (lifeline) and loan tile (repaid bar), **Quick options** (My
  Loan Account, Upload a Payment, Shares Details, Apply for New Loan, Track
  Loan Application, Profile Details) as Society metal buttons with the
  emblem press, and the share lifeline on Shares Details. Shown on the Home
  view only (not when Profile / Loans tabs open a group). Society colours:
  cream card + gold rim, Caveat plum headings, gold-copper buttons, tiles in
  charcoal-plum / copper. Also declares `portalDisplayName` (View Member
  Portal used it undeclared). Preview with made-up figures: no page errors.
- 20-12-2026 (owner: "save draft option into the personal app, error help
  link into the accounts@ app"): **personal portal** drafts now cover every
  form on a page, not only `portal-action-form` (`epfDraftEveryForm_` in
  `SOCIETY-APP/FormDraftsUI.html`: same owner key, key
  `<owner>:<page action>:<form id>`, cleared when the form shows a success
  message), and every form has a **Save draft** button with the time saved.
  The Society edition got the same button on the forms its own draft keeper
  watches (`savePortalFormDraft_`). The "? What to do" link under red
  errors already worked in the Society edition (HelpAssistantUI); it now
  uses the Society gradient. Help topic "save a form and finish it later"
  added in both. Preview with a made-up form: no page errors.
- 20-12-2026 (owner's screenshot: "compare both login pages, the things
  should be the same, only theme, fonts and colours stay"): the Society
  login now opens on the **same first page as the personal portal**, in the
  Society card and colours: photo banner "Together We Grow, Together We
  Progress" (the portal's own wallpaper, owner asked to keep it), the
  Society "Serve Digitally, Secure Digitally" sign, "Save Time-ly, Share
  Time-ly", "Hearty welcome to the Society Application Portal" + Kannada,
  **ಲಾಗಿನ್ | Log in** (emblem press) and **ಆ್ಯಪ್ ಮುನ್ನೋಟ | App Preview**
  (fingerprint press) in gold-copper. Log in → "Do you want to login as a
  member?" Yes / No → Administrator / Recovery Officer → the steps. The
  Member Login nameplate, register / accepted-member links and the outer
  App Preview button are hidden on the first page; the register link shows
  on "We could not find this number". Logout returns to the first page.
  Same day (owner: "should be shown full on the screen"): the first page fits
  one screen without scrolling (checked 360x640, 390x664, 412x760, 931x760,
  1366x640): banner height by screen height, tighter spacing on short
  screens, and the page no longer jumps past the Society header on opening.
  Same day (owner's screenshot and requests): (1) the member's pending-
  actions boxes on Home stay **folded until "Show me"** (button then reads
  "Hide"; `sxFoldable_` / `.sx-folded` in SocietyHomeUI; administrators
  unchanged); (2) login first page: **Kannada welcome large above Log in,
  English "Hearty welcome…" large below it**, the page fills the screen
  under the header (`--sx-head`), still no scrolling at 360x640–1366x640;
  the Help button sits in the header's corner on the login page (round "?"
  on phones) so it never covers App Preview; (3) **loading**: owner chose
  the shining ring around the logo without the dotted lights, so `.sx-wheel`
  is now a glowing gold arc turning round the emblem (plus a counter-turning
  highlight and a pulsing halo, no bulbs), and the big wheel shows in the
  **middle of the screen whenever anything loads** (`#sxVeil`, after 0.2 s,
  at least 0.5 s, never blocks clicks, gone after 25 s at most).
- 20-12-2026 (owner: "Create App icon for mobile and pc"): **Society app
  icon** in `society/` (GitHub Pages): the Society logo files **unchanged**
  (copies of `/icons`; `favicon.ico` and Windows `epf-society-pc.ico` only
  pack the same logo). Owner: **do not edit the logo or the loading
  symbol**. The
  Society app's first page has **Get the app · phone / PC** (under App
  Preview; `getApp()` in SocietyExtras) opening `society/?app=<own /exec>`
  (`ScriptApp.getService().getUrl()` → `appInstallJson` in `doGet`,
  `window.EPF_APP_INSTALL` in Index). The page keeps the address in
  localStorage (only `script.google.com/…/exec` accepted), offers Install
  (Chrome/Edge, Android and PC, `display: standalone`) and steps for
  iPhone; opened from the icon (`?launch=1` or app window) it goes straight
  to the app. No Society address is in the repo. Tab icon of the Society app
  = `APP_TAB_ICON_URL` (Config). Help topic added. The personal portal's
  launcher (repo root) is unchanged. First page still fits one screen.
  Same day (owner liked the personal portal's loading symbol): the Society
  `.sx-wheel` is now exactly that symbol (ring = GatewayUI
  `p.gw-loading::before`, logo circle = ModernTheme `p.gw-loading::after`,
  scaled by `--sz`); the shining arc / halo version is gone.
  Same day (owner: with the earlier icon the address bar and bottom bar
  stayed; show the app full screen): both launchers (`/index.html` personal,
  `society/index.html` Society) now, when opened from the installed icon
  (display-mode standalone/fullscreen, or iPhone home screen), show the
  portal in a full-screen frame inside the launcher page (`epfRunAsApp`)
  instead of going on to script.google.com, so no browser bars show;
  manifests `display: standalone` + `display_override: [fullscreen,
  standalone]`; iPhone `apple-mobile-web-app-capable`. In a normal browser
  tab `?launch=1` still goes straight to the portal. Both `doGet`s set
  `XFrameOptionsMode.ALLOWALL` (needed for the frame; it also lets other
  sites frame the portal). Links with `target="_top"` (e.g. Register my
  email) leave the frame and open the portal page itself. Members must
  remove the old icon and add it again once.
  Same day (owner): the **app name is ಸಹಕಾರಿ (Sahakari)**: `short_name`
  and the start of `name` in all three manifests, the page title, the
  iPhone home-screen title and the frame title of both launchers.
  Same day (owner opened `society/` directly and saw only the steps): when
  the page has no app address yet it now offers **Step 1 – paste the
  Society app link** (`/exec`, checked by `okUrl`, kept on the device) as
  well as the Get the app route; then a "Ready" note and the Install
  button / steps.
  Fix (owner: the installed app only showed the install page): the link
  check refused the Google Workspace form `script.google.com/a/macros/<domain>/s/<id>/exec`
  (the Society app is on Workspace), so no link was saved and the app had
  nowhere to go. Both forms are accepted now; a "Change the Society app
  link saved on this device" link clears a wrong one.
  Then (owner: the app asked for a Google sign-in): the Workspace form asks
  visitors to sign in, so the launcher (`plainUrl`) and the Society `doGet`
  turn it into `script.google.com/macros/s/<id>/exec`. The deployment's
  "Who has access" must be **Anyone** (not "Anyone with Google account" or
  "Anyone within the domain"), or Google asks every visitor to sign in.
- Kept from the **Society app** where both had the same feature (owner's
  decision): loan application form (`LoanApplicationUI.html`,
  `initializeLoanApplicationV95_`, relaxation choices, share-contribution
  notice, loan fund pictures `LoanFundVisualAssets.js`), completing an
  incomplete application (`epfMemberCompleteIncompleteLoanApplication`),
  previous-month salary slip rule (`epfNormalizeLoanSalaryMonth_`), its
  own unfinished-form drafts (`*PortalFormDraft*` in Scripts), nominee and
  member-details review (`MemberDetailsReview.js`, nominee functions in
  `Main.js` / `PortalIntegration.js`), "Remove this notice" for rejected
  payments (`member-payment-correction-close`, column Member Correction
  Closure Status = CLOSED_CORRECTED_SEPARATELY), its pending-actions list
  (`LegacyLoanUI.html`) and its menus / home page / navigation.
- Added from this portal: every server file and feature (Cash & Bank,
  suggestions, Quick entry, share fee due, Tally Download, Mismatch Review,
  Member Portfolio, View Member Portal, Member Accounts SPAN/PLAN/FIXD/FLAN,
  penalty move, extra interest, duplicate checks, Help box with error
  answers, email sender, speed work) plus member options **My Loan
  Account** (My Loans) and **Upload a Payment** (Payment Intimations).
  Not brought: header tabs, member home tiles / greeting (`MemberHomeUI`),
  `ModernTheme` and `FormDraftsUI` (the Society app has its own drafts).
- Both closure columns are read everywhere (Member Notice Status =
  CLOSED_BY_MEMBER from this portal, Member Correction Closure Status from
  the Society app): member payment list, loan reminders, Mismatch Review.
- Checked 20-12-2026 with made-up data in a browser preview: all 41
  administrator and 27 member options open with no page error; every
  server function of both apps is present; no function defined twice.
  Not yet tested in Apps Script.
- 20-12-2026 (owner: "tabular view for viewing cases, the complete form
  only for action-pending cases to verify or process"): in **both apps**,
  every administrator list drawn by `renderPortalData` (Scripts.html) now
  splits its cases (`epfTabulateViewOnlyRows_`): a case whose card has a
  button, box, choice or "Needs Society review" flag stays as the complete
  form under "Waiting for your action – verify / process (n)"; the other
  cases go into one table "Cases for viewing (n)" (Case + every field as
  columns, a search box) with **View / Hide** opening the full card in
  place. Only when a list has 2+ cases and at least one view-only case;
  member screens unchanged. Styles: end of `SocietyExtras.html` (LIVE) and
  `ModernTheme.html` (APP). Preview with made-up rows: no page errors.
- 22-12-2026 (owner: accounts@ app not in the phone's size; zooming in or
  out refreshed the app; no theme, colour or font change):
  `SOCIETY-LIVE/MobileFitUI.html` (included last, Society app only). Found:
  six payment forms, the admin Tally history and Mismatch Review were wider
  than the phone and cut off (one form column needs `minmax(0,1fr)`), and the
  first page no longer fitted one screen. Pinch now changes the content's size
  inside the app (`--epf-zoom` 0.8–2, "Normal size" button); the phone's own
  zoom and pull-down-to-reload are off there and in `society/index.html`
  (`maximum-scale=1`, `touch-action`, `overscroll-behavior`), because the
  whole-page zoom is the likely cause of the reload on iPhone (not proven: no
  iPhone here). After a reload a signed-in member returns to the open page
  (sessionStorage `epfMemberOpenPage`). Checked at 320–412 px with made-up
  data in Chromium, all member and administrator options; not yet on a real
  phone or in Apps Script.
  23-12-2026 (owner: yes, personal portal too, looks unchanged):
  `SOCIETY-APP/MobileFitUI.html` (included last) has the width rules only, no
  zoom. Really cut off there: Mismatch Review's table and the file box on
  Tally Ledger & Voucher History; other wide tables already scroll sideways
  in their own box. Checked at 360 and 390 px in Light, Dark and Crystal.
- **Changes from now on:** a change made in `SOCIETY-APP/` must also be
  made in `SOCIETY-LIVE/` (same file, unless it is one of the Society
  versions listed above) until the owner decides which copy to keep.
- **Copies check** (21-12-2026): `python3 tools/check-app-copies.py` compares
  the two folders function by function (and Help topic by topic), ignoring
  line endings and the Society font/ink swaps. Differences on purpose and
  known drift still to fix are listed with the reason in
  `tools/app-copies-allowed.json`; anything else is NEW DRIFT (exit 1).
  Run it before every commit that touches `SOCIETY-APP/` or `SOCIETY-LIVE/`;
  `--show <file> <function>` prints the lines. First run: 43 of 56 shared
  files identical, 14 known drift items (e.g. Payment Verification member
  note only in APP; second closure column read only in LIVE).
  **Decision 21-12-2026 (owner left it to Claude): keep BOTH copies.** The
  owner is still developing the personal portal's own looks (Light / Dark /
  Crystal restored the same day, "Society app not to be touched" for them),
  so neither copy is retired; features go into both, looks stay separate,
  and the check guards it. Same day 7 drift items were synced: Payment
  Verification member note, intake-queue button style, mapping-alert reset
  and two comments into LIVE; second closure column (loan reminders,
  Mismatch Review) and "…At" date columns in loan applications into APP.
  Left: page-address parameters (test email links in both apps first),
  wizard `show` in APP, and Shares Details layout (looks).
- Update: `update-society-app.ps1` (backup with clasp pull into
  `%USERPROFILE%\society-app-backup-<date>`, clasp push of SOCIETY-LIVE,
  a separate TEST deployment; the members' live deployment is changed only
  by hand). The script ID is read from the owner's clone folder or asked
  once and kept in `%USERPROFILE%\society.clasp.json` (not in GitHub).
  20-12-2026 first run: backup and clasp push worked (from the owner's
  personal clasp login, which is an editor of the Society project); making
  the deployment was refused ("Only users in the same domain as the script
  owner may deploy this script": accounts@ is Google Workspace). So the
  TEST and live deployments are made in the browser signed in as accounts@
  (Deploy > New deployment > Web app, Execute as Me, Anyone); the script now
  says so instead of failing.
  After the first push, run `epfCheckSpreadsheetAccess` and
  `epfCheckEmailSender` once in the Society app's editor.

## Dry-run tests (added 21-12-2026)

- Purpose: test the features marked "Not yet tested in Apps Script" without
  writing anything. `SOCIETY-APP/DryRun.js` (same file in `SOCIETY-LIVE/`):
  while `EPF_DRY_RUN_` is set, every spreadsheet opened through
  `epfOpenById_` / `epfCreateSpreadsheet_` (all `SpreadsheetApp.openById` /
  `.create` calls were switched to these) is an in-memory copy (real file read
  once per sheet; writes go to the copy; diff reported per step). Emails stop
  in `epfSendSocietyEmail_`; Google Docs / Drive folders / Drive conversions
  stop in `epfDocumentCreate_`, `epfDriveCreateFolder_`,
  `epfDriveFoldersByName_`, `epfDriveFilesCreate_` (all `DocumentApp.create`,
  `DriveApp.createFolder`, `DriveApp.getFoldersByName`, `Drive.Files.create`
  calls go through them). Outside a dry run they behave exactly as before.
  **New code must use these helpers, not the Google services directly.**
- Made-up mode (default): Master Database and bank archive keep only their
  header rows (Society Settings, Users & Access, Tally Export Ledger Map in
  full); the Tally bridge is read in full. `…WithRealRows` copies every row.
  A made-up admin `DRYRUN-ADMIN` gets a 15-minute session in the script cache.
- `SOCIETY-APP/DryRunTests.js`: 11 scenarios (`EPF_DRY_SCENARIOS_`), each in a
  fresh copy: Cash & Bank Quick entry, link + difference, repeat upload,
  not-in-bank remove, share fee due, portal loan EMI / date order / same
  reference, Tally Download + mark, PLAN top-up, penalty move, duplicate
  receipt removal, read-only screens. Editor: `epfDryRunAll`,
  `epfDryRunAllWithRealRows`, one function per scenario, `epfDryRunTallyXml`
  (prints the made-up Tally XML for a TEST company import). Made-up IDs
  `CS9000000001`–`03`, names "DRYRUN … MADEUP".
- Local runner: `TZ=Asia/Kolkata node tests/dryrun-local/harness.js
  [function…] [--app=SOCIETY-LIVE]` loads every `.js` of the app into one
  Node scope with stand-ins for the Google services; all 142 checks passed
  for both editions on 21-12-2026 (237 after the audit scenario was added; 429 on 22-12-2026). **When a feature changes, add or update
  its scenario and run the local runner.** Not yet run by the owner in Apps
  Script.
- Found and fixed by it: payment dates (`epfSubmitPaymentIntimation_`) and
  loan payout dates (`epfDisburseLoan`) typed as yyyy-mm-dd were saved as
  05:30 on that day (`new Date('yyyy-MM-dd')` is midnight UTC); now
  `epfParseLoanDate_` (the day itself). Same pattern left in
  `GovernanceFinanceIntegration.js`.

## Known data problems to fix

- Old data was imported only up to **30-09-2026**; the bank closing balance at
  that date is final and must not change.
- From **01-10-2026**: bank statement lines should be matched to accounts
  automatically, with receipts suggested from Tally history for review.
- Some transactions were recorded more than once during mapping: find
  duplicates, show them for approval, then remove.
- Payment intimations arrived during the gap and must be matched, not
  double-counted.
- Multiple loans were disbursed to some members: keep them in the one PLAN
  account, each loan identified by its `LA-...` ID.

## Open items

- **`SOCIETY-APP/` is the current portal code** (confirmed by the owner,
  19 Dec 2026). The older SOCIETYSOFT.zip copies, including `NewUnifiedPortal`
  v79, are not to be used.
- 19-12-2026: a mapping review workbook (Member Mapping, Unmapped Tally
  Ledgers, Society Ledgers, Duplicate Checks, Import Batches) was prepared
  from the Tally bridge and Master Database files and given to the owner.
  The data files stay out of GitHub.
- 19-12-2026: owner approved the fixes. A Master Database corrections list
  (portal void of duplicate PI-20261217-D676102A, 6 cell edits, 3 new rows,
  18 repeated import batches to clear) was given to the owner to apply.
  Closed-member rows, FIXD column and "Not a member" status wait for the
  portal code update.
- Optional: a GitHub Action that runs `clasp push` on every push to `main`.
