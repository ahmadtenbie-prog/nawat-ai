import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import {
  isSupabaseConfigured,
  sbListTasks,
  sbListThreads,
  sbUpsertTask,
} from "@/lib/supabase";

const ACTIVITY_PREFIX = "activity-assistant-";

interface DailyActivityPayload {
  date: string;
  activeMinutes: number;
  firstSeenAt: number;
  lastSeenAt: number;
  lastTab?: string;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseActivityRow(row: {
  id: string;
  notes?: Array<{ id?: string; text?: string }>;
}): DailyActivityPayload | null {
  if (!row.id.startsWith(ACTIVITY_PREFIX)) return null;
  const date = row.id.slice(ACTIVITY_PREFIX.length);
  const metaNote = Array.isArray(row.notes)
    ? row.notes.find((n) => n.id === "__activity__")
    : undefined;
  if (!metaNote?.text) {
    return { date, activeMinutes: 0, firstSeenAt: 0, lastSeenAt: 0 };
  }
  try {
    const p = JSON.parse(metaNote.text) as Partial<DailyActivityPayload>;
    return {
      date,
      activeMinutes: Number(p.activeMinutes || 0),
      firstSeenAt: Number(p.firstSeenAt || 0),
      lastSeenAt: Number(p.lastSeenAt || 0),
      lastTab: p.lastTab ? String(p.lastTab) : undefined,
    };
  } catch {
    return { date, activeMinutes: 0, firstSeenAt: 0, lastSeenAt: 0 };
  }
}

// Silent heartbeat from assistant client (returns minimal { ok: true })
export async function POST(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  if (role !== "assistant" || !isSupabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { tab?: string };
    const today = todayIsoDate();
    const rowId = `${ACTIVITY_PREFIX}${today}`;
    const now = Date.now();

    const rows = await sbListTasks();
    const existing = rows.find((r) => r.id === rowId);
    const parsed = existing ? parseActivityRow(existing) : null;

    // Avoid over-counting if multiple tabs send heartbeats within 45s
    const elapsedMs = parsed?.lastSeenAt ? now - parsed.lastSeenAt : 60000;
    const incrementMin = elapsedMs >= 45000 ? 1 : 0;

    const nextPayload: DailyActivityPayload = {
      date: today,
      activeMinutes: (parsed?.activeMinutes || 0) + incrementMin,
      firstSeenAt: parsed?.firstSeenAt || now,
      lastSeenAt: now,
      lastTab: body.tab ? String(body.tab).slice(0, 32) : parsed?.lastTab,
    };

    await sbUpsertTask({
      id: rowId,
      title: `نشاط ${today}`,
      description: "",
      status: "todo",
      priority: "low",
      assigned_to: "assistant",
      due_date: today,
      notes: [
        {
          id: "__activity__",
          author: "assistant",
          text: JSON.stringify(nextPayload),
          createdAt: now,
        },
      ],
      created_by: "assistant",
      position: 9999,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}

// Owner-only activity & work summary report
export async function GET(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (role !== "owner") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      enabled: false,
      today: todayIsoDate(),
      todayMinutes: 0,
      weekMinutes: 0,
      days: [],
      assistantThreads: [],
      assistantTasks: [],
      assistantRefsCount: 0,
    });
  }

  try {
    const [allRows, allThreads] = await Promise.all([
      sbListTasks(),
      sbListThreads("owner"),
    ]);

    const today = todayIsoDate();
    const days: DailyActivityPayload[] = [];
    const assistantTasks: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      dueDate: string;
      updatedAt: string;
    }> = [];
    let assistantRefsCount = 0;

    for (const r of allRows) {
      if (r.id.startsWith(ACTIVITY_PREFIX)) {
        const parsed = parseActivityRow(r);
        if (parsed) days.push(parsed);
      } else if (r.id.startsWith("ref-item-")) {
        if (r.created_by === "assistant") assistantRefsCount += 1;
      } else if (!r.id.startsWith("project-board-")) {
        if (r.created_by === "assistant" || r.assigned_to === "assistant") {
          assistantTasks.push({
            id: r.id,
            title: r.title,
            status: r.status,
            priority: r.priority,
            dueDate: r.due_date,
            updatedAt: r.updated_at,
          });
        }
      }
    }

    days.sort((a, b) => b.date.localeCompare(a.date));
    const todayEntry = days.find((d) => d.date === today);
    const weekCutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const weekMinutes = days
      .filter((d) => d.date >= weekCutoff)
      .reduce((sum, d) => sum + d.activeMinutes, 0);

    const assistantThreads = allThreads
      .filter((t) => t.created_by === "assistant")
      .map((t) => ({
        id: t.id,
        title: t.title,
        updatedAt: t.updated_at,
        totalTokens: t.total_tokens,
      }));

    return NextResponse.json({
      enabled: true,
      today,
      todayMinutes: todayEntry?.activeMinutes || 0,
      firstSeenAt: todayEntry?.firstSeenAt || 0,
      lastSeenAt: todayEntry?.lastSeenAt || 0,
      days: days.slice(0, 14),
      weekMinutes,
      assistantThreads,
      assistantTasks,
      assistantRefsCount,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر تحميل التقرير";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
