import type { ItemKind, Priority, Segment, SprintConstraints } from "@/lib/types";

export interface PlanItem {
  key: string;
  title: string;
  longTitle: string;
  category: string;
  kind: ItemKind;
  segments: Segment[] | null;
  count: number | null;
  unit: string | null;
  minutesPerUnit: number;
  priority: Priority;
  deadline: string | null;
  dependsOn: string | null;
  spillover: boolean;
}

export interface PlanTask {
  itemKey: string;
  block: number;
  date: string;
  segments: Segment[] | null;
  units: number | null;
  minutes: number;
  title: string;
  /** Set for tasks that already exist and stay as they are. */
  existingId?: string;
  completed?: boolean;
}

export interface PlanBlock { index: number; from: string; to: string }

export interface SprintPlan {
  name: string;
  startDate: string;
  days: number;
  blockCount: number;
  constraints: SprintConstraints;
  items: PlanItem[];
  blocks: PlanBlock[];
  tasks: PlanTask[];
  warnings: string[];
  changes: string[];
  /** Things worth knowing that aren't problems. Missing from drafts made before this existed. */
  notes?: string[];
  source: string;
  prompt: string;
  spillFrom: string | null;
}

export interface Op {
  action: "add" | "set" | "remove";
  title: string;
  longTitle?: string | null;
  category?: string | null;
  kind?: ItemKind | null;
  segments?: Segment[] | null;
  count?: number | null;
  unit?: string | null;
  minutesPerUnit?: number | null;
  priority?: Priority | null;
  deadline?: string | null;
  after?: string | null;
}

export interface Interpretation {
  ops: Op[];
  days?: number | null;
  blocks?: number | null;
  dailyLimitMinutes?: number | null;
  offWeekdays?: number[] | null;
  offDates?: string[] | null;
}

/** A problem the user can fix; the message is shown as is. */
export class PlannerError extends Error {}
