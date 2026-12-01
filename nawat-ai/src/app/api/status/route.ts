import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getAssistantPassword,
  getConfiguredPassword,
  getSessionRole,
} from "@/lib/auth";
import { resolveApiKeys } from "@/lib/keys";
import { diagnoseSupabase, isSupabaseConfigured } from "@/lib/supabase";

interface OpenRouterUsageSummary {
  usage: number;
  limit: number | null;
  limitRemaining: number | null;
  limitReset: string | null;
  label?: string;
}

async function fetchOpenRouterKeyUsage(
  apiKey: string
): Promise<OpenRouterUsageSummary | null> {
  try {
    const res = await fetch("https://openrouter.ai/api/v1/key", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        usage?: number;
        limit?: number | null;
        limit_remaining?: number | null;
        limit_reset?: string | null;
        label?: string;
      };
    };
    if (!json?.data) return null;
    return {
      usage: Number(json.data.usage ?? 0),
      limit: json.data.limit != null ? Number(json.data.limit) : null,
      limitRemaining:
        json.data.limit_remaining != null
          ? Number(json.data.limit_remaining)
          : null,
      limitReset: json.data.limit_reset ?? null,
      label: json.data.label,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const keys = resolveApiKeys(req);
  const { isDefaultFallback } = getConfiguredPassword();
  const includeUsage = req.nextUrl.searchParams.get("usage") === "1";

  let openRouterUsage: OpenRouterUsageSummary | null = null;
  if (includeUsage && role === "owner" && keys.openrouterKey) {
    openRouterUsage = await fetchOpenRouterKeyUsage(keys.openrouterKey);
  }

  const supabaseDiag =
    includeUsage && role === "owner" ? await diagnoseSupabase() : null;

  return NextResponse.json({
    supabaseDiag,
    role,
    hasSupabase: isSupabaseConfigured(),
    hasAssistantPassword: Boolean(getAssistantPassword()),
    hasServerOpenRouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    hasServerAnthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    hasServerGemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasServerFal: Boolean(process.env.FAL_KEY?.trim()),
    activeOpenRouter: Boolean(keys.openrouterKey),
    activeAnthropic: Boolean(keys.anthropicKey),
    activeGemini: Boolean(keys.geminiKey),
    activeFal: Boolean(keys.falKey),
    isDefaultPassword: isDefaultFallback,
    openRouterUsage,
  });
}
