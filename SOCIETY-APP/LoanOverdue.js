/**
 * Overdue EMI of a regular loan (decided 22-12-2026 for the owner, who had
 * not yet answered: "only the shortfall is overdue"). DISPLAY ONLY.
 *
 * Overdue = total EMI due up to the date − total paid towards the loan since
 * the EMI schedule's starting point, never below zero. A part payment, an
 * advance EMI or money beyond whole EMIs counts against it. The late penalty
 * is NOT worked out from this (it keeps its own month-by-month schedule) and
 * nothing is stored, so switching back is only a change here.
 *
 * What a receipt counts for: its total, less any late penalty and legacy
 * interest balance paid in it (those are not part of the EMI schedule).
 */
const EPF_OVERDUE_BY_TOTAL_ = true;

function epfLoanPaidTowardsEmi_(row, total, penalty) {
  const t = total != null ? Number(total) : Number(epfReadCell_(row, 'Total Amount'));
  const p = penalty != null ? Number(penalty) : Math.abs(Number(epfReadCell_(row, 'Penalty Amount')) || 0);
  const legacy = Math.max(0, Number(epfReadCell_(row, 'Legacy Interest Paid')) || 0);
  return Math.max(0, Math.round(((Number(t) || 0) - (Number(p) || 0) - legacy) * 100) / 100);
}

// dueRows: the EMI months due up to the date, oldest first, each with
// `amount` (the EMI). The paid total is used up oldest month first, so what
// is still overdue sits on the latest months. Returns the rows with `paid`
// and `unpaid`, and the overdue total.
function epfOverdueByTotal_(dueRows, paidTotal) {
  let credit = Math.max(0, Number(paidTotal) || 0);
  const rows = (dueRows || []).map(function (r) {
    const amount = Math.max(0, Number(r.amount) || 0);
    const paid = Math.min(amount, credit);
    credit = Math.round((credit - paid) * 100) / 100;
    return Object.assign({}, r, { paid: Math.round(paid * 100) / 100, unpaid: Math.round((amount - paid) * 100) / 100 });
  });
  return { rows: rows, overdue: Math.round(rows.reduce(function (s, r) { return s + r.unpaid; }, 0) * 100) / 100, extra: credit };
}
