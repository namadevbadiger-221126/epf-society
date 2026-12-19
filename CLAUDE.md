# EPF Society portal: project brief

The Society: **THE EPF EMPLOYEES' CO-OPERATIVE CREDIT SOCIETY LIMITED (R)**,
Navanagar, Hubballi – 580025.

The owner works on this project from more than one device, only in Claude Code
cloud sessions. This file is how each new session knows the project without
being told again. Keep it up to date: when a decision is made or a task is
finished, update the relevant section in the same commit.

## Working rules (every session, every device)

- **At the start:** `git pull` so you have the latest version from GitHub.
- **After every edit or finished task:** commit with a clear message and push
  to the `main` branch. Do not leave changes only in the session.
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
| `SOCIETY-APP/` | Google Apps Script portal code (V8, timezone Asia/Kolkata). |
| `SOCIETY-APP/Config.js` | App settings, sheet names, Tally bridge spreadsheet ID. |
| `SOCIETY-APP/launcher/` | Source copy of the launcher, with `HOW-TO-PUBLISH.md`. |
| `SOCIETY-APP/Sample-Accounts-Book.xlsx` | Design of the new accounts book (made-up data). |
| `SOCIETY-APP/SOCIETYSOFT-findings.md` | Notes on the older SOCIETYSOFT.zip workspace and all portal features. |
| `SOCIETY-APP/backup-v12-before-merge/` | Old copy of the code; Git history makes it unnecessary. |

Live portal (Apps Script deployment "Renewed"), opened by the launcher:
`https://script.google.com/macros/s/AKfycbxy7fZAskM0aEsoZaHgDebpsnuQpCDqtBoUcctnnJfEwbK7271zi7X4ULlj2i9CuUa46g/exec`

Code in GitHub does not change the live portal by itself: it must be sent to
Apps Script (by hand, with `clasp push`, or a future GitHub Action).

## Style decisions

- Society name: **Algerian** font, **not bold**.
- Tagline "Save Time-ly, Share Time-ly" / "Serve Digitally": same Algerian
  style, not bold.
- Other shared screens use the **User Guide** style.
- Text alignment: short lines centred; paragraphs justified.
- Kannada labels sit alongside English where the portal already has them.

## Accounting design (agreed)

- Records start **01-04-2020**; one continuous book, no separate history area.
- Use Tally's **account groups and voucher types** as they are.
- Member ledgers carry aliases:
  - **SPAN-<id>**: share account (Capital Account)
  - **PLAN-<id>**: loan account (Loans & Advances, asset); a member with
    several loans gets one PLAN ledger per loan
  - **FIXD-<id>**: fixed deposit (Loans, liability)
- Share fees, loan processing fees and membership fees go to **income
  ledgers**, not to member ledgers.
- Closed, inactive and society-only Tally ledgers are kept apart from member
  accounts.
- Outputs for audit: Day Book, Trial Balance, Receipts & Payments, Income &
  Expenditure, Balance Sheet, member account statements, and a **Tally
  upload** sheet so entries can be imported back into Tally.

## Known data problems to fix

- Old data was imported only up to **30-09-2026**; the bank closing balance at
  that date is final and must not change.
- From **01-10-2026**: bank statement lines should be matched to accounts
  automatically, with receipts suggested from Tally history for review.
- Some transactions were recorded more than once during mapping: find
  duplicates, show them for approval, then remove.
- Payment intimations arrived during the gap and must be matched, not
  double-counted.
- Multiple loans were disbursed to some members: one PLAN ledger per loan.

## Open items

- `SOCIETYSOFT-findings.md` says the zip held a newer copy of this same app
  (`NewUnifiedPortal` v79 / `_NewUnifiedPortal_SyncStage`, 18 Dec 2026) that
  is further along than `SOCIETY-APP/`. Confirm with the owner which copy is
  current before large changes.
- The owner will upload the real Excel/Tally data (in chat, not to GitHub) to
  build the accounts book.
- Optional: a GitHub Action that runs `clasp push` on every push to `main`.
