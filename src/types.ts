export type EntityName = string; // open-ended — new entities are detected from the sheet

export type APBucket = "past-due" | "this-week" | "next-week" | "rest-of-month" | "rest-of-year" | "remaining" | "on-hold" | "paid";

export type PaymentMethod = "Autodebit" | "Manual" | "Check" | "Online" | "Cash" | "Wire" | "ACH" | "Credit Card";

export interface APBill {
  id: string;
  vendor: string;
  entity: EntityName;
  company?: string;
  amount: number;
  dueDate: string;
  paidDate?: string;
  paymentDate?: string;  // alias used by EditBillModal; mirrors paidDate
  method: PaymentMethod;
  status: "unpaid" | "paid" | "hold";
  bucket: APBucket;
  sheet?: string;
  row?: number;
  invoiceNo?: string;
  remarks?: string;
  notes?: string;
  inQBO?: boolean;
  subentity?: string;
  subcategory?: string;
  category?: string;
  description?: string;  // col E (Ruby's/MSDx only) — short label like "Rent", "CAM"
  invoiceDate?: string;
  status1?: string;
  paidVia?: string;
  paidStatus?: string;
  paymentInstructions?: string;
  confirmationNo?: string;
  onHold?: boolean;
  monthYear?: string;
  monthName?: string;
  paymentType?: "Auto-Debit" | "Manual";
  recurringType?: "Recurring" | "Non-Recurring";
  costType?: "Fixed" | "Estimate";
  driveViewUrl?: string;   // Google Drive view URL for attached bill file
  driveFileName?: string;  // Original filename of the attached bill
  partialPaid?: number;    // Accumulated amount already partially paid; remaining = originalAmount - partialPaid
  originalAmount?: number; // The original full amount before any partial payments (portal-only field)
  partialPayments?: { amount: number; date: string }[]; // Individual payment history (portal-only)
}

export interface BankAccount {
  id: string;
  entity: EntityName;
  bank: string;
  type: string;
  acct: string;
  balance: number;
  asOf: string;
  status: "Active" | "Inactive";
  trend: "up" | "down";
  yesterday?: number;
  row?: number; // 1-indexed row within fetched data range (set by parser; used for per-item sheet writes)
}

export interface Loan {
  id: string;
  entity: EntityName;
  lender: string;
  purpose: string;
  principal: number;
  outstanding: number;
  monthly: number;
  nextPay: string;
  maturity: string;
  status: "Active" | "Paid" | "Refinanced";
  row?: number; // 1-indexed row within fetched data range (set by parser; used for per-item sheet writes)
  cutOff?: string; // credit cards only: statement cut-off date, saved to the Credit Cards tab (not shown in the portal)
}

export interface ARItem {
  id: string;
  entity: EntityName;
  customer: string;
  occurrence: string;
  description: string;
  month: string;
  invoice: boolean;
  approval: boolean;
  sent: boolean;
  payment: boolean;
  dueDate: string;
  amount: number;
  remarks: string;
  row?: number; // 1-indexed row within fetched data range (set by parser; used for per-item sheet writes)
}

export interface BankStatement {
  id: string;
  period: string;
  entity: EntityName;
  bankName: string;
  occurrence: string;
  remarks: string;
  statementDate: string;
  requestDate: string;
  cutOffDate?: string;  // undefined/empty for legacy entries; set for auto-generated entries
  downloaded: boolean;
  downloadedAt: string;
  rowIndex: number;
}

export interface PayrollWeek {
  weekNum: string;
  year: number;
  label: string;
  startDate: string;
  endDate: string;
  sheetName: string;
}

export interface PayrollPivot {
  [company: string]: {
    [job: string]: {
      [subCat: string]: {
        hours: number;
        amount: number;
      };
    };
  };
}

