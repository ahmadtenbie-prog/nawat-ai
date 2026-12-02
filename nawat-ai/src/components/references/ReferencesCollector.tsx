"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  CloudUpload,
  ExternalLink,
  Globe,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { UserRole } from "@/lib/auth";
import { buildApiKeyHeaders } from "@/lib/client-keys";
import { makeId, nowMs } from "@/lib/id";
import { CHAT_MODELS } from "@/lib/models";
import {
  extractDomain,
  isValidHttpUrl,
  packReferencePayload,
  REF_ID_PREFIX,
  ReferenceCategory,
  SavedReference,
  unpackReferenceRows,
} from "@/lib/references";

interface SearchResultItem {
  title: string;
  url: string;
  category: ReferenceCategory;
  language: string;
  country: string;
  source: string;
  note: string;
}

interface ReferencesCollectorProps {
  userRole: UserRole;
  cloudSyncEnabled: boolean;
}

const LOCAL_REFS_KEY = "nawat_saved_references_v1";

const PRESET_SEARCHES: Array<{
  id: string;
  label: string;
  icon: typeof BookOpen;
  query: string;
  category: "all" | ReferenceCategory;
  languageHint: string;
}> = [
  {
    id: "books-global",
    label: "📚 كتب تصميم معماري للمبتدئين (عالمي - بكل اللغات)",
    icon: BookOpen,
    query:
      "أفضل كتب التصميم المعماري للمبتدئين حول العالم بالعربية والإنجليزية والفرنسية والإسبانية واليابانية (architecture design books for beginners)",
    category: "books",
    languageHint: "كل اللغات (عربي / إنجليزي / فرنسي / إسباني / ياباني)",
  },
  {
    id: "grad-arab",
    label: "🎓 مشاريع تخرج عمارة (الوطن العربي)",
    icon: GraduationCap,
    query:
      "مشاريع تخرج طلاب الهندسة المعمارية في الوطن العربي مصر السعودية الإمارات الأردن سوريا المغرب لبنان",
    category: "graduation",
    languageHint: "الوطن العربي",
  },
  {
    id: "books-arabic",
    label: "📖 كتب معمارية بالعربي للمبتدئين",
    icon: BookOpen,
    query:
      "كتب أساسيات التصميم المعماري والرسم المعماري للمبتدئين باللغة العربية",
    category: "books",
    languageHint: "العربية",
  },
  {
    id: "grad-archdaily",
    label: "🏛️ مشاريع تخرج عربية على ArchDaily و Behance",
    icon: GraduationCap,
    query:
      "Arab architecture graduation project thesis site:archdaily.com OR site:behance.net OR site:arch2o.com",
    category: "graduation",
    languageHint: "مشاريع تخرج عربية",
  },
];

function loadLocalRefs(): SavedReference[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRefs(refs: SavedReference[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_REFS_KEY, JSON.stringify(refs));
  } catch {
    // ignore storage quota errors
  }
}

const LAST_SEARCH_KEY = "nawat_ref_last_search_v1";

function loadLastSearch(): {
  query: string;
  searchCategory: "all" | ReferenceCategory;
  languageHint: string;
  searchSummary: string;
  results: SearchResultItem[];
} {
  if (typeof window === "undefined") {
    return { query: "", searchCategory: "all", languageHint: "", searchSummary: "", results: [] };
  }
  try {
    const raw = localStorage.getItem(LAST_SEARCH_KEY);
    if (!raw) {
      return { query: "", searchCategory: "all", languageHint: "", searchSummary: "", results: [] };
    }
    const p = JSON.parse(raw);
    return {
      query: String(p.query || ""),
      searchCategory: p.searchCategory === "books" || p.searchCategory === "graduation" ? p.searchCategory : "all",
      languageHint: String(p.languageHint || ""),
      searchSummary: String(p.searchSummary || ""),
      results: Array.isArray(p.results) ? p.results : [],
    };
  } catch {
    return { query: "", searchCategory: "all", languageHint: "", searchSummary: "", results: [] };
  }
}

