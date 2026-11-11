/**
 * billCopyNaming.ts — the ONE place that decides how a bill copy is named and where it is filed in Drive.
 * Used by the server's /api/drive/upload-bill (saving) and by the Bill Copy viewer (downloading), so a saved file
 * and a downloaded file always carry the same name.
 *
 *   File name:  {Entity}_{Vendor}_{InvoiceNo}_{YYYY-MM-DD}.{ext}      (invoice # left out when the bill has none)
 *   Folder:     FinanceOps Portal / {year} / {Entity} / [{TI sub-company}] / {FullMonthName}   (year/month = due date)
 */

const ILLEGAL = /[/\\:*?"<>|]/g;
export const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface BillCopyMeta {
  entity?: string;
  vendor?: string;
  invoiceNo?: string;
  dueDate?: string;      // YYYY-MM-DD (slashes tolerated)
  subCompany?: string;   // TI sub-company (4G, E1, 4YR, …); ignored for every other entity
}

const isoToday = () => new Date().toISOString().split("T")[0];
const cleanDue = (d?: string) => (d ? String(d).trim().replace(/\//g, "-") : "");

/** File extension for a mime type (pdf for PDFs, otherwise the subtype, jpg as the last resort). */
export const extFromMime = (mime?: string): string =>
  mime === "application/pdf" ? "pdf" : ((mime || "").split("/")[1] || "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";

/** Extension of an existing file name (without the dot), or "" when it has none. */
export const extFromFileName = (name?: string): string => (String(name || "").match(/\.([A-Za-z0-9]{2,5})$/) || [])[1]?.toLowerCase() || "";

/** {Entity}_{Vendor}_{InvoiceNo}_{YYYY-MM-DD}.{ext} */
export function billCopyFileName(b: BillCopyMeta, ext: string): string {
  const entity = (b.entity || "Other").replace(ILLEGAL, "-");
  const vendor = (b.vendor || "Unknown").replace(ILLEGAL, "-").trim().replace(/\s+/g, "_");
  const inv = (b.invoiceNo || "").replace(ILLEGAL, "-").trim().replace(/\s+/g, "_");
  const date = cleanDue(b.dueDate) || isoToday();
  return [entity, vendor, inv, date].filter(Boolean).join("_") + "." + (ext || "pdf").replace(/^\./, "");
}

/**
 * Folder path segments under the FinanceOps Portal root. Only TI bills get a sub-company folder (4G, E1, 4YR, …); a
 * "TI" sub-company, and every other entity (Ruby's, MSDx), files straight under the entity folder so the same kind of
 * bill never lands in two different folders depending on which screen saved it.
 */
export function billCopyFolderSegments(b: BillCopyMeta): string[] {
  const entity = (b.entity || "Other").replace(ILLEGAL, "-");
  const m = cleanDue(b.dueDate).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const now = new Date();
  const year = m ? m[1] : String(now.getFullYear());
  const month = FULL_MONTHS[(m ? Number(m[2]) : now.getMonth() + 1) - 1] || FULL_MONTHS[now.getMonth()];
  const sub = String(b.subCompany || "").replace(ILLEGAL, "-").trim();
  const useSub = (b.entity || "") === "TI" && sub && sub.toLowerCase() !== "ti";
  return useSub ? [year, entity, sub, month] : [year, entity, month];
}
