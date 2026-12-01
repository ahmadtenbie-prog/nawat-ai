import { NextRequest, NextResponse } from "next/server";
import { assertAuthenticatedRequest, resolveApiKeys } from "@/lib/keys";

const ENHANCER_SYSTEM_PROMPT = `You are a master visual art director specialized in Google's Nano Banana 2.1 image generation & editing model.
Transform the user's brief prompt (which may be in Arabic or English) into a vivid, precise, high-craft English image prompt optimized for Nano Banana 2.1.
Include concrete details about:
- Subject, composition, framing, and environment
- Lighting direction, atmosphere, and color harmony
- Camera lens, material textures, and depth of field
- If the user asks for text/typography inside the image, specify the exact text inside double quotes clearly.
- If the user is editing a reference image, preserve subject identity while clearly describing the requested change.
Output ONLY the final enhanced English prompt without quotation marks, preambles, or explanations.`;

export async function POST(req: NextRequest) {
  const authed = await assertAuthenticatedRequest(req);
  if (!authed) {
    return NextResponse.json({ error: "غير مصرح بالدخول" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const rawPrompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const isEditMode = Boolean(body?.isEditMode);

    if (!rawPrompt) {
      return NextResponse.json({ error: "يرجى كتابة فكرة الصورة أولاً" }, { status: 400 });
    }

    const keys = resolveApiKeys(req);

    if (keys.openrouterKey) {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://personal-ai-studio.vercel.app",
          "X-Title": "Personal AI Studio",
        },
        body: JSON.stringify({
          model: "anthropic/claude-haiku-5.5",
          messages: [
            { role: "system", content: ENHANCER_SYSTEM_PROMPT },
            {
              role: "user",
              content: isEditMode
                ? `Reference Image Edit Request: ${rawPrompt}`
                : `Image Creation Idea: ${rawPrompt}`,
            },
          ],
          max_tokens: 350,
          temperature: 0.7,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const enhanced = data?.choices?.[0]?.message?.content?.trim();
        if (enhanced) {
          return NextResponse.json({ enhancedPrompt: enhanced, mode: "live" });
        }
      }
    }

    // Intelligent local fallback enhancer when no API key is configured yet
    const fallbackEnhanced = isEditMode
      ? `Preserve the core subject and facial/object consistency from the reference image while applying the following transformation seamlessly: ${rawPrompt}. Maintain natural directional lighting, realistic surface reflections, balanced composition, and ultra-crisp 2K editorial detail.`
      : `Editorial high-resolution photograph depicting: ${rawPrompt}. Captured on medium-format 50mm f/2.0 lens during warm golden-hour directional light, tactile natural materials, refined color harmony, crisp foreground detail, and subtle atmospheric depth.`;

    return NextResponse.json({
      enhancedPrompt: fallbackEnhanced,
      mode: "demo",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطأ غير متوقع";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
