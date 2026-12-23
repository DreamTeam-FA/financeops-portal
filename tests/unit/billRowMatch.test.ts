import { describe, it, expect, vi, afterEach } from "vitest";
import { resolveBillRowForLink } from "../../src/services/googleSheetsService";

process.env.TZ = "Asia/Manila"; // the office timezone, where date-only text used to shift back a day

// TI layout: vendor col F (5), invoice G (6), due I (8), amount J (9), status N (13)
const row = (amount: string, status: string, vendor = "Arcadia Publishing") => {
  const r = Array(27).fill("");
  r[5] = vendor; r[6] = "26167499"; r[8] = "3-Dec-2026"; r[9] = amount; r[13] = status;
  return r;
};
const sheet = [row("$829.60", ""), row("$829.60", "Paid"), row("$752.05", "")];
const stub = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ values: sheet }), { status: 200 })));
const find = (claimed: number, amount: number, paid: boolean) =>
  resolveBillRowForLink("TI", claimed, { vendor: "Arcadia Publishing", invoiceNo: "26167499", dueDate: "2026-12-03", amount, paid }, "id", "token");

describe("bill row matching with the same invoice on several rows", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("picks the unpaid row even when the remembered row points at the paid copy", async () => {
    stub();
    expect((await find(2, 829.6, false)).row).toBe(1);
  });

  it("picks the row with the matching amount when the remembered row is a different one", async () => {
    stub();
    expect((await find(1, 752.05, false)).row).toBe(3);
  });

  it("returns no row when the vendor is not in the sheet", async () => {
    stub();
    const m = await resolveBillRowForLink("TI", 1, { vendor: "Nobody", amount: 1 }, "id", "token");
    expect(m.row).toBeNull();
  });

  it("refuses to guess between look-alike rows when no amount matches", async () => {
    stub();
    expect((await find(1, 5, false)).row).toBeNull();
  });
});
