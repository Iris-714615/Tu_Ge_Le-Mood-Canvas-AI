import { FeelingPair } from "./FeelingPair";
import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ScanLine,
  X,
  Heart,
  RefreshCw,
  Check,
  MessageCircle,
  Sparkles,
  BookOpen,
  Copy,
} from "lucide-react";
import { day, type Card, type Palette, type PersonalMeaning } from "./archive";
import { recordRating, type ReplyRatings, type RatingAxis, type RatingValue } from "./reply-rating";
const endpoint = "http://127.0.0.1:17863";
const options = [
  ["listen", "听我说"],
  ["ask", "问我一句"],
  ["act", "给个小行动"],
] as const;
type Mode = (typeof options)[number][0];
const modeLabels: Record<Mode, string> = {
  listen: "听我说",
  ask: "问我一句",
  act: "给个小行动",
};
const replyAngleLabels: Record<string, string> = {
  event: "事情脉络",
  feeling: "感受层次",
  relation: "人与关系",
  choice: "你的选择",
  future: "接下来",
  art: "画面细节",
  correction: "按你的更正",
};
type PsychologyCard = { id: string; category: string; title: string; anchor: string; principle: string; prompt: string; evidenceLevel: string; source: string; doi: string; scope: string };
type AiHealth = { ready?: boolean; recovering?: boolean; missing?: string[]; message?: string; version?: number };
function shouldUseFullReply(text: string, retry: false | "visual" | "voice") {
  if (retry === "visual") return false;
  const compact = text.replace(/\s/g, "");
  if (compact.length < 14) return false;
  const clauses = text.split(/[，,。！？!?；;]/).map((part) => part.trim()).filter(Boolean);
  const hasTurn = /(?:也|却|但|又|后来|现在|同时|反而|而是|还|终于|只是)/.test(text);
  const hasFeeling = /(?:开心|轻松|安心|踏实|担心|害怕|舍不得|失落|难过|生气|期待|疲惫|委屈|庆幸|孤单)/.test(text);
  return compact.length >= 18 || clauses.length >= 2 || hasTurn || hasFeeling;
}

