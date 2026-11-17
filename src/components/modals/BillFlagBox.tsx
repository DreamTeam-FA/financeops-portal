import React, { useState } from "react";
import { Flag, Check, RotateCcw, Pencil, Trash2 } from "lucide-react";
import type { APBill, BillFlag } from "../../types";
import { useFinance } from "../../context/FinanceContext";
import { FLAG_REASONS } from "../../utils/billFlags";

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

/** Small chip for a bill row: the open flag's reason, or "Resolved". Renders nothing for an unflagged bill. */
export const BillFlagChip: React.FC<{ flag?: BillFlag }> = ({ flag }) => {
  if (!flag) return null;
  const open = flag.status === "open";
  return (
    <span
      title={open ? `Flagged by ${flag.flaggedBy}: ${flag.reason}` : "Flag resolved"}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border max-w-[150px] ${
        open ? "bg-rose-100 text-rose-700 border-rose-200" : "bg-emerald-100 text-emerald-700 border-emerald-200"
      }`}
    >
      {open ? <Flag className="w-3 h-3 shrink-0" /> : <Check className="w-3 h-3 shrink-0" />}
      <span className="truncate">{open ? flag.reason : "Resolved"}</span>
    </span>
  );
};

/** Button for the bill's action bar. */
export const BillFlagButton: React.FC<{ bill: APBill; isLight: boolean; onClick: () => void }> = ({ bill, isLight, onClick }) => {
  const { getBillFlag } = useFinance() as any;
  const flag = getBillFlag(bill);
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-all hover:opacity-90 border ${
        isLight ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100" : "bg-rose-900/20 text-rose-400 border-rose-800/40 hover:bg-rose-900/30"
      }`}
    >
      <Flag className="w-3.5 h-3.5" />
      Flag
      {flag &&flag.comments.length > 0 && <span className="text-[10px] font-bold opacity-80">· {flag.comments.length}</span>}
    </button>
  );
};

