import { billRemaining } from "../utils/formatters";
import {
  APBill,
  BankAccount,
  Loan,
  ARItem,
  BankStatement,
  EntityName,
  PaymentMethod,
  PayrollPivot,
  DashboardNote
} from "../types";
import { extractInvoiceNumber } from "./liveSheetsFetcher";
import { bumpApiCounter } from "../utils/apiCounter";

// Extract Google Spreadsheet ID from URL or return ID as-is
export const extractSpreadsheetId = (urlOrId: string): string => {
  if (!urlOrId) return "";
  const match = urlOrId.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return urlOrId.trim();
};

export const parseDateVal = (val: any, year?: any, month?: any, dayStr?: any): string => {
  if (typeof val === "string" && val.startsWith("Date(")) {
    const parts = val.replace("Date(", "").replace(")", "").split(",").map((n) => parseInt(n.trim()));
    if (parts.length >= 3) {
      const y = parts[0];
      const m = String(parts[1] + 1).padStart(2, "0");
      const d = String(parts[2]).padStart(2, "0");
      if (y >= 2000 && y <= 2030) return `${y}-${m}-${d}`;
    }
  }
  if (typeof val === "number" || (!isNaN(Number(val)) && Number(val) > 30000 && Number(val) < 80000)) {
    const num = Number(val);
    const ms = (num - 25569) * 86400 * 1000; // preserve fractional seconds (time component)
    const d = new Date(ms);
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear();
      if (y >= 2000 && y <= 2030) {
        // If the serial has a fractional part, it encodes a time — return full ISO
        return Math.abs(num % 1) > 0.0005 ? d.toISOString() : d.toISOString().split("T")[0];
      }
    }
  }
  if (val && typeof val === "string") {
    const str = val.trim();
    // ISO datetime (with time) — pass through as-is so callers can display full timestamp
    if (/^\d{4}-\d{2}-\d{2}T/.test(str)) return str;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    if (/^\d{4}\.\d{2}\.\d{2}$/.test(str)) return str.replace(/\./g, "-");
    const slashParts = str.split("/");
    if (slashParts.length === 3) {
      // If the year part contains "," or ":" it's a locale datetime string like "9/8/2026, 2:30 PM"
      // — skip simple date-only extraction and let new Date() below handle it with time preserved
      const yearPart = slashParts[2];
      const hasTimeInSlash = /[,:]/.test(yearPart);
      if (!hasTimeInSlash) {
        const m = String(parseInt(slashParts[0])).padStart(2, "0");
        const d = String(parseInt(slashParts[1])).padStart(2, "0");
        let y = parseInt(yearPart);
        if (y < 100) y += 2000;
        if (!isNaN(y) && y >= 2000 && y <= 2030) return `${y}-${m}-${d}`;
      }
    }
  }
  if (val && typeof val !== "object") {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear();
      // Preserve time if the original value had one; otherwise return date only
      const hasTime = typeof val === "string" && /:/.test(val);
      // Date-only text ("3-Dec-2026") is read as local midnight: use the local calendar day. Converting to UTC
      // first moved it back one day in the Philippines, so deletes never found their row.
      const localDay = `${y}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (y >= 2000 && y <= 2030) return hasTime ? d.toISOString() : localDay;
    }
  }
  if (year && month) {
    const y = parseInt(year);
    const m = String(parseInt(month)).padStart(2, "0");
    let day = "15";
    if (dayStr) {
      const match = String(dayStr).match(/\d+/);
      if (match) day = String(match[0]).padStart(2, "0");
    }
    if (!isNaN(y) && y >= 2000 && y <= 2030 && !isNaN(parseInt(m)) && parseInt(m) >= 1 && parseInt(m) <= 12) {
      return `${y}-${m}-${day}`;
    }
  }
  return "";
};

export interface SheetTabInfo {
  title: string;
  rowCount: number;
  columnCount: number;
}

// Auto-detect all worksheet tabs inside a Google Spreadsheet along with cell range suggestions
export const fetchSpreadsheetTabs = async (
  spreadsheetId: string,
  accessToken: string
): Promise<{ title: string; rowCount: number; columnCount: number; rangeSuggestion: string }[]> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=sheets.properties`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    }
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Failed to fetch sheet metadata (${res.status})`);
  }

  const data = await res.json();
  const sheets = data.sheets || [];
  return sheets.map((s: any) => {
    const title = s.properties?.title || "Sheet1";
    const rowCount = s.properties?.gridProperties?.rowCount || 200;
    const columnCount = s.properties?.gridProperties?.columnCount || 26;

    let colLetter = "Z";
    let colIdx = columnCount;
    let temp = 0;
    let letter = "";
    while (colIdx > 0) {
      temp = (colIdx - 1) % 26;
      letter = String.fromCharCode(65 + temp) + letter;
      colIdx = Math.floor((colIdx - temp) / 26);
    }
    colLetter = letter || "Z";

    return {
      title,
      rowCount,
      columnCount,
      rangeSuggestion: `'${title}'!A1:${colLetter}${Math.min(rowCount, 500)}`
    };
  });
};

// Fetch raw 2D values from Google Sheets API v4
export const fetchSheetValues = async (
  spreadsheetId: string,
  range: string,
  accessToken: string
): Promise<any[][]> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(range)}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    }
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets API Error (${res.status})`);
  }

  const data = await res.json();
  bumpApiCounter("read");
  return data.values || [];
};

// Write / Update raw 2D values to Google Sheets API v4
export const updateSheetValues = async (
  spreadsheetId: string,
  range: string,
  values: any[][],
  accessToken: string
): Promise<any> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      range,
      majorDimension: "ROWS",
      values
    })
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets Update Failed (${res.status})`);
  }

  bumpApiCounter("write");
  return await res.json();
};

// Append rows to Google Sheets API v4
export const appendSheetValues = async (
  spreadsheetId: string,
  range: string,
  values: any[][],
  accessToken: string
): Promise<any> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      range,
      majorDimension: "ROWS",
      values
    })
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets Append Failed (${res.status})`);
  }

  bumpApiCounter("write");
  return await res.json();
};

export const computeBucket = (dueDate: string, status: string): APBill["bucket"] => {
  if (status === "paid") return "paid";
  if (status === "hold") return "on-hold";
  if (!dueDate) return "rest-of-year";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate + "T00:00:00");
  if (isNaN(due.getTime())) return "rest-of-year";

  // Monday-based week (matches GAS: if Sunday go back 6, else go back dow-1)
  const dow = today.getDay();
  const thisWeekMon = new Date(today);
  thisWeekMon.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  thisWeekMon.setHours(0, 0, 0, 0);

  const thisWeekSun = new Date(thisWeekMon);
  thisWeekSun.setDate(thisWeekMon.getDate() + 6);
  thisWeekSun.setHours(23, 59, 59, 999);

  const nextWeekMon = new Date(thisWeekMon);
  nextWeekMon.setDate(thisWeekMon.getDate() + 7);
  nextWeekMon.setHours(0, 0, 0, 0);

  const nextWeekSun = new Date(thisWeekSun);
  nextWeekSun.setDate(thisWeekSun.getDate() + 7);
  nextWeekSun.setHours(23, 59, 59, 999);

  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);

  if (due < thisWeekMon) return "past-due";
  if (due <= thisWeekSun) return "this-week";
  if (due >= nextWeekMon && due <= nextWeekSun) return "next-week";
  if (due > nextWeekSun && due <= endOfMonth) return "rest-of-month";
  return "rest-of-year";
};

// --- ENTITY NORMALIZER ---
export const normalizeEntityName = (input?: string, fallback: EntityName = "TI"): EntityName => {
  if (!input) return fallback;
  const str = String(input).trim().toLowerCase();
  if (str.includes("ruby") || str.includes("pizzeria")) return "Ruby's";
  if (str.includes("msdx") || str.includes("mobile") || str.includes("swallowing") || str.includes("diagnostics")) return "MSDx";
  if (str.includes("curcumin")) return "CurcuminPro";
  if (str.includes("ziglar")) return "Ziglar";
  // Check distinct sub-entities BEFORE the TI catch-all
  if (str.includes("4yr")) return "4YR";
  if (str.includes("4g"))  return "4G";
  if (str.includes("e1"))  return "E1";
  if (str.includes("ti") || str.includes("timm") || str.includes("investments") || str.includes("corner")) return "TI";
  return fallback;
};

// --- PARSERS (Google Sheet Rows -> Portal Models) ---

