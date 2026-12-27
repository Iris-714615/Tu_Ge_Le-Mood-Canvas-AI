export type QualityNote = { version: string; title: string };

export const qualityLog: QualityNote[] = [
  { version: "2.55.0", title: "preserve gallery scroll position" },
  { version: "2.54.0", title: "add date input labels" },
  { version: "2.53.0", title: "keep filter reset visible" },
  { version: "2.52.0", title: "add a backup cancel state" },
  { version: "2.51.0", title: "show selected backup volume" },
  { version: "2.50.0", title: "improve import error wording" },
  { version: "2.49.0", title: "announce drawing completion" },
  { version: "2.48.0", title: "make brush controls more descriptive" },
  { version: "2.47.0", title: "show redo depth" },
  { version: "2.46.0", title: "show undo depth" },
  { version: "2.45.0", title: "add a focused canvas status" },
  { version: "2.44.0", title: "respect reduced motion in gallery" },
  { version: "2.43.0", title: "add high-contrast focus styling" },
  { version: "2.42.0", title: "keep the canvas usable offline" },
  { version: "2.41.0", title: "show draft retention clearly" },
  { version: "2.40.0", title: "protect accidental navigation" },
  { version: "2.39.0", title: "add a mood summary" },
  { version: "2.38.0", title: "explain color filters" },
  { version: "2.37.0", title: "filter by dominant color" },
  { version: "2.36.0", title: "remember gallery display mode" },
  { version: "2.35.0", title: "add compact gallery mode" },
  { version: "2.34.0", title: "show selected-work counts" },
  { version: "2.33.0", title: "add a recent-week filter" },
  { version: "2.32.0", title: "add a today filter" },
  { version: "2.31.0", title: "keep export filenames safe" },
  { version: "2.30.0", title: "show backup storage guidance" },
  { version: "2.29.0", title: "announce import progress" },
  { version: "2.28.0", title: "show an empty gallery guide" },
  { version: "2.27.0", title: "remember the last gallery sort" },
  { version: "2.26.0", title: "paste an image from the clipboard" },
  { version: "2.25.0", title: "drop an image onto the canvas" },
  { version: "2.24.0", title: "print a gallery entry cleanly" },
  { version: "2.23.0", title: "sort the gallery by title" },
  { version: "2.22.0", title: "quickly clear a private note" },
  { version: "2.21.0", title: "title counters and keyboard shortcuts" },
  { version: "2.20.0", title: "加密备份与恢复预检" },
];

export function latestQualityNote() {
  return qualityLog[qualityLog.length - 1] ?? { version: "2.20.0", title: "本机优先绘画" };
}
