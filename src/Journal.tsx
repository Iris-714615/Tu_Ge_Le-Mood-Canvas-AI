import { useState } from "react";
import { day, type Card, type Palette } from "./archive";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ProductLocale } from "./product-locale";
const moods = ["轻松", "期待", "平静", "疲惫", "烦乱", "低落"];
const moodEn: Record<string, string> = { "轻松": "At ease", "期待": "Hopeful", "平静": "Calm", "疲惫": "Tired", "烦乱": "Restless", "低落": "Low" };
export function Ink({ palette, locale = "zh" }: { palette?: Palette; locale?: ProductLocale }) {
  if (!palette) return null;
  return (
    <fieldset className="inks" aria-label={locale === "en" ? "Drawing palette" : "画面配色"}>
      {palette.slice(0, 4).map((p) => (
        <span key={p.name}>
          <i style={{ background: p.color }} />
          {locale === "en" ? (p.name === "红" ? "Red" : p.name === "蓝" ? "Blue" : p.name === "绿" ? "Green" : p.name === "黄" ? "Yellow" : p.name) : p.name} {p.share}%
        </span>
      ))}
    </fieldset>
  );
}
function FeedbackDeck({ card, locale }: { card: Card; locale: ProductLocale }) {
  const palette = (card.palette || []).slice(0, 3);
  const colors = palette.length
    ? locale === "en"
      ? `Main colors ${palette.map((p) => `${p.name} ${p.share}%`).join(", ")}.`
      : `主要颜色是${palette.map((p) => `${p.name} ${p.share}%`).join("、")}。`
    : locale === "en" ? "The color distribution is not stable enough for a pixel summary yet." : "这幅画的颜色分布还没有形成稳定的像素摘要。";
  const facts = [card.desc, colors, card.change]
    .filter((fact): fact is string => Boolean(fact) && fact !== card.question)
    .filter((fact, index, all) => all.indexOf(fact) === index)
    .slice(0, 3);
  const userChoice = card.mood
    ? locale === "en"
      ? `You chose “${moodEn[card.mood] || card.mood}” for this moment. That word belongs to you, not to an AI judgment.`
      : `你亲自给这一刻选了「${card.mood}」。这个词属于你，不是 AI 的判断。`
    : locale === "en" ? "This feeling has no name yet. You can leave it open or choose a word below." : "心情还没有命名。你可以先保留它，也可以从下面选一个词。";
  const nextQuestion = card.question || (locale === "en" ? "If you could zoom into one detail, which would you keep talking about?" : "如果只放大一个细节，你最想继续聊哪一处？");
  return (
    <section className="feedback-deck" aria-label={locale === "en" ? "Layered drawing feedback" : "分层画面反馈"}>
      <div className="feedback-deck-head">
        <strong>{locale === "en" ? "See the whole drawing first" : "先把这幅画看完整"}</strong>
        <small>{locale === "en" ? "Facts, your choices and open questions stay separate" : "事实、你的选择和开放问题分开呈现"}</small>
      </div>
      <div className="feedback-deck-grid">
        <article className="feedback-card feedback-fact">
          <span>{locale === "en" ? "Pixel observation" : "像素观察"}</span>
          <strong>{locale === "en" ? "What I can verify in the drawing" : "我能核对到的画面"}</strong>
          {facts.map((fact) => <p key={fact}>{fact}</p>)}
        </article>
        <article className="feedback-card feedback-author">
          <span>{locale === "en" ? "Your choice" : "你的选择"}</span>
          <strong>{locale === "en" ? "What this drawing means to you" : "这幅画对你意味着什么"}</strong>
          <p>{userChoice}</p>
          <small>{locale === "en" ? "Private notes stay on this device and are never sent automatically." : "私密手记仍只保存在本机，不会自动发送。"}</small>
        </article>
        <article className="feedback-card feedback-open">
          <span>{locale === "en" ? "Open exploration" : "开放探索"}</span>
          <strong>{locale === "en" ? "Where you could go next" : "还可以从这里继续"}</strong>
          <p>{nextQuestion}</p>
          <small>{locale === "en" ? "An invitation, not a conclusion or a psychological diagnosis." : "这是一个邀请，不是结论，也不是心理诊断。"}</small>
        </article>
      </div>
    </section>
  );
}
export function Reflection({
  card,
  edit,
  locale = "zh",
}: {
  card: Card;
  edit: (c: Card) => void;
  locale?: ProductLocale;
}) {
  return (
    <div className="reflection">
      <FeedbackDeck card={card} locale={locale} />
      <Ink palette={card.palette} locale={locale} />
      <div className="prompt">
        {typeof location !== "undefined" && location.port === "5173"
          ? (locale === "en" ? "How I feel right now (optional)" : "我此刻的心情（选填）")
          : card.question}
      </div>
      <fieldset className="tags" aria-label={locale === "en" ? "Choose a feeling" : "自己选择心情"}>
        {moods.map((m) => (
          <button type="button"
            key={m}
            aria-pressed={card.mood === m}
            onClick={() => edit({ ...card, mood: card.mood === m ? "" : m })}
          >
            {locale === "en" ? moodEn[m] : m}
          </button>
        ))}
      </fieldset>
      <textarea
        aria-label={locale === "en" ? "Private note" : "私密手记"}
        value={card.note || ""}
        maxLength={160}
        onChange={(e) => edit({ ...card, note: e.target.value })}
        placeholder={locale === "en" ? "One line for yourself (optional, not printed on the image)" : "只给自己的一句话（选填，不印在图片上）"}
      />
      <button type="button" className="clear-note" disabled={!card.note} onClick={() => edit({ ...card, note: "" })}>{locale === "en" ? "Clear note" : "清空手记"}</button>
      <div className="note-meta">
        <small>{locale === "en" ? "Feelings and notes are not printed on the image. Notes are not used in the AI letter." : "心情和手记不印在图片上，手记不参与 AI 回信。"}</small>
        <small aria-live="polite">{(card.note || "").length} / 160</small>
      </div>
    </div>
  );
}
export function Week({
  book,
  filter,
  onFilter,
  locale = "zh",
}: {
  book: Card[];
  filter: string;
  onFilter: (v: string) => void;
  locale?: ProductLocale;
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
          aria-label={locale === "en" ? "Previous seven days" : "前七天"}
          disabled={!book.some((c) => day(c.id) < days[0])}
          onClick={() => {
            set(offset + 1);
            onFilter("");
          }}
        >
          <ChevronLeft />
        </button>
        <strong>
          {days[0].slice(5)} — {days[6].slice(5)} · {locale === "en" ? `${active} active days` : `画了 ${active} 天`}
        </strong>
        <button type="button"
          aria-label={locale === "en" ? "Next seven days" : "后七天"}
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
              aria-label={locale === "en" ? `${d}, ${works.length} drawings` : d + "，" + works.length + " 幅"}
              aria-pressed={filter === d}
              disabled={!works.length}
              onClick={() => onFilter(filter === d ? "" : d)}
            >
              {works.length ? (
                <img alt="" src={works[0].last} />
              ) : (
                <span>·</span>
              )}
              {locale === "en" ? d.slice(-2) : `${d.slice(-2)}日`}
            </button>
          );
        })}
      </div>
      <p>
        {counts.size
          ? (locale === "en" ? "Feelings you chose · " : "你选过的心情 · ") +
            Array.from(counts, ([k, v]) => (locale === "en" ? (moodEn[k] || k) : k) + " × " + v).join("   ")
          : (locale === "en" ? `Saved ${week.length} drawings this week` : "这七天共保存 " + week.length + " 幅作品")}
      </p>
    </div>
  );
}
