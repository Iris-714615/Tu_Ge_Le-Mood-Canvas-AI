import { useState } from "react";
import { day, type Card, type Palette } from "./archive";
import { ChevronLeft, ChevronRight } from "lucide-react";
const moods = ["轻松", "期待", "平静", "疲惫", "烦乱", "低落"];
export function Ink({ palette }: { palette?: Palette }) {
  if (!palette) return null;
  return (
    <fieldset className="inks" aria-label="画面配色">
      {palette.slice(0, 4).map((p) => (
        <span key={p.name}>
          <i style={{ background: p.color }} />
          {p.name} {p.share}%
        </span>
      ))}
    </fieldset>
  );
}
export function Reflection({
  card,
  edit,
}: {
  card: Card;
  edit: (c: Card) => void;
}) {
  return (
    <div className="reflection">
      <Ink palette={card.palette} />
      <div className="prompt">
        {typeof location !== "undefined" && location.port === "5173"
          ? "我此刻的心情（选填）"
          : card.question}
      </div>
      <fieldset className="tags" aria-label="自己选择心情">
        {moods.map((m) => (
          <button type="button"
            key={m}
            aria-pressed={card.mood === m}
            onClick={() => edit({ ...card, mood: card.mood === m ? "" : m })}
          >
            {m}
          </button>
        ))}
      </fieldset>
      <textarea
        aria-label="私密手记"
        value={card.note || ""}
        maxLength={160}
        onChange={(e) => edit({ ...card, note: e.target.value })}
        placeholder="只给自己的一句话（选填，不印在图片上）"
      />
      <button type="button" className="clear-note" disabled={!card.note} onClick={() => edit({ ...card, note: "" })}>清空手记</button>
      <div className="note-meta">
        <small>心情和手记不印在图片上，手记不参与 AI 回信。</small>
        <small aria-live="polite">{(card.note || "").length} / 160</small>
      </div>
    </div>
  );
}
export function Week({
  book,
  filter,
  onFilter,
}: {
  book: Card[];
  filter: string;
  onFilter: (v: string) => void;
}) {
  const [offset, set] = useState(0);
  const days = Array.from({ length: 7 }, (_, i) =>
    day(Date.now() - (6 - i + offset * 7) * 86400000),
  );
  const week = book.filter((c) => days.includes(day(c.id)));
  const active = new Set(week.map((c) => day(c.id))).size;
  const counts = new Map<string, number>();
  for (const c of week)
    if (c.mood) counts.set(c.mood, (counts.get(c.mood) || 0) + 1);
  return (
    <div className="week">
      <div className="row">
        <button type="button"
          aria-label="前七天"
          disabled={!book.some((c) => day(c.id) < days[0])}
          onClick={() => {
            set(offset + 1);
            onFilter("");
          }}
        >
          <ChevronLeft />
        </button>
        <strong>
          {days[0].slice(5)} — {days[6].slice(5)} · 画了 {active} 天
        </strong>
        <button type="button"
          aria-label="后七天"
          disabled={!offset}
          onClick={() => {
            set(offset - 1);
            onFilter("");
          }}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="days">
        {days.map((d) => {
          const works = week.filter((c) => day(c.id) === d);
          return (
            <button type="button"
              key={d}
              aria-label={d + "，" + works.length + " 幅"}
              aria-pressed={filter === d}
              disabled={!works.length}
              onClick={() => onFilter(filter === d ? "" : d)}
            >
              {works.length ? (
                <img alt="" src={works[0].last} />
              ) : (
                <span>·</span>
              )}
              {d.slice(-2)}日
            </button>
          );
        })}
      </div>
      <p>
        {counts.size
          ? "你选过的心情 · " +
            Array.from(counts, ([k, v]) => k + " × " + v).join("   ")
          : "这七天共保存 " + week.length + " 幅作品"}
      </p>
    </div>
  );
}
