import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import { resolveApiKeys } from "@/lib/keys";
import { estimateTurnCostUsd, resolveSmartModel } from "@/lib/models";
import { extractDomain, isValidHttpUrl, ReferenceCategory } from "@/lib/references";

interface ReferenceCandidate {
  title: string;
  url: string;
  category: ReferenceCategory;
  language: string;
  country: string;
  source: string;
  note: string;
}

const DEFAULT_MODEL = "anthropic/claude-haiku-5.5";

function buildSearchPrompt(params: {
  query: string;
  category: "all" | ReferenceCategory;
  languageHint: string;
}): { system: string; user: string } {
  const categoryGuide =
    params.category === "books"
      ? "Focus specifically on architectural design books for beginners worldwide across multiple languages (Arabic, English, French, Spanish, German, Japanese, etc.). Prefer reputable publisher pages, Goodreads, Amazon, OpenLibrary, Archive.org official listings, or university reading lists."
      : params.category === "graduation"
        ? "Focus specifically on architecture student graduation projects (مشاريع تخرج عمارة) in the Arab world (Egypt, Saudi Arabia, UAE, Jordan, Syria, Lebanon, Iraq, Morocco, Tunisia, Algeria, Palestine, Kuwait, Qatar, Oman). Prefer ArchDaily, Behance project pages, Arch2O, university showcases, and architecture portals."
        : "Include both beginner architectural design books worldwide (multiple languages) and Arab world architecture student graduation projects as relevant to the query.";

  const system = `You are a specialized Architectural Reference Collector (جامع المراجع المعمارية) inside Nawat AI.
Your job is to search the web and return ONLY real, working, clickable links found in the web search results.
Never invent or guess URLs. Do NOT instruct scraping or bulk-downloading copyrighted files — only link to public pages where the user can view or read about the book or project.
${categoryGuide}

Return ONLY valid JSON (no markdown fences, no extra prose) in this exact shape:
{
  "summary": "ملخص عربي قصير من سطر واحد للنتائج",
  "items": [
    {
      "title": "عنوان الكتاب أو المشروع",
      "url": "https://...",
      "category": "books" | "graduation" | "other",
      "language": "العربية / English / Français / ...",
      "country": "البلد أو عالمي",
      "source": "اسم الموقع أو الجامعة",
      "note": "ملاحظة عربية مختصرة (سطر واحد) تشرح ليش هاد المرجع مفيد للمبتدئين أو شو فكرة المشروع"
    }
  ]
}`;

  const langPart = params.languageHint
    ? ` (يفضّل التركيز على: ${params.languageHint})`
    : "";
  const user = `ابحث عن: ${params.query}${langPart}. أعطني أفضل 6 إلى 10 روابط حقيقية ومباشرة من نتائج البحث.`;

  return { system, user };
}

function parseJsonItems(
  raw: string,
  fallbackCategory: "all" | ReferenceCategory,
  fallbackLang: string
): { summary: string; items: ReferenceCandidate[] } {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (text: string) => {
    try {
      return JSON.parse(text) as { summary?: string; items?: unknown[] };
    } catch {
      return null;
    }
  };

  let parsed = tryParse(cleaned);
  if (!parsed) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      parsed = tryParse(cleaned.slice(start, end + 1));
    }
  }

  const summary = typeof parsed?.summary === "string" ? parsed.summary : "";
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  const items: ReferenceCandidate[] = [];
  const seen = new Set<string>();

  for (const r of rawItems) {
    if (!r || typeof r !== "object") continue;
    const obj = r as Record<string, unknown>;
    const url = String(obj.url || "").trim();
    if (!isValidHttpUrl(url) || seen.has(url)) continue;
    seen.add(url);

    const catRaw = String(obj.category || "other");
    const category: ReferenceCategory =
      catRaw === "books" || catRaw === "graduation" ? catRaw : "other";

    items.push({
      title: String(obj.title || extractDomain(url) || "مرجع معماري").slice(0, 180),
      url,
      category,
      language: String(obj.language || "").slice(0, 40),
      country: String(obj.country || "").slice(0, 40),
      source: String(obj.source || extractDomain(url)).slice(0, 60),
      note: String(obj.note || "").slice(0, 260),
    });
  }

  // Fallback: extract Markdown links [title](url) or raw URLs if JSON parsing yielded nothing
  if (items.length === 0 && raw) {
    const mdRegex = /\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = mdRegex.exec(raw)) !== null) {
      const url = match[2].trim();
      if (!isValidHttpUrl(url) || seen.has(url)) continue;
      seen.add(url);
      items.push({
        title: match[1].trim().slice(0, 180),
        url,
        category: fallbackCategory === "all" ? "other" : fallbackCategory,
        language: fallbackLang,
        country: "",
        source: extractDomain(url),
        note: "رابط مستخرج من نتائج البحث",
      });
    }

    const urlRegex = /https?:\/\/[^\s<>"')\]`]+/g;
    while ((match = urlRegex.exec(raw)) !== null) {
      const url = match[0].replace(/[.,;:]+$/, "").trim();
      if (!isValidHttpUrl(url) || seen.has(url)) continue;
      seen.add(url);
      items.push({
        title: extractDomain(url) || "مرجع معماري",
        url,
        category: fallbackCategory === "all" ? "other" : fallbackCategory,
        language: fallbackLang,
        country: "",
        source: extractDomain(url),
        note: "رابط من نتائج البحث",
      });
    }
  }

  return { summary, items };
}

