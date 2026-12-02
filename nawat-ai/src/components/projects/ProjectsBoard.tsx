"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  MessageSquareText,
  Calendar,
  Trash2,
  X,
  Send,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  Clock,
  Eye,
  ListTodo,
  FolderKanban,
  Pencil,
} from "lucide-react";
import { makeId, nowMs } from "@/lib/id";

export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface TaskNote {
  id: string;
  author: "owner" | "assistant";
  text: string;
  createdAt: number;
}

export interface ProjectTask {
  id: string;
  project: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: "owner" | "assistant";
  dueDate: string;
  notes: TaskNote[];
  createdBy: "owner" | "assistant";
  updatedAt: number;
}

interface ProjectsBoardProps {
  userRole: "owner" | "assistant";
  cloudSyncEnabled: boolean;
  onAskAiForTask: (task: ProjectTask) => void;
  onTasksCountChange?: (activeCount: number) => void;
}

const DEFAULT_PROJECT = "المشروع العام";
const LOCAL_TASKS_KEY = "nawat_project_tasks_v2";
const LOCAL_PROJECTS_KEY = "nawat_project_boards_v2";
const PROJECT_META_ID = "__project__";
const PROJECT_DEF_ID = "__project_def__";

const COLUMNS: Array<{
  id: TaskStatus;
  label: string;
  color: string;
  icon: typeof ListTodo;
}> = [
  { id: "todo", label: "مهام جديدة", color: "#e5854b", icon: ListTodo },
  { id: "in_progress", label: "قيد التنفيذ", color: "#60a5fa", icon: Clock },
  { id: "review", label: "للمراجعة", color: "#facc15", icon: Eye },
  { id: "done", label: "مكتمل", color: "#4ade80", icon: CheckCircle2 },
];

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; bg: string; color: string; border: string }
> = {
  high: {
    label: "🔴 عاجل",
    bg: "rgba(239, 68, 68, 0.14)",
    color: "#fca5a5",
    border: "rgba(239, 68, 68, 0.35)",
  },
  medium: {
    label: "🟡 متوسط",
    bg: "rgba(250, 204, 21, 0.14)",
    color: "#fde047",
    border: "rgba(250, 204, 21, 0.32)",
  },
  low: {
    label: "🟢 عادي",
    bg: "rgba(74, 222, 128, 0.12)",
    color: "#86efac",
    border: "rgba(74, 222, 128, 0.3)",
  },
};

const SEED_TASKS: ProjectTask[] = [
  {
    id: "task-welcome-1",
    project: DEFAULT_PROJECT,
    title: "تجهيز جدول المهام الأسبوعي",
    description:
      "أضيفي هنا المهام المطلوبة وتابعي حالتها خطوة بخطوة. يمكنك سحب الكرت أو الضغط على الأسهم لنقله للعمود التالي.",
    status: "todo",
    priority: "medium",
    assignedTo: "assistant",
    dueDate: "",
    notes: [
      {
        id: "note-welcome-1",
        author: "owner",
        text: "أهلاً بكِ! أي سؤال على مهمة معينة اكتبيه هنا بالملاحظات وسأرد عليكِ مباشرة.",
        createdAt: 1764000000000,
      },
    ],
    createdBy: "owner",
    updatedAt: 1764000000000,
  },
];

function loadLocalTasks(): ProjectTask[] {
  if (typeof window === "undefined") return SEED_TASKS;
  try {
    const raw = window.localStorage.getItem(LOCAL_TASKS_KEY);
    if (!raw) return SEED_TASKS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((t) => ({ ...t, project: t.project || DEFAULT_PROJECT }))
      : SEED_TASKS;
  } catch {
    return SEED_TASKS;
  }
}

function saveLocalTasks(tasks: ProjectTask[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(tasks));
  } catch {
    // ignore storage quota error
  }
}

function loadLocalProjects(): string[] {
  if (typeof window === "undefined") return [DEFAULT_PROJECT];
  try {
    const raw = window.localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [DEFAULT_PROJECT];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return Array.from(new Set([DEFAULT_PROJECT, ...parsed.map(String)]));
    }
    return [DEFAULT_PROJECT];
  } catch {
    return [DEFAULT_PROJECT];
  }
}