const ReasonPicker: React.FC<{
  isLight: boolean; reason: string; setReason: (v: string) => void; other: string; setOther: (v: string) => void;
}> = ({ isLight, reason, setReason, other, setOther }) => {
  const field = `w-full px-2.5 py-1.5 rounded-lg border text-[12px] focus:outline-none focus:ring-2 focus:ring-rose-500/30 ${
    isLight ? "bg-white border-slate-200 text-slate-800" : "bg-[#0d0d0d] border-[#333] text-white"
  }`;
  return (
    <div className="flex flex-col gap-1.5">
      <select value={reason} onChange={e => setReason(e.target.value)} className={field}>
        {FLAG_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
      {reason === "Other" && (
        <input value={other} onChange={e => setOther(e.target.value)} placeholder="Describe the reason" className={field} />
      )}
    </div>
  );
};

/**
 * The "Flag and comments" box shown inside a bill's detail. Hidden for an unflagged bill until the Flag button is
 * pressed (formOpen). Anyone can flag, comment, resolve and reopen.
 */
export const BillFlagBox: React.FC<{ bill: APBill; isLight: boolean; formOpen: boolean; onCloseForm: () => void }> = ({ bill, isLight, formOpen, onCloseForm }) => {
  const { getBillFlag, flagBill, addBillFlagComment, editBillFlagComment, deleteBillFlagComment, setBillFlagStatus, removeBillFlag, setBillFlagReason, showConfirm } = useFinance() as any;
  const flag: BillFlag | undefined = getBillFlag(bill);

  const [reason, setReason] = useState(FLAG_REASONS[0]);
  const [other, setOther] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [err, setErr] = useState("");

  if (!flag && !formOpen) return null;

  const shell = `rounded-xl border p-3 flex flex-col gap-2 ${isLight ? "bg-rose-50/40 border-rose-200" : "bg-[#1a1114] border-rose-900/40"}`;
  const label = `text-[9px] font-bold uppercase tracking-wider flex items-center gap-1 ${isLight ? "text-slate-400" : "text-[#777]"}`;
  const area = `w-full px-2.5 py-1.5 rounded-lg border text-[12px] resize-none focus:outline-none focus:ring-2 focus:ring-rose-500/30 ${
    isLight ? "bg-white border-slate-200 text-slate-800" : "bg-[#0d0d0d] border-[#333] text-white"
  }`;
  const ghost = `px-3 py-1.5 rounded-lg border text-[12px] font-semibold flex items-center gap-1.5 ${
    isLight ? "border-slate-200 text-slate-600 hover:bg-slate-100" : "border-[#333] text-[#aaa] hover:bg-[#1a1a1a]"
  }`;
  const pickedReason = () => (reason === "Other" ? other.trim() : reason);

  // ── New flag form ──
  if (!flag) {
    const submit = () => {
      const r = pickedReason();
      if (!r) { setErr("Describe the reason"); return; }
      flagBill(bill, r, note);
      setNote(""); setOther(""); setReason(FLAG_REASONS[0]); setErr(""); onCloseForm();
    };
    return (
      <div className={shell}>
        <p className={label}><Flag className="w-3 h-3" /> Flag this bill</p>
        <ReasonPicker isLight={isLight} reason={reason} setReason={v => { setReason(v); setErr(""); }} other={other} setOther={v => { setOther(v); setErr(""); }} />
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Add a comment (optional)" className={area} />
        {err && <p className="text-[11px] text-red-500 font-semibold">{err}</p>}
        <div className="flex gap-2">
          <button onClick={submit} className="px-3 py-1.5 rounded-lg text-[12px] font-bold text-white bg-rose-600 hover:bg-rose-700 flex items-center gap-1.5">
            <Flag className="w-3.5 h-3.5" /> Flag invoice
          </button>
          <button onClick={() => { setErr(""); onCloseForm(); }} className={ghost}>Cancel</button>
        </div>
      </div>
    );
  }

  // ── Existing flag: reason, thread, resolve ──
  const open = flag.status === "open";
  const startEdit = () => {
    if (FLAG_REASONS.includes(flag.reason)) { setReason(flag.reason); setOther(""); } else { setReason("Other"); setOther(flag.reason); }
    setErr(""); setEditing(true);
  };
  const saveReason = () => {
    const r = pickedReason();
    if (!r) { setErr("Describe the reason"); return; }
    setBillFlagReason(flag.id, r); setEditing(false); setErr("");
  };
  const send = () => {
    if (!note.trim()) { setErr("Write a comment first"); return; }
    addBillFlagComment(flag.id, note); setNote(""); setErr("");
  };
  return (
    <div className={shell}>
      <div className="flex items-center justify-between gap-2">
        <p className={label}><Flag className="w-3 h-3" /> Flag and comments</p>
        <BillFlagChip flag={flag} />
      </div>
      {editing ? (
        <div className="flex flex-col gap-1.5">
          <ReasonPicker isLight={isLight} reason={reason} setReason={v => { setReason(v); setErr(""); }} other={other} setOther={v => { setOther(v); setErr(""); }} />
          <div className="flex gap-2">
            <button onClick={saveReason} className="px-3 py-1 rounded-lg text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700">Save reason</button>
            <button onClick={() => { setEditing(false); setErr(""); }} className={`${ghost} !py-1 !text-[11px]`}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className={`text-[12px] ${isLight ? "text-slate-600" : "text-slate-300"}`}>
          <span className="font-semibold">{flag.reason}</span>
          <span className={isLight ? "text-slate-400" : "text-[#777]"}> · flagged by {flag.flaggedBy} · {fmtWhen(flag.flaggedAt)}</span>
          <button onClick={startEdit} className="ml-2 inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline" title="Change the reason">
            <Pencil className="w-3 h-3" /> Edit
          </button>
        </p>
      )}
      {flag.comments.length > 0 && (
        <div className="flex flex-col">
          {flag.comments.map(c => (
            <div key={c.id} className={`border-t py-1.5 ${isLight ? "border-rose-100" : "border-rose-900/30"}`}>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="font-bold">{c.author}</span>
                <span className={isLight ? "text-slate-400" : "text-[#777]"}>{fmtWhen(c.at)}{c.editedAt ? " · edited" : ""}</span>
                {editId !== c.id && (
                  <span className="ml-auto flex items-center gap-1">
                    <button onClick={() => { setEditId(c.id); setEditText(c.text); setErr(""); }} title="Edit comment" aria-label="Edit comment"
                      className={`p-1 rounded ${isLight ? "text-slate-400 hover:text-rose-600 hover:bg-rose-100" : "text-[#777] hover:text-rose-400 hover:bg-white/5"}`}>
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button onClick={() => showConfirm("Delete this comment?", () => deleteBillFlagComment(flag.id, c.id))} title="Delete comment" aria-label="Delete comment"
                      className={`p-1 rounded ${isLight ? "text-slate-400 hover:text-red-600 hover:bg-red-100" : "text-[#777] hover:text-red-400 hover:bg-white/5"}`}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
              {editId === c.id ? (
                <div className="flex flex-col gap-1.5 mt-1">
                  <textarea value={editText} onChange={e => { setEditText(e.target.value); setErr(""); }} rows={2} className={area} />
                  <div className="flex gap-2">
                    <button
                      onClick={() => { if (!editText.trim()) { setErr("A comment can't be empty. Delete it instead."); return; } editBillFlagComment(flag.id, c.id, editText); setEditId(null); setErr(""); }}
                      className="px-3 py-1 rounded-lg text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700">Save</button>
                    <button onClick={() => { setEditId(null); setErr(""); }} className={`${ghost} !py-1 !text-[11px]`}>Cancel</button>
                  </div>
                </div>
              ) : (
                <p className={`text-[12px] whitespace-pre-wrap break-words ${isLight ? "text-slate-700" : "text-slate-200"}`}>{c.text}</p>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-start">
        <textarea value={note} onChange={e => { setNote(e.target.value); setErr(""); }} rows={1} placeholder="Write a comment" className={`${area} flex-1`} />
        <button onClick={send} className={ghost}>Comment</button>
      </div>
      {err && <p className="text-[11px] text-red-500 font-semibold">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setBillFlagStatus(flag.id, open ? "resolved" : "open")} className={ghost}>
          {open ? <><Check className="w-3.5 h-3.5" /> Resolve</> : <><RotateCcw className="w-3.5 h-3.5" /> Reopen</>}
        </button>
        <button onClick={() => showConfirm("Remove this flag? Use this when the bill was flagged by mistake and needs no resolution.", () => removeBillFlag(flag.id))}
          className={ghost} title="Take the flag off this bill (flagged by mistake)">
          <Trash2 className="w-3.5 h-3.5" /> Remove flag
        </button>
      </div>
    </div>
  );
};
