"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MessageSquare,
  Code2,
  Wand2,
  Plus,
  Search,
  Settings,
  LogOut,
  Menu,
  Trash2,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  KanbanSquare,
  BookMarked,
  Pencil,
  BarChart3,
  Bot,
} from "lucide-react";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import ProjectsBoard, { ProjectTask } from "@/components/projects/ProjectsBoard";
import ReferencesCollector from "@/components/references/ReferencesCollector";
import CodingStudio from "@/components/workspace/CodingStudio";
import ImageStudio from "@/components/studio/ImageStudio";
import SettingsModal from "@/components/modals/SettingsModal";
import DailyReportModal from "@/components/modals/DailyReportModal";
import CreateAssistantModal from "@/components/modals/CreateAssistantModal";
import {
  CustomAssistant,
  deleteCustomAssistant,
  loadCustomAssistants,
  saveCustomAssistant,
} from "@/lib/assistants";
import {
  ChatThread,
  CodeProject,
  GalleryImage,
  deleteGalleryImage,
  deleteProject,
  deleteThread,
  ensureSeededArchive,
  saveGalleryImage,
  saveProject,
  saveThread,
  searchArchive,
} from "@/lib/storage";
import { buildApiKeyHeaders } from "@/lib/client-keys";
import { makeId, nowMs } from "@/lib/id";

type ActiveTab = "chat" | "projects" | "references" | "code" | "image";

const INITIAL_THREAD: ChatThread = {
  id: "thread-initial",
  title: "محادثة جديدة",
  model: "anthropic/claude-haiku-5.5",
  createdBy: "owner",
  isPrivate: true,
  messages: [],
  updatedAt: 1764000000000,
};

function makeFreshThread(role: "owner" | "assistant" = "owner"): ChatThread {
  return {
    id: `thread-${Date.now()}`,
    title: "محادثة جديدة",
    model: "anthropic/claude-haiku-5.5",
    createdBy: role,
    isPrivate: role === "owner",
    messages: [],
    updatedAt: Date.now(),
  };
}

