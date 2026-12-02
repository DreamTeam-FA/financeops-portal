/**
 * Report Tracker — unit tests for the schedule / status / auto-check logic.
 * Pure functions only (no network). Run: npx vitest run tests/unit
 */
import { describe, it, expect } from "vitest";
import {
  adSpendFromGrid, cycleStatus, cycleView, fmtPht, fromPht, historyRows, isoDate, latestDateIn, plannedCalendarEvents,
  REPORTS, reportById, toastPayrollRawFromCol, toastPayrollCleanup, shamrockRawFromGrid, relatedCycles, stepStates, stepStatesEx, explicitUnticks, allTimeFromGrid, uploadFromChangeLog, tebraDataChecks, reminderItems, reminderTasks, draftNotes, weeklyTabTotal, sheetCheckWeekly, hubWeekPresent, webStorageTabTitles, payoutRowsPresent, toPht, cyclesAround, weekendShift, amazonTabMatches,
} from "../../src/services/reportTrackerService";

// Thu Oct 1, 2026 3:10 PM PHT  (= 07:10 UTC)
const THU_OCT1 = Date.UTC(2026, 9, 1, 7, 10);

describe("Philippine time helpers", () => {
  it("round-trips PHT wall clock", () => {
    const ms = fromPht(2026, 9, 29, 17, 0);
    expect(new Date(ms).toISOString()).toBe("2026-09-29T09:00:00.000Z");
    expect(toPht(ms)).toMatchObject({ y: 2026, m: 9, d: 29, hh: 17, mm: 0, dow: 2 });
  });
  it("formats", () => expect(fmtPht(fromPht(2026, 10, 6, 17, 0))).toBe("Tue, Oct 6, 5:00 PM"));
});

describe("cycles on Thu Oct 1, 2026 (PHT)", () => {
  it("FTA: active = Tue Sep 29 (Monday tab 09/28/2026), next = Tue Oct 6", () => {
    const v = cycleView("fta", THU_OCT1);
    expect(v.active.tabName).toBe("09/28/2026");
    expect(v.active.periodKey).toBe("fta:2026-09-28");
    expect(isoDate(toPht(v.active.windowStart))).toBe("2026-09-29");
    expect(toPht(v.active.windowStart).hh).toBe(17);
    expect(isoDate(toPht(v.next!.windowStart))).toBe("2026-10-06");
  });
  it("CPRO weekly: active = Mon Sep 28 run for Sun 09/20 – Sat 09/26, next = Mon Oct 5", () => {
    const v = cycleView("cprow", THU_OCT1);
    expect(v.active.tabName).toBe("09/20-09/26");
    expect(isoDate(toPht(v.active.windowStart))).toBe("2026-09-28");
    expect(isoDate(toPht(v.next!.windowStart))).toBe("2026-10-05");
    expect(v.next!.tabName).toBe("09/27-10/03");
    expect(toPht(v.next!.deadline).hh).toBe(19);
  });
  it("CPRO monthly: active = Sep 3 run for August; next = Oct 3 run for September (deadline Oct 6)", () => {
    const v = cycleView("cprom", THU_OCT1);
    expect(v.active.tabName).toBe("AUGUST 1-31,2026");
    expect(v.active.month).toMatchObject({ y: 2026, m: 8, lastDay: 31 });
    expect(v.next!.tabName).toBe("SEPTEMBER 1-30,2026");
    expect(v.next!.periodKey).toBe("cprom:2026-09");
    expect(isoDate(toPht(v.next!.windowStart))).toBe("2026-10-03");
    expect(isoDate(toPht(v.next!.deadline))).toBe("2026-10-06");
  });
  it("Toast Recon: active = Sep 4 run for August; next starts Oct 4 for September", () => {
    const v = cycleView("toast", THU_OCT1);
    expect(v.active.periodKey).toBe("toast:2026-08");
    expect(v.next!.periodKey).toBe("toast:2026-09");
    expect(isoDate(toPht(v.next!.windowStart))).toBe("2026-10-04");
    expect(isoDate(toPht(v.next!.deadline))).toBe("2026-10-05");
  });
  it("handles year rollover (Jan run covers December)", () => {
    const jan4 = fromPht(2027, 1, 4, 10);
    expect(cycleView("toast", jan4).active.periodKey).toBe("toast:2026-12");
    expect(cycleView("cprom", fromPht(2027, 1, 3, 18)).active.tabName).toBe("DECEMBER 1-31,2026");
  });
  it("CPRO weekly tab name crosses month/year boundaries correctly", () => {
    const v = cycleView("cprow", fromPht(2027, 1, 4, 18)); // Mon Jan 4 2027 → Sun Dec 27 – Sat Jan 2
    expect(v.active.tabName).toBe("12/27-01/02");
  });
});