export interface AuditLog {
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

export interface LoginLogEntry {
  id: string;
  timestamp: string;
  user: string;        // email
  device: string;      // "Windows / Chrome"
  ip: string;
  city: string;
  region: string;
  country: string;
}

export interface SheetMappingConfig {
  id: string;
  module: "ap" | "banks" | "loans" | "ar" | "statements" | "payroll" | "calendar";
  name: string;
  spreadsheetIdOrUrl: string;
  tabName: string;
  range: string;
  lastSyncedAt?: string;
  status: "connected" | "disconnected" | "error" | "syncing";
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  direction: "PULL" | "PUSH";
  module: string;
  status: "SUCCESS" | "FAILED";
  details: string;
  rowCount?: number;
}

export interface PortalCalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string;
  type: "ap" | "loan" | "ar" | "payroll" | "task" | "google";
  description?: string;
  entity?: EntityName | "ALL";
  isGoogleEvent?: boolean;
  done?: boolean;
  urgency?: string;
  assignee?: string;
}

export interface CalendarLocalEvent {
  id: string;
  createdDate?: string;
  weekLabel?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM extracted from ms timestamp
  entity: string;
  vendor: string;
  description: string;
  done: boolean;
  completedAt?: string;
  row?: number;
}

export interface DashboardNote {
  id: string;
  title: string;
  content: string;
  itemType?: "note" | "link" | "folder";
  url?: string;
  folderId?: string;
  category: "General" | "AP" | "Bank" | "Loan" | "Payroll" | string;
  entity?: string;
  vendorName?: string;
  createdAt: string;
  status?: "open" | "done";
  completedAt?: string;
  assignedMember?: string;
  memberId?: string;
  row?: number;       // 1-indexed sheet row for write-back
  weekLabel?: string; // week group label from sheet
  sortOrder?: number; // drag-to-reorder position (lower = higher in list)
}

export interface ExternalLinkItem {
  id: string;
  name: string;
  url: string;
  iconType?: "sheet" | "mail" | "calendar" | "users" | "link" | "folder" | "wrench" | "globe";
  color?: string;
  category?: "entities" | "quicklinks" | "tools" | "platforms" | "drive";
  subType?: "tool" | "portal" | "sheet";  // sub-classification within the tools tab
  description?: string;
  embedId?: string;
  sortOrder?: number;  // personal drag order within its column/tab (lower = higher); unset = original order
  group?: string;      // user-chosen heading for sheets (e.g. a company); blank = "General"
}

export interface HeadleysItem {
  id: string;
  bu: string;           // Charging BU (e.g. "TI", "4YR")
  date: string;         // Transaction date
  ref: string;          // Reference number
  st: string;           // ST column
  type: string;         // Type (I = invoice, etc.)
  description: string;
  debit: number;
  credit: number;
  amount: number;
  dueDate: string;      // Due date = billing date column
  billingDate: string;  // Same as dueDate; used for grouping
}

export type PageRoute =
  | "hub"
  | "ap"
  | "banks"
  | "loans"
  | "ar"
  | "statements"
  | "payroll"
  | "calendar"
  | "rubys"
  | "ti"
  | "msdx"
  | "curcumin"
  | "fouryr"
  | "ziglar"
  | "workspace-tools"
  | "workspace-platforms"
  | "workspace-drive"
  | "workspace-automations"
  | "member-workspace"
  | "datasync"
  | "notes"
  | "headleys"
  | "fouryr-payroll"
  | "logs"
  | "service-limits"
  | "help"
  | "receipt-renamer"
  | "bank-statement"
  | "pdf-table-extractor"
  | "email-scanner"
  | "doc-scanner"
  | "ap-calendar"
  | "cc-expenses"
  | "workflows"
  | "workspace-report-tracker";

/** A flag raised on ONE payable bill, with its comment thread. Portal-only (Bill Flags / Bill Comments tabs). */
export interface BillFlagComment {
  id: string;
  flagId: string;
  author: string;
  at: string;   // ISO timestamp
  text: string;
  editedAt?: string; // set when the comment was edited
}
export interface BillFlag {
  id: string;
  billKey: string;   // see utils/billFlags.ts
  entity: string;
  vendor: string;
  invoiceNo: string;
  amount: number;
  dueDate: string;
  reason: string;
  status: "open" | "resolved" | "removed"; // removed = flagged by mistake, hidden everywhere
  flaggedBy: string;
  flaggedAt: string; // ISO timestamp
  resolvedBy?: string;
  resolvedAt?: string;
  comments: BillFlagComment[];
}