export const parseAPSheetRows = (
  rows: any[][],
  defaultEntity?: string,
  tabNameSource?: string
): APBill[] => {
  if (!rows || rows.length === 0) return [];

  const fallbackFromTab = normalizeEntityName(tabNameSource, (defaultEntity as EntityName) || "TI");
  const bills: APBill[] = [];

  // Search top 5 rows for a header row
  let headerRowIdx = -1;
  let vendorCol = -1;
  let entityCol = -1;
  let amountCol = -1;
  let dueCol = -1;
  let statusCol = -1;
  let invoiceCol = -1;
  let remarksCol = -1;

  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    const rowStr = rows[r].map((c) => String(c || "").toLowerCase().trim());
    let vIdx = rowStr.findIndex((c) => /vendor|payee|biller|supplier/i.test(c));
    if (vIdx === -1) {
      vIdx = rowStr.findIndex((c) => /company|name/i.test(c));
    }
    const aIdx = rowStr.findIndex((c) => /amount|total|cost|price|\$/i.test(c));
    if (vIdx !== -1 || aIdx !== -1) {
      headerRowIdx = r;
      vendorCol = vIdx;
      amountCol = aIdx;
      entityCol = rowStr.findIndex((c) => /entity|business|company/i.test(c));
      dueCol = rowStr.findIndex((c) => /due|date/i.test(c));
      statusCol = rowStr.findIndex((c) => /status|paid|cleared|state/i.test(c));
      invoiceCol = rowStr.findIndex((c) => /invoice|inv_no|bill_no|ref/i.test(c));
      remarksCol = rowStr.findIndex((c) => /remark|note|comment|instruction/i.test(c));
      break;
    }
  }

  const startIdx = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;

  // If header detection missed (range starts after header row), use known column positions per entity
  if (invoiceCol === -1) invoiceCol = 6; // col G = Invoice# for Ruby's, TI, MSDx
  if (remarksCol === -1) {
    if (tabNameSource && /ruby|msdx/i.test(tabNameSource)) remarksCol = 10; // col K = Payment Instructions
    else if (tabNameSource && /ti/i.test(tabNameSource)) remarksCol = 14;   // col O = Remarks
  }

  rows.slice(startIdx).forEach((row, idx) => {
    if (!row || row.length === 0) return;

    const rowStr = row.map((c) => String(c || "")).join(" ").toLowerCase();
    if (
      rowStr.includes("vendor") && rowStr.includes("amount") ||
      rowStr.includes("subtotal") ||
      rowStr.includes("grand total") ||
      rowStr.includes("ruby's bills") ||
      rowStr.includes("ti bills") ||
      rowStr.includes("msdx bills")
    ) {
      return;
    }

    let vendor = "";
    let amount = 0;
    let dueDate = "2026-07-25";
    let status: "unpaid" | "paid" | "hold" = "unpaid";
    let entity: EntityName = fallbackFromTab;
    const invoiceNo = String(row[6] || "").trim();

    // Check header column if found
    if (vendorCol !== -1 && row[vendorCol]) {
      vendor = String(row[vendorCol]).trim();
    }
    if (amountCol !== -1 && row[amountCol] !== undefined) {
      const aVal = row[amountCol];
      amount = typeof aVal === "number" ? aVal : parseFloat(String(aVal || "0").replace(/[^0-9.-]+/g, "")) || 0;
    }

    // Fallbacks based on tab source if header columns not found
    if (!vendor) {
      if (tabNameSource && tabNameSource.toLowerCase().includes("ruby")) {
        vendor = String(row[3] || row[2] || "").trim();
        entity = "Ruby's";
      } else if (tabNameSource && tabNameSource.toLowerCase().includes("ti")) {
        vendor = String(row[5] || row[4] || row[3] || "").trim();
        const entRaw = String(row[4] || "");
        if (entRaw.includes("Ruby")) entity = "Ruby's";
        else if (entRaw.includes("MSDx")) entity = "MSDx";
        else entity = "TI";
      } else if (tabNameSource && tabNameSource.toLowerCase().includes("msdx")) {
        vendor = String(row[3] || row[2] || "").trim();
        entity = "MSDx";
      } else {
        vendor = String(row[0] || row[1] || "").trim();
      }
    }

    if (!amount) {
      amount = typeof row[9] === "number" ? row[9] : parseFloat(String(row[9] || row[1] || row[2] || "0").replace(/[^0-9.-]+/g, "")) || 0;
    }

    if (dueCol !== -1 && row[dueCol]) {
      dueDate = parseDateVal(row[dueCol]) || dueDate;
    } else {
      dueDate = parseDateVal(row[8]) || parseDateVal(row[7]) || parseDateVal(row[11]) || parseDateVal("", row[0], row[1], row[19]) || dueDate;
    }

    // Status Detection — use AP_COL_MAPS for the correct column per entity
    const colMap = getAPColMap(entity);
    // Primary: use the dynamically-found statusCol; fallback to the known status col from AP_COL_MAPS
    const resolvedStatusCol = statusCol !== -1 ? statusCol : colMap.status;
    const statusVal = row[resolvedStatusCol] ? String(row[resolvedStatusCol]).toLowerCase() : "";
    // Also read paidDate col (status1Col for Ruby's/MSDx, paidDateCol for TI) as extra signal
    const extra1 = String(row[colMap.paidDateCol] || "");
    // For Ruby's/MSDx paidDateCol === status1Col (col L=11); for TI paidDateCol is col K=10 — include status1Col separately for TI
    const extra2 = entity === "TI" ? String(row[colMap.status1Col] || "") : "";
    // On-hold: use the known onHold col per entity (Ruby's/MSDx=18, TI=22)
    const onHoldCol = colMap.onHold ?? 18;
    const isOnHold = String(row[onHoldCol] || "").toLowerCase().includes("hold") ||
                     String(row[18] || "").toLowerCase().includes("hold") ||
                     String(row[22] || "").toLowerCase().includes("hold");

    const combined = `${statusVal} ${extra1} ${extra2}`.toLowerCase().trim();
    if (isOnHold || combined.includes("hold")) {
      status = "hold";
    } else if (combined.includes("unpaid") || combined.includes("pending") || combined.includes("open") || combined === "false") {
      status = "unpaid";
    } else if (
      /\bpaid\b/i.test(combined) ||
      /\bcleared\b/i.test(combined) ||
      combined.includes("paid via") ||
      combined.includes("paid using")
    ) {
      status = "paid";
    } else {
      status = "unpaid";
    }

    // Extract sub-company name if present
    const companyVal = String(row[4] || "").trim();
    const company = companyVal || (tabNameSource && tabNameSource.includes("TI") ? "TI" : undefined);

    // Extract notes — route to the correct field per entity layout:
    //   Ruby's/MSDx: col K (remarksCol=10) = Payment Instructions; TI: col O (remarksCol=14) = Remarks
    const isUrl = (v: string) => /^https?:\/\//i.test(v) || /^mailto:/i.test(v);
    const isMetadata = (v: string) => {
      const lc = v.toLowerCase();
      return ["true", "false", "check", "online", "paid", "unpaid", "hold", "qbo",
        "recurring", "non-recurring", "manual", "auto-debit", "fixed", "estimate"].includes(lc);
    };
    let remarks = "";
    let payInstParsed = "";
    if (remarksCol !== -1 && row[remarksCol]) {
      const raw = String(row[remarksCol]).trim();
      if (!isMetadata(raw)) {
        if (entity === "TI") {
          // TI col O → Remarks: show text only, not raw URLs
          if (!isUrl(raw)) remarks = raw;
        } else {
          // Ruby's/MSDx col K → Payment Instructions: allow URLs (Gmail/Drive links to bill source)
          payInstParsed = raw;
        }
      }
    }

    // Clean up vendor string
    vendor = vendor.replace(/^["']|["']$/g, "").replace(/^\d+\s*-\s*/, "").trim();
    if (
      !vendor ||
      vendor.length > 90 ||
      vendor.toLowerCase() === "vendor" ||
      vendor.toLowerCase() === "payee" ||
      vendor.toLowerCase() === "company" ||
      vendor.toLowerCase() === "total" ||
      vendor.toLowerCase().includes("total paid")
    ) {
      return;
    }

    // inQBO — Layout A: col 13; Layout B (TI): col 15; fall back to col 14
    const inQBOVal = String(row[13] || row[15] || row[14] || "").toLowerCase();
    const inQBO = inQBOVal === "true" || inQBOVal === "qbo";

    // Payment method (Check/Online/Cash) — Layout B (TI) col 12 (payvia); Layout A has none
    const payviaRaw = String(row[12] || "").trim();
    const methodMap: Record<string, string> = {
      "check": "Check", "online": "Online", "cash": "Cash", "wire": "Wire",
      "ach": "ACH", "credit card": "Credit Card", "autodebit": "Autodebit",
      "auto-debit": "Autodebit", "auto debit": "Autodebit"
    };
    const method = methodMap[payviaRaw.toLowerCase()] || "Check";
    // paidVia — raw pay-via text (TI col 12); not applicable for Ruby's/MSDx
    const paidVia = entity === "TI" && payviaRaw ? payviaRaw : undefined;

    // paytype col 17 (Layout A) or col 19 (TI) — Auto-Debit vs Manual
    const paytypeRaw = String(row[17] || row[19] || "").trim().toLowerCase();
    const paymentType: "Auto-Debit" | "Manual" = paytypeRaw.includes("auto") ? "Auto-Debit" : "Manual";

    // Paid date — Layout A col 11 (Status 1 / col L shared), Layout B col 10
    const paidDate = status === "paid"
      ? (parseDateVal(row[11]) || parseDateVal(row[10]) || undefined)
      : undefined;

    // Status 1 (col L = index 11 for Layout A; col R = index 17 for TI)
    // Col L doubles as paidDate when paid — only read as status1 note when NOT a parseable date
    const isTITab = entity === "TI";
    const status1Raw = isTITab ? String(row[17] || "").trim() : String(row[11] || "").trim();
    const status1 = status1Raw && !parseDateVal(status1Raw) ? status1Raw : undefined;

    // paymentInstructions: Ruby's/MSDx col K (already in payInstParsed); not used for TI
    const paymentInstructions = !isTITab ? (payInstParsed || undefined) : undefined;

    // col F (5) = category for Layout A (Ruby's/MSDx); col H (7) = invoice date for all layouts
    const categoryVal = String(row[5] || "").trim();
    const invoiceDateVal = parseDateVal(row[7]) || String(row[7] || "").trim();

    // driveViewUrl — read from the entity's dedicated Drive links column (confirmed in sheet)
    const map = getAPColMap(entity);
    const driveUrlRaw = map.driveViewUrlCol !== null ? String(row[map.driveViewUrlCol] || "").trim() : "";
    // Only accept actual Google Drive URLs — reject Gmail, mail, or other non-Drive links
    const driveViewUrl = /^https:\/\/(drive|docs)\.google\.com\//i.test(driveUrlRaw) ? driveUrlRaw : undefined;

    bills.push({
      id: `ap-gs-${idx + 1}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      vendor,
      entity,
      company,
      amount,
      dueDate,
      paidDate,
      method: method as any,
      paymentType,
      status,
      inQBO,
      bucket: computeBucket(dueDate, status),
      sheet: tabNameSource || `${entity} Bills`,
      row: startIdx + idx + 1,
      invoiceNo,
      remarks: remarks || undefined,
      status1: status1 || undefined,
      paidVia: paidVia || undefined,
      paymentInstructions: paymentInstructions || undefined,
      category: categoryVal || undefined,
      invoiceDate: invoiceDateVal || undefined,
      driveViewUrl,
    });
  });

  return bills;
};

export const parseBankSheetRows = (rows: any[][]): BankAccount[] => {
  if (!rows || rows.length <= 1) return [];

  // The sheet may have blank rows before the actual header (e.g., rows 1–3 blank, header at row 4).
  // Scan up to the first 10 rows to find the row that contains recognisable column labels.
  const HEADER_KEYWORDS = /entity|company|account|balance|bank|yesterday|updated/i;
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const rowStr = (rows[i] || []).map((c) => String(c || "")).join(" ");
    if (HEADER_KEYWORDS.test(rowStr) && rowStr.trim().length > 0) {
      headerRowIdx = i;
      break;
    }
  }
  const headers = (rows[headerRowIdx] || []).map((h) => String(h || "").toLowerCase().trim());

  // "entity" column is now explicit in the sheet — match it narrowly so it doesn't
  // accidentally pick up the "company" (bank name) column.
  let entityIdx = headers.findIndex((h) => /^entity$/i.test(h));
  // "company" is the bank display name column in the new sheet layout.
  let bankIdx = headers.findIndex((h) => /bank|institution|lender|name|company/i.test(h));
  let typeIdx = headers.findIndex((h) => /type|account_type|category/i.test(h));
  let acctIdx = headers.findIndex((h) => /acct|account|number|#|last4|last_4/i.test(h));
  let balIdx = headers.findIndex((h) => /bal|balance|amount|current_balance|\$/i.test(h));
  let yesterdayIdx = headers.findIndex((h) => /yesterday|prev|previous/i.test(h));
  let asOfIdx = headers.findIndex((h) => /as_of|updated|last.?updated|as_of_date|date/i.test(h));

  if (bankIdx === -1) bankIdx = entityIdx !== -1 ? entityIdx + 1 : 0;
  if (typeIdx === -1) typeIdx = -1; // not required; default below
  if (acctIdx === -1) acctIdx = -1; // not required; default below
  if (balIdx === -1) balIdx = entityIdx !== -1 ? entityIdx + 2 : 2;
  if (asOfIdx === -1) asOfIdx = -1;

  const accounts: BankAccount[] = [];
  const dataRows = rows.slice(headerRowIdx + 1);

  // Track bank names we've already seen so we can detect and skip summary/lookup rows.
  // Summary rows typically repeat a bank name that already appeared in a real data row.
  const seenBankKeys = new Set<string>();

  // Stop parsing at the first blank row — sheets often separate data from summary sections
  // with an empty row. Any row after the first blank is a summary/total, not real data.
  let hitBlank = false;

  dataRows.forEach((row, idx) => {
    if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) {
      hitBlank = true;
      return;
    }
    // Stop importing rows after the first blank separator row
    if (hitBlank) return;

    // If the sheet has an explicit Entity column, use it verbatim (trimmed).
    // Only run normalizeEntityName as a fallback when there is no entity column.
    const rawEntity = entityIdx !== -1 ? String(row[entityIdx] || "").trim() : "";
    const entity: EntityName = rawEntity || normalizeEntityName(undefined, "TI");

    const bank = String(row[bankIdx] || "Bank");
    const type = typeIdx !== -1 ? String(row[typeIdx] || "Checking") : "Operating";
    const acct = acctIdx !== -1 ? String(row[acctIdx] || "...") : "...";
    const balStr = balIdx !== -1 ? String(row[balIdx] || "0").replace(/[^0-9.-]+/g, "") : "0";
    const balance = parseFloat(balStr) || 0;
    const asOf = (asOfIdx !== -1 && row[asOfIdx]) ? String(row[asOfIdx]) : new Date().toISOString().split("T")[0];
    const yesterdayStr = yesterdayIdx !== -1 ? String(row[yesterdayIdx] || "").replace(/[^0-9.-]+/g, "") : "";
    const yesterday = yesterdayStr ? parseFloat(yesterdayStr) : undefined;

    // Skip summary/lookup rows: these have a bank name that looks like a full
    // "Entity - BankName" label (i.e. contains " - ") AND the same balance appeared
    // before, meaning this row is a VLOOKUP result rather than a real account entry.
    const bankKey = `${entity}|${bank}`.toLowerCase();
    if (seenBankKeys.has(bankKey)) return; // duplicate — skip summary row
    seenBankKeys.add(bankKey);

    // Use a stable ID based on entity+bank+sheet-row-number so the ID never
    // changes across refreshes. (Previously used Date.now() which generated a
    // new ID on every sync, causing the JSON cache to silently overwrite itself
    // and balances to appear "reset" after every refresh.)
    const stableId = `b-gs-r${headerRowIdx + idx + 2}-${entity.replace(/\s+/g, "")}-${bank.replace(/\s+/g, "").slice(0, 12)}`;

    accounts.push({
      id: stableId,
      entity,
      bank,
      type,
      acct,
      balance,
      yesterday,
      asOf,
      status: "Active",
      trend: "up",
      // Account for the header row position: headerRowIdx rows before header + 1 for header itself + idx data rows + 1 to be 1-indexed
      row: headerRowIdx + idx + 2
    });
  });

  return accounts;
};

export const parseLoanSheetRows = (rows: any[][]): Loan[] => {
  if (!rows || rows.length <= 1) return [];
  const headers = rows[0].map((h) => String(h || "").toLowerCase().trim());

  let entityIdx = headers.findIndex((h) => /entity|company/i.test(h));
  let lenderIdx = headers.findIndex((h) => /lender|bank|institution|creditor|card|issuer|name/i.test(h));
  let purposeIdx = headers.findIndex((h) => /purpose|facility|description|note|account/i.test(h));
  let prinIdx = headers.findIndex((h) => /principal|original|initial|limit|credit_limit/i.test(h));
  let outIdx = headers.findIndex((h) => /outstanding|balance|remaining|current|\$/i.test(h));
  let mIdx = headers.findIndex((h) => /monthly|payment|installment|min_payment/i.test(h));
  let nextPayIdx = headers.findIndex((h) => /next|due|payment_date|due_date/i.test(h));
  let maturityIdx = headers.findIndex((h) => /maturity|term|end_date/i.test(h));

  if (lenderIdx === -1) lenderIdx = 0;
  if (purposeIdx === -1) purposeIdx = 1;
  if (prinIdx === -1) prinIdx = 2;
  if (outIdx === -1) outIdx = 3;
  if (mIdx === -1) mIdx = 4;

  const loans: Loan[] = [];
  const dataRows = rows.slice(1);

  dataRows.forEach((row, idx) => {
    if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) return;
    
    const entity = normalizeEntityName(entityIdx !== -1 ? String(row[entityIdx]) : undefined, "Ruby's");
    const lender = String(row[lenderIdx] || "Lender / Card");
    const purpose = String(row[purposeIdx] || "Facility");
    const prinStr = String(row[prinIdx] || "0").replace(/[^0-9.-]+/g, "");
    const outStr = String(row[outIdx] || "0").replace(/[^0-9.-]+/g, "");
    const mStr = String(row[mIdx] || "0").replace(/[^0-9.-]+/g, "");
    const nextPay = nextPayIdx !== -1 && row[nextPayIdx] ? String(row[nextPayIdx]) : new Date().toISOString().split("T")[0];
    const maturity = maturityIdx !== -1 && row[maturityIdx] ? String(row[maturityIdx]) : "2029-12";

    const prinVal = parseFloat(prinStr) || 0;
    const outVal = parseFloat(outStr) || 0;
    const mVal = parseFloat(mStr) || 0;
    // Sheet currently provides monthly payment amount in column 3/4, without principal/outstanding
    const monthly = mVal || outVal || prinVal || 0;

    loans.push({
      id: `l-gs-${idx + 1}-${Date.now()}`,
      entity,
      lender,
      purpose,
      principal: 0,
      outstanding: 0,
      monthly,
      nextPay,
      maturity,
      status: "Active",
      row: idx + 2 // 1-indexed within fetched range (row 1 = header, row 2 = first data row)
    });
  });

  return loans;
};

export const parseARSheetRows = (rows: any[][]): ARItem[] => {
  if (!rows || rows.length <= 1) return [];
  const rawHeaders = rows[0].map((h) => String(h || "").toLowerCase().trim());

  // Check if sheet uses horizontal month columns (e.g. Mar-Amount, Apr-Amount, etc.)
  const monthNamesMap: Record<string, string> = {
    mar: "March", apr: "April", may: "May", jun: "June", jul: "July",
    aug: "August", sep: "September", oct: "October", nov: "November", dec: "December",
    jan: "January", feb: "February"
  };

  const monthConfigs: {
    monthName: string;
    amtIdx: number;
    dueIdx: number;
    remIdx: number;
    invIdx: number;
    appIdx: number;
    senIdx: number;
    payIdx: number;
  }[] = [];

  Object.entries(monthNamesMap).forEach(([shortName, fullName]) => {
    const amtIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && h.includes("amount"));
    if (amtIdx !== -1) {
      const dueIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && (h.includes("due") || h.includes("date")));
      const remIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && (h.includes("remark") || h.includes("note")));
      const invIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && h.includes("invoice"));
      const appIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && h.includes("approval"));
      const senIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && h.includes("sent"));
      const payIdx = rawHeaders.findIndex((h) => h.startsWith(shortName) && h.includes("payment"));

      monthConfigs.push({
        monthName: fullName,
        amtIdx,
        dueIdx,
        remIdx,
        invIdx,
        appIdx,
        senIdx,
        payIdx
      });
    }
  });

  const items: ARItem[] = [];
  const dataRows = rows.slice(1);

  if (monthConfigs.length > 0) {
    dataRows.forEach((row, idx) => {
      if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) return;

      const entity = normalizeEntityName(String(row[0] || ""), "Ruby's");
      const customer = String(row[1] || "").trim();
      const description = String(row[2] || "").trim();
      if (!customer) return;

      monthConfigs.forEach((mCfg) => {
        const amtVal = row[mCfg.amtIdx];
        const amt = typeof amtVal === "number" ? amtVal : parseFloat(String(amtVal || "0").replace(/[^0-9.-]+/g, "")) || 0;
        const remarksVal = String(mCfg.remIdx !== -1 ? row[mCfg.remIdx] || "" : "");
        if (remarksVal === "__skipped__" || (amt <= 0 && (!remarksVal || remarksVal === "null"))) return;

        const rawDue = mCfg.dueIdx !== -1 && row[mCfg.dueIdx] ? row[mCfg.dueIdx] : row[4] || "End of Month";
        const invVal = mCfg.invIdx !== -1 ? row[mCfg.invIdx] : true;
        const appVal = mCfg.appIdx !== -1 ? row[mCfg.appIdx] : true;
        const senVal = mCfg.senIdx !== -1 ? row[mCfg.senIdx] : true;
        const payVal = mCfg.payIdx !== -1 ? row[mCfg.payIdx] : false;

        const isTrue = (val: any) => val === true || String(val).toLowerCase() === "true" || val === 1;

        items.push({
          id: `ar-gs-${idx + 1}-${mCfg.monthName}`,
          entity,
          customer,
          description,
          amount: amt,
          dueDate: String(rawDue),
          month: mCfg.monthName,
          occurrence: String(row[6] || "Monthly"),
          // Only fall back to `amt > 0` when the column doesn't exist in the sheet.
          // If the column exists, use the actual sheet value — never auto-check.
          invoice:  mCfg.invIdx !== -1 ? isTrue(invVal) : (amt > 0),
          approval: mCfg.appIdx !== -1 ? isTrue(appVal) : (amt > 0),
          sent:     mCfg.senIdx !== -1 ? isTrue(senVal) : (amt > 0),
          payment: isTrue(payVal),
          remarks: remarksVal !== "null" ? remarksVal : ""
        });
      });
    });

    return items;
  }

  // Fallback vertical format
  let entityIdx = rawHeaders.findIndex((h) => /entity|company/i.test(h));
  let customerIdx = rawHeaders.findIndex((h) => /customer|client|debtor|name/i.test(h));
  let descIdx = rawHeaders.findIndex((h) => /desc|description|invoice|item/i.test(h));
  let amtIdx = rawHeaders.findIndex((h) => /amt|amount|total|\$/i.test(h));
  let dueDateIdx = rawHeaders.findIndex((h) => /due|date/i.test(h));
  let monthIdx = rawHeaders.findIndex((h) => /month|period/i.test(h));
  let occIdx = rawHeaders.findIndex((h) => /occurrence|frequency|type/i.test(h));

  let invoiceIdx = rawHeaders.findIndex((h) => /invoice|created/i.test(h));
  let approvalIdx = rawHeaders.findIndex((h) => /approval|approved/i.test(h));
  let sentIdx = rawHeaders.findIndex((h) => /sent|delivered/i.test(h));
  let paymentIdx = rawHeaders.findIndex((h) => /payment|received|paid/i.test(h));
  let remarksIdx = rawHeaders.findIndex((h) => /remark|notes|comment/i.test(h));

  if (customerIdx === -1) customerIdx = 0;
  if (descIdx === -1) descIdx = 1;
  if (amtIdx === -1) amtIdx = 2;
  if (dueDateIdx === -1) dueDateIdx = 3;
  if (monthIdx === -1) monthIdx = 4;
  if (occIdx === -1) occIdx = 5;

  dataRows.forEach((row, idx) => {
    if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) return;

    const entity = normalizeEntityName(entityIdx !== -1 ? String(row[entityIdx]) : undefined, "Ruby's");
    const customer = String(row[customerIdx] || "Customer");
    const description = String(row[descIdx] || "Invoice");
    const amtStr = String(row[amtIdx] || "0").replace(/[^0-9.-]+/g, "");
    const dueDate = dueDateIdx !== -1 && row[dueDateIdx] ? String(row[dueDateIdx]) : new Date().toISOString().split("T")[0];
    const month = monthIdx !== -1 && row[monthIdx] ? String(row[monthIdx]) : "July";
    const occurrence = occIdx !== -1 && row[occIdx] ? String(row[occIdx]) : "Monthly";

    const getBool = (colIdx: number, defaultCol: number) => {
      const cell = row[colIdx !== -1 ? colIdx : defaultCol];
      if (cell === undefined || cell === null) return false;
      const str = String(cell).toLowerCase().trim();
      return str === "true" || str === "yes" || str === "1" || cell === true || cell === 1;
    };

    const invoice = getBool(invoiceIdx, 7);
    const approval = getBool(approvalIdx, 8);
    const sent = getBool(sentIdx, 9);
    const payment = getBool(paymentIdx, 10);
    const remarks = remarksIdx !== -1 && row[remarksIdx] ? String(row[remarksIdx]) : String(row[11] || "");

    items.push({
      id: `ar-gs-${idx + 1}-${Date.now()}`,
      entity,
      customer,
      description,
      amount: parseFloat(amtStr) || 0,
      dueDate,
      month,
      occurrence,
      invoice,
      approval,
      sent,
      payment,
      remarks,
      row: idx + 2 // 1-indexed within fetched range (row 1 = header, row 2 = first data row)
    });
  });

  return items;
};

export const parseStatementSheetRows = (rows: any[][]): BankStatement[] => {
  if (!rows || rows.length === 0) return [];

  // Find header row in top 5 rows
  let headerRowIdx = -1;
  let periodIdx = -1;
  let entityIdx = -1;
  let bankIdx = -1;
  let occIdx = -1;
  let stmtDateIdx = -1;
  let reqDateIdx = -1;
  let dlIdx = -1;
  let dlAtIdx = -1;
  let remarksIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    const rowStr = rows[r].map((h) => String(h || "").toLowerCase().trim());
    const bIdx = rowStr.findIndex((h) => /bank|institution|account_name/i.test(h));
    const eIdx = rowStr.findIndex((h) => /entity|company|business/i.test(h));
    if (bIdx !== -1 || eIdx !== -1) {
      headerRowIdx = r;
      bankIdx = bIdx;
      entityIdx = eIdx;
      periodIdx = rowStr.findIndex((h) => /period|month|cycle/i.test(h));
      occIdx = rowStr.findIndex((h) => /occurrence|frequency/i.test(h));
      stmtDateIdx = rowStr.findIndex((h) => /statement_date|stmt_date|as_of|date/i.test(h));
      reqDateIdx = rowStr.findIndex((h) => /request|requested/i.test(h));
      dlIdx = rowStr.findIndex((h) => /downloaded|status|done|complete/i.test(h));
      dlAtIdx = rowStr.findIndex((h) => /downloaded_at|time/i.test(h));
      remarksIdx = rowStr.findIndex((h) => /remarks|notes|comments/i.test(h));
      break;
    }
  }

  const startIdx = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;
  const dataRows = rows.slice(startIdx);
  const statements: BankStatement[] = [];

  dataRows.forEach((row, idx) => {
    if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) return;

    let entity: EntityName = "Ruby's";
    let bankName = "";
    let occurrence = "Monthly";
    let remarks = "";
    let stmtDate = "";
    let reqDate = "";
    let downloaded = false;
    let downloadedAt = "";
    let period = "";

    if (periodIdx !== -1 && row[periodIdx]) period = String(row[periodIdx]).trim();
    if (entityIdx !== -1 && row[entityIdx]) entity = normalizeEntityName(String(row[entityIdx]), "Ruby's");
    if (bankIdx !== -1 && row[bankIdx]) bankName = String(row[bankIdx]).trim();
    if (occIdx !== -1 && row[occIdx]) occurrence = String(row[occIdx]).trim();
    if (stmtDateIdx !== -1 && row[stmtDateIdx]) stmtDate = parseDateVal(row[stmtDateIdx]);
    if (reqDateIdx !== -1 && row[reqDateIdx]) reqDate = parseDateVal(row[reqDateIdx]);
    if (dlIdx !== -1 && row[dlIdx] !== undefined) {
      const dlRaw = String(row[dlIdx]).toLowerCase();
      downloaded = dlRaw.includes("true") || dlRaw.includes("yes") || dlRaw.includes("done") || row[dlIdx] === 1 || row[dlIdx] === true;
    }
    if (dlAtIdx !== -1 && row[dlAtIdx]) {
      const rawDlAt = row[dlAtIdx];
      // Read downloadedAt as-is from the sheet — preserve the full value (time included).
      // If it's a Google Sheets serial number, convert to ISO. Otherwise keep the raw string.
      if (typeof rawDlAt === "number" && rawDlAt > 30000 && rawDlAt < 80000) {
        const ms = (rawDlAt - 25569) * 86400 * 1000;
        const d = new Date(ms);
        downloadedAt = !isNaN(d.getTime()) ? d.toISOString() : "";
      } else {
        downloadedAt = String(rawDlAt).trim();
      }
    }
    if (remarksIdx !== -1 && row[remarksIdx]) remarks = String(row[remarksIdx]).trim();

    // Secondary scan across row cells if required fields missing
    row.forEach((cellVal) => {
      const val = String(cellVal || "").trim();
      if (!val) return;

      if (!entity || entity === "TI") {
        if (val.includes("Ruby")) entity = "Ruby's";
        else if (val.includes("MSDx")) entity = "MSDx";
        else if (val.includes("Curcumin")) entity = "CurcuminPro";
      }

      if (val.startsWith("Date(") || /^\d{4}-\d{2}-\d{2}$/.test(val) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(val)) {
        const d = parseDateVal(val);
        if (!stmtDate) stmtDate = d;
        else if (!reqDate) reqDate = d;
      } else if (val === "true" || cellVal === true) {
        downloaded = true;
      }
    });

    if (!bankName) {
      const candidate = row.find(
        (c) =>
          c &&
          typeof c === "string" &&
          c.trim().length >= 3 &&
          !c.toLowerCase().includes("ruby") &&
          !c.toLowerCase().includes("msdx") &&
          !c.toLowerCase().includes("monthly") &&
          !c.toLowerCase().includes("company") &&
          !c.toLowerCase().includes("bank name") &&
          !c.toLowerCase().includes("period") &&
          !c.startsWith("Date(")
      );
      bankName = candidate ? String(candidate).trim() : "Operating Account";
    }

    if (!period) {
      period = stmtDate ? stmtDate.slice(0, 7) : "2026-06";
    }

    if (bankName.toLowerCase().includes("bank name") || bankName.toLowerCase().includes("company")) return;

    statements.push({
      id: `st-gs-${idx + 1}-${Date.now()}`,
      period,
      entity,
      bankName,
      occurrence,
      statementDate: stmtDate || "2026-06-30",
      requestDate: reqDate || "2026-07-01",
      downloaded,
      downloadedAt,
      remarks,
      rowIndex: startIdx + idx + 1
    });
  });

  return statements;
};

// --- FORMATTERS (Portal Models -> Google Sheet Rows) ---

// Per-entity column map — sourced from APcode.gs LAYOUT A/B + CALcode.gs BILL_SHEETS:
//
//  Layout A (Ruby's bills, MSDx Bills):
//    yr:0  mo:1  day:2  vendor:3  cat:5  inv:6  idate:7  ddate:8  amt:9
//    instr/remarks:10  pdate(paid date):11  paid(status):12  inQBO:13
//    paytype(Auto-Debit/Manual):17  hold:17(Ruby's) / hold:18(MSDx)
//
//  Layout B (TI Bills):
//    yr:0  mo:1  day:2  co(company):4  vendor:5  inv:6  idate:7  ddate:8  amt:9
//    pdate(paid date):10  payvia(method):12  paid(status):13
//    remarks:14  inQBO:15  paytype:19  hold:22(CALcode)
//
//  Data start rows (CALcode):  Ruby's=5  TI=7  MSDx=6

interface APColMap {
  vendor: number;
  company: number | null;
  invoiceNo: number;
  invoiceDateCol: number;    // idate — invoice date column
  categoryCol: number | null;    // cat — null means entity has no separate category column
  descriptionCol: number | null; // description (col E for Ruby's/MSDx) — null if not in sheet
  dueDate: number;
  amount: number;
  paidDateCol: number;       // column that receives the paid date (pdate)
  methodCol: number | null;  // payment via (Check/Online/Cash) — null if not in sheet
  paytypeCol: number;        // Auto-Debit vs Manual
  status: number;
  inQBO: number;
  onHold: number;
  remarksCol: number;
  payInstCol: number;
  status1Col: number;
  driveViewUrlCol: number | null;  // column that stores the Drive bill-copy URL permanently
  totalCols: number;
  dataRange: string;
}

const AP_COL_MAPS: Record<string, APColMap> = {
  "Ruby's": {
    vendor: 3, company: null, invoiceNo: 6, invoiceDateCol: 7, categoryCol: 5, descriptionCol: 4,
    dueDate: 8, amount: 9,
    paidDateCol: 11, methodCol: null, paytypeCol: 17,
    status: 12, inQBO: 13, onHold: 18,  // col S = On Hold
    remarksCol: 10, payInstCol: 14, status1Col: 11,
    driveViewUrlCol: 38,   // col AM (0-based index 38) — "Drive links" header confirmed in sheet
    totalCols: 39,
    dataRange: "'Ruby''s Bills'!A5:AM1504"
  },
  "TI": {
    vendor: 5, company: 4, invoiceNo: 6, invoiceDateCol: 7, categoryCol: null, descriptionCol: null,
    dueDate: 8, amount: 9,
    paidDateCol: 10, methodCol: 12, paytypeCol: 19,
    status: 13, inQBO: 15, onHold: 22,  // holdCol:22 per CALcode
    remarksCol: 14, payInstCol: 16, status1Col: 17,
    driveViewUrlCol: 26,   // col AA (0-based index 26) — "Drive links" header confirmed in sheet
    totalCols: 27,
    dataRange: "'TI Bills'!A7:AA1506"
  },
  "MSDx": {
    vendor: 3, company: null, invoiceNo: 6, invoiceDateCol: 7, categoryCol: 5, descriptionCol: 4,
    dueDate: 8, amount: 9,
    paidDateCol: 11, methodCol: null, paytypeCol: 17,
    status: 12, inQBO: 13, onHold: 18,  // holdCol:18 per CALcode
    remarksCol: 10, payInstCol: 14, status1Col: 11,
    driveViewUrlCol: 26,   // col AA (0-based index 26) — "Drive links" header confirmed in sheet
    totalCols: 27,
    dataRange: "'MSDx Bills'!A6:AA1505"
  }
};

// Returns the column map for a known entity, or Layout A defaults for any new entity
export const getAPColMap = (entity: string): APColMap => {
  if (AP_COL_MAPS[entity]) return AP_COL_MAPS[entity];
  // Unknown entity: Layout A (Ruby's columns), tab name derived from entity name
  const sheetTitle = `${entity} Bills`;
  const quoted = /[ ']/.test(sheetTitle) ? `'${sheetTitle.replace(/'/g, "''")}'` : sheetTitle;
  return { ...AP_COL_MAPS["Ruby's"], dataRange: `${quoted}!A5:S1504` };
};

// Fetch the list of "* Bills" tab names from the spreadsheet (for dynamic entity detection)
export const fetchAvailableAPTabs = async (
  spreadsheetId: string,
  accessToken: string
): Promise<string[]> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return [];
  try {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=sheets.properties.title`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.sheets || [])
      .map((s: any) => (s.properties?.title || "") as string)
      .filter((t: string) => /\bbills\b/i.test(t))
      .map((t: string) => t.replace(/\s*bills\s*$/i, "").trim())
      .filter((t: string) => t.length > 0);
  } catch {
    return [];
  }
};

function resolveRemarksCol(
  raw: string,
  map: APColMap
): { col: number; text: string } {
  const m = raw.match(/^\[([^\]]+)\]\s*([\s\S]*)/);
  if (!m) return { col: map.remarksCol, text: raw };
  switch (m[1]) {
    case "Payment Instructions": return { col: map.payInstCol, text: m[2] };
    case "Status 1":             return { col: map.status1Col, text: m[2] };
    default:                     return { col: map.remarksCol, text: m[2] };
  }
}

// Build a single formatted row array for one AP bill (shared by per-item and full-tab writers)
export const buildAPBillRow = (b: APBill, entity: string): any[] => {
  const map = getAPColMap(entity);
  const row: any[] = new Array(map.totalCols).fill("");

  const dueParts = b.dueDate ? b.dueDate.split("-") : [];
  row[0] = dueParts[0] || "";
  row[1] = dueParts[1] ? String(parseInt(dueParts[1])) : "";
  // col C (index 2) = Wk# is formula-driven — do not write

  row[map.vendor]      = b.vendor;
  if (map.company !== null) row[map.company] = b.company || "";
  if (map.descriptionCol !== null) row[map.descriptionCol] = b.description || "";
  if (map.categoryCol !== null) row[map.categoryCol] = b.category || "";
  if (b.invoiceNo) row[map.invoiceNo] = b.invoiceNo;       // skip col G when empty (writeSingleAPBill handles split)
  if (b.invoiceDate) row[map.invoiceDateCol] = b.invoiceDate; // skip col H when empty to preserve existing sheet value
  row[map.dueDate]        = b.dueDate;
  // Amount: if there's a partial payment, write as formula so the sheet shows the remaining balance.
  // Uses originalAmount (the true pre-payment amount) as the base so accumulated partials work correctly:
  // e.g. pay $1k then $2k → =5000-3000 → sheet displays 2000.
  // USER_ENTERED (already used by updateSheetValues) evaluates the formula.
  if (b.partialPaid && b.partialPaid > 0 && b.status !== "paid") {
    const base = b.originalAmount ?? b.amount;
    if (b.partialPayments && b.partialPayments.length > 0) {
      // Show each payment as a separate deduction: =25637.71-10000-5000
      const deductions = b.partialPayments.map(p => p.amount).join("-");
      row[map.amount] = `=${base}-${deductions}`;
    } else {
      // Fallback for older records without payment history
      row[map.amount] = `=${base}-${b.partialPaid}`;
    }
  } else if (b.status === "paid" && b.partialPaid && b.partialPaid > 0) {
    // Fully paid after partial payments — revert to original full amount on the sheet.
    // Paid Bills totals are computed from this amount column, so it must reflect the
    // true bill value, not the remaining balance from the partial-payment formula.
    row[map.amount] = b.originalAmount ?? b.amount;
  } else {
    row[map.amount] = b.amount;
  }
  row[map.paidDateCol]    = b.paidDate || "";
  if (map.methodCol !== null) row[map.methodCol] = b.method || "";
  // paytypeCol (Manual/Aut.) is formula-driven in the sheet — do not write
  // Status col: "Paid" when paid; blank for unpaid/hold (never write "UNPAID" — keep sheet clean)
  if (b.status === "paid") {
    row[map.status] = "Paid";
  }
  // unpaid → status col stays blank; hold → status col stays blank (on-hold col set below)
  if (b.inQBO) row[map.inQBO] = "TRUE";
  if (b.status === "hold") row[map.onHold] = "on hold";

  // Bill-copy Drive URL — driveViewUrlCol is null until safe empty columns are confirmed per entity
  if (b.driveViewUrl && map.driveViewUrlCol !== null && map.driveViewUrlCol !== undefined) {
    row[map.driveViewUrlCol] = b.driveViewUrl;
  }

  // Remarks routing per layout
  if (entity === "TI") {
    // Layout B: b.remarks → col O (remarksCol=14); method/payVia already written above via methodCol
    const rem = (b.remarks || b.notes || "").replace(/^\[[^\]]+\]\s*/, "").trim();
    if (rem) row[map.remarksCol] = rem;
  } else {
    // Layout A (Ruby's/MSDx): paymentInstructions → col K (remarksCol=10); status1 → col L (status1Col=11)
    const instr = (b.paymentInstructions || b.remarks || b.notes || "").replace(/^\[[^\]]+\]\s*/, "").trim();
    if (instr) row[map.remarksCol] = instr;
    // status1Col: write partial payment history regardless of paid/unpaid status
    // Format: YYYY.MM.DD - $amount (one line per payment, stacked)
    const fmtPartialAmt = (n: number) => `$${n % 1 === 0 ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const fmtPartialDate = (d: string) => d.replace(/-/g, ".");
    if (b.partialPaid && b.partialPaid > 0) {
      let partialText: string;
      if (b.partialPayments && b.partialPayments.length > 0) {
        // Each payment: YYYY.MM.DD - $amount
        partialText = b.partialPayments.map(p => `${fmtPartialDate(p.date)} - ${fmtPartialAmt(p.amount)}`).join("\n");
      } else {
        // Fallback for bills with no partialPayments history (older records)
        const dateStr = b.paidDate ? fmtPartialDate(b.paidDate) : "";
        partialText = `${dateStr} - ${fmtPartialAmt(b.partialPaid)}`.trim();
      }
      row[map.status1Col] = partialText;
    } else if (b.status !== "paid") {
      const s1 = b.status1 || "";
      if (s1) row[map.status1Col] = s1;
    }
  }

  // TI: if partial payment, also write partial history to methodCol (Payment Via col M)
  // Reuse same helpers defined above in the status1 block
  const _fmtAmt2 = (n: number) => `$${n % 1 === 0 ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const _fmtDate2 = (d: string) => d.replace(/-/g, ".");
  if (entity === "TI" && b.partialPaid && b.partialPaid > 0 && map.methodCol !== null) {
    if (b.partialPayments && b.partialPayments.length > 0) {
      row[map.methodCol] = b.partialPayments.map(p => `${_fmtDate2(p.date)} - ${_fmtAmt2(p.amount)}`).join("\n");
    } else {
      const dateStr = b.paidDate ? _fmtDate2(b.paidDate) : "";
      row[map.methodCol] = `${dateStr} - ${_fmtAmt2(b.partialPaid)}`.trim();
    }
  }

  return row;
};

/** Convert a 1-based column number to its A1 letter(s). Works for any column depth.
 *  e.g. 1→A, 26→Z, 27→AA, 39→AM, 52→AZ, 53→BA … */
export function colNumToLetter(n: number): string {
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// Compute the exact single-row range for a bill (e.g. "'Ruby''s Bills'!A5:AM5")
// Returns null if the bill has no sheet row number yet (newly added, not in sheet)
export const getAPBillSingleRowRange = (
  bill: APBill,
  entity: string
): string | null => {
  if (!bill.row || bill.row < 1) return null;
  const map = getAPColMap(entity);
  const tabPart    = map.dataRange.split("!")[0];
  const rangeBody  = map.dataRange.split("!")[1];            // e.g. "A5:AM1504"
  const dataStart  = parseInt(rangeBody.split(":")[0].replace(/\D/g, "")); // 5
  const sheetRow   = dataStart + bill.row - 1;
  const colLetter  = colNumToLetter(map.totalCols);          // 39→AM, 27→AA, 19→S …
  return `${tabPart}!A${sheetRow}:${colLetter}${sheetRow}`;
};

/** Write ONLY the Drive links cell for a bill — safe backfill that never touches other columns. */
export const writeBillDriveUrl = async (
  billRow: number,
  entity: string,
  driveViewUrl: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const map = getAPColMap(entity);
  if (map.driveViewUrlCol === null || map.driveViewUrlCol === undefined) {
    throw new Error(`No Drive links column configured for entity ${entity}`);
  }
  const tabPart   = map.dataRange.split("!")[0];
  const rangeBody = map.dataRange.split("!")[1];
  const dataStart = parseInt(rangeBody.split(":")[0].replace(/\D/g, ""));
  const sheetRow  = dataStart + billRow - 1;
  const colLetter = colNumToLetter(map.driveViewUrlCol + 1); // 0-based→1-based
  await updateSheetValues(
    spreadsheetId,
    `${tabPart}!${colLetter}${sheetRow}`,
    [[driveViewUrl]],
    accessToken
  );
};

/**
 * Save a bill's Drive link on the row that really holds that bill. The remembered row number is only a hint:
 * writing by number alone can put one bill's file on another. No single match → nothing is written.
 */
export const writeBillDriveUrlForBill = async (
  bill: { row?: number; entity: string; vendor: string; invoiceNo?: string; dueDate?: string; amount?: number; partialPaid?: number; originalAmount?: number; status?: string },
  driveViewUrl: string,
  spreadsheetId: string,
  accessToken: string
): Promise<number> => {
  const found = await resolveBillRowForLink(
    bill.entity, bill.row,
    { vendor: bill.vendor, invoiceNo: bill.invoiceNo, dueDate: bill.dueDate, amount: bill.amount == null ? undefined : billRemaining(bill), altAmount: bill.amount, paid: bill.status ? bill.status === "paid" : undefined },
    spreadsheetId, accessToken
  );
  if (!found.row) throw new Error(`Link not saved: ${found.how === "ambiguous" ? "more than one row matches" : "no row matches"} "${bill.vendor}"`);
  await writeBillDriveUrl(found.row, bill.entity, driveViewUrl, spreadsheetId, accessToken);
  return found.row;
};

export interface BillRowMatch {
  /** Relative bill row (same coordinate as APBill.row), or null when no single row matches. */
  row: number | null;
  how: "claimed" | "found" | "ambiguous" | "none";
}

/**
 * Decide which sheet row a bill-copy link may be written to. Never trusts a row number on its own: the claimed row is
 * used only if that row's vendor + due date (+ invoice # when given) match the bill; otherwise the tab is searched and a
 * row is returned only when EXACTLY ONE row matches. Guards against writing a link onto a neighbouring bill when row
 * numbers drift (inserted/removed rows, stale client data) — see the Cozzini Bros double-link found 2026-11-12.
 */
export const resolveBillRowForLink = async (
  entity: string,
  claimedRow: number | undefined,
  meta: { vendor: string; invoiceNo?: string; dueDate?: string; amount?: number | null; altAmount?: number; paid?: boolean },
  spreadsheetId: string,
  accessToken: string
): Promise<BillRowMatch> => {
  const map = getAPColMap(entity);
  const rows = await readWithQuotaRetry(() => fetchSheetValues(spreadsheetId, map.dataRange, accessToken));
  const norm = (s: any) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const wantVendor = norm(meta.vendor);
  const wantInv = norm(meta.invoiceNo);
  const wantDue = meta.dueDate ? parseDateVal(meta.dueDate) : "";
  const wantAmt = meta.amount != null ? Number(meta.amount) : NaN;
  const amountOf = (r: any[]) => Number(String(r[map.amount] ?? "").replace(/[^0-9.\-]/g, ""));
  const matches = (r: any[] | undefined): boolean => {
    if (!r || !wantVendor || norm(r[map.vendor]) !== wantVendor) return false;
    if (wantDue && parseDateVal(r[map.dueDate]) !== wantDue) return false;
    if (wantInv && norm(r[map.invoiceNo]) !== wantInv) return false;
    return true;
  };
  let cands: number[] = [];
  rows.forEach((r, i) => { if (matches(r)) cands.push(i + 1); });
  const amtOk = (n: number) => isNaN(wantAmt) || Math.abs(amountOf(rows[n - 1]) - wantAmt) < 0.01;
  // Narrow by amount, then by paid / unpaid. Each step only applies if it leaves something (a partial payment lowers
  // the amount, so amount alone must not veto a unique match). This matters when the same invoice sits on more than
  // one row (e.g. an unpaid original next to a paid copy): the claimed row must not win over a better match.
  const isPaidRow = (n: number) => ["paid", "yes", "y", "true"].includes(String(rows[n - 1][map.status] ?? "").trim().toLowerCase());
  let byAmt = cands.filter(amtOk);
  if (!byAmt.length && meta.altAmount != null) byAmt = cands.filter(n => Math.abs(amountOf(rows[n - 1]) - meta.altAmount!) < 0.01);
  if (byAmt.length) cands = byAmt;
  // Several bills share vendor / invoice / due date and none has this amount: do not guess
  else if (cands.length > 1) return { row: null, how: "ambiguous" };
  if (meta.paid !== undefined) {
    const byStatus = cands.filter(n => isPaidRow(n) === meta.paid);
    if (byStatus.length) cands = byStatus;
  }
  if (claimedRow && cands.includes(claimedRow)) return { row: claimedRow, how: "claimed" };
  if (cands.length === 1) return { row: cands[0], how: "found" };
  // Rows that are identical in every cell are interchangeable
  if (cands.length > 1 && cands.every(n => JSON.stringify(rows[n - 1]) === JSON.stringify(rows[cands[0] - 1]))) return { row: cands[0], how: "found" };
  return { row: null, how: cands.length > 1 ? "ambiguous" : "none" };
};

/** Google allows about 60 Sheets reads per minute per user. On that error wait and try again instead of failing. */
const readWithQuotaRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e: any) {
      if (i >= 3 || !/quota exceeded|429/i.test(String(e?.message || e))) throw e;
      await new Promise(r => setTimeout(r, 20_000));
    }
  }
};

// Write ONE bill to its exact sheet row — touches only that row, nothing else
export const writeSingleAPBill = async (
  bill: APBill,
  entity: string,
  spreadsheetId: string,
  accessToken: string,
  previous?: APBill
): Promise<number> => {
  // NEVER write to the remembered row number on its own: rows move when the sheet changes, and writing a bill onto the
  // wrong row destroys another bill. Find the row by what the bill looked like BEFORE this change.
  const before = previous || bill;
  const found = await resolveBillRowForLink(
    entity, bill.row,
    { vendor: before.vendor, invoiceNo: before.invoiceNo, dueDate: before.dueDate, amount: billRemaining(before), altAmount: before.amount, paid: before.status === "paid" },
    spreadsheetId, accessToken
  );
  if (!found.row) {
    throw new Error(
      found.how === "ambiguous"
        ? `More than one row in the sheet matches "${bill.vendor}", so nothing was changed. Fix the duplicate rows in the sheet.`
        : `Could not find "${bill.vendor}" in the sheet, so nothing was changed. Refresh and check.`
    );
  }
  const range = getAPBillSingleRowRange({ ...bill, row: found.row }, entity);
  if (!range) throw new Error(`Bill "${bill.vendor}" has no sheet row — use appendAPBill for new bills`);
  const map = getAPColMap(entity);
  const fullRow = buildAPBillRow(bill, entity);

  // Skip col G (invoiceNo) and/or col H (invoiceDate) when empty to preserve existing sheet values.
  // G=index 6, H=index 7 — both are optional; split the write around whichever are blank.
  const skipG = !fullRow[map.invoiceNo];
  const skipH = !fullRow[map.invoiceDateCol];
  const tabPart = range.split("!")[0];
  const rowNum  = range.match(/\d+/)?.[0];
  const colEnd  = colNumToLetter(map.totalCols); // 19→S, 23→W, 27→AA, 39→AM …

  if (skipG && skipH) {
    // Skip both G and H → write A-F, then I-end
    await Promise.all([
      updateSheetValues(spreadsheetId, `${tabPart}!A${rowNum}:F${rowNum}`, [fullRow.slice(0, 6)], accessToken),
      updateSheetValues(spreadsheetId, `${tabPart}!I${rowNum}:${colEnd}${rowNum}`, [fullRow.slice(8)], accessToken),
    ]);
  } else if (skipG) {
    // Skip G only → write A-F, then H-end
    await Promise.all([
      updateSheetValues(spreadsheetId, `${tabPart}!A${rowNum}:F${rowNum}`, [fullRow.slice(0, 6)], accessToken),
      updateSheetValues(spreadsheetId, `${tabPart}!H${rowNum}:${colEnd}${rowNum}`, [fullRow.slice(7)], accessToken),
    ]);
  } else if (skipH) {
    // Skip H only → write A-G, then I-end
    await Promise.all([
      updateSheetValues(spreadsheetId, `${tabPart}!A${rowNum}:G${rowNum}`, [fullRow.slice(0, 7)], accessToken),
      updateSheetValues(spreadsheetId, `${tabPart}!I${rowNum}:${colEnd}${rowNum}`, [fullRow.slice(8)], accessToken),
    ]);
  } else {
    await updateSheetValues(spreadsheetId, range, [fullRow], accessToken);
  }
  return found.row;
};

// Append a NEW bill as a row right after the last row with vendor data
export const appendAPBill = async (
  bill: APBill,
  entity: string,
  spreadsheetId: string,
  accessToken: string
): Promise<number> => {
  const map = getAPColMap(entity);
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid spreadsheet ID");

  const tabName = map.dataRange.split("!")[0]; // e.g. "'Ruby''s Bills'"
  const dataStart = parseInt(map.dataRange.split("!")[1].replace(/^[A-Z]+/, "")); // e.g. 5
  const vendorCol = String.fromCharCode(65 + map.vendor); // e.g. D
  const lastDataCol = colNumToLetter(map.totalCols); // e.g. S (19), AA (27), AM (39)

  // Read only the vendor column to find the last row that actually has bill data
  const vendorRange = `${tabName}!${vendorCol}${dataStart}:${vendorCol}`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(vendorRange)}?majorDimension=ROWS`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!readRes.ok) throw new Error(`Failed to read vendor column: ${readRes.status}`);
  const readData = await readRes.json();
  const vendorRows: any[][] = readData.values || [];
  const nextRow = dataStart + vendorRows.length; // first empty row after last bill
  // bill.row is RELATIVE to the table start (row 1 = dataStart) — every later write does dataStart + row - 1.
  // Returning the absolute sheet row here made edits/attachments land (dataStart-1) rows away = a duplicate.
  const billRowOf = (sheetRow: number) => sheetRow - dataStart + 1;

  // Write the new bill directly to that row
  const writeRange = `${tabName}!A${nextRow}:${lastDataCol}${nextRow}`;
  await updateSheetValues(spreadsheetId, writeRange, [buildAPBillRow(bill, entity)], accessToken);
  // Return the row number so callers can store it on the bill for future writes

  // Add checkbox validation to the inQBO cell of the new row
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=sheets.properties`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) return billRowOf(nextRow);
  const meta = await metaRes.json();
  const tabTitle = tabName.replace(/^'|'$/g, "").replace(/''/g, "'");
  const sheetMeta = (meta.sheets || []).find((s: any) => s.properties?.title === tabTitle);
  if (!sheetMeta) return billRowOf(nextRow);

  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}:batchUpdate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [{
        setDataValidation: {
          range: { sheetId: sheetMeta.properties.sheetId, startRowIndex: nextRow - 1, endRowIndex: nextRow, startColumnIndex: map.inQBO, endColumnIndex: map.inQBO + 1 },
          rule: { condition: { type: "BOOLEAN" }, strict: true, showCustomUi: true }
        }
      }]
    })
  });
  return billRowOf(nextRow);
};

// Append MANY new bills in one go: a single read to find the first empty row, ONE contiguous
// write for every bill, and ONE checkbox-validation call spanning the block. Looping
// appendAPBill instead would race — each call independently reads "the next empty row," so
// concurrent calls all pick the same row and overwrite each other — and burns ~4 API
// requests per bill. Returns each bill's sheet row (same order as the input).
export const appendAPBillsBatch = async (
  bills: APBill[],
  entity: string,
  spreadsheetId: string,
  accessToken: string
): Promise<number[]> => {
  if (bills.length === 0) return [];
  const map = getAPColMap(entity);
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid spreadsheet ID");

  const tabName = map.dataRange.split("!")[0];
  const dataStart = parseInt(map.dataRange.split("!")[1].replace(/^[A-Z]+/, ""));
  const vendorCol = String.fromCharCode(65 + map.vendor);
  const lastDataCol = colNumToLetter(map.totalCols);

  const vendorRange = `${tabName}!${vendorCol}${dataStart}:${vendorCol}`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(vendorRange)}?majorDimension=ROWS`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!readRes.ok) throw new Error(`Failed to read vendor column: ${readRes.status}`);
  const readData = await readRes.json();
  const firstRow = dataStart + ((readData.values || []) as any[][]).length;
  const lastRow = firstRow + bills.length - 1;
  const rows = bills.map((_, i) => firstRow + i);
  const billRowOf = (sheetRow: number) => sheetRow - dataStart + 1; // relative to the table start, see appendAPBill

  const writeRange = `${tabName}!A${firstRow}:${lastDataCol}${lastRow}`;
  await updateSheetValues(spreadsheetId, writeRange, bills.map((b) => buildAPBillRow(b, entity)), accessToken);

  // Checkbox validation on the inQBO cell of every new row. Non-fatal if it fails — the data is written.
  try {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=sheets.properties`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      const tabTitle = tabName.replace(/^'|'$/g, "").replace(/''/g, "'");
      const sheetMeta = (meta.sheets || []).find((s: any) => s.properties?.title === tabTitle);
      if (sheetMeta) {
        await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}:batchUpdate`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            requests: [{
              setDataValidation: {
                range: { sheetId: sheetMeta.properties.sheetId, startRowIndex: firstRow - 1, endRowIndex: lastRow, startColumnIndex: map.inQBO, endColumnIndex: map.inQBO + 1 },
                rule: { condition: { type: "BOOLEAN" }, strict: true, showCustomUi: true }
              }
            }]
          })
        });
      }
    }
  } catch { /* validation is cosmetic */ }
  return rows.map(billRowOf);
};

