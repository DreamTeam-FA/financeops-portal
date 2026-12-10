/** Month-End Close card: mirrors Toast / CPRO Monthly / the weekly reports, bank statements check, due the 7th. */
import { describe, expect, it } from "vitest";
import {
  AUTO_PREFIX, bankStatementsFromGrid, cycleStatus, cycleView, cyclesAround, relatedCycles,
  dueTodayReports, isDueThisWeek, plannedCalendarEvents, reportById, reminderItems, reminderTasks, stepStates, toPht, type CheckRow,
} from "../../src/services/reportTrackerService";

const NOW = Date.UTC(2026, 9, 16, 4, 0); // Fri Oct 16 2026, noon PHT
const close = cycleView("close", NOW).active;
const rep = reportById("close");
const row = (done: boolean): CheckRow => ({ done, at: "2026-10-10T00:00:00Z", by: "x", evidence: "" });

describe("close cycle", () => {
  it("opens the 1st for the previous month and is due the 7th", () => {
    expect(close.periodKey).toBe("close:2026-09");
    expect(close.label).toBe("September 2026 close (numbers for Sep 1–30)");
    const o = toPht(close.windowStart), d = toPht(close.deadline);
    expect([o.m, o.d, d.m, d.d]).toEqual([10, 1, 10, 7]);
  });
  it("mirrors Toast, CPRO Monthly and the weekly reports of the month", () => {
    const keys = relatedCycles(close).map(c => c.periodKey);
    expect(keys).toEqual(["toast:2026-09", "shamrock:2026-09", "cprom:2026-09", "cprow:2026-09-07", "cprow:2026-09-14", "cprow:2026-09-21", "cprow:2026-09-28", "fta:2026-09-07", "fta:2026-09-14", "fta:2026-09-21", "fta:2026-09-28", "toastpay:2026-09-11", "toastpay:2026-09-25"]);
  });
});

describe("close steps", () => {
  const flatDone = (keys: string[]) => Object.fromEntries(keys.map(k => [k, true]));
  it("follow the other cards and the bank check", () => {
    const checks = flatDone([
      "toast:2026-09|auto:run", "toast:2026-09|micah", "shamrock:2026-09|raw", "shamrock:2026-09|micah", "cprom:2026-09|auto:run", "cprom:2026-09|auto:alltime", "cprom:2026-09|auto:adspend",
      "cprom:2026-09|webstorage", "cprom:2026-09|payout", "cprom:2026-09|dashboard", "cprom:2026-09|micah",
      ...["09-07", "09-14", "09-21", "09-28"].flatMap(d => ["auto:run", "auto:alltime", "sheet", "dashboard", "tonie"].map(k => `cprow:2026-${d}|${k}`)),
      ...["09-07", "09-14", "09-21", "09-28"].flatMap(d => ["auto:run", "auto:invoice", "monica", "checked", "mark", "approved", "client"].map(k => `fta:2026-${d}|${k}`)),
      ...["09-11", "09-25"].flatMap(d => ["download", "raw", "verify", "cleanup", "micah"].map(k => `toastpay:2026-${d}|${k}`)),
    ]);
    const st = stepStates(rep, close, { bank: { state: "ok" } }, checks, undefined, {});
    expect(Object.entries(st).filter(([, v]) => v !== "done").map(([k]) => k)).toEqual(["final"]);
    expect(cycleStatus(rep, close, st, Date.UTC(2026, 9, 5, 4, 0))).toBe("progress");
  });
  it("final tick implies everything else; nothing done = open/unknown only", () => {
    const st = stepStates(rep, close, undefined, { [`${close.periodKey}|final`]: true }, undefined, {});
    expect(rep.steps.every(s => st[s.key] === "done")).toBe(true);
    expect(cycleStatus(rep, close, st, NOW)).toBe("done");
  });
  it("past the 7th with the bank check open is overdue", () => {
    const st = stepStates(rep, close, { bank: { state: "no" } }, {}, undefined, {});
    expect(cycleStatus(rep, close, st, close.deadline + 86_400_000)).toBe("overdue");
  });
  it("pop-up lists only the close card's own steps (mirrored ones belong to their own cards)", () => {
    const items = reminderItems(NOW, { [`${close.periodKey}|final`]: { ...row(false), evidence: "" } }, { [close.periodKey]: { bank: { state: "no" } } });
    const it = items.find(i => i.rep.id === "close");
    if (it) expect(it.pending.map(p => p.key).every(k => !reportById("close").steps.find(s => s.key === k)!.from)).toBe(true);
  });
});

