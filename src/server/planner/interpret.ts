import * as chrono from "chrono-node";
import { findKnown, guessCategory, ONE_OFF, titleCase } from "./vocabulary";
import type { Interpretation, Op } from "./types";
import type { Segment } from "@/lib/types";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const UNIT = /\b(qs?|ques|questions?|problems?|chapters?|modules?|units?|topics?|pages?|sections?|exercises?|hours?|hrs?|papers?|mocks?|tests?)\b/i;
const RANGE = /(?:#|\bq)?(\d+)\s*(?:-|–|—|\bto\b|\btill\b)\s*(?:#|q)?(\d+)/gi;

/** Finds a calendar date in text, read against the user's own "today". */
export function findDate(text: string, today: string): string | null {
  const [y, m, d] = today.split("-").map(Number);
  const hit = chrono.en.GB.parse(text, new Date(y, m - 1, d, 9), { forwardDate: true })[0];
  if (!hit) return null;
  const g = (k: "year" | "month" | "day") => String(hit.start.get(k)).padStart(2, "0");
  return `${g("year")}-${g("month")}-${g("day")}`;
}

function normaliseUnit(raw: string | undefined): string | null {
  if (!raw) return null;
  const u = raw.toLowerCase();
  if (/^(q|qs|ques|questions?|problems?)$/.test(u)) return "Qs";
  if (/^(hours?|hrs?)$/.test(u)) return "h";
  return u.endsWith("s") ? u : `${u}s`;
}

/** Reads sprint-wide settings and removes them from the text. */
function readConstraints(text: string, today: string) {
  const out: Omit<Interpretation, "ops"> = {};
  const eat = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => {
    const m = re.exec(text);
    if (m && fn(m) !== false) text = text.slice(0, m.index) + "\n" + text.slice(m.index + m[0].length);
  };
  eat(/(?:max(?:imum)?|at most|up to|only|limit(?: of)?|not more than)?\s*(\d+(?:\.\d+)?)\s*(h|hrs?|hours?|m|mins?|minutes?)\s*(?:a|per|each|\/|every)\s*day/i, (m) => {
    out.dailyLimitMinutes = Math.round(Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1));
  });
  eat(/\b(?:in|into|split into|as|with)?\s*(\d+)\s*(?:subtasks?|sub-tasks?|blocks?|parts?|splits?)\b/i, (m) => { out.blocks = Number(m[1]); });
  eat(/\b(?:(?:in|for|over|within|across)\s+)?(?:the\s+)?(?:next\s+)?(\d+)[\s-]*(days?|weeks?)\b(?:\s+sprint)?/i, (m) => {
    out.days = Number(m[1]) * (/^w/i.test(m[2]) ? 7 : 1);
  });
  const day = "(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:days?)?";
  const off = new Set<number>();
  eat(/\b(?:no|skip|except|without|avoid|not on|exclude|excluding)\s+(?:on\s+|work on\s+)?weekends?\b|\bweekends? off\b|\b(?:only )?weekdays only\b|\bonly (?:on )?weekdays\b/i, () => { off.add(0); off.add(6); });
  eat(new RegExp(`\\b(?:no|skip|except|without|avoid|not on|exclude|excluding|off on)\\s+(?:on\\s+)?((?:${day})(?:\\s*(?:,|and|&)\\s*${day})*)\\b`, "i"), (m) => {
    for (const w of m[1].toLowerCase().match(new RegExp(day, "gi")) ?? []) off.add(WEEKDAYS.indexOf(w.slice(0, 3)));
  });
  if (off.size) out.offWeekdays = [...off].sort();
  const offDates: string[] = [];
  eat(/\b(?:skip|unavailable on|busy on|not available on|away on|off on|exclude)\s+([^\n]+)/i, (m) => {
    for (const part of m[1].split(/,|\band\b/i)) { const d = findDate(part, today); if (d) offDates.push(d); }
    return offDates.length > 0;
  });
  if (offDates.length) out.offDates = offDates;
  return { constraints: out, text };
}

function splitClauses(text: string) {
  const known = (s: string) => /\d/.test(s) || !!findKnown(s);
  const lines = text
    .replace(/\b(then|followed by)\b/gi, "\n>")
    // "CSES 1-15 questions System Design 31-40 2 VC" on one line.
    .replace(/(\d\s*(?:qs?|questions?|problems?|chapters?)?)\s+(?=(?:cses|leetcode|codeforces|system design|sd|lld|hld|dsa)\b)/gi, "$1\n")
    .replace(/(\d+\s*(?:-|–|to)\s*\d+\s*(?:qs?|questions?|problems?)?)\s+(?=\d+\s*(?:vcs?|videos?|video lectures?|lectures?)\b)/gi, "$1\n")
    .split(/[\n;,+•]|\.\s|\.$|\s&\s/)
    .flatMap((line) => {
      const parts = line.split(/\s+and\s+/i);
      if (parts.length < 2 || !parts.every(known)) return [line];
      return parts;
    });
  return lines.map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
}

const FILLER = /\b(please|also|too|as well|kindly|can you|could you|i want to|i need to|i have to|i want|i need|give me|make me|create|generate|plan for|for this|sprint plan|my sprint|this sprint|the sprint|to sprint|sprint|a plan|more|extra|additional|another|now|worth of)\b/gi;

