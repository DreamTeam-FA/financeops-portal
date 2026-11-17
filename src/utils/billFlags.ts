import type { APBill, BillFlag } from "../types";

/** Reasons offered in the flag form. "Other" asks for a typed reason. */
export const FLAG_REASONS = ["Wrong amount", "Duplicate", "Missing bill copy", "Needs approval", "Dispute", "Other"];

type KeyBill = Pick<APBill, "entity" | "vendor" | "invoiceNo" | "amount" | "originalAmount" | "dueDate">;
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

/**
 * Full identity of ONE bill, independent of its sheet row (rows shift): entity + vendor + invoice # + amount + due
 * date. Stored on the flag when it is created.
 */
export function billFlagKey(b: KeyBill): string {
  const amt = Number(b.originalAmount ?? b.amount ?? 0).toFixed(2);
  return [b.entity, b.vendor, b.invoiceNo || "", amt, b.dueDate || ""].map(norm).join("|");
}

/** Identity without the amount: entity + vendor + invoice # + due date. */
export const billBaseKey = (b: Pick<APBill, "entity" | "vendor" | "invoiceNo" | "dueDate">): string =>
  [b.entity, b.vendor, b.invoiceNo || "", b.dueDate || ""].map(norm).join("|");
const flagBaseKey = (f: BillFlag): string => billBaseKey({ entity: f.entity as any, vendor: f.vendor, invoiceNo: f.invoiceNo, dueDate: f.dueDate });

/** How many bills share each base key (so a flag can follow its bill when only the amount changes). */
export function baseKeyCounts(bills: APBill[]): Map<string, number> {
  const m = new Map<string, number>();
  bills.forEach(b => { const k = billBaseKey(b); m.set(k, (m.get(k) || 0) + 1); });
  return m;
}

/**
 * The flag that belongs to this bill (open wins over resolved, then newest). Matching ignores the amount when no other
 * bill shares the same entity + vendor + invoice # + due date — an amount edit or a partial payment (which lowers the
 * amount) must not detach the flag. When bills do share them (two identical-looking bills), the amount must match.
 */
export function matchBillFlag(flags: BillFlag[], b: APBill, counts: Map<string, number>): BillFlag | undefined {
  const base = billBaseKey(b);
  let cands = flags.filter(f => f.status !== "removed" && flagBaseKey(f) === base);
  if (cands.length === 0) return undefined;
  if ((counts.get(base) || 1) > 1) {
    const amts = [b.originalAmount, b.amount].filter(x => x != null).map(x => Number(x).toFixed(2));
    cands = cands.filter(f => amts.includes(Number(f.amount).toFixed(2)));
  }
  const newestFirst = [...cands].sort((a, c) => c.flaggedAt.localeCompare(a.flaggedAt));
  return newestFirst.find(f => f.status === "open") || newestFirst[0];
}