// Delete a bill's row from the sheet (removes the row, shifting rows above down)
export const clearSingleAPBill = async (
  bill: APBill,
  entity: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (!bill.row || bill.row < 1) return; // new bill that was never synced
  const map = getAPColMap(entity);
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return;

  // NEVER delete a row by its remembered number alone. Deleting a row shifts every row below it up by one, and the
  // portal's remembered row numbers of the other bills do not move with it (the MedBridge delete on 2026-12-16 removed
  // the IFPS row underneath instead, so MedBridge "came back"). Re-read the tab and only delete the row whose vendor,
  // due date and invoice # match this bill; if no single row matches, delete nothing and say so.
  const found = await resolveBillRowForLink(
    entity, bill.row,
    { vendor: bill.vendor, invoiceNo: bill.invoiceNo, dueDate: bill.dueDate, amount: billRemaining(bill), altAmount: bill.amount, paid: bill.status === "paid" },
    spreadsheetId, accessToken
  );
  if (!found.row) {
    throw new Error(
      found.how === "ambiguous"
        ? `More than one row in the sheet matches "${bill.vendor}", so nothing was deleted. Delete it in the sheet or refresh and try again.`
        : `Could not find "${bill.vendor}" in the sheet (it may already be gone or moved), so nothing was deleted. Refresh and check.`
    );
  }
  const billRow = found.row;
  const target: APBill = { ...bill, row: billRow };

  const dataStart = parseInt(map.dataRange.split("!")[1].replace(/^[A-Z]+/, ""));
  const sheetRowNumber = dataStart + billRow - 1; // 1-indexed sheet row
  const rowIndex = sheetRowNumber - 1;             // 0-indexed for API

  // Fetch sheet metadata to get the numeric sheetId for the tab
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=sheets.properties`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) {
    // Fallback: blank the row content
    const range = getAPBillSingleRowRange(target, entity);
    if (range) await updateSheetValues(spreadsheetId, range, [new Array(map.totalCols).fill("")], accessToken);
    return;
  }
  const meta = await metaRes.json();
  const tabTitle = map.dataRange.split("!")[0].replace(/^'|'$/g, "").replace(/''/g, "'");
  const sheetMeta = (meta.sheets || []).find((s: any) => s.properties?.title === tabTitle);
  if (!sheetMeta) {
    const range = getAPBillSingleRowRange(target, entity);
    if (range) await updateSheetValues(spreadsheetId, range, [new Array(map.totalCols).fill("")], accessToken);
    return;
  }

  const deleteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}:batchUpdate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: [{
          deleteDimension: {
            range: {
              sheetId: sheetMeta.properties.sheetId,
              dimension: "ROWS",
              startIndex: rowIndex,
              endIndex: rowIndex + 1
            }
          }
        }]
      })
    }
  );
  if (!deleteRes.ok) {
    const errBody = await deleteRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Delete row failed (${deleteRes.status})`);
  }
};

