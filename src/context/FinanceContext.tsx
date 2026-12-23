import React, { createContext, useContext, useState, useEffect } from "react";
import { User } from "firebase/auth";
import {
  APBill,
  BankAccount,
  Loan,
  ARItem,
  BankStatement,
  PayrollWeek,
  PayrollPivot,
  AuditLog,
  LoginLogEntry,
  PageRoute,
  EntityName,
  SheetMappingConfig,
  SyncLogEntry,
  PortalCalendarEvent,
  CalendarLocalEvent,
  ExternalLinkItem,
  DashboardNote,
  HeadleysItem,
  BillFlag
} from "../types";
import {
  initAuthListener,
  googleSignIn,
  logoutGoogle,
  getAccessToken,
  clearAccessToken,
  startAutoTokenRefresh,
  stopAutoTokenRefresh
} from "../services/googleAuth";
import {
  SHARED_LOGS_SHEET_ID,
  appendLogRow,
} from "../services/logsSheetService";
import {
  readAllConfig,
  writeConfigKey,
} from "../services/configSheetService";
import { readMemberItems, saveMemberItem, saveMemberItems } from "../services/memberWorkspaceService";
import { readBillFlags, saveBillFlag, saveBillFlagComment } from "../services/billFlagsService";
import { billFlagKey, baseKeyCounts, matchBillFlag } from "../utils/billFlags";
import {
  fetchGoogleCalendarEvents,
  fetchCalendarSheetEvents,
  loadCalendarSheet,
  updateAssigneeColorForRows,
  CalSheetRow,
  ColMap,
  GoogleCalendarEvent,
} from "../services/googleCalendarService";
import {
  fetchSheetValues,
  updateSheetValues,
  fetchSpreadsheetTabs,
  parseAPSheetRows,
  parseBankSheetRows,
  parseLoanSheetRows,
  parseARSheetRows,
  parseStatementSheetRows,
  parsePayrollSheetRows,
  formatAPSheetRowsForTab,
  getAPTabRange,
  formatBankSheetRows,
  formatLoanSheetRows,
  formatARSheetRows,
  formatStatementSheetRows,
  formatPayrollSheetRows,
  writeSingleAPBill,
  appendAPBill,
  appendAPBillsBatch,
  clearSingleAPBill,
  fetchAvailableAPTabs,
  writeSingleBankAccount,
  appendBankAccount,
  writeSingleLoan,
  clearSingleLoan,
  appendLoan,
  writeSingleARItem,
  appendARItem,
  writeSingleStatement,
  appendStatement,
  appendStatementsBatch,
  markStatementDeleted,
  clearStatementDeleteMarkers,
  appendNoteToSheet,
  writeSingleNote,
  clearNoteRow
} from "../services/googleSheetsService";

interface FinanceContextType {
  currentPage: PageRoute;
  setCurrentPage: (page: PageRoute) => void;
  activeMember: { id: string; name: string; color?: string } | null;
  setActiveMember: (m: { id: string; name: string; color?: string } | null) => void;
  userEmail: string;
  setUserEmail: (email: string) => void;
  isLoading: boolean;
  theme: "dark" | "light";
  toggleTheme: () => void;
  isSidebarFolded: boolean;
  toggleSidebarFold: () => void;
  
  // Google Auth
  googleUser: User | null;
  needsAuth: boolean;
  setNeedsAuth: (needed: boolean) => void;
  handleGoogleSignIn: () => Promise<void>;
  handleGoogleLogout: () => Promise<void>;
  
  // Sheet Mappings & Sync
  sheetMappings: SheetMappingConfig[];
  updateSheetMapping: (id: string, updates: Partial<SheetMappingConfig>) => void;
  syncLogs: SyncLogEntry[];
  isSyncing: boolean;
  lastSyncedAt: string | null;
  autoSyncEnabled: boolean;
  setAutoSyncEnabled: (enabled: boolean) => void;
  syncAllFromGoogleSheets: () => Promise<void>;
  syncAllToGoogleSheets: (confirmFirst?: boolean) => Promise<void>;
  syncModuleFromGoogleSheet: (moduleId: string) => Promise<void>;
  syncModuleToGoogleSheet: (moduleId: string, confirmFirst?: boolean) => Promise<void>;
  autoDetectSheetTabs: (moduleId: string) => Promise<string[]>;

  // Data
  apBills: APBill[];
  bankAccounts: BankAccount[];
  loans: Loan[];
  arItems: ARItem[];
  bankStatements: BankStatement[];
  statementTemplates: Array<{ entity: string; bank: string; cycle: string; remarks: string; statementDate: string; requestDate: string; downloaded: boolean; cutOffDate: string }>;
  payrollWeeks: PayrollWeek[];
  payrollPivot: PayrollPivot;
  auditLogs: AuditLog[];
  headleys: HeadleysItem[];
  
  // Filters
  selectedEntities: Set<string>;
  setSelectedEntities: (entities: Set<string>) => void;
  toggleEntityFilter: (entity: string) => void;
  paymentMethodFilter: string;
  setPaymentMethodFilter: (method: string) => void;
  
  availableAPEntities: string[];

  // CRUD Actions
  addBill: (bill: Omit<APBill, "id">) => APBill;
  addBillsBatch: (bills: Omit<APBill, "id">[]) => Promise<{ added: number; sheetFailed: boolean }>;
  updateBill: (bill: APBill) => void;
  toggleBillStatus: (id: string, status: "unpaid" | "paid" | "hold", paidDate?: string) => void;
  markBillPartial: (id: string, amountPaid: number, paidDate: string) => void;
  deleteBill: (id: string) => void;
  
  addBankAccount: (acc: Omit<BankAccount, "id">) => void;
  updateBankAccount: (account: BankAccount) => void;
  updateBankBalance: (id: string, newBalance: number) => void;
  copyAllBalancesToYesterday: () => void;
  deleteBankAccount: (id: string) => void;
  
  addLoan: (loan: Omit<Loan, "id">) => void;
  updateLoan: (loan: Loan) => void;
  deleteLoan: (id: string) => void;
  
  addARItem: (item: Omit<ARItem, "id">) => void;
  updateARItem: (item: ARItem) => void;
  deleteARItem: (id: string) => void;
  toggleARStage: (id: string, stage: "invoice" | "approval" | "sent" | "payment") => void;
  updateARRemarks: (id: string, remarks: string) => void;
  
  addBankStatement: (statement: Omit<BankStatement, "id">) => void;
  addBankStatementsBatch: (statements: Array<Omit<BankStatement, "id">>) => void;
  updateBankStatement: (statement: BankStatement) => void;
  toggleStatementDownload: (id: string) => void;
  deleteBankStatement: (id: string) => void;
  
  updatePayrollPivot: (newPivot: PayrollPivot) => void;
  
  // Custom Sheet Mapping Management
  addCustomSheetMapping: (mapping: Omit<SheetMappingConfig, "id">) => void;
  deleteSheetMapping: (id: string) => void;

  // Calendar Task Management
  localCalendarEvents: PortalCalendarEvent[];
  addCalendarEvent: (event: Omit<PortalCalendarEvent, "id">) => void;
  deleteCalendarEvent: (id: string) => void;
  updateCalendarEvent: (id: string, updates: Partial<Omit<PortalCalendarEvent, "id">>) => void;

  // Calendar Dashboard Sheet Local Events
  calendarLocalEvents: CalendarLocalEvent[];
  toggleCalendarLocalEventDone: (id: string) => void;

  // Google Calendar + Sheet Events (global — loaded at app start, not just when CalendarPage mounts)
  googleCalEvents: GoogleCalendarEvent[];
  setGoogleCalEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEvent[]>>;
  calSheetEvents: CalSheetRow[];
  setCalSheetEvents: React.Dispatch<React.SetStateAction<CalSheetRow[]>>;
  calSheetTab: string;
  setCalSheetTab: React.Dispatch<React.SetStateAction<string>>;
  calSheetColMap: ColMap;
  setCalSheetColMap: React.Dispatch<React.SetStateAction<ColMap>>;
  loadingGoogleCal: boolean;
  calSheetLoading: boolean;
  fetchGoogleCalEvents: (year: number, month: number) => void;
  loadCalSheetEvents: () => void;

  // Doc Scanner (global — lifted from DocScannerPage local state so an in-progress
  // scan keeps running and its results survive navigating to another page)
  docScannerFiles: File[];
  setDocScannerFiles: React.Dispatch<React.SetStateAction<File[]>>;
  docScannerResults: any[];
  setDocScannerResults: React.Dispatch<React.SetStateAction<any[]>>;
  docScannerScanning: boolean;
  setDocScannerScanning: React.Dispatch<React.SetStateAction<boolean>>;
  docScannerFolderName: string;
  setDocScannerFolderName: React.Dispatch<React.SetStateAction<string>>;
  docScannerSelectedId: string | null;
  setDocScannerSelectedId: React.Dispatch<React.SetStateAction<string | null>>;

  // External Links Management
  externalLinks: ExternalLinkItem[];
  addExternalLink: (link: Omit<ExternalLinkItem, "id">) => void;
  updateExternalLink: (id: string, updates: Partial<ExternalLinkItem>) => void;
  deleteExternalLink: (id: string) => void;
  reorderExternalLinks: (orderedIds: string[], movedId?: string, newGroup?: string) => void;

  // Calendar team-assignee roster (name → color) — config-sheet backed so a member's
  // color choice is shared across every browser/session, not just the one that set it.
  calendarAssignees: { id: string; name: string; color: string }[];
  // Each edit re-fetches the config sheet fresh and patches only the one thing that
  // changed — safe even if this tab's own calendarAssignees state is stale, so a
  // member added/removed in another session can never be silently wiped out.
  updateCalendarAssigneeColor: (id: string, color: string) => void;
  removeCalendarAssignee: (id: string) => void;
  addCalendarAssignee: (name: string, color: string) => void;
  // True once the config-sheet roster has loaded at least once (informational only —
  // every write above is safe regardless, see mutateCalendarAssignees).
  calendarAssigneesReady: boolean;

  // Quick Notes Management
  quickNotes: DashboardNote[];
  addQuickNote: (note: Omit<DashboardNote, "id">) => void;
  updateQuickNote: (id: string, updates: Partial<DashboardNote>) => void;
  deleteQuickNote: (id: string) => void;
  clearAllQuickNotes: () => void;
  bulkSeedWorkspace: (items: DashboardNote[]) => void;
  reorderQuickNotes: (orderedIds: string[]) => void;
  setMemberItemOrder: (orderedIds: string[]) => void;

  // GAS Dashboard URLs
  gasUrls: { curcumin: string; fouryr: string; ziglar: string; msdx: string };
  updateGasUrl: (key: "curcumin" | "fouryr" | "ziglar" | "msdx", url: string) => void;

  // User Auth & Switcher
  switchUser: (email: string, name?: string) => void;
  signOutUser: () => Promise<void>;

  // Auto Push (Instant Sync on Edit)
  autoPushEnabled: boolean;
  setAutoPushEnabled: (enabled: boolean) => void;

  // Sync toast notification
  syncToast: { message: string; type: "success" | "error" | "info" | "auth-error" } | null;
  clearSyncToast: () => void;
  showToast: (message: string, type?: "success" | "error" | "info" | "auth-error", duration?: number) => void;
  tokenExpired: boolean;
  clearTokenExpired: () => void;

  // Global confirm modal (replaces all window.confirm/alert/prompt native dialogs)
  confirmModal: { message: string; onConfirm: () => void } | null;
  showConfirm: (message: string, onConfirm: () => void) => void;
  clearConfirmModal: () => void;

  // Global date-picker modal — used e.g. to ask payment date when marking a bill paid
  datePickerModal: { message: string; defaultDate: string; onConfirm: (date: string) => void } | null;
  showDatePicker: (message: string, defaultDate: string, onConfirm: (date: string) => void) => void;
  clearDatePickerModal: () => void;

  importSheetData: (data: any) => void;
  logAction: (action: string, details: string) => void;

  // Global Search Deep Link
  searchHighlightId: string | null;
  setSearchHighlightId: (id: string | null) => void;

  // Logs
  loginLogs: LoginLogEntry[];
  logsSheetId: string | null;

  // Bill flags (per-bill flag + comment thread; portal-only, stored in the shared settings sheet)
  billFlags: BillFlag[];
  getBillFlag: (bill: APBill) => BillFlag | undefined;
  /** Number of bills (not flag rows) that currently have an open flag. */
  openFlagBillCount: number;
  flagBill: (bill: APBill, reason: string, comment: string) => void;
  addBillFlagComment: (flagId: string, text: string) => void;
  editBillFlagComment: (flagId: string, commentId: string, text: string) => void;
  deleteBillFlagComment: (flagId: string, commentId: string) => void;
  setBillFlagStatus: (flagId: string, status: "open" | "resolved") => void;
  /** Take a flag off the bill entirely (flagged by mistake / needs no resolution). */
  removeBillFlag: (flagId: string) => void;
  setBillFlagReason: (flagId: string, reason: string) => void;

  // Email Scanner → AP/AR prefill
  emailPrefill: {
    type: "bill" | "invoice";
    data: {
      vendor?: string;
      invoiceNo?: string;
      amount?: number | null;
      dueDate?: string | null;
      issueDate?: string | null;
      entity?: string;
      description?: string;
      remarks?: string;
    };
  } | null;
  setEmailPrefill: (p: {
    type: "bill" | "invoice";
    data: {
      vendor?: string;
      invoiceNo?: string;
      amount?: number | null;
      dueDate?: string | null;
      issueDate?: string | null;
      entity?: string;
      description?: string;
      remarks?: string;
    };
  } | null) => void;

  // Email Scanner → Headley's import prefill
  headleysPrefill: { rawText: string } | null;
  setHeadleysPrefill: (p: { rawText: string } | null) => void;
}

const DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs/edit?usp=sharing";

/** Remove duplicate external links. Defaults (fixed IDs) win over custom entries.
 *  Two items are considered duplicates if they share the same URL (normalised) OR the same name
 *  (case-insensitive). This catches stored custom copies of items later promoted to defaults,
 *  even when URLs differ slightly (different path, casing, etc.). */
