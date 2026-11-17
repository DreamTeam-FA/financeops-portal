/**
 * billFlagsService.ts
 *
 * Flags + comments on individual payable bills. Portal-only: stored in two tabs of the shared FinanceOps settings
 * sheet, never in the bill tabs (so bill rows are never touched).
 *
 *   "Bill Flags"    id | billKey | entity | vendor | invoiceNo | amount | dueDate | reason | status | flaggedBy | flaggedAt | resolvedBy | resolvedAt | updatedAt
 *   "Bill Comments" id | flagId | author | at | text
 *
 * A flag belongs to ONE bill, matched by billKey (see utils/billFlags.ts). Nothing is deleted: resolving sets
 * status = "resolved" and the thread stays.
 */

import type { BillFlag, BillFlagComment } from "../types";
import { SHARED_LOGS_SHEET_ID } from "./logsSheetService";

const FLAGS_TAB = "Bill Flags";
const COMMENTS_TAB = "Bill Comments";
const FLAGS_HEADER = ["id", "billKey", "entity", "vendor", "invoiceNo", "amount", "dueDate", "reason", "status", "flaggedBy", "flaggedAt", "resolvedBy", "resolvedAt", "updatedAt"];
const COMMENTS_HEADER = ["id", "flagId", "author", "at", "text", "deleted", "editedAt"];

const api = (token: string, path: string, opts?: RequestInit) =>
  fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHARED_LOGS_SHEET_ID}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(opts?.headers || {}) },
  });

let ensured = false;

/** Create both tabs (with header rows) the first time they are needed. */
export async function ensureFlagTabs(token: string): Promise<void> {
  if (ensured) return;
  const meta = await api(token, `?fields=sheets.properties.title`).then(r => r.json());
  const titles: string[] = (meta.sheets || []).map((s: any) => s.properties?.title || "");
  const missing = [
    { title: FLAGS_TAB, header: FLAGS_HEADER, range: "A1:N1" },
    { title: COMMENTS_TAB, header: COMMENTS_HEADER, range: "A1:G1" },
  ].filter(t => !titles.includes(t.title));
  if (missing.length) {
    await api(token, `:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ requests: missing.map(t => ({ addSheet: { properties: { title: t.title, gridProperties: { rowCount: 500, columnCount: t.header.length } } } })) }),
    });
    for (const t of missing) {
      await api(token, `/values/${encodeURIComponent(`'${t.title}'!${t.range}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [t.header] }) });
    }
  }
  // The comments tab first shipped with 5 columns; add the "deleted" and "editedAt" headers (F:G) once.
  if (titles.includes(COMMENTS_TAB)) {
    const h = await api(token, `/values/${encodeURIComponent(`'${COMMENTS_TAB}'!F1:G1`)}`).then(r => r.json()).catch(() => ({}));
    if (!(h.values && h.values[0] && h.values[0][0])) {
      await api(token, `/values/${encodeURIComponent(`'${COMMENTS_TAB}'!F1:G1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [["deleted", "editedAt"]] }) });
    }
  }
  ensured = true;
}

const flagRow = (f: BillFlag): any[] => [
  f.id, f.billKey, f.entity, f.vendor, f.invoiceNo || "", f.amount, f.dueDate || "", f.reason, f.status,
  f.flaggedBy, f.flaggedAt, f.resolvedBy || "", f.resolvedAt || "", new Date().toISOString(),
];

/** Every flag with its comment thread (oldest comment first). */
export async function readBillFlags(token: string): Promise<BillFlag[]> {
  await ensureFlagTabs(token);
  const [fr, cr] = await Promise.all([
    api(token, `/values/${encodeURIComponent(`'${FLAGS_TAB}'!A:N`)}`).then(r => r.json()),
    api(token, `/values/${encodeURIComponent(`'${COMMENTS_TAB}'!A:G`)}`).then(r => r.json()),
  ]);
  const comments = new Map<string, BillFlagComment[]>();
  const seenC = new Set<string>();
  ((cr.values || []) as string[][]).slice(1).forEach(r => {
    if (!r || !r[0] || !r[1] || seenC.has(r[0])) return;
    seenC.add(r[0]);
    if (String(r[5] || "").toUpperCase() === "TRUE") return; // soft-deleted comment
    const list = comments.get(r[1]) || [];
    list.push({ id: r[0], flagId: r[1], author: r[2] || "", at: r[3] || "", text: r[4] || "", editedAt: r[6] || undefined });
    comments.set(r[1], list);
  });
  const latest = new Map<string, string[]>(); // a later row for the same id wins
  ((fr.values || []) as string[][]).slice(1).forEach(r => { if (r && r[0]) latest.set(String(r[0]), r); });
  const out: BillFlag[] = [];
  latest.forEach((r, id) => {
    out.push({
      id, billKey: r[1] || "", entity: r[2] || "", vendor: r[3] || "", invoiceNo: r[4] || "", amount: Number(r[5]) || 0,
      dueDate: r[6] || "", reason: r[7] || "", status: r[8] === "resolved" ? "resolved" : r[8] === "removed" ? "removed" : "open",
      flaggedBy: r[9] || "", flaggedAt: r[10] || "", resolvedBy: r[11] || undefined, resolvedAt: r[12] || undefined,
      comments: (comments.get(id) || []).sort((a, b) => a.at.localeCompare(b.at)),
    });
  });
  return out;
}

/** Insert or update one flag (matched by id). Throws on failure so the caller can warn the user. */
export async function saveBillFlag(token: string, flag: BillFlag): Promise<void> {
  await ensureFlagTabs(token);
  const ids = await api(token, `/values/${encodeURIComponent(`'${FLAGS_TAB}'!A:A`)}`).then(r => r.json());
  const col: string[][] = ids.values || [];
  let row = -1;
  col.forEach((r, i) => { if (i > 0 && r[0] === flag.id) row = i + 1; }); // last match wins
  // New flag: write to an explicit row (first row after the last used one in column A). Never use the Sheets
  // `:append` call here — with a blank row in the tab it guesses the "table" wrongly and starts the row in column N,
  // so the flag was saved but never read back (it vanished on refresh).
  if (row < 0) row = col.length + 1;
  const resp = await api(token, `/values/${encodeURIComponent(`'${FLAGS_TAB}'!A${row}:N${row}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [flagRow(flag)] }) });
  if (!resp.ok) throw new Error(`Bill flag save failed (HTTP ${resp.status})`);
}

/** Add a comment to a flag's thread, or update it in place when its id already exists (edit / soft delete). */
export async function saveBillFlagComment(token: string, c: BillFlagComment, deleted = false): Promise<void> {
  await ensureFlagTabs(token);
  const rowVals = [c.id, c.flagId, c.author, c.at, c.text, deleted ? "TRUE" : "", c.editedAt || ""];
  const ids = await api(token, `/values/${encodeURIComponent(`'${COMMENTS_TAB}'!A:A`)}`).then(r => r.json());
  const col: string[][] = ids.values || [];
  let row = -1;
  col.forEach((r, i) => { if (i > 0 && r[0] === c.id) row = i + 1; });
  if (row < 0) row = col.length + 1; // explicit row, not :append (see saveBillFlag)
  const resp = await api(token, `/values/${encodeURIComponent(`'${COMMENTS_TAB}'!A${row}:G${row}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [rowVals] }) });
  if (!resp.ok) throw new Error(`Bill comment save failed (HTTP ${resp.status})`);
}
