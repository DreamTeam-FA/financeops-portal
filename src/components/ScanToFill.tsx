/**
 * ScanToFill — compact inline scanner used inside modals.
 * Shows a small drop zone; on successful scan calls onFill(data, file) and collapses.
 * The original File is passed alongside extracted data so callers can upload to Drive.
 * Stays collapsed unless resetKey changes (parent can force a reset).
 */
import React, { useState, useRef, useCallback, useEffect } from "react";
import { ScanLine, Loader2, AlertCircle, X } from "lucide-react";
import { bumpGeminiCounter } from "../utils/geminiCounter";

type ScanType = "invoice" | "timesheet";

/** The scan does not need a 12-megapixel phone photo: send a smaller copy (longest side 1800px, JPEG) so the upload and
 *  the AI read are fast. Only the copy sent for scanning shrinks — the original file is still what gets saved to Drive. */
const SCAN_MAX_SIDE = 1800;
const SCAN_SHRINK_ABOVE_BYTES = 300 * 1024;
async function prepareForScan(file: File): Promise<{ base64: string; mimeType: string }> {
  const readBase64 = (blob: Blob) => new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = () => rej(new Error("Could not read the file. Please try again."));
    r.readAsDataURL(blob);
  });
  const original = async () => ({ base64: await readBase64(file), mimeType: file.type || "image/jpeg" });
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml" || file.size <= SCAN_SHRINK_ABOVE_BYTES) return original();
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as any);
    const scale = Math.min(1, SCAN_MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return original();
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); // PNGs with transparency would turn black as JPEG
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob: Blob | null = await new Promise(res => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return original(); // never send something bigger than the original
    return { base64: await readBase64(blob), mimeType: "image/jpeg" };
  } catch { return original(); }
}

const SCAN_TIMEOUT_MS = 75_000;

interface Props {
  type: ScanType;
  isLight: boolean;
  /** Called with (extracted data, original File) once scan succeeds */
  onFill: (data: any, file: File) => void;
  /** Changing this resets the component back to the drop zone */
  resetKey?: number;
}

export const ScanToFill: React.FC<Props> = ({ type, isLight, onFill, resetKey }) => {
  const [state, setState] = useState<"idle" | "scanning" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [secs, setSecs] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  // Elapsed seconds while scanning, so a slow scan looks like progress instead of a frozen spinner.
  useEffect(() => {
    if (state !== "scanning") return;
    const t = setInterval(() => setSecs(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);
  const prevKey = useRef(resetKey);
  // Track current request so a reset mid-scan doesn't inject stale data
  const reqSeqRef = useRef(0);

  // Reset when resetKey changes
  if (resetKey !== prevKey.current) {
    prevKey.current = resetKey;
    reqSeqRef.current++; // invalidate any in-flight scan
    if (done) setDone(false);
    if (state !== "idle") setState("idle");
    setError(null);
  }

  const endpoint = type === "invoice" ? "/api/invoice/scan" : "/api/timesheet/scan";

  const processFile = useCallback(async (file: File) => {
    const isAccepted = file.type.startsWith("image/") || file.type === "application/pdf";
    if (!isAccepted) {
      setError("Unsupported file type. Please drop an image or PDF.");
      setState("error");
      return;
    }
    setError(null);
    setState("scanning");
    setSecs(0);
    const mySeq = ++reqSeqRef.current;

    {
      let prepared: { base64: string; mimeType: string };
      try { prepared = await prepareForScan(file); }
      catch (err: any) {
        if (reqSeqRef.current !== mySeq) return;
        setState("error");
        setError(err?.message || "Could not read the file. Please try again.");
        return;
      }
      if (reqSeqRef.current !== mySeq) return; // reset happened — discard
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), SCAN_TIMEOUT_MS);
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: prepared.base64, mimeType: prepared.mimeType }),
          signal: ctl.signal,
        });
        clearTimeout(timer);
        if (reqSeqRef.current !== mySeq) return; // reset happened mid-fetch

        const text = await resp.text();
        let json: any = null;
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }

        if (!resp.ok || !json || !json.ok) {
          setState("error");
          // Server always sends { error: "Vision API error", details: <actual reason> } on
          // failure — details is the useful part (e.g. a rate-limit or quota message from the
          // underlying API), but it was being shadowed since `error` is always that same
          // generic literal and came first in this fallback chain.
          const errMsg = json?.details || json?.error || (resp.status === 413 ? "File is too large (max 50MB)" : `Scan failed (${resp.status})`);
          setError(errMsg);
        } else {
          const data = type === "invoice" ? json.invoice : json.timesheet;
          bumpGeminiCounter(type === "invoice" ? "invoice" : "timesheet");
          onFill(data, file); // ← pass the original file too
          setDone(true);
          setState("idle");
        }
      } catch (err: any) {
        clearTimeout(timer);
        if (reqSeqRef.current !== mySeq) return;
        setState("error");
        setError(err?.name === "AbortError" ? "The scan is taking too long. Try again, or fill the bill in by hand." : (err?.message || "Network error"));
      }
    }
  }, [endpoint, type, onFill]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = "";
  };

  if (done) return null;

  const accent = type === "invoice" ? "#1a73e8" : "#16a34a";
  const label  = type === "invoice" ? "Scan bill to auto-fill" : "Scan timesheet to auto-fill";

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onClick={() => state === "idle" && inputRef.current?.click()}
      className={[
        "relative flex items-center gap-2.5 rounded-lg border border-dashed px-3 py-2.5 cursor-pointer transition-all text-xs select-none",
        state === "scanning" ? "opacity-70 cursor-default" : "hover:opacity-90",
        isLight
          ? "border-slate-300 bg-slate-50 hover:border-[var(--accent)] text-slate-600"
          : "border-[#1e2a3a] bg-[#0a1220] hover:border-[var(--accent)] text-[#8099b8]",
      ].join(" ")}
      style={{ "--accent": accent } as React.CSSProperties}
    >
      <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onFileChange} />

      {state === "scanning" ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: accent }} />
      ) : (
        <ScanLine className="w-4 h-4 shrink-0" style={{ color: accent }} />
      )}

      <span className="font-semibold" style={{ color: accent }}>
        {state === "scanning" ? `Scanning… ${secs}s` : label}
      </span>

      {state === "idle" && (
        <span className={`ml-auto text-[10px] ${isLight ? "text-slate-400" : "text-[#556]"}`}>
          drop or click · image or PDF
        </span>
      )}

      {state === "error" && error && (
        <span className="ml-auto flex items-center gap-1 text-red-400 text-[10px]">
          <AlertCircle className="w-3 h-3" /> {error}
          <button
            onClick={(e) => { e.stopPropagation(); setState("idle"); setError(null); }}
            className="ml-1 opacity-60 hover:opacity-100"
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      )}
    </div>
  );
};