function makeFreshProject(index: number): CodeProject {
  return {
    id: `proj-${Date.now()}`,
    name: `مشروع برمجي #${index}`,
    updatedAt: Date.now(),
    history: [
      {
        id: `welcome-${Date.now()}`,
        role: "assistant",
        content:
          "مشروع جديد جاهز! اكتب ما تريد بناءه بالأسفل (موقع، لوحة تحكم، أداة، أو سكريبت Python).",
        createdAt: Date.now(),
      },
    ],
    files: {
      "index.html": `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>مشروع جديد</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="box">
    <h1>مشروعك الجديد جاهز للبناء</h1>
    <p>اطلب من المساعد البرمجي على اليمين تصميم أو برمجة أي فكرة.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
      "styles.css": `body { background: #12100e; color: #f5efe6; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; }
.box { background: #1c1916; border: 1px solid rgba(255,255,255,0.1); padding: 32px; border-radius: 16px; text-align: center; max-width: 440px; }
h1 { font-size: 22px; margin-bottom: 10px; color: #e5854b; }
p { color: #a89f94; line-height: 1.6; }`,
      "app.js": `console.log("المشروع جاهز للتشغيل!");`,
    },
  };
}

const INITIAL_EMPTY_PROJECT: CodeProject = {
  id: "proj-empty",
  name: "مشروع جديد",
  updatedAt: 1764000000000,
  history: [
    {
      id: "welcome-empty",
      role: "assistant",
      content: "مساحة العمل جاهزة! اكتب ما تريد بناءه بالأسفل أو أضف مشروعاً من القائمة.",
      createdAt: 1764000000000,
    },
  ],
  files: {
    "index.html": `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>مشروع جديد</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="box">
    <h1>مشروع جديد</h1>
    <p>اطلب من المساعد البرمجي تصميم أو برمجة أي فكرة.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
    "styles.css": `body { background: #12100e; color: #f5efe6; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; }`,
    "app.js": ``,
  },
};

export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThread, setActiveThread] = useState<ChatThread>(INITIAL_THREAD);

  const [projects, setProjects] = useState<CodeProject[]>([]);
  const [activeProject, setActiveProject] = useState<CodeProject>(
    INITIAL_EMPTY_PROJECT
  );

  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [hasLiveKey, setHasLiveKey] = useState(false);
  const [userRole, setUserRole] = useState<"owner" | "assistant">("owner");
  const [hasSupabase, setHasSupabase] = useState(false);
  const [activeTasksCount, setActiveTasksCount] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [assistants, setAssistants] = useState<CustomAssistant[]>([]);
  const [assistantModalOpen, setAssistantModalOpen] = useState(false);
  const [editingAssistant, setEditingAssistant] = useState<CustomAssistant | null>(null);
  const [openRouterSpend, setOpenRouterSpend] = useState<{
    usage: number;
    limitRemaining: number | null;
  } | null>(null);

  const reloadArchiveLists = useCallback(async (q = "") => {
    const res = await searchArchive(q);
    setThreads(res.threads);
    setProjects(res.projects);
    setGallery(res.images);
    return res;
  }, []);

  const syncThreadMessageToCloud = useCallback(
    async (thread: ChatThread, msg: ChatThread["messages"][number]) => {
      if (!hasSupabase) return;
      try {
        const totalCost = thread.messages.reduce(
          (sum, m) => sum + Number(m.costUsd || 0),
          0
        );
        const totalTokens = thread.messages.reduce(
          (sum, m) => sum + Number(m.totalTokens || 0),
          0
        );
        const isOwnerCreated = (thread.createdBy || userRole) === "owner";
        const isPrivateFlag =
          typeof thread.isPrivate === "boolean"
            ? thread.isPrivate
            : isOwnerCreated;
        await fetch("/api/team/threads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: thread.id,
            title: thread.title,
            created_by: thread.createdBy || userRole,
            is_private: isPrivateFlag,
            model: thread.model,
            total_cost: totalCost,
            total_tokens: totalTokens,
          }),
        });
        await fetch("/api/team/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: msg.id,
            thread_id: thread.id,
            role: msg.role,
            content: msg.content,
            model: msg.resolvedModel || thread.model,
            cost_usd: msg.costUsd || 0,
            total_tokens: msg.totalTokens || 0,
            attachments: msg.attachments || [],
            sources: msg.sources || [],
          }),
        });
      } catch {
        // ignore transient network sync error
      }
    },
    [hasSupabase, userRole]
  );

  const loadCloudThreadMessages = useCallback(async (threadId: string) => {
    try {
      const res = await fetch(`/api/team/messages?threadId=${encodeURIComponent(threadId)}`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.enabled || !Array.isArray(data?.messages)) return null;
      return data.messages.map((m: Record<string, unknown>) => ({
        id: String(m.id),
        role: m.role as "user" | "assistant" | "coach",
        senderRole: m.sender_role as "owner" | "assistant" | "ai",
        content: String(m.content || ""),
        resolvedModel: m.model ? String(m.model) : undefined,
        costUsd: Number(m.cost_usd || 0),
        totalTokens: Number(m.total_tokens || 0),
        attachments: Array.isArray(m.attachments) ? m.attachments : [],
        sources: Array.isArray(m.sources) ? m.sources : [],
        createdAt: m.created_at ? new Date(String(m.created_at)).getTime() : Date.now(),
      }));
    } catch {
      return null;
    }
  }, []);

  const checkApiConnection = useCallback(async () => {
    try {
      const res = await fetch("/api/status", {
        headers: buildApiKeyHeaders(),
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      if (data?.role === "owner" || data?.role === "assistant") {
        setUserRole(data.role);
      }
      setHasSupabase(Boolean(data?.hasSupabase));
      setHasLiveKey(
        Boolean(
          data?.activeOpenRouter ||
            data?.activeAnthropic ||
            data?.activeGemini ||
            data?.activeFal
        )
      );
    } catch {
      // ignore offline check
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    ensureSeededArchive()
      .then(() => searchArchive(""))
      .then((res) => {
        if (cancelled) return;
        setAssistants(loadCustomAssistants());
        setThreads(res.threads);
        setProjects(res.projects);
        setGallery(res.images);
        const savedProjId = window.localStorage.getItem("nawat_last_project_id");
        const matchedProj =
          (savedProjId && res.projects.find((p) => p.id === savedProjId)) ||
          res.projects[0];
        if (matchedProj) setActiveProject(matchedProj);
      });

    fetch("/api/status?usage=1", { headers: buildApiKeyHeaders() })
      .then((r) => {
        if (r.status === 401) {
          router.replace("/login");
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!cancelled && data) {
          if (data.role === "owner" || data.role === "assistant") {
            setUserRole(data.role);
          }
          setHasSupabase(Boolean(data.hasSupabase));
          setHasLiveKey(
            Boolean(
              data.activeOpenRouter ||
                data.activeAnthropic ||
                data.activeGemini ||
                data.activeFal
            )
          );
          if (data.openRouterUsage) {
            setOpenRouterSpend({
              usage: Number(data.openRouterUsage.usage || 0),
              limitRemaining:
                data.openRouterUsage.limitRemaining != null
                  ? Number(data.openRouterUsage.limitRemaining)
                  : null,
            });
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Live 3-second cloud sync when Supabase is enabled (Owner sees Assistant live & Assistant sees Owner coaching notes live!)
  useEffect(() => {
    if (!hasSupabase) return;
    let active = true;

    async function pollCloud() {
      try {
        const tRes = await fetch("/api/team/threads");
        if (tRes.ok) {
          const tData = await tRes.json();
          if (active && tData?.enabled && Array.isArray(tData.threads)) {
            const mapped: ChatThread[] = tData.threads.map((row: Record<string, unknown>) => ({
              id: String(row.id),
              title: String(row.title || "محادثة جديدة"),
              model: String(row.model || "anthropic/claude-haiku-5.5"),
              createdBy: (row.created_by as "owner" | "assistant") || "owner",
              isPrivate: Boolean(row.is_private),
              messages: [],
              updatedAt: row.updated_at ? new Date(String(row.updated_at)).getTime() : Date.now(),
            }));
            if (mapped.length > 0) {
              setThreads(mapped);
            }
          }
        }
        if (activeThread.id && activeThread.id !== "thread-initial") {
          const cloudMsgs = await loadCloudThreadMessages(activeThread.id);
          if (active && cloudMsgs && cloudMsgs.length > activeThread.messages.length) {
            setActiveThread((prev) =>
              prev.id === activeThread.id ? { ...prev, messages: cloudMsgs } : prev
            );
          }
        }
      } catch {
        // ignore poll failure
      }
    }

    pollCloud();
    const timer = setInterval(pollCloud, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [hasSupabase, activeThread.id, activeThread.messages.length, loadCloudThreadMessages]);

  async function handleSearchQueryChange(nextQuery: string) {
    setSearchQuery(nextQuery);
    if (!hasSupabase) {
      await reloadArchiveLists(nextQuery);
    }
  }

  async function handleThreadChange(updated: ChatThread) {
    setActiveThread(updated);
    if (typeof window !== "undefined" && updated.id !== "thread-initial") {
      window.localStorage.setItem("nawat_last_thread_id", updated.id);
    }
    await saveThread(updated);
    setThreads((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      if (exists) {
        return prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t));
      }
      return updated.id === "thread-initial" ? prev : [updated, ...prev];
    });
    if (!hasSupabase) {
      await reloadArchiveLists(searchQuery);
    }
  }

  async function handleNewThread() {
    const fresh: ChatThread = makeFreshThread(userRole);
    setActiveThread(fresh);
    setActiveTab("chat");
    setSidebarOpen(false);
  }

  async function handleRemoveThread(id: string) {
    await deleteThread(id);
    if (hasSupabase) {
      await fetch(`/api/team/threads?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (activeThread.id === id) setActiveThread(makeFreshThread(userRole));
      return;
    }
    const res = await reloadArchiveLists(searchQuery);
    if (activeThread.id === id) {
      setActiveThread(res.threads[0] || makeFreshThread(userRole));
    }
  }

  async function handleRenameThread(thread: ChatThread) {
    const nextRaw = window.prompt("الاسم الجديد للمحادثة:", thread.title);
    const nextTitle = (nextRaw || "").trim();
    if (!nextTitle || nextTitle === thread.title) return;

    const updated: ChatThread = { ...thread, title: nextTitle, updatedAt: nowMs() };
    await saveThread(updated);
    setThreads((prev) => prev.map((t) => (t.id === thread.id ? updated : t)));
    if (activeThread.id === thread.id) {
      setActiveThread(updated);
    }
    if (hasSupabase) {
      await fetch("/api/team/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: updated.id,
          title: updated.title,
          created_by: updated.createdBy || userRole,
          is_private:
            typeof updated.isPrivate === "boolean"
              ? updated.isPrivate
              : (updated.createdBy || userRole) === "owner",
          model: updated.model,
        }),
      }).catch(() => {});
    }
  }

  async function handleProjectChange(updated: CodeProject) {
    setActiveProject(updated);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("nawat_last_project_id", updated.id);
    }
    await saveProject(updated);
    await reloadArchiveLists(searchQuery);
  }

  async function handleNewProject() {
    const fresh = makeFreshProject(projects.length + 1);
    await saveProject(fresh);
    setActiveProject(fresh);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("nawat_last_project_id", fresh.id);
    }
    await reloadArchiveLists(searchQuery);
    setActiveTab("code");
    setSidebarOpen(false);
  }

  async function handleRenameProject(proj: CodeProject) {
    const nextRaw = window.prompt("الاسم الجديد للمشروع:", proj.name);
    const nextName = (nextRaw || "").trim();
    if (!nextName || nextName === proj.name) return;

    const updated: CodeProject = { ...proj, name: nextName, updatedAt: nowMs() };
    await saveProject(updated);
    if (activeProject.id === proj.id) {
      setActiveProject(updated);
    }
    await reloadArchiveLists(searchQuery);
  }

  async function handleRemoveProject(id: string) {
    if (projects.length <= 1) return;
    if (!window.confirm("هل تريد حذف هذا المشروع البرمجي؟")) return;
    await deleteProject(id);
    const res = await reloadArchiveLists(searchQuery);
    if (activeProject.id === id && res.projects[0]) {
      setActiveProject(res.projects[0]);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("nawat_last_project_id", res.projects[0].id);
      }
    }
  }

  async function handleImageSaved(img: GalleryImage) {
    await saveGalleryImage(img);
    await reloadArchiveLists(searchQuery);
  }

  async function handleImageDeleted(id: string) {
    await deleteGalleryImage(id);
    await reloadArchiveLists(searchQuery);
  }

  async function handleSendCodeToStudio(filename: string, code: string) {
    const updated: CodeProject = {
      ...activeProject,
      files: {
        ...activeProject.files,
        [filename]: code,
      },
      updatedAt: Date.now(),
    };
    await handleProjectChange(updated);
    setActiveTab("code");
  }

  function handleEditImageInBanana(imageUrl: string) {
    setReferenceImages((prev) =>
      prev.includes(imageUrl) ? prev : [imageUrl, ...prev].slice(0, 14)
    );
    setActiveTab("image");
  }

  async function handleAskAiForTask(task: ProjectTask) {
    const notesSummary =
      task.notes.length > 0
        ? `\n\nملاحظات سابقة:\n${task.notes
            .map((n) => `- (${n.author === "owner" ? "المدير" : "المساعدة"}): ${n.text}`)
            .join("\n")}`
        : "";
    const fresh: ChatThread = {
      id: `thread-${Date.now()}`,
      title: `مهمة: ${task.title.slice(0, 36)}`,
      model: "anthropic/claude-haiku-5.5",
      createdBy: userRole,
      isPrivate: userRole === "owner",
      messages: [
        {
          id: `coach-task-${Date.now()}`,
          role: "coach",
          senderRole: "owner",
          content: `📌 سياق المهمة: ${task.title}\n${task.description || "بدون وصف إضافي"}${notesSummary}\n\nاكتبي سؤالك بالأسفل لـ Claude لمساعدتك في إنجاز هذه المهمة.`,
          createdAt: Date.now(),
        },
      ],
      updatedAt: Date.now(),
    };
    await saveThread(fresh);
    setActiveThread(fresh);
    setThreads((prev) => [fresh, ...prev]);
    setActiveTab("chat");
  }

  function handleStartAssistantChat(assistant: CustomAssistant) {
    const fresh: ChatThread = {
      id: makeId("thread"),
      title: `${assistant.icon} ${assistant.name}`,
      model: assistant.model || "anthropic/claude-haiku-5.5",
      systemPrompt: assistant.systemPrompt,
      assistantId: assistant.id,
      assistantName: assistant.name,
      assistantIcon: assistant.icon,
      assistantSpecialty: assistant.specialty,
      createdBy: userRole,
      isPrivate: userRole === "owner",
      messages: [],
      updatedAt: nowMs(),
    };
    setActiveThread(fresh);
    setActiveTab("chat");
    setSidebarOpen(false);
  }

  function handleSaveAssistant(assistant: CustomAssistant) {
    const next = saveCustomAssistant(assistant);
    setAssistants(next);
    setAssistantModalOpen(false);
    setEditingAssistant(null);
    handleStartAssistantChat(assistant);
  }

  function handleDeleteAssistant(id: string) {
    if (!window.confirm("هل تريد حذف هذا المساعد المخصص؟")) return;
    setAssistants(deleteCustomAssistant(id));
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <div className="app-shell">
      {/* Mobile Backdrop */}
      <div
        className={`mobile-backdrop ${sidebarOpen ? "open" : ""}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <Link
            href="/"
            className="brand-group"
            style={{ color: "inherit", textDecoration: "none" }}
            title="فتح الواجهة الرئيسية (أو اضغط بعجلة الفأرة لفتح تبويب جديد)"
            onClick={(e) => {
              if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) {
                e.preventDefault();
                handleNewThread();
              }
            }}
          >
            <div className="brand-mark">
              <Sparkles size={18} />
            </div>
            <div>
              <div className="brand-title">نواة AI</div>
              <div className="brand-subtitle">المركز الذكي الخاص</div>
            </div>
          </Link>

          <button
            id="new-quick-chat-btn"
            type="button"
            className="icon-btn"
            title="محادثة جديدة"
            onClick={handleNewThread}
          >
            <Plus size={18} />
          </button>
        </div>

        {/* Main Navigation Modes */}
        <nav className="sidebar-nav" aria-label="أقسام المنصة">
          <button
            id="nav-chat-tab"
            type="button"
            className={`nav-tab-btn ${activeTab === "chat" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("chat");
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <MessageSquare size={17} className="nav-icon" />
              <span>الشات الذكي (Claude)</span>
            </span>
            <span className="badge-subtle">تلقائي</span>
          </button>

          <button
            id="nav-projects-tab"
            type="button"
            className={`nav-tab-btn ${activeTab === "projects" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("projects");
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <KanbanSquare size={17} className="nav-icon" />
              <span>المشاريع والمهام</span>
            </span>
            <span className="badge-gold">
              {activeTasksCount > 0 ? `${activeTasksCount} مهام` : "Trello"}
            </span>
          </button>

          <button
            id="nav-references-tab"
            type="button"
            className={`nav-tab-btn ${activeTab === "references" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("references");
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <BookMarked size={17} className="nav-icon" />
              <span>جامع المراجع</span>
            </span>
            <span className="badge-gold">عمارة</span>
          </button>

          <button
            id="nav-code-tab"
            type="button"
            className={`nav-tab-btn ${activeTab === "code" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("code");
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <Code2 size={17} className="nav-icon" />
              <span>المساعد البرمجي</span>
            </span>
            <span className="badge-accent">Sandbox</span>
          </button>

          <button
            id="nav-image-tab"
            type="button"
            className={`nav-tab-btn ${activeTab === "image" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("image");
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <Wand2 size={17} className="nav-icon" />
              <span>استوديو الصور</span>
            </span>
            <span className="badge-gold">Banana 2.1</span>
          </button>

          <button
            id="nav-create-assistant-btn"
            type="button"
            className="nav-tab-btn"
            onClick={() => {
              setEditingAssistant(null);
              setAssistantModalOpen(true);
              setSidebarOpen(false);
            }}
          >
            <span className="nav-tab-left">
              <Bot size={17} className="nav-icon" style={{ color: "var(--accent)" }} />
              <span>أنشئ المساعد</span>
            </span>
            <span className="badge-accent">+ جديد</span>
          </button>
        </nav>

        {/* Instant Archive Search */}
        <div className="sidebar-search-wrap">
          <div className="search-input-box">
            <Search size={14} style={{ color: "var(--text-muted)" }} />
            <input
              id="archive-search-input"
              type="search"
              placeholder="بحث بالمحادثات والمشاريع والصور..."
              value={searchQuery}
              onChange={(e) => handleSearchQueryChange(e.target.value)}
            />
          </div>
        </div>

        {/* Contextual Archive Lists */}
        <div className="sidebar-archive">
          {/* Custom Specialized Assistants */}
          {assistants.length > 0 && (
            <div>
              <div className="archive-section-header">
                <span>🤖 مساعدين مخصصين ({assistants.length})</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAssistant(null);
                    setAssistantModalOpen(true);
                  }}
                  style={{ color: "var(--accent)", fontSize: "11.5px" }}
                >
                  + جديد
                </button>
              </div>
              {assistants.map((asst) => (
                <div
                  key={asst.id}
                  className={`archive-item ${
                    activeTab === "chat" && activeThread.assistantId === asst.id ? "selected" : ""
                  }`}
                  onClick={() => handleStartAssistantChat(asst)}
                  title={asst.specialty}
                >
                  <span className="archive-item-title">
                    {asst.icon} {asst.name}
                  </span>
                  <div style={{ display: "inline-flex", gap: "4px" }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingAssistant(asst);
                        setAssistantModalOpen(true);
                      }}
                      style={{ color: "var(--text-muted)" }}
                      aria-label="تعديل المساعد"
                      title="تعديل"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteAssistant(asst.id);
                      }}
                      style={{ color: "var(--text-muted)" }}
                      aria-label="حذف المساعد"
                      title="حذف"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Assistant Threads Section (Visible to Owner so they can monitor & guide live) */}
          {userRole === "owner" && hasSupabase && (
            <div>
              <div className="archive-section-header">
                <span style={{ color: "var(--gold)" }}>
                  👤 محادثات المساعدة (
                  {threads.filter((t) => t.createdBy === "assistant").length})
                </span>
              </div>
              {threads.filter((t) => t.createdBy === "assistant").length === 0 ? (
                <div style={{ fontSize: "12px", color: "var(--text-muted)", padding: "4px 6px" }}>
                  لا توجد محادثات للمساعدة بعد
                </div>
              ) : (
                threads
                  .filter((t) => t.createdBy === "assistant")
                  .slice(0, 20)
                  .map((t) => (
                    <div
                      key={t.id}
                      className={`archive-item ${
                        activeTab === "chat" && activeThread.id === t.id ? "selected" : ""
                      }`}
                      onClick={async () => {
                        if (typeof window !== "undefined") {
                          window.localStorage.setItem("nawat_last_thread_id", t.id);
                        }
                        const cloudMsgs = await loadCloudThreadMessages(t.id);
                        setActiveThread({ ...t, messages: cloudMsgs || t.messages });
                        setActiveTab("chat");
                        setSidebarOpen(false);
                      }}
                    >
                      <span className="archive-item-title">👤 {t.title}</span>
                      <div style={{ display: "inline-flex", gap: "4px" }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRenameThread(t);
                          }}
                          style={{ color: "var(--text-muted)" }}
                          aria-label="إعادة تسمية المحادثة"
                          title="إعادة تسمية"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveThread(t.id);
                          }}
                          style={{ color: "var(--text-muted)" }}
                          aria-label="حذف المحادثة"
                          title="حذف"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}

          {/* Owner Private Threads / Assistant Own Threads */}
          <div>
            <div className="archive-section-header">
              <span>
                {userRole === "owner" && hasSupabase
                  ? `🔒 محادثاتي الخاصة (${threads.filter((t) => t.createdBy !== "assistant").length})`
                  : `المحادثات (${threads.length})`}
              </span>
              <button
                type="button"
                onClick={handleNewThread}
                style={{ color: "var(--accent)", fontSize: "11.5px" }}
              >
                + جديد
              </button>
            </div>
            {(userRole === "owner" && hasSupabase
              ? threads.filter((t) => t.createdBy !== "assistant")
              : threads
            ).length === 0 ? (
              <div style={{ fontSize: "12px", color: "var(--text-muted)", padding: "4px 6px" }}>
                لا توجد محادثات محفوظة بعد
              </div>
            ) : (
              (userRole === "owner" && hasSupabase
                ? threads.filter((t) => t.createdBy !== "assistant")
                : threads
              )
                .slice(0, 20)
                .map((t) => (
                  <div
                    key={t.id}
                    className={`archive-item ${
                      activeTab === "chat" && activeThread.id === t.id ? "selected" : ""
                    }`}
                    onClick={async () => {
                      if (typeof window !== "undefined") {
                        window.localStorage.setItem("nawat_last_thread_id", t.id);
                      }
                      if (hasSupabase) {
                        const cloudMsgs = await loadCloudThreadMessages(t.id);
                        setActiveThread({ ...t, messages: cloudMsgs || t.messages });
                      } else {
                        setActiveThread(t);
                      }
                      setActiveTab("chat");
                      setSidebarOpen(false);
                    }}
                  >
                    <span className="archive-item-title">
                      {userRole === "owner" && hasSupabase ? "🔒 " : ""}
                      {t.title}
                    </span>
                    <div style={{ display: "inline-flex", gap: "4px" }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRenameThread(t);
                        }}
                        style={{ color: "var(--text-muted)" }}
                        aria-label="إعادة تسمية المحادثة"
                        title="إعادة تسمية"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveThread(t.id);
                        }}
                        style={{ color: "var(--text-muted)" }}
                        aria-label="حذف المحادثة"
                        title="حذف"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>

          {/* Code Projects Section */}
          <div>
            <div className="archive-section-header">
              <span>المشاريع البرمجية ({projects.length})</span>
              <button
                type="button"
                onClick={handleNewProject}
                style={{ color: "var(--accent)", fontSize: "11.5px" }}
              >
                + مشروع
              </button>
            </div>
            {projects.length === 0 ? (
              <div style={{ fontSize: "12px", color: "var(--text-muted)", padding: "4px 6px" }}>
                لا توجد مشاريع برمجية بعد
              </div>
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  className={`archive-item ${
                    activeTab === "code" && activeProject.id === p.id ? "selected" : ""
                  }`}
                  onClick={() => {
                    setActiveProject(p);
                    if (typeof window !== "undefined") {
                      window.localStorage.setItem("nawat_last_project_id", p.id);
                    }
                    setActiveTab("code");
                    setSidebarOpen(false);
                  }}
                >
                  <span className="archive-item-title">{p.name}</span>
                  <div style={{ display: "inline-flex", gap: "4px" }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRenameProject(p);
                      }}
                      style={{ color: "var(--text-muted)" }}
                      aria-label="إعادة تسمية المشروع"
                      title="إعادة تسمية"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveProject(p.id);
                      }}
                      style={{ color: "var(--text-muted)" }}
                      aria-label="حذف المشروع"
                      title="حذف"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Quick Gallery Count when searching */}
          {searchQuery.trim() && (
            <div>
              <div className="archive-section-header">
                <span>نتائج الصور ({gallery.length})</span>
              </div>
              {gallery.slice(0, 5).map((img) => (
                <div
                  key={img.id}
                  className="archive-item"
                  onClick={() => {
                    setActiveTab("image");
                    setSidebarOpen(false);
                  }}
                >
                  <span className="archive-item-title">{img.prompt}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sidebar-footer">
          {userRole === "owner" ? (
            <button
              id="open-settings-btn"
              type="button"
              className="btn btn-surface"
              style={{ flex: 1, justifyContent: "flex-start", padding: "8px 11px", fontSize: "13px" }}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={15} style={{ color: "var(--accent)" }} />
              <span>المفاتيح والنسخ</span>
            </button>
          ) : (
            <div style={{ flex: 1, fontSize: "12px", color: "var(--text-muted)", paddingInline: 6 }}>
              👤 وضع المساعدة
            </div>
          )}

          <button
            id="logout-btn"
            type="button"
            className="icon-btn"
            title="قفل المنصة وتسجيل الخروج"
            onClick={handleLogout}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="workspace-main">
        <header className="top-bar">
          <div className="top-bar-start">
            <button
              id="mobile-menu-toggle-btn"
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="القائمة"
            >
              <Menu size={19} />
            </button>

            <div style={{ fontWeight: 700, fontSize: "15px" }}>
              {activeTab === "chat" && activeThread.title}
              {activeTab === "projects" && "المشاريع والمهام — لوحة العمل (Trello)"}
              {activeTab === "references" && "مساعد جامع المراجع المعمارية — كتب ومشاريع تخرج"}
              {activeTab === "code" && activeProject.name}
              {activeTab === "image" && "استوديو الصور والتعديل — Nano Banana 2.1"}
            </div>
          </div>

          <div className="top-bar-end">
            {hasSupabase && userRole === "owner" && activeTab === "chat" && (
              <span
                className={
                  activeThread.createdBy === "assistant" ? "badge-gold" : "badge-subtle"
                }
                style={{ padding: "5px 10px" }}
              >
                {activeThread.createdBy === "assistant"
                  ? "👁️ معاينة محادثة المساعدة"
                  : "🔒 خاص بك تلقائياً"}
              </span>
            )}
            {userRole === "owner" && openRouterSpend && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="badge-subtle"
                style={{ padding: "5px 10px", cursor: "pointer" }}
                title="الاستهلاك الفعلي التراكمي من OpenRouter"
              >
                💳 المصروف: ${openRouterSpend.usage.toFixed(4)}
                {openRouterSpend.limitRemaining != null
                  ? ` · المتبقي: $${openRouterSpend.limitRemaining.toFixed(2)}`
                  : ""}
              </button>
            )}
            {userRole === "owner" && (
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="badge-gold"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "5px 10px",
                  cursor: "pointer",
                }}
                title="مهام اليوم + تقرير نشاط المساعدة + التصدير إلى Drive"
              >
                <BarChart3 size={13} />
                <span>التقرير اليومي</span>
              </button>
            )}
            {hasSupabase && userRole === "owner" && (
              <span className="badge-success" style={{ padding: "5px 10px" }}>
                🟢 👑 المدير • مزامنة حية
              </span>
            )}
            {userRole === "owner" && (
              <button
                id="header-api-status-btn"
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={hasLiveKey ? "badge-success" : "badge-gold"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "5px 11px",
                  cursor: "pointer",
                }}
              >
                {hasLiveKey ? (
                  <>
                    <CheckCircle2 size={13} />
                    <span>API متصل</span>
                  </>
                ) : (
                  <>
                    <AlertCircle size={13} />
                    <span>وضع المعاينة — أضف مفتاحك</span>
                  </>
                )}
              </button>
            )}
          </div>
        </header>

        {activeTab === "chat" && (
          <ChatWorkspace
            thread={activeThread}
            userRole={userRole}
            cloudSyncEnabled={hasSupabase}
            onThreadChange={handleThreadChange}
            onSyncMessage={syncThreadMessageToCloud}
            onSendCodeToStudio={handleSendCodeToStudio}
            onEditImageInBanana={handleEditImageInBanana}
          />
        )}

        {activeTab === "projects" && (
          <ProjectsBoard
            userRole={userRole}
            cloudSyncEnabled={hasSupabase}
            onAskAiForTask={handleAskAiForTask}
            onTasksCountChange={setActiveTasksCount}
          />
        )}

        {activeTab === "references" && (
          <ReferencesCollector
            userRole={userRole}
            cloudSyncEnabled={hasSupabase}
          />
        )}

        {activeTab === "code" && (
          <CodingStudio
            project={activeProject}
            onProjectChange={handleProjectChange}
          />
        )}

        {activeTab === "image" && (
          <ImageStudio
            images={gallery}
            referenceImages={referenceImages}
            onReferenceImagesChange={setReferenceImages}
            onImageSaved={handleImageSaved}
            onImageDeleted={handleImageDeleted}
          />
        )}
      </main>

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onKeysUpdated={checkApiConnection}
          onBackupRestored={() => reloadArchiveLists(searchQuery)}
        />
      )}

      {userRole === "owner" && (
        <DailyReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          onGoToProjects={() => setActiveTab("projects")}
        />
      )}

      {assistantModalOpen && (
        <CreateAssistantModal
          open={assistantModalOpen}
          editingAssistant={editingAssistant}
          onClose={() => {
            setAssistantModalOpen(false);
            setEditingAssistant(null);
          }}
          onSave={handleSaveAssistant}
        />
      )}
    </div>
  );
}
