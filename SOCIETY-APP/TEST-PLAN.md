# Test plan for the features not yet tested in Apps Script

Written 21-12-2026. Every name, Member ID and amount in this plan is **made up**
(members "DRYRUN ALPHA / BETA / GAMMA MADEUP", Member IDs `CS9000000001` to
`CS9000000003`, which are not real mobile numbers).

There are three parts:

- **A. Dry run in the Apps Script editor** (writes nothing). This is the main test.
- **B. Look-only checks in the live portal** (screens and previews; nothing is saved).
- **C. A real import into Tally**, into a TEST company only.

Do part A first. Send Claude the whole Execution log if any line shows ✗.

---

## A. Dry run in the Apps Script editor

**What it does.** The portal code runs for real, but on a copy of the sheets
kept in memory. The real Master Database, bank statement archive and Tally
bridge are only *read*. Made-up members, loans and bank lines are added to the
copy, the feature is used step by step, and the log says, for each step, which
rows and cells it **would** add or change, which emails it **would** send, and
whether the result is right (✓) or wrong (✗). When the run ends, the copy is
thrown away. No email is sent, no Google Doc or PDF is made, nothing is saved.

**Steps**

1. Update the portal code as usual (PowerShell → `update-portal.ps1`), so the
   new files `DryRun.js` and `DryRunTests.js` are in the project. For the
   Society edition use `update-society-app.ps1`; the function names are the same.
2. Open the Apps Script editor of the portal.
3. At the top, in the function list, choose **`epfDryRunAll`** and press **Run**.
   (The first time Google may ask for permissions it already has; allow them.)
4. Wait until "Execution completed" (about 1–3 minutes).
5. Open the **Execution log**. The end shows a SUMMARY with one line per test.
6. If any line shows ✗, or the run stopped with an error, copy the whole log
   and paste it to Claude.
7. Optional, slower: **`epfDryRunAllWithRealRows`** does the same with the real
   rows copied too, so the made-up records sit among the real ones (closer to
   real use). If it runs out of time, run the tests one by one (list below).

If the log is cut off, run the tests one at a time: choose the function from
the table below instead of `epfDryRunAll`. A single test prints more detail.