describe("status rules", () => {
  const fta = reportById("fta");
  const view = cycleView("fta", THU_OCT1).active;
  const allOpen = Object.fromEntries(fta.steps.map(s => [s.key, "open" as const]));

  it("FTA: script missing past the deadline → overdue", () => {
    expect(cycleStatus(fta, view, allOpen, view.deadline + 60_000)).toBe("overdue");
  });
  it("FTA: script missing inside the window → due", () => {
    expect(cycleStatus(fta, view, allOpen, view.windowStart + 60_000)).toBe("due");
  });
  it("FTA: script done, follow-ups open → in progress even after the window", () => {
    expect(cycleStatus(fta, view, { ...allOpen, run: "done" }, view.deadline + 86_400_000)).toBe("progress");
  });
  it("all steps done → done", () => {
    const done = Object.fromEntries(fta.steps.map(s => [s.key, "done" as const]));
    expect(cycleStatus(fta, view, done, view.deadline + 1)).toBe("done");
  });
  it("CPRO monthly: unfinished past the 6th deadline → overdue, even if the script ran", () => {
    const rep = reportById("cprom");
    const c = cycleView("cprom", fromPht(2026, 10, 7, 9)).active;
    const st = { ...Object.fromEntries(rep.steps.map(s => [s.key, "open" as const])), run: "done" as const };
    expect(c.periodKey).toBe("cprom:2026-09");
    expect(cycleStatus(rep, c, st, fromPht(2026, 10, 7, 9))).toBe("overdue");
    expect(cycleStatus(rep, c, st, fromPht(2026, 10, 5, 9))).toBe("progress");
  });
  it("CPRO monthly past the deadline: script ran + nothing tracked here → 'untracked', not overdue", () => {
    const rep = reportById("cprom");
    const c = cycleView("cprom", fromPht(2026, 10, 7, 9)).active;
    const autoDone = Object.fromEntries(rep.steps.map(s => [s.key, s.kind === "auto" ? "done" as const : "open" as const]));
    expect(cycleStatus(rep, c, autoDone, fromPht(2026, 10, 7, 9))).toBe("untracked");
    // you started ticking manual boxes here but didn't finish → real overdue
    expect(cycleStatus(rep, c, { ...autoDone, webstorage: "done" }, fromPht(2026, 10, 7, 9))).toBe("overdue");
    // an automatic step is genuinely missing (e.g. Ad Spend still $0.00) → overdue
    expect(cycleStatus(rep, c, { ...autoDone, adspend: "open" }, fromPht(2026, 10, 7, 9))).toBe("overdue");
    // can't read an auto step (unknown) → never claim overdue
    expect(cycleStatus(rep, c, { ...autoDone, adspend: "unknown" }, fromPht(2026, 10, 7, 9))).toBe("untracked");
  });
  it("Toast Recon past deadline: payouts landed + Micah not recorded → untracked; payouts missing → overdue", () => {
    const rep = reportById("toast");
    const c = cycleView("toast", fromPht(2026, 10, 7, 9)).active;
    expect(cycleStatus(rep, c, { run: "done", micah: "open" }, fromPht(2026, 10, 7, 9))).toBe("untracked");
    expect(cycleStatus(rep, c, { run: "open", micah: "open" }, fromPht(2026, 10, 7, 9))).toBe("overdue");
  });
  it("manual steps come from the Checks tab; auto steps from the sheet reads", () => {
    const c = cycleView("cprow", THU_OCT1).active;
    const rep = reportById("cprow");
    const s = stepStates(rep, c, { run: { state: "ok" }, alltime: { state: "no" } }, { [`${c.periodKey}|sheet`]: true });
    expect(s).toMatchObject({ run: "done", alltime: "done", sheet: "done", dashboard: "open", tonie: "open" }); // alltime implied by "sheet"
  });
  it("a later done step implies the earlier ones; an explicit untick wins; nothing earlier is implied by an earlier step", () => {
    const c = cycleView("cprow", THU_OCT1).active;
    const rep = reportById("cprow");
    const k = (s: string) => `${c.periodKey}|${s}`;
    const all = stepStatesEx(rep, c, { run: { state: "no" }, alltime: { state: "no" } }, { [k("tonie")]: true });
    expect(Object.values(all.states)).toEqual(["done", "done", "done", "done", "done"]);
    expect([...all.implied]).toEqual(["run", "alltime", "sheet", "dashboard"]);
    const unticked = stepStatesEx(rep, c, undefined, { [k("tonie")]: true, [k("sheet")]: false }, new Set([k("sheet")]));
    expect(unticked.states.sheet).toBe("open");
    expect(unticked.states.run).toBe("done");
    const first = stepStatesEx(rep, c, { run: { state: "ok" } }, {});
    expect(first.implied.size).toBe(0);
  });
  it("CPRO Monthly: Ad Spend / Website / Brand Payout do not imply each other, but each implies the script steps and the dashboard implies all three", () => {
    const c = cycleView("cprom", fromPht(2026, 10, 7, 9)).active;
    const rep = reportById("cprom");
    const k = (s: string) => `${c.periodKey}|${s}`;
    const a = stepStatesEx(rep, c, { run: { state: "no" }, alltime: { state: "no" }, adspend: { state: "no" } }, { [k("payout")]: true });
    expect(a.states).toMatchObject({ run: "done", alltime: "done", adspend: "open", webstorage: "open", payout: "done", dashboard: "open" });
    const b = stepStatesEx(rep, c, { run: { state: "no" }, alltime: { state: "no" }, adspend: { state: "no" } }, { [k("dashboard")]: true });
    expect(b.states).toMatchObject({ run: "done", alltime: "done", adspend: "done", webstorage: "done", payout: "done", dashboard: "done", micah: "open" });
  });
  it("explicitUnticks only counts human unticks, not Slack/auto evidence rows", () => {
    const c = cycleView("cprow", THU_OCT1).active;
    const u = explicitUnticks({
      [`${c.periodKey}|sheet`]: { done: false, at: "", by: "a@b.c", evidence: "" },
      [`${c.periodKey}|dashboard`]: { done: false, at: "", by: "slack-check", evidence: "REVIEW: x" },
      [`${c.periodKey}|auto:run`]: { done: false, at: "", by: "auto-check", evidence: "" },
    });
    expect([...u]).toEqual([`${c.periodKey}|sheet`]);
  });
  it("unknown auto results never count as done", () => {
    const c = cycleView("toast", THU_OCT1).active;
    expect(stepStates(reportById("toast"), c, undefined, {}).run).toBe("unknown");
  });
});

