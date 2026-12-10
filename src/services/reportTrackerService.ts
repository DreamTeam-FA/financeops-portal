/**
 * reportTrackerService.ts
 *
 * Logic + Google Sheets/Drive I/O for the Report Tracker page.
 *
 * SOURCE OF TRUTH: the Google Sheet "FinanceOps Report Tracker (Portal Data)".
 *   - "Checks" tab : period_key | step_key | done | updated_at | updated_by
 *   - "Tasks"  tab : id | title | due | done | notes | deleted | updated_at | updated_by
 *   - "Log"    tab : timestamp | user | period_key | step_key | done   (append-only audit)
 * Nothing about check state / tasks lives in the server JSON. localStorage is never read
 * back as truth; the page re-reads the sheet on load, on Refresh, and every few minutes.
 *
 * Auto-checks are READ-ONLY against the report sheets / Drive (they never write there).
 * All schedule math is Philippine Time (UTC+8, no DST).
 */

import { ENTITY_COLORS, getEntityHex } from "../utils/entityColors";

/**
 * Report cards follow the portal's entity colours:
 *  - FTA and Toast Recon are Ruby's  → shared palette (utils/entityColors)
 *  - CPRO Weekly / Monthly           → the CurcuminPRO amber used by the sidebar entry (#f59e0b / amber-500)
 */
export const RUBYS_HEX = getEntityHex("Ruby's");
export const RUBYS_TEXT_HEX = ENTITY_COLORS["Ruby's"].textHex;
export const MSDX_HEX = getEntityHex("MSDx");
export const MSDX_TEXT_HEX = ENTITY_COLORS["MSDx"].textHex;
export const CPRO_HEX = "#f59e0b";
export const CPRO_TEXT_HEX = "#f59e0b";

// ─── IDs & URLs ──────────────────────────────────────────────────────────────

export const TRACKER_SHEET_ID = "1Olhac_V3mrzDVL7GFs4E3DN5uwscVR91g26zMFILml0";
export const TRACKER_SHEET_URL = `https://docs.google.com/spreadsheets/d/${TRACKER_SHEET_ID}/edit`;

export const SRC = {
  ftaSheet:       "1FvscPcijHOZHDj6G_VGCeYa9WI_HPMnwlmTkLSxGOo4", // Feeding the Athletes - Orders
  toastRecon:     "1cTKsnNSm6VzNnXYlQUyXbHSEt7Odx0VtAAk1Dcpy_aM", // Toast Recon
  shamrockRecon:  "12-Ch7g4C9HvbwotcB3ebvX64fhUTzlx-I_sfLdbIN_M", // Shamrock Recon (Raw tab = Shamrock invoice + credit exports)
  toastPayroll:   "1_EpUCH1toonrhfhlFy0n31b6wuYq0trALG328eq8_F8", // Toast Payroll Audit (PAYROLL DATA with SSNs: only raw column B check dates and the tab names are ever read)
  amazonSales:    "1UK1n3sTGYpg5j7TdidpMH5HxYOtwKks5gckMWMui_XQ", // CPRO Amazon Sales report
  salesAllTime:   "1Vd_QvQHxuaibBW8BZt5EMZzHKDcztqXLqBNTH5DpROY", // CPRO SALES ALL TIME
  adSpend:        "1RoYMLak4KUTglvUuKNDgQ4MoAuPB4q1Cnyy33zfHcWU", // CPRO Ad Spend
  webStorage:     "1H-p3QiiADLjJ2ayNemwQZnSMvGfQjlB_5bXIRk7PWKs", // CPRO Website & Storage (tab titles + first rows read-only)
  brandPayout:    "1WvEhME2946z-XQiuG0pTnurKvN_xCPbso3ahAAvZTTU", // CPRO Brand Payout Sheet (Payout Summary rows read-only)
  hub:            "1wg2ESvNe7v9itWpsZOXiqqLSBRHnpdsZdZcNGrOE8RE", // #CURCUMINPRO HUB
  usuFolder:      "1mqy0QiNBkYuR5Lwn7Us0-ztGeu2pNMOc",            // Invoices / USU
  msdxDashboard:  "1xusXKDid7q45dPcE6ZAHneGP1ViHPSdkQmS8Jkj2TLY", // MSDx Dashboard data sheet (Tebra claims; PATIENT DATA: only the Change Log timestamp column is ever read)
  bankStatements: "15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs", // Bank Statements Checklist (tab "Bank Statements Data", read-only here)
} as const;

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
export const MSDX_DASHBOARD_URL =
  "https://script.google.com/a/macros/marktimm.com/s/AKfycbzXDYff37EY3VQKlLMNLvdT1kJJGwde9wvPllMbOtIOeKPTUunMiNg_3HVB8UV2lR_-/exec";
export const MSDX_SHEET_URL = "https://docs.google.com/spreadsheets/d/1xusXKDid7q45dPcE6ZAHneGP1ViHPSdkQmS8Jkj2TLY/edit?gid=136782292#gid=136782292";
export const TEBRA_URL = "https://app.kareo.com/v2/#/worklist/claims/insurancecollections";
export const CPRO_DASHBOARD_URL =
  "https://script.google.com/macros/s/AKfycbx8Atk7ajk80WseNyVBuSJBjhyg8RABC5_DmeSZ2adRjkdplu0Bu5zx7yObbLrP4uT_/exec";

// ─── Philippine-time helpers (UTC+8, no DST) ─────────────────────────────────

const PHT_MS = 8 * 3600_000;

export interface PhtParts { y: number; m: number; d: number; hh: number; mm: number; dow: number } // dow: 0=Sun