// --- Generic per-item row helper for non-AP modules ---
// Parses a range string like "'Sheet'!A2:L500" or "Sheet1!A1:J100"
// and computes the targeted range for a single item (by its row within the fetched data).
// itemRowInRange: 1-indexed row number within the fetched range (e.g. row 1 = first row incl. header,
//                row 2 = first data row when header is at row 1).
export const computeSingleItemRange = (
  mappingRange: string,
  itemRowInRange: number,
  numCols: number
): string | null => {
  if (!mappingRange || itemRowInRange < 1) return null;
  // Extract tab part and cell range (handles both plain and quoted tab names)
  const bangIdx = mappingRange.indexOf("!");
  if (bangIdx === -1) return null;
  const tabPart = mappingRange.slice(0, bangIdx);
  const cellRange = mappingRange.slice(bangIdx + 1); // e.g. "A2:L500"
  const startMatch = cellRange.match(/^([A-Za-z]+)(\d+)/);
  if (!startMatch) return null;
  const rangeStartRow = parseInt(startMatch[2], 10);
  const absoluteRow = rangeStartRow + itemRowInRange - 1;
  const endColLetter = String.fromCharCode(64 + numCols); // 1→A, 12→L, 9→I
  return `${tabPart}!A${absoluteRow}:${endColLetter}${absoluteRow}`;
};