describe("Sales All Time reads the content, not the edit time", () => {
  const weekRows = [["10/04/2026-10/10/2026", "$1,606.05"], ["09/27/2026-10/03/2026", "$1,354.04"]];
  const wk = cycleView("cprow", fromPht(2026, 10, 13, 9)).active; // Oct 4 – Oct 10
  it("weekly range present with a total → ok", () => {
    expect(wk.rangeText).toBe("10/04/2026-10/10/2026");
    expect(allTimeFromGrid(weekRows, wk)).toMatchObject({ state: "ok" });
  });
  it("range missing → no; range with a blank total → no", () => {
    expect(allTimeFromGrid([["09/27/2026-10/03/2026", "$1,354.04"]], wk).state).toBe("no");
    expect(allTimeFromGrid([["10/04/2026-10/10/2026", ""]], wk).state).toBe("no");
  });
  it("same start but different end date counts and says so; spaces are ignored", () => {
    const r = allTimeFromGrid([["10/04/2026 - 10/11/2026", "$1,606.05"]], wk);
    expect(r.state).toBe("ok");
    expect(r.detail).toMatch(/different end date/);
    expect(allTimeFromGrid([["10/04/2026 - 10/10/2026", "$5.00"]], wk).state).toBe("ok");
  });
  it("monthly range uses the data month", () => {
    const m = cycleView("cprom", fromPht(2026, 10, 7, 9)).active; // September
    expect(m.rangeText).toBe("09/01/2026-09/30/2026");
    expect(allTimeFromGrid([["09/01/2026-09/30/2026", "$5,226.20"]], m).state).toBe("ok");
  });
});

describe("auto-check parsers", () => {
  // Layout of the real 'CPRO Ad Spend' first tab: row1 = years, row2 = months, then campaign rows
  const grid = [
    ["", "2026", "2026", "2026", "2026", "2026"],
    ["", "Dec", "Nov", "Oct", "Sept", "Aug"],
    ["Amazon - E1", "$0.00", "$0.00", "$0.00", "$0.00", "$927.14"],
  ];
  it("Aug 2026 is filled", () => expect(adSpendFromGrid(grid, 2026, 8)).toMatchObject({ state: "ok" }));
  it("Sept 2026 ('Sept' label) is still $0.00 → not done", () => expect(adSpendFromGrid(grid, 2026, 9)).toMatchObject({ state: "no" }));
  it("missing column → unknown", () => expect(adSpendFromGrid(grid, 2027, 1).state).toBe("unknown"));
  it("latestDateIn handles M/D/YYYY and ISO, ignores text", () => {
    const d = latestDateIn([["Settled date"], ["3/26/2025"], ["9/4/2026"], ["2026-08-30"], [""]]);
    expect(new Date(d!).toISOString().slice(0, 10)).toBe("2026-09-04");
    expect(latestDateIn([["x"]])).toBeNull();
  });
});

