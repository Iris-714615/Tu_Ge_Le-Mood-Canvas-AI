import { acceptedReading, readingCharge, type ReadingSession } from "./billing/reading-session";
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
import { productCopy, type ProductLocale } from "./product-locale";
import { resultNudge } from "./billing/result-guidance";
import { classifyResponseLayer } from "./billing/response-layer";
import { mergeCorrections } from "./billing/correction-memory";
import { meaningChoices, selectedMeaning, type MeaningChoice } from "./reading-memory";
import { assessReplyQuality, redundantRewrite } from "./billing/reply-quality";
import { clarificationDecision } from "./billing/clarify";
import { ReadingStudioPanel } from "./components/ReadingStudioPanel";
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
const modeLabelsEn: Record<Mode, string> = {
  listen: "Listen to me",
  ask: "Ask a question",
  act: "Suggest a step",
};
type PsychologyCard = { id: string; category: string; title: string; anchor: string; principle: string; prompt: string; evidenceLevel: string; source: string; doi: string; scope: string };
type AiHealth = { ready?: boolean; recovering?: boolean; missing?: string[]; message?: string; version?: number };
function shouldUseFullReply(text: string, retry: false | "visual" | "voice" | "detail") {
  if (retry === "visual") return false;
  if (retry === "detail") return true;
  const compact = text.replace(/\s/g, "");
  const feelings = compact.match(/舍不得|失落|担心|害怕|紧张|轻松|开心|委屈|难过|高兴|期待|生气|疲惫|庆幸|安心|孤单/g);
  if (new Set(feelings).size >= 2) return true;
  if (compact.length < 14) return false;
  const clauses = text.split(/[，,。！？!?；;]/).map((part) => part.trim()).filter(Boolean);
  const hasTurn = /(?:也|却|但|又|后来|现在|同时|反而|而是|还|终于|只是)/.test(text);
  const hasFeeling = /(?:开心|轻松|安心|踏实|担心|害怕|舍不得|失落|难过|生气|期待|疲惫|委屈|庆幸|孤单)/.test(text);
  return compact.length >= 18 || clauses.length >= 2 || hasTurn || hasFeeling;
}