// Write a single bank account to its exact sheet row (only touches that row).
// Sheet layout: col A=Entity, col B=Bank/Account, col C=Balance, col D=Yesterday, col E=Updated
export const writeSingleBankAccount = async (
  account: BankAccount,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (!account.row) return;
  const row: any[] = new Array(5).fill("");
  row[0] = account.entity;            // col A: entity
  row[1] = account.bank;              // col B: bank/account name
  row[2] = account.balance;           // col C: current balance
  row[3] = account.yesterday ?? "";   // col D: yesterday balance
  row[4] = account.asOf;             // col E: last updated date
  const range = computeSingleItemRange(mappingRange, account.row, 5);
  if (!range) return;
  await updateSheetValues(spreadsheetId, range, [row], accessToken);
};

// Append a new bank account row at the end of the sheet tab.
// Sheet layout: col A=Entity, col B=Bank/Account, col C=Balance, col D=Yesterday, col E=Updated
export const appendBankAccount = async (
  account: BankAccount,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const row: any[] = new Array(5).fill("");
  row[0] = account.entity;            // col A: entity
  row[1] = account.bank;              // col B: bank/account name
  row[2] = account.balance;           // col C: current balance
  row[3] = account.yesterday ?? "";   // col D: yesterday balance
  row[4] = account.asOf;             // col E: last updated date
  await appendSheetValues(spreadsheetId, `${tabPart}!A:A`, [row], accessToken);
};

