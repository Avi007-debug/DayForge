import type { Priority } from "@/lib/types";
/** A task as the API returns it. */
export interface Task {
  id: string; title: string; description: string; notes: string; category: string; priority: Priority; date: string; startTime: string | null;
  durationMinutes: number; completedAt: string | null; reminderMinutes: number | null; seriesId: string | null; sprintId: string | null; sprintItemKey: string | null; locked: boolean;
  /** Finished focus time. */
  spentSeconds: number;
  subtasks: { id: string; title: string; done: boolean }[];
}
export interface SharedTask { id: string; groupId: string; groupName: string; title: string; category: string; date: string; time: string; done: boolean }
export const REMINDERS: [number | null, string][] = [[null, "No reminder"], [0, "At start time"], [5, "5 min before"], [10, "10 min before"], [30, "30 min before"], [60, "1 hour before"], [1440, "1 day before"]];
