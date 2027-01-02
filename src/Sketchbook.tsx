import { Letter, localPage } from "./Letter";
import { downloadArt, download as renderCard } from "./postcard";
import { backupVolumes, maxBytes, maxCards } from "./backup";
import { BackupPasswordError, readVolume, sealVolume } from "./protected-backup";
import { starter } from "./starter-meta";
import { starCard, mergeCards, day, loadBook, saveCard, deleteCard, type Card } from "./archive";
import { Reflection, Week, Ink } from "./Journal";
import { useEffect, useRef, useState } from "react";
import {
  Shapes, Maximize2, Minimize2,
  Settings2,
  BookOpen,
  ArrowRight,
  Undo2,
  Redo2,
  Eraser,
  ImagePlus,
  RefreshCw,
  LockKeyhole,
  Download,
  Trash2,
  Check,
  Sparkles,
  Globe2,
  ChevronDown,
  PenLine,
  X,
} from "lucide-react";
import { inspect, difference, colors, names } from "./vision";
import { latestQualityNote } from "./product-polish";
import { AccountButton, AccountDialog, type AccountUser } from "./components/AccountDialog";
import { consumeProductCredits, readProductEntitlement, releaseProductCredits, SubscriptionDialog } from "./components/SubscriptionDialog";
import { TRIAL_CREDITS, planById, type ProductEntitlement } from "./account-entitlements";
import { getProductLocale, productCopy, setProductLocale, type ProductLocale } from "./product-locale";
import { resolveOnboardingStage, type OnboardingStage } from "./billing/onboarding"
import { readPendingCheckout } from "./billing/pending-checkout";
const wishes = [
  ["松口气", "留一块空白，或给画面开一扇窗", "给自己十分钟，把手机放远一点。"],
  ["有人陪", "给画里的主角添一个小伙伴", "给想念的人发一句“今天过得怎么样？”"],
  ["有方向", "画一条通往下一站的路", "只写下明天最想先做的一件事。"],
  ["有力量", "添一个能保护它的东西", "把今天做成的一件小事记下来。"],
  ["找点乐子", "加一个出乎意料的小彩蛋", "播放一首一听就想跟着哼的歌。"],
];
const tasks = [
  "把这条弧线，变成今天的心情",
  "给这朵云，画一个去处",
  "从这座小山，出发去哪里？",
  "自由画，什么都可以",
  "窗外有什么，是你想见的？",
  "给这艘小船画一片水域",
  "这颗种子，会长成什么？",
  "给今天的自己画一顶帽子",
];
const tasksEn = [
  "Turn this curve into today's feeling",
  "Give this cloud somewhere to go",
  "Where would you start from this little hill?",
  "Draw freely. Anything goes",
  "What do you wish to see outside the window?",
  "Give this little boat a stretch of water",
  "What will this seed grow into?",
  "Draw a hat for yourself today",
];
const namesEn = ["Pine ink", "Persimmon orange", "Sunflower yellow", "Grass green", "Sky blue", "Wisteria purple"];
const wishesEn = [
  ["Breathe easier", "Leave a little space or open a window in the drawing", "Give yourself ten minutes away from your phone."],
  ["Feel accompanied", "Add a companion for the main character", "Send someone you miss a simple hello."],
  ["Find direction", "Draw a path toward the next place", "Write down one thing you want to do tomorrow."],
  ["Feel stronger", "Add something that can protect it", "Name one small thing you managed today."],
  ["Have some fun", "Add an unexpected little secret", "Play a song that makes you hum along."],
];
const responses: Record<number, string[]> = {
  1: [
    "画一阵能把云吹轻的风",
    "给它画一朵并肩走的云",
    "标出它想飘向的地方",
    "给它添一道能穿过雨的光",
    "让云掉下一样意想不到的东西",
  ],
  2: [
    "在山脚画一处歇脚的地方",
    "画一个一起上山的伙伴",
    "从山脚画一条你想走的路",
    "给陡峭的地方加一段扶手",
    "画一条只有你知道的滑梯",
  ],
  4: [
    "让一阵风吹进窗里",
    "窗外有谁正向你挥手？",
    "从窗台画一条通往远处的路",
    "为这扇窗添一盏不会熄灭的灯",
    "让一件不可能的事出现在窗外",
  ],
  5: [
    "给小船找一处平静的港湾",
    "再画一艘愿意同行的船",
    "画出小船想去的岸",
    "给它一面能借风的帆",
    "让海面跃出一个惊喜",
  ],
  6: [
    "给种子一滴水",
    "给种子画个邻居",
    "画出第一片叶子朝向哪里",
    "让根往土里伸得更深",
    "画一朵你从没见过的花",
  ],
  7: [
    "给帽子添一片遮阳的帽檐",
    "画一位戴着同款帽子的朋友",
    "给帽檐加个指路的标志",
    "给它一个能挡雨的本领",
    "让帽子里跳出一个惊喜",
  ],
};
const paths = [
  "M425 438 Q485 235 671 343",
  "M390 410 C303 385 360 261 445 306 C482 174 651 220 643 325 C742 299 758 411 685 412 Z",
  "M274 460 L492 237 L640 421 L711 351 L825 460",
  "",
  "M405 190 H675 V504 H405 Z M540 190 V504 M405 344 H675",
  "M356 408 L434 482 H650 L724 408 Z M536 406 V196 L681 373 H538",
  "M546 451 C437 483 460 387 542 366 Q614 424 546 451",
  "M418 379 C416 566 664 566 662 379 M496 400 v6 M578 400 v6",
];
const width = 1080,
  height = 720;