// Loans tab due dates read like "17th of the month" — turn a picked date (or day number) into that wording.
const loanDueText = (v: any): string => {
  const raw = String(v ?? "").trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/) || raw.match(/^(\d{1,2})$/);
  const day = m ? Number(m.length === 4 ? m[3] : m[1]) : 0;
  if (!day || day > 31) return raw;
  const suf = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] || "th";
  return day + suf + " of the month";
};

// ── Loan / credit-card rows: edit and delete ─────────────────────────────────────────────────────────────────────
// Loans tab: B Company, C Bank (lender), D Amount, E Due Date, F Last Updated (header on row 3, column A empty).
// Credit Cards tab: A Company, B Card Name, C Cut Off, D Due Date, E Amount, F Last Updated (header on row 3).
// Rows are located by re-reading the tab and matching the item's name, never from a remembered row number, because
// people also edit these tabs by hand. Zero or several matches abort the change instead of guessing.
const isCardLoan = (l: Loan) => /credit card/i.test(l.purpose || "");
const cleanLoanName = (name: string) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
const sameEntity = (a: string, b: string) => {
  const x = String(a || "").trim().toLowerCase(), y = String(b || "").trim().toLowerCase();
  return x === y || (/^ruby/.test(x) && /^ruby/.test(y));
};

