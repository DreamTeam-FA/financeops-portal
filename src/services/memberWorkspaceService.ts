/**
 * memberWorkspaceService.ts
 *
 * Saves the links / folders / notes people add in a MEMBER WORKSPACE (sidebar: Norlan, Micah, Monica, …).
 * They used to live only in the browser (localStorage) plus a stripped-down row in the "Meeting Notes" tab that
 * had no place for the URL, the folder or whose workspace it was — so a hard refresh (which re-reads the sheet)
 * dropped them. They now get their own tab, "Member Workspace", in the shared FinanceOps settings sheet, so they
 * survive refreshes, deploys and other browsers.
 *
 * Tab columns (A–N):
 *   id | memberId | itemType | title | url | content | category | folderId | entity | status | createdAt | deleted | updatedAt | sortOrder
 * sortOrder is the personal drag order (blank = never dragged: folders/links sort A-Z, notes newest first).
 *
 * Deleting an item sets `deleted` = TRUE (the row stays) so an item that came from the built-in Norlan seed can be
 * remembered as removed and never comes back.
 */

import type { DashboardNote } from "../types";
import { SHARED_LOGS_SHEET_ID } from "./logsSheetService";

const TAB = "Member Workspace";
const HEADER = ["id", "memberId", "itemType", "title", "url", "content", "category", "folderId", "entity", "status", "createdAt", "deleted", "updatedAt", "sortOrder"];

const api = (token: string, path: string, opts?: RequestInit) =>
  fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHARED_LOGS_SHEET_ID}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(opts?.headers || {}) },
  });

let ensured = false;

/** Create the tab (with its header row) the first time it is needed. */
export async function ensureMemberTab(token: string): Promise<void> {
  if (ensured) return;
  const meta = await api(token, `?fields=sheets.properties.title`).then(r => r.json());
  const titles: string[] = (meta.sheets || []).map((s: any) => s.properties?.title || "");
  if (!titles.includes(TAB)) {
    await api(token, `:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: TAB, gridProperties: { rowCount: 500, columnCount: HEADER.length } } } }] }),
    });
    await api(token, `/values/${encodeURIComponent(`'${TAB}'!A1:N1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [HEADER] }) });
  } else {
    // The tab first shipped with 13 columns (A:M); add the "sortOrder" header (N) once.
    const h = await api(token, `/values/${encodeURIComponent(`'${TAB}'!N1`)}`).then(r => r.json()).catch(() => ({}));
    if (!(h.values && h.values[0] && h.values[0][0])) {
      await api(token, `/values/${encodeURIComponent(`'${TAB}'!N1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [["sortOrder"]] }) });
    }
  }
  ensured = true;
}

const toRow = (n: DashboardNote, deleted: boolean): any[] => [
  n.id, n.memberId || "", n.itemType || "note", n.title || "", n.url || "", n.content || "", n.category || "",
  n.folderId || "", n.entity || "", n.status || "open", n.createdAt || "", deleted ? "TRUE" : "", new Date().toISOString(),
  typeof n.sortOrder === "number" ? n.sortOrder : "",
];

/** Every saved member item, plus the ids that were deleted (so the built-in seed does not bring them back). */
export async function readMemberItems(token: string): Promise<{ items: DashboardNote[]; deletedIds: string[] }> {
  await ensureMemberTab(token);
  const res = await api(token, `/values/${encodeURIComponent(`'${TAB}'!A:N`)}`).then(r => r.json());
  const rows: string[][] = res.values || [];
  const latest = new Map<string, string[]>(); // a later row for the same id wins
  rows.slice(1).forEach(r => { if (r && r[0]) latest.set(String(r[0]), r); });
  const items: DashboardNote[] = [];
  const deletedIds: string[] = [];
  latest.forEach((r, id) => {
    if (String(r[11] || "").toUpperCase() === "TRUE") { deletedIds.push(id); return; }
    const type = (r[2] === "link" || r[2] === "folder") ? r[2] : "note";
    items.push({
      id, memberId: r[1] || undefined, itemType: type as any, title: r[3] || "", url: r[4] || undefined, content: r[5] || "",
      category: r[6] || "General", folderId: r[7] || undefined, entity: (r[8] || "TI") as any,
      status: r[9] === "done" ? "done" : "open", createdAt: r[10] || new Date().toISOString().split("T")[0],
      sortOrder: r[13] !== undefined && r[13] !== "" && !isNaN(Number(r[13])) ? Number(r[13]) : undefined,
    } as DashboardNote);
  });
  return { items, deletedIds };
}

/** Insert or update one item (matched by id). Throws on failure so the caller can warn the user. */
export async function saveMemberItem(token: string, note: DashboardNote, deleted = false): Promise<void> {
  await ensureMemberTab(token);
  const ids = await api(token, `/values/${encodeURIComponent(`'${TAB}'!A:A`)}`).then(r => r.json());
  const col: string[][] = ids.values || [];
  let row = -1;
  col.forEach((r, i) => { if (i > 0 && r[0] === note.id) row = i + 1; }); // last match wins
  // New item: explicit row after the last used one in column A (never the Sheets `:append` call, which can start
  // the row in the wrong column when the tab has a blank row).
  if (row < 0) row = col.length + 1;
  const resp = await api(token, `/values/${encodeURIComponent(`'${TAB}'!A${row}:N${row}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [toRow(note, deleted)] }) });
  if (!resp.ok) throw new Error(`Member workspace save failed (HTTP ${resp.status})`);
}

/** Save several items in one call (used when a drag changes the order of a whole list). */
export async function saveMemberItems(token: string, notes: DashboardNote[]): Promise<void> {
  if (!notes.length) return;
  await ensureMemberTab(token);
  const ids = await api(token, `/values/${encodeURIComponent(`'${TAB}'!A:A`)}`).then(r => r.json());
  const col: string[][] = ids.values || [];
  let next = col.length + 1;
  const data = notes.map(n => {
    let row = -1;
    col.forEach((r, i) => { if (i > 0 && r[0] === n.id) row = i + 1; });
    if (row < 0) row = next++;
    return { range: `'${TAB}'!A${row}:N${row}`, values: [toRow(n, false)] };
  });
  const resp = await api(token, `/values:batchUpdate`, { method: "POST", body: JSON.stringify({ valueInputOption: "RAW", data }) });
  if (!resp.ok) throw new Error(`Member workspace order save failed (HTTP ${resp.status})`);
}
