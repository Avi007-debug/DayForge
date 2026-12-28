export type Segment = [start: number, end: number];

/** The default order. Groq is first because it answers fastest; Ollama is last because a laptop without a GPU can take most of a minute per plan. */
export const PROVIDER_IDS = ["groq", "gemini", "openrouter", "ollama"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export const PROVIDER_LABEL: Record<ProviderId | "rules", string> = {
  ollama: "Ollama", gemini: "Google Gemini", groq: "Groq", openrouter: "OpenRouter", rules: "Built-in planner",
};

/** Where to create a key for each provider. */
export const KEY_URL = { gemini: "https://aistudio.google.com/apikey", groq: "https://console.groq.com/keys", openrouter: "https://openrouter.ai/keys" };

export type QuoteTone = "steady" | "direct" | "warm" | "playful";
export interface QuotePrefs { enabled: boolean; tone: QuoteTone; times: string[] }
export interface NotificationPrefs { push: boolean; tasks: boolean; groups: boolean; defaultReminder: number | null }
export interface AlarmPrefs { sound: string; volume: number; snoozeMinutes: number }

export interface SprintConstraints {
  dailyLimitMinutes: number;
  offWeekdays: number[];
  offDates: string[];
}

export const DEFAULT_QUOTES: QuotePrefs = {
  enabled: true, tone: "steady", times: ["08:00", "11:30", "15:00", "18:30", "21:00"],
};
export const DEFAULT_NOTIFICATIONS: NotificationPrefs = { push: true, tasks: true, groups: true, defaultReminder: 10 };
export const DEFAULT_ALARM: AlarmPrefs = { sound: "anvil", volume: 80, snoozeMinutes: 5 };

export const CATEGORIES = {
  dsa: { label: "DSA", color: "var(--cat-dsa)" },
  system_design: { label: "System Design", color: "var(--cat-system)" },
  academics: { label: "Academics", color: "var(--cat-academics)" },
  projects: { label: "Projects", color: "var(--cat-projects)" },
  misc: { label: "Miscellaneous", color: "var(--cat-misc)" },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as [Category, ...Category[]];
export const categoryOf = (c: string) => CATEGORIES[c as Category] ?? CATEGORIES.misc;

export type Priority = "low" | "medium" | "high";
export type ItemKind = "range" | "count" | "topic" | "single";