/** Re-read the tab and return the 1-indexed sheet row that holds this loan/card, or throw. */
const findLoanSheetRow = async (loan: Loan, spreadsheetId: string, accessToken: string): Promise<{ row: number; tab: string }> => {
  const card = isCardLoan(loan);
  const tab = card ? "Credit Cards" : "Loans";
  const rows = await fetchSheetValues(spreadsheetId, `'${tab}'!A1:F300`, accessToken);
  const nameIdx = card ? 1 : 2, coIdx = card ? 0 : 1;
  const want = cleanLoanName(loan.lender).toLowerCase();
  const hits: number[] = [];
  rows.forEach((r: any[], i: number) => {
    if (i < 3) return; // header lives on row 3; nothing above it is data
    const nm = String(r?.[nameIdx] ?? "").trim().toLowerCase();
    if (nm && nm === want && !/^(bank|card name)$/.test(nm)) hits.push(i);
  });
  let pick = hits;
  if (pick.length > 1) {
    const byCo = hits.filter(i => { const co = String(rows[i]?.[coIdx] ?? "").trim(); return !co || sameEntity(co, loan.entity); });
    if (byCo.length >= 1) pick = byCo;
  }
  if (pick.length !== 1) {
    const e: any = new Error(pick.length === 0
      ? `Couldn't find "${cleanLoanName(loan.lender)}" on the ${tab} tab (renamed or removed in the sheet?). Nothing was changed there.`
      : `"${cleanLoanName(loan.lender)}" appears ${pick.length} times on the ${tab} tab, so I can't tell which row to change. Nothing was changed there.`);
    e.loanRowError = true;
    throw e;
  }
  return { row: pick[0] + 1, tab };
};

/** Edit one loan/card row in place. `prev` is the item as it was before the edit (used to find the row). */
export const writeSingleLoan = async (
  prev: Loan,
  next: Loan,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const { row, tab } = await findLoanSheetRow(prev, spreadsheetId, accessToken);
  const name = cleanLoanName(next.lender);
  const due = loanDueText(next.nextPay);
  if (isCardLoan(next)) {
    await updateSheetValues(spreadsheetId, `'${tab}'!A${row}:B${row}`, [[next.entity, name]], accessToken);
    if (due) await updateSheetValues(spreadsheetId, `'${tab}'!D${row}`, [[due]], accessToken);
    await updateSheetValues(spreadsheetId, `'${tab}'!E${row}`, [[next.monthly]], accessToken);
    if (next.cutOff) await updateSheetValues(spreadsheetId, `'${tab}'!C${row}`, [[loanDueText(next.cutOff)]], accessToken);
  } else {
    await updateSheetValues(spreadsheetId, `'${tab}'!B${row}:D${row}`, [[next.entity, name, next.monthly]], accessToken);
    if (due) await updateSheetValues(spreadsheetId, `'${tab}'!E${row}`, [[due]], accessToken);
  }
};

/** Clear (never delete) a loan/card row's data cells so every other item's row number stays valid. */
export const clearSingleLoan = async (
  loan: Loan,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");
  const { row, tab } = await findLoanSheetRow(loan, spreadsheetId, accessToken);
  const range = isCardLoan(loan) ? `'${tab}'!A${row}:E${row}` : `'${tab}'!B${row}:E${row}`;
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(range)}:clear`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets Clear Failed (${res.status})`);
  }
  bumpApiCounter("write");
};

// Append a new loan row under the existing table. The Loans tab keeps its data in columns B:F (column A is empty),
// so the append must target B:F — targeting A:A made Sheets find no table and write at row 1 over the top of the tab.
export const appendLoan = async (
  loan: Loan,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const cleanLender = loan.lender.replace(/\s*\([^)]*\)\s*$/, "").trim();
  // Credit cards live on their own tab: A company, B card name, C cut-off, D due date, E amount, F last updated.
  if (/credit card/i.test(loan.purpose || "")) {
    await appendSheetValues(spreadsheetId, "'Credit Cards'!A:F", [[loan.entity, cleanLender, loan.cutOff ? loanDueText(loan.cutOff) : "", loanDueText(loan.nextPay), loan.monthly, ""]], accessToken);
    return;
  }
  const row: any[] = [loan.entity, cleanLender, loan.monthly, loanDueText(loan.nextPay), ""];
  await appendSheetValues(spreadsheetId, tabPart + "!B:F", [row], accessToken);
};

// 0-indexed column number → A1-notation column letter (A=0, Z=25, AA=26, …)
const zeroIdxColLetter = (c: number): string => {
  let n = c + 1;
  let result = "";
  while (n > 0) {
    n--;
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26);
  }
  return result;
};

// Column indices (0-based) for each month — generated from the same pattern as the fetcher.
const AR_MONTH_COLS: Record<string, { invCol: number; appCol: number; senCol: number; payCol: number; remCol: number }> = (() => {
  const names = ["March","April","May","June","July","August","September","October","November","December"];
  const map: Record<string, { invCol: number; appCol: number; senCol: number; payCol: number; remCol: number }> = {};
  // March has no Invoice/Approval/Sent/Payment checkbox columns on the sheet — data only (amount + remarks)
  map["March"] = { invCol: -1, appCol: -1, senCol: -1, payCol: -1, remCol: 12 };
  let prevAmt = 14;
  for (let i = 1; i < names.length; i++) {
    const b = prevAmt + 1;
    map[names[i]] = { invCol: b, appCol: b+2, senCol: b+4, payCol: b+6, remCol: b+8 };
    prevAmt = b + 10;
  }
  return map;
})();

// Write a single AR item back to its exact cells in the horizontal AR Dashboard Data sheet.
export const writeSingleARItem = async (
  item: ARItem,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (!item.row) return;
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : "'AR Dashboard Data'";
  const mCfg = AR_MONTH_COLS[item.month];
  if (!mCfg) return;
  const sheetRow = item.row;
  const updates: Promise<any>[] = [];
  const writeCell = (colIdx: number, val: any) => {
    if (colIdx < 0) return;
    const cl = zeroIdxColLetter(colIdx);
    updates.push(updateSheetValues(spreadsheetId, `${tabPart}!${cl}${sheetRow}`, [[val]], accessToken));
  };
  writeCell(mCfg.invCol, item.invoice ? "TRUE" : "FALSE");
  writeCell(mCfg.appCol, item.approval ? "TRUE" : "FALSE");
  writeCell(mCfg.senCol, item.sent ? "TRUE" : "FALSE");
  writeCell(mCfg.payCol, item.payment ? "TRUE" : "FALSE");
  writeCell(mCfg.remCol, item.remarks || "");
  await Promise.all(updates);
};

// Append a new AR item row.
export const appendARItem = async (
  item: ARItem,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const dataRow = [
    item.entity, item.customer, item.description, item.amount, item.dueDate,
    item.month, item.occurrence,
    item.invoice ? "TRUE" : "FALSE",
    item.approval ? "TRUE" : "FALSE",
    item.sent ? "TRUE" : "FALSE",
    item.payment ? "TRUE" : "FALSE",
    item.remarks
  ];
  await appendSheetValues(spreadsheetId, `${tabPart}!A:A`, [dataRow], accessToken);
};

// Write a single bank statement to its exact sheet row.
// Sheet column order: A=Period, B=Entity, C=BankName, D=Occurrence,
//                     E=Remarks, F=StatementDate, G=RequestDate,
//                     H=Downloaded, I=DownloadedAt, J=CutOffDate
export const writeSingleStatement = async (
  statement: BankStatement,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (!statement.rowIndex) return;
  const row: any[] = [
    statement.period,
    statement.entity,
    statement.bankName,
    statement.occurrence,
    statement.remarks || "",
    statement.statementDate || "",
    statement.requestDate || "",
    statement.downloaded ? "TRUE" : "FALSE",
    statement.downloadedAt || "",
    statement.cutOffDate || "",
  ];
  const range = computeSingleItemRange(mappingRange, statement.rowIndex, 10);
  if (!range) return;
  await updateSheetValues(spreadsheetId, range, [row], accessToken);
};

// Append a new statement row.
export const appendStatement = async (
  statement: BankStatement,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const row: any[] = [
    statement.period,
    statement.entity,
    statement.bankName,
    statement.occurrence,
    statement.remarks || "",
    statement.statementDate || "",
    statement.requestDate || "",
    statement.downloaded ? "TRUE" : "FALSE",
    statement.downloadedAt || "",
    statement.cutOffDate || "",
  ];
  await appendSheetValues(spreadsheetId, `${tabPart}!A:A`, [row], accessToken);
};

// Append multiple statement rows in ONE API call (avoids rate-limit failures from
// 19 simultaneous single-row appends when Generate Monthly is used).
export const appendStatementsBatch = async (
  statements: BankStatement[],
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (statements.length === 0) return;
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const rows = statements.map(st => [
    st.period,
    st.entity,
    st.bankName,
    st.occurrence,
    st.remarks || "",
    st.statementDate || "",
    st.requestDate || "",
    st.downloaded ? "TRUE" : "FALSE",
    st.downloadedAt || "",
    st.cutOffDate || "",
  ]);
  await appendSheetValues(spreadsheetId, `${tabPart}!A:A`, rows, accessToken);
};