export function toPht(ms: number): PhtParts {
  const t = new Date(ms + PHT_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes(), dow: t.getUTCDay() };
}
/** Epoch ms for a PHT wall-clock time. Month overflow (e.g. d=0, m=13) is normalised by Date.UTC. */
export function fromPht(y: number, m: number, d: number, hh = 0, mm = 0): number {
  return Date.UTC(y, m - 1, d, hh, mm) - PHT_MS;
}
const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (p: { y: number; m: number; d: number }) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;
const addDays = (p: { y: number; m: number; d: number }, n: number) => toPht(fromPht(p.y, p.m, p.d + n, 12));
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function fmtPht(ms: number, withDow = true): string {
  const p = toPht(ms);
  const h12 = p.hh % 12 === 0 ? 12 : p.hh % 12;
  const ap = p.hh >= 12 ? "PM" : "AM";
  return `${withDow ? DOW[p.dow] + ", " : ""}${MONTHS[p.m - 1].slice(0, 3)} ${p.d}, ${h12}:${pad(p.mm)} ${ap}`;
}
export function fmtPhtDate(ms: number): string {
  const p = toPht(ms);
  return `${DOW[p.dow]}, ${MONTHS[p.m - 1].slice(0, 3)} ${p.d}`;
}
export function relative(ms: number, now: number): string {
  const diff = ms - now;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const text = mins < 60 ? `${mins}m` : mins < 48 * 60 ? `${Math.round(mins / 60)}h` : `${Math.round(mins / 1440)}d`;
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

// ─── Report definitions ──────────────────────────────────────────────────────

export type ReportId = "fta" | "cprow" | "cprom" | "toast" | "shamrock" | "toastpay" | "close";
export type StepKind = "auto" | "manual";
export interface StepDef {
  key: string; label: string; kind: StepKind; hint?: string;
  /** Month-End Close only: this step simply mirrors a step of another report's card for the same month. */
  from?: { report: ReportId; step: string };
  /** Manual step that can ALSO be confirmed by an automatic check (a person's tick or the check, either counts). */
  autoAlso?: boolean;
}
export interface ReportDef {
  id: ReportId; name: string; cadence: string; script: string; accent: string;
  /** Entity chip shown on the card */
  entity: { label: string; hex: string; textHex: string };
  /** "run" = overdue as soon as the first (script) step is missing past the deadline; "all" = every step must be done by the deadline;
   *  "strict" = for manual reports: past the deadline with any step open is always Overdue (never "Not tracked") */
  overdueRule: "run" | "all" | "strict";
  steps: StepDef[];
  /** Step keys done by hand in no fixed order: a done step among them does not imply the others. */
  parallel?: string[];
  links: { label: string; url: string }[];
}

export const REPORTS: ReportDef[] = [
  {
    id: "fta", name: "FTA Weekly", cadence: "Every Tuesday · 5–7 PM PHT", script: "Rubys_FTA_report.py", accent: RUBYS_HEX,
    entity: { label: "Ruby's", hex: RUBYS_HEX, textHex: RUBYS_TEXT_HEX },
    overdueRule: "run",
    steps: [
      { key: "run",       label: "Script run — new Monday tab on the FTA sheet", kind: "auto" },
      { key: "monica",    label: "Summary screenshot sent to Monica (Slack)", kind: "manual" },
      { key: "checked",   label: "Invoice checked (received from Monica via Slack)", kind: "manual" },
      { key: "invoice",   label: "Checked invoice saved in Drive › Invoices › USU", kind: "auto" },
      { key: "mark",      label: "Invoice emailed to Mark for approval", kind: "manual" },
      { key: "approved",  label: "Mark approved", kind: "manual" },
      { key: "client",    label: "Invoice sent to the client", kind: "manual" },
    ],
    links: [
      { label: "FTA Sheet", url: sheetUrl(SRC.ftaSheet) },
      { label: "USU Invoices", url: folderUrl(SRC.usuFolder) },
    ],
  },
  {
    id: "cprow", name: "CPRO Weekly", cadence: "Every Monday · 5–7 PM PHT · ready before 7 PM", script: "Cpro_Automated_report.py (weekly)", accent: CPRO_HEX,
    entity: { label: "CPRO", hex: CPRO_HEX, textHex: CPRO_TEXT_HEX },
    overdueRule: "all",
    steps: [
      { key: "run",       label: "Script run — weekly tab (Sun–Sat) on the Amazon Sales Report", kind: "auto" },
      { key: "alltime",   label: "CPRO Sales All Time updated", kind: "auto" },
      { key: "sheet",     label: "Sheet checked — everything landed correctly", kind: "manual", autoAlso: true },
      { key: "dashboard", label: "CPRO dashboard: latest week in the dropdown matches", kind: "manual", autoAlso: true, hint: "Wait for load; click Refresh in the side panel if it's missing." },
      { key: "tonie",     label: "Tonie informed (Slack)", kind: "manual" },
    ],
    links: [
      { label: "Amazon Sales Report", url: sheetUrl(SRC.amazonSales) },
      { label: "Sales All Time", url: sheetUrl(SRC.salesAllTime) },
      { label: "Hub", url: sheetUrl(SRC.hub) },
      { label: "CPRO Dashboard", url: CPRO_DASHBOARD_URL },
    ],
  },
  {
    id: "cprom", name: "CPRO Monthly", cadence: "3rd of the month · 5–7 PM PHT · deadline the 6th", script: "Cpro_Automated_report.py (monthly)", accent: CPRO_HEX,
    entity: { label: "CPRO", hex: CPRO_HEX, textHex: CPRO_TEXT_HEX },
    overdueRule: "all",
    parallel: ["adspend", "webstorage", "payout"],
    steps: [
      { key: "run",        label: "Script run — monthly tab on the Amazon Sales Report", kind: "auto" },
      { key: "alltime",    label: "CPRO Sales All Time updated", kind: "auto" },
      { key: "adspend",    label: "Ad Spend month column filled (manual — script doesn't do this yet)", kind: "auto" },
      { key: "webstorage", label: "Website & Storage sheet done (manual)", kind: "manual", autoAlso: true },
      { key: "payout",     label: "Brand Payout sheet done (manual)", kind: "manual", autoAlso: true },
      { key: "dashboard",  label: "CPRO dashboard: data loaded, incl. the Brand Payout section", kind: "manual", autoAlso: true },
      { key: "micah",      label: "Micah informed (Slack)", kind: "manual" },
    ],
    links: [
      { label: "Amazon Sales Report", url: sheetUrl(SRC.amazonSales) },
      { label: "Ad Spend", url: sheetUrl(SRC.adSpend) },
      { label: "Website & Storage", url: sheetUrl(SRC.webStorage) },
      { label: "Brand Payout", url: sheetUrl(SRC.brandPayout) },
      { label: "CPRO Dashboard", url: CPRO_DASHBOARD_URL },
    ],
  },
  {
    id: "toast", name: "Toast Recon", cadence: "4th or 5th of the month (data ready on the 4th)", script: "Rubys_Toast_Recon_report.py", accent: RUBYS_HEX,
    entity: { label: "Ruby's", hex: RUBYS_HEX, textHex: RUBYS_TEXT_HEX },
    overdueRule: "all",
    steps: [
      { key: "run",   label: "Script run — payouts through month-end on the Toast Data tab", kind: "auto" },
      { key: "micah", label: "Micah informed (Slack)", kind: "manual" },
    ],
    links: [{ label: "Toast Recon Sheet", url: sheetUrl(SRC.toastRecon) }],
  },
  {
    id: "shamrock", name: "Shamrock Recon", cadence: "Opens the 2nd of the month · due the 4th · for the previous month (cut-off 1st–30th) · use the VPN", script: "Manual (Shamrock billing portal export)", accent: RUBYS_HEX,
    entity: { label: "Ruby's", hex: RUBYS_HEX, textHex: RUBYS_TEXT_HEX },
    overdueRule: "strict",
    steps: [
      { key: "export", label: "Invoice + Credit transactions exported from Shamrock billing (VPN on, previous month 1st–30th, only the Invoice and Credit boxes ticked, Export List)", kind: "manual",
        hint: "Login is in LastPass (finances@). Transaction history > View All Transactions > set the dates > tick ONLY Invoice and Credit > Search Date > Export List. Counts as done by itself once the data is in the Raw tab." },
      { key: "raw",    label: "Exported data from both files appended to the Raw tab of the Shamrock Recon sheet", kind: "manual", autoAlso: true },
      { key: "micah",  label: "Micah informed (Slack)", kind: "manual" },
    ],
    links: [
      { label: "Shamrock Recon Sheet", url: sheetUrl(SRC.shamrockRecon) },
      { label: "Shamrock Portal (VPN)", url: "https://m.myshamrock.com/" },
    ],
  },
  {
    id: "toastpay", name: "Toast Payroll Audit", cadence: "Every 14 days (bi-weekly pay period, named by its Friday check date) · due 1 day after the pay period date · about 20 min", script: "Manual (Toast Per Pay Period Employee Payroll Audit Report)", accent: RUBYS_HEX,
    entity: { label: "Ruby's", hex: RUBYS_HEX, textHex: RUBYS_TEXT_HEX },
    overdueRule: "strict",
    steps: [
      { key: "download", label: "Per Pay Period Employee Payroll Audit Report downloaded from Toast (newest pay period, all four Include boxes ticked, file renamed)", kind: "manual",
        hint: "Toast > Payroll > Reports > Standard > search 'Pay Period Employee Payroll Audit' > Queue > pick the one pay period > tick Include Taxes, Earnings, Deductions, Demographics > Run Report. The file has SSNs and birth dates: never email or share it." },
      { key: "raw",      label: "Pay period added to the top of the raw tab (employee rows, separator check row, repeated header row)", kind: "manual", autoAlso: true,
        hint: "Check first that the newest check date in raw is not already this one (adding it twice doubles the payroll totals)." },
      { key: "verify",   label: "Verified: check row all green TRUE, row count and Gross total match the download", kind: "manual" },
      { key: "cleanup",  label: "Temporary 'import' tab deleted (it holds SSNs and birth dates)", kind: "manual", autoAlso: true },
      { key: "micah",    label: "Micah informed (Slack)", kind: "manual" },
    ],
    links: [
      { label: "Toast Payroll Audit Sheet", url: sheetUrl(SRC.toastPayroll) },
      { label: "Toast", url: "https://www.toasttab.com/" },
    ],
  },
  {
    id: "close", name: "Month-End Close", cadence: "Opens the 1st of the NEXT month · due the 7th (PHT) · e.g. the September close opens Oct 1, due Oct 7", script: "Mostly mirrors the other cards", accent: "#3b82f6",
    entity: { label: "All", hex: "#3b82f633", textHex: "#60a5fa" },
    overdueRule: "all",
    parallel: ["toast_run", "toast_micah", "shamrock_raw", "shamrock_micah", "toastpay_periods", "fta_weeks", "cprom_run", "cprom_alltime", "cprom_adspend", "cprom_webstorage", "cprom_payout", "cprom_dashboard", "cprom_micah", "cprow_weeks", "bank"],
    steps: [
      { key: "toast_run",        label: "Ruby's · Toast Recon script run", kind: "auto", from: { report: "toast", step: "run" } },
      { key: "toast_micah",      label: "Ruby's · Micah informed (Toast Recon)", kind: "auto", from: { report: "toast", step: "micah" } },
      { key: "shamrock_raw",     label: "Ruby's · Shamrock Recon done (export appended to the Raw tab)", kind: "auto", from: { report: "shamrock", step: "raw" } },
      { key: "shamrock_micah",   label: "Ruby's · Micah informed (Shamrock Recon)", kind: "auto", from: { report: "shamrock", step: "micah" } },
      { key: "toastpay_periods", label: "Ruby's · every bi-weekly Toast Payroll Audit of the month done (pay periods dated in the month)", kind: "auto", from: { report: "toastpay", step: "*" } },
      { key: "fta_weeks",        label: "Ruby's · every weekly FTA report of the month done (Mondays in the month)", kind: "auto", from: { report: "fta", step: "*" } },
      { key: "cprom_run",        label: "CPRO · monthly script run", kind: "auto", from: { report: "cprom", step: "run" } },
      { key: "cprom_alltime",    label: "CPRO · Sales All Time updated", kind: "auto", from: { report: "cprom", step: "alltime" } },
      { key: "cprom_adspend",    label: "CPRO · Ad Spend month filled", kind: "auto", from: { report: "cprom", step: "adspend" } },
      { key: "cprom_webstorage", label: "CPRO · Website & Storage sheet done", kind: "auto", from: { report: "cprom", step: "webstorage" } },
      { key: "cprom_payout",     label: "CPRO · Brand Payout sheet done", kind: "auto", from: { report: "cprom", step: "payout" } },
      { key: "cprom_dashboard",  label: "CPRO · dashboard loaded, incl. Brand Payout", kind: "auto", from: { report: "cprom", step: "dashboard" } },
      { key: "cprom_micah",      label: "CPRO · Micah informed (CPRO Monthly)", kind: "auto", from: { report: "cprom", step: "micah" } },
      { key: "cprow_weeks",      label: "CPRO · every weekly report of the month done (weeks ending in the month)", kind: "auto", from: { report: "cprow", step: "*" } },
      { key: "bank",             label: "General · bank statements for the month downloaded (Bank Statements page; E1, 4G and 4YR not counted)", kind: "auto" },
      { key: "final",            label: "Final review and close", kind: "manual" },
    ],
    links: [
      { label: "Bank Statements sheet", url: sheetUrl(SRC.bankStatements) },
      { label: "Toast Recon Sheet", url: sheetUrl(SRC.toastRecon) },
      { label: "Shamrock Recon Sheet", url: sheetUrl(SRC.shamrockRecon) },
      { label: "Amazon Sales Report", url: sheetUrl(SRC.amazonSales) },
    ],
  },
];
export const reportById = (id: ReportId) => REPORTS.find(r => r.id === id)!;

// ─── Cycles ──────────────────────────────────────────────────────────────────

export interface Cycle {
  reportId: ReportId;
  periodKey: string;      // stable key stored in the Checks tab
  label: string;          // human label for the period
  windowStart: number;    // ms
  windowEnd: number;      // ms
  deadline: number;       // ms
  nextStart: number;      // ms — start of the following cycle (bounds "this cycle's" artifacts)
  /** FTA: Monday tab name; CPRO weekly: "MM/DD-MM/DD"; CPRO monthly: "SEPTEMBER 1-30,2026"; Toast: unused */
  tabName?: string;
  /** CPRO: the date range as written in column A of CPRO Sales All Time, "MM/DD/YYYY-MM/DD/YYYY" */
  rangeText?: string;
  /** Data month for monthly cycles */
  month?: { y: number; m: number; lastDay: number };
}

function ftaCycle(tue: { y: number; m: number; d: number }): Cycle {
  const mon = addDays(tue, -1);
  const next = addDays(tue, 7);
  return {
    reportId: "fta", periodKey: `fta:${isoDate(mon)}`, label: `Week of Mon ${MONTHS[mon.m - 1].slice(0, 3)} ${mon.d}`,
    windowStart: fromPht(tue.y, tue.m, tue.d, 17), windowEnd: fromPht(tue.y, tue.m, tue.d, 19), deadline: fromPht(tue.y, tue.m, tue.d, 19),
    nextStart: fromPht(next.y, next.m, next.d, 17),
    tabName: `${pad(mon.m)}/${pad(mon.d)}/${mon.y}`,
  };
}
function cpro1Weekly(mon: { y: number; m: number; d: number }): Cycle {
  const sun = addDays(mon, -8), sat = addDays(mon, -2);
  const next = addDays(mon, 7);
  return {
    reportId: "cprow", periodKey: `cprow:${isoDate(mon)}`,
    label: `${MONTHS[sun.m - 1].slice(0, 3)} ${sun.d} – ${MONTHS[sat.m - 1].slice(0, 3)} ${sat.d}`,
    windowStart: fromPht(mon.y, mon.m, mon.d, 17), windowEnd: fromPht(mon.y, mon.m, mon.d, 19), deadline: fromPht(mon.y, mon.m, mon.d, 19),
    nextStart: fromPht(next.y, next.m, next.d, 17),
    tabName: `${pad(sun.m)}/${pad(sun.d)}-${pad(sat.m)}/${pad(sat.d)}`,
    rangeText: `${pad(sun.m)}/${pad(sun.d)}/${sun.y}-${pad(sat.m)}/${pad(sat.d)}/${sat.y}`,
  };
}
function dataMonthOf(y: number, m: number) { // month BEFORE (y,m)
  const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  return { y: py, m: pm, lastDay: lastDayOfMonth(py, pm) };
}
function cproMonthly(y: number, m: number): Cycle { // run in month (y,m) for the previous month
  const dm = dataMonthOf(y, m);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return {
    reportId: "cprom", periodKey: `cprom:${dm.y}-${pad(dm.m)}`, label: `${MONTHS[dm.m - 1]} ${dm.y}`,
    windowStart: fromPht(y, m, 3, 17), windowEnd: fromPht(y, m, 3, 19), deadline: fromPht(y, m, 6, 23, 59),
    nextStart: fromPht(ny, nm, 3, 17),
    tabName: `${MONTHS[dm.m - 1].toUpperCase()} 1-${dm.lastDay},${dm.y}`, month: dm,
    rangeText: `${pad(dm.m)}/01/${dm.y}-${pad(dm.m)}/${pad(dm.lastDay)}/${dm.y}`,
  };
}
function toastCycle(y: number, m: number): Cycle { // run on the 4th/5th of (y,m) for the previous month
  const dm = dataMonthOf(y, m);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return {
    reportId: "toast", periodKey: `toast:${dm.y}-${pad(dm.m)}`, label: `${MONTHS[dm.m - 1]} ${dm.y}`,
    windowStart: fromPht(y, m, 4, 0), windowEnd: fromPht(y, m, 5, 23, 59), deadline: fromPht(y, m, 5, 23, 59),
    nextStart: fromPht(ny, nm, 4, 0), month: dm,
  };
}

/** Toast Payroll Audit: bi-weekly, one run per pay period. Toast names each pay period by its check date (a Friday, every
 *  14 days: ..., 2026-11-06, 11-20, 12-04, ...). The card opens the Monday of that week and is due ONE DAY AFTER the pay
 *  period's date (end of day, PHT). `rangeText` holds the check date as M/D/YYYY (as in raw column B). */
const TOASTPAY_ANCHOR = { y: 2026, m: 11, d: 20 };
function toastPayCycle(fri: { y: number; m: number; d: number }): Cycle {
  const mon = addDays(fri, -4), due = addDays(fri, 1);
  const nextFri = addDays(fri, 14), nextMon = addDays(nextFri, -4);
  return {
    reportId: "toastpay", periodKey: `toastpay:${isoDate(fri)}`, label: `Pay period ${MONTHS[fri.m - 1].slice(0, 3)} ${fri.d} (due ${MONTHS[due.m - 1].slice(0, 3)} ${due.d})`,
    windowStart: fromPht(mon.y, mon.m, mon.d, 0), windowEnd: fromPht(due.y, due.m, due.d, 23, 59), deadline: fromPht(due.y, due.m, due.d, 23, 59),
    nextStart: fromPht(nextMon.y, nextMon.m, nextMon.d, 0),
    rangeText: `${fri.m}/${fri.d}/${fri.y}`,
  };
}

/** Shamrock Recon: opens the 2nd of (y,m) for the previous month (Shamrock cut-off is the 1st to the 30th); due the 4th. */
function shamrockCycle(y: number, m: number): Cycle {
  const dm = dataMonthOf(y, m);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return {
    reportId: "shamrock", periodKey: `shamrock:${dm.y}-${pad(dm.m)}`, label: `${MONTHS[dm.m - 1]} ${dm.y}`,
    windowStart: fromPht(y, m, 2, 0), windowEnd: fromPht(y, m, 4, 23, 59), deadline: fromPht(y, m, 4, 23, 59),
    nextStart: fromPht(ny, nm, 2, 0), month: dm,
  };
}

/** Month-End Close: opens the 1st (PHT) of month (y,m) for the PREVIOUS month; due the 7th. */
function closeCycle(y: number, m: number): Cycle {
  const dm = dataMonthOf(y, m);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return {
    reportId: "close", periodKey: `close:${dm.y}-${pad(dm.m)}`, label: `${MONTHS[dm.m - 1]} ${dm.y} close (numbers for ${MONTHS[dm.m - 1].slice(0, 3)} 1–${dm.lastDay})`,
    windowStart: fromPht(y, m, 1, 0), windowEnd: fromPht(y, m, 7, 23, 59), deadline: fromPht(y, m, 7, 23, 59),
    nextStart: fromPht(ny, nm, 1, 0), month: dm,
  };
}
/** The other cards a Month-End Close card mirrors (Toast Recon, CPRO Monthly, the weekly CPRO and FTA reports of the month). */
export function relatedCycles(c: Cycle): Cycle[] {
  if (c.reportId !== "close") return [];
  const t = toPht(c.windowStart);
  const weeks: Cycle[] = [];
  const dm = c.month!;
  // CPRO Weekly runs Monday for the Sun–Sat week before; count the weeks that END (Saturday) inside the data month
  for (let d = 1; d <= dm.lastDay; d++) {
    if (toPht(fromPht(dm.y, dm.m, d, 12)).dow === 6) weeks.push(cpro1Weekly(addDays({ y: dm.y, m: dm.m, d }, 2)));
  }
  // FTA Weekly: one report per Monday of the data month (run the Tuesday after)
  for (let d = 1; d <= dm.lastDay; d++) {
    if (toPht(fromPht(dm.y, dm.m, d, 12)).dow === 1) weeks.push(ftaCycle(addDays({ y: dm.y, m: dm.m, d }, 1)));
  }
  // Toast Payroll Audit: one run per bi-weekly pay period; a pay period belongs to the month its date (Toast's name for it) falls in
  for (let d = 1; d <= dm.lastDay; d++) {
    const days = Math.round((Date.UTC(dm.y, dm.m - 1, d) - Date.UTC(TOASTPAY_ANCHOR.y, TOASTPAY_ANCHOR.m - 1, TOASTPAY_ANCHOR.d)) / 86400_000);
    if (days % 14 === 0) weeks.push(toastPayCycle({ y: dm.y, m: dm.m, d }));
  }
  return [toastCycle(t.y, t.m), shamrockCycle(t.y, t.m), cproMonthly(t.y, t.m), ...weeks];
}

/** Recurring reports (CPRO Weekly, FTA, bi-weekly Toast Payroll Audit) a close card needs: how many are fully done out of how many. */
export function weeklyReportsDone(close: Cycle, report: "cprow" | "fta" | "toastpay", checks: Record<string, boolean>, unticked?: Set<string>, allAuto?: AutoByPeriod): { done: number; total: number } {
  const subs = relatedCycles(close).filter(r => r.reportId === report);
  const rep = reportById(report);
  const done = subs.filter(sub => {
    if (checks[`${sub.periodKey}|${SKIP_STEP}`]) return true;
    const st = stepStatesEx(rep, sub, allAuto?.[sub.periodKey], checks, unticked, allAuto).states;
    return rep.steps.every(x => st[x.key] === "done");
  }).length;
  return { done, total: subs.length };
}

/** All cycles for a report whose windowStart falls within [now-70d, now+75d], ascending. */
export function cyclesAround(reportId: ReportId, now: number): Cycle[] {
  const out: Cycle[] = [];
  const t = toPht(now);
  if (reportId === "fta" || reportId === "cprow") {
    for (let i = -30; i <= 11; i++) {
      const day = addDays(t, i * 7);
      // snap to the cycle weekday in that week
      const want = reportId === "fta" ? 2 : 1;
      const delta = want - day.dow;
      const d = addDays(day, delta);
      out.push(reportId === "fta" ? ftaCycle(d) : cpro1Weekly(d));
    }
  } else if (reportId === "toastpay") {
    for (let k = -12; k <= 6; k++) out.push(toastPayCycle(addDays(TOASTPAY_ANCHOR, 14 * k)));
  } else {
    for (let i = -8; i <= 3; i++) {
      const mm = t.m + i;
      const y = t.y + Math.floor((mm - 1) / 12);
      const m = ((mm - 1) % 12 + 12) % 12 + 1;
      out.push(reportId === "cprom" ? cproMonthly(y, m) : reportId === "close" ? closeCycle(y, m) : reportId === "shamrock" ? shamrockCycle(y, m) : toastCycle(y, m));
    }
  }
  const uniq = new Map(out.map(c => [c.periodKey, c]));
  return [...uniq.values()].sort((a, b) => a.windowStart - b.windowStart);
}

export interface CycleView { active: Cycle; previous: Cycle | null; next: Cycle | null }
export function cycleView(reportId: ReportId, now: number): CycleView {
  const all = cyclesAround(reportId, now);
  const started = all.filter(c => c.windowStart <= now);
  const next = all.find(c => c.windowStart > now) || null;
  const active = started[started.length - 1] || all[0];
  const previous = started.length > 1 ? started[started.length - 2] : null;
  return { active, previous, next };
}

/** This week in PHT: Monday 00:00 up to the next Monday 00:00. */
export function weekRangePht(now: number): { start: number; end: number } {
  const p = toPht(now);
  const start = fromPht(p.y, p.m, p.d - ((p.dow + 6) % 7), 0, 0);
  return { start, end: start + 7 * 86400_000 };
}
/** A run whose due time falls inside this week (PHT Mon-Sun). */
export function isDueThisWeek(cycle: Cycle, now: number): boolean {
  const w = weekRangePht(now);
  return cycle.deadline >= w.start && cycle.deadline < w.end;
}

// ─── Status ──────────────────────────────────────────────────────────────────

export type AutoState = "ok" | "no" | "unknown";
export type AutoReason = "busy" | "auth" | "access" | "error";
export interface AutoResult { state: AutoState; detail?: string; reason?: AutoReason }
export type StepState = "done" | "open" | "unknown";
export type Status = "upcoming" | "due" | "progress" | "overdue" | "done" | "untracked" | "unknown" | "skipped";

export const AUTO_PREFIX = "auto:";
/** Auto steps already confirmed earlier are stored in the Checks tab as step_key "auto:<step>" (done = TRUE). */
export function latchedAutoKeys(checks: Record<string, boolean>): Set<string> {
  const out = new Set<string>();
  for (const [k, done] of Object.entries(checks)) {
    if (!done) continue;
    const [period, step] = k.split("|");
    if (step && step.startsWith(AUTO_PREFIX)) out.add(`${period}|${step.slice(AUTO_PREFIX.length)}`);
  }
  return out;
}

/**
 * Steps run in order, so a step that is done proves the ones before it were done. Returns the steps that are NOT
 * done themselves but have a later step done (a person's explicit untick, passed in `unticked`, wins). Steps listed
 * in `rep.parallel` are done by hand in any order and do not imply each other.
 */
export function impliedSteps(
  rep: ReportDef, cycle: Cycle, states: Record<string, StepState>, unticked?: Set<string>,
): Set<string> {
  const group = new Set(rep.parallel || []);
  const out = new Set<string>();
  rep.steps.forEach((s, j) => {
    if (states[s.key] === "done" || unticked?.has(`${cycle.periodKey}|${s.key}`)) return;
    const later = rep.steps.some((t, i) => i > j && states[t.key] === "done" && !(group.has(s.key) && group.has(t.key)));
    if (later) out.add(s.key);
  });
  return out;
}

/** Explicit human unticks (done = FALSE with no Slack/auto evidence). Used to stop a later step from implying this one. */
export function explicitUnticks(checks: Record<string, CheckRow>): Set<string> {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(checks)) {
    const step = k.split("|")[1] || "";
    if (!v.done && !v.evidence && step && !step.startsWith(AUTO_PREFIX) && step !== SKIP_STEP) out.add(k);
  }
  return out;
}

