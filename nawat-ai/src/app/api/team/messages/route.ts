import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import {
  isSupabaseConfigured,
  sbGetThread,
  sbListMessages,
  sbUpsertMessage,
} from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false, messages: [] });
  }
  const threadId = req.nextUrl.searchParams.get("threadId");
  if (!threadId) {
    return NextResponse.json({ error: "Missing threadId" }, { status: 400 });
  }

  try {
    const thread = await sbGetThread(threadId);
    if (thread && thread.is_private && role !== "owner") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const messages = await sbListMessages(threadId);
    return NextResponse.json({ enabled: true, messages });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false });
  }

  try {
    const body = await req.json();
    const threadId = typeof body?.thread_id === "string" ? body.thread_id : "";
    const id = typeof body?.id === "string" ? body.id : "";
    const msgRole = body?.role;

    if (!threadId || !id || !["user", "assistant", "coach"].includes(msgRole)) {
      return NextResponse.json({ error: "Invalid message payload" }, { status: 400 });
    }

    // Only owner can send live coaching guidance messages
    if (msgRole === "coach" && role !== "owner") {
      return NextResponse.json(
        { error: "ملاحظات التوجيه متاحة لحساب المدير فقط" },
        { status: 403 }
      );
    }

    const thread = await sbGetThread(threadId);
    if (thread && thread.is_private && role !== "owner") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await sbUpsertMessage({
      id,
      thread_id: threadId,
      role: msgRole,
      sender_role: msgRole === "assistant" ? "ai" : role,
      content: typeof body?.content === "string" ? body.content : "",
      model: typeof body?.model === "string" ? body.model : null,
      cost_usd: Number(body?.cost_usd || 0),
      total_tokens: Number(body?.total_tokens || 0),
      attachments: Array.isArray(body?.attachments) ? body.attachments : [],
      sources: Array.isArray(body?.sources) ? body.sources : [],
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync error" },
      { status: 500 }
    );
  }
}