describe("CPRO Weekly needs every week of the month", () => {
  it("3 of 4 weeks keeps the step open", () => {
    const wk = (d: string) => ["auto:run", "auto:alltime", "sheet", "dashboard", "tonie"].map(k => [`cprow:2026-${d}|${k}`, true] as const);
    const three = Object.fromEntries(["09-07", "09-14", "09-21"].flatMap(wk));
    expect(stepStates(rep, close, undefined, three, undefined, {}).cprow_weeks).toBe("open");
    expect(stepStates(rep, close, undefined, { ...three, ...Object.fromEntries(wk("09-28")) }, undefined, {}).cprow_weeks).toBe("done");
  });
});

describe("FTA needs every week of the month", () => {
  const wk = (d: string) => ["auto:run", "auto:invoice", "monica", "checked", "mark", "approved", "client"].map(k => [`fta:2026-${d}|${k}`, true] as const);
  it("3 of 4 weeks keeps it open; a skipped (school break) week counts as done", () => {
    const three = Object.fromEntries(["09-07", "09-14", "09-21"].flatMap(wk));
    expect(stepStates(rep, close, undefined, three, undefined, {}).fta_weeks).toBe("open");
    expect(stepStates(rep, close, undefined, { ...three, "fta:2026-09-28|skip": true }, undefined, {}).fta_weeks).toBe("done");
    expect(stepStates(rep, close, undefined, { ...three, ...Object.fromEntries(wk("09-28")) }, undefined, {}).fta_weeks).toBe("done");
  });
});

describe("Toast Payroll Audit needs every bi-weekly pay period of the month", () => {
  const per = (d: string) => ["download", "raw", "verify", "cleanup", "micah"].map(k => [`toastpay:2026-${d}|${k}`, true] as const);
  it("a pay period belongs to the month its date falls in (Sep close: Sep 11 and Sep 25); one open keeps the row open; a skipped period counts as done", () => {
    const one = Object.fromEntries(per("09-11"));
    expect(stepStates(rep, close, undefined, one, undefined, {}).toastpay_periods).toBe("open");
    expect(stepStates(rep, close, undefined, { ...one, "toastpay:2026-09-25|skip": true }, undefined, {}).toastpay_periods).toBe("done");
    expect(stepStates(rep, close, undefined, { ...one, ...Object.fromEntries(per("09-25")) }, undefined, {}).toastpay_periods).toBe("done");
  });
  it("the October close covers Oct 9 and Oct 23 (every 14 days from Nov 20)", () => {
    const oct = cycleView("close", Date.UTC(2026, 10, 10, 4, 0)).active; // Tue Nov 10: the October close is active
    expect(relatedCycles(oct).filter(c => c.reportId === "toastpay").map(c => c.periodKey)).toEqual(["toastpay:2026-10-09", "toastpay:2026-10-23"]);
  });
});

describe("Tebra is no longer part of the close", () => {
  it("has no MSDx row and no Tebra cycles", () => {
    expect(rep.steps.some(s => s.key === "msdx")).toBe(false);
    expect(relatedCycles(close).some(c => String(c.reportId) === "tebra")).toBe(false);
  });
});

describe("bank statements check", () => {
  it("does not count E1, 4G or 4YR", () => {
    const g = [["2026-09", "E1", "ONB 1716", "Monthly", "", "", "", false, "", "2026-09-28", ""], ["2026-09", "4YR", "Chase", "Monthly", "", "", "", false, "", "2026-09-28", ""], ["2026-09", "Ruby's", "Chase", "Monthly", "", "", "", true, "", "2026-09-28", ""]];
    expect(bankStatementsFromGrid(g, { y: 2026, m: 9 }).state).toBe("ok");
  });
  const r = (bank: string, dl: any, cut: string, k = "") => ["2026-09", "Ruby's", bank, "Monthly", "", "", "", dl, "", cut, k];
  const month = { y: 2026, m: 9 };
  it("all downloaded → ok; ignores deleted / other months", () => {
    const g = [r("A", true, "2026-09-28"), r("B", "TRUE", "2026-09-30"), r("C", false, "2026-09-15", "DELETED x"), r("D", false, "2026-10-28")];
    expect(bankStatementsFromGrid(g, month).state).toBe("ok");
  });
  it("one not downloaded → no, names the bank", () => {
    const g = [r("A", true, "2026-09-28"), r("B", false, "2026-09-30")];
    const out = bankStatementsFromGrid(g, month);
    expect(out.state).toBe("no");
    expect(out.detail).toContain("B");
  });
  it("nothing tracked → unknown, never red", () => {
    expect(bankStatementsFromGrid([], month).state).toBe("unknown");
  });
});

describe("calendar", () => {
  it("adds an opens and a due event for the close", () => {
    const ev = plannedCalendarEvents(Date.UTC(2026, 9, 25), 20).filter(e => e.title.includes("Month-End Close"));
    expect(ev.map(e => e.date)).toEqual(["2026-11-01", "2026-11-07"]);
  });
});

void AUTO_PREFIX; void cyclesAround;

