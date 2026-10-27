import type { DashboardNote } from "../types";

/** Links, folders and notes that belong to a member workspace (Norlan's, Micah's, …) — not part of the finance Notes feed. */
export const isWorkspaceItem = (n: Pick<DashboardNote, "memberId" | "itemType">): boolean =>
  !!n.memberId || n.itemType === "link" || n.itemType === "folder";
