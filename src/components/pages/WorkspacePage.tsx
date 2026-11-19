import React, { useState } from "react";
import { useFinance } from "../../context/FinanceContext";
import { PageHeader } from "../PageHeader";
import { ExternalLinkItem } from "../../types";
import { AutomationsTab } from "./AutomationsTab";
import {
  Wrench,
  FileSpreadsheet,
  Folder,
  Globe,
  Plus,
  ExternalLink,
  Edit2,
  Trash2,
  Search,
  X,
  FolderOpen,
  Pin,
  GripVertical,
  Tags,
  Table2,
  FileSearch,
  MailSearch,
  ShoppingBag,
  ScanSearch,
} from "lucide-react";

interface WorkspacePageProps {
  initialCategory?: "tools" | "platforms" | "drive" | "automations";
}

/** Infer sub-type from saved data or name/description patterns */
function getSubType(item: ExternalLinkItem): "tool" | "portal" | "sheet" {
  if (item.subType) return item.subType;
  const n = item.name.toLowerCase();
  const d = (item.description || "").toLowerCase();
  if (n.includes("sheet") || n.includes("spreadsheet")) return "sheet";
  if (
    d.includes("portal") ||
    d.includes("banking") ||
    d.includes("treasury") ||
    d.includes("hosting") ||
    d.includes("billing")
  )
    return "portal";
  return "tool";
}

/** Built-in tools pinned at the top of the Tools column */
const RECEIPT_RENAMER_CARD = {
  id: "__receipt_renamer__",
  name: "Receipt Renamer",
  url: "",
  description: "Batch-rename receipts & invoices with AI — built into portal",
  color: "#059669",
  icon: <Tags className="w-3.5 h-3.5" />,
  pinned: true,
  route: "receipt-renamer",
};

const BANK_STATEMENT_CARD = {
  id: "__bank_statement__",
  name: "Bank Statement → CSV",
  url: "",
  description: "Convert PDF bank statements to CSV — Citi, Chase, BofA & more",
  color: "#0369a1",
  icon: <Table2 className="w-3.5 h-3.5" />,
  pinned: true,
  route: "bank-statement",
};

const PDF_TABLE_EXTRACTOR_CARD = {
  id: "__pdf_table_extractor__",
  name: "PDF Data Extractor",
  url: "",
  description: "Extract tables, key-value pairs & text from any PDF · Export CSV / XLSX / DOCX — 100% offline",
  color: "#d97706",
  icon: <FileSearch className="w-3.5 h-3.5" />,
  pinned: true,
  route: "pdf-table-extractor",
};

const EMAIL_SCANNER_CARD = {
  id: "__email_scanner__",
  name: "Email Invoice Scanner",
  url: "",
  description: "Scan Gmail inbox for invoices & bills — review queue, Gemini scan, one-click create",
  color: "#0891b2",
  icon: <MailSearch className="w-3.5 h-3.5" />,
  pinned: true,
  route: "email-scanner",
};

const HEADLEYS_CARD = {
  id: "__headleys__",
  name: "Headley's Invoice",
  url: "",
  description: "Import & track Headley's invoices — upload or paste statement, assign charging BU",
  color: "#7c3aed",
  icon: <ShoppingBag className="w-3.5 h-3.5" />,
  pinned: true,
  route: "headleys",
};

const DOC_SCANNER_CARD = {
  id: "__doc_scanner__",
  name: "Doc Scanner",
  url: "",
  description: "Search for keywords across PDFs, DOCX, XLSX, images & text files — 100% in-browser",
  color: "#0284c7",
  icon: <ScanSearch className="w-3.5 h-3.5" />,
  pinned: true,
  route: "doc-scanner",
};

const PINNED_TOOL_CARDS = [RECEIPT_RENAMER_CARD, BANK_STATEMENT_CARD, PDF_TABLE_EXTRACTOR_CARD, EMAIL_SCANNER_CARD, HEADLEYS_CARD, DOC_SCANNER_CARD];

