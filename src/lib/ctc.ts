/** "20" → "₹20 LPA", "30 lpa" → "₹30 LPA". Anything else ("$120k") is kept as typed. */
export function formatCtc(input: string) {
  const s = input.trim().replace(/\s+/g, " ");
  const m = /^(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(lpa|lakhs?|l|cr|crores?|cpa)?(?:\s*(?:per annum|pa|p\.a\.))?$/i.exec(s);
  return m ? `₹${m[1]} ${/^c/i.test(m[2] ?? "") ? "Cr" : "LPA"}` : s;
}
