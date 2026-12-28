// What the app knows about common study and work items. Shared by the rule-based interpreter
// and by the clean-up pass over AI output, so both produce the same keys and labels.

interface Known { match: RegExp; title: string; category: string; unit?: string; minutes: number; brand?: boolean }

const topic = (match: RegExp, title: string): Known => ({ match, title, category: "dsa", unit: "Qs", minutes: 30 });
const subject = (match: RegExp, title: string): Known => ({ match, title, category: "academics", minutes: 45 });

export const KNOWN: Known[] = [
  { match: /\bcses\b/i, title: "CSES", category: "dsa", unit: "Qs", minutes: 30, brand: true },
  { match: /\b(leetcode|leet code|lc)\b/i, title: "LeetCode", category: "dsa", unit: "Qs", minutes: 30, brand: true },
  { match: /\b(codeforces|cf)\b/i, title: "Codeforces", category: "dsa", unit: "Qs", minutes: 40, brand: true },
  { match: /\b(striver|a2z)\b/i, title: "Striver A2Z", category: "dsa", unit: "Qs", minutes: 30, brand: true },
  { match: /\bneetcode\b/i, title: "NeetCode", category: "dsa", unit: "Qs", minutes: 30, brand: true },
  { match: /\b(lld|low[- ]level design)\b/i, title: "LLD", category: "system_design", minutes: 45 },
  { match: /\b(hld|high[- ]level design)\b/i, title: "HLD", category: "system_design", minutes: 45 },
  { match: /\b(system design|sys design|system|sd)\b/i, title: "System Design", category: "system_design", minutes: 45 },
  { match: /\b(vcs?|video lectures?|video calls?|videos?|lectures?)\b/i, title: "VC", category: "misc", unit: "VC", minutes: 60 },
  topic(/\bbinary search trees?\b|\bbst\b/i, "BST"),
  topic(/\bbinary trees?\b/i, "Binary Trees"),
  topic(/\bbinary(?: search)?\b/i, "Binary Search"),
  topic(/\bsliding window\b/i, "Sliding Window"),
  topic(/\btwo[- ]pointers?\b/i, "Two Pointers"),
  topic(/\blinked lists?\b/i, "Linked List"),
  topic(/\bsegment trees?\b/i, "Segment Tree"),
  topic(/\b(dp|dynamic programming)\b/i, "Dynamic Programming"),
  topic(/\bbit manipulation\b/i, "Bit Manipulation"),
  topic(/\bbacktracking\b/i, "Backtracking"),
  topic(/\brecursion\b/i, "Recursion"),
  topic(/\bgreedy\b/i, "Greedy"),
  topic(/\bgraphs?\b/i, "Graphs"),
  topic(/\btrees?\b/i, "Trees"),
  topic(/\btries?\b/i, "Tries"),
  topic(/\bheaps?\b/i, "Heaps"),
  topic(/\bstacks?\b/i, "Stacks"),
  topic(/\bqueues?\b/i, "Queues"),
  topic(/\barrays?\b/i, "Arrays"),
  topic(/\bstrings?\b/i, "Strings"),
  topic(/\bhashing\b/i, "Hashing"),
  topic(/\bsorting\b/i, "Sorting"),
  subject(/\b(dbms|database management)\b/i, "DBMS"),
  subject(/\b(os|operating systems?)\b/i, "Operating Systems"),
  subject(/\b(cn|computer networks?)\b/i, "Computer Networks"),
  subject(/\boops?\b/i, "OOP"),
  { match: /\bdsa\b/i, title: "DSA", category: "dsa", unit: "Qs", minutes: 30, brand: true },
];

export const findKnown = (text: string) => KNOWN.find((k) => k.match.test(text));

const CATEGORY_HINTS: [RegExp, string][] = [
  [/\b(coding|algorithms?|contest|problem solving)\b/i, "dsa"],
  [/\b(scalab|architecture|microservices?|caching|load balanc)/i, "system_design"],
  [/\b(exam|assignment|semester|sem|maths?|physics|chemistry|lab|chapters?|syllabus|college|notes|quiz|aptitude|thesis)\b/i, "academics"],
  [/\b(projects?|build|app|website|portfolio|feature|deploy|api|frontend|backend|github|ui|resume)\b/i, "projects"],
];
export const guessCategory = (text: string) =>
  findKnown(text)?.category ?? CATEGORY_HINTS.find(([re]) => re.test(text))?.[1] ?? "misc";

export const slug = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "item";

export const ONE_OFF = /\b(submit|finish|complete|write|email|mail|apply|deploy|call|buy|pay|register|book|send|update|fix|attend)\b/i;

const ACRONYM = /^(api|ui|ux|sql|aws|ml|ai|css|html|js|ci|cd|os|cn|it|hr)$/i;
export const titleCase = (s: string) =>
  s.trim().replace(/\s+/g, " ").split(" ").map((w, i) =>
    ACRONYM.test(w) ? w.toUpperCase()
    : /[A-Z]/.test(w) ? w
    : i > 0 && /^(a|an|the|of|for|to|and|in|on|with)$/.test(w) ? w
    : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