export async function POST(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const keys = resolveApiKeys(req);
  if (!keys.openrouterKey) {
    return NextResponse.json(
      { error: "مفتاح OpenRouter غير مضبوط في الإعدادات أو Vercel" },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      query?: string;
      category?: "all" | ReferenceCategory;
      languageHint?: string;
      model?: string;
      webSearch?: boolean;
    };

    const query = String(body.query || "").trim();
    if (!query) {
      return NextResponse.json({ error: "اكتب موضوع البحث أولاً" }, { status: 400 });
    }

    const category: "all" | ReferenceCategory =
      body.category === "books" || body.category === "graduation"
        ? body.category
        : "all";
    const languageHint = String(body.languageHint || "").trim();
    const webSearch = body.webSearch !== false;
    const requestedModel = typeof body.model === "string" && body.model.trim()
      ? body.model.trim()
      : DEFAULT_MODEL;
    const { resolvedModel } = resolveSmartModel({
      requestedModel,
      promptText: query,
      hasImages: false,
      hasLargeAttachment: false,
    });
    const activeModel =
      resolvedModel === "google/gemini-nano-banana-2.1" ? DEFAULT_MODEL : resolvedModel;

    const { system, user } = buildSearchPrompt({ query, category, languageHint });

    const callOpenRouter = async (modelId: string, usePlugin: boolean) => {
      const payload: Record<string, unknown> = {
        model: modelId,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.2,
        max_tokens: 1800,
      };
      if (usePlugin) {
        payload.plugins = [{ id: "web", max_results: 8 }];
      }
      return fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://nawat-ai-chi.vercel.app",
          "X-Title": "Nawat AI References",
        },
        body: JSON.stringify(payload),
      });
    };

    let orRes = await callOpenRouter(activeModel, webSearch);
    if (!orRes.ok && webSearch) {
      // Fallback: try :online suffix without plugins
      orRes = await callOpenRouter(`${activeModel}:online`, false);
    }

    if (!orRes.ok) {
      const errText = (await orRes.text()).slice(0, 220);
      return NextResponse.json(
        { error: `خطأ من OpenRouter (${orRes.status}): ${errText}` },
        { status: orRes.status }
      );
    }

    const data = (await orRes.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          annotations?: Array<{
            type?: string;
            url_citation?: { url?: string; title?: string };
          }>;
        };
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const msg = data.choices?.[0]?.message;
    const rawContent = String(msg?.content || "");
    const { summary, items } = parseJsonItems(rawContent, category, languageHint);

    // Also append any web citations returned by OpenRouter that weren't already in items
    const existingUrls = new Set(items.map((i) => i.url));
    const anns = Array.isArray(msg?.annotations) ? msg.annotations : [];
    for (const a of anns) {
      const u = a?.url_citation?.url?.trim() || "";
      if (!isValidHttpUrl(u) || existingUrls.has(u)) continue;
      existingUrls.add(u);
      items.push({
        title: String(a?.url_citation?.title || extractDomain(u) || "رابط مرجعي").slice(0, 180),
        url: u,
        category: category === "all" ? "other" : category,
        language: languageHint || "",
        country: "",
        source: extractDomain(u),
        note: "رابط من نتائج البحث المباشر",
      });
    }

    const promptTokens = Number(data.usage?.prompt_tokens || 0);
    const completionTokens = Number(data.usage?.completion_tokens || 0);
    const costUsd = estimateTurnCostUsd(activeModel, promptTokens, completionTokens);

    return NextResponse.json({
      summary: summary || (items.length > 0 ? `تم العثور على ${items.length} روابط مرجعية.` : ""),
      items,
      model: activeModel,
      costUsd,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر البحث عن المراجع";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
