import { UserRole } from "./auth";

export interface TeamThreadRow {
  id: string;
  title: string;
  created_by: UserRole;
  is_private: boolean;
  model: string;
  total_cost: number;
  total_tokens: number;
  updated_at: string;
}

export interface TeamMessageRow {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "coach";
  sender_role: "owner" | "assistant" | "ai";
  content: string;
  model?: string | null;
  cost_usd: number;
  total_tokens: number;
  attachments: unknown[];
  sources: Array<{ url: string; title: string }>;
  created_at: string;
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return "";
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = cleanEnv(process.env.SUPABASE_URL).replace(/\/+$/, "");
  const key = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

async function sbFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase غير مضبوط في متغيرات البيئة");
  }
  // Supabase new sb_secret_ keys are NOT JWTs and must NOT be sent as Authorization: Bearer.
  // Legacy service_role keys start with "eyJ" (JWT) and accept both apikey and Authorization: Bearer.
  const isLegacyJwt = cfg.key.startsWith("eyJ");
  const headers: Record<string, string> = {
    apikey: cfg.key,
    ...(isLegacyJwt ? { Authorization: `Bearer ${cfg.key}` } : {}),
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  return fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
}

export async function sbListThreads(role: UserRole): Promise<TeamThreadRow[]> {
  const filter = role === "assistant" ? "&is_private=eq.false" : "";
  const res = await sbFetch(
    `nawat_threads?select=*${filter}&order=updated_at.desc&limit=60`
  );
  if (!res.ok) throw new Error(`Supabase list threads failed: ${res.status}`);
  return (await res.json()) as TeamThreadRow[];
}

export async function sbUpsertThread(thread: {
  id: string;
  title: string;
  created_by: UserRole;
  is_private: boolean;
  model: string;
  total_cost: number;
  total_tokens: number;
}): Promise<void> {
  const res = await sbFetch("nawat_threads", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      ...thread,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase upsert thread failed: ${t.slice(0, 200)}`);
  }
}

export async function sbDeleteThread(id: string, role: UserRole): Promise<void> {
  const guard = role === "assistant" ? "&is_private=eq.false" : "";
  const res = await sbFetch(
    `nawat_threads?id=eq.${encodeURIComponent(id)}${guard}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error(`Supabase delete thread failed: ${res.status}`);
}

export async function sbGetThread(id: string): Promise<TeamThreadRow | null> {
  const res = await sbFetch(
    `nawat_threads?id=eq.${encodeURIComponent(id)}&select=*&limit=1`
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as TeamThreadRow[];
  return rows[0] || null;
}

export async function sbListMessages(threadId: string): Promise<TeamMessageRow[]> {
  const res = await sbFetch(
    `nawat_messages?thread_id=eq.${encodeURIComponent(threadId)}&select=*&order=created_at.asc&limit=200`
  );
  if (!res.ok) throw new Error(`Supabase list messages failed: ${res.status}`);
  return (await res.json()) as TeamMessageRow[];
}

export async function sbUpsertMessage(msg: {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "coach";
  sender_role: "owner" | "assistant" | "ai";
  content: string;
  model?: string | null;
  cost_usd?: number;
  total_tokens?: number;
  attachments?: unknown[];
  sources?: Array<{ url: string; title: string }>;
}): Promise<void> {
  const res = await sbFetch("nawat_messages", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: msg.id,
      thread_id: msg.thread_id,
      role: msg.role,
      sender_role: msg.sender_role,
      content: msg.content,
      model: msg.model ?? null,
      cost_usd: msg.cost_usd ?? 0,
      total_tokens: msg.total_tokens ?? 0,
      attachments: msg.attachments ?? [],
      sources: msg.sources ?? [],
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase upsert message failed: ${t.slice(0, 200)}`);
  }
}

export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface TaskNoteItem {
  id: string;
  author: "owner" | "assistant";
  text: string;
  createdAt: number;
}

export interface TeamTaskRow {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: "owner" | "assistant";
  due_date: string;
  notes: TaskNoteItem[];
  created_by: "owner" | "assistant";
  position: number;
  created_at: string;
  updated_at: string;
}

export async function sbListTasks(): Promise<TeamTaskRow[]> {
  const res = await sbFetch(
    `nawat_tasks?select=*&order=position.asc,updated_at.desc&limit=200`
  );
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase list tasks failed (${res.status}): ${t.slice(0, 160)}`);
  }
  return (await res.json()) as TeamTaskRow[];
}

export async function sbUpsertTask(task: {
  id: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: "owner" | "assistant";
  due_date?: string;
  notes?: TaskNoteItem[];
  created_by?: "owner" | "assistant";
  position?: number;
}): Promise<void> {
  const res = await sbFetch("nawat_tasks", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: task.id,
      title: task.title.slice(0, 200),
      description: (task.description ?? "").slice(0, 4000),
      status: task.status ?? "todo",
      priority: task.priority ?? "medium",
      assigned_to: task.assigned_to ?? "assistant",
      due_date: (task.due_date ?? "").slice(0, 32),
      notes: Array.isArray(task.notes) ? task.notes : [],
      created_by: task.created_by ?? "owner",
      position: typeof task.position === "number" ? task.position : 0,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Supabase upsert task failed: ${t.slice(0, 200)}`);
  }
}

export async function sbDeleteTask(id: string): Promise<void> {
  const res = await sbFetch(
    `nawat_tasks?id=eq.${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error(`Supabase delete task failed: ${res.status}`);
}

