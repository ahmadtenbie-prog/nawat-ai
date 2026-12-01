import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import {
  isSupabaseConfigured,
  sbDeleteThread,
  sbListThreads,
  sbUpsertThread,
} from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false, threads: [] });
  }
  try {
    const threads = await sbListThreads(role);
    return NextResponse.json({ enabled: true, role, threads });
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
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "Missing thread id" }, { status: 400 });

    // Only the owner can mark a thread private; assistant threads are always shared so the owner can guide live.
    const isPrivate = role === "owner" ? Boolean(body?.is_private) : false;

    await sbUpsertThread({
      id,
      title: typeof body?.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : "محادثة جديدة",
      created_by: body?.created_by === "assistant" || role === "assistant" ? "assistant" : "owner",
      is_private: isPrivate,
      model: typeof body?.model === "string" ? body.model : "anthropic/claude-haiku-5.5",
      total_cost: Number(body?.total_cost || 0),
      total_tokens: Number(body?.total_tokens || 0),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ enabled: false });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  try {
    await sbDeleteThread(id, role);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete error" },
      { status: 500 }
    );
  }
}