const draftKey = "tugele-drawing-draft-v1";
const draftImageLimit = 16 * 1024 ** 2;
type DrawingDraft = {
  version: 1;
  savedAt: number;
  task: number;
  step: 0 | 1;
  single: boolean;
  color: number;
  custom?: string;
  rubber?: number;
  lastColor?: number;
  size: number;
  wish: number;
  title: string;
  desc: string;
  review?: { mood: string; note: string };
  seed: string;
  first: string;
  canvas: string;
};
function copy(c: HTMLCanvasElement) {
  const a = document.createElement("canvas");
  a.width = width;
  a.height = height;
  a.getContext("2d")!.drawImage(c, 0, 0);
  return a;
}
function validDraftImage(value: unknown): value is string {
  return typeof value === "string" && /^data:image\/(?:webp|png|jpeg);base64,/i.test(value) && value.length <= draftImageLimit;
}
const readingExamplesZh = [
  { label: "松了口气", story: "蓝线是回家的路。今天不用赶车，我松了口气。", reply: "我看到了蓝线的转弯。听你说才知道，今天这条路可以慢慢走了。" },
  { label: "有点舍不得", story: "蓝线是回家的路。明天搬家，我有点舍不得。", reply: "明天就要搬家了。你舍不得的这条路，连拐弯的地方都画下来了。" },
];
const readingExamplesEn = [
  { label: "Relieved", story: "The blue line is my way home. I’m relieved I don’t have to rush for the bus today.", reply: "I noticed the bend in the blue line. Now I know you can take your time on that stretch today." },
  { label: "Bittersweet", story: "The blue line is my way home. I’m moving tomorrow. I’ll miss this route.", reply: "Tomorrow you move. Looking back at the route you’ll miss, I notice you even drew the bend in the road." },
];
function FirstJourney({ onStart, locale, canRead, stage = "welcome" }: { canRead: boolean; onStart: () => void; locale: ProductLocale; stage?: OnboardingStage }) {
  const [selected, setSelected] = useState(0);
  const en = locale === "en";
  const examples = en ? readingExamplesEn : readingExamplesZh;
  const example = examples[selected];
  const [corrected, setCorrected] = useState(false);
  return (
    <section className="journey-demo" aria-labelledby="journey-title" data-onboarding-stage={stage}>
      <div className="journey-preview">
        <svg viewBox="0 0 144 96" role="img" aria-label={en ? "A curved blue line and a yellow dot" : "一条弯弯的蓝线和一个黄点"}>
          {corrected && <circle cx="111" cy="24" r="17" fill="#fff3c9" stroke="#c88413" strokeWidth="2" strokeDasharray="4 3" />}
          <circle fill="#ffc247" cx="111" cy="24" r="10" />
          <path d="M11 70C34 67 49 40 70 56S104 83 131 63" fill="none" stroke="#5489cd" opacity={corrected ? 0.45 : 1} strokeWidth="6" strokeLinecap="round" />
        </svg>
        <div><small>{en ? "Free example" : "示例 · 不消耗次数"}</small><strong id="journey-title">{en ? "Same drawing, two stories" : "同一幅画，两种心情"}</strong></div>
      </div>
      <fieldset className="demo-options" aria-label={en ? "Switch example feeling" : "切换示例心情"}>
        {examples.map((item, i) => <button type="button" key={item.label} aria-pressed={i === selected} onClick={() => { setSelected(i); setCorrected(false); }}>{item.label}</button>)}
      </fieldset>
      <div aria-live="polite" aria-atomic="true" className="journey-letter">
        <p>{corrected ? (en ? "Actually, the yellow dot is my porch light. That’s the part I’ll miss." : "其实我舍不得的是那盏门灯。它就是右上角的黄点。") : example.story}</p>
        <p className="demo-letter"><span className="sample-letter-label">{en ? "Sample letter" : "示例回信"}</span>{corrected ? (en ? "It’s the porch light you’ll miss. I’ll look at that little yellow dot again, up above the bend." : "原来你舍不得的是门灯。再看这幅画，我的目光也从那道弯移到了右上角的黄点。") : example.reply}</p>
      </div>
      {selected === 1 && <button type="button" className="sample-correct" aria-pressed={corrected} onClick={() => setCorrected(!corrected)}>{corrected ? (en ? "Back to the first reply" : "对照原来的回信") : (en ? "Try a correction · It’s the light I’ll miss" : "试着纠正它 · 我舍不得的是那盏灯")}</button>}
      {!canRead && <p className="sample-availability">{en ? "This is an example. Draw and save a note here without signing in. Live AI letters need the local app." : "这是示例。网页版免登录画画、写手记，实时 AI 回信需使用本机版。"}</p>}
      <button type="button" className="journey-start journey-start-main" onClick={onStart}>{stage === "reflection" ? (en ? "Keep drawing" : "继续画") : (en ? "Make one mark" : "现在画一笔")} <ArrowRight /></button>
    </section>
  );
}
function Compare({ card }: { card: Card }) {
  const [pct, set] = useState(50);
  const timer = useRef<number>(0);
  useEffect(() => () => cancelAnimationFrame(timer.current), []);
  function play() {
    cancelAnimationFrame(timer.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      set((old) => old === 0 ? 100 : 0);
      return;
    }
    const start = performance.now();
    function frame(t: number) {
      const f = Math.min(1, Math.max(0, (t - start) / 2200));
      set(Math.round(50 + 50 * Math.cos(Math.PI * f)));
      if (f < 1) timer.current = requestAnimationFrame(frame);
    }
    timer.current = requestAnimationFrame(frame);
  }
  return (
    <>
      <div className="compare">
        <img src={card.last} alt="添笔后" />
        <img
          style={{ clipPath: "inset(0 " + (100 - pct) + "% 0 0)" }}
          src={card.first}
          alt="最初的画"
        />
        <i style={{ left: pct + "%" }}>↔</i>
        <input
          aria-label="拖动对比前后"
          type="range"
          min="0"
          max="100"
          value={pct}
          onChange={(e) => {
            cancelAnimationFrame(timer.current);
            set(+e.target.value);
          }}
        />
      </div>
      <div className="replay">
        起初<button type="button" onClick={play}>▷ 回放变化</button>后来
      </div>
    </>
  );
}
export function Sketchbook() {
  const [locale, setLocale] = useState<ProductLocale>(() => getProductLocale());
  const [accountOpen, setAccountOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const languages = useRef<HTMLDivElement>(null);
  const languageTrigger = useRef<HTMLButtonElement>(null);
  function closeLanguages() {
    setLanguageOpen(false);
    languageTrigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!languageOpen) return;
    languages.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus({ preventScroll: true });
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !languages.current?.contains(event.target)) setLanguageOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [languageOpen]);
  const [accountUser, setAccountUser] = useState<AccountUser | null>(null);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [entitlement, setEntitlement] = useState<ProductEntitlement | null>(null);
  const [migrationOpen, setMigrationOpen] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState('');
  const [migrationCards, setMigrationCards] = useState<Card[]>([]);
  const migrationPrompted = useRef(new Set<string>());
  const remoteSyncAttempted = useRef(new Set<string>());
  const uiCopy = productCopy[locale];
  const displayTasks = locale === "en" ? tasksEn : tasks;
  const displayWishes = locale === "en" ? wishesEn : wishes;
  const ref = useRef<HTMLCanvasElement>(null),
    file = useRef<HTMLInputElement>(null),
    archiveFile = useRef<HTMLInputElement>(null),
    checkOnly = useRef(false),
    first = useRef<HTMLCanvasElement | null>(null);
  const history = useRef<ImageData[]>([]),
    pointer = useRef(-1),
    drawing = useRef<number | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    setProductLocale(locale);
    document.title = locale === "en" ? "Tu Ge Le · Draw this moment" : "涂个乐 · 画下今天的心情";
  }, [locale]);
  useEffect(() => {
    if (!accountUser) { setEntitlement(readProductEntitlement('guest')); return; }
    let active = true;
    setEntitlement(null);
    fetch('/api/account/entitlements', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(body => { if (active && body?.entitlement) setEntitlement(body.entitlement as ProductEntitlement); })
      .catch(() => {});
    return () => { active = false; };
  }, [accountUser]);
  const balancePending = !identityChecked || Boolean(accountUser && entitlement?.ownerId !== accountUser.id);
  const trialEnded = entitlement?.planId === 'free' && entitlement.activeUntil != null && entitlement.activeUntil <= Date.now();
  const availableReadings = entitlement?.activeUntil != null && entitlement.activeUntil <= Date.now() ? 0 : entitlement?.credits ?? TRIAL_CREDITS;
  const issuedReadings = Math.max(availableReadings, entitlement?.grantedCredits ?? TRIAL_CREDITS);
  async function releaseReadingCredit(units = 1, idempotencyKey = '') {
    if (!idempotencyKey) return false
    if (accountUser) {
      try {
        const response = await fetch('/api/account/credits/release', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ units, idempotencyKey }),
        })
        const body = await response.json().catch(() => ({})) as { entitlement?: ProductEntitlement; released?: boolean }
        if (response.ok && body.released && body.entitlement) { setEntitlement(body.entitlement); return true }
      } catch { /* A later entitlement refresh can recover a transient release failure. */ }
      return false
    }
    const next = releaseProductCredits('guest', units)
    if (next) setEntitlement(next)
    return Boolean(next)
  }
  async function consumeReadingCredit(units = 1, idempotencyKey: string = crypto.randomUUID()) {
    if (accountUser) {
      try {
        const response = await fetch('/api/account/credits/consume', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ units, idempotencyKey }),
        });
        const body = await response.json().catch(() => ({})) as { entitlement?: ProductEntitlement; error?: string };
        if (response.ok && body.entitlement) {
          setEntitlement(body.entitlement);
          return true;
        }
        if (response.status === 402 || body.error === 'insufficient_credits') setSubscriptionOpen(true);
        return false;
      } catch {
        return false;
      }
    }
    const next = consumeProductCredits('guest', units);
    if (!next) {
      setSubscriptionOpen(true);
      return false;
    }
    setEntitlement(next);
    return true;
  }
  useEffect(() => {
    let active = true;
    fetch("/api/account/me", { credentials: "same-origin", cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        if (!active || !value?.user) return;
        const user = value.user as AccountUser;
        setAccountUser(user);
        if (readPendingCheckout()) setSubscriptionOpen(true);
      })
      .catch(() => {})
      .finally(() => { if (active) setIdentityChecked(true); });
    return () => { active = false; };
  }, []);
  const [single, setSingle] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [shareContext, setShareContext] = useState(false);
  const [reading, setReading] = useState(false);
  const [canRead, setCanRead] = useState(false);
  const tone = useRef("");
  const [filter, F] = useState(""),
    [search, Q] = useState(""),
    [archiveError, E] = useState(""),
    [archiveNotice, setArchiveNotice] = useState(""),
    // Keep the first render deterministic between SSR and the browser. The
    // browser's actual connectivity state is applied after hydration below.
    [offline, setOffline] = useState(false),
    [archiveBusy, setArchiveBusy] = useState(false),
    [saving, Saving] = useState(false);
  const [inspire, Inspire] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [highContrast, setHighContrast] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("tugele-high-contrast") === "1");
  const [darkPaper, setDarkPaper] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("tugele-dark-paper") === "1");
  const [reduceMotion, setReduceMotion] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem("tugele-reduce-motion") === "1");
  useEffect(() => {
    document.documentElement.dataset.contrast = highContrast ? "high" : "normal";
    document.documentElement.dataset.paper = darkPaper ? "dark" : "light";
    document.documentElement.dataset.motion = reduceMotion ? "reduce" : "full";
    localStorage.setItem("tugele-high-contrast", highContrast ? "1" : "0");
    localStorage.setItem("tugele-dark-paper", darkPaper ? "1" : "0");
    localStorage.setItem("tugele-reduce-motion", reduceMotion ? "1" : "0");
  }, [highContrast, darkPaper, reduceMotion]);
  const [showTools, Tools] = useState(false);
  const startInk = useRef<ImageData | null>(null);
  const originalHistory = useRef<ImageData[]>([]);
  function exportsFor(item: Card) {
    return <details className="art-exports">
      <summary>下载或分享</summary>
      <button type="button" onClick={() => void shareCard(item)}>分享摘要</button>
      <small>摘要不包含私密手记。</small>
      <div>
        {!item.single && <button type="button" onClick={() => void download(item, "first")}>下载起初</button>}
        <button type="button" onClick={() => void download(item, "last")}>{item.single ? "下载原画" : "下载后来"}</button>
      </div>
      <small>仅含画面，不添加标题、日期或手记。</small>
    </details>;
  }
  async function shareCard(item: Card) {
    const text = "涂个乐｜" + (item.title || "今天的心情") + "\n" + (item.single ? item.desc : item.change);
    try {
      if (navigator.share) {
        const response = await fetch(item.last);
        const file = new File([await response.blob()], "涂个乐-" + item.id + ".png", { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: item.title || "涂个乐", text, files: [file] });
        else await navigator.share({ title: item.title || "涂个乐", text });
      }
      else {
        await navigator.clipboard.writeText(text);
        M("摘要已复制，可以分享给信任的人。");
      }
    } catch {
      // 用户取消分享时不改变画册。
    }
  }
  async function download(item: Card, part?: "first" | "last") {
    try {
      if (part) await downloadArt(item[part], "涂个乐-" + item.id + "-" + part);
      else await renderCard(item);
    } catch {
      const message = "未能导出，请稍后重试。";
      if (album) { setDetail(null); E(message); }
      else M(message);
    }
  }
  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  const [deleted, setDeleted] = useState<Card | null>(null);
  const [requested, setRequested] = useState<Set<number>>(new Set());
  const [storageEstimate, setStorageEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [volumeLabel, setVolumeLabel] = useState("");
  const [volumes, setVolumes] = useState<Blob[]>([]);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  function resetSecret() { setPassword(""); setRepeat(""); }
  const extension = (blob: Blob) => blob.type === "application/json" ? "json" : "tgle";
  async function exportBook(selection = book) {
    if (archiveBusy) return;
    setVolumes([]);
    setArchiveNotice("");
    if (protect && (!crypto.subtle || password.trim().length < 10 || password !== repeat))
      return E(!crypto.subtle ? "请在 HTTPS 或本机地址使用加密备份。" : "请填写至少 10 个字符的密码，并再次输入相同密码。");
    setArchiveBusy(true);
    const label = selection === book ? "画册" : "选集";
    try {
      const parts = backupVolumes(selection, starter.version);
      if (protect) {
        for (let i = 0; i < parts.length; i++) {
          setArchiveNotice(`正在加密第 ${i + 1} / ${parts.length} 份…`);
          parts[i] = await sealVolume(parts[i], password);
        }
        resetSecret();
      }
      E("");
      if (parts.length > 1) {
        setRequested(new Set());
        setVolumeLabel(label);
        setVolumes(parts);
        setArchiveNotice(`画册已分为 ${parts.length} 份，请逐份下载。恢复时逐份导入即可。`);
        return;
      }
      setVolumes([]);
      downloadBlob(parts[0], `涂个乐-${label}-${day(Date.now())}.${extension(parts[0])}`);
      E("");
      setArchiveNotice(`已发起 ${selection.length} 幅作品的备份下载。`);
    } catch {
      E("画册备份失败，请稍后重试。");
      setArchiveNotice("");
    } finally { setArchiveBusy(false); }
  }
  async function importBook(fileToImport: File) {
    if (archiveBusy) return;
    setVolumes([]);
    setArchiveBusy(true);
    E("");
    setArchiveNotice("");
    const previewOnly = checkOnly.current;
    checkOnly.current = false;
    let writing = false;
    try {
      const parsed = JSON.parse(await readVolume(fileToImport, password, maxBytes)) as { format?: string; version?: number; cards?: unknown };
      if (!Array.isArray(parsed) && parsed?.version !== undefined && parsed.version !== 1 && parsed.version !== 2)
        throw new Error("unsupported archive version");
      if (parsed?.version === 2 && parsed.format !== "tugele-archive") throw new Error("unknown format");
      const cards = Array.isArray(parsed) ? parsed : parsed.cards;
      const isRasterDataUrl = (value: unknown): value is string => typeof value === "string" && /^data:image\/(?:png|jpeg|webp);base64,/i.test(value);
      if (!Array.isArray(cards) || !cards.length || cards.length > maxCards) throw new Error("invalid archive");
      const valid = cards.map((value) => {
        if (!value || typeof value !== "object") throw new Error("invalid card");
        const card = value as Partial<Card>;
        if (typeof card.id !== "number" || !Number.isSafeInteger(card.id) || card.id <= 0 || card.id > 8.64e15 || !isRasterDataUrl(card.last)) throw new Error("invalid card");
        if (card.single === false && !card.first) throw new Error("missing first image");
        if (card.last.length > 16 * 1024 ** 2 || (card.first && (!isRasterDataUrl(card.first) || card.first.length > 16 * 1024 ** 2))) throw new Error("invalid card");
        return {
          id: Number(card.id),
          starred: card.starred === true,
          single: card.single === true || !card.first,
          first: typeof card.first === "string" ? card.first : "",
          last: card.last,
          title: typeof card.title === "string" ? card.title.slice(0, 80) : "未命名画作",
          change: typeof card.change === "string" ? card.change.slice(0, 400) : "",
          desc: typeof card.desc === "string" ? card.desc.slice(0, 400) : "",
          wish: typeof card.wish === "string" ? card.wish.slice(0, 80) : undefined,
          action: typeof card.action === "string" ? card.action.slice(0, 400) : undefined,
          question: typeof card.question === "string" ? card.question.slice(0, 400) : undefined,
          mood: typeof card.mood === "string" ? card.mood.slice(0, 80) : undefined,
          note: typeof card.note === "string" ? card.note.slice(0, 1000) : undefined,
          letter: typeof card.letter === "string" ? card.letter.slice(0, 2000) : undefined,
          task: typeof card.task === "number" && Number.isInteger(card.task) && card.task >= 0 && card.task < tasks.length ? card.task : undefined,
          seedChange: typeof card.seedChange === "string" ? card.seedChange.slice(0, 400) : undefined,
          palette: Array.isArray(card.palette)
            ? card.palette
                .filter((item): item is { color: string; name: string; share: number } =>
                  !!item &&
                  typeof item === "object" &&
                  typeof item.color === "string" &&
                  /^#[0-9a-f]{6}$/i.test(item.color) &&
                  typeof item.name === "string" &&
                  Number.isFinite(item.share),
                )
                .slice(0, 12)
                .map((item) => ({
                  color: item.color,
                  name: item.name.slice(0, 40),
                  share: Math.max(0, Math.min(100, Math.round(item.share))),
                }))
            : undefined,
          aiCorrections: Array.isArray(card.aiCorrections)
            ? card.aiCorrections.filter((item): item is string => typeof item === "string").slice(0, 32).map((item) => item.slice(0, 240))
            : undefined,
          personalMeanings: Array.isArray(card.personalMeanings)
            ? card.personalMeanings
                .filter((item): item is { subject: string; meaning: string } => !!item && typeof item === "object" && typeof item.subject === "string" && typeof item.meaning === "string")
                .slice(0, 32)
                .map((item) => ({ subject: item.subject.slice(0, 120), meaning: item.meaning.slice(0, 400) }))
            : undefined,
        } as Card;
      });
      // Decode sequentially so a large archive never needs every bitmap in memory.
      for (const [index, card] of valid.entries()) {
        setArchiveNotice(`正在校验第 ${index + 1} / ${valid.length} 幅…`);
        for (const url of [card.first, card.last]) {
          if (!url) continue;
          const image = new Image();
          image.src = url;
          await image.decode();
          if (image.naturalWidth > 4096 || image.naturalHeight > 4096) throw new Error("image dimensions");
        }
      }
      if (previewOnly) {
        const seen = new Set(book.map(c => c.id));
        const existing = seen.size;
        for (const item of valid) seen.add(item.id);
        const fresh = seen.size - existing;
        setArchiveNotice(`检查通过，共 ${valid.length} 幅，预计新增 ${fresh} 幅，跳过 ${valid.length - fresh} 幅。未写入画册。`);
        return;
      }
      writing = true;
      const added = await mergeCards(valid);
      resetSecret();
      setKind("全部");
      setMoodFilter("");
      Q("");
      F("");
      await refresh();
      setArchiveNotice(`已新增 ${added} 幅，跳过 ${valid.length - added} 幅同编号作品。本机原作已保留。`);
    } catch (error) {
      if (error instanceof BackupPasswordError) {
        setProtect(true);
        E("请填写正确的备份密码后重新选择文件。密码不匹配或文件损坏时无法恢复。");
        return;
      }
      E(writing ? "写入失败，本次导入已取消。请检查浏览器存储空间。" : "请使用完整的涂个乐备份，单个文件最多 200 幅、32 MB。");
      setArchiveNotice("");
    } finally {
      setArchiveBusy(false);
    }
  }
  async function refresh() {
    try {
      B(await loadBook());
      E("");
    } catch {
      E("画册暂时无法打开，旧记录已保留。请允许网站存储后重试。");
    }
  }
  const [shape, setShape] = useState("手绘");
  const [shapesOpen, showShapes] = useState(false);
  const origin = useRef<readonly [number, number]>([0, 0]);
  const [rubber, setRubber] = useState(46);
  const lastColor = useRef(0);
  const [custom, setCustom] = useState("#a94063");
  const [wish, W] = useState(-1);
  const [task, T] = useState(0),
    [col, C] = useState(0),
    [size, S] = useState(12),
    [step, P] = useState(0),
    [msg, M] = useState(""),
    [book, B] = useState<Card[]>([]),
    [album, A] = useState(false),
    [card, K] = useState<Card | null>(null),
    [title, H] = useState(""),
    [desc, D] = useState(""),
    [guess, G] = useState(""),
    [busy, U] = useState(false),
    [idx, I] = useState(0),
    [len, L] = useState(1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: remote sync is guarded once per signed-in account and intentionally runs when the album opens
  useEffect(() => {
    if (!album || !accountUser || remoteSyncAttempted.current.has(accountUser.id)) return;
    const controller = new AbortController();
    const { signal } = controller;
    setArchiveNotice(uiCopy.cloudRestoreNotice);
    void (async () => {
      try {
        const response = await fetch('/api/account/artworks', { credentials: 'same-origin', cache: 'no-store', signal });
        if (!response.ok) throw new Error('restore_unavailable');
        const body = await response.json() as { artworks?: Array<Record<string, unknown>> };
        if (!Array.isArray(body.artworks)) throw new Error('restore_invalid');
        const known = new Set((await loadBook()).map(item => item.id));
        let incomplete = false;
        let restored = 0;
        for (const item of body.artworks.slice(0, 200)) {
          if (signal.aborted) return;
          const sourceId = Number(item.sourceId);
          if (known.has(sourceId)) continue;
          if (!Number.isSafeInteger(sourceId) || sourceId <= 0 || typeof item.firstUrl !== 'string' || typeof item.lastUrl !== 'string') {
            incomplete = true;
            continue;
          }
          const single = item.single === true;
          const options = { credentials: 'same-origin', signal } as const;
          const [first, last] = await Promise.all([single ? null : fetch(item.firstUrl, options), fetch(item.lastUrl, options)]);
          if ((first && !first.ok) || !last.ok) {
            incomplete = true;
            continue;
          }
          const [firstBlob, lastBlob] = await Promise.all([first?.blob(), last.blob()]);
          const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('image_read_failed'));
            reader.onerror = () => reject(reader.error || new Error('image_read_failed'));
            reader.readAsDataURL(blob);
          });
          const restoredCard: Card = {
            id: sourceId, single, first: firstBlob ? await toDataUrl(firstBlob) : "", last: await toDataUrl(lastBlob),
            title: typeof item.title === 'string' ? item.title : '未命名作品',
            change: typeof item.change === 'string' ? item.change : '', desc: typeof item.desc === 'string' ? item.desc : '',
            wish: typeof item.wish === 'string' ? item.wish : undefined, action: typeof item.action === 'string' ? item.action : undefined,
            question: typeof item.question === 'string' ? item.question : undefined, mood: typeof item.mood === 'string' ? item.mood : undefined,
            note: typeof item.note === 'string' ? item.note : undefined, task: typeof item.task === 'number' ? item.task : undefined,
            seedChange: typeof item.seedChange === 'string' ? item.seedChange : undefined, starred: item.starred === true,
            letter: typeof item.letter === 'string' ? item.letter : undefined,
            aiCorrections: Array.isArray(item.aiCorrections) ? item.aiCorrections.filter(value => typeof value === 'string') as string[] : undefined,
            personalMeanings: Array.isArray(item.personalMeanings) ? item.personalMeanings as Card['personalMeanings'] : undefined,
          };
          // Bound peak memory and keep completed work when the album closes mid-download.
          if (signal.aborted) return;
          restored += await mergeCards([restoredCard]);
        }
        if (signal.aborted) return;
        if (restored) await refresh();
        if (signal.aborted) return;
        if (!incomplete) remoteSyncAttempted.current.add(accountUser.id);
        setArchiveNotice(incomplete ? uiCopy.cloudRestoreFailed : restored ? uiCopy.cloudRestoreSuccess : '');
      } catch {
        if (signal.aborted) return;
        await refresh();
        if (!signal.aborted) setArchiveNotice(uiCopy.cloudRestoreFailed);
      }
    })();
    return () => controller.abort();
  }, [album, accountUser, uiCopy.cloudRestoreNotice, uiCopy.cloudRestoreSuccess, uiCopy.cloudRestoreFailed]);
  useEffect(() => {
    if (!accountUser || !book.length) return;
    if (migrationPrompted.current.has(accountUser.id)) return;
    migrationPrompted.current.add(accountUser.id);
    let migrated = new Set<string>();
    try {
      const raw = localStorage.getItem(`tugele-migrated-artworks:${accountUser.id}`);
      if (raw) migrated = new Set(JSON.parse(raw) as string[]);
    } catch {
      migrated = new Set<string>();
    }
    const pending = book.filter(item => !migrated.has(String(item.id)));
    if (pending.length) {
      setMigrationCards(pending);
      setMigrationNotice('');
      setMigrationOpen(true);
    }
  }, [accountUser, book]);
  useEffect(() => {
    setOffline(!navigator.onLine);
    const online = () => setOffline(false); const offlineEvent = () => setOffline(true);
    window.addEventListener("online", online); window.addEventListener("offline", offlineEvent);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offlineEvent); };
  }, []);
  useEffect(() => {
    // Keep the demo fixture and live runtime configuration in sync after the
    // SSR frame. Failures are intentionally ignored so the sketchbook remains
    // fully usable offline.
    void fetch("/api/config", { credentials: "same-origin" }).catch(() => {});
  }, []);
  useEffect(() => { if (!album) { setVolumes([]); setDeleted(null); setPassword(""); setRepeat(""); setProtect(false); } }, [album]);
  useEffect(() => {
    if (!album || !navigator.storage?.estimate) return;
    let active = true;
    void navigator.storage.estimate().then(value => {
      if (active && typeof value.usage === "number" && typeof value.quota === "number") setStorageEstimate({ usage: value.usage, quota: value.quota });
    });
    return () => { active = false; };
  }, [album]);
  useEffect(() => {
    if (!navigator.storage?.persisted) return;
    void navigator.storage.persisted().then(setStoragePersisted);
  }, []);
  async function requestPersistentStorage() {
    if (!navigator.storage?.persist) return M("当前浏览器不支持持久化存储。");
    const granted = await navigator.storage.persist();
    setStoragePersisted(granted);
    M(granted ? "已请求浏览器保护本机画册。" : "浏览器暂未授予持久化存储，请定期导出备份。");
  }
  const prior = book.find((i) => i.id === card?.id);
  const saved =
    !!prior &&
    prior.title === card?.title &&
    prior.note === card?.note &&
    prior.mood === card?.mood &&
    prior.change === card?.change &&
    prior.letter === card?.letter &&
    JSON.stringify(prior.aiCorrections || []) === JSON.stringify(card?.aiCorrections || []) &&
    JSON.stringify(prior.personalMeanings || []) === JSON.stringify(card?.personalMeanings || []);
  const [draft, setDraft] = useState<DrawingDraft | null>(null);
  const [showDraft, setShowDraft] = useState(false);
  const [revision, setRevision] = useState(0);
  const [lastSaved, setLastSaved] = useState(0);
  const draftTimer = useRef<number | null>(null);
  const booting = useRef(true);
  const [detail, setDetail] = useState<number | null>(null);
  const [moodFilter, setMoodFilter] = useState("");
  const moods = album ? [...new Set(book.map(c => c.mood).filter((m): m is string => !!m))] : [];
  const [kind, setKind] = useState("全部");
  const [ascending, setAscending] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState("");
  const [titleOrder, setTitleOrder] = useState(() => (typeof localStorage !== "undefined" ? localStorage.getItem("tugele-gallery-title-order") : null) === "1");
  const [galleryMode, setGalleryMode] = useState<"cards" | "list">(() => typeof localStorage !== "undefined" && localStorage.getItem("tugele-gallery-mode") === "list" ? "list" : "cards");
  const now = Date.now();
  const searchTerm = search.trim().normalize("NFKC").toLocaleLowerCase("zh-CN");
  const visible = album ? book.filter(
    (c) => {
      if (filter && day(c.id) !== filter) return false;
      if (kind === "收藏" && !c.starred) return false;
      if (kind === "有回信" && !c.letter) return false;
      if (kind === "有手记" && !c.note) return false;
      if (moodFilter && c.mood !== moodFilter) return false;
      if (paletteFilter && c.palette?.[0]?.name !== paletteFilter) return false;
      if (kind === "单幅" && !c.single) return false;
      if (kind === "双幅" && c.single) return false;
      if (!searchTerm) return true;
      const haystack = [
        c.title,
        c.mood,
        c.note,
        c.wish,
        c.letter,
        ...(c.aiCorrections || []),
        ...(c.personalMeanings || []).flatMap((item) => [item.subject, item.meaning]),
      ]
        .filter(Boolean)
        .join(" ")
        .normalize("NFKC")
        .toLocaleLowerCase("zh-CN");
      return haystack.includes(searchTerm);
    },
  ) : [];
  if (ascending) visible.reverse();
  if (titleOrder) visible.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  const [pageSize, showCount] = useState(24);
  const scope = JSON.stringify([filter, search, moodFilter, kind, ascending, album]);
  const [previousScope, setScope] = useState(scope);
  if (previousScope !== scope) {
    setScope(scope);
    showCount(24);
  }
  const position = visible.findIndex(c => c.id === detail);
  const today = day(now);
  const paletteNames = album ? [...new Set(book.flatMap(c => (c.palette || []).slice(0, 1).map(p => p.name)))] : [];
  const firstDay = day(now - 6 * 86400000);
  const todayCount = album ? book.filter((c) => day(c.id) === today).length : 0;
  const recentCount = album ? book.filter((c) => c.id <= now && day(c.id) >= firstDay).length : 0;
  const ctx = () =>
    ref.current!.getContext("2d", { willReadFrequently: true })!;
  function nextCardId() {
    const now = Date.now();
    const used = new Set(book.map((item) => item.id));
    let id = now;
    while (used.has(id)) id++;
    return id;
  }
  function clearDraft() {
    if (draftTimer.current) {
      window.clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // Storage is optional. The drawing itself remains usable when unavailable.
    }
    setDraft(null);
    setShowDraft(false);
    setLastSaved(0);
  }
  function canvasData(source: HTMLCanvasElement | null) {
    if (!source) return "";
    return source.toDataURL("image/png");
  }
  function saveDraft() {
    if (booting.current || !ref.current || showDraft || (!idx && !step) || (step === 2 && (saved || reopening || !card))) return;
    const seed = document.createElement("canvas");
    seed.width = width;
    seed.height = height;
    if (startInk.current) seed.getContext("2d")!.putImageData(startInk.current, 0, 0);
    const payload: DrawingDraft = {
      version: 1,
      savedAt: Date.now(),
      task,
      step: step && !single ? 1 : 0,
      review: card ? { mood: card.mood || "", note: card.note || "" } : undefined,
      single,
      color: col,
      custom,
      rubber,
      lastColor: lastColor.current,
      size,
      wish,
      title,
      desc,
      seed: canvasData(seed),
      first: step && !single ? canvasData(first.current) : "",
      canvas: canvasData(ref.current),
    };
    try {
      try {
        localStorage.setItem(draftKey, JSON.stringify(payload));
      } catch {
        payload.canvas = ref.current.toDataURL("image/webp", 0.94);
        if (payload.first && first.current) payload.first = first.current.toDataURL("image/webp", 0.94);
        localStorage.setItem(draftKey, JSON.stringify(payload));
      }

      setLastSaved(payload.savedAt);
    } catch {
      setLastSaved(-1);
    }
  }
  function scheduleDraft() {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    setLastSaved(0);
    draftTimer.current = window.setTimeout(saveDraft, 260);
  }
  function loadCanvasData(data: string) {
    return new Promise<HTMLCanvasElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")!.drawImage(image, 0, 0, width, height);
        resolve(canvas);
      };
      image.onerror = () => reject(new Error("invalid draft image"));
      image.src = data;
    });
  }
  async function restoreDraft(saved: DrawingDraft) {
    if (!ref.current || busy) return;
    if (!validDraftImage(saved.canvas) || (saved.seed && !validDraftImage(saved.seed)) || (saved.first && !validDraftImage(saved.first))) {
      clearDraft();
      return;
    }
    U(true);
    try {
      const [canvas, seed, firstImage] = await Promise.all([
        loadCanvasData(saved.canvas),
        loadCanvasData(saved.seed),
        saved.step ? loadCanvasData(saved.first) : Promise.resolve(null),
      ]);
      const base = seed.getContext("2d")!.getImageData(0, 0, width, height);
      const initial = firstImage?.getContext("2d")?.getImageData(0, 0, width, height);
      const observation = firstImage ? await inspect(firstImage, locale) : null;
      if (!ref.current) return;
      tone.current = observation?.tone ?? "";
      first.current = firstImage;
      startInk.current = base;
      originalHistory.current = initial ? [base, initial] : [];
      history.current = [initial ?? base];
      pointer.current = 0;
      ctx().drawImage(canvas, 0, 0);
      if (initial && saved.canvas === saved.first) {
        I(0);
        L(1);
      } else {
        savePoint();
      }
      setSingle(saved.single);
      T(saved.task);
      P(saved.step);
      C(saved.color);
      if (saved.rubber && [12, 24, 46, 72].includes(saved.rubber)) setRubber(saved.rubber);
      const ink = saved.lastColor ?? 0;
      lastColor.current = Number.isInteger(ink) && ink >= 0 && ink <= colors.length ? ink : 0;
      if (saved.custom) setCustom(saved.custom);
      S(saved.size);
      W(saved.wish);
      H(saved.title);
      D(saved.desc);
      if (saved.review && typeof saved.review.mood === "string" && typeof saved.review.note === "string") {
        K({ id: nextCardId(), title: saved.title, first: saved.first, last: saved.canvas, change: "", desc: saved.desc,
          mood: saved.review.mood.slice(0, 80), note: saved.review.note.slice(0, 1000) });
      }
      M("");
      setDraft(null);
      setShowDraft(false);
      setLastSaved(saved.savedAt);
      window.scrollTo(0, 0);
    } catch {
      clearDraft();
      M("草稿图片损坏，未能恢复。画册中的作品不受影响。");
    } finally {
      U(false);
    }
  }
  function savePoint(reset = false) {
    const stack = reset ? [] : history.current.slice(0, pointer.current + 1);
    stack.push(ctx().getImageData(0, 0, width, height));
    if (stack.length > 26) stack.splice(1, 1);
    setRevision((v) => v + 1);
    history.current = stack;
    pointer.current = stack.length - 1;
    I(pointer.current);
    L(stack.length);
  }
  function undo(i: number) {
    if (drawing.current === null && history.current[i]) {
      ctx().putImageData(history.current[i], 0, 0);
      I(i);
      pointer.current = i;
      if (i === 0 && !step) clearDraft();
      M("");
    }
  }
  function start(i: number) {
    if (!booting.current) clearDraft();
    setFocused(false);
    setShareContext(false);
    setReading(false);
    setReopening(false);
    const p = ctx();
    p.fillStyle = "white";
    p.fillRect(0, 0, width, height);
    p.strokeStyle = colors[1];
    p.lineWidth = 14;
    p.lineCap = "round";
    p.stroke(new Path2D(paths[i]));
    savePoint(true);
    startInk.current = history.current[0];
    originalHistory.current = [];
    Tools(false);
    setShape("手绘");
    showShapes(false);
    P(0);
    W(-1);
    T(i);
    C(0);
    M("");
    H("");
    D("");
    G("");
    K(null);
    first.current = null;
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: initialize the drawing surface once per page
  useEffect(() => {
    booting.current = true;
    setCanRead(localPage());
    const variant = new URLSearchParams(location.search).get("variant");
    setSingle(variant !== "double");
    start(0);
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<DrawingDraft>;
        if (
          saved.version === 1 &&
          (saved.step === 0 || saved.step === 1) &&
          typeof saved.task === "number" && Number.isInteger(saved.task) && saved.task >= 0 && saved.task < tasks.length &&
          typeof saved.single === "boolean" &&
          typeof saved.color === "number" && Number.isInteger(saved.color) && saved.color >= -1 && saved.color <= colors.length &&
          (saved.custom === undefined || (typeof saved.custom === "string" && /^#[0-9a-f]{6}$/i.test(saved.custom))) &&
          typeof saved.size === "number" && [6, 12, 24, 42].includes(saved.size) &&
          typeof saved.wish === "number" && Number.isInteger(saved.wish) && saved.wish >= -1 && saved.wish < wishes.length &&
          typeof saved.title === "string" && typeof saved.desc === "string" &&
          typeof saved.savedAt === "number" && saved.savedAt <= Date.now() &&
          Date.now() - Number(saved.savedAt) < 1000 * 60 * 60 * 24 * 7 &&
          validDraftImage(saved.canvas) &&
          validDraftImage(saved.seed) &&
          (!saved.step || (!saved.single && validDraftImage(saved.first)))
        ) {
          setDraft(saved as DrawingDraft);
          setShowDraft(true);
          setLastSaved(Number(saved.savedAt));
        }
        else localStorage.removeItem(draftKey);
      }
    } catch {
      clearDraft();
    }
    booting.current = false;
    void refresh();
    const update = () => {
      void refresh();
    };
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the save callback is intentionally refreshed with drawing state
  useEffect(() => {
    if (!showDraft && (idx || step) && (step < 2 || (!saved && !reopening))) scheduleDraft();
    const persist = () => saveDraft();
    const hide = () => { if (document.hidden) persist(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", persist);
    return () => {
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", persist);
    };
  }, [revision, showDraft, idx, step, task, single, col, custom, rubber, size, wish, title, desc, card, saved, reopening]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: upload is intentionally scoped to the current canvas session
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (busy || step >= 2 || event.clipboardData?.files.length !== 1) return;
      const pasted = event.clipboardData.files[0];
      if (pasted.type.startsWith("image/")) { event.preventDefault(); void upload(pasted); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [busy, step]);
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * width) / r.width,
      ((e.clientY - r.top) * height) / r.height,
    ] as const;
  }
  function mirror(horizontal: boolean) {
    if (busy || drawing.current !== null || !ref.current) return;
    const image = copy(ref.current);
    const p = ctx();
    p.save();
    p.translate(horizontal ? width : 0, horizontal ? 0 : height);
    p.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
    p.drawImage(image, 0, 0);
    p.restore();
    savePoint();
    showShapes(false);
  }
  function previewShape(e: React.PointerEvent<HTMLCanvasElement>) {
    if (shape === "手绘" || col < 0) return false;
    const p = ctx();
    const [x, y] = origin.current;
    const [endX, endY] = point(e);
    p.putImageData(history.current[pointer.current], 0, 0);
    p.beginPath();
    if (shape === "直线") {
      p.moveTo(x, y);
      p.lineTo(endX, endY);
    } else if (shape === "方框") {
      p.rect(x, y, endX - x, endY - y);
    } else {
      p.ellipse((x + endX) / 2, (y + endY) / 2, Math.abs(x - endX) / 2, Math.abs(y - endY) / 2, 0, 0, Math.PI * 2);
    }
    p.stroke();
    return true;
  }
  function finish(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current === e.pointerId) {
      if (e.type === "pointerup") previewShape(e);
      drawing.current = null;
      savePoint();
    }
  }
  async function upload(f: File) {
    if (
      f.size > 12 * 1024 ** 2 ||
      !["image/jpeg", "image/png", "image/webp"].includes(f.type)
    )
      return M("请选择 12 MB 以内的 JPG、PNG 或 WebP");
    U(true);
    try {
      const img = await createImageBitmap(f);
      const scale = Math.min(width / img.width, height / img.height),
        w = scale * img.width,
        h = scale * img.height;
      start(3);
      ctx().drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
      img.close();
      savePoint();
    } catch {
      M("图片没有打开，请换一张试试");
    } finally {
      U(false);
    }
  }
  function authoredChange(c: HTMLCanvasElement) {
    // Compare against the actual seed pixels, not a guessed meaning or the current history stack.
    if (task === 3 || !startInk.current) return "";
    const seed = document.createElement("canvas");
    seed.width = width;
    seed.height = height;
    seed.getContext("2d")!.putImageData(startInk.current, 0, 0);
    return difference(seed, c);
  }
  async function next() {
    const c = ref.current!;
    if (!idx)
      return M(
        step
          ? "先添一笔，再看看哪里变了。"
          : "先在纸上画一笔，或者导入自己的画。",
      );
    U(true);
    try {
      if (!step && startInk.current) {
        const pixels = ctx().getImageData(0, 0, width, height).data,
          base = startInk.current.data;
        let changed = 0;
        for (let i = 0; i < pixels.length && changed < 25; i += 4)
          if (
            Math.abs(pixels[i] - base[i]) +
              Math.abs(pixels[i + 1] - base[i + 1]) +
              Math.abs(pixels[i + 2] - base[i + 2]) >
            40
          )
            changed++;
        if (changed < 25) return M(locale === "en" ? "Add a new mark before you finish." : "还没看到新的笔迹，换个位置再画一笔吧。");
      }
      const obs = await inspect(c, locale);
      setFocused(false);
      if (!obs) return M(locale === "en" ? "I can’t see the marks clearly. Try a darker color." : "画面太浅了，试试深一点的颜色。");
      window.scrollTo(0, 0);
      if (!step) {
        tone.current = obs.tone;
        if (single) {
          D(obs.description);
          K({
            single: true,
            mood: card?.mood,
            note: card?.note,
            id: nextCardId(),
            title: title.trim() || (locale === "en" ? "Today’s mood" : "今天的心情"),
            task,
            seedChange: authoredChange(c),
            palette: obs.palette,
            question: obs.question,
            first: "",
            last: c.toDataURL(),
            desc: obs.description,
            change: obs.guess ? "简笔画候选 · " + obs.guess : obs.question,
          });
          P(2);
          M("");
          return;
        }
        first.current = copy(c);
        originalHistory.current = history.current.slice(0, pointer.current + 1);
        D(obs.description);
        G(obs.guess);
        P(1);
        savePoint(true);
        C(3);
        M("");
      } else {
        const where = difference(first.current!, c, locale);
        if (!where) return M(locale === "en" ? "The drawings look the same. Try changing one detail." : "两幅画还一样，再试着改一处。");
        const change =
          where +
          (obs.tone !== tone.current ? (locale === "en" ? ` The main color is now ${obs.tone}.` : "主色转为" + obs.tone + "。") : "");
        K({
          id: nextCardId(),
          task,
          seedChange: authoredChange(c),
          mood: card?.mood,
          note: card?.note,
          palette: obs.palette,
          question:
            wish >= 0
              ? (locale === "en" ? `Does this new mark bring you closer to ${displayWishes[wish][0]}?` : "画完这一笔，离「" + wishes[wish][0] + "」近了一点吗？")
              : obs.question,
          wish: displayWishes[wish]?.[0],
          action: displayWishes[wish]?.[2],
          title:
            title.trim() ||
            (locale === "en" ? (wish >= 0 ? displayWishes[wish][0] : "A different way to draw") : wish >= 0 ? "今天，我想" + wishes[wish][0] : "今天，我想换个画法"),
          desc,
          change,
          first: first.current!.toDataURL(),
          last: c.toDataURL(),
        });
        P(2);
        M("");
      }
    } finally {
      U(false);
    }
  }
  async function migrateToAccount() {
    if (!accountUser || !migrationCards.length) return;
    setMigrationBusy(true);
    setMigrationNotice(uiCopy.savingToAccount);
    const completed = new Set<string>();
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    try {
      for (let index = 0; index < migrationCards.length; index += 5) {
        const batch = migrationCards.slice(index, index + 5);
        const response = await fetch('/api/account/artworks/migrate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cards: batch }),
        });
        const body = await response.json().catch(() => ({})) as {
          imported?: number; skipped?: number; completedSourceIds?: string[]; failed?: unknown[]; error?: string
        };
        if (!response.ok) {
          setMigrationNotice(body.error === 'artwork_storage_unavailable' ? uiCopy.cloudSaveUnavailable : uiCopy.cloudSaveFailed);
          return;
        }
        imported += Number(body.imported || 0);
        skipped += Number(body.skipped || 0);
        failed += Array.isArray(body.failed) ? body.failed.length : 0;
        for (const sourceId of body.completedSourceIds || []) completed.add(String(sourceId));
      }
      try {
        const key = `tugele-migrated-artworks:${accountUser.id}`;
        const raw = localStorage.getItem(key);
        const current = new Set<string>(raw ? JSON.parse(raw) as string[] : []);
        for (const sourceId of completed) current.add(sourceId);
        localStorage.setItem(key, JSON.stringify([...current].slice(-1000)));
      } catch {
        // The server has already completed the migration. A local marker is only an optimization.
      }
      setMigrationCards(previous => previous.filter(item => !completed.has(String(item.id))));
      setMigrationNotice(failed ? uiCopy.cloudSavePartial : (imported || skipped ? uiCopy.cloudSaveSuccess : uiCopy.cloudSaveFailed));
      if (!failed) window.setTimeout(() => setMigrationOpen(false), 1200);
    } catch {
      setMigrationNotice(uiCopy.cloudSaveFailed);
    } finally {
      setMigrationBusy(false);
    }
  }

  async function persist(c: Card, remove = false) {
    Saving(true);
    try {
      if (remove) {
        await deleteCard(c.id);
        setDeleted(c);
        setVolumes([]);
        setDetail(null);
      }
      else await saveCard(c);
      if (!remove) clearDraft();
      await refresh();
      M("");
    } catch {
      const error = remove
        ? "删除失败，请重试。"
        : "本地保存失败，请先导出图片并检查剩余空间。";
      if (album) { setDetail(null); E(error); }
      else M(error);
    } finally {
      Saving(false);
    }
  }
  async function toggleStar(item: Card) {
    Saving(true);
    try {
      await starCard(item.id, !item.starred);
      setVolumes([]);
      if (kind === "收藏") setDetail(null);
      await refresh();
    } catch {
      setDetail(null);
      E("收藏状态没有保存，请稍后重试。");
    } finally { Saving(false); }
  }
  async function restoreDeleted(item: Card) {
    Saving(true);
    try {
      const count = await mergeCards([item]);
      if (!count) return E("已有同编号画作，为保护新作没有覆盖。");
      setDeleted(null);
      setVolumes([]);
      F("");
      Q("");
      setKind("全部");
      setMoodFilter("");
      await refresh();
      setArchiveNotice("已恢复最近删除的画作。");
    } catch {
      E("恢复失败，请检查存储空间后重试。");
    } finally { Saving(false); }
  }
  async function forkDrawing(item: Card) {
    if (!discard() || busy) return;
    U(true);
    try {
      const image = await loadCanvasData(item.last);
      start(3);
      setSingle(true);
      ctx().drawImage(image, 0, 0);
      savePoint();
      A(false);
      M("正在画副本，原作已保留。");
      window.scrollTo(0, 0);
    } catch {
      E("无法打开副本，原作已保留。");
      setDetail(null);
    } finally { U(false); }
  }
  function resumeCard(c: Card) {
    if (!discard()) return;
    clearDraft();
    setFocused(false);
    setReading(false);
    setShareContext(false);
    setReopening(true);
    K({ ...c });
    setSingle(!!c.single);
    H(c.title);
    D(c.desc);
    T(c.task ?? 3);
    P(2);
    M("");
    A(false);
    window.scrollTo(0, 0);
  }
  function discard() {
    return step === 2
      ? saved || confirm("这幅画还没保存，确定离开吗？")
      : (!idx && !step) || confirm("离开后会清空正在画的内容，继续吗？");
  }
  useEffect(() => {
    if (step === 2 ? saved : !idx && !step) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step, saved, idx]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: undo reads mutable canvas history refs and the effect refreshes on pointer state
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "Escape" && !album && !inspire) setFocused(false);
      if (album || inspire || showDraft || drawing.current !== null || e.altKey || e.isComposing || step >= 2 || busy || !(e.ctrlKey || e.metaKey)) return;
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        undo(e.shiftKey ? idx + 1 : idx - 1);
      } else if (key === "y") {
        e.preventDefault();
        undo(idx + 1);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [album, inspire, showDraft, busy, idx, step]);
  return (
    <>
      <header hidden={focused && step < 2}>
        <div className="brand-lockup">
          <strong>
            <svg aria-hidden="true" viewBox="0 0 44 44" width="42" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="3">
              <path d="M7 32C-5 16 18 0 31 7s10 27-4 31S2 24 13 14q10-9 17 1" />
              <path d="M16 24q7 8 13-1m-11-5v1m8-2v1" />
            </svg>
            <span><b>{locale === "en" ? "Tu Ge Le" : "涂个乐"}</b><small>{uiCopy.appTagline}</small></span>
          </strong>
        </div>
        <div className="header-actions">
          <button type="button" className="membership-entry" onClick={() => { setAccountOpen(false); setSubscriptionOpen(true); }} aria-label={uiCopy.membership}>
            <span className="membership-entry-mark" aria-hidden="true"><Sparkles /></span>
            <span className="membership-entry-copy">
              <small>{balancePending ? uiCopy.membership : trialEnded ? (locale === "en" ? "Trial ended" : "体验已结束") : entitlement ? (locale === 'en' ? planById(entitlement.planId).nameEn : planById(entitlement.planId).name) : (locale === 'en' ? 'Free reading' : '免费体验')}</small>
              <strong className="tabular-nums">{balancePending ? "—" : availableReadings}<em hidden={balancePending}>{entitlement && entitlement.planId !== 'free' ? (locale === 'en' ? ' left' : ' 次') : ` / ${TRIAL_CREDITS}`}</em></strong>
            </span>
            <span className="membership-entry-meter" aria-hidden="true"><span style={{ width: `${balancePending ? 0 : Math.min(100, (availableReadings / Math.max(1, issuedReadings)) * 100)}%` }} /></span>
            <span className="membership-entry-action">{locale === 'en' ? 'Plans' : '方案'}<ArrowRight aria-hidden="true" /></span>
          </button>
          <div className="language-switcher-shell" ref={languages}>
            <button type="button" className="language-trigger" ref={languageTrigger} onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setLanguageOpen(true); }
            }} aria-label={locale === "en" ? "Language · English" : "切换语言 · 中文"} aria-haspopup="menu" aria-expanded={languageOpen} onClick={() => setLanguageOpen(value => !value)}>
              <Globe2 aria-hidden="true" /><span>{locale === 'en' ? 'English' : '中文'}</span><ChevronDown aria-hidden="true" />
            </button>
            {languageOpen && <div className="language-menu" role="menu" aria-label={locale === 'en' ? 'Language' : '语言'} onKeyDown={event => {
              if (event.key === 'Escape') { event.stopPropagation(); closeLanguages(); return; }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
              const index = buttons.findIndex(button => button === event.target);
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
              buttons[next]?.focus();
            }}>
              <button type="button" role="menuitemradio" aria-checked={locale === 'zh'} className={locale === 'zh' ? 'is-active' : ''} onClick={() => { setLocale('zh'); closeLanguages(); }}><span>中文</span><small>简体中文</small><Check aria-hidden="true" /></button>
              <button type="button" role="menuitemradio" aria-checked={locale === 'en'} className={locale === 'en' ? 'is-active' : ''} onClick={() => { setLocale('en'); closeLanguages(); }}><span>English</span><small>EN</small><Check aria-hidden="true" /></button>
            </div>}
          </div>
          <AccountButton locale={locale} signedIn={accountUser} onClick={() => { setSubscriptionOpen(false); setAccountOpen(true); }} />
        </div>
        <button type="button"
          className="book" aria-label={uiCopy.album}
          onClick={() => {
            Q("");
            F("");
            setArchiveNotice("");
            void refresh();
            setKind("全部");
            setMoodFilter("");
            setDetail(null);
            A(true);
          }}
        >
          <BookOpen /><span>{uiCopy.album} {book.length || ""}</span>
        </button>
        <button type="button" aria-label={uiCopy.preferences} onClick={() => setPreferencesOpen(true)}><Settings2 /><span>{uiCopy.preferences}</span></button>
      </header>
      {offline && <div className="offline-note" role="status">{locale === "en" ? "Offline mode · drawings and your sketchbook stay on this device" : "离线模式 · 画作和画册仍保存在本机"}</div>}<main className={focused && step < 2 ? "focused" : step === 2 && reading ? "reading" : step === 0 ? "first-journey" : ""}>
        <section>
          <small>
            <b />{" "}
            {step === 0
              ? (locale === "en" ? "Draw this moment" : "画下此刻")
              : step === 1
                ? (locale === "en" ? "Add what you hope for" : "添上期待")
                : single
                  ? (locale === "en" ? "Finish / One drawing today" : "完成  /  今天的画")
                  : (locale === "en" ? "Finish / Two drawings today" : "完成  /  今天的两格画")}
          </small>
          {step === 2 && reading ? (
            <h1 className="readerTitle">
              {reopening ? (locale === "en" ? "This drawing again, " : "又见到这幅画，") : (locale === "en" ? "This drawing, " : "这幅画，")}<em>{reopening ? (locale === "en" ? "tell me more." : "听你说。") : (locale === "en" ? "let us read it together." : "一起读。")}</em>
            </h1>
          ) : (
            <h1>
              {
                [
                  canRead ? (locale === "en" ? "Draw a line, " : "画一笔，") : (locale === "en" ? "What does today feel like, " : "今天的心情，"),
                  locale === "en" ? "Add one more line, " : "再添一笔，",
                  single ? (locale === "en" ? "one drawing, " : "一幅画，") : (locale === "en" ? "two drawings, " : "两幅画，"),
                ][step]
              }
              <br />
              <em>
                {
                  [
                    canRead ? (locale === "en" ? "hear yourself." : "听见自己。") : (locale === "en" ? "look like?" : "长什么样？"),
                    locale === "en" ? "What could it become?" : "想变成什么？",
                    single ? (locale === "en" ? "keep today." : "留住今天。") : (locale === "en" ? "one small change." : "一个小变化。"),
                  ][step]
                }
              </em>
            </h1>
          )}
          {step === 2 && reading ? null : !step ? (
            <p>
              {canRead ? (locale === "en" ? "Draw, then tap “See my drawing”. Tell the AI what your marks mean to you." : "随手画几笔，点「看看我的画」。本机 AI 会先说它看到了什么，再听你讲这一笔的故事。") : (locale === "en" ? "You do not need to know how to draw. Leave a few marks and one note for today." : "不用会画。随手涂几笔，给今天留一句手记。")}
              {canRead && <span className="journey-reassure">{locale === "en" ? "No account needed · drawings and stories stay here" : "不用注册 · 画和故事留在本机"}</span>}
            </p>
          ) : (
            <>
              <p>
                {step === 2 && !single ? (locale === "en" ? "Before · " : "起初 · ") : ""}
                {desc}
              </p>
              {step === 1 && (
                <>
                  <p>
                    {guess && !localPage()
                      ? (locale === "en" ? `The on-device AI guessed “${guess}”. What would you call it?` : "本地 AI 猜这像「" + guess + "」。你会怎么叫它？")
                      : (locale === "en" ? "If you gave this drawing a name, what would it be?" : "如果给这幅画起个名字，你会叫它什么？")}
                  </p>
                  <input
                    className="title" autoComplete="off"
                    aria-label={locale === "en" ? "Drawing title" : "作品标题"}
                    placeholder={locale === "en" ? "Write your version (optional)" : "写下你的版本（选填）"}
                    maxLength={22}
                    value={title}
                    onChange={(e) => H(e.target.value)}
                  />
                </>
              )}
            </>
          )}
          {step === 2 && card ? (
            reading ? (
                <Letter
                  key={card.id}
                  card={card}
                  book={book}
                  edit={(value) => K((old) => old ? { ...old, letter: value } : old)}
                  editCorrections={(values) => K((old) => old ? { ...old, aiCorrections: values } : old)}
                  editMeanings={(values) => K((old) => old ? { ...old, personalMeanings: values } : old)}
                  autoRead
                  locale={locale}
                  onRequestAccount={accountUser ? undefined : () => setAccountOpen(true)}
                  savedToBook={saved}
                  readingOwner={accountUser?.id ?? "guest"}
                  onConsume={consumeReadingCredit}
                  onRelease={releaseReadingCredit}
                  shareContext={shareContext}
                  onLeave={() => setReading(false)}
                />
              ) : (
                <>
                  <Reflection card={card} edit={K} locale={locale} />
                  {canRead && <div className="invite">
                    <strong>{locale === "en" ? "Let AI look first, then hear your story" : "让 AI 先看画面，再听你说的事"}</strong>
                    <p>{locale === "en" ? "You will see checkable visual details first, then a short letter grounded in your own words and feelings. Correct anything I get wrong." : "你会先看到可核对的画面细节，再收到一封回应你原话和情绪的短回信。哪里看错了，可以直接纠正。"}</p>
                    <ul className="invite-promises" aria-label={locale === "en" ? "What AI reading does" : "AI 读画会做什么"}>
                      <li>{locale === "en" ? "See the drawing" : "看见画面"}</li><li>{locale === "en" ? "Keep your words" : "记住原话"}</li><li>{locale === "en" ? "Do not decide for you" : "不替你猜"}</li>
                    </ul>
                    <label><input type="checkbox" checked={shareContext} onChange={e => setShareContext(e.target.checked)} /> {locale === "en" ? "Include title, feeling and wish" : "同时附上标题、心情和愿望"}</label>
                    <p className="reading-cost">{locale === "en" ? "1 credit covers the first look and your first message in this conversation. Each new follow-up costs 1 more." : "1 次包含初读画面和本次对话的第一条补充。之后每次新提问用 1 次。"}</p>
                    <button type="button" onClick={() => { setReading(true); window.scrollTo(0, 0); }}>{locale === "en" ? "Start the first reading" : "开始第一次读画"} <ArrowRight /></button>
                  </div>}
                </>
              )
          ) : step === 1 ? (
            <div className="wishes">
              <strong>{locale === "en" ? "I’d like to give myself…" : "我想给自己…"}</strong>
              <div>
                {displayWishes.map(([label], i) => (
                  <button type="button"
                    key={label}
                    aria-pressed={wish === i}
                    onClick={() => W(i === wish ? -1 : i)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="first-value-card">
                <FirstJourney canRead={canRead} locale={locale} stage={resolveOnboardingStage({ hasDrawn: idx > 0 || step > 0, hasReading: reading, signedIn: Boolean(accountUser) })} onStart={() => {
                  const canvas = document.getElementById("drawing-canvas");
                  canvas?.focus({ preventScroll: true });
                  canvas?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
                }} />
              </div>
              <button type="button" className="inspiration" onClick={() => Inspire(true)}>
                {locale === "en" ? "Pick a drawing prompt" : "没灵感？挑一张起笔卡"} <ArrowRight />
              </button>
            </>
          )}
        </section>
        <article>
          {step < 2 && <div className="workbar">
            {step === 0 ? <div className="format-choice">
              <button type="button" disabled={busy} aria-pressed={single} onClick={() => setSingle(true)}>{locale === "en" ? "One drawing" : "画一幅"}</button>
              <button type="button" disabled={busy} aria-pressed={!single} onClick={() => setSingle(false)}>{locale === "en" ? "Before & after" : "前后两幅"}</button>
            </div> : <span>{locale === "en" ? "Second drawing · add to the original" : "第二幅 · 在原画上添笔"}</span>}
            <button type="button" aria-pressed={focused} onClick={() => {
              setFocused(!focused);
              window.scrollTo(0, 0);
            }}>{focused ? <Minimize2 /> : <Maximize2 />}{focused ? (locale === "en" ? "Exit focus" : "退出专注") : (locale === "en" ? "Focus" : "专注绘画")}</button>
            <button type="button" aria-label={locale === "en" ? "View keyboard shortcuts" : "查看键盘快捷键"} aria-keyshortcuts="?" onClick={() => setShortcuts(true)}>{locale === "en" ? "Shortcuts" : "快捷键"}</button>
          </div>}
          {step < 2 && (
            <div className="task">
              <strong>
                {step
                  ? responses[task]?.[wish] ||
                    displayWishes[wish]?.[1] ||
                    (locale === "en" ? "Draw the thing you want most right now" : "画上你此刻最想要的东西")
                  : displayTasks[task]}
              </strong>
              {!step ? (
                <div className="paper-choice">
                {task !== 3 && <button type="button" disabled={busy} onClick={() => { if (discard()) start(3); }}>{locale === "en" ? "Blank paper" : "空白纸"}</button>}
                <button type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!idx || confirm(locale === "en" ? "Changing the prompt clears this drawing. Continue?" : "换题会清空当前画布，继续吗？"))
                      start((task + 1) % tasks.length);
                  }}
                >
                  <RefreshCw />
                  {locale === "en" ? "New prompt" : "换一题"}
                </button></div>
              ) : (
                <button type="button"
                  onClick={() => {
                    if (idx && !confirm(locale === "en" ? "Going back removes your changes to the second drawing. Continue?" : "返回后将撤掉第二幅的修改，继续吗？"))
                      return;
                    history.current = originalHistory.current;
                    L(history.current.length);
                    undo(history.current.length - 1);
                    P(0);
                    M("");
                  }}
                >
                  {locale === "en" ? "Back to the first drawing" : "回到起初"}
                </button>
              )}
            </div>
          )}
          {step === 0 && canRead && <div className="canvas-nudge">{idx ? (locale === "en" ? "Add a few more marks, or finish now." : "可以继续添几笔，也可以现在完成。") : (locale === "en" ? "Start anywhere. A dot, a line, or something you remember from today." : "第一笔随意画。可以是一个点、一条线，或今天记住的东西。")}</div>}
          {draft && showDraft && step < 2 && (
            <dialog aria-label="恢复草稿" ref={(el) => { if (el && !el.open) el.showModal(); }} onCancel={(e) => e.preventDefault()}>
            <img className="draft-preview" alt={draft.step ? "第二幅草稿预览" : draft.single ? "单幅草稿预览" : "第一幅草稿预览"} src={draft.canvas} />
            <div className="draft-recovery">
              <div>
                <strong>{draft.review ? "恢复画作和未保存的手记？" : "发现一幅未完成的画"}</strong>
                <span>{draft.step ? "第二幅" : draft.single ? "单幅" : "第一幅"} · 上次自动保存在本机 · {new Date(draft.savedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              <div>
                <button type="button" disabled={busy} onClick={() => void restoreDraft(draft)}>{busy ? "正在恢复…" : "恢复"}</button>
                <button type="button" disabled={busy} onClick={() => { if (confirm("放弃后将删除这份草稿，继续吗？")) clearDraft(); }}>放弃</button>
              </div>
            </div>
            </dialog>
          )}
          <div hidden={step === 2} className="page">
            <canvas
              ref={ref}
              id="drawing-canvas"
              tabIndex={0}
              width={width}
              height={height}
              aria-label={locale === "en" ? "Drawing canvas" : "画板"} aria-describedby="canvas-help"
              onDragOver={(e) => { e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); const dropped = e.dataTransfer.files[0]; if (dropped) void upload(dropped); }}
              onPointerDown={(e) => {
                if (busy || drawing.current !== null || e.button !== 0) return;
                M("");
                drawing.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = ctx(),
                  [x, y] = point(e);
                origin.current = [x, y];
                p.strokeStyle = col === colors.length ? custom : colors[col] || "white";
                p.lineWidth = col < 0 ? rubber : size * (e.pressure > 0 ? 0.7 + e.pressure * 0.6 : 1);
                p.lineCap = "round";
                p.lineJoin = "round";
                p.beginPath();
                p.moveTo(x, y);
                p.lineTo(x + 0.1, y);
                p.stroke();
              }}
              onPointerMove={(e) => {
                if (drawing.current === e.pointerId) {
                  if (previewShape(e)) return;
                  const p = ctx();
                  p.lineTo(...point(e));
                  p.stroke();
                  p.beginPath();
                  p.moveTo(...point(e));
                }
              }}
              onPointerUp={finish}
              onPointerCancel={finish}
              onLostPointerCapture={finish}
            />
          </div>
          {step < 2 ? (
            <>
              <div className="tools">
                <div>
                  {colors.map((color, i) => (
                    <button type="button"
                      key={color}
                      aria-label={locale === "en" ? namesEn[i] : names[i]}
                      aria-pressed={i === col}
                      style={{ "--pigment": color } as React.CSSProperties}
                      className="swatch"
                      onClick={() => C(i)}
                    >
                      {i === col && <Check />}
                    </button>
                  ))}
                </div>
                <div>
                  <button type="button" aria-label={locale === "en" ? "Shape tools" : "形状工具"} title={locale === "en" ? "Shape tools" : "形状工具"} aria-expanded={shapesOpen}
                    aria-pressed={shape !== "手绘" && col >= 0}
                    onClick={() => { showShapes(!shapesOpen); Tools(false); }}><Shapes /></button>
                  <input type="color" className={col === colors.length ? "custom-ink chosen" : "custom-ink"}
                    aria-label={locale === "en" ? "Custom color" : "自定义颜色"} title={locale === "en" ? "Custom color" : "自定义颜色"} value={custom}
                    onClick={() => C(colors.length)}
                    onChange={event => { setCustom(event.target.value); C(colors.length); }} />
                  <button type="button"
                    aria-pressed={showTools}
                    aria-label={col < 0 ? (locale === "en" ? "Choose eraser size" : "选择橡皮粗细") : (locale === "en" ? "Choose brush size" : "选择画笔粗细")}
                    title={locale === "en" ? "Brush size" : "切换笔粗"}
                    onClick={() => {
                      showShapes(false);
                      Tools(!showTools);
                    }}
                  >
                    <span style={{ width: col < 0 ? rubber * .4 : size * .7, height: col < 0 ? rubber * .4 : size * .7 }} />
                  </button>
                  <button type="button"
                    aria-label={locale === "en" ? "Eraser" : "橡皮擦"}
                    title={locale === "en" ? "Eraser" : "橡皮擦"}
                    aria-pressed={col === -1}
                    onClick={() => {
                      if (col >= 0) lastColor.current = col;
                      C(col === -1 ? lastColor.current : -1);
                      Tools(false);
                    }}
                  >
                    <Eraser />
                  </button>
                  <button type="button"
                    aria-label={locale === "en" ? "Undo last mark" : "撤销上一笔"}
                    aria-keyshortcuts="Control+Z Meta+Z" title={locale === "en" ? "Undo (Ctrl / ⌘ Z)" : "撤销 (Ctrl / ⌘ Z)"}
                    disabled={!idx}
                    onClick={() => undo(idx - 1)}
                  >
                    <Undo2 />
                  </button>
                  <button type="button"
                    aria-label={locale === "en" ? "Redo next mark" : "恢复下一笔"}
                    title={locale === "en" ? "Redo" : "恢复"}
                    disabled={idx === len - 1}
                    onClick={() => undo(idx + 1)}
                  >
                    <Redo2 />
                  </button>
                </div>
              </div>
              {shapesOpen && <div className="nibs">
                {(locale === "en" ? [["Freehand", "手绘"], ["Line", "直线"], ["Rectangle", "方框"], ["Oval", "椭圆"]] : [["手绘", "手绘"], ["直线", "直线"], ["方框", "方框"], ["椭圆", "椭圆"]]).map(([label, value]) => <button type="button" key={value} aria-pressed={value === shape}
                  onClick={() => { setShape(value); if (col < 0) C(lastColor.current); showShapes(false); }}>{label}</button>)}
                <button type="button" disabled={!idx} onClick={() => mirror(true)}>{locale === "en" ? "Flip left / right" : "左右翻转"}</button>
                <button type="button" disabled={!idx} onClick={() => mirror(false)}>{locale === "en" ? "Flip up / down" : "上下翻转"}</button>
              </div>}
              {showTools && (
                <div className="nibs">
                  {(col < 0 ? [12, 24, 46, 72] : [6, 12, 24, 42]).map((v, i) => (
                    <button type="button"
                      key={v}
                      aria-pressed={(col < 0 ? rubber : size) === v}
                      onClick={() => {
                        if (col < 0) setRubber(v);
                        else S(v);
                        Tools(false);
                      }}
                    >
                      <i style={{ width: v / 2, height: v / 2 }} />
                      {(locale === "en" ? ["Fine", "Medium", "Thick", "Extra thick"] : ["细", "中", "粗", "特粗"])[i]}
                    </button>
                  ))}
                  <button type="button"
                    onClick={() => {
                      undo(0);
                      Tools(false);
                    }}
                  >
                    {locale === "en" ? "Clear marks" : "清空笔迹"}
                  </button>
                </div>
              )}
              <p id="canvas-help" className="canvas-finish-hint">{shape !== "手绘" && col >= 0 && <span>{shape} · {locale === "en" ? "drag to draw, then choose shape tools to return to freehand." : "拖动画出，点形状工具切回手绘。 "}</span>}{!canRead ? "" : step ? (locale === "en" ? "Compare the two drawings when you finish, then decide whether AI should read them." : "完成后可对照两幅画，再决定是否让 AI 读画。") : single ? (locale === "en" ? "When you finish, write a note or invite on-device AI to read the drawing." : "完成后可写手记，或邀请本机 AI 读画。") : (locale === "en" ? "Finish the first drawing, then add one more mark to see what changes." : "完成第一幅后，再添一笔看看变化。")}{(idx > 0 || step === 1) && <span className="draft-saved"> {lastSaved < 0 ? (locale === "en" ? "Draft could not be saved. Check device storage." : "草稿未能保存，请检查本机空间") : lastSaved ? (locale === "en" ? "✓ Saved on this device" : "✓ 已保存在本机") : (locale === "en" ? "Saving draft…" : "正在保存草稿…")}</span>}</p>
              <div className="actions">
                {!step ? (
                  <button type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!idx || confirm("导入会替换当前画布，继续吗？"))
                        file.current?.click();
                    }}
                  >
                    <ImagePlus />
                    {locale === "en" ? "Import image" : "导入图片"}
                  </button>
                ) : (
                  <button type="button" onClick={() => undo(0)}>{locale === "en" ? "Remove new marks" : "撤掉新增笔画"}</button>
                )}
                <input
                  hidden
                  ref={file}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                    e.target.value = "";
                  }}
                />
                <button type="button" disabled={busy} className="primary" onClick={next}>
                  {busy ? (locale === "en" ? "Reading the drawing…" : "正在看画…") : step ? (locale === "en" ? "Compare the change" : "看前后变化") : single ? (locale === "en" ? "See my drawing" : "看看我的画") : (locale === "en" ? "Next, add one more mark" : "下一步，添一笔")}
                  <ArrowRight />
                </button>
              </div>
            </>
          ) : (
            card && (
              <>
                <div className="task">
                  <input
                    className="card-title" autoComplete="off"
                    aria-label={locale === "en" ? "Edit title" : "编辑标题"}
                    maxLength={22}
                    value={card.title}
                    placeholder={locale === "en" ? "Name this drawing" : "给作品起个名字"}
                    onChange={(e) => {
                      H(e.target.value);
                      K({ ...card, title: e.target.value });
                    }}
                  />
                  <small className="field-count" aria-live="polite">{title.length} / 22</small>
                  {!reopening && <button type="button"
                    onClick={() => {
                      setReading(false);
                      P(single ? 0 : 1);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <PenLine />
                    {locale === "en" ? "Keep editing" : "继续改"}
                  </button>}
                </div>
                {card.single ? (
                  <img width="100%" src={card.last} alt={locale === "en" ? "Today’s drawing" : "今天的画"} />
                ) : (
                  <Compare card={card} />
                )}
                {reading ? (
                  <>
                    <div className="artline">
                      {card.single ? card.desc : (locale === "en" ? "Drag the slider to see what changed." : "拖动滑块，看看前后变化。")}
                    </div>
                    <Reflection card={card} edit={K} locale={locale} />
                  </>
                ) : (
                  <p>{card.change}</p>
                )}
                {exportsFor(card)}
                {!saved && !reopening && <small className="draft-saved" role="status">{lastSaved < 0 ? (locale === "en" ? "Draft could not be saved. Save it to your sketchbook soon." : "暂存失败，请及时存入画册") : lastSaved ? (locale === "en" ? "Drawing and note saved on this device · kept for 7 days" : "画作和手记已暂存本机 · 保留 7 天") : (locale === "en" ? "Saving drawing and note…" : "正在暂存画作和手记…")}</small>}
                <div className="actions">
                  <button type="button"
                    onClick={() => {
                      if (discard()) start((task + 1) % tasks.length);
                    }}
                  >
                    {locale === "en" ? "Draw another" : "再画一张"}
                  </button>
                  <button type="button" aria-label={locale === "en" ? "Export postcard" : "导出明信片"} onClick={() => download(card)}>
                    <Download />
                    {locale === "en" ? "Export" : "导出"}
                  </button>
                  <button type="button"
                    className="primary"
                    disabled={saved || saving || !card.title.trim()}
                    onClick={() => persist(card)}
                  >
                    {saved ? (locale === "en" ? "Saved to sketchbook" : "已存入画册") : prior ? (locale === "en" ? "Update sketchbook" : "更新画册") : (locale === "en" ? "Save to sketchbook" : "存入画册")}
                  </button>
                </div>
              </>
            )
          )}
          <output>{msg}</output>
        </article>
      </main>
      <footer hidden={focused && step < 2}>
        <LockKeyhole />
        {locale === "en" ? `Tu Ge Le ${starter.version} · ${latestQualityNote(locale).title} · On-device processing · For self-exploration, not diagnosis` : `涂个乐 ${starter.version} · ${latestQualityNote(locale).title} · 本机处理 · 仅供自我探索，不作心理诊断`} {" "}
        <a
          href={
            typeof location !== "undefined" && location.protocol === "file:"
              ? "./使用说明.html"
              : "/privacy"
          }
          target="_blank"
          rel="noreferrer"
        >
          {locale === "en" ? "About" : "说明"}
        </a>
      </footer>
      {inspire && (
        <dialog
          aria-label="挑一张起笔卡" className="pick"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={() => Inspire(false)}
        >
          <div className="task">
            <strong>挑一张起笔卡</strong>
            <button type="button" aria-label="关闭起笔卡" onClick={() => Inspire(false)}>
              <X />
            </button>
          </div>
          <div className="seeds">
            {tasks.map((t, i) => (
              <button type="button"
                key={t}
                aria-pressed={i === task}
                onClick={() => {
                  if (i !== task) {
                    if (!discard()) return;
                    start(i);
                  }
                  Inspire(false);
                }}
              >
                <svg aria-hidden="true" viewBox="0 0 1080 720">
                  <path
                    d={paths[i]}
                    fill="none"
                    stroke={colors[1]}
                    strokeWidth="21"
                    strokeLinecap="round"
                  />
                  {i === 3 && (
                    <text
                      x="540"
                      y="420"
                      textAnchor="middle"
                      fill="#51816f"
                      fontSize="180"
                    >
                      ＋
                    </text>
                  )}
                </svg>
                {t}
              </button>
            ))}
          </div>
        </dialog>
      )}
      {shortcuts && (
        <dialog className="shortcuts" aria-label={locale === "en" ? "Keyboard shortcuts" : "键盘快捷键"} ref={d => { if (d && !d.open) d.showModal(); }} onCancel={() => setShortcuts(false)}>
          <div className="task"><strong>{locale === "en" ? "Keyboard shortcuts" : "键盘快捷键"}</strong><button type="button" aria-label={locale === "en" ? "Close shortcuts" : "关闭快捷键"} onClick={() => setShortcuts(false)}><X /></button></div>
          <dl><dt>Ctrl / ⌘ + Z</dt><dd>{locale === "en" ? "Undo the last mark" : "撤销上一笔"}</dd><dt>Ctrl / ⌘ + Shift + Z</dt><dd>{locale === "en" ? "Redo the next mark" : "恢复下一笔"}</dd><dt>Esc</dt><dd>{locale === "en" ? "Exit focus or close the current prompt" : "退出专注绘画或关闭当前提示"}</dd></dl>
          <p className="muted">{locale === "en" ? "Shortcuts stay inactive while you type a title, note or search." : "输入标题、手记或搜索时，快捷键不会改动画面。"}</p>
        </dialog>
      )}
      {preferencesOpen && (
        <dialog className="preferences" aria-label={locale === "en" ? "Display preferences" : "显示偏好"} ref={d => { if (d && !d.open) d.showModal(); }} onCancel={() => setPreferencesOpen(false)}>
          <div className="task"><strong>{locale === "en" ? "Display preferences" : "显示偏好"}</strong><button type="button" aria-label={locale === "en" ? "Close display preferences" : "关闭显示偏好"} onClick={() => setPreferencesOpen(false)}><X /></button></div>
          <label><input type="checkbox" checked={highContrast} onChange={e => setHighContrast(e.target.checked)} /> {locale === "en" ? "High-contrast focus" : "高对比度焦点"}</label>
          <label><input type="checkbox" checked={darkPaper} onChange={e => setDarkPaper(e.target.checked)} /> {locale === "en" ? "Dark paper" : "深色纸张"}</label>
          <label><input type="checkbox" checked={reduceMotion} onChange={e => setReduceMotion(e.target.checked)} /> {locale === "en" ? "Reduce motion" : "减少动态效果"}</label>
          <button type="button" onClick={() => void requestPersistentStorage()}>{storagePersisted ? (locale === "en" ? "Sketchbook protection requested" : "本机画册已请求保护") : (locale === "en" ? "Protect this sketchbook" : "请求保护本机画册")}</button>
          <p className="muted">{locale === "en" ? "Preferences stay in this browser and are not included in sketchbook backups." : "偏好只保存在当前浏览器，不会进入画册备份。"}</p>
        </dialog>
      )}
      <AccountDialog locale={locale} open={accountOpen} onClose={() => setAccountOpen(false)} onOpenMembership={() => { setAccountOpen(false); setSubscriptionOpen(true); }} onSignedIn={user => {
        setAccountUser(user);
        if (!user) { setMigrationOpen(false); setMigrationCards([]); setReading(false); }
        else if (readPendingCheckout()) {
          setAccountOpen(false);
          window.setTimeout(() => setSubscriptionOpen(true), 120);
        }
      }} />
      <SubscriptionDialog locale={locale} open={subscriptionOpen} accountUser={accountUser} onClose={() => setSubscriptionOpen(false)} onRequestAccount={() => { setSubscriptionOpen(false); setAccountOpen(true); }} onEntitlementChange={setEntitlement} />
      {migrationOpen && (
        <dialog className="account-dialog" open aria-label={uiCopy.cloudSavePrompt}>
          <div className="account-dialog-card migration-dialog">
            <div className="account-icon"><BookOpen aria-hidden="true" /></div>
            <h2>{uiCopy.cloudSavePrompt}</h2>
            <p className="account-hint">{uiCopy.cloudSaveDescription}</p>
            <p className="account-value">{migrationCards.length} {locale === 'en' ? 'works are waiting' : '幅作品等待保存'}</p>
            {migrationNotice && <p className="account-notice" role="status">{migrationNotice}</p>}
            <div className="account-actions">
              <button type="button" className="account-primary" disabled={migrationBusy} onClick={() => void migrateToAccount()}>{migrationBusy ? uiCopy.savingToAccount : uiCopy.saveToAccount}</button>
              <button type="button" className="account-secondary" disabled={migrationBusy} onClick={() => setMigrationOpen(false)}>{uiCopy.skipForNow}</button>
            </div>
            <small className="account-privacy">{uiCopy.accountPrivacy}</small>
          </div>
        </dialog>
      )}
      {album && (
        <dialog className="album" aria-label={locale === "en" ? "My sketchbook" : "我的画册"}
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={event => { if (archiveBusy || saving) event.preventDefault(); else A(false); }}

        >
          <div className="task">
            <strong>{locale === "en" ? "My sketchbook" : "我的画册"} · {book.length}</strong>
            <button type="button" aria-label={locale === "en" ? "Close" : "关闭"} disabled={archiveBusy || saving} onClick={() => A(false)}>
              <X />
            </button>
          </div>
          <details className="backup"><summary>{locale === "en" ? "Backup and restore" : "备份与恢复"}</summary>
          <p role="note">{locale === "en" ? "Backups include private notes, letters and drawings. Existing IDs are skipped during import." : "备份含私密手记、回信和画作。导入时跳过同编号作品。"}</p>
          {storageEstimate && <small role="status">本机存储约 {Math.round(storageEstimate.usage / 1024 / 1024)} MB / {Math.round(storageEstimate.quota / 1024 / 1024)} MB 已使用</small>}
          <fieldset className="protection" disabled={archiveBusy}>
            <label><input type="checkbox" checked={protect} onChange={e => {
              resetSecret(); setProtect(e.target.checked); setVolumes([]); E(""); setArchiveNotice("");
            }} /> 使用密码保护备份</label>
            {protect ? <>
              <input type="password" aria-label={locale === "en" ? "Backup password" : "备份密码"} autoComplete="off" placeholder={locale === "en" ? "Backup password (at least 10 characters)" : "备份密码（至少 10 个字符）"} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
              <input type="password" aria-label={locale === "en" ? "Confirm backup password" : "确认备份密码"} autoComplete="off" placeholder={locale === "en" ? "Repeat password (export only)" : "再次输入密码（仅导出时）"} maxLength={256} value={repeat} onChange={e => setRepeat(e.target.value)} />
              <p>导出为加密 .tgle 文件。导入时只填第一栏，再选择文件。忘记密码无法找回。本机画册和草稿仍由浏览器保存。</p>
            </> : <p>当前导出为未加密 JSON，请妥善保管。</p>}
          </fieldset>
          <div className="archive-actions">
            <button type="button" onClick={() => exportBook()} disabled={!book.length || archiveBusy}>{locale === "en" ? "Export sketchbook backup" : "导出画册备份"}</button>
            {visible.length > 0 && visible.length < book.length && <button type="button" disabled={archiveBusy} onClick={() => exportBook(visible)}>仅备份筛选的 {visible.length} 幅</button>}
            <button type="button" disabled={archiveBusy} onClick={() => { checkOnly.current = true; archiveFile.current?.click(); }}>{locale === "en" ? "Check backup only" : "只检查备份"}</button>
            <button type="button" disabled={archiveBusy} onClick={() => { checkOnly.current = false; archiveFile.current?.click(); }}>{archiveBusy ? "正在处理…" : "导入画册备份"}</button>
            <input
              hidden
              ref={archiveFile}
              type="file"
              accept="application/json,.json,.tgle" aria-label={locale === "en" ? "Choose sketchbook backup" : "选择画册备份文件"}
              onChange={(event) => {
                const selectedFile = event.target.files?.[0];
                event.target.value = "";
                if (selectedFile) void importBook(selectedFile);
              }}
            />
          </div>
          {!!volumes.length && <div className="archive-actions">
            <p role="status">{volumeLabel} · 已发起 {requested.size} / {volumes.length} 份下载，请在下载目录确认文件齐全。</p>
            {volumes.map((part, index) => {
              const label = `第 ${index + 1} 份 / 共 ${volumes.length} 份`;
              return <button type="button" key={label} onClick={() => {
                downloadBlob(part, `涂个乐-${volumeLabel}-${day(Date.now())}-${index + 1}-of-${volumes.length}.${extension(part)}`);
                setRequested(previous => new Set(previous).add(index));
              }}>{label}{requested.has(index) && " · 已发起"}</button>;
            })}
          </div>}
          </details>
          {!!book.length && (
            <div className="archive-summary" role="status">
              <strong>{book.length}</strong> 张作品 <span>已筛选 {visible.length} 张</span>
              <span>今天 {todayCount} 张</span>
              <span>近 7 天 {recentCount} 张</span>
            </div>
          )}
          {deleted && <div className="recover-bar" role="status">
            <span>{locale === "en" ? `Deleted “${deleted.title}”` : `已删除《${deleted.title}》`}</span>
            <button type="button" disabled={saving || archiveBusy} onClick={() => void restoreDeleted(deleted)}>{locale === "en" ? "Undo delete" : "撤销删除"}</button>
          </div>}
          {archiveError && <output>{archiveError}</output>}
          {archiveNotice && <p className="archive-notice" role="status">{archiveNotice}</p>}
          {!!book.length && (
            <>
              <Week book={book} filter={filter} onFilter={F} locale={locale} />
              <div className="find">
                <input
                  type="search"
                  aria-label={locale === "en" ? "Search sketchbook" : "搜索画册"}
                  placeholder={locale === "en" ? "Search titles, feelings, notes or letters" : "搜标题、心情、手记或回信"}
                  value={search}
                  onChange={(e) => Q(e.target.value)}
                />
                {search && <button type="button" onClick={() => Q("")}>清空</button>}
                {filter && <button type="button" onClick={() => F("")}>{locale === "en" ? "All dates" : "全部日期"}</button>}
              </div>
              <div className="by-date">
                <input type="date" aria-label={locale === "en" ? "Find by date" : "按日期查找"} value={filter} onChange={e => F(e.target.value)} />
                <select aria-label="按主色查找" value={paletteFilter} onChange={e => setPaletteFilter(e.target.value)}><option value="">全部主色</option>{paletteNames.map(name => <option key={name} value={name}>{name}</option>)}</select>
                <select aria-label={locale === "en" ? "Find by feeling" : "按心情查找"} value={moodFilter} onChange={e => setMoodFilter(e.target.value)}>
                  <option value="">{locale === "en" ? "All feelings" : "全部心情"}</option>
                  {moods.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="gallery-filters">
                {["全部", "收藏", "单幅", "双幅", "有手记", "有回信"].map(label =>
                  <button type="button" key={label} aria-pressed={kind === label} onClick={() => setKind(label)}>{label}</button>
                )}
                <button type="button" onClick={() => setAscending(!ascending)}>{ascending ? "最早优先 ↑" : "最新优先 ↓"}</button>
                <button type="button" aria-pressed={titleOrder} onClick={() => { setTitleOrder(value => { localStorage.setItem("tugele-gallery-title-order", value ? "0" : "1"); return !value; }); }}>{titleOrder ? (locale === "en" ? "Title order ✓" : "标题排序 ✓") : (locale === "en" ? "By title" : "按标题")}</button>
                <button type="button" aria-pressed={galleryMode === "list"} onClick={() => setGalleryMode(value => { const next = value === "list" ? "cards" : "list"; localStorage.setItem("tugele-gallery-mode", next); return next; })}>{galleryMode === "list" ? "卡片视图" : "列表视图"}</button>
              </div>
              {(search || filter || moodFilter || paletteFilter || kind !== "全部") && <div className="by-date">
                <small role="status" className="search-count">{locale === "en" ? `Showing ${visible.length} / ${book.length} drawings` : `显示 ${visible.length} / ${book.length} 幅作品`}</small>
                <button type="button" onClick={() => { F(""); Q(""); setKind("全部"); setMoodFilter(""); setPaletteFilter(""); }}>{locale === "en" ? "Reset filters" : "重置筛选"}</button>
              </div>}
              {!visible.length && <div className="empty-search"><p>{locale === "en" ? "No drawings matched your search." : "没有找到对应的作品。"}</p><button type="button" onClick={() => { F(""); Q(""); setKind("全部"); setMoodFilter(""); }}>{locale === "en" ? "View all drawings" : "查看全部作品"}</button></div>}
            </>
          )}
          {!book.length && <p>{locale === "en" ? "After you finish, save the drawing to see it here again." : "画完后，点「存入画册」，就能在这里回看。"}</p>}
          <div className={galleryMode === "list" ? "gallery gallery-list" : "gallery"}>
            {visible.slice(0, pageSize).map(c => (
              <button key={c.id} aria-label={c.title + "，" + day(c.id) + "，" + (c.single ? "单幅" : "双幅")} disabled={archiveBusy || saving} type="button" onClick={() => setDetail(c.id)}>
                <img loading="lazy" decoding="async" src={c.last} alt="" />
                <strong>{c.starred && "★ "}{c.title}</strong>
                <span>{day(c.id)} · {c.single ? "单幅" : "双幅"}</span>
              </button>
            ))}
          </div>
          {pageSize < visible.length && <button className="load-more" type="button" onClick={() => showCount(pageSize + 24)}>加载更多 · 还有 {visible.length - pageSize} 幅</button>}
          {visible.filter(c => c.id === detail).map((c) => (
            <dialog className="entry" key={c.id} aria-label={c.title}
              ref={el => { if (el && !el.open) el.showModal(); }}
              onKeyDown={e => {
                if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return;
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  const next = visible[position + (e.key === "ArrowLeft" ? -1 : 1)];
                  if (next) { e.preventDefault(); setDetail(next.id); }
                }
              }}
              onCancel={e => { e.stopPropagation(); setDetail(null); }}>
              {visible.length > 1 && <nav className="browse" aria-label={locale === "en" ? "Browse drawings" : "翻看作品"}>
                <button type="button" disabled={!position} onClick={() => setDetail(visible[position - 1].id)}>← 上一幅</button>
                <span>{position + 1} / {visible.length}</span>
                <button type="button" disabled={position === visible.length - 1} onClick={() => setDetail(visible[position + 1].id)}>下一幅 →</button>
              </nav>}
              <div className="task">
                <strong>{c.title}</strong>
                <button type="button" aria-label={locale === "en" ? "Star drawing" : "收藏作品"} disabled={saving} aria-pressed={!!c.starred} onClick={() => void toggleStar(c)}>{c.starred ? (locale === "en" ? "★ Starred" : "★ 已收藏") : (locale === "en" ? "☆ Star" : "☆ 收藏")}</button>
                <button type="button" aria-label={locale === "en" ? "Back to sketchbook" : "返回画册"} onClick={() => setDetail(null)}><X /></button>
              </div>
              {!c.single && c.palette && (
                <strong className="afterLabel">添笔后的配色</strong>
              )}
              <Ink palette={c.palette} />
              {c.letter && (
                <div className="kept">
                  <strong>那天留下的回信</strong>
                  <p>{c.letter}</p>
                </div>
              )}
              {!!c.aiCorrections?.length && (
                <details className="myNames"><summary>已随画保留 {c.aiCorrections.length} 条更正</summary>{c.aiCorrections.map((n) => <p key={n}>{n}</p>)}</details>
              )}
              {!!c.personalMeanings?.length && <details className="myNames"><summary>我的绘画含义</summary>{c.personalMeanings.map(m => <p key={m.subject + m.meaning}>{m.subject} · {m.meaning}</p>)}</details>}
              {(c.mood || c.note) && (
                <p className="private">
                  {c.mood && <strong>{c.mood} · </strong>}
                  {c.note}
                </p>
              )}
              {c.single ? (
                <img width="100%" src={c.last} alt={c.title} />
              ) : (
                <Compare card={c} />
              )}
              <p>
                {c.desc}
                {!c.single && c.change}
                {c.wish && "当时想" + c.wish + "。"}
              </p>
              <div className="actions">
                {exportsFor(c)}
                {day(c.id)}
                <button type="button" onClick={() => resumeCard(c)}>编辑手记</button>
                <button type="button" disabled={busy} onClick={() => void forkDrawing(c)}>画个副本</button>
                {c.task !== undefined && (
                  <button type="button"
                    onClick={() => {
                      if (discard()) {
                        A(false);
                        start(c.task!);
                      }
                    }}
                  >
                    同题再画
                  </button>
                )}
                <button type="button" onClick={() => window.print()}>打印</button>
                <button type="button" aria-label={locale === "en" ? "Export postcard" : "导出明信片"} onClick={() => download(c)}>
                  <Download />
                  导出
                </button>
                <button type="button"
                  onClick={() => {
                    if (confirm("删除《" + c.title + "》？关闭画册前可撤销最近一次删除。"))
                      void persist(c, true);
                  }}
                >
                  <Trash2 />
                  删除
                </button>
              </div>
            </dialog>
          ))}
        </dialog>
      )}
    </>
  );
}