| Function to run | Feature tested | What it checks |
|---|---|---|
| `epfDryRunCashBankQuickEntry` | Cash & Bank → PNB Statement → Quick entry, "Record ticked lines" | 4 bank lines in one go: bank interest (ledger), a member's Tally-style loan ₹5,000 + 5 shares ₹525, one ₹1,050 line split between two members (5 shares each), a ₹2,000 stationery payment. Journal balanced; Bank in ₹7,825 / out ₹2,000; share register and PLAN loan ledger rows; lines marked RECONCILED; log rows; payment-receipt emails listed. Pressing Record again records nothing. Lines that do not add up are refused with the reason. |
| `epfDryRunCashBankLinkDifference` | "Already in the portal – link…" + Difference to record | Bank ₹14,525, portal already has ₹14,000 with the same reference: the link offer shows it; linking without saying what the ₹525 is, is refused; preview writes nothing; link + 5 shares posts only ₹525; the bank line is linked to both entries; the same entry cannot be linked to a second bank line. |
| `epfDryRunCashBankRepeatUpload` | Same bank line uploaded twice | The repeat is listed; the first copy is recorded; recording the second copy is refused ("uploaded twice"); "Set aside the copies" preview writes nothing; a short reason is refused; set aside marks the copy DUPLICATE, keeps the row and posts nothing. |
| `epfDryRunCashBankNotInBank` | "In portal, not in bank" → Remove | A ₹3,000 cash deposit that is not in the statement shows as not in the bank; Remove with a short reason is refused; Remove posts a reversal (Bank Cr, Cash Dr) and marks the original; a second Remove is refused. |
| `epfDryRunShareFeeDue` | Share fee due (shares without the fee) | ₹1,000 as 10 shares without the fee: Share Capital ₹1,000, Share Fee Receivable Dr ₹50, Share Fee Income ₹50; "Share fees due" shows ₹50; ₹60 against the due is refused; ₹50 received clears it without new income. |
| `epfDryRunPortalLoanEmi` | Portal loan EMI from a bank line; leftover as part payment; date order; same reference | ₹6,500 to a ₹3,000-EMI loan: 2 EMIs + ₹500 part payment, verified payments, receipts, Journal, Loans balance reduced, no penalty taken; an older bank line for the same loan is refused with the later entries listed; a second payment on the same day is accepted; payment dates saved as the date only; the same money with the same reference cannot be recorded twice. |
| `epfDryRunTallyDownload` | Tally Download + "Mark as sent to Tally" | Receipt, Payment, Contra and Interest_on_advance vouchers; every voucher balances; each has `REMOTEID EPFPORTAL-<journal>`; a cancelled (reversed) entry is left out; bank ledger "Punjab National Bank A/c"; new member ledgers offered (alias PLAN/SPAN); CSV layout; marking writes one Tally Export Log row per entry and the ledger names on Members; a second download leaves the sent entries out. |
| `epfDryRunPlanTopUp` | New loans join PLAN (`epfDisburseLoan`) | First loan of a member with no PLAN row: the new Loans row is `PLAN-…` (not `LA-…`), PLAN Loan History row, Journal Dr loan / Cr bank. A member whose PLAN row is closed: no second row, the PLAN row takes the new application ID, keeps the old one in Previous Application IDs, opens again at ₹60,000 with Opening Balance Date = payout date. Paying out the same application again is refused. PDFs are listed as "not made" (dry run). |
| `epfDryRunPenaltyMove` | Late penalty → Move to loan EMI | The ₹500 penalty is listed; ₹600 is refused; preview writes nothing; moving ₹300 posts PENALTY_TO_LOAN (Dr Penalty Income, Cr Loans Receivable), adds a ₹300 repayment row and lowers the loan principal; the original receipt is not touched; the remaining ₹200 can be moved; a third move is refused. |
| `epfDryRunDuplicateReceipt` | Payment Verification → Remove this duplicate receipt | Short reason refused; Remove posts RECEIPT_REVERSAL, keeps the receipt as VOIDED, writes "PAYMENT VOIDED" to Payment Reverification Log and puts the linked bank line back to PENDING; a second click says "already removed"; a half-finished earlier attempt is completed without a second reversal; a receipt of a member payment is refused. |
| `epfDryRunSocietyHealth` | Society Wealth Card | Bank, cash, interest (from 01-04-2026) and share figures of the card equal Cash & Bank, Interest on Loans and Member Portfolio; money in the share accounts that is not ₹100 a share is shown apart; reading it changes nothing; refused without an administrator sign-in. |
| `epfDryRunLinkEqualLoans` | Loans counted twice | Only loans with exactly equal amounts are offered; they are linked together with one reason and logged one by one; any difference is left open. |
| `epfDryRunAuditLevels` | Audit Cell: corrections and three levels | A Suspense line is put on the member the bank names; unknown persons and fees; now / after table; confirmed, disputed, final with the member’s code; a final record is opened again by a correction. |
| `epfDryRunReadOnlyScreens` | Screens that only read | Mismatch & Duplicate Review, Member Portfolio register and one member, Member Accounts "Preview from Tally", Share fees due, Late penalty list, the whole Cash & Bank book: each opens without an error and changes no record. |
| `epfDryRunTallyXml` | (for part C) | Same as `epfDryRunTallyDownload`, and prints the made-up Tally XML in the log. |

**Reading a step in the log**

```
  Step 3: Quick entry: "Record ticked lines" for the 4 lines
    Would change:
    "Journal": 8 new row(s)
      + row 2: Journal Entry ID=JRN-… · Account Name=Bank · Debit=1250 …
    "Reconciliation Queue" in <archive>: 21 cell(s) changed
      ~ row 2 (RCN-DRYRUN-1) Status: PENDING → RECONCILED
    EMAIL (not sent) to cs9000000001@example.invalid: EPF Society payment receipt – …
    ✓ all 4 lines recorded, none failed
```

`+` is a row that would be added, `~` a cell that would change (old → new).
"NOTE: … has no column …" means the real sheet lacks a column the made-up
record used; the copy added it. Tell Claude if a NOTE names a column the
portal itself writes.

---

## B. Look-only checks in the live portal

These open screens and previews. **Do not press the final Record / Apply /
Remove / Mark buttons** in this part; that is what part A tests.

1. **Cash & Bank → PNB Statement.** The page opens; open lines are grouped
   (same amount in portal, same reference in portal, suggested, not in portal);
   reconciled lines are folded. A suggested line shows the member box with
   "Now: Shares … · Loan …" and the last 5 receipts.