const dedupeStatements = (stmts: BankStatement[]): BankStatement[] => {
  const seen = new Set<string>();
  return stmts.filter(s => {
    const key = `${s.bankName}|${s.statementDate}|${s.entity}|${s.occurrence}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const dedupeExternalLinks = (links: ExternalLinkItem[]): ExternalLinkItem[] => {
  const defaultIds = new Set(DEFAULT_EXTERNAL_LINKS.map(d => d.id));
  // Put default-ID items first so they win in the dedup check
  const sorted = [
    ...links.filter(l => defaultIds.has(l.id)),
    ...links.filter(l => !defaultIds.has(l.id)),
  ];
  const seenUrls = new Set<string>();
  const seenNames = new Set<string>();
  return sorted.filter(l => {
    const urlKey = l.url.trim().toLowerCase().replace(/\/+$/, "");
    const nameKey = l.name.trim().toLowerCase();
    if (seenUrls.has(urlKey) || seenNames.has(nameKey)) return false;
    seenUrls.add(urlKey);
    seenNames.add(nameKey);
    return true;
  });
};

const DEFAULT_EXTERNAL_LINKS: ExternalLinkItem[] = [
  // ── TOOLS TAB → SHEETS ──────────────────────────────────────────────────────
  {
    id: "tool-master",
    name: "Master Finance Spreadsheet",
    url: "https://docs.google.com/spreadsheets/d/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs/edit",
    iconType: "sheet",
    color: "#1a73e8",
    category: "tools",
    subType: "sheet",
    description: "Primary Google Spreadsheet sync source for AP, Banks, Loans, and AR"
  },
  {
    id: "tool-payroll-sheet",
    name: "4YR Payroll Master Sheet",
    url: "https://docs.google.com/spreadsheets/d/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs/edit",
    iconType: "sheet",
    color: "#7c3aed",
    category: "tools",
    subType: "sheet",
    description: "Payroll details, pivot data, and weekly breakdown tabs"
  },
  // ── TOOLS TAB → PORTALS ─────────────────────────────────────────────────────
  {
    id: "portal-zions-bank",
    name: "Zion's Bank",
    url: "https://www.zionsbank.com",
    iconType: "globe",
    color: "#1d4ed8",
    category: "tools",
    subType: "portal",
    description: "Treasury & Banking"
  },
  {
    id: "portal-usfoods",
    name: "US Foods",
    url: "https://www.usfoods.com",
    iconType: "globe",
    color: "#dc2626",
    category: "tools",
    subType: "portal",
    description: "Portal. Use VPN"
  },
  {
    id: "portal-remc",
    name: "Parke County REMC",
    url: "https://www.parkecountyremc.com",
    iconType: "globe",
    color: "#16a34a",
    category: "tools",
    subType: "portal",
    description: "Portal. Use VPN"
  },
  {
    id: "portal-godaddy",
    name: "GoDaddy",
    url: "https://account.godaddy.com",
    iconType: "globe",
    color: "#16a34a",
    category: "tools",
    subType: "portal",
    description: "Website Hosting & Billing"
  },
  {
    id: "portal-lastpass",
    name: "LastPASS",
    url: "https://www.lastpass.com",
    iconType: "globe",
    color: "#dc2626",
    category: "tools",
    subType: "portal",
    description: "Password Vault"
  },
  {
    id: "portal-toggl",
    name: "Toggl",
    url: "https://track.toggl.com",
    iconType: "globe",
    color: "#e11d48",
    category: "tools",
    subType: "portal",
    description: "Time tracking tool"
  },
  {
    id: "portal-sinc",
    name: "SINC",
    url: "https://sincsync.com",
    iconType: "globe",
    color: "#7c3aed",
    category: "tools",
    subType: "portal",
    description: "4YR Payroll Time Tracking"
  },
  // ── TOOLS TAB → TOOLS ───────────────────────────────────────────────────────
  {
    id: "tool-ops-portal",
    name: "OPS Team Portal",
    url: "https://opsteam-portal.onrender.com",
    iconType: "wrench",
    color: "#f59e0b",
    category: "tools",
    subType: "tool",
    description: "Operations team portal"
  },
  // ── PLATFORMS TAB ───────────────────────────────────────────────────────────
  {
    id: "plat-qbo",
    name: "QuickBooks Online",
    url: "https://qbo.intuit.com",
    iconType: "globe",
    color: "#16a34a",
    category: "platforms",
    description: "Accounting & general ledger software"
  },
  {
    id: "plat-gusto",
    name: "Gusto Payroll Portal",
    url: "https://gusto.com",
    iconType: "globe",
    color: "#f59e0b",
    category: "platforms",
    description: "Team payroll processing & tax filings"
  },
  {
    id: "plat-bill",
    name: "Bill.com",
    url: "https://bill.com",
    iconType: "globe",
    color: "#0891b2",
    category: "platforms",
    description: "Digital vendor payment automation"
  },
  {
    id: "plat-ghl",
    name: "GoHighLevel",
    url: "https://app.gohighlevel.com",
    iconType: "globe",
    color: "#7c3aed",
    category: "platforms",
    description: "GHL Platform"
  },
  {
    id: "plat-amazon-sc",
    name: "Amazon Seller Central",
    url: "https://sellercentral.amazon.com",
    iconType: "globe",
    color: "#f59e0b",
    category: "platforms",
    description: "Seller Central for CPRO"
  },
  {
    id: "plat-shopify",
    name: "Shopify",
    url: "https://admin.shopify.com",
    iconType: "globe",
    color: "#16a34a",
    category: "platforms",
    description: "Shopify admin for Ziglar"
  },
  {
    id: "plat-woocommerce",
    name: "WooCommerce",
    url: "https://cpro.com/wp-admin",
    iconType: "globe",
    color: "#7c3aed",
    category: "platforms",
    description: "WC Backend for CPRO"
  },
  {
    id: "plat-lightspeed",
    name: "Lightspeed VT",
    url: "https://app.lightspeedvt.com",
    iconType: "globe",
    color: "#0891b2",
    category: "platforms",
    description: "Superuser account for Ziglar"
  },
  {
    id: "plat-keap",
    name: "KEAP",
    url: "https://app.keap.com",
    iconType: "globe",
    color: "#16a34a",
    category: "platforms",
    description: "Coaching Sales for Ziglar"
  },
  {
    id: "plat-toast",
    name: "Toast Tab",
    url: "https://pos.toasttab.com",
    iconType: "globe",
    color: "#dc2626",
    category: "platforms",
    description: "Toast portal for Ruby's"
  },
  {
    id: "plat-klaviyo",
    name: "Klaviyo",
    url: "https://www.klaviyo.com",
    iconType: "globe",
    color: "#1d4ed8",
    category: "platforms",
    description: "Email Campaigns"
  },
  // ── DRIVE FOLDERS TAB ───────────────────────────────────────────────────────
  {
    id: "drive-receipts-2026",
    name: "Scanned Receipts (2026)",
    url: "https://drive.google.com/drive/folders/16Qje85kzbRanWgbyuB5h2tVR7J_NrZ9m",
    iconType: "folder",
    color: "#f59e0b",
    category: "drive",
    description: "Scanned & Uploaded Receipts from the Office - 2026"
  },
  {
    id: "drive-statements",
    name: "Monthly Bank Statements Folder",
    url: "https://drive.google.com/drive/folders/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs",
    iconType: "folder",
    color: "#00897b",
    category: "drive",
    description: "Directory for bank PDFs, credit card statements, and reconciliations"
  },
  {
    id: "drive-ar-invoices",
    name: "Accounts Receivables Invoices",
    url: "https://drive.google.com/drive/folders/17A6yyvoPIlCfegus79yD3Vvt6HJnCoL2",
    iconType: "folder",
    color: "#1d4ed8",
    category: "drive",
    description: "Categorized AR Invoices"
  },
  {
    id: "drive-ap-invoices",
    name: "Accounts Payables Invoices",
    url: "https://drive.google.com/drive/folders/1AzwpWEMdyp1SEeNtXrie5171cSk5L7Za",
    iconType: "folder",
    color: "#7c3aed",
    category: "drive",
    description: "Uploaded AP Invoices from the Portal"
  },
  {
    id: "drive-entity-docs",
    name: "Entity Documents",
    url: "https://drive.google.com/drive/folders/162s6Jnfw9DYeP-15ypnbtScHMJCuHNix",
    iconType: "folder",
    color: "#dc2626",
    category: "drive",
    description: "Company/Entity operations and registration documents"
  },
  {
    id: "drive-ai-advantage",
    name: "AI Advantage",
    url: "https://drive.google.com/drive/folders/1hJI4zz7u3rh8kxKwvC3p8-Rl4vOs5iE3",
    iconType: "folder",
    color: "#0891b2",
    category: "drive",
    description: "AI docs, information & activities"
  },
  {
    id: "drive-main",
    name: "Finance & Receipts Drive",
    url: "https://drive.google.com/drive/folders/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs",
    iconType: "folder",
    color: "#f59e0b",
    category: "drive",
    description: "Main Google Drive folder storing invoices, receipts, and reports"
  },
  // ── QUICK LINKS ─────────────────────────────────────────────────────────────
  {
    id: "ext-gmail",
    name: "Gmail",
    url: "https://mail.google.com",
    iconType: "mail",
    category: "quicklinks"
  },
  {
    id: "ext-gcal",
    name: "Google Calendar",
    url: "https://calendar.google.com",
    iconType: "calendar",
    category: "quicklinks"
  }
];


const DEFAULT_MAPPINGS: SheetMappingConfig[] = [
  {
    id: "map-ap",
    module: "ap",
    name: "Accounts Payable (Bills)",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "Ruby's Bills, TI Bills, MSDX Bills",
    range: "'Ruby\\'s Bills'!A1:G200, 'TI Bills'!A1:G200, 'MSDX Bills'!A1:G200",
    status: "connected"
  },
  {
    id: "map-banks",
    module: "banks",
    name: "Bank Account Balances",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "Bank Balances",
    range: "'Bank Balances'!A1:G50",
    status: "connected"
  },
  {
    id: "map-loans",
    module: "loans",
    name: "Loans & Credit Facilities",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "Loans, Credit Cards",
    range: "'Loans'!A1:I50, 'Credit Cards'!A1:I50",
    status: "connected"
  },
  {
    id: "map-ar",
    module: "ar",
    name: "Accounts Receivable (Invoices)",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "AR Dashboard Data",
    range: "'AR Dashboard Data'!A1:BZ200",
    status: "connected"
  },
  {
    id: "map-statements",
    module: "statements",
    name: "Bank Statements Checklist",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "Bank Statements Data",
    range: "'Bank Statements Data'!A1:I200",
    status: "connected"
  },
  {
    id: "map-payroll",
    module: "payroll",
    name: "4YR Payroll",
    spreadsheetIdOrUrl: DEFAULT_SHEET_URL,
    tabName: "raw",
    range: "'raw'!A1:Z500",
    status: "connected"
  }
];

/**
 * Merge stored mappings with DEFAULT_MAPPINGS.
 * Built-in mappings (map-ap, map-banks, etc.) always use the code definition —
 * stored values are ignored so a code change is always authoritative.
 * Only custom user-added mappings (id starts with "map-custom-") are kept from storage.
 */
const migrateMappings = (mappings: SheetMappingConfig[]): SheetMappingConfig[] => {
  const builtInIds = new Set(DEFAULT_MAPPINGS.map(m => m.id));
  const customOnly = mappings.filter(m => !builtInIds.has(m.id));
  return [...DEFAULT_MAPPINGS, ...customOnly];
};

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPage, setCurrentPage] = useState<PageRoute>("hub");
  const [searchHighlightId, setSearchHighlightId] = useState<string | null>(null);
  const [emailPrefill, setEmailPrefill] = useState<FinanceContextType["emailPrefill"]>(null);
  const [headleysPrefill, setHeadleysPrefill] = useState<{ rawText: string } | null>(null);
  const [userEmail, setUserEmailState] = useState<string>(() => {
    return localStorage.getItem("financeops_user_email") || "accounting@marktimm.com";
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("financeops_theme");
    const resolved = saved === "light" ? "light" : "dark";
    document.documentElement.classList.remove("dark", "glass");
    if (resolved === "dark") document.documentElement.classList.add("dark");
    return resolved;
  });

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      localStorage.setItem("financeops_theme", next);
      document.documentElement.classList.remove("dark", "glass");
      if (next === "dark") document.documentElement.classList.add("dark");
      return next;
    });
  };

  // Auth State
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  // Show login modal once per calendar day. If the user already signed in today
  // (tracked in localStorage 'financeops_login_date'), skip the modal on reload.
  const _localDateStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const [needsAuth, setNeedsAuth] = useState<boolean>(
    () => localStorage.getItem("financeops_login_date") !== _localDateStr()
  );

  const setUserEmail = (email: string) => {
    const clean = email.trim();
    setUserEmailState(clean);
    if (clean) {
      localStorage.setItem("financeops_user_email", clean);
      setNeedsAuth(false);
    } else {
      localStorage.removeItem("financeops_user_email");
      setNeedsAuth(true);
    }
  };

  // Sync & Mappings State
  const [sheetMappings, setSheetMappings] = useState<SheetMappingConfig[]>(DEFAULT_MAPPINGS);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(false);
  const [autoPushEnabled, setAutoPushEnabled] = useState<boolean>(false);
  const [syncToast, setSyncToast] = useState<{ message: string; type: "success" | "error" | "info" | "auth-error" } | null>(null);
  // Tracks whether the Google token is known-expired; drives the persistent top banner
  const [tokenExpired, setTokenExpired] = useState<boolean>(false);
  const clearSyncToast = () => setSyncToast(null);
  const showToast = (message: string, type: "success" | "error" | "info" | "auth-error" = "info", duration = 4000) => {
    // auth-error is highest priority — never let a lower-priority toast overwrite it
    setSyncToast(prev => {
      if (prev?.type === "auth-error" && type !== "auth-error") return prev;
      return { message, type };
    });
    if (type === "auth-error") {
      setTokenExpired(true); // also raise the persistent banner
    }
    if (duration > 0 && type !== "auth-error") {
      setTimeout(() => setSyncToast(prev => (prev?.type !== "auth-error" ? null : prev)), duration);
    }
    // auth-error toasts are always duration=0 (persistent) regardless of what caller passes
  };

  /**
   * requireToken — call at the top of every write action.
   * Returns true if the token is valid; returns false (and shows the banner + toast) if expired.
   * Callers must immediately return when this returns false.
   */
  const requireToken = (): boolean => {
    if (tokenExpired) {
      // Re-raise the banner and show a sticky toast so the user can't miss it
      setSyncToast({ message: "⚠️ Token expired — reconnect Google Sheets before making changes.", type: "auth-error" });
      setTokenExpired(true);
      return false;
    }
    return true;
  };

  // Global confirm modal — replaces all window.confirm/alert native dialogs
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const showConfirm = (message: string, onConfirm: () => void) => setConfirmModal({ message, onConfirm });
  const clearConfirmModal = () => setConfirmModal(null);

  const [datePickerModal, setDatePickerModal] = useState<{ message: string; defaultDate: string; onConfirm: (date: string) => void } | null>(null);
  const showDatePicker = (message: string, defaultDate: string, onConfirm: (date: string) => void) => setDatePickerModal({ message, defaultDate, onConfirm });
  const clearDatePickerModal = () => setDatePickerModal(null);
  const [localCalendarEvents, setLocalCalendarEvents] = useState<PortalCalendarEvent[]>([]);

  // Sidebar Fold State
  const [isSidebarFolded, setIsSidebarFolded] = useState<boolean>(() => {
    try {
      return localStorage.getItem("financeops_sidebar_folded") === "true";
    } catch (e) {
      return false;
    }
  });

  const toggleSidebarFold = () => {
    setIsSidebarFolded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("financeops_sidebar_folded", String(next));
      } catch (e) {}
      return next;
    });
  };

  // Active Member Workspace State
  const [activeMember, setActiveMember] = useState<{ id: string; name: string; color?: string } | null>(null);

  // External Links State
  const [externalLinks, setExternalLinks] = useState<ExternalLinkItem[]>(() => {
    try {
      const saved = localStorage.getItem("financeops_external_links");
      if (saved) {
        const parsed: ExternalLinkItem[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Merge: keep saved items + inject any new defaults not already present by ID
          // (but never one the user explicitly deleted — tracked in financeops_deletedLinkIds)
          const savedIds = new Set(parsed.map((l) => l.id));
          const deletedIds: Set<string> = new Set((() => {
            try { return JSON.parse(localStorage.getItem("financeops_deletedLinkIds") || "[]"); } catch { return []; }
          })());
          const newDefaults = DEFAULT_EXTERNAL_LINKS.filter((d) => !savedIds.has(d.id) && !deletedIds.has(d.id));
          const merged = newDefaults.length > 0 ? [...parsed, ...newDefaults] : parsed;
          // Deduplicate by URL — handles custom entries promoted to defaults (different IDs, same URL)
          const deduped = dedupeExternalLinks(merged);
          // Persist the clean list so duplicates are gone on next load too
          if (deduped.length !== merged.length) {
            try { localStorage.setItem("financeops_external_links", JSON.stringify(deduped)); } catch { /* ignore */ }
          }
          return deduped;
        }
      }
    } catch (e) {}
    return DEFAULT_EXTERNAL_LINKS;
  });

  // Calendar Team-Assignee Roster State — config-sheet backed (see calendarAssignees
  // restore block below) so a member's chosen color is the same in every browser.
  const DEFAULT_CALENDAR_ASSIGNEES = [
    { id: "a1", name: "Norlan", color: "#1D6AE5" },
    { id: "a2", name: "Micah", color: "#8E24AA" },
    { id: "a3", name: "Monica", color: "#D81B60" },
    { id: "a4", name: "Iza", color: "#00897b" },
    { id: "a5", name: "Mark", color: "#F09300" },
  ];
  const [calendarAssignees, setCalendarAssigneesState] = useState<{ id: string; name: string; color: string }[]>(() => {
    try {
      const saved = localStorage.getItem("calendar_team_assignees");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_CALENDAR_ASSIGNEES;
  });
  // The localStorage-seeded value above is only a fast-paint guess — it can be stale
  // or incomplete (e.g. from before a member was added). The config sheet fetched in
  // the init() restore block below is the REAL source of truth. Editing the roster
  // before that fetch resolves would read+rewrite the stale local list, silently
  // wiping out anyone the sheet has that localStorage doesn't. This ref gates that:
  // it flips true once the config-sheet restore has run (found or seeded), and every
  // edit is queued until then instead of firing against unverified data.
  const calendarAssigneesReadyRef = React.useRef(false);
  const [calendarAssigneesReady, setCalendarAssigneesReady] = useState(false);

  type CalAssignee = { id: string; name: string; color: string };

  // Applies ONE well-defined mutation (patch a color, remove one id, add one member)
  // against a list re-fetched fresh from the config sheet — never against this tab's
  // possibly-stale in-memory `calendarAssignees`. This is what actually makes the
  // roster safe from data loss: even if this tab's local state is behind (another
  // browser added/renamed someone since this tab loaded), the write only ever
  // touches the one thing the user just did, on top of whatever the sheet currently
  // holds — it can never silently drop members this tab doesn't know about.
  const mutateCalendarAssignees = async (mutate: (fresh: CalAssignee[]) => CalAssignee[]) => {
    const tok = getAccessToken();
    if (!tok) return;
    let fresh: CalAssignee[];
    try {
      const cfg = await readAllConfig(tok);
      fresh = Array.isArray(cfg.calendarAssignees) && cfg.calendarAssignees.length > 0
        ? cfg.calendarAssignees
        : calendarAssignees;
    } catch {
      fresh = calendarAssignees; // sheet unreachable — fall back to this tab's own state
    }
    const before = fresh;
    const next = mutate(fresh);
    setCalendarAssigneesState(next);
    try { localStorage.setItem("calendar_team_assignees", JSON.stringify(next)); } catch (e) {}
    writeConfigKey(tok, "calendarAssignees", next, userEmail).catch(() =>
      writeConfigKey(tok, "calendarAssignees", next, userEmail).catch(() =>
        showToast("Assignee change saved locally but failed to sync — it may not persist. Try again.", "error", 8000)
      )
    );

    // Retroactively rewrite col M on every EXISTING calendar sheet row for any
    // member whose color just changed, so old events pick up the new color in
    // the sheet itself, not just in the portal's live lookup.
    next.forEach((a) => {
      const beforeMatch = before.find(p => p.id === a.id);
      if (!beforeMatch || beforeMatch.color === a.color || !a.name) return;
      const rows = calSheetEvents.filter(ev => ev.assignee === a.name).map(ev => ev.sheetRow);
      if (rows.length === 0) return;
      updateAssigneeColorForRows(tok, calSheetTab, rows, a.color)
        .then(() => {
          setCalSheetEvents(evs => evs.map(ev => ev.assignee === a.name ? { ...ev, assigneeColor: a.color } : ev));
        })
        .catch(() => showToast(`Updated ${a.name}'s color, but couldn't rewrite their past events in the sheet.`, "error", 8000));
    });
  };

  const updateCalendarAssigneeColor = (id: string, color: string) =>
    mutateCalendarAssignees(fresh => fresh.map(a => a.id === id ? { ...a, color } : a));

  const removeCalendarAssignee = (id: string) =>
    mutateCalendarAssignees(fresh => fresh.filter(a => a.id !== id));

  const addCalendarAssignee = (name: string, color: string) =>
    mutateCalendarAssignees(fresh => [...fresh, { id: `a-${Date.now()}`, name, color }]);

  // Called once the config-sheet restore has run — kept only to gate the initial
  // paint/edit-ability of the Manage Team Assignees UI; every write itself is now
  // safe (see mutateCalendarAssignees) regardless of this flag.
  const markCalendarAssigneesReady = () => {
    if (calendarAssigneesReadyRef.current) return; // idempotent — init() only runs once, but be safe
    calendarAssigneesReadyRef.current = true;
    setCalendarAssigneesReady(true);
  };

  const addExternalLink = (link: Omit<ExternalLinkItem, "id">) => {
    if (!requireToken()) return;
    const newLink: ExternalLinkItem = {
      ...link,
      id: `ext-${Date.now()}`
    };
    const updated = [...externalLinks, newLink];
    setExternalLinks(updated);
    localStorage.setItem("financeops_external_links", JSON.stringify(updated));
    const tok = getAccessToken();
    // The config sheet is the ONLY storage that survives a browser cache clear
    // or a different device/session — localStorage alone is not durable. If
    // this write fails, retry once, then surface a visible warning instead of
    // silently losing the item from durable storage.
    if (tok) {
      writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
        writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
          showToast(`"${link.name}" saved locally but failed to sync — it may not persist. Try again.`, "error", 8000)
        )
      );
    }
    logAction("Added External Link", `Added '${link.name}' link (${link.url})`);
  };

  const updateExternalLink = (id: string, updates: Partial<ExternalLinkItem>) => {
    if (!requireToken()) return;
    const updated = externalLinks.map((l) => (l.id === id ? { ...l, ...updates } : l));
    setExternalLinks(updated);
    localStorage.setItem("financeops_external_links", JSON.stringify(updated));
    const tok = getAccessToken();
    if (tok) {
      writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
        writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
          showToast("Link update saved locally but failed to sync — it may not persist. Try again.", "error", 8000)
        )
      );
    }
    logAction("Updated External Link", `Updated link ID '${id}'`);
  };

  /** Personal drag order for a list of tools / portals / sheets / platforms / drive folders: each id gets its
   *  position (sortOrder 0,1,2…). `movedId` + `newGroup` also move one sheet to another heading. Saved to the
   *  config sheet in one write, like every other edit to these links. */
  const reorderExternalLinks = (orderedIds: string[], movedId?: string, newGroup?: string) => {
    if (orderedIds.length === 0) return;
    if (!requireToken()) return;
    const pos = new Map<string, number>(orderedIds.map((id, i) => [id, i]));
    const updated = externalLinks.map((l) => {
      if (!pos.has(l.id)) return l;
      const next: ExternalLinkItem = { ...l, sortOrder: pos.get(l.id) };
      if (movedId && l.id === movedId && newGroup !== undefined) next.group = newGroup === "General" ? undefined : newGroup;
      return next;
    });
    setExternalLinks(updated);
    localStorage.setItem("financeops_external_links", JSON.stringify(updated));
    const tok = getAccessToken();
    if (tok) {
      writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
        writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
          showToast("Order saved locally but failed to sync — it may not persist. Try again.", "error", 8000)
        )
      );
    }
  };

  const deleteExternalLink = (id: string) => {
    if (!requireToken()) return;
    const updated = externalLinks.filter((l) => l.id !== id);
    setExternalLinks(updated);
    localStorage.setItem("financeops_external_links", JSON.stringify(updated));
    // Persist the deletion so server/config-sheet restores can't bring it back
    try {
      const deletedIds: string[] = JSON.parse(localStorage.getItem("financeops_deletedLinkIds") || "[]");
      if (!deletedIds.includes(id)) {
        deletedIds.push(id);
        localStorage.setItem("financeops_deletedLinkIds", JSON.stringify(deletedIds));
      }
    } catch {}
    const tok = getAccessToken();
    if (tok) {
      writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
        writeConfigKey(tok, "externalLinks", updated, userEmail).catch(() =>
          showToast("Deletion saved locally but failed to sync — it may reappear later. Try again.", "error", 8000)
        )
      );
    }
    logAction("Deleted External Link", `Removed link ID '${id}'`);
  };

  // Quick Notes State
  // Quick notes come exclusively from the Google Sheet pull — never from localStorage.
  const [quickNotes, setQuickNotes] = useState<DashboardNote[]>([]);

  // GAS Web App URLs for Dashboards
  const [gasUrls, setGasUrls] = useState<{ curcumin: string; fouryr: string; ziglar: string; msdx: string }>(() => {
    try {
      const saved = localStorage.getItem("financeops_gas_urls");
      if (saved) {
        const parsed = JSON.parse(saved);
        // Back-fill msdx if not yet in saved data
        if (!parsed.msdx) parsed.msdx = "https://script.google.com/a/macros/marktimm.com/s/AKfycbzXDYff37EY3VQKlLMNLvdT1kJJGwde9wvPllMbOtIOeKPTUunMiNg_3HVB8UV2lR_-/exec";
        return parsed;
      }
    } catch (e) {}
    return { curcumin: "", fouryr: "", ziglar: "", msdx: "https://script.google.com/a/macros/marktimm.com/s/AKfycbzXDYff37EY3VQKlLMNLvdT1kJJGwde9wvPllMbOtIOeKPTUunMiNg_3HVB8UV2lR_-/exec" };
  });

  const updateGasUrl = (key: "curcumin" | "fouryr" | "ziglar" | "msdx", url: string) => {
    const next = { ...gasUrls, [key]: url };
    setGasUrls(next);
    localStorage.setItem("financeops_gas_urls", JSON.stringify(next));
    // Persist to shared Google Sheet config tab so all users get the updated URL
    const tok = getAccessToken();
    if (tok) writeConfigKey(tok, "gasUrls", next, userEmail).catch(err =>
      console.warn("[updateGasUrl] config sheet write failed:", err)
    );
    logAction("Updated GAS Dashboard URL", `Updated URL for ${key}`);
  };

  const switchUser = (email: string, name?: string) => {
    const cleanEmail = email.trim();
    setUserEmail(cleanEmail);
    localStorage.setItem("financeops_user_email", cleanEmail);
    logAction("Switched User Profile", `Switched active user to ${name ? `${name} (${cleanEmail})` : cleanEmail}`);
  };

  const signOutUser = async () => {
    await handleGoogleLogout();
    setUserEmailState("");
    localStorage.removeItem("financeops_user_email");
    setNeedsAuth(true);
    logAction("User Signed Out", "User signed out completely from active session.");
  };

  // Helper: push a note to the Meeting Notes sheet tab (fire-and-forget).
  const pushNoteToSheet = (note: DashboardNote, action: "append" | "write" | "clear") => {
    const token = getAccessToken();
    if (!token) {
      // No token — note is saved locally but not synced to the sheet
      showToast("Note saved locally. Reconnect Google Sheets to sync.", "auth-error");
      return;
    }
    const apMapping = sheetMappings.find((m) => m.module === "ap");
    const spreadsheetId = apMapping?.spreadsheetIdOrUrl || "";
    if (!spreadsheetId) return;
    (async () => {
      try {
        if (action === "append") await appendNoteToSheet(note, spreadsheetId, token);
        else if (action === "write") await writeSingleNote(note, spreadsheetId, token);
        else if (action === "clear" && note.row) await clearNoteRow(note.row, spreadsheetId, token);
      } catch (err: any) {
        const msg = err?.message || String(err);
        console.warn("Note sheet sync failed:", msg);
        if (msg.includes("401") || msg.includes("invalid_grant") || msg.includes("unauthorized")) {
          showToast("Google Sheets token expired. Reconnect to sync notes.", "auth-error");
        } else {
          // Any other failure (network blip, quota, transient 5xx) was previously silent —
          // the note looked saved on screen but never reached the sheet, and the next sheet
          // pull would then show the old value with no indication why it "reverted."
          showToast("Note change didn't save to the sheet — try again.", "error");
        }
      }
    })();
  };

  // ── Bill flags (flag one payable bill + comment thread) ───────────────────────────────────────────────
  // Portal-only: "Bill Flags" + "Bill Comments" tabs of the shared settings sheet. Anyone can flag, comment, resolve.
  const [billFlags, setBillFlags] = useState<BillFlag[]>([]);
  const billFlagsRef = React.useRef<BillFlag[]>([]);
  billFlagsRef.current = billFlags;
  const flagsSeenRef = React.useRef<boolean>(false);
  const flagAuthor = () => (googleUser as any)?.displayName || userEmail || "Someone";

  const loadBillFlags = async () => {
    const token = getAccessToken();
    if (!token) return;
    try {
      const next = await readBillFlags(token);
      // After the first load, toast about flags/comments other people added since the last read.
      if (flagsSeenRef.current) {
        const me = flagAuthor();
        const prev = new Map(billFlagsRef.current.map(f => [f.id, f]));
        for (const f of next) {
          const old = prev.get(f.id);
          const label = `${f.vendor}${f.invoiceNo ? ` #${f.invoiceNo}` : ""}`;
          if (!old && f.status === "open" && f.flaggedBy !== me) showToast(`${f.flaggedBy} flagged ${label}: ${f.reason}`, "info", 6000);
          else if (old) {
            const fresh = f.comments.filter(c => !old.comments.some(o => o.id === c.id) && c.author !== me);
            if (fresh.length) showToast(`${fresh[fresh.length - 1].author} commented on ${label}`, "info", 6000);
            else if (old.status === "open" && f.status === "resolved" && f.resolvedBy !== me) showToast(`${f.resolvedBy || "Someone"} resolved the flag on ${label}`, "info", 6000);
          }
        }
      }
      flagsSeenRef.current = true;
      setBillFlags(next);
    } catch (err: any) { console.warn("Bill flags load failed:", err?.message || err); }
  };

  const saveFlagSafe = (flag: BillFlag) => {
    const token = getAccessToken();
    if (!token) { showToast("Reconnect Google to save the flag to the sheet.", "auth-error"); return; }
    saveBillFlag(token, flag).catch((err: any) => {
      console.warn("Bill flag save failed:", err?.message || err);
      showToast("Flag change didn't save to the sheet — try again.", "error");
    });
  };

  const flagBill = (bill: APBill, reason: string, comment: string) => {
    const now = new Date().toISOString();
    const author = flagAuthor();
    const id = `flag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const flag: BillFlag = {
      id, billKey: billFlagKey(bill), entity: String(bill.entity), vendor: bill.vendor, invoiceNo: bill.invoiceNo || "",
      amount: Number(bill.originalAmount ?? bill.amount ?? 0), dueDate: bill.dueDate || "", reason, status: "open",
      flaggedBy: author, flaggedAt: now, comments: [],
    };
    if (comment.trim()) flag.comments.push({ id: `${id}-c1`, flagId: id, author, at: now, text: comment.trim() });
    setBillFlags(prev => [...prev, flag]);
    const token = getAccessToken();
    if (!token) { showToast("Reconnect Google to save the flag to the sheet.", "auth-error"); return; }
    saveBillFlag(token, flag)
      .then(() => flag.comments[0] ? saveBillFlagComment(token, flag.comments[0]) : undefined)
      .catch((err: any) => { console.warn("Bill flag save failed:", err?.message || err); showToast("Flag didn't save to the sheet — try again.", "error"); });
    showToast(`Flagged ${bill.vendor}${bill.invoiceNo ? ` #${bill.invoiceNo}` : ""}`, "success");
  };

  const addBillFlagComment = (flagId: string, text: string) => {
    const t = text.trim();
    if (!t) return;
    const c = { id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, flagId, author: flagAuthor(), at: new Date().toISOString(), text: t };
    setBillFlags(prev => prev.map(f => f.id === flagId ? { ...f, comments: [...f.comments, c] } : f));
    const token = getAccessToken();
    if (!token) { showToast("Reconnect Google to save the comment to the sheet.", "auth-error"); return; }
    saveBillFlagComment(token, c).catch((err: any) => {
      console.warn("Bill comment save failed:", err?.message || err);
      showToast("Comment didn't save to the sheet — try again.", "error");
    });
  };

  const editBillFlagComment = (flagId: string, commentId: string, text: string) => {
    const t = text.trim();
    const cur = billFlagsRef.current.find(f => f.id === flagId)?.comments.find(c => c.id === commentId);
    if (!cur || !t || t === cur.text) return;
    const next = { ...cur, text: t, editedAt: new Date().toISOString() };
    setBillFlags(prev => prev.map(f => f.id === flagId ? { ...f, comments: f.comments.map(c => c.id === commentId ? next : c) } : f));
    const token = getAccessToken();
    if (!token) { showToast("Reconnect Google to save the edit to the sheet.", "auth-error"); return; }
    saveBillFlagComment(token, next).catch((err: any) => {
      console.warn("Bill comment edit failed:", err?.message || err);
      showToast("Comment edit didn't save to the sheet — try again.", "error");
    });
  };

  const deleteBillFlagComment = (flagId: string, commentId: string) => {
    const cur = billFlagsRef.current.find(f => f.id === flagId)?.comments.find(c => c.id === commentId);
    if (!cur) return;
    setBillFlags(prev => prev.map(f => f.id === flagId ? { ...f, comments: f.comments.filter(c => c.id !== commentId) } : f));
    const token = getAccessToken();
    if (!token) { showToast("Reconnect Google to save the delete to the sheet.", "auth-error"); return; }
    saveBillFlagComment(token, cur, true)
      .then(() => showToast("Comment deleted", "success"))
      .catch((err: any) => {
        console.warn("Bill comment delete failed:", err?.message || err);
        showToast("Comment delete didn't save to the sheet — try again.", "error");
      });
  };

  const setBillFlagStatus = (flagId: string, status: "open" | "resolved") => {
    const cur = billFlagsRef.current.find(f => f.id === flagId);
    if (!cur) return;
    const next: BillFlag = { ...cur, status, resolvedBy: status === "resolved" ? flagAuthor() : undefined, resolvedAt: status === "resolved" ? new Date().toISOString() : undefined };
    setBillFlags(prev => prev.map(f => f.id === flagId ? next : f));
    saveFlagSafe(next);
    showToast(status === "resolved" ? "Flag resolved" : "Flag reopened", "success");
  };

  const removeBillFlag = (flagId: string) => {
    const cur = billFlagsRef.current.find(f => f.id === flagId);
    if (!cur) return;
    const next: BillFlag = { ...cur, status: "removed" };
    setBillFlags(prev => prev.map(f => f.id === flagId ? next : f));
    saveFlagSafe(next);
    showToast("Flag removed", "success");
  };

  const setBillFlagReason = (flagId: string, reason: string) => {
    const cur = billFlagsRef.current.find(f => f.id === flagId);
    if (!cur || !reason.trim()) return;
    const next = { ...cur, reason: reason.trim() };
    setBillFlags(prev => prev.map(f => f.id === flagId ? next : f));
    saveFlagSafe(next);
  };

  // Pick up flags other people add while this tab stays open.
  const loadBillFlagsRef = React.useRef(loadBillFlags);
  loadBillFlagsRef.current = loadBillFlags;
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") loadBillFlagsRef.current(); }, 60_000);
    return () => clearInterval(t);
  }, []);

  // ── Member workspace items (links / folders / notes in Norlan's, Micah's, … workspace) ─────────────────
  // They live in their own "Member Workspace" tab of the shared settings sheet (the Meeting Notes tab has no
  // columns for a URL, a folder or an owner, so links saved there came back empty and were dropped on refresh).
  const deletedMemberIdsRef = React.useRef<Set<string>>(new Set());
  const quickNotesRef = React.useRef<DashboardNote[]>([]);
  quickNotesRef.current = quickNotes;

  const pushMemberItemToSheet = (note: DashboardNote, deleted = false) => {
    const token = getAccessToken();
    if (!token) { showToast("Saved on this browser only. Reconnect Google to save it to the sheet.", "auth-error"); return; }
    saveMemberItem(token, note, deleted).catch((err: any) => {
      console.warn("Member workspace sync failed:", err?.message || err);
      showToast("Workspace change didn't save to the sheet — try again.", "error");
    });
  };

  /** Load saved member items from the sheet and merge them in. The sheet wins; the built-in Norlan seed stays unless
   *  it was edited or deleted. Items that only exist in this browser are uploaded once (rescues earlier unsaved links). */
  const loadMemberItemsFromSheet = async () => {
    const token = getAccessToken();
    if (!token) return;
    try {
      const { items, deletedIds } = await readMemberItems(token);
      deletedMemberIdsRef.current = new Set(deletedIds);
      const sheetIds = new Set(items.map((i) => i.id));
      const orphans = quickNotesRef.current.filter((n) => n.memberId && !String(n.id).startsWith("seed-") && !sheetIds.has(n.id) && !deletedMemberIdsRef.current.has(n.id));
      setQuickNotes((prev) => {
        const kept = prev.filter((n) => !n.memberId || (!sheetIds.has(n.id) && !deletedMemberIdsRef.current.has(n.id)));
        const merged = [...kept, ...items];
        try { localStorage.setItem("financeops_quick_notes", JSON.stringify(merged)); } catch { /* ignore */ }
        return merged;
      });
      for (const o of orphans) { try { await saveMemberItem(token, o); } catch { break; } }
    } catch (err: any) { console.warn("Member workspace load failed:", err?.message || err); }
  };

  const addQuickNote = (note: Omit<DashboardNote, "id">) => {
    if (!requireToken()) return;
    const newNote: DashboardNote = {
      ...note,
      // "qn-n" prefix: "qn-" is stripped by buildNoteRow → sheet gets "n<timestamp>"
      // matching the GAS convention so other portals/dashboards can read the note
      id: "qn-n" + Date.now(),
      createdAt: note.createdAt || new Date().toISOString().split("T")[0]
    };
    const updated = [newNote, ...quickNotes];
    setQuickNotes(updated);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(updated));
    if (newNote.memberId) pushMemberItemToSheet(newNote); else pushNoteToSheet(newNote, "append");
    logAction("Added Note", `Created note '${newNote.title}'`);
  };

  const updateQuickNote = (id: string, updates: Partial<DashboardNote>) => {
    if (!requireToken()) return;
    const updated = quickNotes.map((n) => (n.id === id ? { ...n, ...updates } : n));
    setQuickNotes(updated);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(updated));
    const updatedNote = updated.find((n) => n.id === id);
    if (updatedNote) { if (updatedNote.memberId) pushMemberItemToSheet(updatedNote); else pushNoteToSheet(updatedNote, "write"); }
    logAction("Updated Note", `Updated note ID '${id}'`);
  };

  const deleteQuickNote = (id: string) => {
    if (!requireToken()) return;
    const noteToDelete = quickNotes.find((n) => n.id === id);
    const updated = quickNotes.filter((n) => n.id !== id);
    setQuickNotes(updated);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(updated));
    if (noteToDelete) {
      if (noteToDelete.memberId) { deletedMemberIdsRef.current.add(noteToDelete.id); pushMemberItemToSheet(noteToDelete, true); }
      else pushNoteToSheet(noteToDelete, "clear");
    }
    logAction("Deleted Note", `Removed note ID '${id}'`);
  };

  const clearAllQuickNotes = () => {
    setQuickNotes([]);
    localStorage.setItem("financeops_quick_notes", JSON.stringify([]));
    logAction("Cleared Notes", "All quick notes cleared");
  };

  /** Bulk-load workspace items (e.g. from Tabme seed) without sheet API calls.
   *  Items whose IDs already exist are skipped so re-running is idempotent. */
  const bulkSeedWorkspace = (items: DashboardNote[]) => {
    const existingIds = new Set(quickNotes.map((n) => n.id));
    const fresh = items.filter((i) => !existingIds.has(i.id) && !deletedMemberIdsRef.current.has(i.id));
    if (fresh.length === 0) return;
    const updated = [...quickNotes, ...fresh];
    setQuickNotes(updated);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(updated));
    logAction("Seeded Workspace", `Loaded ${fresh.length} items`);
  };

  /** Reorder a subset of quickNotes by supplying their IDs in the desired order.
   *  Items not in orderedIds are untouched; those that are get re-inserted at the
   *  same index slots they originally occupied (preserving interleaving with others). */
  const reorderQuickNotes = (orderedIds: string[]) => {
    if (orderedIds.length === 0) return;
    const idSet = new Set(orderedIds);

    // Original positions (indices in quickNotes) of the items to reorder
    const slots: number[] = [];
    quickNotes.forEach((n, i) => { if (idSet.has(n.id)) slots.push(i); });

    // Build the reordered items in the requested sequence
    const byId: Record<string, DashboardNote> = {};
    quickNotes.forEach((n) => { byId[n.id] = n; });
    const reordered = orderedIds.map((id) => byId[id]).filter(Boolean);

    // Place reordered items back into their original slots
    const newNotes = [...quickNotes];
    slots.forEach((slotIdx, i) => { newNotes[slotIdx] = reordered[i]; });

    setQuickNotes(newNotes);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(newNotes));
  };

  /** Personal drag order for a team member's workspace list (folders, links or notes). Gives every id in the list
   *  its position (sortOrder 0,1,2…), keeps it in the browser, and saves the changed rows to the "Member Workspace"
   *  sheet tab in one call so the order survives refreshes and other browsers. */
  const setMemberItemOrder = (orderedIds: string[]) => {
    if (orderedIds.length === 0) return;
    if (!requireToken()) return;
    const pos = new Map<string, number>(orderedIds.map((id, i) => [id, i]));
    const changed: DashboardNote[] = [];
    const updated = quickNotes.map((n) => {
      if (!pos.has(n.id) || n.sortOrder === pos.get(n.id)) return n;
      const next = { ...n, sortOrder: pos.get(n.id) };
      if (next.memberId) changed.push(next);
      return next;
    });
    setQuickNotes(updated);
    localStorage.setItem("financeops_quick_notes", JSON.stringify(updated));
    const token = getAccessToken();
    if (changed.length && token) {
      saveMemberItems(token, changed).catch((err: any) => {
        console.warn("Member workspace order sync failed:", err?.message || err);
        showToast("Order didn't save to the sheet — try again.", "error");
      });
    }
  };

  // State collections
  const [availableAPEntities, setAvailableAPEntities] = useState<string[]>(["Ruby's", "TI", "MSDx"]);
  const [apBills, setApBills] = useState<APBill[]>([]);
  // Which flag belongs to which bill (tolerates amount edits / partial payments; see utils/billFlags.ts).
  const flagBaseCounts = React.useMemo(() => baseKeyCounts(apBills), [apBills]);
  const getBillFlag = (bill: APBill) => matchBillFlag(billFlags, bill, flagBaseCounts);
  const openFlagBillCount = React.useMemo(
    () => apBills.filter(b => matchBillFlag(billFlags, b, flagBaseCounts)?.status === "open").length,
    [apBills, billFlags, flagBaseCounts]
  );
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [arItems, setArItems] = useState<ARItem[]>([]);
  // Sheet is source of truth — do not filter out any customer by name.
  // Only filter by stale hardcoded IDs that were JSON-only artifacts (never in the sheet).
  const sanitizeAr = (items: ARItem[]) =>
    items.filter(i =>
      i.id !== 'ar-1788266535918' && i.id !== 'ar-1788266562934'
    );
  const [bankStatements, setBankStatements] = useState<BankStatement[]>([]);
  const [statementTemplates, setStatementTemplates] = useState<Array<{ entity: string; bank: string; cycle: string; remarks: string; statementDate: string; requestDate: string; downloaded: boolean; cutOffDate: string }>>([]);
  const [payrollWeeks, setPayrollWeeks] = useState<PayrollWeek[]>([]);
  const [payrollPivot, setPayrollPivot] = useState<PayrollPivot>({});
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loginLogs, setLoginLogs] = useState<LoginLogEntry[]>([]);
  const [logsSheetId, setLogsSheetId] = useState<string | null>(null);
  const [calendarLocalEvents, setCalendarLocalEvents] = useState<CalendarLocalEvent[]>([]);
  const [headleys, setHeadleys] = useState<HeadleysItem[]>([]);

  // Google Calendar + Sheet events — global so notifications/other pages can read them
  const DEFAULT_COL_MAP: ColMap = { date: 4, end: 5, allDay: 6, title: 2, notes: 3, entity: 7, type: 9, assignee: 11, urgency: 8, done: 15, id: 0, seriesId: 14 };
  const [googleCalEvents, setGoogleCalEvents] = useState<GoogleCalendarEvent[]>([]);
  const [loadingGoogleCal, setLoadingGoogleCal] = useState(false);
  const [calSheetEvents, setCalSheetEvents] = useState<CalSheetRow[]>([]);
  const [calSheetTab, setCalSheetTab] = useState("Events");
  const [calSheetColMap, setCalSheetColMap] = useState<ColMap>(DEFAULT_COL_MAP);
  const [calSheetLoading, setCalSheetLoading] = useState(false);

  // Doc Scanner — lifted from DocScannerPage so scan progress/results survive navigation
  const [docScannerFiles, setDocScannerFiles] = useState<File[]>([]);
  const [docScannerResults, setDocScannerResults] = useState<any[]>([]);
  const [docScannerScanning, setDocScannerScanning] = useState(false);
  const [docScannerFolderName, setDocScannerFolderName] = useState("");
  const [docScannerSelectedId, setDocScannerSelectedId] = useState<string | null>(null);

  const loadCalSheetEvents = () => {
    const token = getAccessToken();
    if (!token) return;
    setCalSheetLoading(true);
    loadCalendarSheet(token)
      .then(({ events, tab, colMap }) => {
        setCalSheetEvents(events);
        setCalSheetTab(tab);
        setCalSheetColMap(colMap);
      })
      .catch(err => {
        const status = (err as any)?.status;
        if (status !== 401 && status !== 403) console.warn("[loadCalSheetEvents] failed:", err);
      })
      .finally(() => setCalSheetLoading(false));
  };

  const fetchGoogleCalEvents = (year: number, month: number) => {
    const token = getAccessToken();
    const timeMin = new Date(year, month, 1).toISOString();
    const timeMax = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
    setLoadingGoogleCal(true);
    Promise.all([
      token ? fetchGoogleCalendarEvents(token, timeMin, timeMax) : Promise.resolve([]),
      token ? Promise.resolve([]) : fetchCalendarSheetEvents(undefined),
    ])
      .then(([gCalEvs, sheetEvs]) => setGoogleCalEvents([...gCalEvs, ...sheetEvs]))
      .catch(err => { console.warn("[fetchGoogleCalEvents] failed:", err); })
      .finally(() => setLoadingGoogleCal(false));
  };

  const toggleCalendarLocalEventDone = (id: string) => {
    const updated = calendarLocalEvents.map((ev) =>
      ev.id === id ? { ...ev, done: !ev.done, completedAt: !ev.done ? new Date().toISOString().split("T")[0] : undefined } : ev
    );
    setCalendarLocalEvents(updated);
    try { localStorage.setItem("financeops_local_cal_events", JSON.stringify(updated)); } catch {}
  };

  // Entity Filters
  const [selectedEntities, setSelectedEntities] = useState<Set<string>>(new Set(["ALL"]));
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>("All");

  // Auth Listener
  useEffect(() => {
    const unsubscribe = initAuthListener(
      (user, _token) => {
        setGoogleUser(user);
        startAutoTokenRefresh();
        // If the user already signed in today, dismiss the modal automatically
        // (their Firebase session + token restored silently — no need to show the gate)
        if (localStorage.getItem("financeops_login_date") === _localDateStr()) {
          setNeedsAuth(false);
        }
        // Fetch available AP sheet tabs so the portal picks up any new entities
        const tok = getAccessToken();
        const apMapping = sheetMappings.find((m) => m.module === "ap");
        if (tok && apMapping) {
          fetchAvailableAPTabs(apMapping.spreadsheetIdOrUrl, tok).then((entities) => {
            if (entities.length > 0) setAvailableAPEntities(entities);
          });
        }
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
        stopAutoTokenRefresh();
      }
    );
    return () => {
      unsubscribe();
      stopAutoTokenRefresh();
    };
  }, []);

  // ── Render keep-alive: ping /api/health every 14 min so the free-tier server never sleeps ──
  React.useEffect(() => {
    const ping = () => fetch("/api/health").catch(() => {});
    ping(); // immediate ping on mount
    const id = setInterval(ping, 14 * 60 * 1000); // every 14 minutes
    return () => clearInterval(id);
  }, []);

  // ── Startup data load ────────────────────────────────────────────────────────
  //
  //  Order of operations:
  //   1. localStorage cache  → instant paint with last-session data (survives deploys)
  //   2. Server JSON         → config fields (mappings, auditLog) + financial fallback if no cache
  //   3. Wait for OAuth token (polls until Firebase auth fires, up to 10 s)
  //   4. pull-live           → authoritative Sheets data; saves back to localStorage cache
  //                            → one automatic retry on failure + error toast
  //
  //  This eliminates the stale flash and the "token not ready" silent-fail that
  //  previously caused the portal to show old data until the user clicked Sync.

  // Purge stale cache keys from old versions on startup (free up localStorage)
  useEffect(() => {
    const staleKeys = [
      "financeops_data_cache",
      "financeops_data_cache_v1",
      "financeops_data_cache_v2",
    ];
    staleKeys.forEach(k => { try { localStorage.removeItem(k); } catch {} });
  }, []);

  useEffect(() => {
    const CACHE_KEY = "financeops_data_cache_v3"; // bumped: forces cache drop after paid-bills parse fix
    const CACHE_TTL = 20 * 60 * 1000; // 20 min — fresh enough; pull-live always replaces anyway

    // ── Cache helpers ────────────────────────────────────────────────────
    const loadCache = (): any | null => {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const { ts, data } = JSON.parse(raw);
        if (Date.now() - ts > CACHE_TTL) return null;
        return data;
      } catch { return null; }
    };

    const saveCache = (data: any) => {
      try {
        // Only cache financial/display fields — not config or server-only fields
        const slim = {
          ap: data.ap, banks: data.banks, loans: data.loans, ar: data.ar,
          statements: data.statements, headleys: data.headleys,
          payrollPivot: data.payrollPivot, payrollWeeks: data.payrollWeeks,
          quickNotes: data.quickNotes, lastSyncedAt: data.lastSyncedAt,
          // calendarLocalEvents excluded — stored in financeops_local_cal_events localStorage (no sheet backing)
          // externalLinks excluded — stored in financeops_external_links + config sheet
        };
        localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: slim }));
      } catch {}
    };

    // ── Apply financial data to React state ──────────────────────────────
    // fromSheet=true → data came from liveSheetsFetcher (Pull All), apply financial state.
    // fromSheet=false (default) → data came from localStorage cache or JSON, skip financial state (stale/potentially corrupted).
    const applyData = (data: any, opts: { fromSheet?: boolean } = {}) => {
      if (opts.fromSheet) {
        if (data.ap && data.ap.length > 0) setApBills(recomputeBills(data.ap));
        if (data.banks) setBankAccounts(data.banks);
        if (data.loans) setLoans(data.loans);
        if (data.ar) { const cleaned = sanitizeAr(data.ar); setArItems(cleaned); }
        if (data.payrollPivot) setPayrollPivot(data.payrollPivot);
        if (data.payrollWeeks) setPayrollWeeks(data.payrollWeeks);
        // Bank Statements: was never applied by this function — only the manual "Pull All"
        // button (syncAllFromGoogleSheets) set it, so every automatic load (cold start,
        // hard refresh, the no-token fallback) left bankStatements empty until a manual click.
        if (data.statements) setBankStatements(dedupeStatements(data.statements));
      }
      if (data.statementTemplates) setStatementTemplates(data.statementTemplates);
      if (data.headleys)   setHeadleys(data.headleys);
      if (data.lastSyncedAt)  setLastSyncedAt(data.lastSyncedAt);
      // calendarLocalEvents have NO sheet backing — loaded from financeops_local_cal_events localStorage in init()
      if (data.quickNotes && Array.isArray(data.quickNotes) && data.quickNotes.length > 0) {
        const seen = new Set<string>();
        const deduped = (data.quickNotes as DashboardNote[]).filter((n) => {
          if (!n.id) return true;
          if (seen.has(String(n.id))) return false;
          seen.add(String(n.id));
          return true;
        });
        // Member workspace items are not in the Meeting Notes tab: keep them, then re-load them from their own tab.
        setQuickNotes((prev) => {
          const merged = [...deduped.filter((n) => !n.memberId), ...prev.filter((n) => n.memberId)];
          try { localStorage.setItem("financeops_quick_notes", JSON.stringify(merged)); } catch { /* ignore */ }
          return merged;
        });
        loadMemberItemsFromSheet();
      }
      // externalLinks are managed by config sheet (Step 3.5) and financeops_external_links localStorage
      // NEVER restore from server JSON — config sheet is the authoritative source
    };

    // ── Poll for OAuth token — Firebase auth is async, don't fire pull-live blind ──
    const waitForToken = (timeoutMs = 10_000): Promise<string | null> =>
      new Promise(resolve => {
        const start = Date.now();
        const check = () => {
          const tok = getAccessToken();
          if (tok) return resolve(tok);
          if (Date.now() - start >= timeoutMs) return resolve(null);
          setTimeout(check, 300);
        };
        check();
      });

    // ── Main init sequence ───────────────────────────────────────────────
    const init = async () => {

      // Init localCalendarEvents (portal tasks) from dedicated localStorage key
      try {
        const saved = JSON.parse(localStorage.getItem("financeops_portal_cal_events") || "[]");
        if (Array.isArray(saved) && saved.length > 0) setLocalCalendarEvents(saved);
      } catch {}
      // Init calendarLocalEvents (dashboard sheet events) from dedicated localStorage key
      try {
        const saved = JSON.parse(localStorage.getItem("financeops_local_cal_events") || "[]");
        if (Array.isArray(saved) && saved.length > 0) setCalendarLocalEvents(saved);
      } catch {}

      // Step 1 — localStorage cache: instant paint with last-session data
      // driveViewUrl is stripped from cached AP bills — it is ONLY sourced from the live sheet
      // via pull-live, never from the local cache. This prevents autoPush from writing stale
      // drive URLs back to the sheet during the window before pull-live completes.
      const cache = loadCache();
      if (cache) {
        if (Array.isArray(cache.ap)) {
          cache.ap = cache.ap.map((b: any) => { const { driveViewUrl: _d, driveFileName: _f, ...rest } = b; return rest; });
        }
        try { localStorage.removeItem("billDriveLinks_v2"); } catch {}
        applyData(cache);
        setIsLoading(false);
      }

      // Step 2 — Server JSON: config fields + financial fallback when no cache
      // serverMappings is captured here and used in Step 3.5 to seed the config
      // sheet on first run (one-time migration from ephemeral server JSON → Sheet).
      let serverMappings: SheetMappingConfig[] | null = null;
      let serverGasUrls: Record<string, string> | null = null;
      try {
        const serverData = await fetch("/api/data").then(r => r.json());
        if (serverData) {
          // auditLog and syncLogs live in the sheet — do NOT restore from JSON
          if (serverData.sheetMappings && Array.isArray(serverData.sheetMappings)) {
            const existingIds = new Set(serverData.sheetMappings.map((m: SheetMappingConfig) => m.id));
            const missingDefaults = DEFAULT_MAPPINGS.filter(dm => !existingIds.has(dm.id));
            const merged = migrateMappings([...serverData.sheetMappings, ...missingDefaults]);
            setSheetMappings(merged);
            serverMappings = merged; // captured for Step 3.5 seed
          }
          if (serverData.gasUrls && typeof serverData.gasUrls === "object") {
            serverGasUrls = serverData.gasUrls; // captured for Step 3.5 seed
          }
          // Fire-and-forget: logs are read from Google Sheet, sheet ID from server
          fetch("/api/login-log").then(r => r.json()).then(ll => { if (Array.isArray(ll)) setLoginLogs(ll); }).catch(() => {});
          fetch("/api/logs-sheet-id").then(r => r.json()).then(({ logsSheetId: id }) => { if (id) setLogsSheetId(id); }).catch(() => {});

          // NOTE: Do NOT apply server JSON financial data (ap/ar/banks) as a fallback.
          // Server JSON is from the last committed financeops_data.json and can be weeks stale.
          // Financial data only comes from localStorage cache (< 20 min) or pull-live (Step 4).
          // If neither is available, keep isLoading true until pull-live delivers fresh Sheet data.
        }
      } catch (err) {
        console.error("[init] Failed to load server data:", err);
        if (!cache) setIsLoading(false);
      }

      // Step 3 — Wait for OAuth token (Firebase auth fires asynchronously)
      setIsSyncing(true);
      const tok = await waitForToken(10_000);

      if (!tok) {
        // No token after 10 s — user not yet signed in.
        // Fire a one-shot pull-live using the server's cached token so non-auth
        // users (guests, slow Firebase) still see fresh sheet data instead of
        // the potentially stale server JSON cache.
        fetch("/api/pull-live", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}), // server falls back to its cached token
        })
          .then(r => r.json())
          .then(resp => {
            if (resp?.data) {
              try { localStorage.removeItem("billDriveLinks_v2"); } catch {}
              applyData(resp.data, { fromSheet: true });
              saveCache(resp.data);
              setIsLoading(false);
              try {
                const bc = new BroadcastChannel("financeops_sync");
                bc.postMessage({ type: "data-refreshed", ts: Date.now() });
                bc.close();
              } catch {}
            }
          })
          .catch(() => {}); // non-fatal — silent if server has no cached token
        setIsSyncing(false);
        if (!cache) setIsLoading(false);
        return;
      }

      // Step 3.5 — Calendar data: load Google Calendar + Sheet events globally
      //            so they're available on every page (notifications, dashboard), not just CalendarPage.
      const now = new Date();
      loadCalSheetEvents();
      fetchGoogleCalEvents(now.getFullYear(), now.getMonth());
      // Re-fetch on silent token refresh (fired by auto-refresh cycle)
      const onTokenRefresh = () => { loadCalSheetEvents(); fetchGoogleCalEvents(new Date().getFullYear(), new Date().getMonth()); };
      window.addEventListener("google-token-refreshed", onTokenRefresh);

      // Step 3.6 — Config sheet: load shared config (sheetMappings, gasUrls) that
      //            survives Render deploys and is visible to all users.
      //            Also flush any pending log rows that were queued while offline.
      loadMemberItemsFromSheet();
      loadBillFlagsRef.current();
      readAllConfig(tok).then(cfg => {
        if (cfg.sheetMappings && Array.isArray(cfg.sheetMappings)) {
          // Config sheet has mappings — apply them (authoritative, cross-user)
          const existingIds = new Set(cfg.sheetMappings.map((m: SheetMappingConfig) => m.id));
          const missingDefaults = DEFAULT_MAPPINGS.filter(dm => !existingIds.has(dm.id));
          setSheetMappings(migrateMappings([...cfg.sheetMappings, ...missingDefaults]));
        } else if (serverMappings && serverMappings.length > 0) {
          // Config tab is empty (first deploy with this feature) — seed it now
          // from the server JSON mappings captured in Step 2. This is a one-time
          // migration; after this every updateSheetMapping call keeps the tab current.
          writeConfigKey(tok, "sheetMappings", serverMappings, userEmail).catch(() => {});
        }
        if (cfg.gasUrls && typeof cfg.gasUrls === "object") {
          // Config sheet has gasUrls — apply non-empty values only.
          // Never let an empty string from the config sheet wipe out a
          // valid URL the user already saved to localStorage.
          setGasUrls(prev => {
            const merged = { ...prev };
            for (const [k, v] of Object.entries(cfg.gasUrls)) {
              if (v) merged[k as keyof typeof merged] = v as string;
            }
            localStorage.setItem("financeops_gas_urls", JSON.stringify(merged));
            return merged;
          });
        } else if (serverGasUrls && Object.keys(serverGasUrls).length > 0) {
          // Seed gasUrls too on first run
          writeConfigKey(tok, "gasUrls", serverGasUrls, userEmail).catch(() => {});
        }
        // Restore externalLinks (portals, platforms, drive folders) from config sheet
        // — the ONLY storage that survives Render restarts and browser cache clears
        if (cfg.externalLinks && Array.isArray(cfg.externalLinks) && cfg.externalLinks.length > 0) {
          const defaultIds = new Set(DEFAULT_EXTERNAL_LINKS.map(d => d.id));
          const lsRaw = (() => { try { return localStorage.getItem("financeops_external_links"); } catch { return null; } })();
          const lsLinks: ExternalLinkItem[] = lsRaw ? (() => { try { return JSON.parse(lsRaw); } catch { return []; } })() : [];
          const deletedIds: Set<string> = new Set((() => { try { return JSON.parse(localStorage.getItem("financeops_deletedLinkIds") || "[]"); } catch { return []; } })());
          const lsHasUserAdded = lsLinks.some(l => !defaultIds.has(l.id));
          // Config sheet is always authoritative — it has more user-added links than localStorage
          // But never restore items the user explicitly deleted (tracked in financeops_deletedLinkIds)
          const cfgUserAdded = (cfg.externalLinks as ExternalLinkItem[]).filter(l => !defaultIds.has(l.id) && !deletedIds.has(l.id));
          if (cfgUserAdded.length > 0 && !lsHasUserAdded) {
            // localStorage has only defaults — restore user links from config sheet.
            // Never re-add a default the user explicitly deleted.
            // Carry over the saved personal order / sheet heading of built-in links too.
            const cfgById = new Map((cfg.externalLinks as ExternalLinkItem[]).map(l => [l.id, l]));
            const liveDefaults = DEFAULT_EXTERNAL_LINKS.filter((d) => !deletedIds.has(d.id)).map((d) => {
              const c = cfgById.get(d.id);
              return c ? { ...d, sortOrder: c.sortOrder, group: c.group } : d;
            });
            const merged = dedupeExternalLinks([...liveDefaults, ...cfgUserAdded]);
            setExternalLinks(merged);
            localStorage.setItem("financeops_external_links", JSON.stringify(merged));
            // Write clean list back to config sheet to remove stored duplicates permanently
            const tok2 = getAccessToken();
            if (tok2) writeConfigKey(tok2, "externalLinks", merged, userEmail).catch(() => {});
          } else if (cfgUserAdded.length > lsLinks.filter(l => !defaultIds.has(l.id)).length) {
            // Config sheet has more user-added links than localStorage — merge in the extras
            const lsUserIds = new Set(lsLinks.filter(l => !defaultIds.has(l.id)).map(l => l.id));
            const newFromCfg = cfgUserAdded.filter(l => !lsUserIds.has(l.id));
            if (newFromCfg.length > 0) {
              const merged = dedupeExternalLinks([...lsLinks, ...newFromCfg]);
              setExternalLinks(merged);
              localStorage.setItem("financeops_external_links", JSON.stringify(merged));
              // Write clean list back to config sheet so duplicates are gone permanently
              const tok2 = getAccessToken();
              if (tok2) writeConfigKey(tok2, "externalLinks", merged, userEmail).catch(() => {});
            }
          } else {
            // No new items from config — still dedup in case localStorage has duplicates
            const deduped = dedupeExternalLinks(lsLinks);
            if (deduped.length !== lsLinks.length) {
              setExternalLinks(deduped);
              localStorage.setItem("financeops_external_links", JSON.stringify(deduped));
              const tok2 = getAccessToken();
              if (tok2) writeConfigKey(tok2, "externalLinks", deduped, userEmail).catch(() => {});
            }
          }
        }
        // Restore calendarAssignees (team member → color roster) from config sheet —
        // this is what makes a member's color choice show the same in every browser.
        // The config sheet is always authoritative when present so a color change made
        // anywhere is picked up here, not just whichever browser made the change.
        if (cfg.calendarAssignees && Array.isArray(cfg.calendarAssignees) && cfg.calendarAssignees.length > 0) {
          setCalendarAssigneesState(cfg.calendarAssignees);
          try { localStorage.setItem("calendar_team_assignees", JSON.stringify(cfg.calendarAssignees)); } catch (e) {}
        } else if (Object.keys(cfg).length > 0) {
          // Config tab has no roster yet (first run) — seed it from whatever this
          // browser currently has (localStorage default or built-in defaults).
          // Only when the tab was actually read (it always holds other keys): an EMPTY result
          // means the read failed, and seeding then would overwrite the real roster with this
          // browser's possibly-stale list (how deleted members came back).
          const tok2 = getAccessToken();
          if (tok2) writeConfigKey(tok2, "calendarAssignees", calendarAssignees, userEmail).catch(() => {});
        }
        markCalendarAssigneesReady();
      }).catch(() => {
        // Config fetch failed — fall back to whatever localStorage/default already
        // loaded, but still unblock editing (mirrors the outer non-fatal fallback)
        // rather than leaving every roster edit queued forever.
        markCalendarAssigneesReady();
      });

      // Flush pending log rows queued while offline
      try {
        const pending = JSON.parse(localStorage.getItem("financeops_pending_logs") || "[]");
        if (pending.length > 0) {
          localStorage.removeItem("financeops_pending_logs");
          Promise.all(
            pending.map((entry: { ts: string; user: string; action: string; details: string }) =>
              appendLogRow(tok, SHARED_LOGS_SHEET_ID, "Activity Log",
                [entry.ts, entry.user, entry.action, entry.details]).catch(() => {})
            )
          );
        }
      } catch {}

      // Step 4 — pull-live: authoritative data from Google Sheets.
      // Render's free tier can take 50+s to wake from a cold start, so retry with
      // increasing backoff (5s/10s/20s ≈ 35s of waiting across 4 attempts) instead of
      // giving up after one quick 3s retry — that window was too short to survive a cold start.
      const RETRY_DELAYS_MS = [5_000, 10_000, 20_000];
      let pullOk = false;
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        try {
          const resp = await fetch("/api/pull-live", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ accessToken: tok }),
          }).then(r => r.json());

          if (resp?.data) {
            // Sheet is source of truth — clear stale localStorage drive cache before applying
            // so deleted sheet links don't get re-injected from browser storage
            try { localStorage.removeItem("billDriveLinks_v2"); } catch {}
            applyData(resp.data, { fromSheet: true });
            saveCache(resp.data); // refresh localStorage cache with authoritative live data
            // Notify other open tabs so they re-read the cache without a full pull-live
            try {
              const bc = new BroadcastChannel("financeops_sync");
              bc.postMessage({ type: "data-refreshed", ts: Date.now() });
              bc.close();
            } catch {}
            pullOk = true;

            // Auto-refresh bank data from GViz using the fixed frontend parser
            // (Render server has stale bank column mapping until Oct 1 redeploy)
            setTimeout(async () => {
              try {
                const bankMap = serverMappings?.find(m => m.module === "banks");
                if (bankMap && tok) {
                  // Fetch wide enough range to cover all bank sheet columns
                  const bankRange = (bankMap as any).range || "'Bank Balances'!A1:J100";
                  const bankRows = await fetchSheetValues(bankMap.spreadsheetIdOrUrl, bankRange, tok);
                  if (bankRows && bankRows.length > 0) {
                    const parsed = parseBankSheetRows(bankRows);
                    if (parsed.length > 0) {
                      setBankAccounts(parsed);
                      // Save corrected bank data to localStorage cache so hard refreshes show correct values
                      try {
                        const cachedRaw = localStorage.getItem("financeops_data_cache_v3");
                        if (cachedRaw) {
                          const cached = JSON.parse(cachedRaw);
                          if (cached?.data) {
                            cached.data.banks = parsed;
                            localStorage.setItem("financeops_data_cache_v3", JSON.stringify(cached));
                          }
                        }
                      } catch {}
                      // Update server cache too
                      fetch("/api/data", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ...resp.data, banks: parsed }),
                      }).catch(() => {});
                    }
                  }
                }
              } catch {} // non-fatal — bank data still visible from pull-live
            }, 0);

            break;
          }
        } catch {
          // fall through to shared retry-delay logic below
        }
        if (!pullOk && attempt < RETRY_DELAYS_MS.length) {
          await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        }
      }

      if (!pullOk) {
        // All attempts failed — tell the user and let them manually sync
        setSyncToast({
          message: "⚠️ Live data refresh failed — showing cached data. Click Sync to retry.",
          type: "error",
        });
        setTimeout(() => setSyncToast(null), 9_000);
      }

      setIsSyncing(false);
      setIsLoading(false);
    };

    init();

    // ── Cross-tab sync via BroadcastChannel ──────────────────────────────────
    // When another tab completes a pull-live it broadcasts "data-refreshed".
    // This tab re-reads the updated localStorage cache to stay in sync
    // without its own network request.
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("financeops_sync");
      bc.onmessage = (e) => {
        if (e.data?.type === "data-refreshed") {
          const fresh = loadCache();
          if (fresh) applyData(fresh);
        }
      };
    } catch {}

    return () => {
      try { bc?.close(); } catch {}
    };
  }, []);

  // Cross-tab auth sharing via BroadcastChannel:
  //   - If this tab needs auth, ask other tabs if they're already signed in.
  //   - If another tab signs in/out, update this tab too.
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try { ch = new BroadcastChannel("financeops_auth"); } catch { return; }

    ch.onmessage = (e: MessageEvent) => {
      const { type, authed } = e.data || {};
      if (type === "AUTH_STATE") {
        // Another tab logged out — require re-auth here too
        if (!authed) setNeedsAuth(true);
      }
    };

    return () => { try { ch?.close(); } catch {} };
  }, []);

  // Listen for token expiry from the silent-refresh scheduler
  useEffect(() => {
    const onTokenExpired = () => {
      // Only show the toast if the user had a token (i.e. was connected)
      if (!needsAuth) {
        // Mark as needing re-auth so the persistent header banner appears on ALL pages
        setNeedsAuth(true);
        setSyncToast({
          message: "⚠️ Google Sheets token expired — your changes won't sync until you reconnect.",
          type: "auth-error",
        });
        // duration 0 → persistent; user must click Reconnect or dismiss
      }
    };
    window.addEventListener("google-token-expired", onTokenExpired);
    return () => window.removeEventListener("google-token-expired", onTokenExpired);
  }, [needsAuth]);

  // Google has stopped accepting the stored token (confirmed by googleAuth's watcher): raise the
  // red banner + sticky toast so a change that can't save never looks like it worked. A fresh
  // token (silent refresh or reconnect) clears it again.
  useEffect(() => {
    const onRejected = () => {
      setTokenExpired(true);
      setSyncToast({
        message: "⚠️ Google sign-in expired — changes are NOT being saved to the sheet. Reconnect to continue.",
        type: "auth-error",
      });
    };
    const onFresh = () => setTokenExpired(false);
    window.addEventListener("google-token-rejected", onRejected);
    window.addEventListener("google-token-refreshed", onFresh);
    return () => {
      window.removeEventListener("google-token-rejected", onRejected);
      window.removeEventListener("google-token-refreshed", onFresh);
    };
  }, []);

  // Collect device + approximate location metadata for the login log
  const captureLoginMetadata = async (): Promise<{
    device: string; ip: string; city: string; region: string; country: string;
  }> => {
    const ua = navigator.userAgent;
    const os = /Windows/.test(ua) ? "Windows"
      : /Macintosh|Mac OS/.test(ua) ? "macOS"
      : /Android/.test(ua) ? "Android"
      : /iPhone|iPad/.test(ua) ? "iOS"
      : /Linux/.test(ua) ? "Linux" : "Unknown OS";
    const browser = /Edg\//.test(ua) ? "Edge"
      : /OPR\//.test(ua) ? "Opera"
      : /Chrome\//.test(ua) ? "Chrome"
      : /Firefox\//.test(ua) ? "Firefox"
      : /Safari\//.test(ua) ? "Safari" : "Unknown Browser";
    const device = `${os} / ${browser}`;
    try {
      const geo = await fetch("https://ipapi.co/json/").then(r => r.json());
      return { device, ip: geo.ip || "—", city: geo.city || "—", region: geo.region || "", country: geo.country_name || "—" };
    } catch {
      return { device, ip: "—", city: "—", region: "", country: "—" };
    }
  };

  // Google Sign In / Out Handlers
  const handleGoogleSignIn = async () => {
    try {
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        setUserEmail(res.user.email || "accounting@marktimm.com");
        setNeedsAuth(false);
        setTokenExpired(false);
        clearSyncToast(); // dismiss any stale auth-error toast
        // Record today's date so the modal is skipped for the rest of the day
        localStorage.setItem("financeops_login_date", _localDateStr());
        // Tell other open tabs that we're now authenticated
        try {
          const ch = new BroadcastChannel("financeops_auth");
          ch.postMessage({ type: "AUTH_STATE", authed: true });
          ch.close();
        } catch {}
        startAutoTokenRefresh();
        logAction("Google OAuth Authenticated", `Connected as ${res.user.email}`);
        window.dispatchEvent(new Event("google-token-refreshed"));
        // After sign-in: pull live from Google Sheets immediately.
        // Sheets are the ONLY source of truth — do NOT write any cached data back to the sheet.
        setTimeout(() => {
          syncAllFromGoogleSheets().catch(() => {});
        }, 500);
        // Capture device + location, then ensure the logs sheet exists and append the login entry
        captureLoginMetadata().then(async (meta) => {
          const token = getAccessToken();
          if (!token) return;

          const email = res.user.email || userEmail;
          const ts    = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });

          // Always use the single shared logs sheet — hardcoded so all users append here
          const sheetId = SHARED_LOGS_SHEET_ID;
          if (!logsSheetId) setLogsSheetId(sheetId);

          // Append login entry to the shared Google Sheet
          appendLogRow(token, sheetId, "Login History", [
            ts, email, meta.device, meta.city, meta.region, meta.country, meta.ip
          ]).catch(() => {});

          // Also persist to server JSON as backup
          const entry = { user: email, ...meta };
          fetch("/api/login-log", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry)
          })
            .then(r => r.json())
            .then(({ entry: saved }) => {
              if (saved) setLoginLogs(prev => [saved, ...prev.slice(0, 499)]);
            })
            .catch(() => {});
        });
      }
    } catch (err: any) {
      console.error("Sign in failed:", err);
      const errCode = err?.code || "";
      const errMsg: string = err?.message || "";
      if (errCode === "auth/cancelled-popup-request") {
        // Another popup was already open — silently ignore
      } else if (errCode === "auth/popup-blocked") {
        showToast(
          "Google sign-in popup was blocked by your browser. Please allow popups for this site, then click Reconnect.",
          "auth-error",
          0
        );
      } else if (errCode === "auth/popup-closed-by-user") {
        // May be intentional, or user closed after seeing an OAuth error page —
        // show a soft reminder they can reconnect.
        showToast(
          "Google sign-in was not completed. Click Reconnect to try again.",
          "auth-error",
          8000
        );
      } else if (errCode === "auth/unauthorized-domain") {
        showToast(
          "This domain isn't authorized in Firebase. Please contact the administrator.",
          "error",
          0
        );
      } else if (
        errMsg.toLowerCase().includes("origin") ||
        errMsg.includes("origin_mismatch") ||
        errMsg.includes("400")
      ) {
        showToast(
          "Google OAuth error: the app domain isn't authorized yet. Contact your admin to add it to Google Cloud Console.",
          "auth-error",
          0
        );
      } else {
        showToast(
          "Google sign-in failed. Click Reconnect to try again.",
          "auth-error",
          0
        );
      }
    }
  };

  const handleGoogleLogout = async () => {
    await logoutGoogle();
    setGoogleUser(null);
    sessionStorage.removeItem("financeops_session_authed");
    // Clear the daily login stamp so the modal appears on next load
    localStorage.removeItem("financeops_login_date");
    // Calc assistant chats are private to the signed-in person: wipe them from this browser on sign-out
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith("calc_chats_v1:") || k.startsWith("calc_briefing_day:"))
        .forEach(k => localStorage.removeItem(k));
    } catch {}
    // Tell other open tabs to also require re-auth
    try {
      const ch = new BroadcastChannel("financeops_auth");
      ch.postMessage({ type: "AUTH_STATE", authed: false });
      ch.close();
    } catch {}
    setNeedsAuth(true);
    logAction("Google Logout", "User signed out from Google OAuth session.");
  };

  // ─────────────────────────────────────────────────────────────────────────
  // RULE: JSON cache is for boot config ONLY (sheetMappings, auditLog, syncLogs).
  // NEVER pass financial data (statements, ap, ar, banks, loans) here.
  // NEVER pass user data (quickNotes, externalLinks, gasUrls, localCalendarEvents) here.
  // Sheet/config-sheet/localStorage are the authoritative sources for all user data.
  // ─────────────────────────────────────────────────────────────────────────
  const persistChanges = (updatedData: Partial<{
    ap: APBill[];
    banks: BankAccount[];
    loans: Loan[];
    ar: ARItem[];
    payrollPivot: PayrollPivot;
    auditLog: AuditLog[];
    sheetMappings: SheetMappingConfig[];
    syncLogs: SyncLogEntry[];
    localCalendarEvents: PortalCalendarEvent[];
    quickNotes: DashboardNote[];
    gasUrls: { curcumin: string; fouryr: string; ziglar: string; msdx: string };
    externalLinks: ExternalLinkItem[];
  }>) => {
    const payload = {
      // RULE: financial data lives in Google Sheets + localStorage only — never in server JSON
      ap: [], banks: [], loans: [], ar: [], statements: [], payrollWeeks: [], payrollPivot: {},
      auditLog: updatedData.auditLog || auditLogs,
      sheetMappings: updatedData.sheetMappings || sheetMappings,
      syncLogs: updatedData.syncLogs || syncLogs,
      localCalendarEvents: [],
      quickNotes: [],
      gasUrls: {},
      externalLinks: []
    };

    fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
      .then((r) => {
        if (!r.ok) console.warn("[persistChanges] Server responded with", r.status);
      })
      .catch((err) => {
        // Network error — data is safe in localStorage but server-side backup failed.
        // Show toast only if it's a real network failure (not just the server being unavailable on Free tier).
        console.error("[persistChanges] Network error — data saved locally only:", err);
        // Debounce: only fire once per minute to avoid toast storm
        const lastWarn = Number(sessionStorage.getItem("_persist_warn_ts") || "0");
        if (Date.now() - lastWarn > 60_000) {
          sessionStorage.setItem("_persist_warn_ts", String(Date.now()));
          showToast("Data saved locally. Server backup unavailable — check connection.", "error", 6000);
        }
      });
  };

  const logAction = (action: string, details: string) => {
    const ts = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
    const newLog: AuditLog = { timestamp: ts, user: userEmail, action, details };
    const nextLogs = [newLog, ...auditLogs.slice(0, 499)];
    setAuditLogs(nextLogs);
    persistChanges({ auditLog: nextLogs });

    // Fire-and-forget: post to centralized server activity log (shared across all users)
    fetch("/api/activity-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: userEmail, action, details, timestamp: ts })
    }).catch(() => {});

    // Append to the shared logs Google Sheet.
    // If no token is available right now, queue the entry in localStorage and
    // show a subtle toast. The queue is flushed automatically when the user
    // reconnects (auth listener → Step 3.5 in init()).
    const token = getAccessToken();
    if (token) {
      appendLogRow(token, SHARED_LOGS_SHEET_ID, "Activity Log", [ts, userEmail, action, details])
        .catch(() => {
          // Sheet write failed even with a token — queue for retry
          try {
            const pending = JSON.parse(localStorage.getItem("financeops_pending_logs") || "[]");
            pending.push({ ts, user: userEmail, action, details });
            localStorage.setItem("financeops_pending_logs", JSON.stringify(pending.slice(-50)));
          } catch {}
        });
    } else {
      // No token — queue the entry; it will be flushed on reconnect
      try {
        const pending = JSON.parse(localStorage.getItem("financeops_pending_logs") || "[]");
        pending.push({ ts, user: userEmail, action, details });
        localStorage.setItem("financeops_pending_logs", JSON.stringify(pending.slice(-50)));
      } catch {}
      // Notify only once per session per token-gap to avoid toast fatigue
      const lastWarn = Number(sessionStorage.getItem("_log_warn_ts") || "0");
      if (Date.now() - lastWarn > 120_000) {
        sessionStorage.setItem("_log_warn_ts", String(Date.now()));
        setSyncToast({
          message: "📋 Activity logged locally — reconnect Google Sheets to sync to the log sheet.",
          type: "auth-error",
        });
        setTimeout(() => setSyncToast(null), 7_000);
      }
    }
  };

  const addSyncLog = (entry: Omit<SyncLogEntry, "id">) => {
    const newEntry: SyncLogEntry = { ...entry, id: `sync-${Date.now()}` };
    // Keep last 50 in React state for the DataSync page display
    setSyncLogs(prev => [newEntry, ...prev.slice(0, 49)]);
    // Write to sheet's Sync Log tab (source of truth — not JSON)
    const tok = getAccessToken();
    if (tok) {
      appendLogRow(tok, SHARED_LOGS_SHEET_ID, "Sync Log", [
        entry.timestamp,
        entry.direction,
        entry.module,
        entry.status,
        entry.details || "",
        String(entry.rowCount ?? ""),
      ]).catch(() => {});
    }
  };

  const updateSheetMapping = (id: string, updates: Partial<SheetMappingConfig>) => {
    const next = sheetMappings.map((m) => (m.id === id ? { ...m, ...updates } : m));
    setSheetMappings(next);
    persistChanges({ sheetMappings: next });
    // Persist to shared Google Sheet config tab so ALL users see the change
    // and it survives Render deploys (server JSON is ephemeral).
    const tok = getAccessToken();
    if (tok) writeConfigKey(tok, "sheetMappings", next, userEmail).catch(err =>
      console.warn("[updateSheetMapping] config sheet write failed:", err)
    );
    logAction("Updated Sheet Mapping", `Mapping ID ${id} modified`);
  };

  // --- GOOGLE SHEETS 2-WAY SYNC FUNCTIONS ---

  const autoDetectSheetTabs = async (moduleId: string): Promise<string[]> => {
    const token = getAccessToken();
    if (!token) {
      console.warn("Google sign-in required to access sheet.");
      setNeedsAuth(true);
      return [];
    }

    const mapping = sheetMappings.find((m) => m.id === moduleId || m.module === moduleId);
    if (!mapping || !mapping.spreadsheetIdOrUrl) {
      console.warn("No Google Spreadsheet ID or URL configured for this module.");
      return [];
    }

    setIsSyncing(true);
    try {
      const tabs = await fetchSpreadsheetTabs(mapping.spreadsheetIdOrUrl, token);
      const titles = tabs.map((t) => t.title);
      if (titles.length > 0) {
        const detectedTabString = titles.join(", ");
        updateSheetMapping(mapping.id, {
          tabName: detectedTabString,
          range: mapping.range || "A1:Z200"
        });

        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({
          timestamp: now,
          direction: "PULL",
          module: mapping.name,
          status: "SUCCESS",
          details: `Auto-detected ${titles.length} tab(s): ${titles.join(", ")}`,
          rowCount: titles.length
        });
      }
      setIsSyncing(false);
      return titles;
    } catch (err: any) {
      console.error("Auto-detect tabs error:", err);
      console.error("Auto-detection failed:", err.message || err);
      setIsSyncing(false);
      return [];
    }
  };

  const syncModuleFromGoogleSheet = async (moduleId: string) => {
    const token = getAccessToken();
    if (!token) {
      console.warn("Google sign-in required to access source Google Sheets.");
      setNeedsAuth(true);
      return;
    }

    const mapping = sheetMappings.find((m) => m.id === moduleId || m.module === moduleId);
    if (!mapping) return;

    setIsSyncing(true);
    try {
      // If tabName is empty, auto-detect tabs from spreadsheet metadata
      let activeTabName = mapping.tabName;
      if (!activeTabName || activeTabName.trim() === "") {
        const detectedTabs = await fetchSpreadsheetTabs(mapping.spreadsheetIdOrUrl, token).catch(() => []);
        if (detectedTabs.length > 0) {
          activeTabName = detectedTabs.map((t) => t.title).join(", ");
          updateSheetMapping(mapping.id, { tabName: activeTabName });
        } else {
          activeTabName = "Sheet1";
        }
      }

      // Determine target ranges to fetch (supports comma-separated tab names or ranges)
      let targetsToFetch: { rangeStr: string; tabName: string }[] = [];

      if (mapping.range && mapping.range.includes(",")) {
        // Multi-range e.g. "'Ruby\'s Bills'!A1:G100, 'TI Bills'!A1:G100"
        const splitRanges = mapping.range.split(",").map((s) => s.trim()).filter(Boolean);
        targetsToFetch = splitRanges.map((r) => {
          const exclIdx = r.lastIndexOf("!");
          let tab = activeTabName;
          if (exclIdx !== -1) {
            let rawTab = r.substring(0, exclIdx).trim();
            if (rawTab.startsWith("'") && rawTab.endsWith("'")) {
              rawTab = rawTab.slice(1, -1);
            }
            tab = rawTab;
          }
          return { rangeStr: r, tabName: tab || activeTabName };
        });
      } else if (activeTabName.includes(",")) {
        // Multi-tab e.g. "Ruby's Bills, TI Bills, MSDx Bills" with cell range "A1:G100"
        const tabs = activeTabName.split(",").map((s) => s.trim()).filter(Boolean);
        const cellRange = mapping.range.includes("!") ? mapping.range.split("!")[1] : (mapping.range || "A1:Z200");
        targetsToFetch = tabs.map((t) => ({
          rangeStr: `'${t}'!${cellRange}`,
          tabName: t
        }));
      } else {
        const rangeToUse = mapping.range ? (mapping.range.includes("!") ? mapping.range : `'${activeTabName}'!${mapping.range}`) : `'${activeTabName}'!A1:Z200`;
        targetsToFetch = [{ rangeStr: rangeToUse, tabName: activeTabName }];
      }

      let aggregatedAP: APBill[] = [];
      let aggregatedBanks: BankAccount[] = [];
      let aggregatedLoans: Loan[] = [];
      let aggregatedAR: ARItem[] = [];
      let aggregatedStatements: BankStatement[] = [];
      let aggregatedPayroll: PayrollPivot = {};
      let totalFetchedCount = 0;

      for (const target of targetsToFetch) {
        try {
          let rows: any[][] = [];
          try {
            rows = await fetchSheetValues(mapping.spreadsheetIdOrUrl, target.rangeStr, token);
          } catch (rangeErr) {
            // Fallback: If specified range fails (e.g. wrong tab name), try auto-detecting real tab names from Google Sheet metadata
            console.warn(`Primary range fetch failed for ${target.rangeStr}, trying tab auto-detection...`);
            const detected = await fetchSpreadsheetTabs(mapping.spreadsheetIdOrUrl, token).catch(() => []);
            if (detected.length > 0) {
              // Find matching tab or take first tab
              const matchedTab = detected.find(t => 
                t.title.toLowerCase().includes(mapping.module) || 
                t.title.toLowerCase().includes(target.tabName.toLowerCase()) ||
                (mapping.module === "payroll" && /payroll|4yr/i.test(t.title))
              ) || detected[0];

              const fallbackRange = matchedTab.rangeSuggestion;
              rows = await fetchSheetValues(mapping.spreadsheetIdOrUrl, fallbackRange, token);
              
              // Update mapping with auto-resolved tab and range
              updateSheetMapping(mapping.id, {
                tabName: matchedTab.title,
                range: fallbackRange
              });
            } else {
              throw rangeErr;
            }
          }

          if (rows && rows.length > 0) {
            if (mapping.module === "ap") {
              const parsed = parseAPSheetRows(rows, undefined, target.tabName);
              aggregatedAP = [...aggregatedAP, ...parsed];
              totalFetchedCount += parsed.length;
            } else if (mapping.module === "banks") {
              const parsed = parseBankSheetRows(rows);
              aggregatedBanks = [...aggregatedBanks, ...parsed];
              totalFetchedCount += parsed.length;
            } else if (mapping.module === "loans") {
              const parsed = parseLoanSheetRows(rows);
              aggregatedLoans = [...aggregatedLoans, ...parsed];
              totalFetchedCount += parsed.length;
            } else if (mapping.module === "ar") {
              const parsed = parseARSheetRows(rows);
              aggregatedAR = [...aggregatedAR, ...parsed];
              totalFetchedCount += parsed.length;
            } else if (mapping.module === "statements") {
              const parsed = parseStatementSheetRows(rows);
              aggregatedStatements = [...aggregatedStatements, ...parsed];
              totalFetchedCount += parsed.length;
            } else if (mapping.module === "payroll") {
              const parsed = parsePayrollSheetRows(rows);
              aggregatedPayroll = { ...aggregatedPayroll, ...parsed };
              totalFetchedCount += Object.keys(parsed).length;
            }
          }
        } catch (fetchErr: any) {
          console.warn(`Warning fetching target ${target.rangeStr}:`, fetchErr);
        }
      }

      if (mapping.module === "ap" && aggregatedAP.length > 0) {
        setApBills(recomputeBills(aggregatedAP));
        persistChanges({ ap: aggregatedAP });
      } else if (mapping.module === "banks" && aggregatedBanks.length > 0) {
        setBankAccounts(aggregatedBanks);
        persistChanges({ banks: aggregatedBanks });
      } else if (mapping.module === "loans" && aggregatedLoans.length > 0) {
        setLoans(aggregatedLoans);
        persistChanges({ loans: aggregatedLoans });
      } else if (mapping.module === "ar" && aggregatedAR.length > 0) {
        setArItems(aggregatedAR);
        persistChanges({ ar: aggregatedAR });
      } else if (mapping.module === "statements" && aggregatedStatements.length > 0) {
        setBankStatements(dedupeStatements(aggregatedStatements));
      } else if (mapping.module === "payroll" && Object.keys(aggregatedPayroll).length > 0) {
        setPayrollPivot(aggregatedPayroll);
        persistChanges({ payrollPivot: aggregatedPayroll });
      }

      const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
      updateSheetMapping(mapping.id, { lastSyncedAt: now, status: "connected" });
      addSyncLog({
        timestamp: now,
        direction: "PULL",
        module: mapping.name,
        status: "SUCCESS",
        details: `Pulled ${totalFetchedCount} total rows from ${targetsToFetch.length} tab/range configuration(s)`,
        rowCount: totalFetchedCount
      });
      setLastSyncedAt(now);
      logAction("Pulled Google Sheet Data", `PULL ${mapping.name}: ${totalFetchedCount} total records loaded.`);
    } catch (err: any) {
      console.error(`Error pulling from Google Sheet (${mapping.name}):`, err);
      updateSheetMapping(mapping.id, { status: "error" });
      addSyncLog({
        timestamp: new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" }),
        direction: "PULL",
        module: mapping.name,
        status: "FAILED",
        details: err.message || "Failed to fetch from Google Sheet."
      });
      console.error(`Sync Error for ${mapping.name}:`, err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const syncModuleToGoogleSheet = async (moduleId: string, confirmFirst = true) => {
    const token = getAccessToken();
    if (!token) {
      console.warn("Google sign-in required to write to source Google Sheets.");
      setNeedsAuth(true);
      return;
    }

    const mapping = sheetMappings.find((m) => m.id === moduleId || m.module === moduleId);
    if (!mapping) return;

    if (confirmFirst) {
      setConfirmModal({
        message: `Sync to Google Sheet tab "${mapping.tabName}"? This will overwrite the contents of your source spreadsheet.`,
        onConfirm: () => { setConfirmModal(null); syncModuleToGoogleSheet(moduleId, false); }
      });
      return;
    }

    setIsSyncing(true);
    try {
      let totalRows = 0;

      if (mapping.module === "ap") {
        // AP bills live in separate per-entity tabs — write each one individually.
        // Each entity has different column positions and a different starting row
        // (Ruby's/MSDx: A3+ to preserve summary+header rows 1-2;
        //  TI: A2+ to preserve header row 1).
        const AP_ENTITIES = availableAPEntities;
        for (const entity of AP_ENTITIES) {
          const tabBills = apBills.filter((b) => b.entity === entity);
          const rows = formatAPSheetRowsForTab(tabBills, entity); // pads to 500 rows
          const range = getAPTabRange(entity);
          await updateSheetValues(mapping.spreadsheetIdOrUrl, range, rows, token!);
          totalRows += tabBills.length;
        }
      } else {
        let valuesToPush: any[][] = [];
        if (mapping.module === "banks") {
          valuesToPush = formatBankSheetRows(bankAccounts);
        } else if (mapping.module === "loans") {
          valuesToPush = formatLoanSheetRows(loans);
        } else if (mapping.module === "ar") {
          valuesToPush = formatARSheetRows(arItems);
        } else if (mapping.module === "statements") {
          valuesToPush = formatStatementSheetRows(bankStatements);
        } else if (mapping.module === "payroll") {
          valuesToPush = formatPayrollSheetRows(payrollPivot);
        }
        await updateSheetValues(mapping.spreadsheetIdOrUrl, mapping.range, valuesToPush, token!);
        if (mapping.module === "statements") await clearStatementDeleteMarkers(mapping.range, mapping.spreadsheetIdOrUrl, token!);
        totalRows = valuesToPush.length > 1 ? valuesToPush.length - 1 : 0;
      }

      const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
      updateSheetMapping(mapping.id, { lastSyncedAt: now, status: "connected" });
      addSyncLog({
        timestamp: now,
        direction: "PUSH",
        module: mapping.name,
        status: "SUCCESS",
        details: `Pushed ${totalRows} rows to tab '${mapping.tabName}' in Google Sheets`,
        rowCount: totalRows
      });
      setLastSyncedAt(now);
      logAction("Pushed Google Sheet Data", `PUSH ${mapping.name}: ${totalRows} rows synced to source sheet.`);
    } catch (err: any) {
      console.error(`Error pushing to Google Sheet (${mapping.name}):`, err);
      updateSheetMapping(mapping.id, { status: "error" });
      addSyncLog({
        timestamp: new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" }),
        direction: "PUSH",
        module: mapping.name,
        status: "FAILED",
        details: err.message || "Failed to update Google Sheet."
      });
      console.error(`Push Error for ${mapping.name}:`, err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const syncAllFromGoogleSheets = async () => {
    setIsSyncing(true);
    try {
      // force: true tells the server to always overwrite existing data with sheet data
      const token = getAccessToken();
      const res = await fetch("/api/pull-live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force: true, accessToken: token || undefined }) });
      const resp = await res.json();
      if (resp && resp.data) {
        const live = resp.data;
        // Sheet is source of truth — clear stale localStorage drive cache before applying
        try { localStorage.removeItem("billDriveLinks_v2"); } catch {}
        if (live.ap && live.ap.length > 0) setApBills(recomputeBills(live.ap));
        if (live.banks && live.banks.length > 0) setBankAccounts(live.banks);
        if (live.loans && live.loans.length > 0) setLoans(live.loans);
        if (live.ar && live.ar.length > 0) setArItems(sanitizeAr(live.ar));
        if (live.statements && live.statements.length > 0) setBankStatements(dedupeStatements(live.statements));
        if (live.statementTemplates && live.statementTemplates.length > 0) setStatementTemplates(live.statementTemplates);
        // Sheet is always the source of truth (Rule #1) — apply it outright. A previous
        // version let a cached localStorage "done" outrank the sheet, so reopening a note
        // in the sheet could never show as reopened on the dashboard again.
        if (live.quickNotes && Array.isArray(live.quickNotes) && live.quickNotes.length > 0) {
          setQuickNotes((prev) => {
            const merged = [...(live.quickNotes as DashboardNote[]).filter((n) => !n.memberId), ...prev.filter((n) => n.memberId)];
            try { localStorage.setItem("financeops_quick_notes", JSON.stringify(merged)); } catch { /* ignore */ }
            return merged;
          });
          loadMemberItemsFromSheet();
        }
        if (live.lastSyncedAt) setLastSyncedAt(live.lastSyncedAt);

        // Update localStorage cache so the next page load starts with this fresh data
        // (including driveViewUrls from column AM/AA) instead of the previous session's snapshot.
        try {
          const slim = {
            ap: live.ap, banks: live.banks, loans: live.loans, ar: live.ar,
            statements: live.statements, headleys: live.headleys,
            payrollPivot: live.payrollPivot, payrollWeeks: live.payrollWeeks,
            quickNotes: live.quickNotes, lastSyncedAt: live.lastSyncedAt,
          };
          localStorage.setItem("financeops_data_cache_v3", JSON.stringify({ ts: Date.now(), data: slim }));
        } catch { /* non-fatal */ }

        // Correct bank data using frontend GViz parser — server bank column mapping is stale until Oct 1 redeploy
        const bankMapEntry = sheetMappings.find(m => m.module === "banks");
        const bankTok = getAccessToken();
        if (bankMapEntry && bankTok) {
          (async () => {
            try {
              const bankRange = (bankMapEntry as any).range || "'Bank Balances'!A1:J100";
              const bankRows = await fetchSheetValues(bankMapEntry.spreadsheetIdOrUrl, bankRange, bankTok);
              if (bankRows && bankRows.length > 0) {
                const parsed = parseBankSheetRows(bankRows);
                if (parsed.length > 0) {
                  setBankAccounts(parsed);
                  // Overwrite the cache entry for banks with the correct values
                  try {
                    const cachedRaw = localStorage.getItem("financeops_data_cache_v3");
                    if (cachedRaw) {
                      const cached = JSON.parse(cachedRaw);
                      if (cached?.data) {
                        cached.data.banks = parsed;
                        localStorage.setItem("financeops_data_cache_v3", JSON.stringify(cached));
                      }
                    }
                  } catch {}
                }
              }
            } catch {} // non-fatal — bank data from pull-live still visible
          })();
        }

        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({
          timestamp: now,
          direction: "PULL",
          module: "All Modules (Live Google Sheets)",
          status: "SUCCESS",
          details: `Pulled ${live.ap?.length || 0} AP bills, ${live.banks?.length || 0} Bank accounts, ${live.loans?.length || 0} Loans/CCs, ${live.ar?.length || 0} AR items from Google Sheet`,
          rowCount: (live.ap?.length || 0) + (live.banks?.length || 0) + (live.loans?.length || 0) + (live.ar?.length || 0)
        });
        logAction("Synced All Modules", "Live Google Sheets dataset pulled successfully.");
      } else {
        // Fallback to module-by-module if available
        for (const mapping of sheetMappings) {
          await syncModuleFromGoogleSheet(mapping.module);
        }
      }
    } catch (err: any) {
      console.warn("[syncAllFromGoogleSheets] Server pull-live failed, falling back to client-side fetch:", err);
      // Notify user that the fast path failed so they know something tried
      showToast("Live sync fell back to direct Sheet fetch — this may be slower.", "info", 4000);
      try {
        for (const mapping of sheetMappings) {
          await syncModuleFromGoogleSheet(mapping.module);
        }
      } catch (fallbackErr: any) {
        const msg = fallbackErr?.message || "unknown error";
        console.error("[syncAllFromGoogleSheets] Fallback also failed:", fallbackErr);
        showToast(`Sync failed: ${msg}. Check your Google connection and try again.`, "error", 7000);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const syncAllToGoogleSheets = async (confirmFirst = true) => {
    if (confirmFirst) {
      setConfirmModal({
        message: "Push all current portal records across AP, AR, Banks, Loans, and Statements to their respective Google Sheet tabs?",
        onConfirm: () => { setConfirmModal(null); syncAllToGoogleSheets(false); }
      });
      return;
    }
    for (const mapping of sheetMappings) {
      await syncModuleToGoogleSheet(mapping.module, false);
    }
  };

  const toggleEntityFilter = (entity: string) => {
    if (entity === "ALL") {
      setSelectedEntities(new Set(["ALL"]));
      return;
    }
    const next = new Set(selectedEntities.has("ALL") ? [] : selectedEntities);
    if (next.has(entity)) {
      next.delete(entity);
      if (next.size === 0) {
        setSelectedEntities(new Set(["ALL"]));
        return;
      }
    } else {
      next.add(entity);
    }
    setSelectedEntities(next);
  };

  // Helper to re-compute bill bucket
  const computeBucket = (dueDate: string, status: string): APBill["bucket"] => {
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

  // ── localStorage Drive-link cache ────────────────────────────────────────
  // Render's ephemeral filesystem wipes stored JSON on every deploy, so we
  // also cache driveViewUrl in the browser's localStorage.  Keyed by a stable
  // composite that matches the server recovery logic.
  const DRIVE_CACHE_KEY = "billDriveLinks_v2";
  const driveKeyFor = (b: any) => {
    const n = (s: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return `${n(b.entity)}_${n(b.vendor)}_${n(b.invoiceNo || "")}_${b.dueDate || ""}`;
  };
  const saveDriveCache = (bills: any[]) => {
    try {
      const prev: Record<string, any> = JSON.parse(localStorage.getItem(DRIVE_CACHE_KEY) || "{}");
      bills.forEach(b => {
        if (b.driveViewUrl) {
          prev[driveKeyFor(b)] = { driveViewUrl: b.driveViewUrl, driveFileName: b.driveFileName || "" };
        }
      });
      localStorage.setItem(DRIVE_CACHE_KEY, JSON.stringify(prev));
    } catch { /* non-fatal */ }
  };
  const mergeDriveCache = (bills: any[]): any[] => {
    try {
      const cache: Record<string, any> = JSON.parse(localStorage.getItem(DRIVE_CACHE_KEY) || "{}");
      if (!Object.keys(cache).length) return bills;
      return bills.map(b => {
        if (b.driveViewUrl) return b;
        const hit = cache[driveKeyFor(b)];
        return hit?.driveViewUrl ? { ...b, driveViewUrl: hit.driveViewUrl, driveFileName: hit.driveFileName } : b;
      });
    } catch { return bills; }
  };
  // ─────────────────────────────────────────────────────────────────────────

  const recomputeBills = (bills: APBill[]): APBill[] => {
    const withLinks = mergeDriveCache(bills);
    // Persist any driveViewUrls we just received (from server recovery) into cache
    saveDriveCache(withLinks);

    // NOTE: removed automatic restore-links push — sheet is source of truth.
    // localStorage cache is display-only; it must never write back to the server or sheet.
    // Pull All clears the cache so deleted sheet links cannot be re-injected from localStorage.

    return (withLinks || []).map((b) => ({
      ...b,
      bucket: computeBucket(b.dueDate, b.status)
    }));
  };

  // Helper to trigger background auto-push to Google Sheets if autoPush is enabled
  const triggerAutoPush = (moduleKey: string) => {
    if (autoPushEnabled && getAccessToken()) {
      syncModuleToGoogleSheet(moduleKey, false).catch((err) => {
        console.warn(`Background auto-push failed for ${moduleKey}:`, err);
      });
    }
  };

  // AP-specific push that accepts fresh bill data directly — avoids stale closure
  // when called immediately after setApBills (React state is async).
  // Only used for DataSync full-tab pushes now; CRUD operations use per-item helpers below.
  const pushAPBillsToSheet = (bills: APBill[]) => {
    if (!autoPushEnabled) return;
    const token = getAccessToken();
    if (!token) {
      showToast("Not synced to Google Sheets — reconnect in the header.", "error");
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === "ap");
    if (!mapping) return;

    const AP_ENTITIES = ["Ruby's", "TI", "MSDx"] as const;
    (async () => {
      try {
        for (const entity of AP_ENTITIES) {
          const tabBills = bills.filter((b) => b.entity === entity);
          const rows = formatAPSheetRowsForTab(tabBills, entity);
          const range = getAPTabRange(entity);
          await updateSheetValues(mapping.spreadsheetIdOrUrl, range, rows, token);
        }
        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({ timestamp: now, direction: "PUSH", module: mapping.name, status: "SUCCESS", details: "Auto-pushed AP bills to Google Sheets", rowCount: bills.length });
        showToast("Saved to Google Sheets ✓", "success", 2500);
      } catch (err: any) {
        const msg: string = err?.message || "";
        const isAuthError = msg.includes("401") || msg.toLowerCase().includes("unauthorized") || msg.toLowerCase().includes("invalid credentials") || msg.toLowerCase().includes("invalid authentication") || msg.toLowerCase().includes("access token");
        if (isAuthError) {
          clearAccessToken();
          setNeedsAuth(true);
          showToast("Google token expired — click Reconnect to restore sync.", "auth-error", 0);
        } else {
          showToast(`Sheet sync failed: ${msg || "unknown error"}`, "error", 5000);
          console.warn("AP auto-push failed:", msg);
        }
        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({ timestamp: now, direction: "PUSH", module: mapping.name, status: "FAILED", details: msg || "Auto-push failed" });
      }
    })();
  };

  // Write a single AP bill to its exact sheet row — only touches that one row.
  const pushSingleAPBillToSheet = (bill: APBill, action: "write" | "append" | "clear", previous?: APBill) => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save changes to the sheet.", "error", 5000);
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === "ap");
    if (!mapping) return;
    const entity = bill.entity as "Ruby's" | "TI" | "MSDx";
    (async () => {
      try {
        if (action === "append") {
          const sheetRow = await appendAPBill(bill, entity, mapping.spreadsheetIdOrUrl, token);
          // Store the sheet row number on the bill so future updateBill calls can
          // write to the correct row (writeSingleAPBill requires bill.row).
          setApBills(prev => prev.map(b => b.id === bill.id ? { ...b, row: sheetRow } as APBill : b));
        } else if (action === "clear") {
          await clearSingleAPBill(bill, entity, mapping.spreadsheetIdOrUrl, token);
        } else {
          if (!bill.row) return; // no sheet row — bill was never synced, skip
          const usedRow = await writeSingleAPBill(bill, entity, mapping.spreadsheetIdOrUrl, token, previous);
          if (usedRow !== bill.row) setApBills(prev => prev.map(b => b.id === bill.id ? { ...b, row: usedRow } as APBill : b));
        }
        showToast("Saved to Google Sheets ✓", "success", 2500);
      } catch (err: any) {
        const msg: string = err?.message || "";
        const isAuthError = msg.includes("401") || msg.toLowerCase().includes("unauthorized") || msg.toLowerCase().includes("invalid credentials") || msg.toLowerCase().includes("invalid authentication") || msg.toLowerCase().includes("access token");
        if (isAuthError) {
          clearAccessToken();
          setNeedsAuth(true);
          showToast("Google token expired — click Reconnect to restore sync.", "auth-error", 0);
        } else {
          showToast(`Sheet sync failed: ${msg || "unknown error"}`, "error", 5000);
          console.warn("AP per-item push failed:", msg);
        }
      }
    })();
  };

  // Shared error handler for per-item sheet pushes
  const handleSheetPushError = (err: any, label: string) => {
    const msg: string = err?.message || "";
    const isAuthError = msg.includes("401") || msg.toLowerCase().includes("unauthorized") || msg.toLowerCase().includes("invalid credentials") || msg.toLowerCase().includes("invalid authentication") || msg.toLowerCase().includes("access token");
    if (isAuthError) {
      clearAccessToken();
      setNeedsAuth(true);
      showToast("Google token expired — click Reconnect to restore sync.", "auth-error", 0);
    } else {
      showToast(`Sheet sync failed: ${msg || "unknown error"}`, "error", 5000);
      console.warn(`${label} per-item push failed:`, msg);
    }
  };

  const pushSingleBankToSheet = (account: BankAccount, action: "write" | "append") => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save bank balance to the sheet.", "error", 5000);
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === "banks");
    if (!mapping) return;
    (async () => {
      try {
        if (action === "append") await appendBankAccount(account, mapping.range, mapping.spreadsheetIdOrUrl, token);
        else await writeSingleBankAccount(account, mapping.range, mapping.spreadsheetIdOrUrl, token);
        showToast("Saved to Google Sheets ✓", "success", 2500);
      } catch (err) { handleSheetPushError(err, "banks"); }
    })();
  };

  const pushSingleLoanToSheet = (loan: Loan, action: "write" | "append" | "delete", prev?: Loan) => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save loan changes to the sheet.", "error", 5000);
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === "loans");
    if (!mapping) return;
    (async () => {
      try {
        if (action === "append") await appendLoan(loan, mapping.range, mapping.spreadsheetIdOrUrl, token);
        else if (action === "delete") await clearSingleLoan(loan, mapping.spreadsheetIdOrUrl, token);
        else await writeSingleLoan(prev || loan, loan, mapping.spreadsheetIdOrUrl, token);
        showToast(action === "delete" ? "Removed from Google Sheets ✓" : "Saved to Google Sheets ✓", "success", 2500);
      } catch (err: any) {
        // A row that can't be found/matched is not an auth problem: say so plainly instead of "sync failed".
        if (err?.loanRowError) showToast(err.message, "error", 8000);
        else handleSheetPushError(err, "loans");
      }
    })();
  };

  const pushSingleARToSheet = (item: ARItem, _action: "write" | "append") => {
    // Route ALL AR writes through the server endpoint — it uses dynamic column detection
    // from the actual sheet header, so it works even when item.row is unset (portal-created
    // items) and even if the hardcoded AR_MONTH_COLS in googleSheetsService doesn't match
    // the real sheet structure.
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save AR changes to the sheet.", "error", 5000);
      return;
    }
    (async () => {
      try {
        const resp = await fetch("/api/ar/add-item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...item, userAccessToken: token }),
        });
        const result = await resp.json();
        if (result.ok) showToast("Saved to Google Sheets ✓", "success", 2500);
        else { console.warn("[pushSingleARToSheet] sheet write failed:", result.error); showToast("Sheet write failed — try Pull All to resync.", "error", 4000); }
      } catch (err: any) { console.warn("[pushSingleARToSheet] error:", err?.message); handleSheetPushError(err, "AR"); }
    })();
  };

  const pushSingleStatementToSheet = (statement: BankStatement, action: "write" | "append") => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save statement changes to the sheet.", "error", 5000);
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === "statements");
    if (!mapping) return;
    (async () => {
      try {
        if (action === "append") await appendStatement(statement, mapping.range, mapping.spreadsheetIdOrUrl, token);
        else await writeSingleStatement(statement, mapping.range, mapping.spreadsheetIdOrUrl, token);
        showToast("Saved to Google Sheets ✓", "success", 2500);
      } catch (err) { handleSheetPushError(err, "statements"); }
    })();
  };

  // Generic push for non-AP modules — ONLY used for DataSync full-tab pushes now.
  // CRUD operations use the per-item helpers above.
  const pushModuleToSheet = (moduleKey: "banks" | "loans" | "ar" | "statements", freshData: any[]) => {
    if (!autoPushEnabled) return;
    const token = getAccessToken();
    if (!token) {
      showToast("Not synced to Google Sheets — reconnect in the header.", "error");
      return;
    }
    const mapping = sheetMappings.find((m) => m.module === moduleKey);
    if (!mapping) return;

    (async () => {
      try {
        let rows: any[][] = [];
        if (moduleKey === "banks") rows = formatBankSheetRows(freshData as BankAccount[]);
        else if (moduleKey === "loans") rows = formatLoanSheetRows(freshData as Loan[]);
        else if (moduleKey === "ar") rows = formatARSheetRows(freshData as ARItem[]);
        else if (moduleKey === "statements") rows = formatStatementSheetRows(freshData as BankStatement[]);
        if (!rows.length) return;
        await updateSheetValues(mapping.spreadsheetIdOrUrl, mapping.range, rows, token);
        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({ timestamp: now, direction: "PUSH", module: mapping.name, status: "SUCCESS", details: `Auto-pushed ${moduleKey} to Google Sheets`, rowCount: freshData.length });
        showToast("Saved to Google Sheets ✓", "success", 2500);
      } catch (err: any) {
        const msg: string = err?.message || "";
        const isAuthError = msg.includes("401") || msg.toLowerCase().includes("unauthorized") || msg.toLowerCase().includes("invalid credentials") || msg.toLowerCase().includes("invalid authentication") || msg.toLowerCase().includes("access token");
        if (isAuthError) {
          clearAccessToken();
          setNeedsAuth(true);
          showToast("Google token expired — click Reconnect to restore sync.", "auth-error", 0);
        } else {
          showToast(`Sheet sync failed: ${msg || "unknown error"}`, "error", 5000);
          console.warn(`${moduleKey} auto-push failed:`, msg);
        }
        const now = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" });
        addSyncLog({ timestamp: now, direction: "PUSH", module: mapping.name, status: "FAILED", details: msg || "Auto-push failed" });
      }
    })();
  };

  const addCalendarEvent = (eventData: Omit<PortalCalendarEvent, "id">) => {
    if (!requireToken()) return;
    const newEv: PortalCalendarEvent = {
      ...eventData,
      id: `cal-task-${Date.now()}`
    };
    const next = [newEv, ...localCalendarEvents];
    setLocalCalendarEvents(next);
    try { localStorage.setItem("financeops_portal_cal_events", JSON.stringify(next)); } catch {}
    logAction("Created Calendar Task", `${newEv.title} on ${newEv.date}`);
  };

  const deleteCalendarEvent = (id: string) => {
    if (!requireToken()) return;
    const next = localCalendarEvents.filter((e) => e.id !== id);
    setLocalCalendarEvents(next);
    try { localStorage.setItem("financeops_portal_cal_events", JSON.stringify(next)); } catch {}
    logAction("Deleted Calendar Task", `Task ID ${id} removed`);
  };

  const updateCalendarEvent = (id: string, updates: Partial<Omit<PortalCalendarEvent, "id">>) => {
    if (!requireToken()) return;
    const next = localCalendarEvents.map((e) => e.id === id ? { ...e, ...updates } : e);
    setLocalCalendarEvents(next);
    try { localStorage.setItem("financeops_portal_cal_events", JSON.stringify(next)); } catch {}
    logAction("Updated Calendar Task", `Task ID ${id} updated`);
  };

  const addCustomSheetMapping = (mappingData: Omit<SheetMappingConfig, "id">) => {
    if (!requireToken()) return;
    const newMapping: SheetMappingConfig = {
      ...mappingData,
      id: `map-custom-${Date.now()}`
    };
    const next = [...sheetMappings, newMapping];
    setSheetMappings(next);
    persistChanges({ sheetMappings: next });
    logAction("Added Custom Sheet Mapping", newMapping.name);
  };

  const deleteSheetMapping = (id: string) => {
    if (!requireToken()) return;
    const next = sheetMappings.filter((m) => m.id !== id);
    setSheetMappings(next);
    persistChanges({ sheetMappings: next });
    logAction("Deleted Sheet Mapping", `Mapping ID ${id} removed`);
  };

  // --- CRUD FUNCTIONS WITH EDIT SUPPORT ---

  const addBill = (newBillData: Omit<APBill, "id">): APBill => {
    if (!requireToken()) return {} as APBill;
    const id = "ap-" + Date.now();
    const bucket = computeBucket(newBillData.dueDate, newBillData.status);
    const newBill: APBill = { ...newBillData, id, bucket };
    const nextBills = [newBill, ...apBills];
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    logAction("Added Bill", `${newBill.vendor} (${newBill.entity}) - $${newBill.amount}`);
    pushSingleAPBillToSheet(newBill, "append");
    return newBill;
  };

  // Add several bills at once (multi-bill scan). Can't just loop addBill: each call reads the
  // same stale `apBills` closure (so every call but the last would be overwritten in state),
  // ids built from Date.now() collide within a millisecond, and every append independently
  // picks "the next empty sheet row" so concurrent ones overwrite each other in the sheet.
  const addBillsBatch = async (billsData: Omit<APBill, "id">[]): Promise<{ added: number; sheetFailed: boolean }> => {
    if (billsData.length === 0 || !requireToken()) return { added: 0, sheetFailed: false };
    const stamp = Date.now();
    const newBills: APBill[] = billsData.map((b, i) => ({
      ...b,
      id: `ap-${stamp}-${i}`,
      bucket: computeBucket(b.dueDate, b.status),
    }));
    const nextBills = [...newBills, ...apBills];
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    logAction("Added Bills (multi-scan)", `${newBills.length} bills — ${Array.from(new Set(newBills.map((b) => b.vendor))).join(", ")}`);

    const token = getAccessToken();
    const mapping = sheetMappings.find((m) => m.module === "ap");
    if (!token || !mapping) {
      setNeedsAuth(true);
      showToast("Connect Google Sheets to save these bills to the sheet.", "error", 5000);
      return { added: newBills.length, sheetFailed: true };
    }
    // One sheet write per entity tab (a batch can mix Ruby's / TI / MSDx).
    const byEntity = new Map<string, APBill[]>();
    newBills.forEach((b) => { const arr = byEntity.get(b.entity) || []; arr.push(b); byEntity.set(b.entity, arr); });
    let sheetFailed = false;
    for (const [entity, group] of byEntity) {
      try {
        const rows = await appendAPBillsBatch(group, entity, mapping.spreadsheetIdOrUrl, token);
        const rowById = new Map(group.map((b, i) => [b.id, rows[i]] as [string, number]));
        setApBills((prev) => prev.map((b) => (rowById.has(b.id) ? ({ ...b, row: rowById.get(b.id)! } as APBill) : b)));
      } catch (err: any) {
        sheetFailed = true;
        handleSheetPushError(err, `AP batch (${entity})`);
      }
    }
    return { added: newBills.length, sheetFailed };
  };

  const updateBill = (updatedBill: APBill) => {
    if (!requireToken()) return;
    const bucket = computeBucket(updatedBill.dueDate, updatedBill.status);
    const billWithBucket = { ...updatedBill, bucket };
    const nextBills = apBills.map((b) => (b.id === updatedBill.id ? billWithBucket : b));
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    logAction("Updated Bill", `${updatedBill.vendor} (${updatedBill.entity}) - $${updatedBill.amount}`);
    pushSingleAPBillToSheet(billWithBucket, "write", apBills.find((b) => b.id === updatedBill.id));
  };

  const toggleBillStatus = (id: string, newStatus: "unpaid" | "paid" | "hold", paidDate?: string) => {
    if (!requireToken()) return;
    let updatedBill: APBill | undefined;
    const nextBills = apBills.map((b) => {
      if (b.id === id) {
        const bucket = computeBucket(b.dueDate, newStatus);
        const pd = newStatus === "paid" ? (paidDate || new Date().toISOString().split("T")[0]) : undefined;
        updatedBill = {
          ...b,
          status: newStatus,
          bucket,
          paidDate: pd,
          // When marking fully paid after partial payments, restore amount to the original
          // full bill value so Paid Bills totals are accurate
          ...(newStatus === "paid" && b.partialPaid && b.partialPaid > 0
            ? { amount: b.originalAmount ?? b.amount }
            : {}),
        };
        return updatedBill;
      }
      return b;
    });
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    const b = updatedBill;
    const billDesc = b ? `${b.vendor} (${b.entity}) — $${b.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}${b.invoiceNo ? ` · Inv# ${b.invoiceNo}` : ""}${b.dueDate ? ` · Due ${b.dueDate}` : ""}` : id;
    logAction("Updated Bill Status", `${billDesc} → marked as ${newStatus}`);
    if (updatedBill) pushSingleAPBillToSheet(updatedBill, "write", apBills.find((x) => x.id === id));
  };

  const markBillPartial = (id: string, amountPaid: number, paidDate: string) => {
    if (!requireToken()) return;
    // Always guarantee a date — fall back to today (PHT-aware local date) if picker was cleared
    const effectiveDate = paidDate || new Date().toLocaleDateString("en-CA"); // en-CA gives YYYY-MM-DD
    let updatedBill: APBill | undefined;
    const nextBills = apBills.map((b) => {
      if (b.id === id) {
        // originalAmount anchors the true full bill amount regardless of how many partials are logged
        const origAmt = b.originalAmount ?? b.amount;
        // Seed history from legacy partialPaid when no history exists yet (migration from old code)
        const existingPayments = b.partialPayments && b.partialPayments.length > 0
          ? b.partialPayments
          : b.partialPaid && b.partialPaid > 0
            ? [{ amount: b.partialPaid, date: b.paidDate || effectiveDate }]
            : [];
        const newPayments = [...existingPayments, { amount: amountPaid, date: effectiveDate }];
        const newPartialTotal = newPayments.reduce((s, p) => s + p.amount, 0);
        // Build status1 string immediately so modal shows history without needing a Pull All
        const _fmtAmt = (n: number) => `$${n % 1 === 0 ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const _fmtDate = (d: string) => d.replace(/-/g, ".");
        const newStatus1 = newPayments.map(p => `${_fmtDate(p.date)} - ${_fmtAmt(p.amount)}`).join("\n");
        updatedBill = {
          ...b,
          originalAmount: origAmt,
          partialPaid: newPartialTotal,
          paidDate: effectiveDate,
          partialPayments: newPayments,
          status1: newStatus1,
          status: "unpaid",
        };
        return updatedBill;
      }
      return b;
    });
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    const pb = updatedBill;
    const billDescP = pb ? `${pb.vendor} (${pb.entity})${pb.invoiceNo ? ` Inv# ${pb.invoiceNo}` : ""}${pb.dueDate ? ` Due ${pb.dueDate}` : ""} — orig $${(pb.originalAmount ?? pb.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : id;
    logAction("Partial Payment", `${billDescP}: $${amountPaid.toFixed(2)} paid on ${effectiveDate} · Total paid: $${(pb?.partialPaid ?? amountPaid).toFixed(2)} · Remaining: $${((pb?.originalAmount ?? pb?.amount ?? 0) - (pb?.partialPaid ?? amountPaid)).toFixed(2)}`);
    if (updatedBill) pushSingleAPBillToSheet(updatedBill, "write", apBills.find((x) => x.id === id));
  };

  const deleteBill = (id: string) => {
    if (!requireToken()) return;
    const billToDelete = apBills.find((b) => b.id === id);
    // Deleting a sheet row shifts every row below it up by one, so the remembered sheet row of the other bills on the
    // SAME tab that sit below it must move up too (otherwise the next delete/edit in this session hits the wrong row).
    const tabOf = (b: APBill) => String((b as any).sheet || b.entity || "").toLowerCase();
    const delRow = billToDelete?.row;
    const nextBills = apBills
      .filter((b) => b.id !== id)
      .map((b) => (delRow && billToDelete && b.row && b.row > delRow && tabOf(b) === tabOf(billToDelete) ? { ...b, row: b.row - 1 } as APBill : b));
    setApBills(nextBills);
    persistChanges({ ap: nextBills });
    const delDesc = billToDelete ? `${billToDelete.vendor} (${billToDelete.entity}) — $${billToDelete.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}${billToDelete.invoiceNo ? ` · Inv# ${billToDelete.invoiceNo}` : ""}${billToDelete.dueDate ? ` · Due ${billToDelete.dueDate}` : ""}` : id;
    logAction("Deleted Bill", delDesc);
    if (billToDelete) pushSingleAPBillToSheet(billToDelete, "clear");
  };

  const addBankAccount = (accData: Omit<BankAccount, "id">) => {
    if (!requireToken()) return;
    const newAcc: BankAccount = { ...accData, id: "b-" + Date.now() };
    const nextAccs = [...bankAccounts, newAcc];
    setBankAccounts(nextAccs);
    persistChanges({ banks: nextAccs });
    logAction("Added Bank Account", `${newAcc.bank} (${newAcc.entity})`);
    pushSingleBankToSheet(newAcc, "append");
  };

  const updateBankAccount = (updatedAccount: BankAccount) => {
    if (!requireToken()) return;
    const nextAccs = bankAccounts.map((a) => (a.id === updatedAccount.id ? updatedAccount : a));
    setBankAccounts(nextAccs);
    persistChanges({ banks: nextAccs });
    logAction("Updated Bank Account", `${updatedAccount.bank} (${updatedAccount.entity})`);
    pushSingleBankToSheet(updatedAccount, "write");
  };

  // Local-timezone date string — adapts to whichever timezone the browser is in
  const todayPHT = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const updateBankBalance = (id: string, newBalance: number) => {
    if (!requireToken()) return;
    // Same amount re-entered = no change: keep the old Updated date and the old Yesterday (the date only moves when
    // the balance actually changes).
    const current = bankAccounts.find((a) => a.id === id);
    if (current && Math.abs(Number(current.balance) - Number(newBalance)) < 0.005) {
      showToast("Balance unchanged — the Updated date was kept.", "info", 3000);
      return;
    }
    let updatedAcc: BankAccount | undefined;
    const asOf = todayPHT();
    const nextAccs = bankAccounts.map((a) => {
      if (a.id === id) {
        const trend: "up" | "down" = newBalance >= a.balance ? "up" : "down";
        // Always copy current balance → yesterday before applying the new value
        updatedAcc = { ...a, yesterday: a.balance, balance: newBalance, asOf, trend };
        return updatedAcc;
      }
      return a;
    });
    setBankAccounts(nextAccs);
    persistChanges({ banks: nextAccs });
    logAction("Updated Bank Balance", `Account ID ${id}: prev $${updatedAcc?.yesterday ?? "?"} → new $${newBalance} (as of ${asOf} PHT)`);
    if (updatedAcc) pushSingleBankToSheet(updatedAcc, "write");
  };

  // Copy ALL current balances → yesterday at 6pm PHT each day
  const copyAllBalancesToYesterday = () => {
    if (!requireToken()) return;
    // asOf must only change on a manual balance edit (updateBankBalance) — the automatic
    // EOD copy only moves balance -> yesterday and must leave the existing timestamp alone.
    const nextAccs = bankAccounts.map((a) => ({
      ...a,
      yesterday: a.balance,
    }));
    setBankAccounts(nextAccs);
    persistChanges({ banks: nextAccs });
    logAction("Bank Balances — EOD Copy", `Copied current balances to yesterday column for ${nextAccs.length} accounts`);
    // Push each updated account to the sheet
    nextAccs.forEach((acc) => pushSingleBankToSheet(acc, "write"));
  };

  const deleteBankAccount = (id: string) => {
    if (!requireToken()) return;
    const nextAccs = bankAccounts.filter((a) => a.id !== id);
    setBankAccounts(nextAccs);
    persistChanges({ banks: nextAccs });
    logAction("Deleted Bank Account", `Account ID ${id} deleted`);
    // No sheet row clear on delete — use DataSync to reconcile
  };

  const addLoan = (loanData: Omit<Loan, "id">) => {
    if (!requireToken()) return;
    const newLoan: Loan = { ...loanData, id: "l-" + Date.now() };
    const nextLoans = [...loans, newLoan];
    setLoans(nextLoans);
    persistChanges({ loans: nextLoans });
    logAction("Added Loan", `${newLoan.lender} (${newLoan.entity}) - $${newLoan.principal}`);
    pushSingleLoanToSheet(newLoan, "append");
  };

  const updateLoan = (updatedLoan: Loan) => {
    if (!requireToken()) return;
    const nextLoans = loans.map((l) => (l.id === updatedLoan.id ? updatedLoan : l));
    setLoans(nextLoans);
    persistChanges({ loans: nextLoans });
    logAction("Updated Loan", `${updatedLoan.lender} (${updatedLoan.entity})`);
    pushSingleLoanToSheet(updatedLoan, "write", loans.find((l) => l.id === updatedLoan.id));
  };

  const deleteLoan = (id: string) => {
    if (!requireToken()) return;
    const gone = loans.find((l) => l.id === id);
    const nextLoans = loans.filter((l) => l.id !== id);
    setLoans(nextLoans);
    persistChanges({ loans: nextLoans });
    logAction("Deleted Loan", `Loan ID ${id} deleted`);
    // Clear (never delete) the sheet row so every other row number stays valid.
    if (gone) pushSingleLoanToSheet(gone, "delete");
  };

  const addARItem = (arData: Omit<ARItem, "id">) => {
    if (!requireToken()) return;
    const newAR: ARItem = { ...arData, id: "ar-" + Date.now() };
    const nextAR = [newAR, ...arItems];
    setArItems(nextAR);
    persistChanges({ ar: nextAR });
    logAction("Added AR Item", `${newAR.customer} (${newAR.entity}) - $${newAR.amount}`);
    // Rule #1: sheet is source of truth — write directly to AR Dashboard Data sheet
    const token = getAccessToken();
    if (token) {
      fetch("/api/ar/add-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newAR, userAccessToken: token }),
      }).then(r => r.json()).then(result => {
        if (result.ok) showToast("AR Invoice saved to Sheet ✓", "success", 2500);
        else { console.warn("[addARItem] sheet write failed:", result.error); showToast("Saved locally; sheet write failed — try Pull All later.", "error", 4000); }
      }).catch(e => { console.warn("[addARItem] sheet write error:", e?.message); });
    }
  };

  const updateARItem = (updatedAR: ARItem) => {
    if (!requireToken()) return;
    const nextAR = arItems.map((a) => (a.id === updatedAR.id ? updatedAR : a));
    setArItems(nextAR);
    persistChanges({ ar: nextAR });
    logAction("Updated AR Invoice", `${updatedAR.customer} (${updatedAR.entity})`);
    pushSingleARToSheet(updatedAR, "write");
  };

  const deleteARItem = (id: string) => {
    if (!requireToken()) return;
    const nextAR = arItems.filter((a) => a.id !== id);
    setArItems(nextAR);
    persistChanges({ ar: nextAR });
    logAction("Deleted AR Invoice", `Invoice ID ${id} deleted`);
    // No sheet row clear on delete — use DataSync to reconcile
  };

  const toggleARStage = (id: string, stage: "invoice" | "approval" | "sent" | "payment") => {
    if (!requireToken()) return;
    let updatedAR: ARItem | undefined;
    const nextAR = arItems.map((a) => {
      if (a.id === id) {
        updatedAR = { ...a, [stage]: !a[stage] };
        return updatedAR;
      }
      return a;
    });
    setArItems(nextAR);
    persistChanges({ ar: nextAR });
    logAction("Toggled AR Stage", `Item ID ${id} stage ${stage} toggled`);
    if (updatedAR) pushSingleARToSheet(updatedAR, "write");
  };

  const updateARRemarks = (id: string, remarks: string) => {
    if (!requireToken()) return;
    let updatedAR: ARItem | undefined;
    const nextAR = arItems.map((a) => {
      if (a.id === id) {
        updatedAR = { ...a, remarks };
        return updatedAR;
      }
      return a;
    });
    setArItems(nextAR);
    persistChanges({ ar: nextAR });
    logAction("Updated AR Remarks", `Item ID ${id}`);
    if (updatedAR) pushSingleARToSheet(updatedAR, "write");
  };

  const addBankStatement = (statementData: Omit<BankStatement, "id">) => {
    if (!requireToken()) return;
    const newSt: BankStatement = { ...statementData, id: "st-" + Date.now() };
    // Use functional update so rapid batch calls don't clobber each other
    setBankStatements(prev => [newSt, ...prev]);
    logAction("Added Bank Statement Record", `${newSt.bankName} (${newSt.period})`);
    pushSingleStatementToSheet(newSt, "append");
  };

  /** Batch-add multiple statements at once — avoids stale-closure overwrite when called in a loop.
   *  Writes all rows to the sheet in ONE API call to avoid rate-limit failures from rapid concurrent appends. */
  const addBankStatementsBatch = (statementsData: Array<Omit<BankStatement, "id">>) => {
    if (!requireToken()) return;
    const now = Date.now();
    const newItems: BankStatement[] = statementsData.map((d, i) => ({
      ...d,
      id: `st-${now}-${i}`,
    }));
    // Skip any new item that duplicates an existing (bankName + statementDate + entity + occurrence).
    // Computed ONCE and used for both the local state update AND the sheet write — previously the
    // sheet write used the un-deduplicated newItems, so re-running Generate Monthly kept appending
    // duplicate rows straight to the Google Sheet even though the portal UI looked clean.
    const existingKeys = new Set(bankStatements.map(s => `${s.bankName}|${s.statementDate}|${s.entity}|${s.occurrence}`));
    const unique = newItems.filter(s => !existingKeys.has(`${s.bankName}|${s.statementDate}|${s.entity}|${s.occurrence}`));
    if (unique.length === 0) {
      showToast("No new statements to add — all entries already exist.", "info", 3000);
      return;
    }
    setBankStatements(prev => [...unique, ...prev]);
    unique.forEach(st => logAction("Added Bank Statement Record", `${st.bankName} (${st.period})`));
    // Write all rows in ONE API call instead of N simultaneous calls
    const token = getAccessToken();
    if (!token) { setNeedsAuth(true); showToast("Connect Google Sheets to save statements.", "error", 5000); return; }
    const mapping = sheetMappings.find((m) => m.module === "statements");
    if (!mapping) return;
    (async () => {
      try {
        await appendStatementsBatch(unique, mapping.range, mapping.spreadsheetIdOrUrl, token);
        showToast(`${unique.length} statements saved to Google Sheets ✓`, "success", 3000);
      } catch (err) { handleSheetPushError(err, "statements"); }
    })();
  };

  // NOTE: Bank Statement Tracker auto-generation (and the Cut-Off Date repair pass for rows
  // that predate the Cut-Off Date column) runs SERVER-SIDE now, inside syncLiveDataFromSheets
  // on the server (see autoGenerateStatementEntries in server.ts), not here. A client-side
  // version raced across every open tab/page-load — each fetched its own snapshot of
  // bankStatements, didn't see another tab's just-written row yet, and appended again,
  // producing real duplicate rows in the sheet. Doing it once, server-side, right after the
  // freshest read, closes that race. Do not re-add a client-side generator for this.

  const updateBankStatement = (updatedStatement: BankStatement) => {
    if (!requireToken()) return;
    setBankStatements(bankStatements.map((s) => (s.id === updatedStatement.id ? updatedStatement : s)));
    logAction("Updated Bank Statement Record", `${updatedStatement.bankName} (${updatedStatement.period})`);
    pushSingleStatementToSheet(updatedStatement, "write");
  };

  const deleteBankStatement = (id: string) => {
    if (!requireToken()) return;
    const target = bankStatements.find((s) => s.id === id);
    setBankStatements((prev) => prev.filter((s) => s.id !== id));
    logAction("Deleted Bank Statement Record", `Statement ID ${id} deleted`);
    if (!target) return;
    // Delete it in the SHEET too (marks its row DELETED in col K). Without this the row stayed in
    // the sheet and came straight back on the next sync, for every user.
    const token = getAccessToken();
    if (!token) { setNeedsAuth(true); showToast("Connect Google Sheets — this delete wasn't saved to the sheet, so the entry will come back.", "error", 6000); return; }
    const mapping = sheetMappings.find((m) => m.module === "statements");
    if (!mapping) return;
    (async () => {
      try {
        await markStatementDeleted(target, mapping.range, mapping.spreadsheetIdOrUrl, token, userEmail);
        showToast("Deleted from Google Sheets ✓", "success", 2500);
      } catch (err) {
        showToast(`Couldn't delete this entry in the sheet — it will come back on the next sync. ${(err as any)?.message || ""}`.trim(), "error", 8000);
        handleSheetPushError(err, "statements");
      }
    })();
  };

  const toggleStatementDownload = (id: string) => {
    if (!requireToken()) return;
    let updatedSt: BankStatement | undefined;
    const nextSt = bankStatements.map((s) => {
      if (s.id === id) {
        const nextDownloaded = !s.downloaded;
        const downloadedAt = nextDownloaded
          ? new Date().toISOString() // ISO preserves full datetime across sheet round-trips
          : "";
        updatedSt = { ...s, downloaded: nextDownloaded, downloadedAt };
        return updatedSt;
      }
      return s;
    });
    setBankStatements(nextSt);
    logAction("Toggled Bank Statement Download", `Statement ID ${id}`);
    if (updatedSt) pushSingleStatementToSheet(updatedSt, "write");
  };

  const updatePayrollPivot = (newPivot: PayrollPivot) => {
    setPayrollPivot(newPivot);
    persistChanges({ payrollPivot: newPivot });
    logAction("Updated Payroll Data", "Payroll pivot table updated.");
  };

  const importSheetData = (parsedData: any) => {
    if (parsedData.ap && Array.isArray(parsedData.ap)) setApBills(parsedData.ap);
    if (parsedData.banks && Array.isArray(parsedData.banks)) setBankAccounts(parsedData.banks);
    if (parsedData.loans && Array.isArray(parsedData.loans)) setLoans(parsedData.loans);
    if (parsedData.ar && Array.isArray(parsedData.ar)) setArItems(parsedData.ar);
    if (parsedData.statements && Array.isArray(parsedData.statements)) setBankStatements(parsedData.statements);
    
    persistChanges({
      ap: parsedData.ap || apBills,
      banks: parsedData.banks || bankAccounts,
      loans: parsedData.loans || loans,
      ar: parsedData.ar || arItems,
      // statements intentionally omitted — never stored in JSON
    });
    logAction("Imported External Sheet Data", "Updated portal datasets via Google Sheets import.");
  };

  return (
    <FinanceContext.Provider
      value={{
        currentPage,
        setCurrentPage,
        activeMember,
        setActiveMember,
        userEmail,
        setUserEmail,
        isLoading,
        theme,
        toggleTheme,
        isSidebarFolded,
        toggleSidebarFold,
        googleUser,
        needsAuth,
        setNeedsAuth,
        handleGoogleSignIn,
        handleGoogleLogout,
        sheetMappings,
        updateSheetMapping,
        syncLogs,
        isSyncing,
        lastSyncedAt,
        autoSyncEnabled,
        setAutoSyncEnabled,
        syncAllFromGoogleSheets,
        syncAllToGoogleSheets,
        syncModuleFromGoogleSheet,
        syncModuleToGoogleSheet,
        autoDetectSheetTabs,
        apBills,
        bankAccounts,
        loans,
        arItems,
        bankStatements,
        statementTemplates,
        payrollWeeks,
        payrollPivot,
        auditLogs,
        headleys,
        selectedEntities,
        setSelectedEntities,
        toggleEntityFilter,
        paymentMethodFilter,
        setPaymentMethodFilter,
        availableAPEntities,
        addBill,
        addBillsBatch,
        updateBill,
        toggleBillStatus,
        markBillPartial,
        deleteBill,
        addBankAccount,
        updateBankAccount,
        updateBankBalance,
        copyAllBalancesToYesterday,
        deleteBankAccount,
        addLoan,
        updateLoan,
        deleteLoan,
        addARItem,
        updateARItem,
        deleteARItem,
        toggleARStage,
        updateARRemarks,
        addBankStatement,
        addBankStatementsBatch,
        updateBankStatement,
        toggleStatementDownload,
        deleteBankStatement,
        updatePayrollPivot,
        addCustomSheetMapping,
        deleteSheetMapping,
        localCalendarEvents,
        addCalendarEvent,
        deleteCalendarEvent,
        updateCalendarEvent,
        calendarLocalEvents,
        toggleCalendarLocalEventDone,
        googleCalEvents,
        setGoogleCalEvents,
        calSheetEvents,
        setCalSheetEvents,
        calSheetTab,
        setCalSheetTab,
        calSheetColMap,
        setCalSheetColMap,
        loadingGoogleCal,
        calSheetLoading,
        fetchGoogleCalEvents,
        loadCalSheetEvents,
        docScannerFiles,
        setDocScannerFiles,
        docScannerResults,
        setDocScannerResults,
        docScannerScanning,
        setDocScannerScanning,
        docScannerFolderName,
        setDocScannerFolderName,
        docScannerSelectedId,
        setDocScannerSelectedId,
        externalLinks,
        addExternalLink,
        updateExternalLink,
        deleteExternalLink,
        reorderExternalLinks,
        calendarAssignees,
        updateCalendarAssigneeColor,
        removeCalendarAssignee,
        addCalendarAssignee,
        calendarAssigneesReady,
        billFlags,
        getBillFlag,
        openFlagBillCount,
        flagBill,
        addBillFlagComment,
        editBillFlagComment,
        deleteBillFlagComment,
        setBillFlagStatus,
        removeBillFlag,
        setBillFlagReason,
        quickNotes,
        addQuickNote,
        updateQuickNote,
        deleteQuickNote,
        clearAllQuickNotes,
        bulkSeedWorkspace,
        reorderQuickNotes,
        setMemberItemOrder,
        gasUrls,
        updateGasUrl,
        switchUser,
        signOutUser,
        autoPushEnabled,
        setAutoPushEnabled,
        syncToast,
        clearSyncToast,
        showToast,
        tokenExpired,
        clearTokenExpired: () => { setTokenExpired(false); clearSyncToast(); },
        confirmModal,
        showConfirm,
        clearConfirmModal,
        datePickerModal,
        showDatePicker,
        clearDatePickerModal,
        importSheetData,
        logAction,
        loginLogs,
        logsSheetId,
        searchHighlightId,
        setSearchHighlightId,
        emailPrefill,
        setEmailPrefill,
        headleysPrefill,
        setHeadleysPrefill,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export const useFinance = () => {
  const context = useContext(FinanceContext);
  if (!context) {
    throw new Error("useFinance must be used within a FinanceProvider");
  }
  return context;
};