export function stepStatesEx(
  rep: ReportDef, cycle: Cycle,
  auto: Record<string, AutoResult> | undefined,
  checks: Record<string, boolean>,
  unticked?: Set<string>,
  allAuto?: AutoByPeriod,
): { states: Record<string, StepState>; implied: Set<string> } {
  const states: Record<string, StepState> = {};
  const related = rep.id === "close" ? relatedCycles(cycle) : [];
  for (const s of rep.steps) {
    const key = `${cycle.periodKey}|${s.key}`;
    if (s.from) {
      // mirrors the same step on the other report's card for this month
      const subs = related.filter(r => r.reportId === s.from!.report);
      const subStates = subs.map(sub => {
        if (checks[`${sub.periodKey}|${SKIP_STEP}`]) return "done"; // a week marked "no report due" (school break)
        const st = stepStatesEx(reportById(sub.reportId), sub, allAuto?.[sub.periodKey], checks, unticked, allAuto).states;
        if (s.from!.step !== "*") return st[s.from!.step] || "open";
        const all = reportById(sub.reportId).steps.map(x => st[x.key]);
        return all.every(x => x === "done") ? "done" : all.some(x => x === "open") ? "open" : "unknown";
      });
      // weekly reports (CPRO Weekly, FTA): the step is done only when EVERY week of the month is done
      states[s.key] = !subs.length ? "unknown" : subStates.every(x => x === "done") ? "done" : subStates.some(x => x === "open") ? "open" : "unknown";
    }
    else if (s.kind === "manual" && s.autoAlso) {
      // a person's tick OR the automatic check; an explicit untick always wins
      if (checks[key]) states[s.key] = "done";
      else if (unticked?.has(key)) states[s.key] = "open";
      else if (checks[`${cycle.periodKey}|${AUTO_PREFIX}${s.key}`] || (auto && auto[s.key]?.state === "ok")) states[s.key] = "done";
      else states[s.key] = "open";
    }
    else if (s.kind === "manual") states[s.key] = checks[key] ? "done" : "open";
    else if (checks[`${cycle.periodKey}|${AUTO_PREFIX}${s.key}`]) states[s.key] = "done"; // confirmed earlier: never re-read
    else {
      const a = auto && auto[s.key];
      states[s.key] = !a || a.state === "unknown" ? "unknown" : a.state === "ok" ? "done" : "open";
    }
  }
  const implied = impliedSteps(rep, cycle, states, unticked);
  for (const k of implied) states[k] = "done";
  return { states, implied };
}