2. **Cash & Bank → Quick entry.** Each open line has its small editor; a line
   ticks itself only when its parts add up to the bank amount. Untick all and
   close.
3. **Cash & Bank → a money-in line → "Split between members…" → Preview.** The
   preview lists each member's postings. Close without "Record for all".
4. **Cash & Bank → "Already in the portal – link…"** on a line that has a
   candidate: the candidates are listed; untick and close.
5. **Cash & Bank → filter "In portal, not in bank"**: the three groups show
   (probably submitted twice / not found / payments out), entries after the
   last statement date are folded.
6. **Cash & Bank → Balances → "Share fees due from members"** opens.
7. **Payment Verification → Recent member payment records**: rows with the same
   reference are marked ⚠; each row shows one next step.
8. **Payment Verification → "Late penalty taken from payments" → Show…** opens;
   "Move to loan EMI…" shows the preview; close without applying.
9. **Finance and Registers → Mismatch & Duplicate Review** opens.
10. **Finance and Registers → Tally Download**, From 01-10-2026 To today →
    Prepare. The voucher counts and the "new ledgers" list show. Download the
    XML (for part C if wanted). **Do not press "Mark as sent to Tally".**
11. **Member Records → Member Portfolio**: the all-member register loads; open
    one member's full portfolio.
12. **Member Records → View Member Portal**: open one member, press Refresh,
    then Back to administrator.
13. **? Help** (bottom right): type "uploaded twice" and "later loan entry";
    the right answers show.

Write down anything that looks wrong (screen, what you did, what you saw).

---

## C. A real import into Tally (TEST company only)

Never import a test file into the Society's real Tally company.

1. In Tally, make a TEST company: either restore a backup of the Society's
   company into a **different data folder**, or create a new company
   "EPF DRYRUN TEST" with the groups Bank Accounts, Cash-in-Hand,
   Loans & Advances (Asset), Shares Account, Indirect Incomes, Indirect
   Expenses, and the ledgers named in the XML (Punjab National Bank A/c,
   Cash in Hand, Share Fees, Printing and Stationery, Interest on Sb Account,
   2026-27 INTEREST ON ADVANCES) and the voucher type **Interest_on_advance**
   (under Journal).
2. Get a file:
   - made-up: run `epfDryRunTallyXml` in the editor, copy the text between the
     two `-----8<-----` lines (leave out the time stamp at the start of the
     line) into Notepad, save as `dryrun-tally.xml` (Encoding: UTF-8); or
   - real: the XML downloaded in part B, step 10 (only into the restored copy).
3. In the TEST company: **Gateway of Tally → Import → Transactions**, choose
   the file, import.
4. Check in the TEST company:
   - the number of vouchers imported = the counts the portal showed;
   - Day Book for November 2026 shows each voucher with the right date,
     ledgers, amounts and narration ("Portal JRN-…");
   - new member ledgers were created with their alias (PLAN-…, SPAN-…);
   - Punjab National Bank A/c and Cash in Hand move as in the portal's
     Cash & Bank book for the same dates.
5. Import the **same file again**: Tally must not make a second copy of any
   voucher (the REMOTEID keeps them apart). If it does, tell Claude.
6. Tell Claude the result. Only after a clean test import should the real
   download be imported into the real company and "Mark as sent to Tally" be
   pressed.

---

## Found by the dry run (21-12-2026)

- **Fixed:** a payment date or loan payout date typed as yyyy-mm-dd was saved
  as 05:30 on that day (JavaScript reads such a date as midnight UTC). Payment
  intimations (`epfSubmitPaymentIntimation_`, also used by Cash & Bank) and
  loan payouts (`epfDisburseLoan`) now save the day itself. Rows saved before
  keep their 05:30 time; nothing was found that goes wrong because of it.
  The same pattern remains in `GovernanceFinanceIntegration.js` (payment date
  of a finance entry); not changed.
- For an **office receipt**, moving its penalty to the loan does not add the
  penalty back to the loan's "Outstanding Penalty" (the penalty was never in
  the loan record). For a portal loan payment it does. This is as built.
- With the made-up loan (EMIs due from 10-10-2026, nothing paid until
  20-11-2026), the portal assessed ₹5,100 late penalty and kept it pending
  (not taken from the payment), as decided on 20-12-2026.

Not covered by the dry run: anything a member types or uploads (payment
proofs, documents), PDFs and sanction letters, emails as they look when sent,
and the speed of a real save. Those need part B or a real use.
