import type { APBill, BillFlag } from "../types";

/** Reasons offered in the flag form. "Other" asks for a typed reason. */
export const FLAG_REASONS = ["Wrong amount", "Duplicate", "Missing bill copy", "Needs approval", "Dispute", "Other"];

/**
 * Stable identity of ONE bill, independent of its sheet row (rows shift). Entity + vendor + invoice # + amount + due
 * date. Uses originalAmount when set so a partial payment does not detach the flag. Editing a bill's amount, vendor
 * or due date does detach its flag.
 */
export function billFlagKey(b: Pick<APBill, "entity" | "vendor" | "invoiceNo" | "amount" | "originalAmount" | "dueDate">): string {
  const amt = Number(b.originalAmount ?? b.amount ?? 0).toFixed(2);
  return [b.entity, b.vendor, b.invoiceNo || "", amt, b.dueDate || ""].map(s => String(s).trim().toLowerCase()).join("|");
}

/** The newest flag for a bill (open wins over resolved). */
export function flagForBill(flags: BillFlag[], b: APBill): BillFlag | undefined {
  const key = billFlagKey(b);
  const mine = flags.filter(f => f.billKey === key);
  return mine.find(f => f.status === "open") || mine.sort((a, c) => c.flaggedAt.localeCompare(a.flaggedAt))[0];
}