type Reply = {
  paused?: boolean;
  authorOnly?: boolean;
  psychology?: PsychologyCard[];
  personalMeaning?: PersonalMeaning | null;
  meaningRelated?: boolean;
  contextualAcknowledgment?: boolean;
  selectedExploration?: PsychologyCard | null;
  id: number;
  clarify?: boolean;
  confirmation?: boolean;
  region?: [number, number] | null;
  requestFocus: [number, number] | null;
  seen: string;
  authored?: string;
  composition?: string;
  pixelFacts?: string;
  observationBasis?: "model" | "pixels" | "author";
  candidate?: string;
  visualNote?: boolean;
  replyFocus?: string[];
  expandedReply?: boolean;
  correctionAcknowledgment?: boolean;
  correctionCount?: number;
  correctionSummary?: string;
  qualitySignals?: { factCoverage?: number; emotionCoverage?: number; visualGrounded?: boolean; evidenceMode?: string; angleChanged?: boolean; visualDetailCount?: number; visualDetailsTotal?: number; visualRotationRequested?: boolean; visualRotationCount?: number; visualNoNewEvidence?: boolean; visualDetails?: { text: string; source?: string; mentioned?: boolean; new?: boolean; attributes?: { color?: string; mark?: string; position?: string; composition?: string } }[]; emotionEcho?: { text: string; mentioned?: boolean }[]; specific?: boolean; angle?: string };
  followupFallback?: boolean;
  followupUnavailable?: boolean;
  fallbackReply?: boolean;
  candidateSource?: "model" | "sketch" | "";
  replyAngle?: string;
  replyAngleLabel?: string;
  confirmedCandidate?: string;
  observationReceipt?: string;
  observationReused?: boolean;
  noNewVisualEvidence?: boolean;
  shift: string;
  letter: string;
  next: string;
  story: string;
  mode: Mode;
  corrected: boolean;
};
function validResponse(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  if (typeof r.seen !== "string" || !r.seen.trim() || (!r.letter && r.clarify !== true)) return false;
  const textFields = ["letter", "next", "shift", "composition", "authored", "pixelFacts", "candidate", "observationReceipt", "replyAngle", "replyAngleLabel", "confirmedCandidate"];
  if (textFields.some(key => r[key] != null && typeof r[key] !== "string")) return false;
  if (r.region != null && (!Array.isArray(r.region) || r.region.length !== 2 ||
    !r.region.every(n => Number.isFinite(n) && n >= 0 && n <= 1))) return false;
  if (r.replyFocus != null && (!Array.isArray(r.replyFocus) || !r.replyFocus.every(t => typeof t === "string"))) return false;
  const textObject = (item: unknown) => !!item && typeof item === "object" && !Array.isArray(item) &&
    Object.values(item).every(field => field == null || typeof field === "string" || typeof field === "boolean" || typeof field === "number");
  if (r.personalMeaning != null && !textObject(r.personalMeaning)) return false;
  if (r.selectedExploration != null && !textObject(r.selectedExploration)) return false;
  if (r.psychology != null && (!Array.isArray(r.psychology) || !r.psychology.every(textObject))) return false;
  return true;
}
const seeds = [
  "橙色弧线",
  "云朵轮廓",
  "山峰轮廓",
  "",
  "窗框",
  "小船",
  "种子",
  "笑脸轮廓",
];
async function jpeg(src: string) {
  if (!src) return "";
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = 720;
  c.height = 480;
  c.getContext("2d")!.drawImage(img, 0, 0, 720, 480);
  return c.toDataURL("image/jpeg", 0.92);
}
export function localPage() {
  return (
    typeof location !== "undefined" &&
    ["localhost", "127.0.0.1"].includes(location.hostname) &&
    location.port === "5173"
  );
}
function PaletteDetail({ palette }: { palette: Palette }) {
  const meaningful = palette.filter((ink, i) => i === 0 || ink.share >= 5).slice(0, 4);
  const minor = Math.max(0, 100 - meaningful.reduce((sum, ink) => sum + ink.share, 0));
  return (
    <div className="palette-detail">
      <div className="palette-track" aria-hidden="true">
        {meaningful.map((ink) => <span key={ink.name} style={{ background: ink.color, flexGrow: ink.share }} />)}
        {minor >= 2 && <span style={{ background: "#d8d7cb", flexGrow: minor }} />}
      </div>
      <div className="ink-palette">
        {meaningful.map((ink) => <span key={ink.name}><i style={{ background: ink.color }} />{ink.name} 约 {ink.share}%</span>)}
      </div>
      <small>按画中有颜色的笔迹估算，留白不计入比例。</small>
    </div>
  );
}
export function Letter({
  card,
  book,
  edit,
  editCorrections,
  editMeanings,
  shareContext = false,
  autoRead = false,
  onLeave,
}: {
  card: Card;
  book: Card[];
  edit: (value: string) => void;
  editCorrections: (values: string[]) => void;
  editMeanings: (values: PersonalMeaning[]) => void;
  shareContext?: boolean;
  autoRead?: boolean;
  onLeave?: () => void;
}) {
  const [mode, setMode] = useState<Mode>("listen"),
    [story, setStory] = useState(""),
    [thread, setThread] = useState<Reply[]>([]),
    [correct, setCorrect] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [focus, setFocus] = useState<[number, number] | null>(null),
    [zoom, setZoom] = useState(false);
  const [compare, setCompare] = useState(""),
    [support, setSupport] = useState(false),
    [slow, setSlow] = useState(false);
  const [lastRetry, setLastRetry] = useState<false | "visual" | "voice">(false);
  const [names, setNames] = useState<string[]>(() => (card.aiCorrections || []).slice(-8));
  const [meaningSubject, setMeaningSubject] = useState("");
  const [meaningText, setMeaningText] = useState("");
  const [meaningChoice, setMeaningChoice] = useState("");
  const [explorePrompt, setExplorePrompt] = useState<PsychologyCard | null>(null);
  const [feedback, setFeedback] = useState("");
  const copyTimer = useRef<number | undefined>(undefined);
  const [copyNotice, setCopyNotice] = useState("");
  const [look, setLook] = useState(false);
  const [ratings, setRatings] = useState<ReplyRatings>({});
  const [ratingNotice, setRatingNotice] = useState("");
  const [aiHealth, setAiHealth] = useState<AiHealth | null>(null);
  function rate(axis: RatingAxis, value: RatingValue) {
    try {
      recordRating(axis, value, ratings[axis]);
      setRatings((old) => ({ ...old, [axis]: value }));
      setRatingNotice(value === "yes"
        ? "谢谢，这次评价只留在本机。"
        : axis === "vision"
          ? "已记录。可以纠正我，或让我再看一处。"
          : axis === "natural" && prev?.story
            ? "已记录。可以点「换种说法」，让我重新回应这段话。"
            : "已记录。如果我理解错了，你可以告诉我哪里不对。");
    } catch { setRatingNotice("本机暂时无法保存评价。"); }
  }
  const pairDraft = useRef("");
  const pairBox = useRef<HTMLDetailsElement>(null);
  const responseStart = useRef<HTMLDivElement>(null);
  const recent = useRef<string[]>([]);
  const initialRead = useRef<(() => void) | null>(null);
  const didAutoRead = useRef(false);
  const nextReplyId = useRef(1);
  const input = useRef<HTMLTextAreaElement>(null),
    abort = useRef<AbortController | null>(null);
  const prev = thread.at(-1),
    old = book.filter((c) => c.id !== card.id),
    selected = old.find((c) => String(c.id) === compare);
  const meaningOptions = [card, ...old].flatMap((c) => (c.personalMeanings || []).map((m, i) => ({ key: `${c.id}-${i}`, label: c.title || "未命名画作", value: m })));
  const chosenMeaning = meaningOptions.find((m) => m.key === meaningChoice)?.value;
  const composition = prev?.visualNote
    ? (prev.composition || "").replace(prev.letter, "").trim()
    : prev?.composition;
  const shownComposition = composition?.includes("周围有较多留白。")
    ? composition.replace("主要笔迹周围都有明显留白。", "")
    : composition;
  const retryError = error && !story.trim() && !correct ? lastRetry : false;
  const aiStatus = !aiHealth ? "checking" : aiHealth.ready ? "ready" : aiHealth.recovering ? "recovering" : aiHealth.missing?.length ? "missing" : "offline";
  const aiStatusLabel = aiStatus === "ready"
    ? "本机 AI 已就绪"
    : aiStatus === "recovering"
      ? "本机 AI 正在恢复"
      : aiStatus === "missing"
        ? "本机 AI 需要补齐文件"
        : aiStatus === "checking"
          ? "正在检查本机 AI"
          : "本机 AI 暂未连接";
  const aiStatusDetail = aiHealth?.message || (aiStatus === "offline" ? "网页仍可使用，画作和故事会保留。" : "");
  const blocked = () =>
    /自杀|想死|结束生命|不想活|伤害自己|割腕|轻生|了结自己|活不下去|自残|跳楼|吞药|杀了他|杀了她|去死了/.test(
      (story + " " + card.title).replace(/[\s，。！？、…,.!?]/g, ""),
    );
  useEffect(() => () => { abort.current?.abort(); window.clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const checkHealth = async () => {
      try {
        const res = await fetch(endpoint + "/health", { credentials: "omit", cache: "no-store" });
        const value = await res.json().catch(() => null) as AiHealth | null;
        if (active) setAiHealth(res.ok && value ? value : { ready: false });
      } catch {
        if (active) setAiHealth({ ready: false });
      }
    };
    void checkHealth();
    timer = window.setInterval(() => { void checkHealth(); }, 8000);
    return () => { active = false; if (timer) window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!prev) return;
    responseStart.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [prev]);
  function focusStory() {
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView({ block: "center" });
  }
  async function copyReply(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice("回信已复制到剪贴板");
    } catch {
      setCopyNotice("当前浏览器不允许复制，请长按回信文字选择复制");
    }
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopyNotice(""), 2800);
  }
  function reset() {
    abort.current?.abort();
    pairDraft.current = "";
    setThread([]);
    setCopyNotice("");
    setNames([]);
    setFeedback("");
    setLook(false);
    setRatings({});
    setRatingNotice("");
    recent.current = [];
    setStory("");
    setFocus(null);
    setCorrect(false);
    setCompare("");
    setMeaningChoice("");
    setExplorePrompt(null);
    setLastRetry(false);
    setError("");
    setSupport(false);
    setZoom(false);
  }
  async function send(retry: false | "visual" | "voice" = false) {
    const words = retry ? prev?.story || "" : story.trim();
    if (busy) return;
    if (blocked()) {
      setSupport(true);
      return;
    }
    if (correct && !words) {
      input.current?.focus();
      return;
    }
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setLastRetry(retry);
    setError("");
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 6500);
    const timeout = setTimeout(() => ctrl.abort("timeout"), 100000);
    try {
      const [image, first, previous] = await Promise.all([
        jpeg(card.last),
        jpeg(card.first),
        jpeg(selected?.last || ""),
      ]);
      const data = {
        image,
        first,
        previous,
        focus: retry === "voice" && prev ? prev.requestFocus : focus,
        mode: retry ? prev?.mode || mode : mode,
        story: words,
        replyDepth: shouldUseFullReply(words, retry) ? "full" : "brief",
        ...(shareContext ? { title: card.title.slice(0, 40), mood: card.mood?.slice(0, 20), wish: card.wish?.slice(0, 30) } : {}),
        seed: seeds[card.task ?? 3] || "",
        seedChange: card.seedChange || "",
        delta: card.single ? "" : card.change,
        correction: correct || (retry && !!prev?.corrected),
        corrections: names,
        explorationId: words && !correct ? (retry ? prev?.selectedExploration?.id || "" : explorePrompt?.id || "") : "",
        priorPsychology: [...new Set(thread.flatMap((t) => (t.psychology || []).map((c) => c.id)))].slice(-12),
        personalMeaning: words && !correct ? (retry ? (meaningOptions.find((m) => JSON.stringify(m.value) === JSON.stringify(prev?.personalMeaning))?.value || null) : chosenMeaning || null) : null,
        observationReceipt: retry === "visual" ? "" : prev?.observationReceipt || "",
        priorObservation: retry === "visual" ? (prev?.seen || "").slice(0, 190) : "",
        feedback:
          retry === "visual"
            ? "刚才太笼统，换一个可核实的画面细节，用不同的角度说。"
            : retry === "voice"
              ? "这次回信有点模板化，请换一种说法，回应我说的具体事情和感受。"
              : feedback,
        avoid: recent.current.slice(-5),
        earlier: thread.slice(-4).map((t) => ({
          question: t.next || "",
          reply: t.letter,
          corrected: t.corrected,
          angle: t.replyAngle || "",
          answer: t.story,
        })),
      };
      const res = await fetch(endpoint + "/read", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Tugele": "3" },
        body: JSON.stringify(data),
        signal: ctrl.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        cache: "no-store",
      });
      if (res.status === 429) {
        setError("本机正在读另一幅画，稍后再试。");
        return;
      }
      if (res.status === 503) {
        setError(aiHealth?.message || "本机 AI 暂时不可用，画作和你写的话都已保留。稍等片刻再试。");
        return;
      }
      if (!res.ok) {
        setError("这次没能生成可靠的回应。可以换个说法，或稍后重试。");
        return;
      }
      const r = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (r?.support === true) {
        setSupport(true);
        return;
      }
      if (!validResponse(r)) {
        setError("回信格式异常，画作和输入都已保留。请重新试试。");
        return;
      }
      if (retry && (r.clarify || r.confirmation) && prev?.letter && !prev.confirmation) {
        setError(retry === "voice" ? "这次还没写出贴合你的新回信，先保留上一封。" : "我还没找到足够具体的新角度，先保留上一封回信。");
        return;
      }
      if (correct && words)
        setNames((old) => [...old.filter((n) => n !== words), words].slice(-8));
      if (r.letter) recent.current = [...recent.current, r.letter].slice(-5);
      setLook(false);
      setRatings({});
      setRatingNotice("");
      setFeedback("");
      const id = nextReplyId.current++;
      setThread((list) =>
        [
          ...(retry ? list.slice(0, -1) : list),
          {
            ...r,
            id,
            requestFocus: data.focus,
            story: words,
            mode: r.effectiveMode || mode,
            corrected: correct || (retry && !!prev?.corrected),
          },
        ].slice(-5),
      );
      if (!retry) { pairDraft.current = ""; setStory(""); setMeaningChoice(""); setExplorePrompt(null); }
      if (r.paused) setMode("listen");
      setCorrect(false);
      setZoom(false);
    } catch {
      if (!ctrl.signal.aborted)
        setError(
          "没有连上本机读画服务。请启动涂个乐 AI 后重试，画作仍可保存。",
        );
      else if (ctrl.signal.reason === "timeout")
        setError("等得有点久，文字已保留，稍后可以重试。");
    } finally {
      clearTimeout(timeout);
      clearTimeout(slowTimer);
      setBusy(false);
    }
  }
  // The explicit invitation button is the start of the reading journey. Reopening a
  // saved drawing requires the same invitation. Delay one tick for React StrictMode.
  if (initialRead.current === null) initialRead.current = () => { void send(); };
  useEffect(() => {
    if (!autoRead || didAutoRead.current) return;
    const timer = window.setTimeout(() => {
      didAutoRead.current = true;
      initialRead.current?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoRead]);
  if (support)
    return (
      <div className="support" role="alert">
        <strong>先照顾此刻的安全</strong>
        <p>
          如果你或身边的人可能马上受伤，请先远离危险物品，去有人的地方，联系当地紧急服务或请可信任的人立刻来陪你。
        </p>
        <p>
          可以直接发一句「我现在不太安全，能来陪我一下吗？」这里无法提供紧急救援。
        </p>
        <button type="button"
          onClick={() => {
            setSupport(false);
            setStory("");
          }}
        >
          回到画作
        </button>
      </div>
    );
  return (
    <div className="letter">
      <div className="letter-head">
        <img className="artMini" alt="当前画作" src={card.last} />
        <span>
          <MessageCircle /> 本机 AI · 看画回信
        </span>
        <small className={`ai-health ai-health-${aiStatus}`} role="status" title={aiStatusDetail || undefined}>
          <i aria-hidden="true" /> {aiStatusLabel}
        </small>
        {thread.length > 0 && <button type="button" onClick={reset}>清空对话</button>}
        {onLeave && <button type="button" onClick={() => {
          if ((thread.length || story || meaningSubject || meaningText) && !confirm("返回后将清空本次对话和未发送的文字。已选入的回信会保留。")) return;
          abort.current?.abort();
          onLeave();
        }}>返回手记</button>}
      </div>
      {!prev && (
        <div className="first-read-preview" aria-live="polite">
          <strong>{busy ? "这幅画正在被认真阅读" : error ? "画已经完成，回信可以稍后再取" : "先看看你画下的这一刻"}</strong>
          <p>{card.desc}</p>
          {card.palette?.length ? <div className="ink-palette">{card.palette.filter((ink, i) => i === 0 || ink.share >= 5).slice(0, 4).map((ink) => <span key={ink.name}><i style={{ background: ink.color }} />{ink.name}</span>)}</div> : null}
          <small>以上为本机像素分析，画的含义由你决定。</small>
        </div>
      )}
      {thread.length > 1 && (
        <details>
          <summary>前面的对话 · {thread.length - 1}</summary>
          {thread.slice(0, -1).map((t) => (
            <div className="earlier" key={t.id}>
              {t.story && <q>{t.story}</q>}
              <p>
                {t.letter} {t.next}
              </p>
            </div>
          ))}
        </details>
      )}
      {prev && (
        <div className="letter-body" aria-live="polite">
          {prev.story && <div className="mywords">{prev.story}</div>}
          {prev.story && <div className="reply-first" ref={responseStart}>
            <div className="feedback-heading"><span>✦</span> {prev.paused ? "聊到这里" : "给你的回信"}<small className="reply-angle">回应方式 · {modeLabels[prev.mode]}{prev.replyAngleLabel || replyAngleLabels[prev.replyAngle || ""] ? ` · ${prev.replyAngleLabel || replyAngleLabels[prev.replyAngle || ""]}` : ""}</small></div>
            {prev.qualitySignals && (
              <div className="quality-signals">
                <small>{prev.story && prev.qualitySignals.visualDetailsTotal && !prev.qualitySignals.visualDetailCount
                  ? "画面观察已单独核对"
                  : `${prev.qualitySignals.visualGrounded ? "画面有依据" : "按你的话回应"} · ${prev.qualitySignals.visualGrounded && prev.qualitySignals.visualDetailsTotal ? `回信展开 ${prev.qualitySignals.visualDetailCount || 0}/${prev.qualitySignals.visualDetailsTotal} 处细节` : prev.qualitySignals.specific ? "有具体内容" : "待补充细节"}`}</small>
                {prev.qualitySignals.evidenceMode === "visual+author" && <small className="evidence-layer-note">画面观察与自述分开核对</small>}
                {prev.qualitySignals.angleChanged && <small className="angle-change-note">本轮换了回应角度</small>}
                {!!prev.qualitySignals.emotionEcho?.length && (
                  <>
                    <small className="emotion-echo">{prev.qualitySignals.emotionEcho.every((item) => item.mentioned) ? "保留了你说出的感受" : `接住了 ${prev.qualitySignals.emotionEcho.filter((item) => item.mentioned).length}/${prev.qualitySignals.emotionEcho.length} 个感受词`}</small>
                    <section className="emotion-layer" aria-label="你说出的感受">
                      <span>你刚才说到</span>
                      <div className="emotion-layer-chips">
                        {prev.qualitySignals.emotionEcho.slice(0, 3).map((item) => (
                          <span key={item.text} className={item.mentioned ? "heard" : "missed"}>「{item.text}」</span>
                        ))}
                      </div>
                      <small>{prev.qualitySignals.emotionEcho.every((item) => item.mentioned) ? "这些感受都按你的原话留下了。" : "有一层还没有接住，你可以直接纠正我。"}</small>
                    </section>
                  </>
                )}
                {prev.qualitySignals.visualRotationRequested && (
                  <small className="rotation-echo">{prev.qualitySignals.visualRotationCount ? `换角度新增 ${prev.qualitySignals.visualRotationCount} 处画面依据` : "这次没有找到新的画面依据"}</small>
                )}
                {!!prev.qualitySignals.visualDetails?.length && (
                  <details className="visual-detail-map">
                    <summary>查看画面依据</summary>
                    <ul>
                      {prev.qualitySignals.visualDetails.map((detail) => {
                        const attributes = detail.attributes
                          ? [detail.attributes.color, detail.attributes.mark, detail.attributes.position, detail.attributes.composition].filter(Boolean).join(" · ")
                          : "";
                        return (
                          <li key={`${detail.text}-${detail.source || "visual"}`} className={detail.mentioned ? "mentioned" : "unmentioned"}>
                            <span aria-hidden="true">{detail.mentioned ? "✓" : "·"}</span> {detail.text}{attributes ? `（${attributes}）` : ""}{!detail.mentioned && "（已核实，回信未展开）"}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </div>
            )}
            {prev.authorOnly && <small>只回应你说的感受和选择</small>}
            {prev.fallbackReply && <small>先按你的原话接住，不替你补写没有说的含义</small>}
            {prev.clarify ? <p>我暂时没有把握读准这段话。你愿意说多少，都由你决定。</p> : <p>{prev.letter}</p>}
            {prev.next && <div className="follow">{prev.followupFallback && <small className="followup-note">可选交流提示</small>}{prev.next}</div>}
            {!prev.paused && <button type="button" className="story-jump" disabled={busy} onClick={focusStory}>接着说 <ArrowRight /></button>}
          </div>}
          {!prev.paused && <>
          {prev.visualNote && <div className="read-actions">
            <button type="button" className="story-jump" disabled={busy} onClick={focusStory}>说说我的感受 <ArrowRight /></button>
            <button type="button" className="story-jump" disabled={busy} onClick={() => {
              if (pairBox.current) { pairBox.current.open = true; pairBox.current.scrollIntoView({ block: "center" }); }
            }}>对照画前画后</button>
          </div>}
          <div className="feedback-heading"><span>{prev.story ? "02" : "01"}</span> 我在画里看到了</div>
          <button type="button"
            className="observation inspect"
            aria-expanded={look}
            onClick={() => setLook(!look)}
          >
            <ScanLine />
            <span>{prev.observationBasis && <small className="observation-basis">{prev.observationBasis === "model" ? "AI 初读 · 可纠正" : prev.observationBasis === "author" ? "沿用你的命名" : "像素核对"}</small>}{prev.seen}</span>
            <span>{look ? "收起" : "看原画"}</span>
          </button>
          {!!prev.qualitySignals?.visualDetails?.length && (
            <section className="visual-evidence" aria-label="画面里的可核对细节">
              <div className="visual-evidence-head">
                <span>画面里的可核对细节</span>
                <small>{Math.min(prev.qualitySignals.visualDetails.length, 3)} 处</small>
              </div>
              <ul>
                {prev.qualitySignals.visualDetails.slice(0, 3).map((detail) => {
                  const attributes = detail.attributes
                    ? [detail.attributes.color, detail.attributes.mark, detail.attributes.position, detail.attributes.composition].filter(Boolean).join(" · ")
                    : "";
                  const sourceLabel = detail.source?.includes("pixelFacts")
                    ? "像素核对"
                    : detail.source?.includes("composition")
                      ? "构图核对"
                      : detail.source?.includes("author")
                        ? "沿用你的命名"
                        : "AI 初读 · 可纠正";
                  return <li key={`evidence-${detail.text}-${detail.source || "visual"}`}><span aria-hidden="true">✓</span><div>{detail.text}{attributes ? <small>{attributes}</small> : null}<small>{sourceLabel}</small></div></li>;
                })}
              </ul>
              <small className="visual-evidence-note">这里只列当前读画流程拿到的观察，AI 初读仍可以由你纠正，画的含义由你决定。</small>
            </section>
          )}
          {prev.noNewVisualEvidence && (
            <div className="verified-proof no-new-visual" role="status">这次再次核对后，没有找到比上一轮更可靠的新细节。我保留这个结果，不把重复观察说成新发现。</div>
          )}
          {look && (
            <div className="art-proof">
              <img src={card.last} alt="核对当前画面" />
              {prev.region && (
                <i
                  style={{
                    left: prev.region[0] * 100 + "%",
                    top: prev.region[1] * 100 + "%",
                  }}
                />
              )}
            </div>
          )}
          {look && prev.pixelFacts && prev.observationBasis === "model" && <div className="verified-proof">像素核对 · {prev.pixelFacts}</div>}
          {prev.confirmedCandidate && <div className="verified-proof">已确认是「{prev.confirmedCandidate}」。接下来的回信会沿用你的命名。</div>}
          {prev.candidate && (
            <div className="candidate-confirm">
              <p>想确认一下，它像「{prev.candidate}」吗？<small>{prev.candidateSource === "sketch" ? "线稿识别的一种猜测，由你决定它叫什么" : "由你决定它叫什么"}</small></p>
              <div>
                <button type="button" disabled={busy} onClick={() => {
                  const name = prev.candidate!;
                  setNames((old) => [...old.filter((n) => n !== "这是" + name), "这是" + name].slice(-8));
                  setThread((old) => old.map((t,i)=>i===old.length-1 ? {...t, candidate:"", confirmedCandidate:name, observationReceipt:""} : t));
                }}>是的</button>
                <button type="button" disabled={busy} onClick={() => {
                  setCorrect(true);setFeedback("物件候选需要更正，以作者新命名为准");setStory((old) => old.trim() ? old : "这是");input.current?.focus();
                }}>不是，我来命名</button>
              </div>
            </div>
          )}
          {shownComposition && (
            <div className="composition-proof"><span>构图细节</span>{shownComposition}</div>
          )}
          {prev.authored && (
            <div className="author-proof"><span>你的笔迹</span>{prev.authored}</div>
          )}
          {prev.shift && prev.shift !== prev.seen && !(prev.visualNote && prev.shift === prev.letter) && (
            <div className="shift">{prev.shift}</div>
          )}
          {prev.visualNote && !!card.palette?.length && (
            <div className="visual-colors">
              {card.single && <div className="visual-distribution"><strong>笔迹分布</strong><span>{card.desc.split("。")[0]}。</span></div>}
              <strong>画面用色</strong>
              <PaletteDetail palette={card.palette} />
            </div>
          )}
          {!prev.story && !prev.visualNote && <div className="feedback-heading response-heading"><span>02</span> 这幅画的回应</div>}
          {!prev.confirmation && prev.replyFocus?.some((part) => part && prev.story.includes(part) && part !== prev.story) && (
            <div className="listened-focus"><small>我特别留意到的原话</small><div>{prev.replyFocus.filter((part) => part && prev.story.includes(part) && part !== prev.story).slice(0, 2).map((part) => <q key={part}>{part}</q>)}</div></div>
          )}
          {!prev.story && prev.clarify ? (
            <div className="uncertain">
              这次我还没找到准确的回应。我先保留上面的画面观察，不替你判断感受。
            </div>
          ) : (
            <>
              {prev.visualNote && <div className="certainty">先看画面 · 这里只说能复核的细节</div>}
              {prev.confirmation && (
                <div className="certainty">{prev.correctionAcknowledgment ? <>已接收你的更正{prev.correctionCount ? ` · 已连续记住 ${prev.correctionCount} 条` : ""}{prev.correctionSummary ? ` · 当前按「${prev.correctionSummary}」继续` : ""} · 接下来沿用</> : prev.contextualAcknowledgment ? "已核对你之前和今天的自述" : "先确认我听到了什么 · 这次暂不推断"}</div>
              )}
              {!prev.story && (!prev.confirmation || prev.letter !== prev.seen) && !(prev.visualNote && prev.letter === prev.seen) && <p>{prev.letter}</p>}
            </>
          )}
          {!!prev.psychology?.length && !prev.story && (
            <section className="psychology-panel" aria-label="绘画心理探索">
              <div className="feedback-heading"><span>✦</span> 选一处，聊聊它对你的意义</div>
              <small>含义由你决定。点选后，可以用一句话回答。</small>
              {prev.psychology.slice(0, 2).map((c) => (
                <div key={c.id} className="psychology-card">
                  <div className="psychology-card-label"><span>{c.category}</span><strong>{c.title}</strong></div>
                  <small>{c.anchor}</small>
                  <p>{c.prompt}</p>
                  <button type="button" disabled={busy} onClick={() => { setExplorePrompt(c); focusStory(); }}>聊聊这一点 <ArrowRight /></button>
                  <details><summary>方法与依据</summary><p>{c.principle}</p><small>{c.evidenceLevel === "research-informed" ? "研究启发" : "开放式创作练习"} · {c.source}</small><small>{c.scope}</small>{c.doi && <small>DOI {c.doi}</small>}</details>
                </div>
              ))}
            </section>
          )}
          {!!prev.story && !!prev.psychology?.length && <details className="psychology-methods"><summary>这次参考的交流方法 · {prev.psychology.length} 个</summary>{prev.psychology.map((c) => <div key={c.id}><strong>{c.title}</strong><p>{c.principle}</p><small>{c.evidenceLevel === "research-informed" ? "研究启发" : "开放式创作练习"} · {c.source}{c.doi ? ` · DOI ${c.doi}` : ""}</small><small>{c.scope}</small></div>)}</details>}
          {prev.selectedExploration && <div className="meaning-used"><small>你选择聊的角度 · {prev.selectedExploration.title}</small><p>{prev.selectedExploration.prompt}</p></div>}
          {prev.personalMeaning && !prev.contextualAcknowledgment && <div className="meaning-used"><small>{prev.meaningRelated ? "这次你再次提到了这个颜色或意象" : "本次你主动提供的旧画含义"}</small><p>你之前为「{prev.personalMeaning.subject}」留下了这句含义：{prev.personalMeaning.meaning}</p><small>这一次的含义也可以与上次不同，由你来决定。</small></div>}
          {!prev.story && prev.next && <div className="follow">{prev.followupFallback && <small className="followup-note">可选交流提示</small>}{prev.next}</div>}
          {prev.followupUnavailable && <small className="followup-note">这次先停在回信，暂时没有足够贴合的新问题或行动。</small>}

          <div className="reply-controls">
            {!!prev.letter && <button type="button" disabled={busy} onClick={() => void copyReply(prev.letter)}><Copy /> 复制回信</button>}
            <button type="button"
              disabled={busy}
              onClick={() => {
                setCorrect(true);
                setFeedback("更正刚才的理解，以我这次说的为准");
                input.current?.focus();
              }}
            >
              我想纠正一下
            </button>
            <button type="button"
              disabled={busy || correct || !!story.trim()}
              onClick={() => send("visual")}
            >
              换个角度
            </button>
            {prev.story && !prev.correctionAcknowledgment && (
              <button
                type="button"
                disabled={busy || correct || !!story.trim()}
                onClick={() => send("voice")}
              >
                换种说法
              </button>
            )}
            {!!prev.letter && (
              <button type="button"
                disabled={busy}
                onClick={() =>
                  edit(card.letter === prev.letter ? "" : prev.letter)
                }
              >
                {card.letter === prev.letter ? (
                  <>
                    <Check />
                    已选入画册
                  </>
                ) : (
                  <>
                    <Heart />
                    留下这句
                  </>
                )}
              </button>
            )}
          </div>
          {copyNotice && <small className="copy-notice" role="status">{copyNotice}</small>}
          {!prev.clarify && (
            <details className="reply-rating" key={thread.length + prev.letter}>
              <summary>这封回信理解你了吗？ <small>可选评价</small></summary>
              <p className="rating-note">只在本机记录选项次数，不保存画作、故事或回信文字。</p>
              {([
                ["vision", "画面看准了吗？", "看准了", "有误读"],
                ...(prev.story ? [["emotion", "心情被接住了吗？", "被理解了", "没接住"]] : []),
                ["natural", "这次回应够具体吗？", "具体自然", "有点模板化"],
              ] as [RatingAxis, string, string, string][]).map(([axis, question, yes, no]) => (
                <div className="rating-row" key={axis}>
                  <span>{question}</span>
                  <div>{([ ["yes", yes], ["no", no] ] as const).map(([value, label]) => (
                    <button type="button" key={value} aria-pressed={ratings[axis] === value} onClick={() => rate(axis, value)}>{label}</button>
                  ))}</div>
                </div>
              ))}
              {ratingNotice && <small role="status">{ratingNotice}</small>}
            </details>
          )}
          </>}
          {!!prev.letter && card.letter === prev.letter && (
            <small>
              点下方「
              {book.some((t) => t.id === card.id) ? "更新画册" : "存入画册"}
              」保存。回信不随图片导出。
            </small>
          )}
        </div>
      )}
      {card.letter && card.letter !== prev?.letter && (
        <div className="pinned">
          <span>已选的回信</span>
          <p>{card.letter}</p>
          <button type="button" onClick={() => edit("")}>取消选入</button>
        </div>
      )}
      {(names.length > 0 || !!card.aiCorrections?.length) && (
        <details className="myNames">
          <summary>本幅画已记下 {names.length} 条更正</summary>
          {names.map((n) => <p key={n}>{n}</p>)}
          <p className="rating-note">只在你选择保留并存入画册后，才会随这幅画保存。下次续聊时用这些更正。</p>
          <div className="memory-actions">
            {!!names.length && (
              <button type="button" disabled={JSON.stringify(card.aiCorrections || []) === JSON.stringify(names)} onClick={() => editCorrections(names)}>
                {JSON.stringify(card.aiCorrections || []) === JSON.stringify(names) ? "已选为随画保存" : "随画保留这些更正"}
              </button>
            )}
            {!names.length && !!card.aiCorrections?.length && <button type="button" onClick={() => setNames(card.aiCorrections || [])}>使用已保留的更正</button>}
            {!!card.aiCorrections?.length && <button type="button" onClick={() => editCorrections([])}>取消随画保留</button>}
          </div>
        </details>
      )}
      {prev?.paused && <button type="button" className="story-jump" onClick={reset}>重新开始对话 <ArrowRight /></button>}
      <fieldset disabled={busy} hidden={prev?.paused}>
        {!correct && !prev?.story && (
          <div className="story-invitation">
            <div className="feedback-heading"><span>{prev ? "02" : "✦"}</span> 这幅画对你来说是什么？</div>
            <p>只要一句就好。告诉我一件事、一个感受，或者你最在意的细节，我会从这里继续回应。暂时不想说，也可以先只看画面。</p>
            {prev?.visualNote && !prev.psychology?.length && card.single && card.question && <div className="drawing-reflection"><small>从你的画出发</small><p>{card.question}</p></div>}
            <div className="story-starters">
              {[["聊聊今天", "今天，"], ["说说心情", "我画这幅画时，"], ["指出重点", "这幅画里，我最想让你看到的是"]].map(([label, beginning]) => <button type="button" key={label} onClick={() => {
                if (!story.trim()) setStory(beginning);
                input.current?.focus();
              }}>{label}</button>)}
            </div>
            <div className="mood-start"><span>如果不想打字，选一个此刻的感受</span>
              <div className="story-starters">{["轻松", "开心", "疲惫", "失落", "生气", "说不清"].map((feeling) => <button type="button" key={feeling} aria-pressed={story === `我此刻的感受是${feeling}。`} onClick={() => {
                const draft = `我此刻的感受是${feeling}。`;
                setStory((old) => {
                  const body = old.replace(/\s*我此刻的感受是(?:轻松|开心|疲惫|失落|生气|说不清)。$/, "").trim();
                  return body && body.length + draft.length + 1 > 220 ? old : body ? `${body} ${draft}` : draft;
                });
                input.current?.focus();
              }}>{feeling}</button>)}</div>
            </div>
            <small>选中的感受会填入下方输入框，由你确认后发送；也可以跳过。</small>
          </div>
        )}
        {explorePrompt && <div className="drawing-reflection"><small>你选择的探索角度</small><p>{explorePrompt.prompt}</p><button type="button" onClick={() => setExplorePrompt(null)}>取消这个角度</button></div>}
        <details className="personal-meaning">
          <summary>我的绘画含义 {card.personalMeanings?.length ? `· ${card.personalMeanings.length} 条` : "· 可选"}</summary>
          <p>比如你觉得某种颜色或物件代表一段特别的记忆。只有你亲自写下并存入画册，才会保留。</p>
          {(card.personalMeanings || []).map((m, i) => <div className="meaning-entry" key={JSON.stringify([m.subject, m.meaning])}><div><strong>{m.subject}</strong><p>{m.meaning}</p></div><button type="button" onClick={() => { setMeaningChoice(""); editMeanings((card.personalMeanings || []).filter((_, n) => n !== i)); }}>移除</button></div>)}
          {(card.personalMeanings || []).length < 3 && <div className="meaning-fields">
            <label>颜色、图形或物件<input maxLength={24} value={meaningSubject} onChange={(e) => setMeaningSubject(e.target.value)} placeholder="例如：蓝色" /></label>
            <label>它对我意味着<textarea maxLength={100} rows={2} value={meaningText} onChange={(e) => setMeaningText(e.target.value)} placeholder="只写你愿意记下的含义" /></label>
            <button type="button" disabled={!meaningSubject.trim() || !meaningText.trim()} onClick={() => { editMeanings([...(card.personalMeanings || []), { subject: meaningSubject.trim(), meaning: meaningText.trim() }]); setMeaningSubject(""); setMeaningText(""); }}>随画记住</button>
          </div>}
          <small>添加或移除后，点「存入画册」或「更新画册」保存更改。含义默认留在本机画册。</small>
        </details>
        {!!meaningOptions.length && <div className="meaning-choice"><label>本次回信可选用一条自己确认的旧画含义<select value={meaningChoice} onChange={(e) => setMeaningChoice(e.target.value)}><option value="">不提供（默认）</option>{meaningOptions.map((m) => <option value={m.key} key={m.key}>{m.label} · {m.value.subject}</option>)}</select></label>{chosenMeaning && <p>本次发送时附上「{chosenMeaning.subject}」{chosenMeaning.meaning}。只用于这次回信。</p>}</div>}
        <div className="mode-label">你希望我怎样回应？</div>
        <div className="modes">
          {options.map(([v, label]) => (
            <button type="button"
              key={v}
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
            >
              {label}
            </button>
          ))}
        </div>
        {correct && (
          <button type="button"
            className="cancelFix"
            onClick={() => {
              setCorrect(false);
              setFeedback("");
            }}
          >
            按你的说法重新看 <X />
          </button>
        )}
        {correct && (
          <div className="fixKinds">
            {["看错了画", "误会了心情", "说得太笼统"].map((label) => (
              <button type="button"
                key={label}
                aria-pressed={label === feedback}
                onClick={() => {
                  setFeedback(label);
                  input.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {!correct && <FeelingPair box={pairBox} key={prev?.id ?? 0} onDraft={(draft) => {
          const previous = pairDraft.current;
          const body = previous && story.endsWith(previous) ? story.slice(0, -previous.length).trimEnd() : story;
          if (body.endsWith(draft)) { focusStory(); return; }
          if (body.length + draft.length + (body ? 1 : 0) > 220) {
            setError("草稿空间不足，你写的内容已保留。请缩短后再添加。");
            return;
          }
          pairDraft.current = draft;
          setStory(body ? `${body} ${draft}` : draft);
          setError("");
          focusStory();
        }} />}
        <textarea
          ref={input}
          aria-label="告诉 AI 这幅画的故事"
          maxLength={220}
          value={story}
          onChange={(e) => { pairDraft.current = ""; setStory(e.target.value); }}
          placeholder={
            correct
              ? feedback === "误会了心情"
                ? "你当时的感受是什么？可以同时有好几种。"
                : "哪一处看错了？它对你来说是什么？"
              : prev?.story
                ? "还想说点什么？"
                : "这幅画里，哪一处对你特别重要？也可以先听听 AI 看到了什么。"
          }
        />
        <div className="shortcuts">
          <button type="button" aria-expanded={zoom} onClick={() => setZoom(!zoom)}>
            <ScanLine />
            {focus ? "已标出一处" : "指给 AI 看"}
          </button>
          {old.length > 0 && (
            <label>
              <BookOpen />
              <select
                aria-label="选一张旧画对照"
                value={compare}
                onChange={(e) => setCompare(e.target.value)}
              >
                <option value="">和旧画对照</option>
                {old.map((c) => (
                  <option key={c.id} value={c.id}>
                    {day(c.id)} · {c.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {zoom && (
          <div className="focusbox">
            <div>点一下你希望 AI 细看的地方</div>
            <button type="button"
              aria-label="标注画面位置"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setFocus(
                  e.detail
                    ? [
                        (e.clientX - r.left) / r.width,
                        (e.clientY - r.top) / r.height,
                      ]
                    : [0.5, 0.5],
                );
              }}
            >
              <img src={card.last} alt="标出画里的细节" />
              {focus && (
                <i
                  style={{
                    left: focus[0] * 100 + "%",
                    top: focus[1] * 100 + "%",
                  }}
                />
              )}
            </button>
            <div className="reply-controls">
              <button type="button" onClick={() => setFocus(null)}>取消标注</button>
              <button type="button" onClick={() => setZoom(false)}>完成</button>
            </div>
          </div>
        )}
        {selected && <small>只对照所选旧画的画面，不读取旧手记。</small>}
      </fieldset>
      {error && <output role="alert">{error}</output>}
      {!prev?.paused && (busy ? (
        <div className="waiting" role="status">
          <RefreshCw />
          {slow ? "还在认真核对细节，你可以先看画。" : story.trim() ? "正在读你的故事，准备回信…" : "正在辨认颜色、形状和画里的细节…"}
          <button type="button" onClick={() => abort.current?.abort()}>取消</button>
        </div>
      ) : (
        <button type="button" className="primary send" onClick={() => send(retryError)}>
          <Sparkles />
          {retryError === "voice"
            ? "再换种说法"
            : retryError === "visual"
              ? "再看一个角度"
              : error && !story.trim()
                ? "重新试试"
                : correct
                  ? "重新看这幅画"
                  : prev
                    ? story.trim() ? "听 AI 回应我的故事" : "继续读画"
                    : story.trim() ? "听 AI 回应我的故事" : "听听这幅画的回信"}
          <ArrowRight />
        </button>
      ))}
      <small className="letter-privacy">回信可选入画册，故事不会自动保存。绘画含义由你主动选择后才用于回信，私密手记不会发送。</small>
    </div>
  );
}