type Reply = {
  privateContext?: boolean;
  paused?: boolean;
  observationOnly?: boolean;
  quality?: ReturnType<typeof assessReplyQuality>;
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
  qualitySignals?: { emotionClauseMap?: { term: string; degree: string; clause: string }[]; factCoverage?: number; emotionCoverage?: number; visualGrounded?: boolean; evidenceMode?: string; angleChanged?: boolean; visualDetailCount?: number; visualDetailsTotal?: number; visualRotationRequested?: boolean; visualRotationCount?: number; visualNoNewEvidence?: boolean; visualDetails?: { text: string; source?: string; mentioned?: boolean; new?: boolean; attributes?: { color?: string; mark?: string; position?: string; composition?: string } }[]; emotionEcho?: { text: string; mentioned?: boolean }[]; specific?: boolean; angle?: string };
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
  if (typeof r.seen !== "string" || !r.seen.trim() || ((typeof r.letter !== "string" || !r.letter.trim()) && r.clarify !== true)) return false;
  const textFields = ["letter", "next", "shift", "composition", "authored", "pixelFacts", "candidate", "observationReceipt", "replyAngle", "replyAngleLabel", "confirmedCandidate"];
  if (textFields.some(key => r[key] != null && typeof r[key] !== "string")) return false;
  if (r.region != null && (!Array.isArray(r.region) || r.region.length !== 2 ||
    !r.region.every(n => Number.isFinite(n) && n >= 0 && n <= 1))) return false;
  if (r.replyFocus != null && (!Array.isArray(r.replyFocus) || !r.replyFocus.every(t => typeof t === "string"))) return false;
  const textObject = (item: unknown) => !!item && typeof item === "object" && !Array.isArray(item) &&
    Object.values(item).every(field => field == null || typeof field === "string" || typeof field === "boolean" || typeof field === "number");
  if (r.qualitySignals != null) {
    if (typeof r.qualitySignals !== "object" || Array.isArray(r.qualitySignals)) return false;
    const signals = r.qualitySignals as Record<string, unknown>;
    const clauses = signals.emotionClauseMap;
    if (clauses != null && (!Array.isArray(clauses) || !clauses.every(item => item && typeof item.term === "string" && typeof item.degree === "string" && typeof item.clause === "string"))) return false;
    for (const name of ["emotionEcho", "visualDetails"]) {
      const rows = signals[name];
      if (rows != null && (!Array.isArray(rows) || !rows.every(item => item && typeof item.text === "string" &&
        (item.source == null || typeof item.source === "string") && (item.mentioned == null || typeof item.mentioned === "boolean")))) return false;
    }
  }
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
function PaletteDetail({ palette, locale = "zh" }: { palette: Palette; locale?: ProductLocale }) {
  const meaningful = palette.filter((ink, i) => i === 0 || ink.share >= 5).slice(0, 4);
  const minor = Math.max(0, 100 - meaningful.reduce((sum, ink) => sum + ink.share, 0));
  return (
    <div className="palette-detail">
      <div className="palette-track" aria-hidden="true">
        {meaningful.map((ink) => <span key={ink.name} style={{ background: ink.color, flexGrow: ink.share }} />)}
        {minor >= 2 && <span style={{ background: "#d8d7cb", flexGrow: minor }} />}
      </div>
      <div className="ink-palette">
        {meaningful.map((ink) => <span key={ink.name}><i style={{ background: ink.color }} />{ink.name} {locale === "en" ? "≈" : "约"} {ink.share}%</span>)}
      </div>
      <small>{locale === "en" ? "Estimated from colored marks only. Empty space is excluded." : "按画中有颜色的笔迹估算，留白不计入比例。"}</small>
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
  locale = "zh",
  onRequestAccount,
  savedToBook = false,
  readingOwner = "guest",
  onConsume,
  onRelease,
  onLeave,
}: {
  card: Card;
  book: Card[];
  edit: (value: string) => void;
  editCorrections: (values: string[]) => void;
  editMeanings: (values: PersonalMeaning[]) => void;
  shareContext?: boolean;
  autoRead?: boolean;
  locale?: ProductLocale;
  onRequestAccount?: () => void;
  savedToBook?: boolean;
  readingOwner?: string;
  onConsume?: (units?: number, idempotencyKey?: string) => Promise<boolean>;
  onRelease?: (units?: number, idempotencyKey?: string) => Promise<boolean>;
  onLeave?: () => void;
}) {
  const copy = productCopy[locale];
  const currentModeLabels = locale === "en" ? modeLabelsEn : modeLabels;
  const ui = locale === "en" ? {
    currentArtwork: "Current drawing",
    localAi: "On-device AI · A letter from your drawing",
    clearConversation: "Clear conversation",
    backToNote: "Back to note",
    leaveConfirm: "Going back will clear this conversation and any unsent text. Saved letters stay in your sketchbook.",
    readingTitle: "This drawing is being read with care",
    readyLater: "The drawing is ready. You can return for the letter later.",
    firstMoment: "Look at the moment you drew",
    pixelNote: "This is a local pixel reading. The meaning of the drawing is yours to decide.",
    earlier: "Earlier conversation",
    paused: "Let’s pause here",
    yourLetter: "A letter for you",
    unclear: "I may not have read this clearly. You decide how much you want to tell me.",
    quoteNote: "The words in quotes are yours.",
    youSaid: "You said",
    notMentioned: "not mentioned",
    keepTalking: "Keep talking",
    correctMe: "I want to correct that",
    sawInDrawing: "What I can see in the drawing",
    noNewDetails: "I do not have a new reliable detail yet",
    visualEvidence: "Visual evidence",
    authorWords: "Your words",
    showEvidence: "Show the evidence",
    hideEvidence: "Hide the evidence",
    psychology: "A gentle psychology lens",
    personalMeaning: "My meaning for this drawing",
    chooseAngle: "Choose an angle to explore",
    cancelAngle: "Remove this angle",
    whatIsIt: "What does this drawing mean to you?",
    oneLine: "One line is enough. Tell me one thing, one feeling, or the detail you care about most. You can also just look at the picture for now.",
    fromDrawing: "Starting from your drawing",
    talkToday: "Talk about today",
    talkFeeling: "Name the feeling",
    pointDetail: "Point to the important detail",
    noTyping: "If you do not want to type, choose a feeling",
    selectedFeeling: "The choice will be placed in the box for you to confirm. You can also skip it.",
    meaningSummary: "My drawing meaning",
    optional: "optional",
    meaningHint: "If a color or object carries a memory for you, write it here. It is kept only when you choose to save it.",
    remove: "Remove",
    subject: "Color, shape or object",
    subjectPlaceholder: "For example: blue",
    means: "It means to me",
    meaningPlaceholder: "Write only what you want to remember",
    remember: "Remember with this drawing",
    saveMeaningHint: "After adding or removing a meaning, save or update the sketchbook. Meanings stay on this device by default.",
    previousMeaning: "Use one meaning you confirmed from an earlier drawing",
    noMeaning: "Do not provide one (default)",
    onlyThisReply: "It will be attached only to this letter.",
    responseMode: "How would you like me to respond?",
    reinterpret: "Read it again from what you said",
    markDetail: "Point to a detail",
    focusHere: "Look closely here",
    cancelMark: "Cancel mark",
    done: "Done",
    compareOld: "Compare with an older drawing",
    visualMark: "Mark a place in the drawing",
    cancel: "Cancel",
    waitingDetailed: "I’m checking the details carefully. You can keep looking at the drawing.",
    waitingStory: "I’m reading your words and preparing a letter…",
    waitingVisual: "I’m checking colors, shapes and details…",
    tryAgain: "Try again",
    anotherAngle: "Look from another angle",
    differentWording: "Say it another way",
    moreSpecific: "Make it more specific",
    reread: "Read this drawing again",
    respondStory: "Respond to my story",
    continueReading: "Continue reading",
    hearLetter: "Hear the letter from this drawing",
    privacy: "Letters can be added to your sketchbook. Stories are never saved automatically, and private notes are not sent.",
    safetyTitle: "Take care of your safety first",
    safetyText: "If you or someone near you may be hurt soon, move away from dangerous objects, go where other people are, and contact local emergency services or someone you trust.",
    safetyText2: "You can send this message now: “I don’t feel safe. Can you stay with me?” This space cannot provide emergency help.",
    returnToDrawing: "Return to the drawing",
    talkAboutFeeling: "Tell me how it felt",
    nextAngle: "Try another angle",
    copyLetter: "Copy letter",
    changeAngle: "Try a different angle",
    changeWording: "Say it another way",
    keepInBook: "Keep this line",
    savedInBook: "Selected for saving",
    evidenceBasis: "Evidence",
    modelGuess: "First AI read · can be corrected",
    authorNaming: "Using your name",
    pixelCheck: "Pixel check",
    compareOriginal: "Compare with original drawing",
    evidenceTitle: "See the visual evidence",
    evidenceCount: "details",
    evidenceHint: "Only checkable details are listed. Meaning stays yours.",
    composition: "Composition detail",
    yourStroke: "Your stroke",
    strokeDistribution: "Stroke distribution",
    colorUse: "Colors in the drawing",
    reply: "The drawing’s response",
    notedWords: "Words I paid special attention to",
    uncertainty: "A careful pause",
    psychologyPanel: "Choose one place and explore what it means to you",
    psychologyHint: "The meaning is yours. Choose a prompt and answer in one sentence.",
    talkThis: "Talk about this",
    methodEvidence: "Method and evidence",
    researchInformed: "Research-informed",
    creativePractice: "Open creative exercise",
    methodsUsed: "Conversation methods used",
    chosenAngle: "The angle you chose",
    meaningMentioned: "You mentioned this color or image again",
    meaningProvided: "Meaning you chose from an older drawing",
    meaningCanChange: "This meaning can be different from last time. You decide.",
    noPrompt: "Let’s pause here. I don’t have a new question or action that fits yet.",
    retryVisual: "Try another angle",
    retryVoice: "Say it another way",
    retryDetail: "Make it more specific",
    correctionSaved: "Selected for saving",
    keepLine: "Keep this line",

  } : {
    currentArtwork: "当前画作",
    localAi: "本机 AI · 看画回信",
    clearConversation: "清空对话",
    backToNote: "返回手记",
    leaveConfirm: "返回后将清空本次对话和未发送的文字。已选入的回信会保留。",
    readingTitle: "这幅画正在被认真阅读",
    readyLater: "画已经完成，回信可以稍后再取",
    firstMoment: "先看看你画下的这一刻",
    pixelNote: "以上为本机像素分析，画的含义由你决定。",
    earlier: "前面的对话",
    paused: "聊到这里",
    yourLetter: "给你的回信",
    unclear: "我还没读准这段话。你愿意说多少，都由你决定。",
    quoteNote: "引号里是你刚才写下的话。",
    youSaid: "你说到",
    notMentioned: "未提及",
    keepTalking: "接着说",
    correctMe: "我想纠正一下",
    sawInDrawing: "我在画里看到了",
    noNewDetails: "我还没有新的可靠细节",
    visualEvidence: "画面证据",
    authorWords: "你的原话",
    showEvidence: "展开证据",
    hideEvidence: "收起证据",
    psychology: "温和的绘画心理学视角",
    personalMeaning: "我的绘画含义",
    chooseAngle: "选择一个探索角度",
    cancelAngle: "取消这个角度",
    whatIsIt: "这幅画对你来说是什么？",
    oneLine: "只要一句就好。告诉我一件事、一个感受，或者你最在意的细节，我会从这里继续回应。暂时不想说，也可以先只看画面。",
    fromDrawing: "从你的画出发",
    talkToday: "聊聊今天",
    talkFeeling: "说说心情",
    pointDetail: "指出重点",
    noTyping: "如果不想打字，选一个此刻的感受",
    selectedFeeling: "选中的感受会填入下方输入框，由你确认后发送；也可以跳过。",
    meaningSummary: "我的绘画含义",
    optional: "可选",
    meaningHint: "比如你觉得某种颜色或物件代表一段特别的记忆。只有你亲自写下并存入画册，才会保留。",
    remove: "移除",
    subject: "颜色、图形或物件",
    subjectPlaceholder: "例如：蓝色",
    means: "它对我意味着",
    meaningPlaceholder: "只写你愿意记下的含义",
    remember: "随画记住",
    saveMeaningHint: "添加或移除后，点「存入画册」或「更新画册」保存更改。含义默认留在本机画册。",
    previousMeaning: "从画册选一条你写过的含义",
    noMeaning: "不提供（默认）",
    onlyThisReply: "只用于这次回信。",
    responseMode: "你希望我怎样回应？",
    reinterpret: "按你的说法重新看",
    markDetail: "指给 AI 看",
    focusHere: "点一下你希望 AI 细看的地方",
    cancelMark: "取消标注",
    done: "完成",
    compareOld: "和旧画对照",
    visualMark: "标注画面位置",
    cancel: "取消",
    waitingDetailed: "还在认真核对细节，你可以先看画。",
    waitingStory: "正在读你的故事，准备回信…",
    waitingVisual: "正在辨认颜色、形状和画里的细节…",
    tryAgain: "重新试试",
    anotherAngle: "再看一个角度",
    differentWording: "再换种说法",
    moreSpecific: "再具体一点",
    reread: "重新看这幅画",
    respondStory: "听 AI 回应我的故事",
    continueReading: "继续读画",
    hearLetter: "听听这幅画的回信",
    privacy: "回信可选入画册，故事不会自动保存。绘画含义由你主动选择后才用于回信，私密手记不会发送。",
    safetyTitle: "先照顾此刻的安全",
    safetyText: "如果你或身边的人可能马上受伤，请先远离危险物品，去有人的地方，联系当地紧急服务或请可信任的人立刻来陪你。",
    safetyText2: "可以直接发一句「我现在不太安全，能来陪我一下吗？」这里无法提供紧急救援。",
    returnToDrawing: "回到画作",
    talkAboutFeeling: "说说我的感受",
    nextAngle: "换个角度",
    copyLetter: "复制回信",
    changeAngle: "换个角度",
    changeWording: "换种说法",
    keepInBook: "留下这句",
    savedInBook: "已选中这封",
    evidenceBasis: "依据",
    modelGuess: "AI 初读 · 可纠正",
    authorNaming: "沿用你的命名",
    pixelCheck: "像素核对",
    compareOriginal: "对照原画",
    evidenceTitle: "查看画面依据",
    evidenceCount: "处",
    evidenceHint: "只列可核对细节，不替你解释含义。",
    composition: "构图细节",
    yourStroke: "你的笔迹",
    strokeDistribution: "笔迹分布",
    colorUse: "画面用色",
    reply: "这幅画的回应",
    notedWords: "我特别留意到的原话",
    uncertainty: "先确认我听到了什么",
    psychologyPanel: "选一处，聊聊它对你的意义",
    psychologyHint: "含义由你决定。点选后，可以用一句话回答。",
    talkThis: "聊聊这一点",
    methodEvidence: "方法与依据",
    researchInformed: "研究启发",
    creativePractice: "开放式创作练习",
    methodsUsed: "这次参考的交流方法",
    chosenAngle: "你选择聊的角度",
    meaningMentioned: "这次你再次提到了这个颜色或意象",
    meaningProvided: "本次你主动提供的旧画含义",
    meaningCanChange: "这一次的含义也可以与上次不同，由你来决定。",
    noPrompt: "这次先停在回信，暂时没有足够贴合的新问题或行动。",
    retryVisual: "换个角度",
    retryVoice: "换种说法",
    retryDetail: "再具体一点",
    correctionSaved: "已选为随画保存",
    keepLine: "留下这句",

  };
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
  const [lastRetry, setLastRetry] = useState<false | "visual" | "voice" | "detail">(false);
  const [names, setNames] = useState<string[]>(() => mergeCorrections([], card.aiCorrections || []));
  const [meaningSubject, setMeaningSubject] = useState("");
  const [meaningText, setMeaningText] = useState("");
  const [meaningChoice, setMeaningChoice] = useState<MeaningChoice | null>(null);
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
      setRatingNotice(locale === "en" ? "Saved on this device only." : axis === "returnIntent" || axis === "followup" ? "已记录你的选择，仅保存在本机。" : value === "yes"
        ? "谢谢，这次评价只留在本机。"
        : axis === "vision"
          ? "已记录。可以纠正我，或让我再看一处。"
          : axis === "natural" && prev?.story
            ? "已记录。可以点「换种说法」，让我重新回应这段话。"
            : "已记录。如果我理解错了，你可以告诉我哪里不对。");
    } catch { setRatingNotice(locale === "en" ? "Could not save feedback on this device." : "本机暂时无法保存评价。"); }
  }
  const pairDraft = useRef("");
  const pairBox = useRef<HTMLDetailsElement>(null);
  const responseStart = useRef<HTMLDivElement>(null);
  const recent = useRef<string[]>([]);
  const initialRead = useRef<(() => void) | null>(null);
  const didAutoRead = useRef(false);
  const nextReplyId = useRef(1);
  const visualHistory = useRef<string[]>([]);
  const input = useRef<HTMLTextAreaElement>(null),
    abort = useRef<AbortController | null>(null);
  const prev = thread.at(-1),
    old = book.filter((c) => c.id !== card.id),
    nudge = prev && !prev.paused && !prev.observationOnly && !prev.story ? resultNudge({ clarify: prev.clarify, visualDetailCount: prev.qualitySignals?.visualDetailCount, emotionCoverage: prev.qualitySignals?.emotionCoverage, correctionCount: prev.correctionCount }, locale) : "",
    layer = prev ? classifyResponseLayer({ clarify: prev.clarify, observationBasis: prev.observationBasis, visualGrounded: prev.qualitySignals?.visualGrounded, factCoverage: prev.qualitySignals?.factCoverage, emotionCoverage: prev.qualitySignals?.emotionCoverage }) : "clarify",
    quality = prev?.quality ?? "fresh",
    clarification = prev ? clarificationDecision({ visualGrounded: prev.qualitySignals?.visualGrounded, visualDetailCount: prev.qualitySignals?.visualDetailCount, candidate: prev.candidate, correctionCount: prev.correctionCount }, locale) : { ask: false, reason: "none", prompt: "" },
    selected = old.find((c) => String(c.id) === compare);
  const [session, setSession] = useState<ReadingSession | null>(null);
  const included = readingCharge(session, readingOwner, card.id, "message", false) === "included";
  const inFlight = useRef(false);
  const meaningOptions = meaningChoices(selected ? [selected] : [card, ...old], story);
  const suggestion = meaningOptions.find(item => item.match);
  const chosenMeaning = selectedMeaning(meaningOptions, meaningChoice, story, correct);
  const details = prev?.qualitySignals?.visualDetails || [];
  const observed = prev?.seen.split(/[，,；。]/).filter(Boolean) || [];
  const repeatsObservation = (prev?.visualNote || prev?.observationOnly) && !!prev.letter && observed.length > 0 && observed.every(part => prev.letter.includes(part) || details.some(d => d.text.includes(part)));
  const composition = prev?.visualNote
    ? (prev.composition || "").replace(prev.letter, "").trim()
    : prev?.composition;
  const shownComposition = composition?.includes("周围有较多留白。")
    ? composition.replace("主要笔迹周围都有明显留白。", "")
    : composition;
  const retryError = error && !story.trim() && !correct ? lastRetry : false;
  const aiStatus = !aiHealth ? "checking" : aiHealth.ready ? "ready" : aiHealth.recovering ? "recovering" : aiHealth.missing?.length ? "missing" : "offline";
  const aiStatusLabel = aiStatus === "ready"
    ? (locale === "en" ? "On-device AI ready" : "本机 AI 已就绪")
    : aiStatus === "recovering"
      ? (locale === "en" ? "On-device AI recovering" : "本机 AI 正在恢复")
      : aiStatus === "missing"
        ? (locale === "en" ? "AI files need attention" : "本机 AI 需要补齐文件")
        : aiStatus === "checking"
          ? (locale === "en" ? "Checking on-device AI" : "正在检查本机 AI")
          : (locale === "en" ? "On-device AI unavailable" : "本机 AI 暂未连接");
  const aiStatusDetail = (locale === "en" && aiHealth?.message ? "Some local AI files are missing. Your drawing and message stay on this device." : aiHealth?.message) || (aiStatus === "offline" ? (locale === "en" ? "The web app still works. Your drawing and story stay here." : "网页仍可使用，画作和故事会保留。") : "");
  const blocked = () =>
    /\b(?:suicid\w*|(?:kill|harm|hurt|cut) myself|self[ -]?harm|end my life|want to die|(?:don['’]t|do not) want to live|kill (?:him|her|them))\b/i.test(`${story} ${card.title}`) ||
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
    if (!prev?.id) return;
    responseStart.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [prev?.id]);
  function correctReply() {
    setCompare("");
    setMeaningChoice(null);
    setCorrect(true);
    setFeedback("更正刚才的理解，以我这次说的为准");
    focusStory();
  }
  function focusStory() {
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView({ block: "center" });
  }
  async function copyReply(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice(locale === "en" ? "Letter copied to clipboard" : "回信已复制到剪贴板");
    } catch {
      setCopyNotice(locale === "en" ? "This browser blocked copying. Press and hold the letter text to copy it." : "当前浏览器不允许复制，请长按回信文字选择复制");
    }
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopyNotice(""), 2800);
  }
  function reset() {
    abort.current?.abort();
    pairDraft.current = "";
    setSession(null);
    setThread([]);
    visualHistory.current = [];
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
    setMeaningChoice(null);
    setExplorePrompt(null);
    setLastRetry(false);
    setError("");
    setSupport(false);
    setZoom(false);
  }
  const readingAttemptKeys = useRef(new Map<string, string>());
  async function send(retry: false | "visual" | "voice" | "detail" = false) {
    const words = retry ? prev?.story || "" : story.trim();
    if (busy || inFlight.current) return;
    if (blocked()) {
      setSupport(true);
      return;
    }
    if (correct && !words) {
      input.current?.focus();
      return;
    }
    const charge = readingCharge(session, readingOwner, card.id, words, Boolean(retry && prev && !prev.clarify));
    const attachment = !retry && !correct ? selected : undefined;
    const meaning = !retry && !correct ? chosenMeaning : null;
    const readingFingerprint = JSON.stringify([readingOwner, card.id, locale, retry, words, correct, focus, meaning, mode, attachment?.id]);
    inFlight.current = true;
    const idempotencyKey = readingAttemptKeys.current.get(readingFingerprint) || crypto.randomUUID();
    setError("");
    const ctrl = new AbortController();
    abort.current = ctrl;
    let creditReserved = false;
    let creditSettled = false;
    if (onConsume && charge === "reserve") {
      readingAttemptKeys.current.set(readingFingerprint, idempotencyKey);
      setBusy(true);
      let reserved = false;
      try { reserved = await onConsume(1, idempotencyKey); } catch { /* Keep the key for a safe retry. */ }
      if (!reserved) {
        inFlight.current = false;
        setBusy(false);
        setError(locale === 'en' ? 'Could not reserve a reading. Check your connection and remaining credits, then retry.' : '暂时没能预留读画次数。请检查网络和剩余次数后重试。');
        return;
      }
      creditReserved = true;
    }
    setBusy(true);
    setLastRetry(retry);
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 6500);
    const timeout = setTimeout(() => ctrl.abort("timeout"), 100000);
    try {
      if (ctrl.signal.aborted) return;
      const [image, first, previous] = await Promise.all([
        jpeg(card.last),
        jpeg(card.single ? "" : card.first),
        jpeg(attachment?.last || ""),
      ]);
      const data = {
        ...(locale === "en" ? { locale } : {}),
        image,
        first,
        previous,
        focus: (retry === "voice" || retry === "detail") && prev ? prev.requestFocus : focus,
        mode: retry ? prev?.mode || mode : mode,
        story: words,
        replyDepth: shouldUseFullReply(words, retry) ? "full" : "brief",
        ...(shareContext ? { title: card.title.slice(0, 40), mood: card.mood?.slice(0, 20), wish: card.wish?.slice(0, 30) } : {}),
        seed: seeds[card.task ?? 3] || "",
        seedChange: card.seedChange || "",
        delta: card.single ? "" : card.change,
        correction: correct || (retry && !!prev?.corrected),
        corrections: names.slice(-8),
        explorationId: words && !correct ? (retry ? prev?.selectedExploration?.id || "" : explorePrompt?.id || "") : "",
        priorPsychology: [...new Set(thread.flatMap((t) => (t.psychology || []).map((c) => c.id)))].slice(-12),
        personalMeaning: meaning,
        observationReceipt: retry === "visual" || prev?.privateContext ? "" : prev?.observationReceipt || "",
        priorObservation: retry === "visual" && !prev?.privateContext ? (visualHistory.current.join("。") || prev?.seen || "").slice(-190) : "",
        feedback:
          retry === "visual"
            ? "刚才太笼统，换一个可核实的画面细节，用不同的角度说。"
            : retry === "voice"
              ? "这次回信有点模板化，请换一种说法，回应我说的具体事情和感受。"
              : retry === "detail"
                ? "这次回信太少，请再具体一点：至少回应我说的两处具体信息或感受，保留人物、时间和程度，不要只换几个词。"
                : feedback,
        avoid: thread.filter(t => !t.privateContext).map(t => t.letter).filter(Boolean).slice(-5),
        earlier: thread.slice(-4).map((t) => ({
          question: t.privateContext ? "" : t.next || "",
          reply: t.privateContext ? "" : t.letter,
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
      if (res.status === 400 && aiHealth?.version && aiHealth.version < 54) {
        setError(locale === "en" ? "Restart the updated local reader to use English. Your message is still here." : "请重新启动新版涂个乐 AI。画和文字仍在这里。")
        return
      }
      if (res.status === 429) {
        setError(locale === "en" ? "Another drawing is being read. Try again shortly." : "本机正在读另一幅画，稍后再试。");
        return;
      }
      if (res.status === 503) {
        setError(locale === "en" ? "On-device AI is unavailable. Your drawing and message are still here." : aiHealth?.message || "本机 AI 暂时不可用，画作和你写的话都已保留。稍等片刻再试。");
        return;
      }
      if (!res.ok) {
        setError(locale === "en" ? "I could not give a reliable reading. Try again in a moment." : "这次没能生成可靠的回应。可以换个说法，或稍后重试。");
        return;
      }
      const r = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (r?.support === true) {
        setSupport(true);
        return;
      }
      if (!validResponse(r)) {
        setError(locale === "en" ? "The reply was incomplete. Your drawing and message are still here. Please retry." : "回信格式异常，画作和输入都已保留。请重新试试。");
        return;
      }
      if (retry === "visual" && r.noNewVisualEvidence && prev?.letter) {
        setError(locale === "en" ? "I could not verify another detail. Your previous letter is still here." : "这幅画暂时没发现新的可靠细节，已保留上一封回信。");
        return;
      }
      if (retry && (r.clarify || r.confirmation) && prev?.letter && !prev.confirmation) {
        setError(locale === "en" ? "I could not offer a more specific reading this time. Your previous letter is still here." : retry === "voice" ? "这次还没写出贴合你的新回信，先保留上一封。" : retry === "detail" ? "这次还没写出更具体的新回信，先保留上一封。" : "我还没找到足够具体的新角度，先保留上一封回信。");
        return;
      }
      const quality = assessReplyQuality(r.letter || "", recent.current);
      if (prev?.letter && !r.clarify && !r.paused && !correct && !r.correctionAcknowledgment && redundantRewrite(r.letter || "", recent.current, Boolean(retry))) {
        setError(locale === "en" ? "That repeated an earlier reply. I kept the original. Try marking a different detail." : "这次的回信和前面重复了，已保留原文。可以标出另一处想让我细看的地方。");
        return;
      }
      creditSettled = !r.clarify && !r.paused;
      if (creditSettled) setSession(acceptedReading(session, readingOwner, card.id, words, charge));
      if (!retry || r.paused) { setCompare(""); setMeaningChoice(null); }
      if (creditSettled || !creditReserved) readingAttemptKeys.current.delete(readingFingerprint);
      if (correct && words)
        setNames((old) => [...old.filter((n) => n !== words), words].slice(-8));
      if (!retry) visualHistory.current = [];
      if (r.visualNote && !r.noNewVisualEvidence && !attachment && !meaning) {
        const signals: Reply["qualitySignals"] = r.qualitySignals;
        const cited = signals?.visualDetails?.filter(item => item.mentioned).map(item => item.text) || [];
        visualHistory.current = [...new Set([...visualHistory.current, ...(cited.length ? cited : [r.letter || r.seen])])].slice(-12);
      }
      if (!r.clarify && r.letter) recent.current = [...recent.current, r.letter].slice(-5);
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
            quality,
            id,
            privateContext: Boolean(attachment || meaning),
            requestFocus: data.focus,
            story: words,
            mode: r.effectiveMode || mode,
            corrected: correct || (retry && !!prev?.corrected),
          },
        ].slice(-5),
      );
      if ((!retry || prev?.clarify) && creditSettled) { pairDraft.current = ""; setStory(""); setMeaningChoice(null); setExplorePrompt(null); }
      if (r.paused) setMode("listen");
      setCorrect(false);
      setZoom(false);
    } catch {
      if (!ctrl.signal.aborted)
        setError(
          locale === "en" ? "Could not connect to on-device AI. Start the companion and retry." : "没有连上本机读画服务。请启动涂个乐 AI 后重试，画作仍可保存。",
        );
      else if (ctrl.signal.reason === "timeout")
        setError(locale === "en" ? "This took too long. Your message is saved here. Please retry." : "等得有点久，文字已保留，稍后可以重试。");
    } finally {
      clearTimeout(timeout);
      clearTimeout(slowTimer);
      if (creditReserved && !creditSettled) {
        const released = onRelease ? await onRelease(1, idempotencyKey).catch(() => false) : false;
        if (released) readingAttemptKeys.current.delete(readingFingerprint);
        else setError(locale === "en" ? "I couldn’t confirm the credit return. Check your balance before trying again." : "暂时没能确认次数是否退回，请核对余额后再试。");
      }
      inFlight.current = false;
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
        <strong>{ui.safetyTitle}</strong>
        <p>
          {ui.safetyText}
        </p>
        <p>
          {ui.safetyText2}
        </p>
        <button type="button"
          onClick={() => {
            setSupport(false);
            setMeaningChoice(null);
            setStory("");
          }}
        >
          {ui.returnToDrawing}
        </button>
      </div>
    );
  return (
    <div className="letter">
      <div className="letter-head">
        <img className="artMini" alt={ui.currentArtwork} src={card.last} />
        <span>
          <MessageCircle /> {ui.localAi}
        </span>
        <small className={`ai-health ai-health-${aiStatus}`} role="status" title={aiStatusDetail || undefined}>
          <i aria-hidden="true" /> {aiStatusLabel}
        </small>
        {thread.length > 0 && <button type="button" onClick={reset}>{ui.clearConversation}</button>}
        {onLeave && <button type="button" onClick={() => {
          if ((thread.length || story || meaningSubject || meaningText) && !confirm(ui.leaveConfirm)) return;
          abort.current?.abort();
          onLeave();
        }}>{ui.backToNote}</button>}
      </div>
      {!prev && (
        <div className="first-read-preview" aria-live="polite">
          <strong>{busy ? ui.readingTitle : error ? ui.readyLater : ui.firstMoment}</strong>
          <p>{card.desc}</p>
          {card.palette?.length ? <div className="ink-palette">{card.palette.filter((ink, i) => i === 0 || ink.share >= 5).slice(0, 4).map((ink) => <span key={ink.name}><i style={{ background: ink.color }} />{ink.name}</span>)}</div> : null}
          <small>{ui.pixelNote}</small>
        </div>
      )}
      {thread.length > 1 && (
        <details>
          <summary>{ui.earlier} · {thread.length - 1}</summary>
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
        <div className="letter-body" aria-live="polite" data-response-layer={layer} data-reply-quality={quality} data-clarify={clarification.ask ? clarification.reason : "none"}>
          {prev.story && <div className="mywords">{prev.story}</div>}
          {prev.story && <div className="reply-first" ref={responseStart}>
            <div className="feedback-heading"><span>✦</span> {prev.paused ? ui.paused : ui.yourLetter}<small className="reply-angle">{currentModeLabels[prev.mode]}</small></div>
            <p>{prev.clarify ? ui.unclear : prev.letter}</p>
            {prev.fallbackReply && prev.letter?.includes("「") && <small>{ui.quoteNote}</small>}
            {prev && <ReadingStudioPanel locale={locale} reply={prev} />}
            {!prev.paused && !prev.observationOnly && prev.mode !== "listen" && prev.next && <div className="follow">{prev.followupFallback && <small className="followup-note">{locale === "en" ? "Optional prompt" : "可选交流提示"}</small>}{prev.next || nudge}</div>}
            {!prev.paused && <div className="reply-next-actions">
              <button type="button" className="story-jump" disabled={busy} onClick={focusStory}>{ui.keepTalking} <ArrowRight /></button>
              <button type="button" className="story-jump" disabled={busy} onClick={correctReply}>{ui.correctMe}</button>
            </div>}
          </div>}
          {!prev.paused && <>
          {prev.visualNote && !prev.story && <div className="opening-note" ref={responseStart}>
            <div className="feedback-heading"><span>01</span> {ui.sawInDrawing}</div>
            <p>{prev.letter}</p>
            {included && <small>{locale === "en" ? "Your first message is included in this reading." : "接下来写一句你的故事，已包含在这次读画里。"}</small>}
          </div>}
          {prev.visualNote && <div className="read-actions">
            <button type="button" className="story-jump" disabled={busy} onClick={focusStory}>{ui.talkAboutFeeling} <ArrowRight /></button>
            <button type="button" className="story-jump" disabled={busy} onClick={() => {
              if (pairBox.current) { pairBox.current.open = true; pairBox.current.scrollIntoView({ block: "center" }); }
            }}>{locale === "en" ? "Before and after drawing" : "对照画前画后"}</button>
          </div>}
          {!prev.visualNote && <div className="feedback-heading"><span>{prev.story ? "02" : "01"}</span> {ui.sawInDrawing}</div>}
          <button type="button"
            className="observation inspect"
            aria-expanded={look}
            onClick={() => setLook(!look)}
          >
            <ScanLine />
            <span>{prev.observationBasis && <small className="observation-basis">{prev.observationBasis === "model" ? ui.modelGuess : prev.observationBasis === "author" ? ui.authorNaming : ui.pixelCheck}</small>}{repeatsObservation && !look ? (locale === "en" ? "Compared with your original drawing" : "对照你的原画") : prev.seen}</span>
            <span>{look ? ui.hideEvidence : ui.showEvidence}</span>
          </button>
          {details.length > 0 && (
            <details className="visual-evidence" key={prev.id} open={look}>
              <summary className="visual-evidence-head">{ui.evidenceTitle} · {details.length} {ui.evidenceCount} <small>{ui.evidenceHint}</small></summary>
              <ul aria-label={locale === "en" ? "Checkable visual details" : "画面里的可核对细节"}>
                {details.map(detail => {
                  const source = detail.source?.split("+") || [];
                  const label = source.includes("pixelFacts") ? ui.pixelCheck : source.includes("composition") ? (locale === "en" ? "Composition check" : "构图核对")
                    : source.includes("shift") ? (locale === "en" ? "Before and after" : "前后对照") : prev.observationBasis === "author" ? (locale === "en" ? "Your naming" : "你的命名")
                    : prev.observationBasis === "pixels" ? ui.pixelCheck : (locale === "en" ? "First AI read" : "AI 初读");
                  return <li key={`${detail.text}-${detail.source}`}><span>{label}</span><div>{detail.text}</div></li>;
                })}
              </ul>
            </details>
          )}
          {look && (
            <div className="art-proof">
              <img src={card.last} alt={locale === "en" ? "Check the current drawing" : "核对当前画面"} />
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
          {look && prev.pixelFacts && prev.observationBasis === "model" && <div className="verified-proof">{ui.pixelCheck} · {prev.pixelFacts}</div>}
          {prev.confirmedCandidate && <div className="verified-proof">{locale === "en" ? `Confirmed as “${prev.confirmedCandidate}”. I’ll keep using your name.` : `已确认是「${prev.confirmedCandidate}」。接下来的回信会沿用你的命名。`}</div>}
          {prev.candidate && (
            <div className="candidate-confirm">
              <p>{locale === "en" ? `Could this be “${prev.candidate}”?` : `想确认一下，它像「${prev.candidate}」吗？`}<small>{prev.candidateSource === "sketch" ? locale === "en" ? "A sketch-based guess. You decide its name." : "线稿识别的一种猜测，由你决定它叫什么" : locale === "en" ? "You decide its name." : "由你决定它叫什么"}</small></p>
              <div>
                <button type="button" disabled={busy} onClick={() => {
                  const name = prev.candidate!;
                  setNames((old) => mergeCorrections(old.filter((n) => n !== "这是" + name), ["这是" + name]));
                  setThread((old) => old.map((t,i)=>i===old.length-1 ? {...t, candidate:"", confirmedCandidate:name, observationReceipt:""} : t));
                }}>{locale === "en" ? "Yes" : "是的"}</button>
                <button type="button" disabled={busy} onClick={() => {
                  setCompare("");setMeaningChoice(null);setCorrect(true);setFeedback("物件候选需要更正，以作者新命名为准");setStory((old) => old.trim() ? old : "这是");input.current?.focus();
                }}>{locale === "en" ? "No, I’ll name it" : "不是，我来命名"}</button>
              </div>
            </div>
          )}
          {shownComposition && !details.some(detail => detail.source?.includes("composition")) && (
            <div className="composition-proof"><span>{ui.composition}</span>{shownComposition}</div>
          )}
          {prev.authored && look && (
            <div className="author-proof"><span>{ui.yourStroke}</span>{prev.authored}</div>
          )}
          {prev.shift && prev.shift !== prev.seen && !prev.letter?.includes(prev.shift) && !details.some(detail => detail.source?.includes("shift")) && (
            <div className="shift">{prev.shift}</div>
          )}
          {prev.visualNote && look && !!card.palette?.length && (
            <div className="visual-colors">
              {card.single && <div className="visual-distribution"><strong>{ui.strokeDistribution}</strong><span>{locale === "en" ? prev.seen : `${card.desc.split("。")[0]}。`}</span></div>}
              <strong>{ui.colorUse}</strong>
              <PaletteDetail palette={card.palette} locale={locale} />
            </div>
          )}
          {!prev.story && !prev.visualNote && <div className="feedback-heading response-heading"><span>02</span> {ui.reply}</div>}
          {look && !prev.confirmation && prev.replyFocus?.some((part) => part && prev.story.includes(part) && part !== prev.story) && (
            <div className="listened-focus"><small>{ui.notedWords}</small><div>{prev.replyFocus.filter((part) => part && prev.story.includes(part) && part !== prev.story).slice(0, 2).map((part) => <q key={part}>{part}</q>)}</div></div>
          )}
          {!prev.story && prev.clarify ? (
            <div className="uncertain">
              这次我还没找到准确的回应。我先保留上面的画面观察，不替你判断感受。
            </div>
          ) : (
            <>
              {prev.confirmation && (
                <div className="certainty">{prev.correctionAcknowledgment
              ? (locale === "en" ? <>Your correction is saved{prev.correctionCount ? ` · remembered ${prev.correctionCount} in a row` : ""}{prev.correctionSummary ? ` · continuing with “${prev.correctionSummary}”` : ""}</> : <>已接收你的更正{prev.correctionCount ? ` · 已连续记住 ${prev.correctionCount} 条` : ""}{prev.correctionSummary ? ` · 当前按「${prev.correctionSummary}」继续` : ""} · 接下来沿用</>)
              : prev.contextualAcknowledgment
                ? (locale === "en" ? "I checked what you shared before and today" : "已核对你之前和今天的自述")
                : (locale === "en" ? "First, let’s confirm what I heard · no inference yet" : "先确认我听到了什么 · 这次暂不推断")}</div>
              )}
              {!prev.story && !prev.visualNote && (!prev.confirmation || prev.letter !== prev.seen) && <p>{prev.letter}</p>}
            </>
          )}
          {!!prev.psychology?.length && !prev.story && (
            <section className="psychology-panel" aria-label="绘画心理探索">
              <div className="feedback-heading"><span>✦</span> {ui.psychologyPanel}</div>
              <small>{ui.psychologyHint}</small>
              {prev.psychology.slice(0, 2).map((c) => (
                <div key={c.id} className="psychology-card">
                  <div className="psychology-card-label"><span>{c.category}</span><strong>{c.title}</strong></div>
                  <small>{c.anchor}</small>
                  <p>{c.prompt}</p>
                  <button type="button" disabled={busy} onClick={() => { setExplorePrompt(c); focusStory(); }}>{ui.talkThis} <ArrowRight /></button>
                  <details><summary>{ui.methodEvidence}</summary><p>{c.principle}</p><small>{c.evidenceLevel === "research-informed" ? ui.researchInformed : ui.creativePractice} · {c.source}</small><small>{c.scope}</small>{c.doi && <small>DOI {c.doi}</small>}</details>
                </div>
              ))}
            </section>
          )}
          {!!prev.story && !!prev.psychology?.length && <details className="psychology-methods"><summary>{ui.methodsUsed} · {prev.psychology.length}</summary>{prev.psychology.map((c) => <div key={c.id}><strong>{c.title}</strong><p>{c.principle}</p><small>{c.evidenceLevel === "research-informed" ? ui.researchInformed : ui.creativePractice} · {c.source}{c.doi ? ` · DOI ${c.doi}` : ""}</small><small>{c.scope}</small></div>)}</details>}
          {prev.selectedExploration && <div className="meaning-used"><small>{ui.chosenAngle} · {prev.selectedExploration.title}</small><p>{prev.selectedExploration.prompt}</p></div>}
          {prev.personalMeaning && !prev.contextualAcknowledgment && <div className="meaning-used"><small>{prev.meaningRelated ? ui.meaningMentioned : ui.meaningProvided}</small><p>{prev.personalMeaning.subject} · {prev.personalMeaning.meaning}</p><small>{ui.meaningCanChange}</small></div>}
          {!prev.story && (prev.next || nudge) && <div className="follow">{prev.followupFallback && <small className="followup-note">{locale === "en" ? "Optional prompt" : "可选交流提示"}</small>}{prev.next || nudge}</div>}
          {prev.followupUnavailable && <small className="followup-note">{ui.noPrompt}</small>}

          <div className="reply-controls">
            {!!prev.letter && <button type="button" disabled={busy} onClick={() => void copyReply(prev.letter)}><Copy /> {ui.copyLetter}</button>}
            {!prev.story && <button type="button" disabled={busy} onClick={correctReply}>{ui.correctMe}</button>}
            <button type="button"
              disabled={busy || correct || !!story.trim()}
              onClick={() => send("visual")}
            >{ui.retryVisual}</button>
            {prev.story && !prev.observationOnly && !prev.correctionAcknowledgment && (
              <>
                <button
                  type="button"
                  disabled={busy || correct || !!story.trim()}
                  onClick={() => send("voice")}
                >{ui.retryVoice}</button>
                <button
                  type="button"
                  disabled={busy || correct || !!story.trim()}
                  onClick={() => send("detail")}
                  aria-label={ui.moreSpecific}
                >{ui.retryDetail}</button>
              </>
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
                    {ui.savedInBook}
                  </>
                ) : (
                  <>
                    <Heart />
                    {ui.keepLine}
                  </>
                )}
              </button>
            )}
          </div>
          {copyNotice && <small className="copy-notice" role="status">{copyNotice}</small>}
          {!prev.clarify && (
            <details className="reply-rating" key={thread.length + prev.letter}>
              <summary>{locale === "en" ? "Did this reply understand you?" : "这封回信理解你了吗？"} <small>{locale === "en" ? "Optional" : "可选评价"}</small></summary>
              <p className="rating-note">{locale === "en" ? "Only counts are saved on this device. No images, stories or replies." : "只在本机记录选项次数，不保存画作、故事或回信文字。"}</p>
              {([
                locale === "en" ? ["vision", "Did it see the drawing correctly?", "Yes", "It missed something"] : ["vision", "画面看准了吗？", "看准了", "有误读"],
                ...(prev.story ? [locale === "en" ? ["emotion", "Did you feel understood?", "Yes", "No"] : ["emotion", "心情被接住了吗？", "被理解了", "没接住"]] : []),
                locale === "en" ? ["natural", "Did it feel personal?", "Specific", "Generic"] : ["natural", "这次回应够具体吗？", "具体自然", "有点模板化"],
                ...(prev.mode === "ask" && prev.next ? [locale === "en" ? ["followup", "Did the question fit?", "Yes", "I’d skip it"] : ["followup", "这个问题接得自然吗？", "愿意接着聊", "想跳过"]] : []),
                locale === "en" ? ["returnIntent", "Would you bring another drawing?", "Yes", "Not yet"] : ["returnIntent", "下次还愿意带画来吗？", "愿意", "暂时不会"],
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
            <small>{savedToBook
              ? (locale === "en" ? "This letter is saved in your local sketchbook." : "这封回信已存入本机画册。")
              : (locale === "en" ? "Save or update your sketchbook below to keep this letter. Exported images omit letters." : "点下方「存入画册」或「更新画册」才会保存。回信不随图片导出。")}</small>
          )}
        </div>
      )}
      {card.letter && card.letter !== prev?.letter && (
        <div className="pinned">
          <span>{locale === "en" ? "Selected letter" : "已选的回信"}</span>
          <p>{card.letter}</p>
          <button type="button" onClick={() => edit("")}>{locale === "en" ? "Deselect letter" : "取消选入"}</button>
        </div>
      )}
      {(names.length > 0 || !!card.aiCorrections?.length) && (
        <details className="myNames">
          <summary>{locale === "en" ? `Corrections for this drawing · ${names.length}` : `本幅画已记下 ${names.length} 条更正`}</summary>
          {names.map((n) => <p key={n}>{n}</p>)}
          <p className="rating-note">{locale === "en" ? "Choose which corrections to keep, then save your drawing to use them next time." : "只在你选择保留并存入画册后，才会随这幅画保存。下次续聊时用这些更正。"}</p>
          <div className="memory-actions">
            {!!names.length && (
              <button type="button" disabled={JSON.stringify(card.aiCorrections || []) === JSON.stringify(names)} onClick={() => editCorrections(names)}>
                {JSON.stringify(card.aiCorrections || []) === JSON.stringify(names) ? ui.correctionSaved : (locale === "en" ? "Keep these corrections" : "随画保留这些更正")}
              </button>
            )}
            {!names.length && !!card.aiCorrections?.length && <button type="button" onClick={() => setNames(card.aiCorrections || [])}>{locale === "en" ? "Use saved corrections" : "使用已保留的更正"}</button>}
            {!!card.aiCorrections?.length && <button type="button" onClick={() => editCorrections([])}>{locale === "en" ? "Stop keeping these corrections" : "取消随画保留"}</button>}
          </div>
        </details>
      )}
      {prev?.paused && <button type="button" className="story-jump" onClick={reset}>{locale === "en" ? "Start over" : "重新开始对话"} <ArrowRight /></button>}
      <fieldset disabled={busy} hidden={prev?.paused}>
        {!correct && !prev?.story && (
          <div className="story-invitation">
            <div className="feedback-heading"><span>{prev ? "02" : "✦"}</span> {ui.whatIsIt}</div>
            <p>{ui.oneLine}</p>
            {prev?.visualNote && !prev.psychology?.length && card.single && card.question && (locale !== "en" || !/[一-龥]/.test(card.question)) && <div className="drawing-reflection"><small>{ui.fromDrawing}</small><p>{card.question}</p></div>}
            <div className="story-starters">
              {(locale === "en" ? [[ui.talkToday, "Today, "], [ui.talkFeeling, "While drawing, I felt "], [ui.pointDetail, "What I want you to notice is "]] : [[ui.talkToday, "今天，"], [ui.talkFeeling, "我画这幅画时，"], [ui.pointDetail, "这幅画里，我最想让你看到的是"]]).map(([label, beginning]) => <button type="button" key={label} onClick={() => {
                if (!story.trim()) setStory(beginning);
                input.current?.focus();
              }}>{label}</button>)}
            </div>
            <div className="mood-start"><span>{ui.noTyping}</span>
              <div className="story-starters">{(locale === "en" ? ["relieved", "happy", "tired", "disappointed", "angry", "unsure"] : ["轻松", "开心", "疲惫", "失落", "生气", "说不清"]).map((feeling) => <button type="button" key={feeling} aria-pressed={story.endsWith(locale === "en" ? `I feel ${feeling}.` : `我此刻的感受是${feeling}。`)} onClick={() => {
                const draft = locale === "en" ? `I feel ${feeling}.` : `我此刻的感受是${feeling}。`;
                setStory((old) => {
                  const body = old.replace(/\s*I feel (?:relieved|happy|tired|disappointed|angry|unsure)\.$/, "").replace(/\s*我此刻的感受是(?:轻松|开心|疲惫|失落|生气|说不清)。$/, "").trim();
                  return body && body.length + draft.length + 1 > 220 ? old : body ? `${body} ${draft}` : draft;
                });
                input.current?.focus();
              }}>{feeling}</button>)}</div>
            </div>
            <small>{ui.selectedFeeling}</small>
          </div>
        )}
        {explorePrompt && <div className="drawing-reflection"><small>{locale === "en" ? "The angle you chose" : "你选择的探索角度"}</small><p>{explorePrompt.prompt}</p><button type="button" onClick={() => setExplorePrompt(null)}>{ui.cancelAngle}</button></div>}
        <details className="personal-meaning">
          <summary>{ui.meaningSummary} · {card.personalMeanings?.length || ui.optional}</summary>
          <p>{ui.meaningHint}</p>
          {(card.personalMeanings || []).map((m, i) => <div className="meaning-entry" key={JSON.stringify([m.subject, m.meaning])}><div><strong>{m.subject}</strong><p>{m.meaning}</p></div><button type="button" onClick={() => { setMeaningChoice(null); editMeanings((card.personalMeanings || []).filter((_, n) => n !== i)); }}>{ui.remove}</button></div>)}
          {(card.personalMeanings || []).length < 3 && <div className="meaning-fields">
            <label>{ui.subject}<input maxLength={24} value={meaningSubject} onChange={(e) => setMeaningSubject(e.target.value)} placeholder={ui.subjectPlaceholder} /></label>
            <label>{ui.means}<textarea maxLength={100} rows={2} value={meaningText} onChange={(e) => setMeaningText(e.target.value)} placeholder={ui.meaningPlaceholder} /></label>
            <button type="button" disabled={!meaningSubject.trim() || !meaningText.trim()} onClick={() => { editMeanings([...(card.personalMeanings || []), { subject: meaningSubject.trim(), meaning: meaningText.trim() }]); setMeaningSubject(""); setMeaningText(""); }}>{ui.remember}</button>
          </div>}
          <small>{ui.saveMeaningHint}</small>
        </details>
        {!correct && !selected && !!meaningOptions.length && <div className="meaning-choice">
          {suggestion && !chosenMeaning && <div className="memory-match">
            <small>{locale === "en" ? `You saved a meaning for “${suggestion.value.subject}”. Nothing is attached.` : `你曾为「${suggestion.value.subject}」写过含义，当前没有附上。`}</small>
            <button type="button" onClick={() => setMeaningChoice(suggestion)}>{locale === "en" ? "Attach to this reply" : "仅这封回信使用"}</button>
          </div>}
          <label>{ui.previousMeaning}<select value={meaningChoice?.key ?? ""} onChange={(e) => setMeaningChoice(meaningOptions.find(item => item.key === e.target.value) ?? null)}><option value="">{ui.noMeaning}</option>{meaningOptions.map((m) => <option value={m.key} key={m.key}>{m.title || (locale === "en" ? "Untitled" : "未命名画作")} · {m.value.subject}</option>)}</select></label>
          {chosenMeaning && <div className="memory-match"><p>{locale === "en" ? `“${chosenMeaning.subject}” meant “${chosenMeaning.meaning}”.` : `那时的「${chosenMeaning.subject}」是「${chosenMeaning.meaning}」。`} {ui.onlyThisReply}</p><button type="button" onClick={() => setMeaningChoice(null)}>{ui.remove}</button></div>}
          {!story.trim() && meaningChoice && <small>{locale === "en" ? "Add a line to use this meaning. An image alone sends no memory." : "写一句话后才会附上含义。只读画面时不会发送。"}</small>}
        </div>}
        <div className="mode-label">{ui.responseMode}</div>
        <div className="modes">
          {options.map(([v, label]) => (
            <button type="button"
              key={v}
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
            >
              {locale === "en" ? currentModeLabels[v] : label}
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
            {ui.reinterpret} <X />
          </button>
        )}
        {correct && (
          <div className="fixKinds">
            {["看错了画", "误会了心情", "说得太笼统"].map((label, index) => (
              <button type="button"
                key={label}
                aria-pressed={label === feedback}
                onClick={() => {
                  setFeedback(label);
                  input.current?.focus();
                }}
              >
                {locale === "en" ? ["Drawing misread", "Feeling misunderstood", "Too vague"][index] : label}
              </button>
            ))}
          </div>
        )}
        {!correct && <FeelingPair locale={locale} box={pairBox} key={`${locale}-${prev?.id ?? 0}`} onDraft={(draft) => {
          const previous = pairDraft.current;
          const body = previous && story.endsWith(previous) ? story.slice(0, -previous.length).trimEnd() : story;
          if (body.endsWith(draft)) { focusStory(); return; }
          if (body.length + draft.length + (body ? 1 : 0) > 220) {
            setError(locale === "en" ? "Shorten your message before adding another line." : "草稿空间不足，你写的内容已保留。请缩短后再添加。");
            return;
          }
          pairDraft.current = draft;
          setStory(body ? `${body} ${draft}` : draft);
          setError("");
          focusStory();
        }} />}
        <textarea
          ref={input}
          aria-label={locale === "en" ? "Tell the story of this drawing" : "告诉 AI 这幅画的故事"}
          maxLength={220}
          value={story}
          onChange={(e) => {
            pairDraft.current = "";
            if (!e.target.value.trim()) { setMeaningChoice(null); setCompare(""); }
            setStory(e.target.value);
          }}
          placeholder={locale === "en" ? (correct ? "What did I miss?" : "Which detail matters to you?") :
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
            {focus ? (locale === "en" ? "Marked" : "已标出一处") : ui.markDetail}
          </button>
          {!correct && old.length > 0 && (
            <label>
              <BookOpen />
              <select
                aria-label={ui.compareOld}
                value={compare}
                onChange={(e) => { setMeaningChoice(null); setCompare(e.target.value); }}
              >
                <option value="">{ui.compareOld}</option>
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
            <div>{ui.focusHere}</div>
            <button type="button"
              aria-label={ui.visualMark}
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
              <img src={card.last} alt={ui.visualMark} />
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
              <button type="button" onClick={() => setFocus(null)}>{ui.cancelMark}</button>
              <button type="button" onClick={() => setZoom(false)}>{ui.done}</button>
            </div>
          </div>
        )}
        {selected && !correct && <div className="comparison-receipt">
          <img src={selected.last} alt="" />
          <div><strong>{selected.title || day(selected.id)}</strong>
            <small>{locale === "en" ? "This reply only. No private notes or saved letters." : "仅本封对照这张旧画，不附上手记和旧回信。"}</small>
            {meaningOptions.map(item => <button type="button" key={item.key} aria-pressed={item.key === meaningChoice?.key} onClick={() => setMeaningChoice(item.key === meaningChoice?.key ? null : item)}>
              {item.key === meaningChoice?.key ? "✓ " : "+ "}{item.value.subject} · {item.value.meaning}
            </button>)}
            {meaningOptions.length > 0 && <small>{locale === "en" ? "Optionally select one meaning and add your words above." : "可选一句当时的含义，在上方写下今天的想法后才附上。"}</small>}
          </div>
          <button type="button" aria-label={locale === "en" ? "Remove comparison" : "取消对照"} onClick={() => { setCompare(""); setMeaningChoice(null); }}><X /></button>
        </div>}
      </fieldset>
      {!busy && !prev?.paused && <div className="reading-cost" role="status">
        {retryError ? (locale === "en" ? "Rewriting this reply costs no extra credit." : "重写这封回信，不另扣次数。") : included
          ? (story.trim() ? (locale === "en" ? "Your first message is included. No extra credit." : "这句包含在首次读画里，不另扣次数。") : (locale === "en" ? "Add your first message for free. Another image-only reading costs 1 credit." : "写下第一句话不另扣次数。只重新看画会用 1 次。"))
          : (locale === "en" ? "Sending uses 1 reading credit." : "本次发送将使用 1 次读画额度。")}
      </div>}
      {error && <output role="alert">{error}</output>}
      {!prev?.paused && (busy ? (
        <div className="waiting" role="status">
          <RefreshCw />
          {slow ? ui.waitingDetailed : story.trim() ? ui.waitingStory : ui.waitingVisual}
          <button type="button" onClick={() => abort.current?.abort()}>{ui.cancel}</button>
        </div>
      ) : (
        <button type="button" className="primary send" onClick={() => send(retryError)}>
          <Sparkles />
          {retryError === "voice"
            ? (locale === "en" ? "Rephrase again" : "再换种说法")
            : retryError === "visual"
              ? (locale === "en" ? "Try another angle" : "再看一个角度")
              : error && !story.trim()
                ? (locale === "en" ? "Try again" : "重新试试")
                : correct
                  ? (locale === "en" ? "Reread this drawing" : "重新看这幅画")
                  : prev
                    ? story.trim() ? ui.respondStory : ui.continueReading
                    : story.trim() ? ui.respondStory : ui.hearLetter}
          <ArrowRight />
        </button>
      ))}
      <small className="letter-privacy">{ui.privacy}</small>
      {prev?.letter && onRequestAccount && savedToBook && card.letter === prev.letter && (
        <div className="save-invitation">
          <span>{copy.saveInvitation}</span>
          <button type="button" onClick={onRequestAccount}>{copy.saveInvitationButton}</button>
          <small>{copy.savedLocally}</small>
        </div>
      )}
    </div>
  );
}


