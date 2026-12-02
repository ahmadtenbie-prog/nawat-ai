import { openDB, DBSchema, IDBPDatabase } from "idb";

export interface ChatAttachment {
  id: string;
  name: string;
  kind: "image" | "pdf" | "text";
  content: string;
  pages?: number;
  lines?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "coach";
  senderRole?: "owner" | "assistant" | "ai";
  content: string;
  images?: string[];
  attachments?: ChatAttachment[];
  sources?: Array<{ url: string; title: string }>;
  resolvedModel?: string;
  reasonAr?: string;
  costUsd?: number;
  totalTokens?: number;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  model: string;
  systemPrompt?: string;
  assistantId?: string;
  assistantName?: string;
  assistantIcon?: string;
  assistantSpecialty?: string;
  createdBy?: "owner" | "assistant";
  isPrivate?: boolean;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface AgentHistoryEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  touchedFiles?: string[];
  createdAt: number;
}

export interface CodeProject {
  id: string;
  name: string;
  files: Record<string, string>;
  history: AgentHistoryEntry[];
  updatedAt: number;
}

export interface GalleryImage {
  id: string;
  url: string;
  prompt: string;
  enhancedPrompt?: string;
  model: string;
  aspectRatio: string;
  resolution: string;
  referenceCount: number;
  isDemo?: boolean;
  createdAt: number;
}

interface StudioDB extends DBSchema {
  threads: {
    key: string;
    value: ChatThread;
    indexes: { "by-updated": number };
  };
  projects: {
    key: string;
    value: CodeProject;
    indexes: { "by-updated": number };
  };
  images: {
    key: string;
    value: GalleryImage;
    indexes: { "by-created": number };
  };
}

let dbPromise: Promise<IDBPDatabase<StudioDB>> | null = null;