export function stepStates(
  rep: ReportDef, cycle: Cycle,
  auto: Record<string, AutoResult> | undefined,
  checks: Record<string, boolean>,
  unticked?: Set<string>,
  allAuto?: AutoByPeriod,
): Record<string, StepState> {
  return stepStatesEx(rep, cycle, auto, checks, unticked, allAuto).states;
}

/**
 * Does an Amazon Sales Report tab title belong to this cycle? Weekly tabs are "MM/DD-MM/DD". Monthly tabs are typed by
 * hand and vary ("SEPTEMBER 1-30,2026", "SEPTEMBER 1-30, 2026", "JAN 1-31 2026", "FEB 1-28,2026"), so a monthly tab matches
 * on month name (full or first 3 letters), day range and year, ignoring spaces and commas.
 */
export function amazonTabMatches(title: string, c: Cycle): boolean {
  const t = title.trim().toUpperCase();
  if (!c.month) return t.replace(/\s+/g, "") === (c.tabName || "").toUpperCase().replace(/\s+/g, "");
  const mt = /^([A-Z]+)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*,?\s*(\d{4})$/.exec(t);
  if (!mt) return false;
  const name = MONTHS[c.month.m - 1].toUpperCase();
  const [, mon, from, to, year] = mt;
  return name.startsWith(mon) && mon.length >= 3 && +from === 1 && +to === c.month.lastDay && +year === c.month.y;
}

/** Move a PHT instant that falls on Saturday/Sunday to the same time on the following Monday. */
function nextWeekday(ms: number): number {
  let t = ms;
  while (toPht(t).dow === 0 || toPht(t).dow === 6) t += 86400_000;
  return t;
}

/**
 * No work on weekends: the monthly reports (CPRO Monthly, Toast Recon) move to the following Monday when their
 * start or deadline lands on a Saturday/Sunday. The displayed dates stay as scheduled; only the status
 * ("upcoming"/"overdue") and a note on the card follow the shift. Returns null when nothing shifts.
 */
export function weekendShift(cycle: Cycle): { windowStart: number; windowEnd: number; deadline: number; note: string } | null {
  if (cycle.reportId !== "cprom" && cycle.reportId !== "toast" && cycle.reportId !== "shamrock" && cycle.reportId !== "close") return null;
  const windowStart = nextWeekday(cycle.windowStart), windowEnd = Math.max(nextWeekday(cycle.windowEnd), windowStart);
  const deadline = Math.max(nextWeekday(cycle.deadline), windowStart);
  if (windowStart === cycle.windowStart && deadline === cycle.deadline) return null;
  const fmt = (ms: number) => { const p = toPht(ms); return `${DAYS[p.dow]} ${MONTHS[p.m - 1].slice(0, 3)} ${p.d}`; };
  const parts: string[] = [];
  if (windowStart !== cycle.windowStart) parts.push(`The scheduled start (${fmt(cycle.windowStart)}) is a weekend, so the run moves to ${fmt(windowStart)}.`);
  if (deadline !== cycle.deadline) parts.push(`The deadline (${fmt(cycle.deadline)}) is a weekend, so it moves to ${fmt(deadline)}.`);
  return { windowStart, windowEnd, deadline, note: `${parts.join(" ")} It will not show as overdue before then.` };
}

export function cycleStatus(rep: ReportDef, cycle0: Cycle, states: Record<string, StepState>, now: number): Status {
  const sh = weekendShift(cycle0);
  const cycle = sh ? { ...cycle0, windowStart: sh.windowStart, windowEnd: sh.windowEnd, deadline: sh.deadline } : cycle0;
  const all = rep.steps.every(s => states[s.key] === "done");
  if (all) return "done";
  // Before the (weekend-shifted) start it is "upcoming", unless something was already done early.
  if (now < cycle.windowStart && !(sh && rep.steps.some(s => states[s.key] === "done"))) return "upcoming";
  const runStep = rep.steps[0].key;
  const pastDeadline = now > cycle.deadline;
  if (rep.overdueRule === "run") {
    if (states[runStep] === "unknown") return "unknown";          // couldn't read: never claim overdue
    if (states[runStep] !== "done") return pastDeadline ? "overdue" : "due";
    return "progress";
  }
  if (rep.overdueRule === "strict" && pastDeadline) return "overdue";
  if (pastDeadline) {
    // "Overdue" only when something is genuinely missing: an AUTO step that is open, or manual
    // tracking that was started here but not finished. A cycle whose automatic steps all
    // landed and that never had any manual box recorded here (e.g. it predates the tracker)
    // is "Not tracked", not overdue.
    const autoOpen = rep.steps.some(s => s.kind === "auto" && states[s.key] === "open");
    const manualStarted = rep.steps.some(s => s.kind === "manual" && states[s.key] === "done");
    return autoOpen || manualStarted ? "overdue" : "untracked";
  }
  const anyDone = rep.steps.some(s => states[s.key] === "done");
  if (now >= cycle.windowStart && now <= cycle.windowEnd && states[runStep] !== "done") return "due";
  return anyDone ? "progress" : "due";
}

// ─── Google API plumbing ─────────────────────────────────────────────────────

export class TrackerApiError extends Error {
  status: number;
  constructor(msg: string, status: number) { super(msg); this.status = status; }
}
const RETRY_DELAYS_MS = [4_000, 15_000];
const sleepMs = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Fetch with Bearer token. Retries 429/503 (Google per-minute quota is shared with the whole portal) with backoff. */
async function gfetch(token: string, url: string, init?: RequestInit): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    let data: any = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (res.ok) return data;
    if ((res.status === 429 || res.status === 503) && attempt < RETRY_DELAYS_MS.length) {
      await sleepMs(RETRY_DELAYS_MS[attempt]);
      continue;
    }
    throw new TrackerApiError(data?.error?.message || `Google API ${res.status}`, res.status);
  }
}
const S = "https://sheets.googleapis.com/v4/spreadsheets";
const D = "https://www.googleapis.com/drive/v3/files";
const q = encodeURIComponent;

async function sheetTitles(token: string, id: string): Promise<{ title: string; sheetId: number }[]> {
  const meta = await gfetch(token, `${S}/${id}?fields=sheets.properties(title,sheetId)`);
  return (meta.sheets || []).map((s: any) => ({ title: s.properties?.title || "", sheetId: s.properties?.sheetId }));
}
async function readRange(token: string, id: string, range: string): Promise<string[][]> {
  const d = await gfetch(token, `${S}/${id}/values/${q(range)}`);
  return d.values || [];
}

// ─── Tracker sheet: tabs ─────────────────────────────────────────────────────

const CHECKS = "Checks", TASKS = "Tasks", LOG = "Log";
const CHECKS_HDR = ["period_key", "step_key", "done", "updated_at", "updated_by", "evidence"];
const TASKS_HDR = ["id", "title", "due", "done", "notes", "deleted", "updated_at", "updated_by"];
const LOG_HDR = ["timestamp", "user", "period_key", "step_key", "done"];

const ENSURED_KEY = "report_tracker_tabs_ok_v1";
let ensured = false;
const sessionGet = () => { try { return typeof sessionStorage !== "undefined" && sessionStorage.getItem(ENSURED_KEY) === "1"; } catch { return false; } };
const sessionSet = () => { try { if (typeof sessionStorage !== "undefined") sessionStorage.setItem(ENSURED_KEY, "1"); } catch { /* ignore */ } };

/**
 * Idempotent. Normal case costs ONE read (the tab list) — and zero once confirmed this session.
 * First run only: renames the CSV-imported first tab to "Checks"; adds missing Tasks / Log tabs and writes
 * their header rows (no header reads needed: we only write headers for tabs we just created).
 */
export async function ensureTrackerTabs(token: string): Promise<void> {
  if (ensured || sessionGet()) { ensured = true; return; }
  const tabs = await sheetTitles(token, TRACKER_SHEET_ID);
  const have = new Set(tabs.map(t => t.title));
  const requests: any[] = [];
  const newHeaders: [string, string[]][] = [];
  if (!have.has(CHECKS) && tabs.length > 0) {
    const first = tabs[0];
    const a1 = await readRange(token, TRACKER_SHEET_ID, `'${first.title}'!A1`).catch(() => [] as string[][]);
    if (a1[0]?.[0] === "period_key") {
      requests.push({ updateSheetProperties: { properties: { sheetId: first.sheetId, title: CHECKS }, fields: "title" } });
      have.add(CHECKS);
    }
  }
  for (const [name, hdr] of [[CHECKS, CHECKS_HDR], [TASKS, TASKS_HDR], [LOG, LOG_HDR]] as [string, string[]][]) {
    if (!have.has(name)) { requests.push({ addSheet: { properties: { title: name } } }); newHeaders.push([name, hdr]); }
  }
  if (requests.length) {
    await gfetch(token, `${S}/${TRACKER_SHEET_ID}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
  }
  for (const [name, hdr] of newHeaders) {
    const range = `${name}!A1:${String.fromCharCode(64 + hdr.length)}1`;
    await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(range)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [hdr] }) });
  }
  // Older tracker sheets have a 5-column Checks tab: add the "evidence" header (column F) once.
  if (!newHeaders.some(([n]) => n === CHECKS)) {
    const f1 = await readRange(token, TRACKER_SHEET_ID, `${CHECKS}!F1`).catch(() => [] as string[][]);
    if (!f1[0] || !f1[0][0]) {
      await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(`${CHECKS}!F1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [["evidence"]] }) });
    }
  }
  ensured = true;
  sessionSet();
}

// ─── Tracker sheet: checks ───────────────────────────────────────────────────

export interface CheckRow { done: boolean; at: string; by: string; evidence: string }

/** Rows written by the nightly Slack-check job use updated_by = "slack-check" and an evidence prefix. */
export const SLACK_CHECK_USER = "slack-check";
export type EvidenceKind = "found" | "review" | "unclear";
export function evidenceKind(row: CheckRow | undefined): EvidenceKind | null {
  if (!row || row.by !== SLACK_CHECK_USER) return null;
  const e = (row.evidence || "").trim().toUpperCase();
  if (e.startsWith("FOUND:")) return "found";
  if (e.startsWith("REVIEW:")) return "review";
  if (e.startsWith("UNCLEAR:")) return "unclear";
  return null;
}
/** Evidence text without its FOUND:/REVIEW:/UNCLEAR: prefix. */
export const evidenceText = (row: CheckRow | undefined) => (row?.evidence || "").replace(/^\s*(FOUND|REVIEW|UNCLEAR):\s*/i, "").trim();
const truthy = (v: any) => String(v ?? "").trim().toUpperCase() === "TRUE";

function parseChecks(rows: string[][]): Record<string, CheckRow> {
  const out: Record<string, CheckRow> = {};
  for (const r of rows) {
    if (!r[0] || !r[1]) continue;
    out[`${r[0]}|${r[1]}`] = { done: truthy(r[2]), at: r[3] || "", by: r[4] || "", evidence: r[5] || "" };
  }
  return out;
}
export async function readChecks(token: string): Promise<Record<string, CheckRow>> {
  await ensureTrackerTabs(token);
  return parseChecks(await readRange(token, TRACKER_SHEET_ID, `${CHECKS}!A2:F`));
}

/**
 * Add rows below the last row that has a key in column A, with an explicit-range PUT.
 * Do NOT use values:append here: it guesses the "table" to append to, and one stray cell in
 * another column (for example a note written into column F) makes it write the new rows
 * shifted to that column, where the portal can no longer read them.
 */
async function appendRowsAt(token: string, tab: string, lastCol: string, rows: any[][], keyCol: string[][]): Promise<void> {
  const n = keyCol.length + 2;
  const range = `${tab}!A${n}:${lastCol}${n + rows.length - 1}`;
  await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(range)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: rows }) });
}

