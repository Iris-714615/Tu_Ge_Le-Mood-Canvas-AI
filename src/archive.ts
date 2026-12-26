export type Palette = { color: string; name: string; share: number }[];
export type PersonalMeaning = { subject: string; meaning: string };
export type Card = {
  id: number;
  single?: boolean;
  first: string;
  last: string;
  title: string;
  change: string;
  desc: string;
  wish?: string;
  action?: string;
  question?: string;
  palette?: Palette;
  mood?: string;
  note?: string;
  letter?: string;
  task?: number;
  seedChange?: string;
  aiCorrections?: string[];
  personalMeanings?: PersonalMeaning[];
};
const oldKey = "tugele-book-v1";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("tugele-art", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("cards", { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error("database blocked"));
  });
}
async function run<T>(
  mode: IDBTransactionMode,
  job: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      // This is the browser's IndexedDB transaction API, not a Cloudflare D1 call.
      const tx = db["transaction"]("cards", mode);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      const req = job(tx.objectStore("cards"));
      tx.oncomplete = () => resolve(req.result);
    });
  } finally {
    db.close();
  }
}
export async function loadBook() {
  const raw = localStorage.getItem(oldKey);
  if (raw) {
    const legacy: Card[] = JSON.parse(raw);
    if (
      !Array.isArray(legacy) ||
      legacy.some(
        (c) => !Number.isFinite(c?.id) || !c?.last?.startsWith("data:image/"),
      )
    )
      throw new Error("bad archive");
    await run("readwrite", (s) => {
      for (const c of legacy) {
        const r = s.get(c.id);
        r.onsuccess = () => {
          if (!r.result) s.add(c);
        };
      }
      return s.count();
    });
    if (localStorage.getItem(oldKey) === raw) localStorage.removeItem(oldKey);
  }
  return ((await run("readonly", (s) => s.getAll())) as Card[]).sort(
    (a, b) => b.id - a.id,
  );
}
export async function saveCard(c: Card) {
  await run("readwrite", (s) => s.put(c));
}
export async function deleteCard(id: number) {
  await run("readwrite", (s) => s.delete(id));
}
export function day(id: number) {
  return new Date(id).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Shanghai",
  });
}

