"use client";
import { native } from "./native";
export type Theme = "light" | "dark" | "system";
export function applyTheme(t: Theme) {
  localStorage.theme = t;
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  native()?.theme(dark);
}
