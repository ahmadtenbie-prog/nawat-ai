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

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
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
  const headers: Record<string, string> = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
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