function getDb(): Promise<IDBPDatabase<StudioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<StudioDB>("personal-ai-studio-v1", 1, {
      upgrade(db) {
        const threadStore = db.createObjectStore("threads", { keyPath: "id" });
        threadStore.createIndex("by-updated", "updatedAt");

        const projectStore = db.createObjectStore("projects", { keyPath: "id" });
        projectStore.createIndex("by-updated", "updatedAt");

        const imageStore = db.createObjectStore("images", { keyPath: "id" });
        imageStore.createIndex("by-created", "createdAt");
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_STARTER_PROJECT: CodeProject = {
  id: "starter-project",
  name: "حاسبة التوفير والاشتراكات الذكية",
  updatedAt: 1764000000000,
  history: [
    {
      id: "welcome-agent",
      role: "assistant",
      content:
        "مرحباً بك في مساحة العمل البرمجية (وضع Claude Code / Codex)! أعددت لك أداة تفاعلية جاهزة في المعاينة الحية. اطلب مني تعديلها، أو بناء موقع جديد، أو كتابة وتشغيل كود Python في التيرمينال المعزول.",
      touchedFiles: ["index.html", "styles.css", "app.js"],
      createdAt: 1764000000000,
    },
  ],
  files: {
    "index.html": `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>حاسبة توفير الذكاء الاصطناعي</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="card">
    <span class="eyebrow">معاينة حية تفاعلية</span>
    <h1>كم توفر باستخدام API خاص بك؟</h1>
    <p class="sub">قارن تكلفة الاشتراكات الشهرية الثابتة مع الدفع حسب الاستخدام.</p>

    <div class="control">
      <label>عدد رسائل كلود والكود يومياً: <strong id="msgVal">35</strong></label>
      <input id="msgRange" type="range" min="5" max="150" value="35" />
    </div>

    <div class="control">
      <label>عدد صور Nano Banana 2.1 شهرياً: <strong id="imgVal">40</strong></label>
      <input id="imgRange" type="range" min="0" max="200" value="40" />
    </div>

    <div class="summary">
      <div class="metric">
        <span>الاشتراكات التقليدية</span>
        <strong class="muted">$60.00 / شهر</strong>
      </div>
      <div class="metric highlight">
        <span>تكلفتك الفعلية عبر منصتك</span>
        <strong id="apiCost">$4.20 / شهر</strong>
      </div>
    </div>

    <div id="savingBadge" class="saving">توفير شهري: $55.80 (93%)</div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    "styles.css": `* { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
body { background: #110f0d; color: #f4eee6; min-height: 100vh; display: grid; place-items: center; padding: 20px; }
.card { width: 100%; max-width: 460px; background: #1a1714; border: 1px solid rgba(244,238,230,0.09); border-radius: 18px; padding: 26px; box-shadow: 0 24px 48px rgba(0,0,0,0.45); }
.eyebrow { color: #e07a3c; font-size: 12px; font-weight: 600; display: block; margin-bottom: 6px; }
h1 { font-size: 21px; margin-bottom: 6px; }
.sub { color: #9f9589; font-size: 13.5px; margin-bottom: 22px; line-height: 1.6; }
.control { margin-bottom: 18px; }
.control label { display: flex; justify-content: space-between; font-size: 13.5px; margin-bottom: 8px; }
input[type="range"] { width: 100%; accent-color: #e07a3c; cursor: pointer; }
.summary { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 22px; }
.metric { background: #13110f; border: 1px solid rgba(244,238,230,0.07); padding: 14px; border-radius: 12px; }
.metric span { display: block; font-size: 12px; color: #9f9589; margin-bottom: 6px; }
.metric strong { font-size: 18px; direction: ltr; display: inline-block; }
.metric.highlight { border-color: rgba(224,122,60,0.4); background: rgba(224,122,60,0.08); }
.metric.highlight strong { color: #f59e56; }
.muted { text-decoration: line-through; color: #7b7369; }
.saving { margin-top: 14px; text-align: center; padding: 10px; border-radius: 10px; background: rgba(54,179,126,0.12); color: #57d9a3; font-weight: 600; font-size: 14px; }`,
    "app.js": `const msgRange = document.getElementById("msgRange");
const imgRange = document.getElementById("imgRange");
const msgVal = document.getElementById("msgVal");
const imgVal = document.getElementById("imgVal");
const apiCost = document.getElementById("apiCost");
const savingBadge = document.getElementById("savingBadge");

function recalculate() {
  const msgsPerDay = Number(msgRange.value);
  const imgsPerMonth = Number(imgRange.value);
  msgVal.textContent = msgsPerDay;
  imgVal.textContent = imgsPerMonth;

  const monthlyChatCost = msgsPerDay * 30 * 0.0028;
  const monthlyImgCost = imgsPerMonth * 0.036;
  const total = monthlyChatCost + monthlyImgCost;
  const saved = Math.max(0, 60 - total);
  const pct = Math.max(0, Math.round((saved / 60) * 100));

  apiCost.textContent = "$" + total.toFixed(2) + " / شهر";
  savingBadge.textContent = "توفير شهري: $" + saved.toFixed(2) + " (" + pct + "%)";
}

msgRange.addEventListener("input", recalculate);
imgRange.addEventListener("input", recalculate);
recalculate();`,
    "script.py": `# مثال سكريبت Python جاهز للتشغيل في التيرمينال المعزول (Pyodide)
models = [
    ("Claude Haiku 3.5", 0.80),
    ("Claude Sonnet 4", 3.00),
    ("Nano Banana 2.1", 1.50),
]

print("مقارنة تكلفة المليون توكن عبر OpenRouter:")
for name, price in models:
    print(f" - {name}: $" + f"{price:.2f} / 1M tokens")`,
  },
};

export async function ensureSeededArchive(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = await getDb();

  const starter = await db.get("projects", "starter-project");
  if (starter && starter.updatedAt === DEFAULT_STARTER_PROJECT.updatedAt) {
    await db.delete("projects", "starter-project");
  }

  const existingImages = await db.count("images");
  if (existingImages === 0) {
    const now = Date.now();
    await db.put("images", {
      id: "seed-img-1",
      url: "/demo/showcase-1.jpg",
      prompt: "جناح معماري حديث وسط الكثبان الرملية عند الغروب مع انعكاس دافئ على الماء",
      enhancedPrompt:
        "Editorial architectural photography at golden twilight of a serene modernist pavilion overlooking warm sandstone dunes, warm amber interior lighting reflecting on calm shallow water courtyard, shot on Hasselblad 50mm.",
      model: "google/gemini-nano-banana-2.1",
      aspectRatio: "16:9",
      resolution: "2K",
      referenceCount: 0,
      isDemo: true,
      createdAt: now - 10000,
    });
    await db.put("images", {
      id: "seed-img-2",
      url: "/demo/showcase-2.jpg",
      prompt: "تصوير منتجات احترافي لإبريق قهوة سيراميك أسود مطفي على حجر الترافرتين الدافئ",
      enhancedPrompt:
        "Studio product photography of a matte obsidian ceramic coffee pour-over carafe resting on warm travertine stone, soft directional morning sunlight, rising steam, 85mm macro lens.",
      model: "google/gemini-nano-banana-2.1",
      aspectRatio: "1:1",
      resolution: "2K",
      referenceCount: 0,
      isDemo: true,
      createdAt: now - 5000,
    });
  }
}

export async function listThreads(): Promise<ChatThread[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("threads", "by-updated");
  return all.reverse();
}

export async function saveThread(thread: ChatThread): Promise<void> {
  const db = await getDb();
  await db.put("threads", thread);
}

export async function deleteThread(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("threads", id);
}

export async function listProjects(): Promise<CodeProject[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("projects", "by-updated");
  return all.reverse();
}

export async function saveProject(project: CodeProject): Promise<void> {
  const db = await getDb();
  await db.put("projects", project);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("projects", id);
}

export async function listGalleryImages(): Promise<GalleryImage[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("images", "by-created");
  return all.reverse();
}

export async function saveGalleryImage(img: GalleryImage): Promise<void> {
  const db = await getDb();
  await db.put("images", img);
}

export async function deleteGalleryImage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("images", id);
}

export async function searchArchive(query: string): Promise<{
  threads: ChatThread[];
  projects: CodeProject[];
  images: GalleryImage[];
}> {
  const q = query.trim().toLowerCase();
  const [threads, projects, images] = await Promise.all([
    listThreads(),
    listProjects(),
    listGalleryImages(),
  ]);

  if (!q) {
    return { threads, projects, images };
  }

  return {
    threads: threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    ),
    projects: projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        Object.entries(p.files).some(
          ([path, code]) =>
            path.toLowerCase().includes(q) || code.toLowerCase().includes(q)
        )
    ),
    images: images.filter(
      (img) =>
        img.prompt.toLowerCase().includes(q) ||
        (img.enhancedPrompt || "").toLowerCase().includes(q)
    ),
  };
}

export async function exportStudioBackup(): Promise<string> {
  const [threads, projects, images] = await Promise.all([
    listThreads(),
    listProjects(),
    listGalleryImages(),
  ]);
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      threads,
      projects,
      images,
    },
    null,
    2
  );
}

export async function importStudioBackup(jsonText: string): Promise<{
  threads: number;
  projects: number;
  images: number;
}> {
  const parsed = JSON.parse(jsonText);
  const db = await getDb();

  const threads: ChatThread[] = Array.isArray(parsed?.threads) ? parsed.threads : [];
  const projects: CodeProject[] = Array.isArray(parsed?.projects) ? parsed.projects : [];
  const images: GalleryImage[] = Array.isArray(parsed?.images) ? parsed.images : [];

  for (const t of threads) await db.put("threads", t);
  for (const p of projects) await db.put("projects", p);
  for (const img of images) await db.put("images", img);

  return {
    threads: threads.length,
    projects: projects.length,
    images: images.length,
  };
}