const TOOLS_COLUMNS: { key: "tool" | "portal" | "sheet"; label: string; accentLight: string; accentDark: string; borderLight: string; borderDark: string }[] = [
  { key: "tool",   label: "Tools",            accentLight: "text-blue-600",   accentDark: "text-blue-400",   borderLight: "border-blue-200/70",   borderDark: "border-blue-500/20"   },
  { key: "portal", label: "Portals",           accentLight: "text-purple-600", accentDark: "text-purple-400", borderLight: "border-purple-200/70", borderDark: "border-purple-500/20" },
  { key: "sheet",  label: "Sheets",            accentLight: "text-emerald-600",accentDark: "text-emerald-400",borderLight: "border-emerald-200/70",borderDark: "border-emerald-500/20"},
];

const COL_ICONS: Record<string, React.ReactNode> = {
  tool:   <Wrench className="w-3.5 h-3.5" />,
  portal: <Globe className="w-3.5 h-3.5" />,
  sheet:  <FileSpreadsheet className="w-3.5 h-3.5" />,
};

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  initialCategory = "tools"
}) => {
  const {
    externalLinks,
    addExternalLink,
    updateExternalLink,
    deleteExternalLink,
    reorderExternalLinks,
    theme,
    setCurrentPage
  } = useFinance();

  const isLight = theme === "light";
  const [activeTab, setActiveTab] = useState<"tools" | "platforms" | "drive" | "automations">(initialCategory);

  React.useEffect(() => {
    setActiveTab(initialCategory);
  }, [initialCategory]);

  const [searchQuery, setSearchQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExternalLinkItem | null>(null);
  const [viewingDriveFolder, setViewingDriveFolder] = useState<ExternalLinkItem | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    url: "",
    description: "",
    category: activeTab as "tools" | "platforms" | "drive",
    subType: "tool" as "tool" | "portal" | "sheet",
    color: "#1a73e8",
    group: "General"
  });
  const [newGroupMode, setNewGroupMode] = useState(false);

  // ── Personal ordering + sheet headings ──
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const groupOf = (i: ExternalLinkItem) => (i.group || "").trim() || "General";
  /** Dragged order first (sortOrder); anything never dragged keeps its original position after it. */
  const byPersonalOrder = (items: ExternalLinkItem[]) =>
    items
      .map((x, i) => ({ x, i }))
      .sort((a, b) => {
        const oa = typeof a.x.sortOrder === "number", ob = typeof b.x.sortOrder === "number";
        if (oa && ob) return (a.x.sortOrder as number) - (b.x.sortOrder as number);
        if (oa !== ob) return oa ? -1 : 1;
        return a.i - b.i;
      })
      .map((e) => e.x);
  const GROUP_PRIORITY = ["Ruby's", "TI", "MSDx", "4YR"];
  const orderedGroups = (names: string[]) =>
    Array.from(new Set(names)).sort((a, b) => {
      const rank = (n: string) => (n === "General" ? 999 : GROUP_PRIORITY.indexOf(n) >= 0 ? GROUP_PRIORITY.indexOf(n) : 100);
      return rank(a) - rank(b) || a.localeCompare(b);
    });
  const dropOnCard = (e: React.DragEvent, targetId: string, scope: ExternalLinkItem[]) => {
    e.preventDefault();
    const srcId = dragId;
    setDragId(null); setDragOverId(null);
    if (!srcId || srcId === targetId || searchQuery.trim()) return;
    const src = scope.find((i) => i.id === srcId);
    const tgt = scope.find((i) => i.id === targetId);
    if (!src || !tgt) return;
    const old = scope.map((i) => i.id);
    const next = [...old];
    next.splice(old.indexOf(srcId), 1);
    next.splice(old.indexOf(targetId), 0, srcId);
    const g = groupOf(tgt);
    reorderExternalLinks(next, srcId, groupOf(src) !== g ? g : undefined);
  };
  const dropOnGroup = (e: React.DragEvent, groupName: string, scope: ExternalLinkItem[]) => {
    e.preventDefault();
    const srcId = dragId;
    setDragId(null); setDragOverId(null);
    if (!srcId || searchQuery.trim() || !scope.some((i) => i.id === srcId)) return;
    const rest = scope.filter((i) => i.id !== srcId);
    let last = -1;
    rest.forEach((i, k) => { if (groupOf(i) === groupName) last = k; });
    const next = rest.map((i) => i.id);
    next.splice(last + 1, 0, srcId);
    reorderExternalLinks(next, srcId, groupName);
  };

  const categoryTitles = {
    tools: {
      title: "Tools & Sheets Space",
      sub: "Editable directory of central spreadsheets, tools & resources",
      icon: <Wrench className="w-5 h-5 text-blue-500" />
    },
    platforms: {
      title: "Platforms Directory",
      sub: "Editable portal links for accounting, payroll, banking & software tools",
      icon: <Globe className="w-5 h-5 text-purple-500" />
    },
    drive: {
      title: "Google Drive Folders",
      sub: "Manually organized Drive folders — viewable inside dashboard or externally",
      icon: <Folder className="w-5 h-5 text-amber-500" />
    },
    automations: {
      title: "Automation Runner",
      sub: "Trigger Python scripts remotely — live log streaming, checkpoint control, cookie sync",
      icon: <Wrench className="w-5 h-5 text-orange-500" />
    }
  };

  const handleOpenAdd = (cat: "tools" | "platforms" | "drive") => {
    setFormData({
      name: "",
      url: "",
      description: "",
      category: cat,
      subType: "tool",
      color: cat === "tools" ? "#1a73e8" : cat === "platforms" ? "#7c3aed" : "#f59e0b",
      group: "General"
    });
    setNewGroupMode(false);
    setEditingItem(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (item: ExternalLinkItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      url: item.url,
      description: item.description || "",
      category: (item.category as "tools" | "platforms" | "drive") || activeTab,
      subType: item.subType || getSubType(item),
      color: item.color || "#1a73e8",
      group: groupOf(item)
    });
    setNewGroupMode(false);
    setIsAddModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.url.trim()) return;
    const isSheet = formData.category === "tools" && formData.subType === "sheet";
    const g = formData.group.trim();
    const group = isSheet && g && g !== "General" ? g : undefined; // blank / General = no heading

    if (editingItem) {
      updateExternalLink(editingItem.id, {
        name: formData.name.trim(),
        url: formData.url.trim(),
        description: formData.description.trim(),
        category: formData.category,
        subType: formData.category === "tools" ? formData.subType : undefined,
        color: formData.color,
        group
      });
    } else {
      addExternalLink({
        name: formData.name.trim(),
        url: formData.url.trim(),
        description: formData.description.trim(),
        category: formData.category,
        subType: formData.category === "tools" ? formData.subType : undefined,
        color: formData.color,
        group,
        iconType: formData.category === "drive" ? "folder" : formData.category === "platforms" ? "globe" : "wrench"
      });
    }

    setIsAddModalOpen(false);
    setEditingItem(null);
  };

  const activeItems = externalLinks.filter((item) => {
    const isCatMatch = item.category === activeTab;
    const isQueryMatch =
      !searchQuery ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
      item.url.toLowerCase().includes(searchQuery.toLowerCase());
    return isCatMatch && isQueryMatch;
  });

  const extractDriveFolderId = (url: string): string | null => {
    if (!url) return null;
    const match = url.match(/\/folders\/([a-zA-Z0-9-_]+)/);
    if (match && match[1]) return match[1];
    if (url.includes("drive.google.com") && url.includes("id=")) {
      const matchId = url.match(/id=([a-zA-Z0-9-_]+)/);
      if (matchId && matchId[1]) return matchId[1];
    }
    return null;
  };

  /* ── Compact row card used inside columns ─────────────────────────── */
  const renderColumnCard = (item: ExternalLinkItem & { route?: string }, pinned = false, scope?: ExternalLinkItem[]) => {
    const canDrag = !!scope && !pinned && !searchQuery.trim();
    const isDragOver = canDrag && dragOverId === item.id && dragId !== item.id;
    return (
    <div
      key={item.id}
      onClick={pinned && item.route ? () => setCurrentPage(item.route as any) : undefined}
      {...(canDrag ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => { setDragId(item.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", item.id); },
        onDragOver: (e: React.DragEvent) => { if (dragId) { e.preventDefault(); if (dragOverId !== item.id) setDragOverId(item.id); } },
        onDrop: (e: React.DragEvent) => dropOnCard(e, item.id, scope!),
        onDragEnd: () => { setDragId(null); setDragOverId(null); },
      } : {})}
      className={`flex items-center gap-3 px-3 py-2.5 border-b last:border-b-0 ${
        isLight ? "border-slate-100 hover:bg-slate-50" : "border-[#1a2235] hover:bg-white/[0.02]"
      } transition-colors group${pinned ? " cursor-pointer" : ""}${isDragOver ? " ring-2 ring-inset ring-[#1a73e8]/60" : ""}${dragId === item.id ? " opacity-40" : ""}`}
    >
      {canDrag && (
        <span className={`cursor-grab active:cursor-grabbing shrink-0 -mr-1 ${isLight ? "text-slate-300 hover:text-slate-500" : "text-[#444] hover:text-[#888]"}`} title="Drag to re-order">
          <GripVertical className="w-3.5 h-3.5" />
        </span>
      )}
      {/* Color dot / icon */}
      <div
        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white"
        style={{ backgroundColor: item.color || "#1a73e8" }}
      >
        {pinned
          ? ((item as any).icon ?? <Pin className="w-3.5 h-3.5" />)
          : <Wrench className="w-3.5 h-3.5" />}
      </div>

      {/* Name + description */}
      <div className="flex-1 min-w-0">
        <div className={`text-[13px] font-semibold truncate ${isLight ? "text-slate-900" : "text-white"}`}>
          {item.name}
          {pinned && (
            <span className={`ml-1.5 text-[10px] font-bold uppercase tracking-wider ${isLight ? "text-emerald-600" : "text-emerald-500"}`}>
              Built-in
            </span>
          )}
        </div>
        {item.description && (
          <div className={`text-[11px] truncate ${isLight ? "text-slate-500" : "text-[#888]"}`}>
            {item.description}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {!pinned && (
          <>
            <button
              onClick={(e) => { e.stopPropagation(); handleOpenEdit(item); }}
              className={`p-1.5 rounded-md ${isLight ? "hover:bg-slate-200 text-slate-400" : "hover:bg-[#222] text-[#888]"}`}
            >
              <Edit2 className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); deleteExternalLink(item.id); }}
              className="p-1.5 rounded-md hover:bg-red-500/10 text-red-400 hover:text-red-500"
            >
              <Trash2 className="w-3 h-3" />
            </button>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={`p-1.5 rounded-md ${isLight ? "hover:bg-blue-50 text-blue-500" : "hover:bg-blue-500/10 text-blue-400"}`}
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </>
        )}
        {pinned && (item as any).route && (
          <button
            onClick={() => setCurrentPage((item as any).route as any)}
            className={`p-1.5 rounded-md ${isLight ? "hover:bg-emerald-50 text-emerald-500" : "hover:bg-emerald-500/10 text-emerald-400"}`}
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
    );
  };

  /* ── 3-column layout for Tools tab ───────────────────────────────── */
  const renderToolsColumns = () => {
    const q = searchQuery.toLowerCase();
    const filteredItems = activeItems.filter(
      (i) =>
        !q ||
        i.name.toLowerCase().includes(q) ||
        (i.description || "").toLowerCase().includes(q)
    );

    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {TOOLS_COLUMNS.map(({ key, label, accentLight, accentDark, borderLight, borderDark }) => {
          const accent = isLight ? accentLight : accentDark;
          const border = isLight ? borderLight : borderDark;

          const colItems = byPersonalOrder(filteredItems.filter((i) => getSubType(i) === key));
          const showPinnedTools = key === "tool";
          // Sheets can be filed under a heading (e.g. a company); headings only show once more than one exists.
          const groupNames = key === "sheet" ? orderedGroups(colItems.map(groupOf)) : [];
          const showGroups = groupNames.length > 1;

          return (
            <div
              key={key}
              className={`flex flex-col rounded-xl border ${border} ${
                isLight ? "bg-white shadow-sm" : "bg-[#0d111a]"
              } overflow-hidden`}
            >
              {/* Column header */}
              <div
                className={`flex items-center gap-2 px-3.5 py-2.5 border-b ${border} ${
                  isLight ? "bg-slate-50/80" : "bg-white/[0.02]"
                }`}
              >
                <span className={accent}>{COL_ICONS[key]}</span>
                <span className={`text-[13px] font-bold ${isLight ? "text-slate-800" : "text-white"}`}>
                  {label}
                </span>
                <span className={`ml-auto text-[11px] font-semibold ${isLight ? "text-slate-400" : "text-[#666]"}`}>
                  {colItems.length + (showPinnedTools ? PINNED_TOOL_CARDS.length : 0)}
                </span>
              </div>

              {/* Items */}
              <div className="flex flex-col">
                {/* Pinned built-in tools at top of Tools column */}
                {showPinnedTools && PINNED_TOOL_CARDS.map(c => renderColumnCard(c as any, true))}

                {colItems.length === 0 && !showPinnedTools ? (
                  <div className={`px-4 py-6 text-center text-xs ${isLight ? "text-slate-400" : "text-[#666]"}`}>
                    No {label.toLowerCase()} yet
                  </div>
                ) : showGroups ? (
                  groupNames.map((g) => (
                    <div key={g}>
                      <div
                        onDragOver={(e) => { if (dragId) e.preventDefault(); }}
                        onDrop={(e) => dropOnGroup(e, g, colItems)}
                        className={`px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-widest border-b ${
                          isLight ? "bg-slate-50 text-slate-500 border-slate-100" : "bg-white/[0.03] text-[#888] border-[#1a2235]"
                        }`}
                      >
                        {g} <span className="font-semibold opacity-60">({colItems.filter((i) => groupOf(i) === g).length})</span>
                      </div>
                      {colItems.filter((i) => groupOf(i) === g).map((item) => renderColumnCard(item, false, colItems))}
                    </div>
                  ))
                ) : (
                  colItems.map((item) => renderColumnCard(item, false, colItems))
                )}

                {colItems.length === 0 && showPinnedTools && (
                  <div className={`px-4 py-4 text-center text-xs ${isLight ? "text-slate-400" : "text-[#666]"}`}>
                    No other tools yet
                  </div>
                )}
              </div>

              {/* Add to column footer */}
              <button
                onClick={() => {
                  setFormData({
                    name: "", url: "", description: "",
                    category: "tools", subType: key, color: "#1a73e8", group: "General"
                  });
                  setNewGroupMode(false);
                  setEditingItem(null);
                  setIsAddModalOpen(true);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold border-t ${border} ${
                  isLight
                    ? "text-slate-400 hover:text-slate-700 hover:bg-slate-50"
                    : "text-[#666] hover:text-white hover:bg-white/[0.03]"
                } transition-colors`}
              >
                <Plus className="w-3 h-3" />
                Add {label.replace("s", "")}
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  /* ── Standard flat grid for Platforms / Drive tabs ────────────────── */
  const renderFlatGrid = () => {
    const flatItems = byPersonalOrder(activeItems);
    return activeItems.length === 0 ? (
      <div className={`text-center py-12 rounded-xl border border-dashed ${isLight ? "border-slate-300 bg-white" : "border-[#1a2235] bg-[#0d111a]"} p-6`}>
        <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-[#1f1f1f] flex items-center justify-center mx-auto mb-3">
          {categoryTitles[activeTab].icon}
        </div>
        <h4 className={`text-sm font-bold ${isLight ? "text-slate-800" : "text-white"}`}>
          No {activeTab} added yet
        </h4>
        <p className={`text-xs ${isLight ? "text-slate-500" : "text-[#888]"} mt-1 max-w-sm mx-auto`}>
          Click "Add New" above to save links, sheets, platform portals, or Drive folders.
        </p>
        <button
          onClick={() => handleOpenAdd(activeTab)}
          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1a73e8] text-white hover:bg-[#1557b0] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add First {activeTab === "drive" ? "Drive Folder" : activeTab === "platforms" ? "Platform" : "Tool/Sheet"}
        </button>
      </div>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {flatItems.map((item) => {
          const driveFolderId = extractDriveFolderId(item.url);
          const canDrag = !searchQuery.trim();
          return (
            <div
              key={item.id}
              {...(canDrag ? {
                draggable: true,
                onDragStart: (e: React.DragEvent) => { setDragId(item.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", item.id); },
                onDragOver: (e: React.DragEvent) => { if (dragId) { e.preventDefault(); if (dragOverId !== item.id) setDragOverId(item.id); } },
                onDrop: (e: React.DragEvent) => dropOnCard(e, item.id, flatItems),
                onDragEnd: () => { setDragId(null); setDragOverId(null); },
              } : {})}
              title={canDrag ? "Drag to re-order" : undefined}
              className={`group border ${isLight ? "bg-white border-slate-200 hover:border-slate-300 shadow-sm" : "bg-[#0d111a] border-[#1a2235] hover:border-[#333]"} rounded-xl p-4 flex flex-col justify-between transition-all ${
                dragOverId === item.id && dragId !== item.id ? "ring-2 ring-[#1a73e8]/60" : ""
              } ${dragId === item.id ? "opacity-40" : ""}`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: item.color || "#1a73e8" }}
                    >
                      {activeTab === "drive" ? (
                        <Folder className="w-4 h-4" />
                      ) : (
                        <Globe className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className={`text-sm font-bold truncate ${isLight ? "text-slate-900" : "text-white"}`}>
                        {item.name}
                      </h4>
                      <span className={`text-[10px] font-medium uppercase tracking-wider ${isLight ? "text-slate-400" : "text-[#666]"}`}>
                        {activeTab}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 shrink-0">
                    <button onClick={() => handleOpenEdit(item)} className={`p-1.5 rounded-md ${isLight ? "hover:bg-slate-100 text-slate-500" : "hover:bg-[#222] text-[#888]"}`}>
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteExternalLink(item.id)} className="p-1.5 rounded-md hover:bg-red-500/10 text-red-400 hover:text-red-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {item.description && (
                  <p className={`text-xs ${isLight ? "text-slate-600" : "text-[#aaa]"} line-clamp-2`}>
                    {item.description}
                  </p>
                )}
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 dark:border-[#1e1e1e] flex items-center gap-2">
                {activeTab === "drive" && (
                  <button
                    onClick={() => setViewingDriveFolder(item)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      isLight
                        ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                        : "bg-amber-950/30 text-amber-300 border-amber-800/40 hover:bg-amber-950/50"
                    } transition-colors`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Open in Dashboard</span>
                  </button>
                )}
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    activeTab === "drive" ? "shrink-0" : "flex-1"
                  } bg-[#1a73e8] text-white hover:bg-[#1557b0] transition-colors`}
                >
                  <span>Open Link</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className={`flex-1 flex flex-col h-full overflow-hidden ${isLight ? "bg-slate-100 text-slate-800" : "bg-[#070b12] text-[#e8e8e8]"}`}>
      <PageHeader
        title={categoryTitles[activeTab].title}
        bgClass={isLight ? "bg-slate-800 text-white" : "bg-[#0d111a] border-b border-[#1a2235]"}
        tabs={[
          { id: "tools", label: "Tools & Sheets" },
          { id: "platforms", label: "Platforms" },
          { id: "drive", label: "Drive Folders" },
          { id: "automations", label: "Automations" }
        ]}
        activeTab={activeTab}
        onTabChange={(t) => setActiveTab(t as any)}
        onAddClick={() => handleOpenAdd(activeTab)}
        addLabel={`Add ${activeTab === "tools" ? "Tool/Sheet" : activeTab === "platforms" ? "Platform" : "Drive Folder"}`}
      />

      {/* Filter bar — hidden for Automations tab */}
      {activeTab !== "automations" && <div className={`flex items-center justify-between gap-3 px-4 py-3 ${isLight ? "bg-white border-slate-200" : "bg-[#0d111a] border-[#1a2235]"} border-b shrink-0`}>
        <div className="relative flex-1 max-w-md">
          <Search className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isLight ? "text-slate-400" : "text-[#666]"}`} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeTab}...`}
            className={`w-full ${isLight ? "bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400" : "bg-[#0d111a] border-[#1a2235] text-white placeholder-[#666]"} border rounded-lg pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#1a73e8]`}
          />
        </div>
        <button
          onClick={() => handleOpenAdd(activeTab)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add New</span>
        </button>
      </div>}

      {/* Main content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {/* Banner */}
        <div className={`p-4 rounded-xl border ${isLight ? "bg-white border-slate-200 shadow-sm" : "bg-[#0d111a] border-[#1a2235]"} flex items-center justify-between gap-4`}>
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-lg ${isLight ? "bg-slate-100" : "bg-[#1f1f1f]"}`}>
              {categoryTitles[activeTab].icon}
            </div>
            <div>
              <h3 className={`text-base font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                {categoryTitles[activeTab].title}
              </h3>
              <p className={`text-xs ${isLight ? "text-slate-500" : "text-[#888]"} mt-0.5`}>
                {categoryTitles[activeTab].sub}
              </p>
            </div>
          </div>
          {activeTab !== "automations" && (
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${isLight ? "bg-slate-100 text-slate-700" : "bg-[#1e1e1e] text-slate-300"}`}>
              {activeItems.length + (activeTab === "tools" ? 1 : 0)} items saved
            </span>
          )}
        </div>

        {/* Tab content */}
        {activeTab === "automations"
          ? <AutomationsTab isLight={isLight} />
          : activeTab === "tools"
          ? renderToolsColumns()
          : renderFlatGrid()}
      </div>

      {/* ADD / EDIT MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className={`w-full max-w-md ${isLight ? "bg-white text-slate-900" : "bg-[#0d111a] text-white"} border ${isLight ? "border-slate-200" : "border-[#333]"} rounded-xl shadow-2xl p-5 space-y-4`}>
            <div className="flex items-center justify-between border-b pb-3 border-slate-200 dark:border-[#1a2235]">
              <h3 className="text-base font-bold flex items-center gap-2">
                {editingItem ? <Edit2 className="w-4 h-4 text-blue-500" /> : <Plus className="w-4 h-4 text-blue-500" />}
                {editingItem ? "Edit Item" : `Add New ${formData.category}`}
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                  className={`w-full ${isLight ? "bg-slate-50 border-slate-300" : "bg-[#0d111a] border-[#333]"} border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
                >
                  <option value="tools">Tools & Sheets</option>
                  <option value="platforms">Platforms</option>
                  <option value="drive">Drive Folders</option>
                </select>
              </div>

              {/* Sub-type — only shown for Tools & Sheets */}
              {formData.category === "tools" && (
                <div>
                  <label className="block font-semibold mb-1">Type</label>
                  <div className="flex gap-2">
                    {(["tool", "portal", "sheet"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setFormData({ ...formData, subType: t })}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors capitalize ${
                          formData.subType === t
                            ? "bg-[#1a73e8] text-white border-[#1a73e8]"
                            : isLight
                            ? "bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100"
                            : "bg-[#111] border-[#333] text-[#aaa] hover:bg-[#1a1a1a]"
                        }`}
                      >
                        {t === "portal" ? "Portal / Website" : t === "sheet" ? "Sheet" : "Tool"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Company / group — sheets only: files the sheet under a heading in the Sheets column */}
              {formData.category === "tools" && formData.subType === "sheet" && (() => {
                const known = orderedGroups(["General", ...GROUP_PRIORITY, ...externalLinks.filter((l) => l.category === "tools" && getSubType(l) === "sheet").map(groupOf)]);
                const field = `w-full ${isLight ? "bg-slate-50 border-slate-300" : "bg-[#0d111a] border-[#333]"} border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`;
                return (
                  <div>
                    <label className="block font-semibold mb-1">Company / Group</label>
                    <select
                      value={newGroupMode ? "__new__" : known.includes(formData.group) ? formData.group : "General"}
                      onChange={(e) => {
                        if (e.target.value === "__new__") { setNewGroupMode(true); setFormData({ ...formData, group: "" }); }
                        else { setNewGroupMode(false); setFormData({ ...formData, group: e.target.value }); }
                      }}
                      className={field}
                    >
                      {known.map((g) => <option key={g} value={g}>{g}</option>)}
                      <option value="__new__">+ New group…</option>
                    </select>
                    {newGroupMode && (
                      <input
                        type="text"
                        autoFocus
                        placeholder="New group name, e.g. 4YR Payroll"
                        value={formData.group}
                        onChange={(e) => setFormData({ ...formData, group: e.target.value })}
                        className={`${field} mt-2`}
                      />
                    )}
                    <p className={`mt-1 text-[10px] ${isLight ? "text-slate-400" : "text-[#666]"}`}>Sheets are listed under their group in the Sheets column. You can also drag a sheet onto another group.</p>
                  </div>
                );
              })()}

              <div>
                <label className="block font-semibold mb-1">Title / Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Master Financial Sheet / QuickBooks / AP Receipts"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={`w-full ${isLight ? "bg-slate-50 border-slate-300" : "bg-[#0d111a] border-[#333]"} border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">URL / Link *</label>
                <input
                  type="url"
                  required
                  placeholder="https://..."
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  className={`w-full ${isLight ? "bg-slate-50 border-slate-300" : "bg-[#0d111a] border-[#333]"} border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Notes / Description (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Brief summary or purpose..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className={`w-full ${isLight ? "bg-slate-50 border-slate-300" : "bg-[#0d111a] border-[#333]"} border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#1a73e8]`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Badge Color</label>
                <div className="flex items-center gap-2">
                  {["#1a73e8", "#7c3aed", "#16a34a", "#f59e0b", "#d81b60", "#0891b2", "#475569"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormData({ ...formData, color: c })}
                      className={`w-6 h-6 rounded-full border-2 ${formData.color === c ? "border-white scale-110 shadow-md" : "border-transparent opacity-80 hover:opacity-100"}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1a2235]">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${isLight ? "bg-slate-100 hover:bg-slate-200 text-slate-700" : "bg-[#222] hover:bg-[#2e2e2e] text-slate-300"}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg font-semibold bg-[#1a73e8] hover:bg-[#1557b0] text-white"
                >
                  {editingItem ? "Save Changes" : "Add to Space"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRIVE FOLDER VIEWER */}
      {viewingDriveFolder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md">
          <div className={`w-full max-w-5xl h-[88vh] ${isLight ? "bg-white text-slate-900" : "bg-[#141414] text-white"} border ${isLight ? "border-slate-200" : "border-[#333]"} rounded-2xl shadow-2xl flex flex-col overflow-hidden`}>
            <div className={`flex items-center justify-between px-5 py-3 border-b ${isLight ? "bg-slate-50 border-slate-200" : "bg-[#1c1c1c] border-[#2d2d2d]"} shrink-0`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-amber-500/20 text-amber-500">
                  <Folder className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{viewingDriveFolder.name}</h3>
                  <p className="text-[11px] text-gray-400 truncate">{viewingDriveFolder.url}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={viewingDriveFolder.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1a73e8] text-white text-xs font-semibold hover:bg-[#1557b0]"
                >
                  <span>Open in Drive</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button onClick={() => setViewingDriveFolder(null)} className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-black relative">
              {extractDriveFolderId(viewingDriveFolder.url) ? (
                <iframe
                  src={`https://drive.google.com/embeddedfolderview?id=${extractDriveFolderId(viewingDriveFolder.url)}#list`}
                  className="w-full h-full border-0"
                  title={`Embedded Drive Folder - ${viewingDriveFolder.name}`}
                />
              ) : (
                <iframe
                  src={viewingDriveFolder.url}
                  className="w-full h-full border-0"
                  title={`Embedded Drive View - ${viewingDriveFolder.name}`}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
