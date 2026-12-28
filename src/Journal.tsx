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
function FeedbackDeck({ card }: { card: Card }) {
  const palette = (card.palette || []).slice(0, 3);
  const colors = palette.length
    ? `主要颜色是${palette.map((p) => `${p.name} ${p.share}%`).join("、")}。`
    : "这幅画的颜色分布还没有形成稳定的像素摘要。";
  const facts = [card.desc, colors, card.change]
    .filter((fact): fact is string => Boolean(fact) && fact !== card.question)
    .filter((fact, index, all) => all.indexOf(fact) === index)
    .slice(0, 3);
  const userChoice = card.mood
    ? `你亲自给这一刻选了「${card.mood}」。这个词属于你，不是 AI 的判断。`
    : "心情还没有命名。你可以先保留它，也可以从下面选一个词。";
  const nextQuestion = card.question || "如果只放大一个细节，你最想继续聊哪一处？";
  return (
    <section className="feedback-deck" aria-label="分层画面反馈">
      <div className="feedback-deck-head">
        <strong>先把这幅画看完整</strong>
        <small>事实、你的选择和开放问题分开呈现</small>
      </div>
      <div className="feedback-deck-grid">
        <article className="feedback-card feedback-fact">
          <span>像素观察</span>
          <strong>我能核对到的画面</strong>
          {facts.map((fact) => <p key={fact}>{fact}</p>)}
        </article>
        <article className="feedback-card feedback-author">
          <span>你的选择</span>
          <strong>这幅画对你意味着什么</strong>
          <p>{userChoice}</p>
          <small>私密手记仍只保存在本机，不会自动发送。</small>
        </article>
        <article className="feedback-card feedback-open">
          <span>开放探索</span>
          <strong>还可以从这里继续</strong>
          <p>{nextQuestion}</p>
          <small>这是一个邀请，不是结论，也不是心理诊断。</small>
        </article>
      </div>
    </section>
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
      <FeedbackDeck card={card} />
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
