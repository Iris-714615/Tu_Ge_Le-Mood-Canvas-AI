export type RatingAxis = "vision" | "emotion" | "natural" | "followup" | "returnIntent";
export type RatingValue = "yes" | "no";
export type ReplyRatings = Partial<Record<RatingAxis, RatingValue>>;
type Count = { yes: number; no: number };
export type RatingStats = Record<RatingAxis, Count>;
const key = "tugele-local-reply-ratings-v1";
const axes: RatingAxis[] = ["vision", "emotion", "natural", "followup", "returnIntent"];
const empty = (): RatingStats => ({ vision: { yes: 0, no: 0 }, emotion: { yes: 0, no: 0 }, natural: { yes: 0, no: 0 }, followup: { yes: 0, no: 0 }, returnIntent: { yes: 0, no: 0 } });
export function readRatingStats(): RatingStats {
  const raw = localStorage.getItem(key);
  const stats = empty();
  if (!raw) return stats;
  const saved = JSON.parse(raw);
  for (const axis of axes) {
    for (const value of ["yes", "no"] as const) {
      const n = saved?.[axis]?.[value];
      if (Number.isSafeInteger(n) && n >= 0) stats[axis][value] = n;
    }
  }
  return stats;
}
export function recordRating(axis: RatingAxis, value: RatingValue, former?: RatingValue) {
  if (value === former) return;
  const stats = readRatingStats();
  if (former) stats[axis][former] = Math.max(0, stats[axis][former] - 1);
  stats[axis][value]++;
  localStorage.setItem(key, JSON.stringify(stats));
}
export function exportRatingStats() {
  const raw = JSON.stringify({ format: "tugele-local-reply-ratings-v1", counts: readRatingStats() }, null, 2);
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "涂个乐-本机体验评分.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function clearRatingStats() { localStorage.removeItem(key); }
