import React, { useState, useMemo, useEffect } from "react";
import { useFinance } from "../../context/FinanceContext";
import { PageHeader } from "../PageHeader";
import { APBill, BillFlag, EntityName } from "../../types";
import { normalizeEntityName } from "../../services/googleSheetsService";
import { ENTITY_PARENT, entityMatchesFilter, getEntityHex } from "../../utils/entityColors";
import { formatCurrency, billRemaining } from "../../utils/formatters";
import { Search, ChevronDown, ChevronRight, PauseCircle, Eye, AlertTriangle, X, Pencil, Trash2, Download, Flag } from "lucide-react";
import { Tooltip } from "../Tooltip";
import { exportAPBillsCSV } from "../../utils/exportUtils";
import { AddBillModal } from "../modals/AddBillModal";
import { EditBillModal } from "../modals/EditBillModal";
import { BillDetailsModal } from "../modals/BillDetailsModal";
import { BillCopyViewerModal } from "../modals/BillCopyViewerModal";

export const APPage: React.FC<{ filterEntityOverride?: EntityName }> = ({ filterEntityOverride }) => {
  const {
    apBills,
    selectedEntities,
    paymentMethodFilter,
    theme,
    showToast,
    updateBill,
    deleteBill,
    searchHighlightId,
    setSearchHighlightId,
    emailPrefill,
    setEmailPrefill,
    billFlags,
    getBillFlag,
  } = useFinance() as any;

  // Deep-link: open bill modal for the item from global search
  useEffect(() => {
    if (!searchHighlightId) return;
    const bill = apBills.find(b => b.id === searchHighlightId);
    if (!bill) return;
    const timer = setTimeout(() => {
      setEditingBill(bill);
      setSearchHighlightId(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchHighlightId, apBills]);

  // Email Scanner prefill: auto-open AddBillModal with pre-filled data
  const [emailBillPrefill, setEmailBillPrefill] = useState<any>(null);
  useEffect(() => {
    if (!emailPrefill || emailPrefill.type !== "bill") return;
    setEmailBillPrefill(emailPrefill.data);
    setIsAddModalOpen(true);
    setEmailPrefill(null);
  }, [emailPrefill]);

  const isLight = theme === "light";

  const [viewingCopy, setViewingCopy] = useState<{ url: string; fileName?: string; vendor?: string; accentColor?: string; bill?: { entity?: string; vendor?: string; invoiceNo?: string; dueDate?: string } } | null>(null);
  const [activeTab, setActiveTab] = useState<"due" | "paid" | "summary" | "aging">("due");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [companyFilter, setCompanyFilter] = useState("ALL");
  const [vendorFilter, setVendorFilter] = useState("ALL");
  const [monthFilter, setMonthFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "Auto" | "Manual">("ALL");
  const [qboFilter, setQboFilter] = useState<"ALL" | "In QBO" | "Not in QBO">("ALL");

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<APBill | null>(null);
  // Store IDs at click time (preserves bucket filter); derive from live apBills (handles deletes)
  const [viewingVendorBillIds, setViewingVendorBillIds] = useState<string[]>([]);
  const [duplicatesModalOpen, setDuplicatesModalOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const viewingVendorBills = apBills.filter((b) => viewingVendorBillIds.includes(b.id));

  // Flagged bills (one flag per bill; anyone can flag/resolve). The list shows OPEN flags only.
  const [flaggedOpen, setFlaggedOpen] = useState(false);
  const flaggedBills = useMemo(
    () => (apBills as APBill[])
      .map((b) => ({ b, f: getBillFlag(b) as BillFlag | undefined }))
      .filter((x) => x.f && x.f.status === "open"),
    [apBills, billFlags]
  );

  // Collapsed state for sub-entity banners
  const [collapsedSections, setCollapsedSections] = useState<{ [key: string]: boolean }>({});
  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Duplicate detection: same vendor + same invoiceNo + same amount + same dueDate
  // All four must match — this is the only definition of a true duplicate entry.
  const duplicateGroups = useMemo((): APBill[][] => {
    const groups: APBill[][] = [];
    const byKey: Record<string, APBill[]> = {};
    apBills.forEach((b) => {
      const vendor = (b.vendor || "").trim();
      const inv = (b.invoiceNo || "").trim();
      const dueDate = (b.dueDate || "").trim();
      if (!vendor || !inv || !dueDate) return;
      const k = `${vendor}|||${inv}|||${b.amount}|||${dueDate}`;
      if (!byKey[k]) byKey[k] = [];
      byKey[k].push(b);
    });
    Object.values(byKey).forEach((group) => {
      if (group.length > 1) groups.push(group);
    });
    return groups;
  }, [apBills]);

  // Toast once on load if duplicates found
  useEffect(() => {
    if (duplicateGroups.length > 0) {
      showToast(
        `⚠️ ${duplicateGroups.length} duplicate bill group${duplicateGroups.length > 1 ? "s" : ""} detected`,
        "error",
        6000
      );
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // only on mount

  const ENTITY_CONFIG_FALLBACK = {
    bg: "bg-[#546e7a]",
    light: isLight ? "bg-slate-50/80" : "bg-slate-700/10",
    textClass: "text-[#546e7a]",
    badgeClass: "bg-[#546e7a]/20 text-[#546e7a]",
    fillClass: isLight ? "bg-slate-50/90 border-slate-200/80 hover:bg-slate-100/90" : "bg-slate-900/25 border-slate-700/40 hover:bg-slate-700/40"
  };
  // Entity config (used for individual bill row styling)
  const ENTITY_CONFIG_MAP: Record<string, { bg: string; light: string; textClass: string; badgeClass: string; fillClass: string }> = {
    "Ruby's": {
      bg: "bg-[#d81b60]",
      light: isLight ? "bg-pink-50/80" : "bg-[#d81b60]/10",
      textClass: "text-[#e91e63]",
      badgeClass: "bg-[#d81b60]/20 text-[#e91e63]",
      fillClass: isLight ? "bg-pink-50/90 border-pink-200/80 hover:bg-pink-100/90" : "bg-pink-950/25 border-pink-900/40 hover:bg-pink-900/40"
    },
    TI: {
      bg: "bg-[#1a73e8]",
      light: isLight ? "bg-blue-50/80" : "bg-[#1a73e8]/10",
      textClass: "text-[#1a73e8]",
      badgeClass: "bg-[#1a73e8]/20 text-[#1a73e8]",
      fillClass: isLight ? "bg-blue-50/90 border-blue-200/80 hover:bg-blue-100/90" : "bg-blue-950/25 border-blue-900/40 hover:bg-blue-900/40"
    },
    MSDx: {
      bg: "bg-[#00897b]",
      light: isLight ? "bg-teal-50/80" : "bg-[#00897b]/10",
      textClass: "text-[#00897b]",
      badgeClass: "bg-[#00897b]/20 text-[#00897b]",
      fillClass: isLight ? "bg-teal-50/90 border-teal-200/80 hover:bg-teal-100/90" : "bg-teal-950/25 border-teal-900/40 hover:bg-teal-900/40"
    },
    CurcuminPro: {
      bg: "bg-[#6d4c41]",
      light: isLight ? "bg-amber-50/80" : "bg-[#6d4c41]/10",
      textClass: "text-[#6d4c41]",
      badgeClass: "bg-[#6d4c41]/20 text-[#6d4c41]",
      fillClass: isLight ? "bg-amber-50/90 border-amber-200/80 hover:bg-amber-100/90" : "bg-amber-950/25 border-amber-900/40 hover:bg-amber-900/40"
    },
    Ziglar: {
      bg: "bg-[#059669]",
      light: isLight ? "bg-emerald-50/80" : "bg-[#059669]/10",
      textClass: "text-[#059669]",
      badgeClass: "bg-[#059669]/20 text-[#059669]",
      fillClass: isLight ? "bg-emerald-50/90 border-emerald-200/80 hover:bg-emerald-100/90" : "bg-emerald-950/25 border-emerald-900/40 hover:bg-emerald-900/40"
    },
    "4YR": {
      bg: "bg-[#1565c0]",
      light: isLight ? "bg-blue-50/80" : "bg-[#1565c0]/10",
      textClass: "text-[#64b5f6]",
      badgeClass: "bg-[#1565c0]/20 text-[#64b5f6]",
      fillClass: isLight ? "bg-blue-50/90 border-blue-300/80 hover:bg-blue-100/90" : "bg-blue-950/25 border-blue-900/40 hover:bg-blue-900/40"
    },
    "4G": {
      bg: "bg-[#1a73e8]",
      light: isLight ? "bg-blue-50/80" : "bg-[#1a73e8]/10",
      textClass: "text-[#1a73e8]",
      badgeClass: "bg-[#1a73e8]/20 text-[#1a73e8]",
      fillClass: isLight ? "bg-blue-50/90 border-blue-200/80 hover:bg-blue-100/90" : "bg-blue-950/25 border-blue-900/40 hover:bg-blue-900/40"
    },
    "E1": {
      bg: "bg-[#0288d1]",
      light: isLight ? "bg-sky-50/80" : "bg-[#0288d1]/10",
      textClass: "text-[#29b6f6]",
      badgeClass: "bg-[#0288d1]/20 text-[#29b6f6]",
      fillClass: isLight ? "bg-sky-50/90 border-sky-200/80 hover:bg-sky-100/90" : "bg-sky-950/25 border-sky-900/40 hover:bg-sky-900/40"
    }
  };
  const ENTITY_CONFIG = new Proxy(ENTITY_CONFIG_MAP, {
    get: (target, key: string) => target[key] ?? ENTITY_CONFIG_FALLBACK
  });

  // Sub-entity banner configs
  const SUBENTITY_BANNER_CONFIGS: Record<string, { label: string; bg: string }> = {
    "rubys":    { label: "Ruby's Bills",         bg: "bg-[#d81b60] text-white" },
    "4g":       { label: "4G",                   bg: "bg-[#1a73e8] text-white" },
    "4yr":      { label: "4YR",                  bg: "bg-[#1565c0] text-white" },
    "corner":   { label: "Corner Property Group", bg: "bg-[#1976d2] text-white" },
    "e1":       { label: "E1",                   bg: "bg-[#0288d1] text-white" },
    "ti":       { label: "TI",                   bg: "bg-[#1a73e8] text-white" },
    "ti-bills": { label: "TI Bills",             bg: "bg-[#3949ab] text-white" },
    "msdx":     { label: "MSDx Bills",           bg: "bg-[#00897b] text-white" },
    "curcumin": { label: "CurcuminPro",          bg: "bg-[#6d4c41] text-white" },
    "ziglar":   { label: "Ziglar",               bg: "bg-[#059669] text-white" },
  };

  const SUBENTITY_ORDER = ["rubys", "4g", "4yr", "corner", "e1", "ti", "ti-bills", "msdx", "curcumin", "ziglar"];

  // Resolve sub-entity key for a bill
  const getSubEntityKey = (b: APBill): string => {
    const normE = normalizeEntityName(b.entity);
    if (normE === "Ruby's") return "rubys";
    if (normE === "MSDx") return "msdx";
    if (normE === "CurcuminPro") return "curcumin";
    if (normE === "Ziglar") return "ziglar";
    // Direct sub-entity entities (entity field already set to the sub-entity name)
    if (normE === "4G")  return "4g";
    if (normE === "4YR") return "4yr";
    if (normE === "E1")  return "e1";
    if (normE === "TI") {
      const comp = (b.company || "").trim();
      const cl = comp.toLowerCase();
      if (cl === "4g") return "4g";
      if (cl === "4yr" || cl === "4 yr") return "4yr";
      if (cl.includes("corner")) return "corner";
      if (cl === "e1" || cl === "e-1") return "e1";
      if (!comp || cl === "ti") return "ti";
      // Any other TI sub-company (e.g. "TI - 7796", "Co-Alliance") gets its own banner
      return `ti-sub:${comp}`;
    }
    // Unknown entity: use a slug of the entity name
    return normE.toLowerCase().replace(/[^a-z0-9]/g, "");
  };

  // Dynamic TI sub-companies (e.g. "TI - 7796") not in the hardcoded order
  const dynamicSubKeys = useMemo(() => {
    const keys = new Set<string>();
    apBills.forEach((b) => {
      const k = getSubEntityKey(b);
      if (!SUBENTITY_ORDER.includes(k)) keys.add(k);
    });
    return Array.from(keys).sort();
  }, [apBills]);

  // Unique vendors for dropdown
  const uniqueVendors = useMemo(() => {
    const setV = new Set<string>();
    apBills.forEach((b) => {
      if (b.vendor && b.vendor.trim()) setV.add(b.vendor.trim());
    });
    return Array.from(setV).sort((a, b) => a.localeCompare(b));
  }, [apBills]);

  const effectiveSelectedEntities = filterEntityOverride
    ? new Set([filterEntityOverride])
    : selectedEntities;

  const singleActiveEntity = effectiveSelectedEntities.has("ALL") || effectiveSelectedEntities.size !== 1
    ? null
    : Array.from(effectiveSelectedEntities)[0];
  const activeEntityName = filterEntityOverride || singleActiveEntity;
  const pageTitle = activeEntityName ? `${activeEntityName} — Accounts Payables` : "Accounts Payables";
  const headerBg = activeEntityName === "Ruby's" ? "bg-[#d81b60]"
    : activeEntityName === "MSDx" ? "bg-[#00897b]"
    : activeEntityName === "CurcuminPro" ? "bg-[#6d4c41]"
    : activeEntityName === "Ziglar" ? "bg-[#059669]"
    : "bg-[#1a73e8]";

  // Filtered bills
  const filteredBills = useMemo(() => {
    return apBills.filter((b) => {
      // Entity filter — 4G/4YR/E1 are sub-entities of TI so they match the TI filter too
      if (filterEntityOverride) {
        const normE = normalizeEntityName(b.entity);
        if (normE !== filterEntityOverride && ENTITY_PARENT[normE] !== filterEntityOverride) return false;
      } else if (selectedEntities && !selectedEntities.has("ALL")) {
        const normE = normalizeEntityName(b.entity);
        if (!entityMatchesFilter(normE, selectedEntities as Set<string>)) return false;
      }

      // Company / sub-entity filter
      if (companyFilter !== "ALL") {
        if (getSubEntityKey(b) !== companyFilter) return false;
      }

      // Vendor filter
      if (vendorFilter !== "ALL" && b.vendor.trim() !== vendorFilter) return false;

      // Month filter
      if (monthFilter !== "ALL" && b.dueDate) {
        const d = new Date(b.dueDate + "T00:00:00");
        if (!isNaN(d.getTime()) && String(d.getMonth() + 1) !== monthFilter) return false;
      }

      // Year filter
      if (yearFilter !== "ALL" && b.dueDate) {
        const d = new Date(b.dueDate + "T00:00:00");
        if (!isNaN(d.getTime()) && String(d.getFullYear()) !== yearFilter) return false;
      }

      // Type filter — uses paymentType from metadata (Auto-Debit / Manual)
      if (typeFilter === "Auto" && b.paymentType !== "Auto-Debit") return false;
      if (typeFilter === "Manual" && b.paymentType === "Auto-Debit") return false;

      // QBO filter
      if (qboFilter === "In QBO" && !b.inQBO) return false;
      if (qboFilter === "Not in QBO" && b.inQBO) return false;

      // Global payment method filter
      if (paymentMethodFilter !== "All" && b.method !== paymentMethodFilter) return false;

      // Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        if (
          !b.vendor.toLowerCase().includes(q) &&
          !(b.invoiceNo && b.invoiceNo.toLowerCase().includes(q)) &&
          !(b.dueDate && b.dueDate.toLowerCase().includes(q)) &&
          !b.amount.toString().includes(q) &&
          !(b.remarks && b.remarks.toLowerCase().includes(q))
        ) return false;
      }

      return true;
    });
  }, [apBills, selectedEntities, filterEntityOverride, companyFilter, vendorFilter, monthFilter, yearFilter, typeFilter, qboFilter, paymentMethodFilter, searchTerm]);

  const unpaidBills = filteredBills.filter((b) => b.status !== "paid" && b.status !== "hold" && b.bucket !== "on-hold");
  const onHoldBills = filteredBills.filter((b) => b.status === "hold" || b.bucket === "on-hold");
  const paidBills = filteredBills.filter((b) => b.status === "paid");

  // Remaining balance for unpaid/on-hold bills — single shared implementation (src/utils/formatters.ts)
  // so AP page, both calendars, and bill modals can never drift out of sync again.
  const effectiveAmt = billRemaining;

  const pastDueBills     = unpaidBills.filter((b) => b.bucket === "past-due");
  const thisWeekBills    = unpaidBills.filter((b) => b.bucket === "this-week");
  const nextWeekBills    = unpaidBills.filter((b) => b.bucket === "next-week");
  const restOfMonthBills = unpaidBills.filter((b) => b.bucket === "rest-of-month");
  const restOfYearBills  = unpaidBills.filter((b) => b.bucket === "rest-of-year" || b.bucket === "remaining");

  const ENTITY_ORDER: EntityName[] = ["Ruby's", "TI", "MSDx", "CurcuminPro", "Ziglar"];

  // Format date as "Jul 23, 2026"
  const formatDateStr = (dateStr?: string) => {
    if (!dateStr) return "-";
    const d = new Date(dateStr + "T00:00:00");
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  // Render sub-entity-grouped vendor table (GAS table format: VENDOR | DUE | BILLS | AMOUNT)
  const renderBucketSubentityTable = (bills: APBill[], bucketId: string) => {
    const isPaidTab = bucketId === "paid-tab";
    const groupsMap: Record<string, APBill[]> = {};
    bills.forEach((b) => {
      const k = getSubEntityKey(b);
      if (!groupsMap[k]) groupsMap[k] = [];
      groupsMap[k].push(b);
    });

    const staticKeys = SUBENTITY_ORDER.filter((k) => groupsMap[k] && groupsMap[k].length > 0);
    const dynamicKeys = Object.keys(groupsMap)
      .filter((k) => !SUBENTITY_ORDER.includes(k) && groupsMap[k]?.length > 0)
      .sort();
    const activeKeys = [...staticKeys, ...dynamicKeys];

    if (activeKeys.length === 0) {
      return (
        <div className={`py-6 text-center text-xs ${isLight ? "text-slate-400" : "text-[#555]"}`}>
          No bills in this period
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {activeKeys.map((subKey) => {
          const subBills = groupsMap[subKey];
          const subTotal = subBills.reduce((s, b) => s + effectiveAmt(b), 0);
          const bannerCfg = SUBENTITY_BANNER_CONFIGS[subKey] || {
            label: subBills[0]?.company || subKey.replace(/^ti-sub:/, ""),
            bg: "bg-[#1565c0] text-white"
          };
          const subSecKey = `${bucketId}-${subKey}`;
          // rest-of-year and paid-tab sub-entities default collapsed; others default open
          const isSubCollapsed = (bucketId === "rest-of-year" || bucketId === "paid-tab")
            ? collapsedSections[subSecKey] !== false
            : !!collapsedSections[subSecKey];

          // Group by vendor
          const vendorMap: Record<string, APBill[]> = {};
          subBills.forEach((b) => {
            const vName = b.vendor || "Unknown Vendor";
            if (!vendorMap[vName]) vendorMap[vName] = [];
            vendorMap[vName].push(b);
          });

          // Sort vendors — matches GAS vendorRowsHTML logic:
          //   Paid tab:    latest paid/due date DESC (most recently paid first)
          //   Past-due:   newest due date DESC (the date shown in the row; least overdue first)
          //   This Week / Next Week / Rest of Month: the shown due date ASC (oldest to newest)
          //   Other unpaid: earliest due date ASC (most urgent / soonest-due first)
          const isPastDue = bucketId === "past-due";
          const vendorNames = Object.keys(vendorMap).sort((a, bk) => {
            if (isPaidTab) {
              const latestA = vendorMap[a].reduce((mx, b) => { const d = b.paidDate || b.dueDate || ""; return d > mx ? d : mx; }, "");
              const latestB = vendorMap[bk].reduce((mx, b) => { const d = b.paidDate || b.dueDate || ""; return d > mx ? d : mx; }, "");
              return latestB.localeCompare(latestA); // DESC
            }
            if (isPastDue || bucketId === "this-week" || bucketId === "next-week" || bucketId === "rest-of-month") {
              // Sort by the SAME date the row shows (the vendor's newest due date) so the Due column reads in order
              // (it used to sort by the earliest date but display the latest).
              //   Past Due: newest on top (least overdue first). This Week / Next Week / Rest of Month: oldest to newest.
              const newestA = vendorMap[a].reduce((mx, b) => { const d = b.dueDate || ""; return d > mx ? d : mx; }, "");
              const newestB = vendorMap[bk].reduce((mx, b) => { const d = b.dueDate || ""; return d > mx ? d : mx; }, "");
              return isPastDue ? newestB.localeCompare(newestA) : newestA.localeCompare(newestB);
            }
            const earliestA = vendorMap[a].reduce((mn, b) => { const d = b.dueDate || ""; return (d && d < mn) ? d : mn; }, "9999-99-99");
            const earliestB = vendorMap[bk].reduce((mn, b) => { const d = b.dueDate || ""; return (d && d < mn) ? d : mn; }, "9999-99-99");
            return earliestA.localeCompare(earliestB); // ASC — most urgent first
          });

          return (
            <div key={subKey} className={`rounded-md overflow-hidden border ${isLight ? "border-slate-200 bg-white" : "border-[#1a2235] bg-[#141414]"}`}>
              {/* Sub-entity banner */}
              <div
                onClick={() => toggleSection(subSecKey)}
                className={`${bannerCfg.bg} px-2.5 py-1.5 flex items-center justify-between text-xs font-bold cursor-pointer select-none hover:opacity-90 transition-opacity`}
              >
                <span className="flex items-center gap-1.5">
                  {isSubCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {bannerCfg.label}
                  <span className="text-[10px] font-normal opacity-85">({subBills.length} bill{subBills.length !== 1 ? "s" : ""})</span>
                </span>
                <span className="font-extrabold">{formatCurrency(subTotal)}</span>
              </div>

              {!isSubCollapsed && (
                <>
                  {/* Column headers */}
                  <div className={`grid grid-cols-12 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border-b ${
                    isLight ? "bg-slate-50 border-slate-200 text-slate-500" : "bg-[#1c1c1c] border-[#1a2235] text-gray-400"
                  }`}>
                    <div className="col-span-7 sm:col-span-5">VENDOR</div>
                    <div className="hidden sm:block sm:col-span-3 text-center whitespace-nowrap">{isPaidTab ? "PAID DATE" : "DUE"}</div>
                    <div className="col-span-2 sm:col-span-2 text-center whitespace-nowrap">BILLS</div>
                    <div className="col-span-3 sm:col-span-2 text-right whitespace-nowrap">AMOUNT</div>
                  </div>

                  {/* Vendor rows */}
                  <div className={`divide-y ${isLight ? "divide-slate-100" : "divide-[#222]"}`}>
                    {vendorNames.map((vName) => {
                      // GAS bill sort: payment date DESC → due date DESC
                      // (payment date takes priority; falls through to due date when unpaid)
                      const vBills = [...vendorMap[vName]].sort((a, b) => {
                        const pA = a.paidDate || "", pB = b.paidDate || "";
                        if (pA && pB) return pB.localeCompare(pA);
                        if (pA) return -1;
                        if (pB) return 1;
                        const dA = a.dueDate || "", dB = b.dueDate || "";
                        return dB.localeCompare(dA); // due date DESC
                      });
                      const vTotal = vBills.reduce((s, b) => s + effectiveAmt(b), 0);

                      // Most recent due/paid date for this vendor
                      const pickDate = (bill: APBill) => (isPaidTab ? bill.paidDate || bill.dueDate : bill.dueDate) || "";
                      const latestDate = vBills.reduce((mx, bill) => { const d = pickDate(bill); return d > mx ? d : mx; }, "");

                      const vEntity = normalizeEntityName(vBills[0]?.entity);
                      const vCfg = ENTITY_CONFIG[vEntity] || ENTITY_CONFIG["TI"];

                      return (
                        <div key={vName}>
                          {/* Vendor summary row — clicking always opens vendor modal */}
                          <div
                            onClick={() => setViewingVendorBillIds(vBills.map((b) => b.id))}
                            className={`grid grid-cols-12 items-center px-2.5 py-1.5 text-[11px] cursor-pointer select-none transition-colors ${
                              isLight ? "hover:bg-slate-50 text-slate-800" : "hover:bg-white/5 text-white"
                            }`}
                          >
                            {/* Vendor name */}
                            <div className="col-span-7 sm:col-span-5 flex items-center gap-1 min-w-0">
                              <Eye className={`w-3 h-3 shrink-0 ${isLight ? "text-slate-300" : "text-gray-600"}`} />
                              <span className="truncate font-semibold">{vName}</span>
                              {(() => {
                                const n = vBills.filter((b) => getBillFlag(b)?.status === "open").length;
                                return n > 0 ? (
                                  <span title={`${n} flagged bill${n > 1 ? "s" : ""}`} className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                                    <Flag className="w-2.5 h-2.5" />{n}
                                  </span>
                                ) : null;
                              })()}
                            </div>
                            {/* Due date — hidden on mobile */}
                            <div className={`hidden sm:block sm:col-span-3 text-center text-[11px] ${isLight ? "text-slate-500" : "text-gray-400"}`}>
                              {formatDateStr(latestDate)}
                            </div>
                            {/* Bill count */}
                            <div className="col-span-2 sm:col-span-2 text-center">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${isLight ? "bg-slate-100 text-slate-600" : "bg-white/10 text-gray-300"}`}>
                                {vBills.length}
                              </span>
                            </div>
                            {/* Amount — orange for on-hold, otherwise entity color */}
                            <div className={`col-span-3 sm:col-span-2 text-right font-bold whitespace-nowrap ${bucketId === "on-hold-sec" ? "text-orange-500" : vCfg.textClass}`}>
                              {formatCurrency(vTotal)}
                            </div>
                          </div>

                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const bucketsConfig = [
    { key: "past-due",      label: "Past Due",       bg: "bg-[#dc2626]", bills: pastDueBills },
    { key: "this-week",     label: "This Week",      bg: "bg-[#1a73e8]", bills: thisWeekBills },
    { key: "next-week",     label: "Next Week",      bg: "bg-[#00897b]", bills: nextWeekBills },
    { key: "rest-of-month", label: "Rest of Month",  bg: "bg-[#7c3aed]", bills: restOfMonthBills },
  ];

  return (
    <div className={`flex-1 flex flex-col h-full overflow-hidden ${isLight ? "bg-slate-100 text-slate-800" : "bg-[#070b12] text-[#e8e8e8]"}`}>
      <PageHeader
        title={pageTitle}
        bgClass={headerBg}
        moduleId="ap"
        showEntityPills={!filterEntityOverride}
        showPayToggle={false}
        tabs={[
          { id: "due", label: "Due Bills" },
          { id: "paid", label: "Paid Bills" },
          { id: "summary", label: "Summary KPI" },
          { id: "aging", label: "Aging Report" }
        ]}
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab as any)}
        extraButtons={
          <button
            onClick={() => exportAPBillsCSV(filteredBills, pageTitle)}
            className="btn-3d btn-3d-ghost font-semibold"
            title="Export filtered bills to CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>
        }
        onAddClick={() => setIsAddModalOpen(true)}
        sheetUrl={
          "https://docs.google.com/spreadsheets/d/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs/edit#gid=" +
          (
            (filterEntityOverride ?? (selectedEntities.has("MSDx") ? "MSDx" : selectedEntities.has("Ruby's") ? "Ruby's" : null)) === "MSDx"
              ? "626198915"
              : (filterEntityOverride ?? (selectedEntities.has("Ruby's") ? "Ruby's" : null)) === "Ruby's"
                ? "1244424272"
                : "1881273371"
          )
        }
      />

      {/* Filter Bar */}
      <div className={`px-3 py-2 ${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border-b shrink-0`}>
        {/* Row 1 — always visible: Search + Company + Vendor + More toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-[140px] max-w-[260px]">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? "text-slate-400" : "text-[#666]"}`} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search vendor, invoice #…"
              className={`w-full ${isLight ? "bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400" : "bg-[#0d111a] border-[#1a2235] text-white placeholder-[#666]"} border rounded-md pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
            />
          </div>

          {/* Company / Sub-entity */}
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
          >
            <option value="ALL">All Companies</option>
            <option value="rubys">Ruby's</option>
            <option value="4g">4G</option>
            <option value="4yr">4YR</option>
            <option value="corner">Corner Property</option>
            <option value="e1">E1</option>
            <option value="ti">TI</option>
            <option value="ti-bills">TI Bills</option>
            {dynamicSubKeys.map((k) => (
              <option key={k} value={k}>{k.replace(/^ti-sub:/, "")}</option>
            ))}
            <option value="msdx">MSDx</option>
            <option value="curcumin">CurcuminPro</option>
            <option value="ziglar">Ziglar</option>
          </select>

          {/* Vendor */}
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8] max-w-[160px]`}
          >
            <option value="ALL">All Vendors</option>
            {uniqueVendors.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          {/* More Filters toggle — only shows on small screens */}
          <button
            onClick={() => setShowMoreFilters(f => !f)}
            className={`sm:hidden flex items-center gap-1 px-2.5 py-2 rounded-md border text-xs font-medium transition-colors ${
              showMoreFilters || monthFilter !== "ALL" || yearFilter !== "ALL" || typeFilter !== "ALL" || qboFilter !== "ALL"
                ? isLight ? "bg-blue-50 border-blue-300 text-blue-700" : "bg-blue-500/15 border-blue-500/30 text-blue-400"
                : isLight ? "bg-slate-50 border-slate-300 text-slate-600" : "bg-[#0d111a] border-[#1a2235] text-[#666]"
            }`}
          >
            Filters {showMoreFilters ? "▲" : "▼"}
            {(monthFilter !== "ALL" || yearFilter !== "ALL" || typeFilter !== "ALL" || qboFilter !== "ALL") && (
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 ml-0.5" />
            )}
          </button>

          {/* Secondary filters — always on sm+, hidden by default on mobile */}
          <div className={`hidden sm:flex flex-wrap items-center gap-2`}>
            <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Months</option>
              {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, i) => <option key={i} value={String(i + 1)}>{m}</option>)}
            </select>
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Years</option>
              <option value="2024">2024</option><option value="2025">2025</option><option value="2026">2026</option><option value="2027">2027</option>
            </select>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Types</option><option value="Auto">Auto-Debit</option><option value="Manual">Manual</option>
            </select>
            <select value={qboFilter} onChange={(e) => setQboFilter(e.target.value as any)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All QBO</option><option value="In QBO">In QBO</option><option value="Not in QBO">Not in QBO</option>
            </select>
          </div>
        </div>

        {/* Row 2 — expanded filters on mobile only */}
        {showMoreFilters && (
          <div className="flex flex-wrap items-center gap-2 mt-2 sm:hidden">
            <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Months</option>
              {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m, i) => <option key={i} value={String(i + 1)}>{m}</option>)}
            </select>
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Years</option>
              <option value="2024">2024</option><option value="2025">2025</option><option value="2026">2026</option><option value="2027">2027</option>
            </select>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All Types</option><option value="Auto">Auto-Debit</option><option value="Manual">Manual</option>
            </select>
            <select value={qboFilter} onChange={(e) => setQboFilter(e.target.value as any)} className={`${isLight ? "bg-slate-50 border-slate-300 text-slate-800" : "bg-[#0d111a] border-[#1a2235] text-white"} border rounded-md px-2.5 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}>
              <option value="ALL">All QBO</option><option value="In QBO">In QBO</option><option value="Not in QBO">Not in QBO</option>
            </select>
          </div>
        )}

        {/* Flagged + Duplicates buttons: one spaced row under the filters */}
        <div className="flex flex-wrap items-center gap-2 mt-2.5">
        {/* Flagged bills button */}
        <button
          onClick={() => setFlaggedOpen((v) => !v)}
          title="Bills someone flagged for attention"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors text-xs font-semibold ${
            flaggedOpen
              ? "bg-rose-600 border-rose-600 text-white"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 hover:bg-rose-500/20"
          }`}
        >
          <Flag className="w-3.5 h-3.5" />
          Flagged
          <span className={`px-1.5 rounded-full text-[10px] font-bold ${flaggedOpen ? "bg-white text-rose-600" : "bg-rose-600 text-white"}`}>{flaggedBills.length}</span>
        </button>

        {/* Duplicates alert button */}
        {duplicateGroups.length > 0 && (
          <button
            onClick={() => setDuplicatesModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 hover:bg-red-500/20 transition-colors text-xs font-semibold"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {duplicateGroups.length} Duplicate{duplicateGroups.length > 1 ? "s" : ""}
          </button>
        )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">

        {/* FLAGGED BILLS LIST — one line per flagged invoice; click opens that bill */}
        {flaggedOpen && (
          <div className={`rounded-xl border overflow-hidden ${isLight ? "bg-white border-rose-200" : "bg-[#0d111a] border-rose-900/40"}`}>
            <div className="px-3 py-2 flex items-center justify-between bg-rose-600 text-white text-xs font-bold">
              <span className="flex items-center gap-1.5"><Flag className="w-3.5 h-3.5" /> Flagged bills ({flaggedBills.length})</span>
              <button onClick={() => setFlaggedOpen(false)} className="p-0.5 rounded hover:bg-white/20" aria-label="Close flagged list"><X className="w-3.5 h-3.5" /></button>
            </div>
            {flaggedBills.length === 0 ? (
              <p className={`px-3 py-4 text-xs ${isLight ? "text-slate-500" : "text-[#777]"}`}>No open flags. Flag a bill from its detail window.</p>
            ) : (
              <div className={`divide-y ${isLight ? "divide-slate-100" : "divide-[#1a2235]"}`}>
                {flaggedBills.map(({ b, f }) => {
                  const last = f!.comments[f!.comments.length - 1];
                  return (
                    <button
                      key={b.id}
                      onClick={() => setViewingVendorBillIds([b.id])}
                      className={`w-full text-left px-3 py-2 text-[12px] flex flex-col gap-0.5 ${isLight ? "hover:bg-rose-50/60" : "hover:bg-white/5"}`}
                    >
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold">{b.vendor}</span>
                        {b.invoiceNo && <span className={`text-[10px] font-mono px-1.5 rounded ${isLight ? "bg-slate-100 text-slate-500" : "bg-white/10 text-gray-300"}`}>#{b.invoiceNo}</span>}
                        <span className="text-[10px] font-bold px-1.5 rounded bg-rose-100 text-rose-700 max-w-[200px] truncate">{f!.reason}</span>
                        <span className="ml-auto font-bold">{formatCurrency(billRemaining(b))}</span>
                        <span className={`text-[10px] ${isLight ? "text-slate-400" : "text-[#777]"}`}>Due {formatDateStr(b.dueDate)}</span>
                      </span>
                      <span className={`text-[11px] truncate ${isLight ? "text-slate-500" : "text-[#888]"}`}>
                        {last ? <><span className="font-semibold">{last.author}:</span> {last.text}</> : <>Flagged by {f!.flaggedBy}</>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DUE TAB */}
        {activeTab === "due" && (
          <>
            {/* Top KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-3 sm:p-4 flex flex-col justify-between border-l-4 border-l-blue-500 shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider">OUTSTANDING</div>
                <div className="text-xl sm:text-3xl font-extrabold text-blue-600 dark:text-blue-400 mt-1 whitespace-nowrap">{unpaidBills.length + onHoldBills.length}</div>
              </div>
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-3 sm:p-4 flex flex-col justify-between border-l-4 border-l-red-500 shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider">UNPAID</div>
                <div className="text-base sm:text-3xl font-extrabold text-red-600 dark:text-red-400 mt-1 whitespace-nowrap overflow-hidden text-ellipsis">{formatCurrency(unpaidBills.reduce((s, b) => s + effectiveAmt(b), 0))}</div>
              </div>
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-3 sm:p-4 flex flex-col justify-between border-l-4 border-l-amber-500 shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider">ON HOLD</div>
                <div className="text-base sm:text-3xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 whitespace-nowrap overflow-hidden text-ellipsis">{formatCurrency(onHoldBills.reduce((s, b) => s + effectiveAmt(b), 0))}</div>
              </div>
            </div>

            {/* 4-column bucket grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {bucketsConfig.map((bk) => {
                const bTotal = bk.bills.reduce((s, b) => s + effectiveAmt(b), 0);
                return (
                  <div key={bk.key} className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl overflow-hidden flex flex-col shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
                    <div className={`${bk.bg} px-3 py-2 flex items-center justify-between text-white font-bold`}>
                      <span className="text-xs uppercase tracking-wider">{bk.label}</span>
                      <span className="text-sm">{formatCurrency(bTotal)}</span>
                    </div>
                    <div className="p-2 flex-1">
                      {renderBucketSubentityTable(bk.bills, bk.key)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Rest of Year — full-width, sub-entities collapsed by default */}
            {restOfYearBills.length > 0 && (
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
                <div className="bg-[#5c6bc0] px-3 py-2 flex items-center justify-between text-white font-bold">
                  <span className="text-xs uppercase tracking-wider">Rest of Year</span>
                  <span className="text-sm">{formatCurrency(restOfYearBills.reduce((s, b) => s + effectiveAmt(b), 0))}</span>
                </div>
                <div className="p-2">
                  {renderBucketSubentityTable(restOfYearBills, "rest-of-year")}
                </div>
              </div>
            )}

            {/* On Hold */}
            <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
              <div className="bg-[#e65100] px-4 py-2 flex items-center justify-between text-white">
                <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <PauseCircle className="w-4 h-4" /> Bills On Hold ({onHoldBills.length})
                </span>
                <span className="text-sm font-extrabold">{formatCurrency(onHoldBills.reduce((s, b) => s + effectiveAmt(b), 0))}</span>
              </div>
              <div className="p-3">
                {renderBucketSubentityTable(onHoldBills, "on-hold-sec")}
              </div>
            </div>
          </>
        )}

        {/* PAID TAB */}
        {activeTab === "paid" && (
          <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-4 shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)]`}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-[#1a2235] mb-3">
              <h3 className={`text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                Paid Bills — Grouped by Company & Vendor
              </h3>
              <span className={`text-xs font-bold ${isLight ? "text-slate-600" : "text-gray-300"}`}>
                Total Paid: {formatCurrency(paidBills.reduce((s, b) => s + b.amount, 0))}
              </span>
            </div>
            {renderBucketSubentityTable(paidBills, "paid-tab")}
          </div>
        )}

        {/* SUMMARY KPI TAB */}
        {activeTab === "summary" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-4`}>
                <div className={`text-[11px] font-semibold ${isLight ? "text-slate-500" : "text-[#888]"} uppercase`}>Total Outstanding</div>
                <div className={`text-2xl font-bold ${isLight ? "text-slate-900" : "text-white"} mt-1`}>
                  {formatCurrency(unpaidBills.reduce((s, b) => s + effectiveAmt(b), 0))}
                </div>
                <div className={`text-[11px] ${isLight ? "text-slate-500" : "text-[#888]"} mt-1`}>Across filtered entities</div>
              </div>
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-4`}>
                <div className={`text-[11px] font-semibold ${isLight ? "text-slate-500" : "text-[#888]"} uppercase`}>Past Due</div>
                <div className="text-2xl font-bold text-[#f87171] mt-1">
                  {formatCurrency(pastDueBills.reduce((s, b) => s + effectiveAmt(b), 0))}
                </div>
                <div className="text-[11px] text-[#f87171] mt-1">Urgent action required</div>
              </div>
              <div className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl p-4`}>
                <div className={`text-[11px] font-semibold ${isLight ? "text-slate-500" : "text-[#888]"} uppercase`}>On Hold</div>
                <div className="text-2xl font-bold text-[#fb923c] mt-1">
                  {formatCurrency(onHoldBills.reduce((s, b) => s + effectiveAmt(b), 0))}
                </div>
                <div className={`text-[11px] ${isLight ? "text-slate-500" : "text-[#888]"} mt-1`}>Pending approval or dispute</div>
              </div>
            </div>

            {/* Sub-entity breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {SUBENTITY_ORDER.map((subKey) => {
                const keyBills = filteredBills.filter((b) => getSubEntityKey(b) === subKey && b.status !== "paid");
                if (keyBills.length === 0) return null;
                const total = keyBills.reduce((s, b) => s + effectiveAmt(b), 0);
                const bannerCfg = SUBENTITY_BANNER_CONFIGS[subKey];

                return (
                  <div key={subKey} className={`${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border rounded-xl overflow-hidden`}>
                    <div className={`${bannerCfg.bg} px-3 py-2 flex items-center justify-between text-xs font-bold`}>
                      <span>{bannerCfg.label}</span>
                      <span>{formatCurrency(total)}</span>
                    </div>
                    <div className="p-3 space-y-1.5 text-xs">
                      {[
                        { label: "Past Due", bills: keyBills.filter((b) => b.bucket === "past-due"), color: "text-[#f87171]" },
                        { label: "This Week", bills: keyBills.filter((b) => b.bucket === "this-week"), color: isLight ? "text-slate-900" : "text-white" },
                        { label: "Next Week", bills: keyBills.filter((b) => b.bucket === "next-week"), color: isLight ? "text-slate-900" : "text-white" },
                        { label: "Rest of Month", bills: keyBills.filter((b) => b.bucket === "rest-of-month"), color: isLight ? "text-slate-700" : "text-gray-300" },
                        { label: "Rest of Year", bills: keyBills.filter((b) => b.bucket === "rest-of-year" || b.bucket === "remaining"), color: isLight ? "text-slate-500" : "text-[#888]" },
                      ].map(({ label, bills: bk, color }) => bk.length > 0 && (
                        <div key={label} className="flex justify-between">
                          <span className={isLight ? "text-slate-500" : "text-[#888]"}>{label}:</span>
                          <span className={`font-semibold ${color}`}>{formatCurrency(bk.reduce((s, b) => s + effectiveAmt(b), 0))}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ── Recurring Bill Tracker ───────────────────────────── */}
            {(() => {
              const now = new Date();
              const thisYear  = now.getFullYear();
              const thisMonth = now.getMonth(); // 0-based

              // Find all unique vendor+entity combos flagged as Recurring
              const recurringKey = new Map<string, { vendor: string; entity: string; typicalAmount: number }>();
              apBills.forEach(b => {
                if (b.recurringType !== "Recurring") return;
                const key = `${b.vendor}||${b.entity}`;
                if (!recurringKey.has(key)) {
                  recurringKey.set(key, { vendor: b.vendor, entity: b.entity, typicalAmount: b.amount });
                }
              });

              // Check which ones have a bill in the current month (any status)
              const allBills = apBills; // use all bills, not just filtered
              const missingThisMonth = [...recurringKey.entries()].filter(([key, meta]) => {
                const hasThisMonth = allBills.some(b => {
                  const k = `${b.vendor}||${b.entity}`;
                  if (k !== key) return false;
                  if (!b.dueDate) return false;
                  const d = new Date(b.dueDate + "T00:00:00");
                  return d.getFullYear() === thisYear && d.getMonth() === thisMonth;
                });
                return !hasThisMonth;
              }).map(([, meta]) => meta);

              if (missingThisMonth.length === 0) {
                return (
                  <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${isLight ? "bg-emerald-50 border-emerald-200" : "bg-emerald-500/8 border-emerald-500/20"}`}>
                    <span className="text-emerald-500">✓</span>
                    <div>
                      <p className={`text-[12px] font-semibold ${isLight ? "text-emerald-700" : "text-emerald-400"}`}>All recurring bills entered this month</p>
                      <p className={`text-[11px] mt-0.5 ${isLight ? "text-emerald-600/70" : "text-emerald-500/60"}`}>{recurringKey.size} recurring vendors tracked</p>
                    </div>
                  </div>
                );
              }

              const monthName = now.toLocaleString("default", { month: "long" });
              const card2 = isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]";

              return (
                <div className={`rounded-xl border overflow-hidden ${isLight ? "border-amber-200" : "border-amber-500/25"}`}>
                  {/* Header */}
                  <div className={`flex items-center gap-2 px-4 py-2.5 ${isLight ? "bg-amber-50" : "bg-amber-500/10"}`}>
                    <span className="text-amber-500">⚠</span>
                    <span className={`text-[11px] font-bold uppercase tracking-widest ${isLight ? "text-amber-700" : "text-amber-400"}`}>
                      Recurring Bills Missing — {monthName}
                    </span>
                    <span className={`ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full ${isLight ? "bg-amber-200 text-amber-800" : "bg-amber-500/20 text-amber-400"}`}>
                      {missingThisMonth.length}
                    </span>
                  </div>
                  {/* Rows */}
                  <div className="divide-y divide-inherit">
                    {missingThisMonth.map((m, i) => (
                      <div key={i} className={`flex items-center justify-between px-4 py-2.5 text-[12px] ${isLight ? "hover:bg-amber-50/50 border-amber-100" : "hover:bg-amber-500/5 border-amber-500/10"}`}>
                        <div>
                          <span className={`font-semibold ${isLight ? "text-slate-800" : "text-slate-200"}`}>{m.vendor}</span>
                          <span className={`ml-2 ${isLight ? "text-slate-400" : "text-[#4a6080]"}`}>{m.entity}</span>
                        </div>
                        <span className={`font-semibold tabular-nums ${isLight ? "text-amber-700" : "text-amber-400"}`}>
                          ~{formatCurrency(m.typicalAmount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

          </div>
        )}

        {/* ── AGING REPORT TAB ─────────────────────────────────────── */}
        {activeTab === "aging" && (() => {
          const todayMs = new Date().setHours(0, 0, 0, 0);
          type AgingRow = {
            vendor: string;
            entity: string;
            current: number;   // not yet due
            d1_30: number;
            d31_60: number;
            d61_90: number;
            d90p: number;
            total: number;
          };

          // Build vendor-level rows across unpaid + hold bills
          const agingMap = new Map<string, AgingRow>();
          const allAging = filteredBills.filter(b => b.status !== "paid");

          allAging.forEach(b => {
            const key = `${b.vendor}||${b.entity}`;
            if (!agingMap.has(key)) {
              agingMap.set(key, { vendor: b.vendor, entity: b.entity, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0, total: 0 });
            }
            const row = agingMap.get(key)!;
            const dueMs  = b.dueDate ? new Date(b.dueDate + "T00:00:00").getTime() : null;
            const days   = dueMs != null ? Math.floor((todayMs - dueMs) / 86400000) : -1;
            const amount = billRemaining(b);
            if (days <= 0)       row.current += amount;
            else if (days <= 30) row.d1_30   += amount;
            else if (days <= 60) row.d31_60  += amount;
            else if (days <= 90) row.d61_90  += amount;
            else                 row.d90p    += amount;
            row.total += amount;
          });

          const rows = [...agingMap.values()].sort((a, b) => b.total - a.total);

          // Column totals
          const totals = rows.reduce(
            (t, r) => ({ current: t.current + r.current, d1_30: t.d1_30 + r.d1_30, d31_60: t.d31_60 + r.d31_60, d61_90: t.d61_90 + r.d61_90, d90p: t.d90p + r.d90p, total: t.total + r.total }),
            { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90p: 0, total: 0 }
          );

          const fmtC = (n: number) => n === 0 ? <span className="opacity-20">—</span> : <>{formatCurrency(n)}</>;

          const COLS: { key: keyof Omit<AgingRow, "vendor" | "entity">; label: string; color: string }[] = [
            { key: "current", label: "Current",  color: isLight ? "text-emerald-700" : "text-emerald-400" },
            { key: "d1_30",   label: "1–30 d",   color: isLight ? "text-amber-700"   : "text-amber-400"   },
            { key: "d31_60",  label: "31–60 d",  color: isLight ? "text-orange-700"  : "text-orange-400"  },
            { key: "d61_90",  label: "61–90 d",  color: isLight ? "text-red-700"     : "text-red-400"     },
            { key: "d90p",    label: "90+ d",    color: isLight ? "text-red-900"     : "text-red-300"     },
            { key: "total",   label: "Total",    color: isLight ? "text-slate-900"   : "text-white"       },
          ];

          const card2 = isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]";
          const th    = isLight ? "text-slate-500 bg-slate-50 border-slate-200" : "text-[#4a6080] bg-[#080c14] border-[#1a2235]";
          const tr    = isLight ? "hover:bg-slate-50 border-slate-100" : "hover:bg-[#0f1520] border-[#1a2235]";
          const trFoot = isLight ? "bg-slate-100 border-slate-200" : "bg-[#101827] border-[#1a2235]";

          // Summary KPI cards at top
          const kpiCfg = [
            { label: "Current (not due)", value: totals.current, colorClass: "from-emerald-700 to-emerald-900" },
            { label: "1–30 Days Past Due", value: totals.d1_30, colorClass: "from-amber-600 to-amber-800" },
            { label: "31–60 Days Past Due", value: totals.d31_60, colorClass: "from-orange-600 to-orange-900" },
            { label: "61–90 Days Past Due", value: totals.d61_90, colorClass: "from-red-600 to-red-900" },
            { label: "90+ Days Past Due", value: totals.d90p, colorClass: "from-rose-800 to-red-950" },
          ];

          return (
            <div className="space-y-4">
              {/* KPI strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {kpiCfg.map(kpi => (
                  <div
                    key={kpi.label}
                    className={`rounded-xl px-4 py-3 text-white bg-gradient-to-br ${kpi.colorClass} shadow-md`}
                  >
                    <div className="text-[9px] font-extrabold uppercase tracking-widest opacity-60 mb-1">{kpi.label}</div>
                    <div className="text-[20px] font-black font-mono-num leading-none">{formatCurrency(kpi.value)}</div>
                  </div>
                ))}
              </div>

              {/* Vendor table */}
              <div className={`border rounded-xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,.45),inset_0_1px_0_rgba(255,255,255,.07)] ${card2}`}>
                {rows.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#4a6080]">No unpaid bills in current filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px] border-collapse">
                      <thead>
                        <tr className={`border-b text-[10px] font-bold uppercase tracking-wider ${th}`}>
                          <th className="text-left px-4 py-2.5 border-r border-inherit w-44">Vendor</th>
                          <th className="text-left px-3 py-2.5 border-r border-inherit">Entity</th>
                          {COLS.map(c => (
                            <th key={c.key} className={`text-right px-3 py-2.5 ${c.color} ${c.key !== "total" ? "border-r border-inherit" : ""}`}>
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={i} className={`border-b transition-colors ${tr}`}>
                            <td className={`px-4 py-2 font-semibold border-r ${isLight ? "border-slate-100 text-slate-800" : "border-[#1a2235] text-slate-200"} truncate max-w-[10rem]`}>{r.vendor}</td>
                            <td className={`px-3 py-2 border-r ${isLight ? "border-slate-100 text-slate-500" : "border-[#1a2235] text-[#4a6080]"} truncate max-w-[8rem]`}>{r.entity}</td>
                            {COLS.map(c => (
                              <td key={c.key} className={`px-3 py-2 text-right tabular-nums ${c.color} font-medium ${c.key !== "total" ? `border-r ${isLight ? "border-slate-100" : "border-[#1a2235]"}` : "font-bold"}`}>
                                {fmtC(r[c.key] as number)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className={`border-t-2 text-[11px] font-bold ${trFoot} ${isLight ? "border-slate-300" : "border-[#253040]"}`}>
                          <td className={`px-4 py-2.5 border-r ${isLight ? "border-slate-200 text-slate-700" : "border-[#1a2235] text-slate-300"}`} colSpan={2}>Grand Total</td>
                          {COLS.map(c => (
                            <td key={c.key} className={`px-3 py-2.5 text-right tabular-nums ${c.color} ${c.key !== "total" ? `border-r ${isLight ? "border-slate-200" : "border-[#1a2235]"}` : ""}`}>
                              {fmtC(totals[c.key as keyof typeof totals] as number)}
                            </td>
                          ))}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Legend note */}
              <p className={`text-[10px] text-center ${isLight ? "text-slate-400" : "text-[#3d5478]"}`}>
                Days past due calculated from bill due date · Includes unpaid &amp; on-hold bills · Filtered to selected entities
              </p>
            </div>
          );
        })()}

      </div>

      <AddBillModal
        isOpen={isAddModalOpen}
        onClose={() => { setIsAddModalOpen(false); setEmailBillPrefill(null); }}
        defaultEntity={filterEntityOverride || "Ruby's"}
        prefillData={emailBillPrefill}
      />

      <EditBillModal
        bill={editingBill}
        isOpen={!!editingBill}
        onClose={() => setEditingBill(null)}
      />

      <BillDetailsModal
        vendorBills={viewingVendorBills}
        isOpen={viewingVendorBillIds.length > 0}
        onClose={() => setViewingVendorBillIds([])}
        onEdit={(b) => setEditingBill(b)}
      />

      {viewingCopy && (
        <BillCopyViewerModal
          url={viewingCopy.url}
          fileName={viewingCopy.fileName}
          vendor={viewingCopy.vendor}
          accentColor={viewingCopy.accentColor}
          bill={viewingCopy.bill}
          onClose={() => setViewingCopy(null)}
        />
      )}

      {/* Duplicate Bills Modal */}
      {duplicatesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }}>
          <div className={`w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl shadow-2xl border ${isLight ? "bg-white border-slate-200" : "bg-[#141414] border-[#2a2a2a]"}`}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500" />
                <h2 className={`text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                  Duplicate Bills Detected
                </h2>
                <span className="text-xs bg-red-500/15 text-red-500 font-semibold px-2 py-0.5 rounded-full">
                  {duplicateGroups.length} group{duplicateGroups.length > 1 ? "s" : ""}
                </span>
              </div>
              <button
                onClick={() => setDuplicatesModalOpen(false)}
                className={`p-1 rounded hover:bg-white/10 transition-colors ${isLight ? "text-slate-500 hover:bg-slate-100" : "text-gray-400"}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body — scrollable */}
            <div className="overflow-y-auto flex-1 p-4 space-y-4">
              {duplicateGroups.map((group, gi) => {
                // Determine duplicate reason
                const vendor0 = (group[0].vendor || "").trim();
                const inv0 = (group[0].invoiceNo || "").trim();
                const reason = `${vendor0} — invoice #${inv0} · ${formatCurrency(group[0].amount)} · due ${formatDateStr(group[0].dueDate)}`;

                return (
                  <div key={gi} className={`rounded-lg border overflow-hidden ${isLight ? "border-slate-200 bg-slate-50" : "border-[#1a2235] bg-[#1a1a1a]"}`}>
                    {/* Group header */}
                    <div className={`px-3 py-2 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${isLight ? "bg-red-50 text-red-600 border-b border-red-100" : "bg-red-900/20 text-red-400 border-b border-red-900/30"}`}>
                      <AlertTriangle className="w-3 h-3" />
                      {reason}
                    </div>

                    {/* Column headers + Bill rows — scrollable on mobile */}
                    <div className="overflow-x-auto">
                    <div className="min-w-[640px]">
                    <div className={`grid grid-cols-12 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b ${isLight ? "bg-slate-100 text-slate-500 border-slate-200" : "bg-[#222] text-gray-500 border-[#2a2a2a]"}`}>
                      <div className="col-span-3">Vendor</div>
                      <div className="col-span-2 text-right">Amount</div>
                      <div className="col-span-2 text-center">Due Date</div>
                      <div className="col-span-2 text-center">Invoice #</div>
                      <div className="col-span-1 text-center">Status</div>
                      <div className="col-span-2 text-right">Actions</div>
                    </div>

                    {/* Bill rows */}
                    {group.map((bill) => (
                      <div key={bill.id} data-search-id={bill.id} className={`grid grid-cols-12 items-center px-3 py-2 text-[11px] border-b last:border-0 ${isLight ? "border-slate-100 text-slate-800" : "border-[#222] text-gray-200"}`}>
                        <div className="col-span-3 truncate font-semibold">{bill.vendor || "—"}</div>
                        <div className="col-span-2 text-right font-bold text-blue-500">{formatCurrency(effectiveAmt(bill))}</div>
                        <div className={`col-span-2 text-center ${isLight ? "text-slate-500" : "text-gray-400"}`}>{formatDateStr(bill.dueDate)}</div>
                        <div className={`col-span-2 text-center font-mono text-[10px] truncate ${isLight ? "text-slate-600" : "text-gray-400"}`}>{bill.invoiceNo || "—"}</div>
                        <div className="col-span-1 text-center">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            bill.status === "paid" ? "bg-green-500/20 text-green-500"
                            : bill.status === "hold" ? "bg-orange-500/20 text-orange-500"
                            : "bg-blue-500/20 text-blue-400"
                          }`}>
                            {bill.status || "unpaid"}
                          </span>
                        </div>
                        <div className="col-span-2 flex items-center justify-end gap-3 overflow-visible">
                          {/* View bill: Drive attachment first, fall back to link in remarks/instructions */}
                          {(() => {
                            const b = bill as any;
                            const fallbackText = b.paymentInstructions || b.remarks || "";
                            const fallbackUrl = fallbackText.startsWith("http") ? fallbackText : null;
                            const viewUrl = b.driveViewUrl || fallbackUrl;
                            if (!viewUrl) return null;
                            const btnClass = `flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${isLight ? "text-blue-600 border-blue-300 bg-blue-50 hover:bg-blue-100" : "text-blue-400 border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20"}`;
                            if (b.driveViewUrl) {
                              return (
                                <Tooltip label="View saved bill copy">
                                  <button
                                    onClick={() => setViewingCopy({ url: b.driveViewUrl, fileName: b.driveFileName, vendor: b.vendor, accentColor: getEntityHex(b.entity), bill: { entity: b.entity, vendor: b.vendor, invoiceNo: b.invoiceNo, dueDate: b.dueDate } })}
                                    className={btnClass}
                                  >
                                    <Eye className="w-3 h-3" /> Bill Copy
                                  </button>
                                </Tooltip>
                              );
                            }
                            return (
                              <Tooltip label="View bill link">
                                <a href={viewUrl} target="_blank" rel="noopener noreferrer" className={btnClass}>
                                  <Eye className="w-3 h-3" /> Bill
                                </a>
                              </Tooltip>
                            );
                          })()}
                          {/* Edit */}
                          <Tooltip label="Edit bill">
                            <button
                              onClick={() => { setDuplicatesModalOpen(false); setEditingBill(bill); }}
                              className={`p-1.5 rounded transition-colors ${isLight ? "text-slate-500 hover:bg-slate-200 hover:text-slate-700" : "text-gray-500 hover:bg-white/10 hover:text-gray-200"}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </Tooltip>
                          {/* Delete */}
                          {deleteConfirmId === bill.id ? (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => { deleteBill(bill.id); setDeleteConfirmId(null); showToast("Bill deleted", "success", 2500); }}
                                className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[10px] font-bold hover:bg-red-600 transition-colors whitespace-nowrap"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => setDeleteConfirmId(null)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors whitespace-nowrap ${isLight ? "bg-slate-200 text-slate-700 hover:bg-slate-300" : "bg-white/10 text-gray-300 hover:bg-white/20"}`}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <Tooltip label="Delete bill">
                              <button
                                onClick={() => setDeleteConfirmId(bill.id)}
                                className="p-1.5 rounded text-gray-500 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                    ))}
                    </div>{/* /min-w */}
                    </div>{/* /overflow-x-auto */}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className={`px-5 py-3 border-t shrink-0 flex justify-end ${isLight ? "border-slate-200" : "border-[#2a2a2a]"}`}>
              <button
                onClick={() => setDuplicatesModalOpen(false)}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${isLight ? "bg-slate-100 text-slate-700 hover:bg-slate-200" : "bg-white/10 text-gray-300 hover:bg-white/15"}`}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