describe("review tasks follow their step", () => {
  const ck = (done: boolean) => ({ done, at: "", by: "x", evidence: "" });
  it("hides a Slack-check review task once its step is ticked", () => {
    const tasks = [{ id: "rev-toast:2026-10-micah", title: "Slack check needs review", due: "", done: false, notes: "" }];
    expect(reminderTasks(tasks, {}).length).toBe(1);
    expect(reminderTasks(tasks, { "toast:2026-10|micah": ck(true) }).length).toBe(0);
    expect(reminderTasks(tasks, { "toast:2026-10|micah": ck(false) }).length).toBe(1);
  });
  it("leaves ordinary tasks alone", () => {
    const tasks = [{ id: "t-abc", title: "Call bank", due: "", done: false, notes: "" }];
    expect(reminderTasks(tasks, { "t|abc": ck(true) }).length).toBe(1);
  });
});

describe("due-date notification for finished reports", () => {
  const ck = (done: boolean): CheckRow => ({ done, at: "", by: "x", evidence: "" });
  const NOW_FTA = Date.UTC(2026, 10, 10, 11, 30); // Tue Nov 10 2026, 7:30 PM PHT (FTA deadline day)
  const allFta: Record<string, CheckRow> = {};
  for (const k of ["auto:run", "monica", "checked", "auto:invoice", "mark", "approved", "client"]) allFta[`fta:2026-11-09|${k}`] = ck(true);
  it("lists a finished report on its due date", () => {
    const r = dueTodayReports(NOW_FTA, allFta).find(x => x.cycle.periodKey === "fta:2026-11-09");
    expect(r?.done).toBe(true);
  });
  it("marks it not done while a step is open", () => {
    const part = { ...allFta, "fta:2026-11-09|client": ck(false) };
    const r = dueTodayReports(NOW_FTA, part).find(x => x.cycle.periodKey === "fta:2026-11-09");
    expect(r?.done).toBe(false);
  });
  it("does not list it the next day", () => {
    const next = Date.UTC(2026, 10, 11, 4, 0); // Wed Nov 11 noon PHT
    expect(dueTodayReports(next, allFta).some(x => x.cycle.periodKey === "fta:2026-11-09")).toBe(false);
  });
});

describe("calendar events carry their period", () => {
  it("every planned event names its report period, and older runs are reachable with backDays", () => {
    const now = Date.UTC(2026, 10, 16, 14, 0); // Mon Nov 16 2026 10 PM PHT
    const day = plannedCalendarEvents(now);
    expect(day.length).toBeGreaterThan(0);
    expect(day.every(e => !!e.periodKey)).toBe(true);
    const back = plannedCalendarEvents(now, 0, 30);
    expect(back.some(e => e.periodKey === "fta:2026-11-09")).toBe(true);
    expect(day.some(e => e.periodKey === "fta:2026-11-09")).toBe(false);
  });
});

describe("this week and the due-day pop-up", () => {
  const MON = Date.UTC(2026, 10, 16, 14, 0); // Mon Nov 16 2026, 10 PM PHT
  it("a run due Tue/Wed of this week counts as due this week, one due next week does not", () => {
    const fta = cycleView("fta", MON).next!; // run Tue Nov 17, deadline 7 PM
    const nextWeek = cyclesAround("fta", MON).find(c => c.deadline > fta.deadline + 6 * 86400_000)!;
    expect(isDueThisWeek(fta, MON)).toBe(true);
    expect(isDueThisWeek(nextWeek, MON)).toBe(false);
  });
  it("does not remind before the due day", () => {
    // Tue Nov 17 2026, 6 AM PHT: FTA window is not open yet and the run is due later today, but a Wed run is not due yet
    const items = reminderItems(Date.UTC(2026, 10, 16, 22, 0), {});
    expect(items.every(i => toPht(i.cycle.deadline).d <= toPht(Date.UTC(2026, 10, 16, 22, 0)).d)).toBe(true);
  });
});

describe("review task follows a later ticked step", () => {
  const ck = (done: boolean, evidence = ""): CheckRow => ({ done, at: "", by: "x", evidence });
  const task = [{ id: "rev-fta:2026-12-07-checked", title: "Slack check needs review", due: "", done: false, notes: "" }];
  const slackRow = { "fta:2026-12-07|checked": ck(false, "REVIEW: invoice received") };
  it("stays while nothing later is ticked", () => {
    expect(reminderTasks(task, slackRow).length).toBe(1);
  });
  it("disappears once a later step (Mark emailed) is ticked on that run", () => {
    expect(reminderTasks(task, { ...slackRow, "fta:2026-12-07|mark": ck(true) }).length).toBe(0);
  });
  it("a different run's tick does not hide it", () => {
    expect(reminderTasks(task, { ...slackRow, "fta:2026-11-30|mark": ck(true) }).length).toBe(1);
  });
});