export async function writeCheck(token: string, periodKey: string, stepKey: string, done: boolean, by: string): Promise<void> {
  await ensureTrackerTabs(token);
  const now = new Date().toISOString();
  const keys = await readRange(token, TRACKER_SHEET_ID, `${CHECKS}!A2:B`);
  const idx = keys.findIndex(r => r[0] === periodKey && r[1] === stepKey);
  // A human tick/untick always wins: it replaces any slack-check row and clears its evidence (column F).
  const row = [periodKey, stepKey, done, now, by, ""];
  if (idx >= 0) {
    const n = idx + 2;
    await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(`${CHECKS}!A${n}:F${n}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [row] }) });
  } else {
    await appendRowsAt(token, CHECKS, "F", [row], keys);
  }
  // best-effort audit trail
  gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(`${LOG}!A:E`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST", body: JSON.stringify({ values: [[now, by, periodKey, stepKey, done]] }),
  }).catch(() => {});
}

export interface Confirmation { periodKey: string; step: string }
/** Persist auto-confirmed steps (one batched append). Writes ONLY to the tracker sheet. */
export async function writeAutoConfirmations(token: string, items: Confirmation[]): Promise<void> {
  if (!items.length) return;
  await ensureTrackerTabs(token);
  const now = new Date().toISOString();
  const rows = items.map(i => [i.periodKey, `${AUTO_PREFIX}${i.step}`, true, now, "auto-check", ""]);
  await appendRowsAt(token, CHECKS, "F", rows, await readRange(token, TRACKER_SHEET_ID, `${CHECKS}!A2:A`));
}

// ─── Tracker sheet: tasks ────────────────────────────────────────────────────

export interface TaskItem { id: string; title: string; due: string; done: boolean; notes: string }

function parseTasks(rows: string[][]): TaskItem[] {
  return rows
    .filter(r => r[0] && !truthy(r[5]))
    .map(r => ({ id: r[0], title: r[1] || "", due: r[2] || "", done: truthy(r[3]), notes: r[4] || "" }));
}
export async function readTasks(token: string): Promise<TaskItem[]> {
  await ensureTrackerTabs(token);
  return parseTasks(await readRange(token, TRACKER_SHEET_ID, `${TASKS}!A2:H`));
}

/** Checks + Tasks in ONE Sheets read (batchGet) — keeps us far under Google's per-minute quota. */
export async function readTrackerData(token: string): Promise<{ checks: Record<string, CheckRow>; tasks: TaskItem[] }> {
  await ensureTrackerTabs(token);
  const d = await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values:batchGet?ranges=${q(`${CHECKS}!A2:F`)}&ranges=${q(`${TASKS}!A2:H`)}`);
  const vr = d.valueRanges || [];
  return { checks: parseChecks(vr[0]?.values || []), tasks: parseTasks(vr[1]?.values || []) };
}

const CARRY_OVER_MAX_AGE_MS = 14 * 86_400_000;
/** A previous cycle is only shown (as "carry-over") if it is recent AND you already started tracking it here. */
export function shouldCarryOver(prev: Cycle, tracked: Set<string>, now: number): boolean {
  return tracked.has(prev.periodKey) && now - prev.deadline < CARRY_OVER_MAX_AGE_MS;
}

/** Which period keys have at least one recorded manual check (used to decide what is "being tracked"). */
export function trackedPeriods(checks: Record<string, CheckRow>): Set<string> {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(checks)) {
    const [period, step] = k.split("|");
    if (v.done && step && !step.startsWith(AUTO_PREFIX)) out.add(period);
  }
  return out;
}

