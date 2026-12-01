import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getConfiguredPassword, getSessionRole } from "@/lib/auth";
import { resolveApiKeys } from "@/lib/keys";
import { isSupabaseConfigured } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const keys = resolveApiKeys(req);
  const { isDefaultFallback } = getConfiguredPassword();

  return NextResponse.json({
    role,
    hasSupabase: isSupabaseConfigured(),
    hasServerOpenRouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    hasServerAnthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    hasServerGemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasServerFal: Boolean(process.env.FAL_KEY?.trim()),
    activeOpenRouter: Boolean(keys.openrouterKey),
    activeAnthropic: Boolean(keys.anthropicKey),
    activeGemini: Boolean(keys.geminiKey),
    activeFal: Boolean(keys.falKey),
    isDefaultPassword: isDefaultFallback,
  });
}