function saveLocalProjects(list: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function unpackCloudRows(rows: Array<Record<string, unknown>>): {
  tasks: ProjectTask[];
  projects: string[];
} {
  const projectSet = new Set<string>([DEFAULT_PROJECT]);
  const tasks: ProjectTask[] = [];

  for (const row of rows) {
    const rowId = String(row.id || "");
    if (rowId.startsWith("ref-item-") || rowId.startsWith("activity-assistant-")) {
      continue;
    }
    const rawNotes = Array.isArray(row.notes) ? (row.notes as TaskNote[]) : [];
    const defMeta = rawNotes.find((n) => n.id === PROJECT_DEF_ID);
    if (defMeta || String(row.id || "").startsWith("project-board-")) {
      const pName = String(defMeta?.text || row.title || "").trim();
      if (pName) projectSet.add(pName);
      continue;
    }

    const projMeta = rawNotes.find((n) => n.id === PROJECT_META_ID);
    const project = String(projMeta?.text || DEFAULT_PROJECT).trim() || DEFAULT_PROJECT;
    projectSet.add(project);

    const visibleNotes = rawNotes.filter(
      (n) => n.id !== PROJECT_META_ID && n.id !== PROJECT_DEF_ID
    );

    tasks.push({
      id: String(row.id),
      project,
      title: String(row.title || "مهمة بدون عنوان"),
      description: String(row.description || ""),
      status: (row.status as TaskStatus) || "todo",
      priority: (row.priority as TaskPriority) || "medium",
      assignedTo: row.assigned_to === "owner" ? "owner" : "assistant",
      dueDate: String(row.due_date || ""),
      notes: visibleNotes,
      createdBy: row.created_by === "assistant" ? "assistant" : "owner",
      updatedAt: row.updated_at ? new Date(String(row.updated_at)).getTime() : nowMs(),
    });
  }

  return { tasks, projects: Array.from(projectSet) };
}

function packNotesWithProject(task: ProjectTask): TaskNote[] {
  const cleanNotes = task.notes.filter(
    (n) => n.id !== PROJECT_META_ID && n.id !== PROJECT_DEF_ID
  );
  return [
    {
      id: PROJECT_META_ID,
      author: "owner",
      text: task.project || DEFAULT_PROJECT,
      createdAt: 0,
    },
    ...cleanNotes,
  ];
}

export default function ProjectsBoard({
  userRole,
  cloudSyncEnabled,
  onAskAiForTask,
  onTasksCountChange,
}: ProjectsBoardProps) {
  const [tasks, setTasks] = useState<ProjectTask[]>(() => loadLocalTasks());
  const [projectBoards, setProjectBoards] = useState<string[]>(() => loadLocalProjects());
  const [activeProjectName, setActiveProjectName] = useState<string>(() => {
    if (typeof window === "undefined") return DEFAULT_PROJECT;
    return localStorage.getItem("nawat_active_project_board_v1") || DEFAULT_PROJECT;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("nawat_active_project_board_v1", activeProjectName);
    }
  }, [activeProjectName]);
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectInput, setNewProjectInput] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>("all");
  const [hideDone, setHideDone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("nawat_hide_done_tasks_v1") === "1";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("nawat_hide_done_tasks_v1", hideDone ? "1" : "0");
    }
  }, [hideDone]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newStatus, setNewStatus] = useState<TaskStatus>("todo");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newAssignee, setNewAssignee] = useState<"owner" | "assistant">("assistant");
  const [newDueDate, setNewDueDate] = useState("");

  // Active Card Details Modal
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [syncError, setSyncError] = useState<string | null>(null);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );

  useEffect(() => {
    const activeCount = tasks.filter((t) => t.status !== "done").length;
    onTasksCountChange?.(activeCount);
  }, [tasks, onTasksCountChange]);

  const persistTaskToCloud = useCallback(
    async (task: ProjectTask) => {
      if (!cloudSyncEnabled) return;
      try {
        const res = await fetch("/api/team/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            assigned_to: task.assignedTo,
            due_date: task.dueDate,
            notes: packNotesWithProject(task),
            created_by: task.createdBy,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setSyncError(data?.error || "تأكد من تشغيل كود جدول nawat_tasks في Supabase");
        } else {
          setSyncError(null);
        }
      } catch {
        setSyncError("تعذر الاتصال بـ Supabase مؤقتاً");
      }
    },
    [cloudSyncEnabled]
  );

  const persistProjectBoardToCloud = useCallback(
    async (projectName: string) => {
      if (!cloudSyncEnabled) return;
      try {
        const safeId = `project-board-${Array.from(projectName)
          .map((ch) => ch.charCodeAt(0).toString(16))
          .join("")
          .slice(0, 48)}`;
        await fetch("/api/team/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: safeId,
            title: projectName,
            description: "",
            status: "done",
            priority: "low",
            assigned_to: "owner",
            due_date: "",
            notes: [
              {
                id: PROJECT_DEF_ID,
                author: "owner",
                text: projectName,
                createdAt: 0,
              },
            ],
            created_by: userRole,
          }),
        });
      } catch {
        // ignore transient error
      }
    },
    [cloudSyncEnabled, userRole]
  );

  // Live poll from Supabase every 4 seconds
  useEffect(() => {
    if (!cloudSyncEnabled) return;
    let active = true;

    const pull = async () => {
      try {
        const res = await fetch("/api/team/tasks");
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          if (active) {
            setSyncError(
              errBody?.error ||
                "تعذر المزامنة مع Supabase — تأكد من المفتاح وجدول nawat_tasks"
            );
          }
          return;
        }
        const data = await res.json();
        if (!active || !data?.enabled || !Array.isArray(data?.tasks)) return;
        setSyncError(null);
        const { tasks: mappedTasks, projects: cloudProjects } = unpackCloudRows(data.tasks);
        setTasks(mappedTasks);
        saveLocalTasks(mappedTasks);
        setProjectBoards((prev) => {
          const merged = Array.from(new Set([...cloudProjects, ...prev]));
          saveLocalProjects(merged);
          return merged;
        });
      } catch {
        // ignore transient polling error
      }
    };

    pull();
    const timer = setInterval(pull, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [cloudSyncEnabled]);

  const updateTasksList = useCallback(
    (updater: (prev: ProjectTask[]) => ProjectTask[], changedTask?: ProjectTask) => {
      setTasks((prev) => {
        const next = updater(prev);
        saveLocalTasks(next);
        return next;
      });
      if (changedTask) {
        persistTaskToCloud(changedTask);
      }
    },
    [persistTaskToCloud]
  );

  function handleAddProjectBoard(e: React.FormEvent) {
    e.preventDefault();
    const clean = newProjectInput.trim();
    if (!clean) return;
    setProjectBoards((prev) => {
      const next = Array.from(new Set([...prev, clean]));
      saveLocalProjects(next);
      return next;
    });
    setActiveProjectName(clean);
    setNewProjectInput("");
    setAddingProject(false);
    persistProjectBoardToCloud(clean);
  }

  function projectBoardRowId(name: string): string {
    return `project-board-${Array.from(name)
      .map((ch) => ch.charCodeAt(0).toString(16))
      .join("")
      .slice(0, 48)}`;
  }

  async function handleRenameProjectBoard(oldName: string) {
    const nextRaw = window.prompt("الاسم الجديد للمشروع:", oldName);
    const nextName = (nextRaw || "").trim();
    if (!nextName || nextName === oldName) return;

    setProjectBoards((prev) => {
      const next = Array.from(
        new Set(prev.map((p) => (p === oldName ? nextName : p)))
      );
      saveLocalProjects(next);
      return next;
    });
    if (activeProjectName === oldName) {
      setActiveProjectName(nextName);
    }
    const affected = tasks.filter((t) => (t.project || DEFAULT_PROJECT) === oldName);
    setTasks((prev) => {
      const next = prev.map((t) =>
        (t.project || DEFAULT_PROJECT) === oldName ? { ...t, project: nextName } : t
      );
      saveLocalTasks(next);
      return next;
    });

    if (cloudSyncEnabled) {
      await fetch(`/api/team/tasks?id=${encodeURIComponent(projectBoardRowId(oldName))}`, {
        method: "DELETE",
      }).catch(() => {});
      await persistProjectBoardToCloud(nextName);
      for (const t of affected) {
        await persistTaskToCloud({ ...t, project: nextName });
      }
    }
  }

  async function handleDeleteProjectBoard(projName: string) {
    if (projectBoards.length <= 1) return;
    if (!window.confirm(`حذف مشروع "${projName}" وكل مهامه؟`)) return;

    const remaining = projectBoards.filter((p) => p !== projName);
    saveLocalProjects(remaining);
    setProjectBoards(remaining);
    if (activeProjectName === projName) {
      setActiveProjectName(remaining[0] || DEFAULT_PROJECT);
    }
    const toDelete = tasks.filter((t) => (t.project || DEFAULT_PROJECT) === projName);
    setTasks((prev) => {
      const next = prev.filter((t) => (t.project || DEFAULT_PROJECT) !== projName);
      saveLocalTasks(next);
      return next;
    });

    if (cloudSyncEnabled) {
      await fetch(`/api/team/tasks?id=${encodeURIComponent(projectBoardRowId(projName))}`, {
        method: "DELETE",
      }).catch(() => {});
      for (const t of toDelete) {
        await fetch(`/api/team/tasks?id=${encodeURIComponent(t.id)}`, {
          method: "DELETE",
        }).catch(() => {});
      }
    }
  }

  function openCreateForColumn(col: TaskStatus) {
    setNewStatus(col);
    setNewTitle("");
    setNewDesc("");
    setNewPriority("medium");
    setNewAssignee("assistant");
    setNewDueDate("");
    setCreateOpen(true);
  }

  function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) return;

    const task: ProjectTask = {
      id: makeId("task"),
      project: activeProjectName,
      title: cleanTitle,
      description: newDesc.trim(),
      status: newStatus,
      priority: newPriority,
      assignedTo: newAssignee,
      dueDate: newDueDate,
      notes: [],
      createdBy: userRole,
      updatedAt: nowMs(),
    };

    updateTasksList((prev) => [task, ...prev], task);
    setCreateOpen(false);
  }

  function handleMoveTask(task: ProjectTask, nextStatus: TaskStatus) {
    if (task.status === nextStatus) return;
    const updated: ProjectTask = {
      ...task,
      status: nextStatus,
      updatedAt: nowMs(),
    };
    updateTasksList(
      (prev) => prev.map((t) => (t.id === task.id ? updated : t)),
      updated
    );
  }

  function handleStepTask(task: ProjectTask, dir: 1 | -1) {
    const idx = COLUMNS.findIndex((c) => c.id === task.status);
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= COLUMNS.length) return;
    handleMoveTask(task, COLUMNS[targetIdx].id);
  }

  function handleUpdateSelectedField(patch: Partial<ProjectTask>) {
    if (!selectedTask) return;
    const updated: ProjectTask = {
      ...selectedTask,
      ...patch,
      updatedAt: nowMs(),
    };
    updateTasksList(
      (prev) => prev.map((t) => (t.id === updated.id ? updated : t)),
      updated
    );
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask || !noteInput.trim()) return;
    const newNote: TaskNote = {
      id: makeId("note"),
      author: userRole,
      text: noteInput.trim(),
      createdAt: nowMs(),
    };
    const updated: ProjectTask = {
      ...selectedTask,
      notes: [...selectedTask.notes, newNote],
      updatedAt: nowMs(),
    };
    setNoteInput("");
    updateTasksList(
      (prev) => prev.map((t) => (t.id === updated.id ? updated : t)),
      updated
    );
  }

  async function handleDeleteTask(taskId: string) {
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      saveLocalTasks(next);
      return next;
    });
    if (selectedTaskId === taskId) setSelectedTaskId(null);
    if (cloudSyncEnabled) {
      try {
        await fetch(`/api/team/tasks?id=${encodeURIComponent(taskId)}`, {
          method: "DELETE",
        });
      } catch {
        // ignore transient delete error
      }
    }
  }

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if ((t.project || DEFAULT_PROJECT) !== activeProjectName) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.notes.some((n) => n.text.toLowerCase().includes(q))
      );
    });
  }, [tasks, activeProjectName, searchQuery, priorityFilter]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
        background: "var(--bg-canvas)",
      }}
    >
      {/* Row 1: Separate Projects Switcher Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "10px 18px",
          borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-sidebar)",
          overflowX: "auto",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "12.5px",
            fontWeight: 700,
            color: "var(--text-muted)",
            marginInlineEnd: "4px",
            flexShrink: 0,
          }}
        >
          <FolderKanban size={15} style={{ color: "var(--accent)" }} />
          المشاريع:
        </span>

        {projectBoards.map((projName) => {
          const isSelected = activeProjectName === projName;
          const openCount = tasks.filter(
            (t) => (t.project || DEFAULT_PROJECT) === projName && t.status !== "done"
          ).length;
          return (
            <button
              key={projName}
              type="button"
              onClick={() => setActiveProjectName(projName)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 12px",
                borderRadius: "999px",
                fontSize: "13px",
                fontWeight: isSelected ? 700 : 500,
                background: isSelected ? "var(--accent-soft)" : "var(--bg-elevated)",
                color: isSelected ? "var(--accent)" : "var(--text-secondary)",
                border: isSelected
                  ? "1px solid var(--accent)"
                  : "1px solid var(--border-subtle)",
                flexShrink: 0,
                transition: "all 0.15s ease",
              }}
            >
              <span>📁 {projName}</span>
              <span
                style={{
                  fontSize: "11px",
                  padding: "1px 6px",
                  borderRadius: "999px",
                  background: isSelected ? "var(--accent)" : "var(--bg-hover)",
                  color: isSelected ? "var(--accent-contrast)" : "var(--text-muted)",
                  fontWeight: 700,
                }}
              >
                {openCount}
              </span>
              {isSelected && (
                <>
                  <span
                    role="button"
                    tabIndex={0}
                    title="إعادة تسمية المشروع"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRenameProjectBoard(projName);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      opacity: 0.85,
                      padding: "2px",
                    }}
                  >
                    <Pencil size={12} />
                  </span>
                  {projectBoards.length > 1 && (
                    <span
                      role="button"
                      tabIndex={0}
                      title="حذف المشروع"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteProjectBoard(projName);
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        color: "var(--danger)",
                        opacity: 0.85,
                        padding: "2px",
                      }}
                    >
                      <Trash2 size={12} />
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}

        {addingProject ? (
          <form
            onSubmit={handleAddProjectBoard}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}
          >
            <input
              type="text"
              autoFocus
              className="input-base"
              value={newProjectInput}
              onChange={(e) => setNewProjectInput(e.target.value)}
              placeholder="اسم المشروع الجديد..."
              style={{ width: "170px", padding: "5px 10px", fontSize: "12.5px" }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: "5px 10px", fontSize: "12px" }}
            >
              إضافة
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => {
                setAddingProject(false);
                setNewProjectInput("");
              }}
            >
              <X size={14} />
            </button>
          </form>
        ) : (
          <button
            id="add-project-board-btn"
            type="button"
            onClick={() => setAddingProject(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "6px 11px",
              borderRadius: "999px",
              fontSize: "12.5px",
              fontWeight: 600,
              color: "var(--accent)",
              border: "1px dashed var(--accent)",
              background: "transparent",
              flexShrink: 0,
            }}
          >
            <Plus size={14} />
            <span>مشروع جديد</span>
          </button>
        )}
      </div>

      {/* Row 2: Board Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          padding: "12px 18px",
          borderBottom: "1px solid var(--border-subtle)",
          flexWrap: "wrap",
          background: "var(--bg-surface)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            id="create-task-card-btn"
            type="button"
            className="btn btn-primary"
            style={{ padding: "8px 14px", fontSize: "13px" }}
            onClick={() => openCreateForColumn("todo")}
          >
            <Plus size={15} />
            <span>مهمة جديدة في «{activeProjectName}»</span>
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-sm)",
              padding: "6px 10px",
            }}
          >
            <Search size={14} style={{ color: "var(--text-muted)" }} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالمهام أو الملاحظات..."
              style={{
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontSize: "13px",
                width: "180px",
              }}
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as "all" | TaskPriority)}
            className="input-base"
            style={{ width: "auto", padding: "7px 12px", fontSize: "12.5px" }}
            aria-label="فلترة حسب الأولوية"
          >
            <option value="all">كل الأولويات</option>
            <option value="high">🔴 عاجل فقط</option>
            <option value="medium">🟡 متوسط</option>
            <option value="low">🟢 عادي</option>
          </select>

          <button
            type="button"
            onClick={() => setHideDone((v) => !v)}
            className={hideDone ? "btn-primary" : "btn-secondary"}
            style={{ padding: "7px 12px", fontSize: "12.5px", borderRadius: "999px" }}
            title="إخفاء أو إظهار المهام المكتملة"
          >
            {hideDone
              ? `👁️ إظهار المكتملة (${filteredTasks.filter((t) => t.status === "done").length})`
              : "🙈 إخفاء المكتملة"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--text-muted)" }}>
          {syncError ? (
            <span className="badge-gold" style={{ padding: "4px 10px" }}>
              ⚠️ {syncError}
            </span>
          ) : (
            <span>
              {cloudSyncEnabled
                ? userRole === "assistant"
                  ? "🟢 محفوظ ومزامن"
                  : "🟢 المهام والملاحظات تتزامن لحظياً"
                : "💾 حفظ محلي"}
            </span>
          )}
        </div>
      </div>

      {/* Kanban Columns Grid */}
      <div
        style={{
          flex: 1,
          overflowX: "auto",
          overflowY: "hidden",
          padding: "16px",
          display: "grid",
          gridTemplateColumns: hideDone
            ? "repeat(3, minmax(265px, 1fr))"
            : "repeat(4, minmax(265px, 1fr))",
          gap: "14px",
        }}
      >
        {(hideDone ? COLUMNS.filter((c) => c.id !== "done") : COLUMNS).map((col, colIdx) => {
          const ColIcon = col.icon;
          const colTasks = filteredTasks.filter((t) => t.status === col.id);
          const isDropTarget = dragOverCol === col.id;

          return (
            <section
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.id);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverCol(null);
                const id = e.dataTransfer.getData("text/plain") || draggedId;
                const found = tasks.find((t) => t.id === id);
                if (found) handleMoveTask(found, col.id);
                setDraggedId(null);
              }}
              style={{
                display: "flex",
                flexDirection: "column",
                background: isDropTarget
                  ? "rgba(229, 133, 75, 0.08)"
                  : "var(--bg-surface)",
                border: isDropTarget
                  ? "1px dashed var(--accent)"
                  : "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-lg)",
                overflow: "hidden",
                minHeight: 0,
                transition: "border-color 0.15s, background 0.15s",
              }}
            >
              {/* Column Header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <ColIcon size={16} style={{ color: col.color }} />
                  <span style={{ fontWeight: 700, fontSize: "14px" }}>{col.label}</span>
                  <span
                    className="badge-subtle"
                    style={{ fontSize: "11px", padding: "2px 7px" }}
                  >
                    {colTasks.length}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  title={`إضافة مهمة في ${col.label}`}
                  onClick={() => openCreateForColumn(col.id)}
                  style={{ width: 28, height: 28 }}
                >
                  <Plus size={15} />
                </button>
              </div>

              {/* Column Cards */}
              <div
                style={{
                  flex: 1,
                  overflowY: "auto",
                  padding: "10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                {colTasks.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "22px 12px",
                      fontSize: "12.5px",
                      color: "var(--text-muted)",
                      border: "1px dashed var(--border-subtle)",
                      borderRadius: "var(--radius-md)",
                    }}
                  >
                    لا توجد مهام هنا — اسحب كرتاً أو اضغط +
                  </div>
                ) : (
                  colTasks.map((task) => {
                    const pMeta = PRIORITY_META[task.priority];
                    return (
                      <article
                        key={task.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedId(task.id);
                          e.dataTransfer.setData("text/plain", task.id);
                        }}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => setSelectedTaskId(task.id)}
                        style={{
                          background: "var(--bg-elevated)",
                          border: "1px solid var(--border-strong)",
                          borderRadius: "var(--radius-md)",
                          padding: "12px",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                          opacity: draggedId === task.id ? 0.55 : 1,
                          transition: "transform 0.12s, border-color 0.15s",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "6px",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "999px",
                              background: pMeta.bg,
                              color: pMeta.color,
                              border: `1px solid ${pMeta.border}`,
                            }}
                          >
                            {pMeta.label}
                          </span>
                          {task.status !== "done" && (
                            <button
                              type="button"
                              title="تسكير المهمة (نقل للمكتمل)"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveTask(task, "done");
                              }}
                              style={{
                                fontSize: "11px",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                background: "var(--success-soft)",
                                color: "var(--success)",
                                border: "1px solid rgba(78, 189, 140, 0.35)",
                                cursor: "pointer",
                                fontWeight: 700,
                              }}
                            >
                              ✓ تسكير
                            </button>
                          )}
                          <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                            {task.assignedTo === "assistant" ? "👤 للمساعدة" : "👑 للمدير"}
                          </span>
                        </div>

                        <h3
                          style={{
                            fontSize: "14px",
                            fontWeight: 700,
                            color: "var(--text-primary)",
                            lineHeight: 1.45,
                          }}
                        >
                          {task.title}
                        </h3>

                        {task.description && (
                          <p
                            style={{
                              fontSize: "12.5px",
                              color: "var(--text-secondary)",
                              lineHeight: 1.5,
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {task.description}
                          </p>
                        )}

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            paddingTop: "6px",
                            borderTop: "1px solid var(--border-subtle)",
                            fontSize: "11.5px",
                            color: "var(--text-muted)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                              <MessageSquareText size={13} />
                              {task.notes.length}
                            </span>
                            {task.dueDate && (
                              <span
                                dir="ltr"
                                style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                              >
                                <Calendar size={12} />
                                {task.dueDate}
                              </span>
                            )}
                          </div>

                          <div
                            style={{ display: "flex", alignItems: "center", gap: "4px" }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {colIdx > 0 && (
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="إرجاع للعمود السابق"
                                onClick={() => handleStepTask(task, -1)}
                              >
                                <ChevronRight size={14} />
                              </button>
                            )}
                            {colIdx < COLUMNS.length - 1 && (
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 24, height: 24, color: "var(--accent)" }}
                                title="نقل للعمود التالي"
                                onClick={() => handleStepTask(task, 1)}
                              >
                                <ChevronLeft size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Create Task Modal */}
      {createOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setCreateOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.65)",
            display: "grid",
            placeItems: "center",
            zIndex: 60,
            padding: "16px",
          }}
        >
          <form
            onSubmit={handleCreateTask}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "480px",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-lg)",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: "16px", fontWeight: 700 }}>
                ➕ مهمة جديدة في «{activeProjectName}»
              </h2>
              <button type="button" className="icon-btn" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "12.5px", marginBottom: "5px", color: "var(--text-secondary)" }}>
                عنوان المهمة *
              </label>
              <input
                type="text"
                required
                autoFocus
                className="input-base"
                placeholder="مثال: تجهيز جدول أسعار الموردين في Google Sheets"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "12.5px", marginBottom: "5px", color: "var(--text-secondary)" }}>
                التفاصيل والتعليمات
              </label>
              <textarea
                rows={3}
                className="input-base"
                placeholder="اكتب التفاصيل المطلوبة أو الروابط..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "var(--text-secondary)" }}>
                  الأولوية
                </label>
                <select
                  className="input-base"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                >
                  <option value="high">🔴 عاجل</option>
                  <option value="medium">🟡 متوسط</option>
                  <option value="low">🟢 عادي</option>
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "var(--text-secondary)" }}>
                  مُسنَدة إلى
                </label>
                <select
                  className="input-base"
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value as "owner" | "assistant")}
                >
                  <option value="assistant">👤 المساعدة</option>
                  <option value="owner">👑 المدير</option>
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "var(--text-secondary)" }}>
                  العمود
                </label>
                <select
                  className="input-base"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as TaskStatus)}
                >
                  {COLUMNS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "12px", marginBottom: "4px", color: "var(--text-secondary)" }}>
                  تاريخ التسليم (اختياري)
                </label>
                <input
                  type="date"
                  className="input-base"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "6px" }}>
              <button type="button" className="btn btn-surface" onClick={() => setCreateOpen(false)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary">
                حفظ المهمة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Card Details + Live Notes Modal */}
      {selectedTask && (
        <div
          onClick={() => setSelectedTaskId(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.68)",
            display: "grid",
            placeItems: "center",
            zIndex: 60,
            padding: "16px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "600px",
              maxHeight: "88vh",
              overflowY: "auto",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-lg)",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
              <input
                type="text"
                value={selectedTask.title}
                onChange={(e) => handleUpdateSelectedField({ title: e.target.value })}
                className="input-base"
                style={{ fontWeight: 700, fontSize: "16px", flex: 1 }}
              />
              <button type="button" className="icon-btn" onClick={() => setSelectedTaskId(null)}>
                <X size={17} />
              </button>
            </div>

            {/* Project / Status / Priority / Assignee / Date */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "8px" }}>
              <select
                className="input-base"
                style={{ fontSize: "12.5px" }}
                value={selectedTask.project || DEFAULT_PROJECT}
                onChange={(e) => handleUpdateSelectedField({ project: e.target.value })}
              >
                {projectBoards.map((p) => (
                  <option key={p} value={p}>
                    📁 {p}
                  </option>
                ))}
              </select>

              <select
                className="input-base"
                style={{ fontSize: "12.5px" }}
                value={selectedTask.status}
                onChange={(e) => handleUpdateSelectedField({ status: e.target.value as TaskStatus })}
              >
                {COLUMNS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              <select
                className="input-base"
                style={{ fontSize: "12.5px" }}
                value={selectedTask.priority}
                onChange={(e) => handleUpdateSelectedField({ priority: e.target.value as TaskPriority })}
              >
                <option value="high">🔴 عاجل</option>
                <option value="medium">🟡 متوسط</option>
                <option value="low">🟢 عادي</option>
              </select>

              <select
                className="input-base"
                style={{ fontSize: "12.5px" }}
                value={selectedTask.assignedTo}
                onChange={(e) =>
                  handleUpdateSelectedField({ assignedTo: e.target.value as "owner" | "assistant" })
                }
              >
                <option value="assistant">👤 للمساعدة</option>
                <option value="owner">👑 للمدير</option>
              </select>

              <input
                type="date"
                className="input-base"
                style={{ fontSize: "12.5px" }}
                value={selectedTask.dueDate}
                onChange={(e) => handleUpdateSelectedField({ dueDate: e.target.value })}
              />
            </div>

            {/* Description */}
            <div>
              <label style={{ display: "block", fontSize: "12px", color: "var(--text-muted)", marginBottom: "5px" }}>
                تفاصيل المهمة
              </label>
              <textarea
                rows={3}
                className="input-base"
                value={selectedTask.description}
                onChange={(e) => handleUpdateSelectedField({ description: e.target.value })}
                placeholder="أضف وصفاً أو خطوات تنفيذ المهمة..."
              />
            </div>

            {/* Action Row: Open with Claude + Delete */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ fontSize: "12.5px", padding: "7px 13px" }}
                onClick={() => {
                  const taskCopy = selectedTask;
                  setSelectedTaskId(null);
                  onAskAiForTask(taskCopy);
                }}
              >
                <Sparkles size={14} />
                <span>استعن بـ Claude لتنفيذ هذه المهمة</span>
              </button>

              {userRole === "owner" && (
                <button
                  type="button"
                  className="btn btn-surface"
                  style={{ fontSize: "12.5px", padding: "7px 12px", color: "#fca5a5" }}
                  onClick={() => handleDeleteTask(selectedTask.id)}
                >
                  <Trash2 size={14} />
                  <span>حذف الكرت</span>
                </button>
              )}
            </div>

            {/* Live Notes / Comments Thread */}
            <div
              style={{
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "13.5px", fontWeight: 700 }}>
                💬 الملاحظات والتوجيهات ({selectedTask.notes.length})
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  maxHeight: "220px",
                  overflowY: "auto",
                }}
              >
                {selectedTask.notes.length === 0 ? (
                  <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                    لا توجد ملاحظات بعد — اكتب أول ملاحظة أو توجيه بالأسفل.
                  </div>
                ) : (
                  selectedTask.notes.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--radius-md)",
                        background:
                          n.author === "owner"
                            ? "var(--gold-soft)"
                            : "var(--bg-elevated)",
                        border:
                          n.author === "owner"
                            ? "1px solid hsla(42, 84%, 58%, 0.35)"
                            : "1px solid var(--border-subtle)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "11.5px",
                          marginBottom: "4px",
                          color: n.author === "owner" ? "var(--gold)" : "var(--text-muted)",
                          fontWeight: 700,
                        }}
                      >
                        <span>{n.author === "owner" ? "👑 المدير" : "👤 المساعدة"}</span>
                        <span dir="ltr" style={{ fontWeight: 400 }}>
                          {new Date(n.createdAt).toLocaleString("ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                      <div style={{ fontSize: "13.5px", whiteSpace: "pre-wrap", lineHeight: 1.55 }}>
                        {n.text}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddNote} style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  className="input-base"
                  style={{ flex: 1 }}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={
                    userRole === "owner"
                      ? "اكتب ملاحظة أو توجيهاً للمساعدة على هذه المهمة..."
                      : "اكتبي تحديثاً أو سؤالاً للمدير حول هذه المهمة..."
                  }
                />
                <button type="submit" className="btn btn-primary" style={{ padding: "8px 14px" }}>
                  <Send size={14} />
                  <span>إرسال</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
