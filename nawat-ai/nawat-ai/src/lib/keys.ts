import { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./auth";

export interface ResolvedApiKeys {
  openrouterKey: string;
  anthropicKey: string;
  geminiKey: string;
  falKey: string;
}

export async function assertAuthenticatedRequest(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/**
 * Resolves API keys strictly on the server.
 * Priority: Server Environment Variables (Vercel) -> Authenticated Owner Header Override (for quick testing).
 */
export function resolveApiKeys(req: NextRequest): ResolvedApiKeys {
  const openrouterKey = (
    process.env.OPENROUTER_API_KEY ||
    req.headers.get("x-custom-openrouter-key") ||
    ""
  ).trim();

  const anthropicKey = (
    process.env.ANTHROPIC_API_KEY ||
    req.headers.get("x-custom-anthropic-key") ||
    ""
  ).trim();

  const geminiKey = (
    process.env.GEMINI_API_KEY ||
    req.headers.get("x-custom-gemini-key") ||
    ""
  ).trim();

  const falKey = (
    process.env.FAL_KEY ||
    req.headers.get("x-custom-fal-key") ||
    ""
  ).trim();

  return {
    openrouterKey,
    anthropicKey,
    geminiKey,
    falKey,
  };
}