export default function ReferencesCollector({
  userRole,
  cloudSyncEnabled,
}: ReferencesCollectorProps) {
  const [savedRefs, setSavedRefs] = useState<SavedReference[]>(() =>
    loadLocalRefs()
  );
  const [initialSearch] = useState(() => loadLastSearch());
  const [query, setQuery] = useState(initialSearch.query);
  const [searchCategory, setSearchCategory] = useState<"all" | ReferenceCategory>(
    initialSearch.searchCategory
  );
  const [languageHint, setLanguageHint] = useState(initialSearch.languageHint);
  const [selectedModel, setSelectedModel] = useState("anthropic/claude-haiku-5.5");
  const [webSearch, setWebSearch] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchSummary, setSearchSummary] = useState(initialSearch.searchSummary);
  const [searchCost, setSearchCost] = useState<number | null>(null);
  const [results, setResults] = useState<SearchResultItem[]>(initialSearch.results);

  // Saved library filters
  const [libFilter, setLibFilter] = useState<"all" | "books" | "graduation" | "favorite">("all");
  const [libSearch, setLibSearch] = useState("");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [uploadingDriveKey, setUploadingDriveKey] = useState<string | null>(null);

  // Manual add form
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [manualCategory, setManualCategory] = useState<ReferenceCategory>("books");
  const [manualLang, setManualLang] = useState("");
  const [manualCountry, setManualCountry] = useState("");
  const [manualNote, setManualNote] = useState("");

  // Poll saved references from Supabase
  useEffect(() => {
    if (!cloudSyncEnabled) return;
    let active = true;
    const pull = async () => {
      try {
        const res = await fetch("/api/team/tasks");
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (active) setSyncError(err?.error || "تعذر المزامنة مع Supabase");
          return;
        }
        const data = await res.json();
        if (!active || !data?.enabled || !Array.isArray(data?.tasks)) return;
        setSyncError(null);
        const cloudRefs = unpackReferenceRows(data.tasks);
        setSavedRefs(cloudRefs);
        saveLocalRefs(cloudRefs);
      } catch {
        // ignore transient errors
      }
    };
    pull();
    const timer = setInterval(pull, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [cloudSyncEnabled]);

  const persistRefToCloud = useCallback(
    async (ref: SavedReference) => {
      if (!cloudSyncEnabled) return;
      try {
        const res = await fetch("/api/team/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(packReferencePayload(ref)),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setSyncError(d?.error || "تعذر حفظ المرجع في Supabase");
        } else {
          setSyncError(null);
        }
      } catch {
        setSyncError("تعذر الاتصال بـ Supabase مؤقتاً");
      }
    },
    [cloudSyncEnabled]
  );

  const runSearch = useCallback(
    async (custom?: {
      q: string;
      cat: "all" | ReferenceCategory;
      lang: string;
    }) => {
      const q = (custom ? custom.q : query).trim();
      if (!q) return;
      const cat = custom ? custom.cat : searchCategory;
      const lang = custom ? custom.lang : languageHint;

      if (custom) {
        setQuery(custom.q);
        setSearchCategory(custom.cat);
        setLanguageHint(custom.lang);
      }

      setSearching(true);
      setSearchError(null);
      try {
        const res = await fetch("/api/references/search", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...buildApiKeyHeaders(),
          },
          body: JSON.stringify({
            query: q,
            category: cat,
            languageHint: lang,
            model: selectedModel,
            webSearch,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSearchError(data?.error || "فشل البحث عن المراجع");
          return;
        }
        const nextSummary = String(data.summary || "");
        const nextItems = Array.isArray(data.items) ? data.items : [];
        setSearchSummary(nextSummary);
        setResults(nextItems);
        setSearchCost(typeof data.costUsd === "number" ? data.costUsd : null);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(
              LAST_SEARCH_KEY,
              JSON.stringify({
                query: q,
                searchCategory: cat,
                languageHint: lang,
                searchSummary: nextSummary,
                results: nextItems,
              })
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        setSearchError("تعذر الاتصال بخدمة البحث");
      } finally {
        setSearching(false);
      }
    },
    [query, searchCategory, languageHint, selectedModel, webSearch]
  );

  const savedUrlSet = useMemo(
    () => new Set(savedRefs.map((r) => r.url)),
    [savedRefs]
  );

  const handleSaveResult = useCallback(
    async (item: SearchResultItem) => {
      if (savedUrlSet.has(item.url)) return;
      const newRef: SavedReference = {
        id: `${REF_ID_PREFIX}${makeId("ref")}`,
        title: item.title,
        url: item.url,
        category: item.category,
        language: item.language,
        country: item.country,
        source: item.source || extractDomain(item.url),
        note: item.note,
        favorite: false,
        createdBy: userRole,
        updatedAt: nowMs(),
      };
      setSavedRefs((prev) => {
        const next = [newRef, ...prev];
        saveLocalRefs(next);
        return next;
      });
      await persistRefToCloud(newRef);
    },
    [savedUrlSet, userRole, persistRefToCloud]
  );

  const sendRefToDrive = useCallback(
    async (item: { title: string; url: string; note?: string; source?: string }) => {
      setUploadingDriveKey(item.url);
      setDriveStatus(`جاري تحميل وإرسال «${item.title}» إلى Google Drive...`);
      try {
        const res = await fetch("/api/drive/upload", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...buildApiKeyHeaders(),
          },
          body: JSON.stringify({
            sourceUrl: item.url,
            title: item.title,
            note: item.note,
            source: item.source,
            folderName: "نواة ai",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!data.configured) {
          setDriveStatus(
            "⚠️ لربط Drive بنقرة واحدة: أضف رابط Google Drive Webhook (Apps Script) في «المفاتيح والنسخ» بالإعدادات."
          );
          return;
        }
        if (!res.ok || !data.ok) {
          setDriveStatus(`⚠️ ${data.error || "تعذر الإرسال إلى Drive"}`);
          return;
        }
        setDriveStatus(
          data.uploadedAs === "file"
            ? `✅ تم تحميل الملف وإرساله مباشرة لمجلد «نواة ai» في Google Drive!`
            : `✅ تم حفظ بطاقة المرجع ورابطه في مجلد «نواة ai» على Google Drive!`
        );
      } catch {
        setDriveStatus("⚠️ تعذر الاتصال بخدمة Drive.");
      } finally {
        setUploadingDriveKey(null);
      }
    },
    []
  );

  const exportLibraryToDrive = useCallback(async () => {
    if (savedRefs.length === 0) return;
    setUploadingDriveKey("__library__");
    setDriveStatus("جاري رفع مكتبة المراجع كاملة إلى Google Drive...");
    const rowsHtml = savedRefs
      .map(
        (r) =>
          `<li><strong>${r.title}</strong> — <a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.url}</a>${r.note ? `<br><small>${r.note}</small>` : ""}</li>`
      )
      .join("");
    const htmlContent = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>مكتبة المراجع المعمارية — نواة ai</title>
<style>body{font-family:Arial,sans-serif;line-height:1.8;padding:28px;color:#1e293b}h1{color:#c26d38}li{margin-bottom:10px}</style>
</head><body>
<h1>مكتبة المراجع المعمارية (${savedRefs.length})</h1>
<ul>${rowsHtml}</ul>
</body></html>`;

    try {
      const res = await fetch("/api/drive/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          folderName: "نواة ai",
          fileName: `مكتبة المراجع المعمارية - ${new Date().toISOString().slice(0, 10)}`,
          htmlContent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!data.configured) {
        setDriveStatus(
          "⚠️ لربط Drive: أضف رابط Google Drive Webhook (Apps Script) في «المفاتيح والنسخ» بالإعدادات."
        );
        return;
      }
      if (!res.ok || !data.ok) {
        setDriveStatus(`⚠️ ${data.error || "تعذر رفع المكتبة إلى Drive"}`);
        return;
      }
      setDriveStatus("✅ تم حفظ مكتبة المراجع كاملة في مجلد «نواة ai» على Google Drive!");
    } catch {
      setDriveStatus("⚠️ تعذر الاتصال بخدمة Drive.");
    } finally {
      setUploadingDriveKey(null);
    }
  }, [savedRefs]);

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = manualUrl.trim();
    if (!isValidHttpUrl(url)) {
      setSearchError("أدخل رابطاً صحيحاً يبدأ بـ https://");
      return;
    }
    const newRef: SavedReference = {
      id: `${REF_ID_PREFIX}${makeId("ref")}`,
      title: manualTitle.trim() || extractDomain(url) || "مرجع معماري",
      url,
      category: manualCategory,
      language: manualLang.trim(),
      country: manualCountry.trim(),
      source: extractDomain(url),
      note: manualNote.trim(),
      favorite: false,
      createdBy: userRole,
      updatedAt: nowMs(),
    };
    setSavedRefs((prev) => {
      const next = [newRef, ...prev];
      saveLocalRefs(next);
      return next;
    });
    setManualTitle("");
    setManualUrl("");
    setManualLang("");
    setManualCountry("");
    setManualNote("");
    setManualOpen(false);
    await persistRefToCloud(newRef);
  };

  const handleToggleFavorite = async (ref: SavedReference) => {
    const updated: SavedReference = {
      ...ref,
      favorite: !ref.favorite,
      updatedAt: nowMs(),
    };
    setSavedRefs((prev) => {
      const next = prev.map((r) => (r.id === ref.id ? updated : r));
      saveLocalRefs(next);
      return next;
    });
    await persistRefToCloud(updated);
  };

  const handleDeleteRef = async (id: string) => {
    setSavedRefs((prev) => {
      const next = prev.filter((r) => r.id !== id);
      saveLocalRefs(next);
      return next;
    });
    if (cloudSyncEnabled) {
      await fetch(`/api/team/tasks?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  };

  const filteredSaved = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return savedRefs.filter((r) => {
      if (libFilter === "books" && r.category !== "books") return false;
      if (libFilter === "graduation" && r.category !== "graduation") return false;
      if (libFilter === "favorite" && !r.favorite) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q) ||
        r.language.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q)
      );
    });
  }, [savedRefs, libFilter, libSearch]);

  return (
    <div
      style={{
        height: "100%",
        overflowY: "auto",
        padding: "20px 24px 48px",
        direction: "rtl",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "20px", fontWeight: 700, margin: 0 }}>
            📌 مساعد جامع المراجع المعمارية
          </h1>
          <p style={{ fontSize: "13px", color: "var(--text-muted)", margin: "4px 0 0" }}>
            ابحث بالنت عن كتب التصميم المعماري بكل اللغات ومشاريع تخرج العمارة بالوطن العربي — واحفظ الروابط بمكتبتك.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => setManualOpen((v) => !v)}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <Plus size={15} />
          <span>إضافة رابط يدوياً</span>
        </button>
      </div>

      {syncError && (
        <div
          style={{
            marginBottom: "14px",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "rgba(239, 68, 68, 0.12)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "#fca5a5",
            fontSize: "12.5px",
          }}
        >
          ⚠️ {syncError}
        </div>
      )}

      {/* Manual Add Drawer */}
      {manualOpen && (
        <form
          onSubmit={handleAddManual}
          className="card"
          style={{
            padding: "14px 16px",
            marginBottom: "16px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "10px",
          }}
        >
          <input
            className="input-base"
            placeholder="عنوان الكتاب أو المشروع *"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            required
          />
          <input
            className="input-base"
            placeholder="الرابط https://... *"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            dir="ltr"
            required
          />
          <select
            className="input-base"
            value={manualCategory}
            onChange={(e) => setManualCategory(e.target.value as ReferenceCategory)}
          >
            <option value="books">📚 كتاب تصميم معماري</option>
            <option value="graduation">🎓 مشروع تخرج عمارة</option>
            <option value="other">🔗 مرجع آخر</option>
          </select>
          <input
            className="input-base"
            placeholder="اللغة (مثلاً: العربية / English)"
            value={manualLang}
            onChange={(e) => setManualLang(e.target.value)}
          />
          <input
            className="input-base"
            placeholder="البلد أو الجامعة (مثلاً: مصر / عالمي)"
            value={manualCountry}
            onChange={(e) => setManualCountry(e.target.value)}
          />
          <input
            className="input-base"
            placeholder="ملاحظة قصيرة..."
            value={manualNote}
            onChange={(e) => setManualNote(e.target.value)}
          />
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button type="submit" className="btn-primary">
              حفظ بالمكتبة
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setManualOpen(false)}
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* Preset Quick Searches */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "14px",
        }}
      >
        {PRESET_SEARCHES.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={searching}
            className="btn-secondary"
            onClick={() =>
              runSearch({ q: p.query, cat: p.category, lang: p.languageHint })
            }
            style={{
              fontSize: "12.5px",
              padding: "7px 12px",
              borderRadius: "999px",
            }}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Custom Search Form */}
      <div
        className="card"
        style={{
          padding: "14px",
          marginBottom: "20px",
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          alignItems: "center",
        }}
      >
        <input
          className="input-base"
          style={{ flex: "1 1 280px" }}
          placeholder="ابحث عن كتب معمارية أو مشاريع تخرج (مثلاً: مشاريع تخرج مستدامة في الأردن، أو كتب معمارية يابانية للمبتدئين)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              runSearch();
            }
          }}
        />
        <select
          className="input-base"
          style={{ width: "170px" }}
          value={searchCategory}
          onChange={(e) =>
            setSearchCategory(e.target.value as "all" | ReferenceCategory)
          }
        >
          <option value="all">الكل (كتب + مشاريع)</option>
          <option value="books">📚 كتب معمارية</option>
          <option value="graduation">🎓 مشاريع تخرج</option>
        </select>
        <input
          className="input-base"
          style={{ width: "170px" }}
          placeholder="اللغة / البلد (اختياري)"
          value={languageHint}
          onChange={(e) => setLanguageHint(e.target.value)}
        />
        <select
          id="ref-model-select"
          className="select-pill"
          style={{ maxWidth: "230px" }}
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          aria-label="اختيار موديل الذكاء الاصطناعي للبحث"
        >
          {CHAT_MODELS.filter((m) => m.tier !== "image").map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <button
          id="ref-web-search-toggle"
          type="button"
          className={webSearch ? "btn btn-primary" : "btn btn-surface"}
          style={{ padding: "8px 12px", fontSize: "12.5px" }}
          onClick={() => setWebSearch((v) => !v)}
          title="تفعيل أو إيقاف البحث الحي بالإنترنت"
        >
          <span>🌐 بحث بالنت</span>
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={searching || !query.trim()}
          onClick={() => runSearch()}
        >
          {searching ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              <span>جاري البحث...</span>
            </>
          ) : (
            <>
              <Globe size={15} />
              <span>ابحث الآن</span>
            </>
          )}
        </button>
      </div>

      {searchError && (
        <div
          style={{
            marginBottom: "16px",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "rgba(239, 68, 68, 0.12)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "#fca5a5",
            fontSize: "13px",
          }}
        >
          ⚠️ {searchError}
        </div>
      )}

      {driveStatus && (
        <div
          style={{
            marginBottom: "16px",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            color: "var(--text-primary)",
            fontSize: "13px",
          }}
        >
          {driveStatus}
        </div>
      )}

      {/* Live Search Results */}
      {(results.length > 0 || searchSummary) && (
        <div style={{ marginBottom: "28px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "8px",
              marginBottom: "10px",
            }}
          >
            <h2 style={{ fontSize: "15.5px", fontWeight: 700, margin: 0 }}>
              🔎 نتائج البحث ({results.length})
              {searchSummary ? (
                <span
                  style={{
                    fontWeight: 400,
                    fontSize: "12.5px",
                    color: "var(--text-muted)",
                    marginRight: "8px",
                  }}
                >
                  — {searchSummary}
                </span>
              ) : null}
            </h2>
            {searchCost !== null && (
              <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                تكلفة البحث: ${searchCost.toFixed(4)}
              </span>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: "12px",
            }}
          >
            {results.map((item) => {
              const isSaved = savedUrlSet.has(item.url);
              return (
                <div
                  key={item.url}
                  className="card"
                  style={{
                    padding: "14px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "6px",
                        marginBottom: "8px",
                        fontSize: "11px",
                      }}
                    >
                      <span className="badge-accent" style={{ padding: "2px 8px" }}>
                        {item.category === "books"
                          ? "📚 كتاب"
                          : item.category === "graduation"
                            ? "🎓 مشروع تخرج"
                            : "🔗 مرجع"}
                      </span>
                      {item.language && (
                        <span className="badge-gold" style={{ padding: "2px 8px" }}>
                          {item.language}
                        </span>
                      )}
                      {item.country && (
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            background: "var(--bg-elevated)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {item.country}
                        </span>
                      )}
                    </div>

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontWeight: 700,
                        fontSize: "14px",
                        color: "var(--text-primary)",
                        textDecoration: "none",
                        display: "block",
                        marginBottom: "4px",
                      }}
                    >
                      {item.title}
                    </a>
                    <div
                      style={{
                        fontSize: "11.5px",
                        color: "var(--text-muted)",
                        marginBottom: "6px",
                        direction: "ltr",
                        textAlign: "right",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.source || extractDomain(item.url)}
                    </div>
                    {item.note && (
                      <p
                        style={{
                          fontSize: "12.5px",
                          color: "var(--text-secondary)",
                          margin: 0,
                          lineHeight: 1.6,
                        }}
                      >
                        {item.note}
                      </p>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: "8px", paddingTop: "6px" }}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                      style={{
                        flex: 1,
                        textAlign: "center",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "5px",
                        fontSize: "12.5px",
                        padding: "7px 10px",
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>فتح الرابط</span>
                    </a>
                    <button
                      type="button"
                      className="btn btn-surface"
                      disabled={isSaved}
                      onClick={() => handleSaveResult(item)}
                      style={{
                        fontSize: "12.5px",
                        padding: "7px 10px",
                        opacity: isSaved ? 0.65 : 1,
                      }}
                    >
                      <Bookmark size={14} />
                      <span>{isSaved ? "محفوظ ✓" : "حفظ"}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface"
                      disabled={uploadingDriveKey === item.url}
                      onClick={() => sendRefToDrive(item)}
                      style={{ fontSize: "12.5px", padding: "7px 10px" }}
                      title="تحميل وإرسال إلى Google Drive"
                    >
                      <CloudUpload size={14} />
                      <span>{uploadingDriveKey === item.url ? "جاري الرفع..." : "Drive"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Saved References Library */}
      <div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
            🗂️ مكتبة المراجع المحفوظة ({savedRefs.length})
          </h2>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <div style={{ display: "flex", gap: "4px" }}>
              {(
                [
                  { id: "all", label: "الكل" },
                  { id: "books", label: "📚 كتب" },
                  { id: "graduation", label: "🎓 مشاريع تخرج" },
                  { id: "favorite", label: "⭐ مفضلة" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLibFilter(t.id)}
                  className={libFilter === t.id ? "btn-primary" : "btn-secondary"}
                  style={{ padding: "5px 10px", fontSize: "12px" }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="search-input-box" style={{ width: "210px" }}>
              <Search size={13} style={{ color: "var(--text-muted)" }} />
              <input
                type="search"
                placeholder="فلترة المحفوظات..."
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                style={{
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  color: "var(--text-primary)",
                  fontSize: "12.5px",
                  width: "100%",
                }}
              />
            </div>

            {savedRefs.length > 0 && (
              <button
                type="button"
                className="btn btn-surface"
                disabled={uploadingDriveKey === "__library__"}
                onClick={exportLibraryToDrive}
                style={{ fontSize: "12px", padding: "6px 10px" }}
                title="حفظ مكتبة المراجع كاملة في مجلد نواة ai على Google Drive"
              >
                <CloudUpload size={14} />
                <span>
                  {uploadingDriveKey === "__library__" ? "جاري الرفع..." : "حفظ الكل في Drive"}
                </span>
              </button>
            )}
          </div>
        </div>

        {filteredSaved.length === 0 ? (
          <div
            className="card"
            style={{
              padding: "24px",
              textAlign: "center",
              color: "var(--text-muted)",
              fontSize: "13px",
            }}
          >
            ما في مراجع محفوظة بهالقسم لسا. اضغط أي زر بحث سريع فوق أو ابحث عن موضوعك واحفظ الروابط هون.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
              gap: "12px",
            }}
          >
            {filteredSaved.map((ref) => (
              <div
                key={ref.id}
                className="card"
                style={{
                  padding: "14px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                      marginBottom: "6px",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", fontSize: "11px" }}>
                      <span className="badge-accent" style={{ padding: "2px 8px" }}>
                        {ref.category === "books"
                          ? "📚 كتاب"
                          : ref.category === "graduation"
                            ? "🎓 مشروع تخرج"
                            : "🔗 مرجع"}
                      </span>
                      {ref.language && (
                        <span className="badge-gold" style={{ padding: "2px 8px" }}>
                          {ref.language}
                        </span>
                      )}
                      {ref.country && (
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            background: "var(--bg-elevated)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {ref.country}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "4px" }}>
                      <button
                        type="button"
                        title="مفضلة"
                        onClick={() => handleToggleFavorite(ref)}
                        style={{
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                          color: ref.favorite ? "#facc15" : "var(--text-muted)",
                          padding: "2px",
                        }}
                      >
                        <Star size={15} fill={ref.favorite ? "#facc15" : "none"} />
                      </button>
                      <button
                        type="button"
                        title="حذف"
                        onClick={() => handleDeleteRef(ref.id)}
                        style={{
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                          color: "var(--text-muted)",
                          padding: "2px",
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <a
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontWeight: 700,
                      fontSize: "14px",
                      color: "var(--text-primary)",
                      textDecoration: "none",
                      display: "block",
                      marginBottom: "4px",
                    }}
                  >
                    {ref.title}
                  </a>
                  <div
                    style={{
                      fontSize: "11.5px",
                      color: "var(--text-muted)",
                      marginBottom: "6px",
                    }}
                  >
                    {ref.source || extractDomain(ref.url)}
                  </div>
                  {ref.note && (
                    <p
                      style={{
                        fontSize: "12.5px",
                        color: "var(--text-secondary)",
                        margin: 0,
                        lineHeight: 1.6,
                      }}
                    >
                      {ref.note}
                    </p>
                  )}
                </div>

                <div style={{ display: "flex", gap: "8px" }}>
                  <a
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-surface"
                    style={{
                      flex: 1,
                      textAlign: "center",
                      textDecoration: "none",
                      fontSize: "12.5px",
                      padding: "7px 10px",
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>فتح الرابط</span>
                  </a>
                  <button
                    type="button"
                    className="btn btn-surface"
                    disabled={uploadingDriveKey === ref.url}
                    onClick={() => sendRefToDrive(ref)}
                    style={{ fontSize: "12.5px", padding: "7px 10px" }}
                    title="تحميل وإرسال إلى Google Drive"
                  >
                    <CloudUpload size={14} />
                    <span>{uploadingDriveKey === ref.url ? "جاري الرفع..." : "Drive"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