export async function writeTask(token: string, t: TaskItem, by: string, deleted = false): Promise<void> {
  await ensureTrackerTabs(token);
  const row = [t.id, t.title, t.due, t.done, t.notes, deleted, new Date().toISOString(), by];
  const ids = await readRange(token, TRACKER_SHEET_ID, `${TASKS}!A2:A`);
  const idx = ids.findIndex(r => r[0] === t.id);
  if (idx >= 0) {
    const n = idx + 2;
    await gfetch(token, `${S}/${TRACKER_SHEET_ID}/values/${q(`${TASKS}!A${n}:H${n}`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [row] }) });
  } else {
    await appendRowsAt(token, TASKS, "H", [row], ids);
  }
}

export const newTaskId = () => `t-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ─── Auto-checks (READ-ONLY against report sheets / Drive) ───────────────────

export type AutoMap = Record<string, AutoResult>;
export type AutoByPeriod = Record<string, AutoMap>; // periodKey → step → result

const parseMoney = (s: string | undefined) => {
  const n = parseFloat(String(s ?? "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const MONTH_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Ad Spend: first tab, row1 = years, row2 = month labels, row "Amazon…" = values. */
export function adSpendFromGrid(grid: string[][], y: number, m: number): AutoResult {
  const years = grid[0] || [], months = grid[1] || [];
  const amazonRow = grid.find(r => /^amazon/i.test((r[0] || "").trim()));
  if (!amazonRow) return { state: "unknown", detail: "No 'Amazon' row found" };
  for (let c = 1; c < Math.max(years.length, months.length); c++) {
    if (String(years[c]).trim() !== String(y)) continue;
    if ((months[c] || "").trim().toLowerCase().slice(0, 3) !== MONTH_ABBR[m - 1]) continue;
    const v = parseMoney(amazonRow[c]);
    if (Number.isNaN(v)) return { state: "no", detail: "Month column is blank" };
    return v > 0 ? { state: "ok", detail: `Amazon ad spend $${v.toFixed(2)}` } : { state: "no", detail: "Month column is still $0.00" };
  }
  return { state: "unknown", detail: `No ${MONTHS[m - 1]} ${y} column found` };
}

/**
 * CPRO Sales All Time: column A of "Amazon Week over Week" / "Amazon Month over Month" lists each period as
 * "MM/DD/YYYY-MM/DD/YYYY" (newest first) with the Grand Total in column B. The step is done when the cycle's
 * range is there with a total. A row with the same start date but a different end date also counts (typo or format
 * difference) and says so. Edit time is never used, so an early run is fine.
 */
export function allTimeFromGrid(rows: string[][], c: Cycle): AutoResult {
  const want = (c.rangeText || "").replace(/\s+/g, "");
  if (!want) return { state: "unknown", detail: "No date range to look for" };
  const startPart = want.split("-")[0] + "-";
  let near: string[] | undefined;
  for (const r of rows) {
    const a = (r[0] || "").replace(/\s+/g, "");
    if (!a) continue;
    const hasTotal = !Number.isNaN(parseMoney(r[1]));
    if (a === want) {
      return hasTotal ? { state: "ok", detail: `Range ${c.rangeText} is in the sheet (total ${String(r[1]).trim()})` }
        : { state: "no", detail: `Range ${c.rangeText} is there but has no total yet` };
    }
    if (!near && hasTotal && a.startsWith(startPart)) near = r;
  }
  if (near) return { state: "ok", detail: `Found ${String(near[0]).trim()} (same start, different end date; total ${String(near[1]).trim()})` };
  return { state: "no", detail: `Range ${c.rangeText} is not in the sheet yet` };
}

/**
 * Tebra upload: the MSDx dashboard's Change Log (column A, "YYYY-MM-DD HH:MM:SS") gets one batch of rows each time a new
 * report is uploaded. Only that timestamp column is read (the other columns hold patient data). The upload counts for
 * this cycle when a batch is dated from the cycle's Tuesday up to (not including) next Tuesday. An upload that changed
 * nothing is not logged, so "no" here only means "nothing logged": a person can still tick it.
 */
export function uploadFromChangeLog(col: string[][], c: Cycle): AutoResult {
  const tue = isoDate(toPht(c.windowStart)), nextTue = isoDate(toPht(c.nextStart));
  let best = "";
  for (const r of col) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec((r[0] || "").trim());
    if (m && m[1] >= tue && m[1] < nextTue && m[1] > best) best = m[1];
  }
  return best
    ? { state: "ok", detail: `Upload logged in the dashboard's Change Log on ${best}` }
    : { state: "no", detail: "No upload logged in the dashboard's Change Log yet (an upload that changed nothing is not logged: tick it yourself)" };
}

/**
 * Tebra data checks, done by code on the MSDx dashboard's own sheet. Only Claim ID and Date of Service columns are read
 * (no names or other patient fields), and only counts and dates are ever shown.
 *  - check: the newest Date of Service in Raw Data falls on or after the Monday of the report week (the Wednesday it is
 *    due minus 9 days; the report covers that Monday to Sunday). The dashboard's "This Week" filter is the newest data week.
 *  - final: that data has reached the Claims tab the dashboard reads (every Raw Data Claim ID is there and the Claims tab's
 *    newest Date of Service is in the report week), and the upload was logged.
 * A week with no new visits shows nothing newer, so "no" only means "not shown": a person can still tick it.
 */
export function tebraDataChecks(
  raw: string[][], claims: string[][], c: Cycle, uploaded: boolean,
): { check: AutoResult; final: AutoResult } {
  const wed = toPht(c.deadline);
  const mon = addDays(wed, -9), sun = addDays(wed, -3);
  const monMs = Date.UTC(mon.y, mon.m - 1, mon.d);
  const week = `${MONTHS[mon.m - 1].slice(0, 3)} ${mon.d}–${MONTHS[sun.m - 1].slice(0, 3)} ${sun.d}`;
  const fmt = (ms: number) => { const d = new Date(ms); return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; };
  const rawMax = latestDateIn(raw.map(r => [r[1] ?? ""]));
  const claimsMax = latestDateIn(claims.map(r => [r[1] ?? ""]));
  const claimIds = new Set(claims.map(r => String(r[0] ?? "").trim()).filter(Boolean));
  const rawIds = raw.map(r => String(r[0] ?? "").trim()).filter(Boolean);
  const missing = rawIds.filter(id => !claimIds.has(id)).length;

  const check: AutoResult = rawMax == null
    ? { state: "unknown", reason: "error", detail: "No service dates found in the dashboard sheet's Raw Data" }
    : rawMax >= monMs
      ? { state: "ok", detail: `Newest service date in the dashboard sheet is ${fmt(rawMax)} (report week ${week}); ${rawIds.length} claims in Raw Data` }
      : { state: "no", detail: `Newest service date in the dashboard sheet is only ${fmt(rawMax)}; the report week ${week} is not there yet (a week with no visits shows nothing newer: tick it yourself)` };

  let final: AutoResult;
  if (check.state !== "ok") final = { state: check.state === "unknown" ? "unknown" : "no", detail: "Waiting for the new week's data to show in the dashboard sheet" };
  else if (missing > 0) final = { state: "no", detail: `${missing} claim${missing === 1 ? "" : "s"} in Raw Data not in the Claims tab yet: press 🔄 Sync & Refresh on the dashboard` };
  else if (claimsMax == null || claimsMax < monMs) final = { state: "no", detail: `The Claims tab the dashboard reads has no service date from the report week ${week} yet` };
  else if (!uploaded) final = { state: "no", detail: "Data is in the Claims tab, but no upload is logged for this week yet" };
  else final = { state: "ok", detail: `Dashboard data is current: all ${rawIds.length} claims synced, newest service date ${fmt(claimsMax)}, upload logged` };
  return { check, final };
}

/** First number in a list of cells after the cell that says "Total" (Amazon weekly tab layout: label in D, total in E). */
export function weeklyTabTotal(rows: string[][]): number | null {
  for (const r of rows) {
    const i = r.findIndex(c => String(c ?? "").trim().toLowerCase() === "total");
    if (i < 0) continue;
    for (const c of r.slice(i + 1)) { const n = parseMoney(c); if (!Number.isNaN(n)) return n; }
  }
  return null;
}

/**
 * CPRO Weekly "sheet checked": the weekly tab on the Amazon Sales Report has a Total, and the same week on CPRO Sales All
 * Time ("Amazon Week over Week", column A range, column B total) shows the same figure (to the cent).
 */
export function sheetCheckWeekly(tabRows: string[][] | null, allTime: string[][], c: Cycle): AutoResult {
  if (!tabRows) return { state: "no", detail: `No weekly tab ${c.tabName} yet` };
  const tabTotal = weeklyTabTotal(tabRows);
  if (tabTotal == null) return { state: "no", detail: `Tab ${c.tabName} has no Total row yet` };
  const want = (c.rangeText || "").replace(/\s+/g, "");
  const row = allTime.find(r => String(r[0] ?? "").replace(/\s+/g, "") === want);
  if (!row || Number.isNaN(parseMoney(row[1]))) return { state: "no", detail: `Tab total is $${tabTotal.toFixed(2)}; the week is not in Sales All Time yet` };
  const at = parseMoney(row[1]);
  return Math.abs(at - tabTotal) < 0.005
    ? { state: "ok", detail: `Tab total $${tabTotal.toFixed(2)} matches Sales All Time` }
    : { state: "no", detail: `Tab total $${tabTotal.toFixed(2)} does not match Sales All Time $${at.toFixed(2)}` };
}

/**
 * CPRO Weekly dashboard check: the week's row is on the Hub "Stats" tab the dashboard reads (column A holds the week as
 * "MM/DD/YYYY-MM/DD/YYYY" or with spaces, Sunday to Saturday) and its first figures (columns B and C) are filled.
 */
export function hubWeekPresent(rows: string[][], c: Cycle): AutoResult {
  const norm = (x: unknown) => String(x ?? "").replace(/\s+/g, "");
  const want = norm(c.rangeText);
  const start = want.split("-")[0];
  for (const r of rows) {
    const a = norm(r[0]);
    if (!a || !(a === want || a.startsWith(start + "-"))) continue;
    const filled = [r[1], r[2]].some(v => String(v ?? "").trim() !== "");
    return filled ? { state: "ok", detail: `Week ${c.rangeText} is on the Hub Stats tab the dashboard reads` }
      : { state: "no", detail: `Week ${c.rangeText} is on the Hub Stats tab but its figures are empty` };
  }
  return { state: "no", detail: `Week ${c.rangeText} is not on the Hub Stats tab yet` };
}

const MON_ABBR3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** Website & Storage sheet: the data month has both a "<Mon> Web <YYYY>" and a "<Mon> Storage <YYYY>" tab. Returns the titles. */
export function webStorageTabTitles(titles: { title: string }[], c: Cycle): { web?: string; storage?: string } {
  if (!c.month) return {};
  const mon = MON_ABBR3[c.month.m - 1];
  const out: { web?: string; storage?: string } = {};
  for (const t of titles) {
    const m = /^([a-z]+)\s+(web|storage)\s+(\d{4})$/i.exec((t.title || "").trim());
    if (!m || m[3] !== String(c.month.y) || !m[1].toLowerCase().startsWith(mon)) continue;
    if (m[2].toLowerCase() === "web") out.web = t.title; else out.storage = t.title;
  }
  return out;
}

/**
 * Brand Payout sheet, "Payout Summary" tab: columns A label, B payout date, C platform. A month is done when it has a
 * "Website Sales" row and a "Storage Fee" row dated the 1st of the month after the data month. The label text is ignored
 * (it has typos); the payout date and the platform decide.
 */
export function payoutRowsPresent(rows: string[][], c: Cycle): AutoResult {
  if (!c.month) return { state: "unknown", detail: "No month" };
  const ny = c.month.m === 12 ? c.month.y + 1 : c.month.y, nm = c.month.m === 12 ? 1 : c.month.m + 1;
  const want = `${nm}/1/${ny}`;
  const has = (rx: RegExp) => rows.some(r => String(r[1] ?? "").trim() === want && rx.test(String(r[2] ?? "")));
  const web = has(/^website/i), sto = has(/^storage/i);
  if (web && sto) return { state: "ok", detail: `Payout Summary has the Website Sales and Storage Fee rows dated ${want}` };
  const missing = [!web && "Website Sales", !sto && "Storage Fee"].filter(Boolean).join(" and ");
  return { state: "no", detail: `Payout Summary has no ${missing} row dated ${want} yet` };
}

/**
 * Shamrock Recon "Raw" tab check (columns A = Transaction Date M/D/YYYY, B = Type). The export has Invoice and Credit rows
 * only; the step is done once the Raw tab holds Invoice/Credit rows dated inside the data month. Payment rows (added later
 * for the settled-flag work) and other months are ignored. Reads only these two columns.
 */
export function shamrockRawFromGrid(rows: string[][], month: { y: number; m: number; lastDay: number }): AutoResult {
  if (!rows || rows.length === 0) return { state: "unknown", reason: "error", detail: "The Raw tab came back empty" } as AutoResult;
  const start = Date.UTC(month.y, month.m - 1, 1), end = Date.UTC(month.y, month.m - 1, month.lastDay);
  let n = 0, last = 0;
  for (const r of rows) {
    if (!/^(invoice|credit)/i.test(String(r[1] ?? "").trim())) continue;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(r[0] ?? "").trim());
    if (!m) continue;
    const t = Date.UTC(+m[3], +m[1] - 1, +m[2]);
    if (t >= start && t <= end) { n++; if (t > last) last = t; }
  }
  const name = MONTHS[month.m - 1];
  if (n === 0) return { state: "no", detail: `No Invoice/Credit rows dated ${name} ${month.y} in the Raw tab yet` };
  const d = new Date(last);
  return { state: "ok", detail: `${n} Invoice/Credit rows dated ${name} ${month.y} in the Raw tab (latest ${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())})` };
}

/**
 * Toast Payroll Audit "raw" tab check: column B (Check Date(s)) holds this run's check date (M/D/YYYY). Only that one
 * column is read: the tab also has SSNs, birth dates and addresses, which are never fetched.
 */
export function toastPayrollRawFromCol(col: string[][], checkDate: string): AutoResult {
  if (!col || col.length === 0) return { state: "unknown", reason: "error", detail: "The raw tab came back empty" } as AutoResult;
  const want = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(checkDate);
  if (!want) return { state: "unknown", reason: "error", detail: "No check date for this run" } as AutoResult;
  const key = (m: RegExpExecArray) => `${+m[1]}/${+m[2]}/${m[3]}`;
  const target = key(want);
  let n = 0;
  for (const r of col) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(r[0] ?? "").trim());
    if (m && key(m) === target) n++;
  }
  return n > 0
    ? { state: "ok", detail: `${n} employee rows with check date ${target} are in the raw tab` }
    : { state: "no", detail: `No rows with check date ${target} in the raw tab yet` };
}

/** The temporary "import" tab must be gone, and only once the pay period is really in raw (so it can't tick early). */
export function toastPayrollCleanup(raw: AutoResult | undefined, tabTitles: string[]): AutoResult {
  if (!raw || raw.state === "unknown") return { state: "unknown", reason: "error", detail: "Could not read the raw tab" } as AutoResult;
  if (raw.state !== "ok") return { state: "no", detail: "Waiting for the pay period to be added to the raw tab" };
  return tabTitles.some(t => t.trim().toLowerCase() === "import")
    ? { state: "no", detail: "The temporary 'import' tab is still in the sheet" }
    : { state: "ok", detail: "The pay period is in raw and the 'import' tab is gone" };
}

const DATE_RX = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
/** Latest date (ms, UTC midnight) found in a column of strings; M/D/YYYY or YYYY-MM-DD. */
export function latestDateIn(col: string[][]): number | null {
  let best: number | null = null;
  for (const r of col) {
    const s = (r[0] || "").trim();
    let t: number | null = null;
    const m = DATE_RX.exec(s);
    if (m) t = Date.UTC(+m[3], +m[1] - 1, +m[2]);
    else if (/^\d{4}-\d{2}-\d{2}/.test(s)) t = Date.parse(s.slice(0, 10) + "T00:00:00Z");
    if (t != null && !Number.isNaN(t) && (best == null || t > best)) best = t;
  }
  return best;
}

const settle = async <T,>(p: Promise<T>): Promise<T | { __err: TrackerApiError }> => {
  try { return await p; } catch (e: any) { return { __err: e instanceof TrackerApiError ? e : new TrackerApiError(String(e && e.message || e), 0) }; }
};
const isErr = (v: any): v is { __err: TrackerApiError } => v && typeof v === "object" && "__err" in v;
export function reasonFor(e: TrackerApiError): AutoReason {
  if (e.status === 401) return "auth";
  if (e.status === 403 || e.status === 404) return "access";
  if (e.status === 0 || e.status === 429 || e.status >= 500) return "busy";
  return "error";
}
const unknown = (e: TrackerApiError): AutoResult => ({ state: "unknown", reason: reasonFor(e), detail: e.message });

/**
 * Month-End Close, bank statements: every tracked statement whose cut-off date falls in the data month must be marked
 * downloaded on the Bank Statements Data tab (A Period, B Entity, C Bank, H Downloaded, J Cut-Off Date, K marker).
 * Deleted / old-due-date / waiting rows are ignored. Nothing tracked for that month = can't tell (never red).
 */
/** Entities whose bank statements are not part of Norlan's month-end close. */
const CLOSE_BANK_EXCLUDED = /(^|[^A-Za-z0-9])(E1|4G|4YR)([^A-Za-z0-9]|$)/i;
export function bankStatementsFromGrid(grid: any[][], month: { y: number; m: number }): AutoResult {
  const ym = `${month.y}-${pad(month.m)}`;
  let total = 0; const missing: string[] = [];
  for (const row of grid) {
    if (!row || row.length < 10) continue;
    const bank = String(row[2] ?? "").trim(), entity = String(row[1] ?? "").trim();
    const cut = String(row[9] ?? "").trim();
    if (!bank || !entity || !cut.startsWith(ym)) continue;
    if (CLOSE_BANK_EXCLUDED.test(entity)) continue; // not Norlan's entities
    if (/^(deleted|old due date|waiting)/i.test(String(row[10] ?? "").trim())) continue;
    total++;
    const dl = row[7] === true || /^(true|yes|ready)$/i.test(String(row[7] ?? "").trim());
    if (!dl) missing.push(`${bank} (${entity})`);
  }
  if (total === 0) return { state: "unknown", reason: "error", detail: `No statements are tracked for ${MONTHS[month.m - 1]} ${month.y} on the Bank Statements page` };
  if (missing.length === 0) return { state: "ok", detail: `All ${total} statements for ${MONTHS[month.m - 1]} are marked downloaded` };
  return { state: "no", detail: `${total - missing.length} of ${total} downloaded · still open: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? ` +${missing.length - 4} more` : ""}` };
}

export interface AutoCheckOutput { byPeriod: AutoByPeriod; errors: string[] }

/** Auto steps (per cycle) that still need a read, given the already-confirmed set ("period|step"). */
export function pendingAutoSteps(cycles: Cycle[], confirmed: Set<string>): { cycle: Cycle; steps: string[] }[] {
  return cycles
    .map(c => ({
      cycle: c,
      steps: reportById(c.reportId).steps.filter(s => !s.from && (s.kind === "auto" || s.autoAlso) && !confirmed.has(`${c.periodKey}|${s.key}`)).map(s => s.key),
    }))
    .filter(x => x.steps.length > 0);
}

/**
 * Runs the auto-checks still needed. READ-ONLY against report sheets / Drive.
 * Steps in `confirmed` ("periodKey|step") are skipped, and a source is only read if some pending step
 * needs it, so a fully-confirmed report costs zero reads.
 */
export async function runAutoChecks(token: string, cycles: Cycle[], confirmed: Set<string> = new Set()): Promise<AutoCheckOutput> {
  const byPeriod: AutoByPeriod = {};
  const errors: string[] = [];
  const pending = pendingAutoSteps(cycles, confirmed);
  const needs = (rid: ReportId, step: string) => pending.some(p => p.cycle.reportId === rid && p.steps.includes(step));
  const anyNeeds = (rids: ReportId[], step: string) => rids.some(r => needs(r, step));
  const none = Promise.resolve(null);

  const [ftaTabs, amzTabs, usuFiles, allTimeWeek, allTimeMonth, toastCol, adGrid, hubStats, wsTitles, payoutGrid, bankGrid, shamrockRaw, tpRaw, tpTabs] = await Promise.all([
    needs("fta", "run") ? settle(sheetTitles(token, SRC.ftaSheet)) : none,
    anyNeeds(["cprow", "cprom"], "run") || needs("cprow", "sheet") ? settle(sheetTitles(token, SRC.amazonSales)) : none,
    needs("fta", "invoice") ? settle(gfetch(token, `${D}?q=${q(`'${SRC.usuFolder}' in parents and trashed=false`)}&orderBy=createdTime%20desc&pageSize=15&fields=files(id,name,createdTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`)) : none,
    needs("cprow", "alltime") || needs("cprow", "sheet") ? settle(readRange(token, SRC.salesAllTime, "'Amazon Week over Week'!A4:B400")) : none,
    needs("cprom", "alltime") ? settle(readRange(token, SRC.salesAllTime, "'Amazon Month over Month'!A4:B400")) : none,
    needs("toast", "run") ? settle(readRange(token, SRC.toastRecon, "'Toast Data'!E:E")) : none,
    needs("cprom", "adspend") ? settle(readRange(token, SRC.adSpend, "A1:Z30")) : none,
    needs("cprow", "dashboard") ? settle(readRange(token, SRC.hub, "Stats!A1:C4000")) : none,
    needs("cprom", "webstorage") || needs("cprom", "dashboard") ? settle(sheetTitles(token, SRC.webStorage)) : none,
    needs("cprom", "payout") || needs("cprom", "dashboard") ? settle(readRange(token, SRC.brandPayout, "'Payout Summary'!A1:C800")) : none,
    needs("close", "bank") ? settle(readRange(token, SRC.bankStatements, "'Bank Statements Data'!A1:K1000")) : none,
    needs("shamrock", "raw") ? settle(readRange(token, SRC.shamrockRecon, "Raw!A2:B5000")) : none,
    needs("toastpay", "raw") || needs("toastpay", "cleanup") ? settle(readRange(token, SRC.toastPayroll, "raw!B2:B1500")) : none,
    needs("toastpay", "cleanup") ? settle(sheetTitles(token, SRC.toastPayroll)) : none,
  ]);

  for (const { cycle: c, steps } of pending) {
    const m: AutoMap = (byPeriod[c.periodKey] = {});
    const want = new Set(steps);
    if (c.reportId === "fta") {
      if (want.has("run")) {
        if (isErr(ftaTabs)) { m.run = unknown(ftaTabs.__err); errors.push("FTA sheet: " + ftaTabs.__err.message); }
        else if (ftaTabs) m.run = (ftaTabs as any[]).some(t => t.title === c.tabName)
          ? { state: "ok", detail: `Tab ${c.tabName} found` } : { state: "no", detail: `No tab ${c.tabName} yet` };
      }
      if (want.has("invoice")) {
        if (isErr(usuFiles)) { m.invoice = unknown(usuFiles.__err); errors.push("USU folder: " + usuFiles.__err.message); }
        else if (usuFiles) {
          const hit = ((usuFiles as any).files || []).find((f: any) => {
            const t = Date.parse(f.createdTime);
            return t >= c.windowStart && t < c.nextStart && /^USU\s/i.test(f.name || "");
          });
          m.invoice = hit ? { state: "ok", detail: hit.name } : { state: "no", detail: "No new USU invoice in the folder yet" };
        }
      }
    }
    if (c.reportId === "cprow" || c.reportId === "cprom") {
      if (want.has("run")) {
        if (isErr(amzTabs)) { m.run = unknown(amzTabs.__err); errors.push("Amazon Sales Report: " + amzTabs.__err.message); }
        else if (amzTabs) m.run = (amzTabs as any[]).some(t => amazonTabMatches(t.title || "", c))
          ? { state: "ok", detail: `Tab ${c.tabName} found` } : { state: "no", detail: `No tab ${c.tabName} yet` };
      }
      if (want.has("alltime")) {
        const src = c.reportId === "cprow" ? allTimeWeek : allTimeMonth;
        if (isErr(src)) { m.alltime = unknown(src.__err); errors.push("Sales All Time: " + src.__err.message); }
        else if (src) m.alltime = allTimeFromGrid(src as string[][], c);
      }
    }
    if (c.reportId === "cprow" && want.has("sheet")) {
      const bad = isErr(amzTabs) ? amzTabs : isErr(allTimeWeek) ? allTimeWeek : null;
      if (bad) { m.sheet = unknown(bad.__err); errors.push("CPRO weekly sheet check: " + bad.__err.message); }
      else if (amzTabs && allTimeWeek) {
        const tab = (amzTabs as any[]).find(t => amazonTabMatches(t.title || "", c));
        let rows: string[][] | null = null;
        if (tab) {
          const got = await settle(readRange(token, SRC.amazonSales, `'${String(tab.title).replace(/'/g, "''")}'!D1:E120`));
          if (isErr(got)) { m.sheet = unknown(got.__err); errors.push("Amazon Sales Report tab: " + got.__err.message); }
          else rows = got as string[][];
        }
        if (!m.sheet) m.sheet = sheetCheckWeekly(rows, allTimeWeek as string[][], c);
      }
    }
    if (c.reportId === "cprow" && want.has("dashboard")) {
      if (isErr(hubStats)) { m.dashboard = unknown(hubStats.__err); errors.push("CPRO Hub Stats: " + hubStats.__err.message); }
      else if (hubStats) m.dashboard = hubWeekPresent(hubStats as string[][], c);
    }
    if (c.reportId === "cprom" && c.month && (want.has("webstorage") || want.has("dashboard") || want.has("payout"))) {
      let ws: AutoResult | undefined, po: AutoResult | undefined;
      if (isErr(wsTitles)) { ws = unknown(wsTitles.__err); errors.push("Website & Storage sheet: " + wsTitles.__err.message); }
      else if (wsTitles) {
        const t = webStorageTabTitles(wsTitles as { title: string }[], c);
        if (t.web && t.storage) {
          const rd = async (title: string) => settle(readRange(token, SRC.webStorage, `'${title.replace(/'/g, "''")}'!A1:C10`));
          const [w, st] = await Promise.all([rd(t.web), rd(t.storage)]);
          const filled = (g: any) => !isErr(g) && Array.isArray(g) && g.some((r: string[]) => r.some(v => String(v ?? "").trim() !== ""));
          ws = isErr(w) || isErr(st) ? { state: "unknown", reason: "busy", detail: "Could not read the Website & Storage tabs" }
            : filled(w) && filled(st) ? { state: "ok", detail: `Tabs "${t.web}" and "${t.storage}" are there and filled` }
            : { state: "no", detail: `Tabs "${t.web}" and "${t.storage}" exist but are empty` };
        } else {
          const missing = [!t.web && "Web", !t.storage && "Storage"].filter(Boolean).join(" and ");
          ws = { state: "no", detail: `No ${missing} tab for ${MONTHS[c.month.m - 1]} ${c.month.y} on the Website & Storage sheet yet` };
        }
      }
      if (isErr(payoutGrid)) { po = unknown(payoutGrid.__err); errors.push("Brand Payout sheet: " + payoutGrid.__err.message); }
      else if (payoutGrid) po = payoutRowsPresent(payoutGrid as string[][], c);
      if (want.has("webstorage") && ws) m.webstorage = ws;
      if (want.has("payout") && po) m.payout = po;
      if (want.has("dashboard")) {
        const okAll = (k: string, r?: AutoResult) => confirmed.has(`${c.periodKey}|${k}`) || r?.state === "ok";
        const allTimeOk = confirmed.has(`${c.periodKey}|alltime`) || m.alltime?.state === "ok";
        const unk = [ws, po].some(r => r?.state === "unknown");
        m.dashboard = okAll("webstorage", ws) && okAll("payout", po) && allTimeOk
          ? { state: "ok", detail: "All the data the dashboard reads is in place (Sales All Time, Website & Storage, Brand Payout)" }
          : { state: unk ? "unknown" : "no", detail: "Waiting for Sales All Time, Website & Storage and Brand Payout to be filled in" };
      }
    }
    if (c.reportId === "cprom" && c.month && want.has("adspend")) {
      if (isErr(adGrid)) { m.adspend = unknown(adGrid.__err); errors.push("Ad Spend: " + adGrid.__err.message); }
      else if (adGrid) m.adspend = adSpendFromGrid(adGrid as string[][], c.month.y, c.month.m);
    }
    if (c.reportId === "close" && c.month && want.has("bank")) {
      if (isErr(bankGrid)) { m.bank = unknown(bankGrid.__err); errors.push("Bank Statements sheet: " + bankGrid.__err.message); }
      else if (bankGrid) m.bank = bankStatementsFromGrid(bankGrid as any[][], c.month);
    }
    if (c.reportId === "toastpay" && (want.has("raw") || want.has("cleanup"))) {
      if (isErr(tpRaw)) {
        for (const k of ["raw", "cleanup"]) if (want.has(k)) m[k] = unknown(tpRaw.__err);
        errors.push("Toast Payroll Audit: " + tpRaw.__err.message);
      } else if (tpRaw) {
        const rawRes = toastPayrollRawFromCol(tpRaw as string[][], c.rangeText || "");
        if (want.has("raw")) m.raw = rawRes;
        if (want.has("cleanup")) {
          if (isErr(tpTabs)) { m.cleanup = unknown(tpTabs.__err); errors.push("Toast Payroll Audit: " + tpTabs.__err.message); }
          else if (tpTabs) m.cleanup = toastPayrollCleanup(rawRes, (tpTabs as any[]).map(t => String(t.title || "")));
        }
      }
    }
    if (c.reportId === "shamrock" && c.month && want.has("raw")) {
      if (isErr(shamrockRaw)) { m.raw = unknown(shamrockRaw.__err); errors.push("Shamrock Recon: " + shamrockRaw.__err.message); }
      else if (shamrockRaw) m.raw = shamrockRawFromGrid(shamrockRaw as string[][], c.month);
    }
    if (c.reportId === "toast" && c.month && want.has("run")) {
      if (isErr(toastCol)) { m.run = unknown(toastCol.__err); errors.push("Toast Recon: " + toastCol.__err.message); }
      else if (toastCol) {
        const latest = latestDateIn(toastCol as string[][]);
        const monthEnd = Date.UTC(c.month.y, c.month.m - 1, c.month.lastDay);
        if (latest == null) m.run = { state: "unknown", reason: "error", detail: "No settled dates found" };
        else {
          const d = new Date(latest);
          const txt = `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`;
          m.run = latest >= monthEnd ? { state: "ok", detail: `Latest settled date ${txt}` } : { state: "no", detail: `Latest settled date is only ${txt}` };
        }
      }
    }
  }
  return { byPeriod, errors: [...new Set(errors)] };
}

// ─── History (built only from the Checks tab; no extra reads) ─────────────────

/** Tracking starts on this date (Philippine time). Earlier runs are not listed in History. */
export const TRACKING_START_MS = fromPht(2026, 6, 1, 0, 0);

/** step_key used to mark a run as "No report due" (for example an FTA school-break week). */
export const SKIP_STEP = "skip";
export const isSkipped = (checks: Record<string, { done: boolean }>, periodKey: string) => !!checks[`${periodKey}|${SKIP_STEP}`]?.done;

export interface HistoryRow {
  reportId: ReportId; reportName: string; periodKey: string; label: string;
  windowStart: number; deadline: number;
  status: "done" | "partial" | "none" | "skipped";
  done: number; total: number;
  lastAt: string;            // ISO of the most recent tick/confirmation recorded for this run ("" if none)
  groupKey: string;          // "YYYY-MM" the week belongs to (weekly reports only; "" for monthly reports)
  groupLabel: string;        // "September 2026"
}

/** Month a weekly run is grouped under = the month its displayed week starts in. */
export function weeklyGroup(periodKey: string): { key: string; label: string } {
  const [kind, date] = periodKey.split(":");
  const [y, m, d] = date.split("-").map(Number);
  const start = kind === "cprow" ? toPht(fromPht(y, m, d - 8, 12)) : { y, m, d };
  return { key: `${start.y}-${pad(start.m)}`, label: `${MONTHS[start.m - 1]} ${start.y}` };
}

/**
 * Past runs since TRACKING_START_MS (newest first), computed from what is stored in the tracker sheet.
 * The currently active run is skipped (it is shown in the cards above). Runs from before the tracker
 * existed have no rows, so they come back as status "none". A run marked with the "skip" step is "skipped".
 */
export function historyRows(now: number, checks: Record<string, CheckRow>, startMs: number = TRACKING_START_MS): HistoryRow[] {
  const flat: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(checks)) flat[k] = v.done;
  const unticked = explicitUnticks(checks);
  const startMonth = toPht(startMs);
  const out: HistoryRow[] = [];
  for (const rep of REPORTS) {
    const started = cyclesAround(rep.id, now).filter(c => c.windowStart <= now).sort((a, b) => b.windowStart - a.windowStart);
    const past = started.slice(1).filter(c =>
      c.month ? (c.month.y * 12 + c.month.m >= startMonth.y * 12 + startMonth.m) : c.windowStart >= startMs);
    for (const c of past) {
      const st = stepStates(rep, c, undefined, flat, unticked, {});
      const done = rep.steps.filter(s => st[s.key] === "done").length;
      let lastAt = "";
      for (const s of [...rep.steps.map(x => x.key), SKIP_STEP]) {
        for (const key of [`${c.periodKey}|${s}`, `${c.periodKey}|${AUTO_PREFIX}${s}`]) {
          const r = checks[key];
          if (r && r.at && r.at > lastAt) lastAt = r.at;
        }
      }
      const g = c.month ? { key: "", label: "" } : weeklyGroup(c.periodKey);
      out.push({
        reportId: rep.id, reportName: rep.name, periodKey: c.periodKey, label: c.label,
        windowStart: c.windowStart, deadline: c.deadline,
        status: isSkipped(checks, c.periodKey) ? "skipped" : done === rep.steps.length ? "done" : done > 0 ? "partial" : "none",
        done, total: rep.steps.length, lastAt, groupKey: g.key, groupLabel: g.label,
      });
    }
  }
  return out;
}

// ─── Reminder pop-up (Norlan only; the component decides who sees it) ─────────

export interface ReminderItem {
  rep: ReportDef; cycle: Cycle; status: Status;
  /** Steps that are known to be not done yet (an automatic step that could not be read is not listed). */
  pending: StepDef[];
  /** Things waiting for you right now, in workflow order (for example "the draft to Mark is ready"). */
  notes: { text: string; url?: string }[];
}

/**
 * FTA email drafts made by the email routine (Checks rows draft-mark / draft-client, evidence holds the Gmail link).
 * A note shows only while the step it prepares is still open, so it appears at the right moment in the workflow:
 * the Mark draft after Monica's invoice arrived, the client draft after Mark approved.
 */
export function draftNotes(
  reportId: ReportId, cycle: Cycle, checks: Record<string, CheckRow>, states: Record<string, StepState>,
): { text: string; url?: string }[] {
  if (reportId !== "fta") return [];
  const out: { text: string; url?: string }[] = [];
  const link = (k: string) => (/https?:\/\/\S+/.exec(checks[`${cycle.periodKey}|${k}`]?.evidence || "") || [])[0];
  if (checks[`${cycle.periodKey}|draft-mark`]?.done && states.mark !== "done")
    out.push({ text: "Draft to Mark is ready in Gmail: attach Monica's invoice, check it, then send.", url: link("draft-mark") });
  if (checks[`${cycle.periodKey}|draft-client`]?.done && states.client !== "done")
    out.push({ text: "Mark approved. Draft to the client is ready in Gmail: attach the invoice, then send.", url: link("draft-client") });
  return out;
}

/**
 * Reports that are open right now (due, in progress or overdue, current run plus a recent carry-over) with at least one
 * step still pending. Overdue first, then by deadline. Skipped weeks and runs that are not open yet are left out.
 */
export function reminderItems(now: number, checks: Record<string, CheckRow>, auto: AutoByPeriod = {}): ReminderItem[] {
  const flat: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(checks)) flat[k] = v.done;
  const unticked = explicitUnticks(checks);
  const tracked = trackedPeriods(checks);
  const out: ReminderItem[] = [];
  for (const rep of REPORTS) {
    const view = cycleView(rep.id, now);
    const cycles = [view.active];
    if (view.previous && shouldCarryOver(view.previous, tracked, now)) cycles.push(view.previous);
    for (const cycle of cycles) {
      if (isSkipped(checks, cycle.periodKey)) continue;
      // No nagging before the day: a run is only reminded about on its due date (PHT) or after it.
      if (isoDate(toPht(cycle.deadline)) > isoDate(toPht(now))) continue;
      const states = stepStates(rep, cycle, auto[cycle.periodKey], flat, unticked, auto);
      const status = cycleStatus(rep, cycle, states, now);
      if (status !== "due" && status !== "progress" && status !== "overdue") continue;
      const pending = rep.steps.filter(st => states[st.key] === "open" && !st.from); // mirrored steps are listed under their own card
      const notes = draftNotes(rep.id, cycle, checks, states);
      if (pending.length) out.push({ rep, cycle, status, pending, notes });
    }
  }
  const rank = (s: Status) => (s === "overdue" ? 0 : s === "due" ? 1 : 2);
  return out.sort((a, b) => rank(a.status) - rank(b.status) || a.cycle.deadline - b.cycle.deadline);
}

