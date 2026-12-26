import type { Card } from "./archive";

export const maxCards = 200;
export const maxBytes = 32 * 1024 ** 2;

// A volume is an independent backup, so a restore never needs all parts in memory.
export function backupVolumes(book: Card[], appVersion: string, exportedAt = Date.now()) {
  const header = JSON.stringify({
    format: "tugele-archive", version: 2, appVersion, exportedAt,
  }).slice(0, -1) + ',"cards":[';
  const footer = "]}";
  const overhead = new Blob([header, footer]).size;
  const volumes: Blob[] = [];
  let entries: string[] = [];
  let size = overhead;
  function finish() {
    if (!entries.length) return;
    volumes.push(new Blob([header, entries.join(","), footer], { type: "application/json" }));
    entries = [];
    size = overhead;
  }
  for (const card of book) {
    const json = JSON.stringify(card);
    const bytes = new Blob([json]).size;
    if (bytes + overhead > maxBytes) throw new RangeError("Oversized artwork");
    if (entries.length === maxCards || size + bytes + 1 > maxBytes) finish();
    size += bytes + (entries.length ? 1 : 0);
    entries.push(json);
  }
  finish();
  return volumes;
}