describe("entity colours", () => {
  it("FTA and Toast Recon use the portal's Ruby's colour; CPRO reports use the sidebar CurcuminPRO amber", async () => {
    const { ENTITY_COLORS } = await import("../../src/utils/entityColors");
    for (const id of ["fta", "toast"] as const) {
      expect(reportById(id).accent).toBe(ENTITY_COLORS["Ruby's"].hex);
      expect(reportById(id).entity).toMatchObject({ label: "Ruby's", hex: ENTITY_COLORS["Ruby's"].hex });
    }
    for (const id of ["cprow", "cprom"] as const) {
      expect(reportById(id).accent).toBe("#f59e0b");
      expect(reportById(id).entity.label).toBe("CPRO");
    }
  });
});

describe("history (from the Checks tab only)", () => {
  const rows = (o: Record<string, [boolean, string]>) =>
    Object.fromEntries(Object.entries(o).map(([k, [done, at]]) => [k, { done, at, by: "x", evidence: "" }]));

  it("lists past runs since June 2026, newest first, skips the active run, and shows 'none' where nothing was ever recorded", () => {
    const h = historyRows(THU_OCT1, {});
    const fta = h.filter(x => x.reportId === "fta");
    expect(fta.length).toBe(17);                            // Mondays Jun 1 … Sep 21
    expect(fta[0].periodKey).toBe("fta:2026-09-21");       // active is 09-28 → history starts the week before
    expect(fta[fta.length - 1].periodKey).toBe("fta:2026-06-01");
    expect(fta.every(x => x.status === "none" && x.done === 0)).toBe(true);
    expect(h.filter(x => x.reportId === "cprom").map(x => x.periodKey)).toEqual(["cprom:2026-07", "cprom:2026-06"]); // active = August; nothing before June data
    expect(h.filter(x => x.reportId === "toast").map(x => x.periodKey)).toEqual(["toast:2026-07", "toast:2026-06"]);
    expect(h.filter(x => x.reportId === "cprow").at(-1)!.periodKey).toBe("cprow:2026-06-01");
    expect(h.some(x => x.periodKey === "fta:2026-09-28")).toBe(false);
    expect(h.some(x => x.periodKey === "fta:2026-05-25")).toBe(false);   // before tracking start
  });

  it("a run marked with the skip step is 'skipped' (no report due), and weekly runs group under the month their week starts in", () => {
    const at = "2026-10-01T17:20:00.000Z";
    const h = historyRows(THU_OCT1, rows({ "fta:2026-08-24|skip": [true, at], "fta:2026-08-17|skip": [false, at] }));
    expect(h.find(x => x.periodKey === "fta:2026-08-24")).toMatchObject({ status: "skipped", lastAt: at });
    expect(h.find(x => x.periodKey === "fta:2026-08-17")!.status).toBe("none");   // an undone skip does not count
    expect(h.find(x => x.periodKey === "fta:2026-08-31")).toMatchObject({ groupKey: "2026-08", groupLabel: "August 2026" });
    expect(h.find(x => x.periodKey === "fta:2026-09-07")).toMatchObject({ groupKey: "2026-09", groupLabel: "September 2026" });
    // CPRO weekly run on Mon Sep 7 covers Sun Aug 30 – Sat Sep 5 → grouped under August (where its label starts)
    expect(h.find(x => x.periodKey === "cprow:2026-09-07")).toMatchObject({ groupKey: "2026-08", groupLabel: "August 2026" });
    expect(h.find(x => x.reportId === "cprom")!.groupKey).toBe("");           // monthly reports are not grouped
  });

  it("counts manual ticks and remembered auto-confirmations; done only when every step is recorded", () => {
    const at = "2026-09-23T12:00:00.000Z";
    const checks: Record<string, any> = rows({
      // CPRO weekly run of Sep 21 (period cprow:2026-09-21): all 5 steps recorded
      "cprow:2026-09-21|auto:run": [true, at], "cprow:2026-09-21|auto:alltime": [true, at],
      "cprow:2026-09-21|sheet": [true, at], "cprow:2026-09-21|dashboard": [true, at], "cprow:2026-09-21|tonie": [true, at],
      // FTA week of Sep 21: only 2 of 7
      "fta:2026-09-21|auto:run": [true, at], "fta:2026-09-21|monica": [true, "2026-09-22T12:00:00.000Z"],
      // an unticked row must not count
      "fta:2026-09-14|monica": [false, at],
    });
    const h = historyRows(THU_OCT1, checks);
    const cp = h.find(x => x.periodKey === "cprow:2026-09-21")!;
    expect(cp).toMatchObject({ status: "done", done: 5, total: 5, lastAt: at });
    const f = h.find(x => x.periodKey === "fta:2026-09-21")!;
    expect(f).toMatchObject({ status: "partial", done: 2, total: 7, lastAt: at }); // newest of the two rows (auto:run is later than the monica tick)
    expect(h.find(x => x.periodKey === "fta:2026-09-14")!.status).toBe("none");
  });
});

