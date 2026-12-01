import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import {
  isSupabaseConfigured,
  sbDeleteTask,
  sbListTasks,
  sbUpsertTask,
  TaskNoteItem,
  TaskPriority,
  TaskStatus,
} from "@/lib/supabase";

const VALID_STATUSES: TaskStatus[] = ["todo", "in_progress", "review", "done"];
const VALID_PRIORITIES: TaskPriority[] = ["low", "medium", "high"];

export async function GET(request: NextRequest) {
  const role = await getSessionRole(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false, tasks: [] });
  }
  try {
    const tasks = await sbListTasks();
    return NextResponse.json({ enabled: true, role, tasks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطأ في تحميل المهام";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const role = await getSessionRole(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false, ok: true });
  }
  try {
    const body = (await request.json()) as {
      id?: string;
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      assigned_to?: "owner" | "assistant";
      due_date?: string;
      notes?: TaskNoteItem[];
      created_by?: "owner" | "assistant";
      position?: number;
    };

    const id = String(body.id || "").trim();
    const title = String(body.title || "").trim();
    if (!id || !title) {
      return NextResponse.json(
        { error: "معرّف وعنوان المهمة مطلوبان" },
        { status: 400 }
      );
    }

    const status: TaskStatus = VALID_STATUSES.includes(body.status as TaskStatus)
      ? (body.status as TaskStatus)
      : "todo";
    const priority: TaskPriority = VALID_PRIORITIES.includes(
      body.priority as TaskPriority
    )
      ? (body.priority as TaskPriority)
      : "medium";
    const assignedTo = body.assigned_to === "owner" ? "owner" : "assistant";

    const cleanNotes: TaskNoteItem[] = Array.isArray(body.notes)
      ? body.notes.slice(-100).map((n) => ({
          id: String(n.id || ""),
          author: n.author === "assistant" ? "assistant" : "owner",
          text: String(n.text || "").slice(0, 2000),
          createdAt: Number(n.createdAt || Date.now()),
        }))
      : [];

    await sbUpsertTask({
      id,
      title,
      description: String(body.description || ""),
      status,
      priority,
      assigned_to: assignedTo,
      due_date: String(body.due_date || ""),
      notes: cleanNotes,
      created_by: body.created_by === "assistant" ? "assistant" : role,
      position: typeof body.position === "number" ? body.position : 0,
    });

    return NextResponse.json({ enabled: true, ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطأ في حفظ المهمة";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const role = await getSessionRole(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  if (role !== "owner") {
    return NextResponse.json(
      { error: "فقط المدير يمكنه حذف كروت المهام" },
      { status: 403 }
    );
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false, ok: true });
  }
  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "معرّف المهمة مطلوب" }, { status: 400 });
  }
  try {
    await sbDeleteTask(id);
    return NextResponse.json({ enabled: true, ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطأ في حذف المهمة";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