function parseClause(raw: string, today: string, verb: Op["action"]): Op | null {
  let s = raw;
  const op: Op = { action: verb, title: "" };

  const dep = /\bafter\s+(?:finishing|completing|doing)?\s*(.+)$/i.exec(s);
  if (dep && !/^\s*\d/.test(dep[1])) { op.after = dep[1].trim(); s = s.slice(0, dep.index); }

  const due = /\b(?:by|before|due(?: on| by)?|until|deadline)\s*:?\s+(.+)$/i.exec(s);
  if (due) {
    const d = findDate(due[1], today);
    if (d) { op.deadline = d; s = s.slice(0, due.index); }
  }
  s = s.replace(/\(?\b(urgent|important|high priority)\b\)?/i, () => { op.priority = "high"; return " "; });
  s = s.replace(/\(?\blow priority\b\)?/i, () => { op.priority = "low"; return " "; });
  s = s.replace(/(\d+)\s*(m|mins?|minutes?|h|hrs?|hours?)\s*(?:each|per (?:question|problem|video|topic|chapter))/i, (_, n, u) => {
    op.minutesPerUnit = Number(n) * (/^h/i.test(u) ? 60 : 1); return " ";
  });
  s = s.replace(FILLER, " ").replace(/[:()]/g, " ").trim();

  const segments: Segment[] = [];
  let rest = s.replace(RANGE, (_, a, b) => { segments.push([Number(a), Number(b)]); return " "; });
  const known = findKnown(rest);
  const unit = normaliseUnit(UNIT.exec(rest)?.[0]);

  if (segments.length) {
    op.kind = "range";
    op.segments = segments;
  } else {
    const n = /(?:^|\s)(\d+)(?=\s*[a-z]|\s*$)/i.exec(rest);
    // "2 VC", "32 binary search", "LeetCode 20" are counts; "Java 17" is a name.
    if (n && (known || unit || /^\s*\d+\s/.test(rest))) {
      op.kind = "count";
      op.count = Number(n[1]);
      rest = rest.slice(0, n.index) + " " + rest.slice(n.index + n[0].length);
    }
  }
  const revision = /\b(revision|revise|revising|review)\b/i.test(rest);
  const oneOff = ONE_OFF.test(rest);
  if (op.kind || known) rest = rest.replace(new RegExp(UNIT, "gi"), " ").replace(/^\s*(?:solve|do|watch|practi[cs]e|study|learn|read|complete|finish)\b/i, " ");
  rest = rest.replace(/\b(revision|revise|revising)\b/gi, " ").replace(/^[\s\-–—>.]+|[\s\-–—.]+$/g, "").replace(/^(?:of|for|to|from|on|the)\s+|\s+(?:of|for|to|from|on|the)$/gi, "").trim();

  if (known) {
    op.title = known.title;
    op.longTitle = revision ? `${known.title} Revision` : known.title;
    op.category = known.category;
    op.minutesPerUnit ??= unit === "h" ? 60 : known.minutes;
    op.unit = known.title === "VC" ? "VC" : unit ?? (op.kind === "count" || op.kind === "range" ? known.unit ?? null : null);
  } else {
    // What remains of a preamble such as "Give me a sprint plan:" is not a task.
    if (/^(?:\s|\b(?:a|an|the|me|my|it|this|that|for|to|with|give|plan|of|in|on|and|eg|i|output)\b)*$/i.test(rest)) rest = "";
    const title = titleCase(rest);
    if (!title || !/\p{L}/u.test(title)) return op.kind ? { ...op, title: "", unit } : null;
    op.title = title;
    op.longTitle = revision ? `${title} Revision` : title;
    op.category = guessCategory(raw);
    op.minutesPerUnit ??= unit === "h" ? 60 : unit === "Qs" ? 30 : 45;
    op.unit = unit;
  }
  if (!op.kind) op.kind = oneOff && !known ? "single" : "topic";
  // A lone "VC" means one of them.
  if (known?.title === "VC" && op.kind === "topic" && verb === "add") { op.kind = "count"; op.count = 1; }
  if (op.kind === "count" && !op.count) return null;
  return op;
}

/** The rule-based interpreter: natural language to structured operations, with no AI. */
export function interpretWithRules(prompt: string, today: string): Interpretation {
  const { constraints, text } = readConstraints(
    // "2VC" reads as "2 VC", but "1st" stays whole.
    prompt.replace(/\r/g, "").replace(/(\d)(?!(?:st|nd|rd|th)\b)(?=[a-z]{2,})/gi, "$1 "), today);
  const ops: Op[] = [];
  let verb: Op["action"] = "add";
  for (let clause of splitClauses(text)) {
    const follows = clause.startsWith(">");
    clause = clause.replace(/^>\s*/, "");
    const v = /^\s*(?:and\s+|also\s+|please\s+)*(add|include|remove|drop|delete|cancel|change|set|make|update|reduce|increase)\b\s*/i.exec(clause);
    if (v) {
      const w = v[1].toLowerCase();
      verb = /remove|drop|delete|cancel/.test(w) ? "remove" : /add|include/.test(w) ? "add" : "set";
      clause = clause.slice(v[0].length);
    }
    const op = parseClause(clause, today, verb);
    if (!op) continue;
    const prev = ops.at(-1);
    if (!op.title) {
      // "CSES 1-5, 8-10": a bare range continues the item before it.
      if (prev?.segments && op.segments) prev.segments.push(...op.segments);
      else if (prev && prev.kind === "topic" && op.kind) Object.assign(prev, { kind: op.kind, count: op.count, segments: op.segments, unit: prev.unit ?? op.unit ?? "Qs" });
      continue;
    }
    if (follows && prev) op.after = prev.title;
    ops.push(op);
  }
  return { ops, ...constraints };
}