describe("calendar plan", () => {
  it("produces PHT dates and the CPRO monthly deadline", () => {
    const ev = plannedCalendarEvents(THU_OCT1);
    expect(ev.some(e => e.title.includes("FTA Weekly") && e.date === "2026-10-06" && e.time === "17:00")).toBe(true);
    expect(ev.some(e => e.title.includes("CPRO Weekly") && e.date === "2026-10-05")).toBe(true);
    expect(ev.some(e => e.title.includes("CPRO Monthly") && e.title.includes("deadline") && e.date === "2026-10-06")).toBe(true);
    expect(ev.some(e => e.title.includes("Toast Recon") && e.date === "2026-10-04")).toBe(true);
    // no duplicates by title+date (the page de-dupes on that key)
    const keys = ev.map(e => `${e.title}|${e.date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("weekend shift (monthly reports)", () => {
  const cyc = (id: "cprom" | "toast", key: string) => cyclesAround(id, Date.UTC(2026, 9, 2, 12)).find(c => c.periodKey === key)!;
  it("Oct 2026: 3rd (Sat) and 4th (Sun) move to Monday; not overdue or due on the weekend", () => {
    const cm = cyc("cprom", "cprom:2026-09"), tr = cyc("toast", "toast:2026-09");
    expect(weekendShift(cm)!.note).toMatch(/weekend/i);
    expect(weekendShift(tr)!.note).toMatch(/Mon Oct 5/);
    const sat = fromPht(2026, 10, 3, 18);
    expect(cycleStatus(reportById("cprom"), cm, stepStates(reportById("cprom"), cm, undefined, {}), sat)).toBe("upcoming");
    const sun = fromPht(2026, 10, 4, 12);
    expect(cycleStatus(reportById("toast"), tr, stepStates(reportById("toast"), tr, undefined, {}), sun)).toBe("upcoming");
  });
  it("no shift on a weekday cycle", () => {
    const c = cyclesAround("toast", Date.UTC(2026, 10, 5, 12)).find(x => x.periodKey === "toast:2026-10")!;
    expect(weekendShift(c)).toBeNull(); // Nov 4 Wed, Nov 5 Thu
  });
});

describe("Amazon monthly tab matching (hand-typed tab names)", () => {
  const sep = cyclesAround("cprom", Date.UTC(2026, 9, 5, 12)).find(c => c.periodKey === "cprom:2026-09")!;
  it("accepts spacing/abbreviation variants, rejects other months", () => {
    for (const ok of ["SEPTEMBER 1-30,2026", "SEPTEMBER 1-30, 2026", "september 1-30 2026", "SEP 1-30,2026"]) expect(amazonTabMatches(ok, sep)).toBe(true);
    for (const no of ["AUGUST 1-31,2026", "SEPTEMBER 1-30,2025", "09/27-10/03", "SEPTEMBER 1-29,2026"]) expect(amazonTabMatches(no, sep)).toBe(false);
  });
});

describe("Tebra Claims Report is no longer tracked", () => {
  it("is not in the report list, and the Month-End Close card has no MSDx row", () => {
    expect(REPORTS.map(r => r.id)).toEqual(["fta", "cprow", "cprom", "toast", "shamrock", "toastpay", "close"]);
    expect(reportById("close").steps.some(s => s.key === "msdx")).toBe(false);
  });
});

describe("Toast Payroll Audit (bi-weekly, check date every other Friday)", () => {
  const rep = reportById("toastpay");
  const WED = fromPht(2026, 12, 2, 10); // Wed Dec 2 2026
  it("cycle: one run per pay period, every 14 days (Nov 6, Nov 20, Dec 4...); opens Monday of that week, due 1 day after the pay period date", () => {
    const c = cycleView("toastpay", WED).active;
    expect(c.periodKey).toBe("toastpay:2026-12-04");
    expect(c.rangeText).toBe("12/4/2026");
    expect(c.windowStart).toBe(fromPht(2026, 11, 30, 0));
    expect(c.deadline).toBe(fromPht(2026, 12, 5, 23, 59));
    expect(cyclesAround("toastpay", WED).map(x => x.periodKey)).toContain("toastpay:2026-11-06");
    const keys = cyclesAround("toastpay", WED).map(x => x.periodKey);
    expect(keys).toContain("toastpay:2026-11-20");
    expect(keys).toContain("toastpay:2026-12-18");
    expect(keys).not.toContain("toastpay:2026-12-11"); // the off week
    expect(rep.steps.map(s => s.key)).toEqual(["download", "raw", "verify", "cleanup", "micah"]);
  });
  it("status: due until the day after the pay period, overdue after it with a step open, done when all are ticked", () => {
    const c = cycleView("toastpay", WED).active;
    const none = stepStates(rep, c, undefined, {});
    expect(cycleStatus(rep, c, none, WED)).toBe("due");
    expect(cycleStatus(rep, c, none, fromPht(2026, 12, 5, 10))).toBe("due");
    expect(cycleStatus(rep, c, none, fromPht(2026, 12, 6, 10))).toBe("overdue");
    const all = stepStates(rep, c, undefined, Object.fromEntries(rep.steps.map(s => [`${c.periodKey}|${s.key}`, true])));
    expect(cycleStatus(rep, c, all, fromPht(2026, 12, 6, 10))).toBe("done");
  });
  it("raw check reads only the check date column: found -> ok, missing -> no, empty -> unknown", () => {
    expect(toastPayrollRawFromCol([["12/4/2026"], ["12/4/2026"], ["11/20/2026"]], "12/4/2026")).toMatchObject({ state: "ok", detail: expect.stringContaining("2 employee rows") });
    expect(toastPayrollRawFromCol([["11/20/2026"]], "12/4/2026").state).toBe("no");
    expect(toastPayrollRawFromCol([], "12/4/2026").state).toBe("unknown");
  });
  it("cleanup only ticks once raw has the period AND the import tab is gone", () => {
    const ok = toastPayrollRawFromCol([["12/4/2026"]], "12/4/2026");
    const no = toastPayrollRawFromCol([["11/20/2026"]], "12/4/2026");
    expect(toastPayrollCleanup(ok, ["Summary", "raw"]).state).toBe("ok");
    expect(toastPayrollCleanup(ok, ["Summary", "raw", "import"]).state).toBe("no");
    expect(toastPayrollCleanup(no, ["Summary", "raw"]).state).toBe("no"); // no import tab yet but nothing was added: must not tick early
    expect(toastPayrollCleanup(undefined, ["raw"]).state).toBe("unknown");
  });
  it("a person's tick or untick always works on the auto steps", () => {
    const c = cycleView("toastpay", WED).active;
    const k = `${c.periodKey}|raw`;
    const ok = toastPayrollRawFromCol([["12/4/2026"]], "12/4/2026");
    expect(stepStates(rep, c, { raw: ok }, {}).raw).toBe("done");
    expect(stepStates(rep, c, { raw: ok }, { [k]: false }, new Set([k])).raw).toBe("open");
    expect(stepStates(rep, c, { raw: { state: "no" } }, { [k]: true }).raw).toBe("done");
  });
});

describe("Shamrock Recon (manual, monthly on the 2nd)", () => {
  const rep = reportById("shamrock");
  const NOV5 = fromPht(2026, 11, 5, 10); // Thu Nov 5 2026, after the 4th
  it("cycle: opens Nov 2 for October, due the 4th; both steps can be ticked by hand, the Raw step also by the check", () => {
    const c = cycleView("shamrock", fromPht(2026, 11, 2, 10)).active;
    expect(c.periodKey).toBe("shamrock:2026-10");
    expect(c.label).toBe("October 2026");
    expect(c.windowStart).toBe(fromPht(2026, 11, 2, 0));
    expect(c.deadline).toBe(fromPht(2026, 11, 4, 23, 59));
    expect(rep.steps.map(s => s.key)).toEqual(["export", "raw", "micah"]);
    expect(rep.steps.every(s => s.kind === "manual")).toBe(true);
    expect(rep.steps.find(s => s.key === "raw")?.autoAlso).toBe(true);
  });
  it("status: due until the 4th, overdue after it if a step is open, done when both are ticked", () => {
    const c = cycleView("shamrock", fromPht(2026, 11, 2, 10)).active;
    const none = stepStates(rep, c, undefined, {});
    expect(cycleStatus(rep, c, none, fromPht(2026, 11, 2, 10))).toBe("due");
    expect(cycleStatus(rep, c, none, fromPht(2026, 11, 4, 12))).toBe("due");
    expect(cycleStatus(rep, c, none, NOV5)).toBe("overdue");
    const all = stepStates(rep, c, undefined, { [`${c.periodKey}|export`]: true, [`${c.periodKey}|raw`]: true, [`${c.periodKey}|micah`]: true });
    expect(cycleStatus(rep, c, all, NOV5)).toBe("done");
  });
  it("Raw tab check: Invoice/Credit rows dated in the data month tick the Raw step and (implied) the export step; a person's untick wins", () => {
    const month = { y: 2026, m: 10, lastDay: 31 };
    const ok = shamrockRawFromGrid([["10/01/2026", "Invoice"], ["10/30/2026", "Credit"], ["11/16/2026", "Invoice"], ["11/27/2026", "Payment - CC"]], month);
    expect(ok.state).toBe("ok");
    expect(ok.detail).toMatch(/2 Invoice\/Credit rows dated October 2026.*latest 10\/30/);
    expect(shamrockRawFromGrid([["11/16/2026", "Invoice"], ["10/05/2026", "Payment - CC"]], month).state).toBe("no"); // payments don't count, other months don't count
    expect(shamrockRawFromGrid([], month).state).toBe("unknown");
    const c = cycleView("shamrock", fromPht(2026, 11, 2, 10)).active;
    const st = stepStates(rep, c, { raw: ok }, {});
    expect(st.raw).toBe("done");
    expect(st.export).toBe("done"); // implied by the later step
    const k = `${c.periodKey}|raw`;
    expect(stepStates(rep, c, { raw: ok }, { [k]: false }, new Set([k])).raw).toBe("open");
  });
  it("Month-End Close has a Ruby's row that follows this card", () => {
    const close = cycleView("close", fromPht(2026, 11, 3, 10)).active; // October close
    expect(relatedCycles(close).some(x => x.periodKey === "shamrock:2026-10")).toBe(true);
    expect(reportById("close").steps.find(s => s.key === "shamrock_raw")?.from).toEqual({ report: "shamrock", step: "raw" });
  });
  it("a weekend 2nd moves the run to Monday (Aug 2, 2026 is a Sunday)", () => {
    const c = cycleView("shamrock", fromPht(2026, 8, 3, 10)).active; // Mon Aug 3: the cycle for July
    const sh = weekendShift(c);
    expect(sh).not.toBeNull();
  });
});

describe("reminder pop-up items", () => {
  it("lists open runs with their pending steps, overdue first; leaves out runs that have not opened or are skipped", () => {
    const now = fromPht(2026, 10, 12, 18); // Mon Oct 12, 6 PM PHT: the CPRO Weekly window is open
    const items = reminderItems(now, {});
    expect(items.find(i => i.rep.id === "cprow")?.pending.length).toBeGreaterThan(0);
    expect(items.find(i => i.rep.id === "tebra" as any)).toBeUndefined();
    // a skipped week is left out
    const cprow = cycleView("cprow", now).active;
    const skipped = reminderItems(now, { [`${cprow.periodKey}|skip`]: { done: true, at: "", by: "x", evidence: "" } });
    expect(skipped.find(i => i.rep.id === "cprow")).toBeUndefined();
  });
  it("a finished run is not listed; auto steps that could not be read are not listed as pending", () => {
    const now = fromPht(2026, 10, 13, 20);
    const c = cycleView("fta", now).active;
    const done: Record<string, any> = {};
    for (const s of reportById("fta").steps) done[`${c.periodKey}|${s.key}`] = { done: true, at: "", by: "x", evidence: "" };
    expect(reminderItems(now, done).find(i => i.rep.id === "fta")).toBeUndefined();
    const cpro = cycleView("cprow", fromPht(2026, 10, 12, 18)).active; // Mon 6 PM, window open, no auto results read
    const it = reminderItems(fromPht(2026, 10, 12, 18), {}).find(i => i.rep.id === "cprow");
    expect(it?.cycle.periodKey).toBe(cpro.periodKey);
    expect(it?.pending.map(s => s.key)).toEqual(["sheet", "dashboard", "tonie"]); // run + alltime unknown (not read), so not listed
  });
});


describe("reminder pop-up tasks", () => {
  it("lists only open tasks, soonest due first, no due date last", () => {
    const t = (id: string, title: string, due: string, done = false) => ({ id, title, due, done, notes: "" });
    const out = reminderTasks([t("a", "No date", ""), t("b", "Late", "2026-10-01"), t("c", "Done", "2026-09-01", true), t("d", "Soon", "2026-10-20"), t("e", "  ", "2026-10-02")]);
    expect(out.map(x => x.id)).toEqual(["b", "d", "a"]);
  });
});

describe("CPRO sheet checks (read the sheets, tick by content)", () => {
  const wk = cycleView("cprow", fromPht(2026, 10, 13, 9)).active; // Oct 4 - Oct 10
  const mo = cycleView("cprom", fromPht(2026, 10, 7, 9)).active; // September 2026
  it("weekly tab total is read from the Total row", () => {
    expect(weeklyTabTotal([["", "", "", "Total", "$1,354.04", "", "28"]])).toBe(1354.04);
    expect(weeklyTabTotal([["a", "b"]])).toBeNull();
  });
  it("sheet checked: tab total must match Sales All Time for the same week", () => {
    const tab = [["", "", "", "Total", "$1,606.05"]];
    expect(sheetCheckWeekly(tab, [["10/04/2026-10/10/2026", "$1,606.05"]], wk).state).toBe("ok");
    expect(sheetCheckWeekly(tab, [["10/04/2026-10/10/2026", "$1,500.00"]], wk).state).toBe("no");
    expect(sheetCheckWeekly(tab, [["09/27/2026-10/03/2026", "$1,354.04"]], wk).state).toBe("no");
    expect(sheetCheckWeekly(null, [], wk).state).toBe("no");
  });
  it("dashboard: the week's row is on the Hub Stats tab with figures", () => {
    expect(hubWeekPresent([["10/04/2026-10/10/2026", "7", "556.66"]], wk).state).toBe("ok");
    expect(hubWeekPresent([["10/04/2026 - 10/10/2026", "", ""]], wk).state).toBe("no");
    expect(hubWeekPresent([["09/27/2026-10/03/2026", "7", "5"]], wk).state).toBe("no");
  });
  it("Website & Storage: both tabs for the data month", () => {
    const t = [{ title: "Sep Web 2026" }, { title: "Sep Storage 2026" }, { title: "Aug Web 2026" }];
    expect(webStorageTabTitles(t, mo)).toEqual({ web: "Sep Web 2026", storage: "Sep Storage 2026" });
    expect(webStorageTabTitles([{ title: "Aug Web 2026" }], mo)).toEqual({});
  });
  it("Brand Payout: Website Sales and Storage Fee rows dated the 1st of the next month, whatever the label says", () => {
    const rows = [["August 2026 Website ", "10/1/2026", "Website Sales due to E1 (D12)"], ["August 2026 Storage", "10/1/2026", "Storage Fee (L18)"]];
    expect(payoutRowsPresent(rows, mo).state).toBe("ok");
    expect(payoutRowsPresent([rows[0]], mo).detail).toMatch(/Storage Fee/);
    expect(payoutRowsPresent([], mo).state).toBe("no");
  });
});

describe("FTA email draft reminders follow the workflow", () => {
  const now = fromPht(2026, 10, 13, 21); // Tue Oct 13, 9 PM PHT
  const fta = cycleView("fta", now).active;
  const row = (done: boolean, evidence = "") => ({ done, at: "", by: "gmail-check", evidence });
  const k = (s: string) => `${fta.periodKey}|${s}`;
  it("Mark draft note appears only after the draft exists and until Mark's email is sent", () => {
    expect(draftNotes("fta", fta, {}, { mark: "open" })).toEqual([]);
    const withDraft = { [k("draft-mark")]: row(true, "Draft to Mark created https://mail.google.com/mail/u/0/#drafts/abc") };
    const n = draftNotes("fta", fta, withDraft, { mark: "open", client: "open" });
    expect(n).toHaveLength(1);
    expect(n[0].url).toBe("https://mail.google.com/mail/u/0/#drafts/abc");
    expect(draftNotes("fta", fta, withDraft, { mark: "done", client: "open" })).toEqual([]);
  });
  it("client draft note appears after Mark approved, and clears when the client email is sent; other reports have none", () => {
    const rows = { [k("draft-mark")]: row(true), [k("draft-client")]: row(true, "https://mail.google.com/x") };
    expect(draftNotes("fta", fta, rows, { mark: "done", client: "open" }).map(x => x.text)).toEqual([expect.stringMatching(/Mark approved/)]);
    expect(draftNotes("fta", fta, rows, { mark: "done", client: "done" })).toEqual([]);
    expect(draftNotes("cprow", fta, rows, {})).toEqual([]);
  });
});