export interface DueTodayItem { rep: ReportDef; cycle: Cycle; done: boolean }
/**
 * Reports whose due date is TODAY (PHT), finished or not. The page hides finished reports once they are past due,
 * so the pop-up is where a finished report is acknowledged on its due date.
 */
export function dueTodayReports(now: number, checks: Record<string, CheckRow>, auto: AutoByPeriod = {}): DueTodayItem[] {
  const flat: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(checks)) flat[k] = v.done;
  const unticked = explicitUnticks(checks);
  const today = isoDate(toPht(now));
  const out: DueTodayItem[] = [];
  for (const rep of REPORTS) {
    const view = cycleView(rep.id, now);
    for (const cycle of [view.active, view.previous]) {
      if (!cycle || isoDate(toPht(cycle.deadline)) !== today) continue;
      if (isSkipped(checks, cycle.periodKey)) continue;
      if (out.some(o => o.cycle.periodKey === cycle.periodKey)) continue;
      const states = stepStates(rep, cycle, auto[cycle.periodKey], flat, unticked, auto);
      out.push({ rep, cycle, done: cycleStatus(rep, cycle, states, now) === "done" });
    }
  }
  return out.sort((a, b) => a.cycle.deadline - b.cycle.deadline);
}

/**
 * The Slack check writes review tasks with id `rev-<period_key>-<step_key>` and never closes them itself.
 * Once that step is ticked in Checks (by a person or confirmed by the check), the task no longer applies,
 * so it must not keep popping up.
 */