// Backfill the Cut-Off Date (col J) for existing statement rows in ONE API call — used to
// repair rows that were auto-generated before the column existed, without re-appending them.
export const updateStatementCutOffDatesBatch = async (
  updates: Array<{ rowIndex: number; cutOffDate: string }>,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  if (updates.length === 0) return;
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const cellRange = bangIdx !== -1 ? mappingRange.slice(bangIdx + 1) : "";
  const startMatch = cellRange.match(/^([A-Za-z]+)(\d+)/);
  const rangeStartRow = startMatch ? parseInt(startMatch[2], 10) : 1;
  const data = updates.map(u => ({
    range: `${tabPart}!J${rangeStartRow + u.rowIndex - 1}`,
    values: [[u.cutOffDate]],
  }));
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values:batchUpdate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data }),
    }
  );
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets Batch Update Failed (${res.status})`);
  }
  bumpApiCounter("write");
};

// Delete a statement entry in the SHEET: put "DELETED <date> <who>" in column K of its row (and a
// header in K1). The row itself can't be removed or blanked-and-shifted: the reference table
// (cols N–T) shares these rows. Readers hide DELETED rows, and the auto-generator skips them, so
// the entry stays gone for everyone on every sync. To undo, clear that K cell.
export const markStatementDeleted = async (
  statement: BankStatement,
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string,
  who: string
): Promise<void> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) throw new Error("Invalid or empty Google Spreadsheet ID");
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const cellRange = bangIdx !== -1 ? mappingRange.slice(bangIdx + 1) : "";
  const startMatch = cellRange.match(/^([A-Za-z]+)(\d+)/);
  const rangeStartRow = startMatch ? parseInt(startMatch[2], 10) : 1;
  const hdr = { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" };

  let sheetRow = statement.rowIndex ? rangeStartRow + statement.rowIndex - 1 : 0;
  if (!sheetRow) {
    // Added this session, so its row number isn't known yet — find it by its details
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(`${tabPart}!A:K`)}`, { headers: hdr });
    if (!r.ok) throw new Error(`Google Sheets read failed (${r.status})`);
    bumpApiCounter("read");
    const rows: string[][] = (await r.json()).values || [];
    const idx = rows.findIndex((row, i) => i > 0
      && String(row[2] || "").trim() === statement.bankName
      && String(row[3] || "").trim() === statement.occurrence
      && String(row[5] || "").trim() === (statement.statementDate || "")
      && !/^deleted/i.test(String(row[10] || "")));
    if (idx < 0) throw new Error("This entry wasn't found in the sheet (it may already be deleted).");
    sheetRow = idx + 1;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values:batchUpdate`, {
    method: "POST",
    headers: hdr,
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: [
        { range: `${tabPart}!K1`, values: [["Portal Row Status"]] },
        { range: `${tabPart}!K${sheetRow}`, values: [[`DELETED ${stamp} ${who}`.trim()]] },
      ],
    }),
  });
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `Google Sheets Delete Failed (${res.status})`);
  }
  bumpApiCounter("write");
};

// A full "push statements to sheet" rewrites the log rows in a compacted order (deleted entries
// are simply not written back), so any DELETED markers in col K would then sit beside the wrong
// rows and hide valid entries. Clear them as part of that push.
export const clearStatementDeleteMarkers = async (
  mappingRange: string,
  spreadsheetId: string,
  accessToken: string
): Promise<void> => {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return;
  const bangIdx = mappingRange.indexOf("!");
  const tabPart = bangIdx !== -1 ? mappingRange.slice(0, bangIdx) : mappingRange;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodeURIComponent(`${tabPart}!K2:K3000`)}:clear`,
    { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: "{}" }
  );
  if (!res.ok) throw new Error(`Could not clear delete markers (${res.status})`);
  bumpApiCounter("write");
};

/**
 * Formats AP bills for a single entity tab into the correct sheet column layout.
 * Returns ONLY data rows (no header) — caller writes to the entity-specific range
 * that preserves the sheet's existing summary/header rows above.
 * Pads with blank rows up to MAX_DATA_ROWS to clear any stale data from prior syncs.
 * Use this only for a full-tab sync (DataSync page). For edits, use writeSingleAPBill.
 */
const MAX_AP_ROWS = 1500;

export const formatAPSheetRowsForTab = (
  bills: APBill[],
  entity: string
): any[][] => {
  const map = getAPColMap(entity);
  const dataRows: any[][] = bills.slice(0, MAX_AP_ROWS).map((b) => buildAPBillRow(b, entity));

  // Pad with blank rows so stale rows from a previous (larger) dataset are cleared
  const blank = new Array(map.totalCols).fill("");
  while (dataRows.length < MAX_AP_ROWS) dataRows.push([...blank]);

  return dataRows;
};

/** Returns the per-entity data range (for use in updateSheetValues). */
export const getAPTabRange = (entity: string): string =>
  getAPColMap(entity).dataRange;

export const formatBankSheetRows = (accounts: BankAccount[]): any[][] => {
  // Sheet layout: col A=Entity, col B=Bank/Account, col C=Balance, col D=Yesterday, col E=Updated
  return accounts.map((a) => {
    const row: any[] = new Array(5).fill("");
    row[0] = a.entity;              // col A: entity
    row[1] = a.bank;                // col B: account/bank name
    row[2] = a.balance;             // col C: current balance
    row[3] = a.yesterday ?? "";     // col D: yesterday balance
    row[4] = a.asOf;                // col E: last updated date
    return row;
  });
};

export const formatLoanSheetRows = (loans: Loan[]): any[][] => {
  // Live reader (liveSheetsFetcher): col1=entity, col2=lender, col3=monthly, col4=nextPay
  // Portal stores lender as "Bank Name (Entity)" — strip the "(Entity)" suffix before writing back.
  return loans.map((l) => {
    const row: any[] = new Array(5).fill("");
    const cleanLender = l.lender.replace(/\s*\([^)]*\)\s*$/, "").trim();
    row[1] = l.entity;    // col 1: entity name (reader: entityRaw = row[1] || row[0])
    row[2] = cleanLender; // col 2: lender name (reader: lender = row[2] || row[1])
    row[3] = l.monthly;   // col 3: monthly payment amount (reader: amountVal = row[3])
    row[4] = l.nextPay;   // col 4: next payment date (reader: dueDate = row[4])
    return row;
  });
};

export const formatARSheetRows = (items: ARItem[]): any[][] => {
  const header = ["Entity", "Customer", "Description", "Amount", "Due Date", "Month", "Occurrence", "Invoice Created", "Approval Received", "Sent to Customer", "Payment Received", "Remarks"];
  const rows = items.map((i) => [
    i.entity,
    i.customer,
    i.description,
    i.amount,
    i.dueDate,
    i.month,
    i.occurrence,
    i.invoice ? "TRUE" : "FALSE",
    i.approval ? "TRUE" : "FALSE",
    i.sent ? "TRUE" : "FALSE",
    i.payment ? "TRUE" : "FALSE",
    i.remarks
  ]);
  return [header, ...rows];
};

export const formatStatementSheetRows = (statements: BankStatement[]): any[][] => {
  // Sheet column order: A=Period, B=Entity, C=BankName, D=Occurrence,
  //                     E=Remarks, F=StatementDate, G=RequestDate,
  //                     H=Downloaded, I=DownloadedAt, J=CutOffDate
  const header = ["Period", "Entity", "Bank Name", "Occurrence", "Remarks", "Statement Date", "Request Date", "Downloaded", "Downloaded Timestamp", "Cut-Off Date"];
  const rows = statements.map((s) => [
    s.period,
    s.entity,
    s.bankName,
    s.occurrence,
    s.remarks || "",
    s.statementDate || "",
    s.requestDate || "",
    s.downloaded ? "TRUE" : "FALSE",
    s.downloadedAt || "",
    s.cutOffDate || "",
  ]);
  return [header, ...rows];
};

export const parsePayrollSheetRows = (rows: any[][]): PayrollPivot => {
  if (!rows || rows.length <= 1) return {};
  const headers = rows[0].map((h) => String(h || "").toLowerCase().trim());

  let companyIdx = headers.findIndex((h) => /company|entity|business|branch/i.test(h));
  let jobIdx = headers.findIndex((h) => /job|employee|role|worker|person|name|staff/i.test(h));
  let subCatIdx = headers.findIndex((h) => /subcat|category|type|pay_type|item|description/i.test(h));
  let hoursIdx = headers.findIndex((h) => /hour|hrs|time|logged/i.test(h));
  let amtIdx = headers.findIndex((h) => /amount|amt|gross|pay|total|earning|\$/i.test(h));

  const pivot: PayrollPivot = {};
  const dataRows = rows.slice(1);

  dataRows.forEach((row) => {
    if (!row || row.length === 0 || row.every((c) => !c || String(c).trim() === "")) return;
    
    let rawCompany = companyIdx !== -1 ? String(row[companyIdx] || "") : "";
    if (!rawCompany) {
      for (let c = 0; c < Math.min(3, row.length); c++) {
        const val = String(row[c] || "").trim();
        if (/ruby|ti|msdx|curcumin/i.test(val)) {
          rawCompany = val;
          break;
        }
      }
    }
    const company = normalizeEntityName(rawCompany, "TI");

    const job = jobIdx !== -1 && row[jobIdx] ? String(row[jobIdx]).trim() : String(row[1] || row[0] || "General Payroll").trim();
    const subCat = subCatIdx !== -1 && row[subCatIdx] ? String(row[subCatIdx]).trim() : String(row[2] || "Gross Pay").trim();

    const hrsStr = hoursIdx !== -1 && row[hoursIdx] ? String(row[hoursIdx]).replace(/[^0-9.-]+/g, "") : "0";
    const amtStr = amtIdx !== -1 && row[amtIdx] ? String(row[amtIdx]).replace(/[^0-9.-]+/g, "") : "0";
    const hours = parseFloat(hrsStr) || 0;
    const amount = parseFloat(amtStr) || 0;

    if (!pivot[company]) pivot[company] = {};
    if (!pivot[company][job]) pivot[company][job] = {};
    if (!pivot[company][job][subCat]) {
      pivot[company][job][subCat] = { hours: 0, amount: 0 };
    }
    pivot[company][job][subCat].hours += hours;
    pivot[company][job][subCat].amount += amount;
  });

  return pivot;
};

export const formatPayrollSheetRows = (pivot: PayrollPivot): any[][] => {
  const header = ["Company", "Job / Role", "SubCategory", "Total Hours", "Total Amount"];
  const rows: any[][] = [];

  Object.entries(pivot).forEach(([company, jobs]) => {
    Object.entries(jobs).forEach(([job, subCats]) => {
      Object.entries(subCats).forEach(([subCat, val]) => {
        rows.push([company, job, subCat, val.hours, val.amount]);
      });
    });
  });

  return [header, ...rows];
};

// ── Meeting Notes / Quick Notes sheet sync ───────────────────────────────────
// Tab column layout (0-indexed):
//   A(0)=ID  B(1)=Created  C(2)=WeekLabel  D(3)=WeekStart
//   E(4)=Company  F(5)=Vendor  G(6)=NoteText  H(7)=Done  I(8)=LastUpdated

export const buildNoteRow = (note: DashboardNote): any[] => {
  // Strip the "qn-" prefix to get the raw sheet ID value
  const rawId = note.id.replace(/^qn-/, "");
  const today = new Date().toISOString().split("T")[0];
  // GAS convention: Column F = vendor/subject (= note title), Column G = body/instructions (= note.content)
  // note.title holds the vendor/subject; note.content holds the instruction body.
  const vendor  = note.vendorName || note.title || "";
  const company = note.entity || "";
  const noteBody = note.content?.trim() || "";
  return [
    rawId,
    note.createdAt  || today,
    note.weekLabel  || note.category || "",
    note.createdAt  || today,
    company,   // Column E — Company/Entity
    vendor,    // Column F — Vendor/Subject (= note title)
    noteBody,  // Column G — NoteText/Instructions body
    note.status === "done" ? "TRUE" : "FALSE",
    note.completedAt || (note.status === "done" ? today : ""),
  ];
};

/** Append a new note row at the end of the tab's data. */
export const appendNoteToSheet = async (
  note: DashboardNote,
  spreadsheetId: string,
  token: string,
  tabName = "Meeting Notes"
): Promise<void> => {
  await appendSheetValues(spreadsheetId, `'${tabName}'!A:I`, [buildNoteRow(note)], token);
};

/** Overwrite the note at its exact sheet row; falls back to append if row is unknown. */
export const writeSingleNote = async (
  note: DashboardNote,
  spreadsheetId: string,
  token: string,
  tabName = "Meeting Notes"
): Promise<void> => {
  if (!note.row) {
    await appendNoteToSheet(note, spreadsheetId, token, tabName);
    return;
  }
  const range = `'${tabName}'!A${note.row}:I${note.row}`;
  await updateSheetValues(spreadsheetId, range, [buildNoteRow(note)], token);
};

/** Clear a note row (soft-delete — empties the cells, row stays). */
export const clearNoteRow = async (
  rowNum: number,
  spreadsheetId: string,
  token: string,
  tabName = "Meeting Notes"
): Promise<void> => {
  const range = `'${tabName}'!A${rowNum}:I${rowNum}`;
  await updateSheetValues(spreadsheetId, range, [["", "", "", "", "", "", "", "", ""]], token);
};