export function reviewTaskSettled(taskId: string, checks: Record<string, CheckRow>, now: number = Date.now()): boolean {
  const m = /^rev-(.+)-([a-z_]+)$/.exec(taskId);
  if (!m) return false;
  const [, periodKey, step] = m;
  const row = checks[`${periodKey}|${step}`];
  if (row?.done) return true;
  // A later step that is ticked proves this one (the card counts it as done too), so a review task
  // for a Slack step stops nagging once you tick "final" on that run, even if the Slack step itself was never ticked.
  const rep = REPORTS.find(r => periodKey.startsWith(`${r.id}:`));
  if (!rep) return false;
  const cycle = cyclesAround(rep.id, now).find(c => c.periodKey === periodKey);
  if (!cycle) return false;
  const flat: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(checks)) flat[k] = v.done;
  return stepStates(rep, cycle, undefined, flat, explicitUnticks(checks), {})[step] === "done";
}

/** Open tasks/reminders for the pop-up: not done, soonest due first (no due date last). */
export function reminderTasks(tasks: TaskItem[], checks: Record<string, CheckRow> = {}): TaskItem[] {
  return tasks.filter(t => !t.done && t.title.trim() && !reviewTaskSettled(t.id, checks))
    .sort((x, y) => (x.due || "9999-99-99").localeCompare(y.due || "9999-99-99"));
}

// ─── Calendar events (portal local calendar) ─────────────────────────────────

export interface PlannedEvent { title: string; date: string; time: string; description: string; periodKey: string }

export function plannedCalendarEvents(now: number, horizonDays = 45, backDays = 1): PlannedEvent[] {
  const out: PlannedEvent[] = [];
  const limit = now + horizonDays * 86400_000;
  for (const rep of REPORTS) {
    for (const c of cyclesAround(rep.id, now)) {
      if (c.windowStart < now - backDays * 86400_000 || c.windowStart > limit) continue;
      const w = toPht(c.windowStart);
      const add = (e: Omit<PlannedEvent, "periodKey">) => { out.push({ ...e, periodKey: c.periodKey }); };
      if (rep.id === "close") {
        const dl = toPht(c.deadline);
        add({
          title: `📊 ${rep.name} — ${MONTHS[c.month!.m - 1]} close opens (for ${MONTHS[c.month!.m - 1]} numbers)`, date: isoDate(w), time: "09:00",
          description: `The ${MONTHS[c.month!.m - 1]} close (covers ${MONTHS[c.month!.m - 1]} numbers) opens today and is due the 7th. Most steps tick themselves as the Toast, CPRO Monthly, bank-statement checks land; the last step is your final review.`,
        });
        add({
          title: `⏰ ${rep.name} — ${MONTHS[c.month!.m - 1]} close due`, date: isoDate(dl), time: "17:00",
          description: `Everything for the ${MONTHS[c.month!.m - 1]} close must be done, then tick Final review and close on the Report Tracker.`,
        });
        continue;
      }
      const steps = rep.steps.map(s => `• ${s.label}`).join("\n");
      add({
        title: `📊 ${rep.name} — ${rep.id === "toast" ? "run today (data ready)" : rep.id === "shamrock" ? "export from Shamrock (VPN) and append to Raw" : rep.id === "toastpay" ? "pay period opens: download from Toast, add to raw" : "run script (5–7 PM PHT)"}`,
        date: isoDate(w), time: rep.id === "toast" || rep.id === "shamrock" || rep.id === "toastpay" ? "09:00" : "17:00",
        description: `${rep.script} · period: ${c.label}\n${steps}\n(Tracked on Report Tracker; times are Philippine Time.)`,
      });
      if (rep.id === "toastpay") {
        const dl = toPht(c.deadline);
        add({
          title: `⏰ ${rep.name} — due today (raw tab updated, import tab deleted, inform Micah)`,
          date: isoDate(dl), time: "17:00",
          description: `The new pay period must be in the raw tab of the Toast Payroll Audit sheet, verified, the temporary import tab deleted, then inform Micah on Slack. ${c.label}.`,
        });
      }
      if (rep.id === "shamrock") {
        const dl = toPht(c.deadline);
        add({
          title: `⏰ ${rep.name} — due today (export in the Raw tab, then inform Micah)`,
          date: isoDate(dl), time: "17:00",
          description: `Shamrock export (Invoice + Credit, previous month) must be in the Raw tab of the Shamrock Recon sheet, then inform Micah on Slack. Period: ${c.label}.`,
        });
      }
      if (rep.id === "cprom") {
        const dl = toPht(c.deadline);
        add({
          title: `⏰ ${rep.name} — deadline (manual sheets + dashboard + Micah)`,
          date: isoDate(dl), time: "17:00",
          description: `Website & Storage sheet, Brand Payout sheet, Ad Spend, dashboard check, then inform Micah. Period: ${c.label}.`,
        });
      }
    }
  }
  return out;
}
