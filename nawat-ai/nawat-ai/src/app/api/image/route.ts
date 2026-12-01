import { NextRequest, NextResponse } from "next/server";
import { assertAuthenticatedRequest, resolveApiKeys } from "@/lib/keys";
import {
  ImageAspectRatio,
  ImageResolution,
  ThinkingLevel,
  buildOpenRouterNanoBananaBody,
  composeStyledPrompt,
  extractImagesFromOpenRouterResponse,
} from "@/lib/nano-banana";

export async function POST(req: NextRequest) {
  const authed = await assertAuthenticatedRequest(req);
  if (!authed) {
    return NextResponse.json({ error: "غير مصرح بالدخول" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const model =
      typeof body?.model === "string" && body.model.trim()
        ? body.model.trim()
        : "google/gemini-nano-banana-2.1";
    const aspectRatio = (body?.aspectRatio as ImageAspectRatio) || "1:1";
    const resolution = (body?.resolution as ImageResolution) || "1K";
    const thinkingLevel = (body?.thinkingLevel as ThinkingLevel) || "medium";
    const stylePreset = typeof body?.stylePreset === "string" ? body.stylePreset : "none";
    const referenceImages: string[] = Array.isArray(body?.referenceImages)
      ? body.referenceImages.filter((x: unknown): x is string => typeof x === "string")
      : [];

    if (!prompt) {
      return NextResponse.json({ error: "يرجى كتابة وصف الصورة أولاً" }, { status: 400 });
    }

    const keys = resolveApiKeys(req);
    const styledPrompt = composeStyledPrompt(prompt, stylePreset);

    // Route 1: Explicit fal.ai model OR falKey fallback when OpenRouter isn't set
    if (
      keys.falKey &&
      (model.startsWith("fal-ai/") || (!keys.openrouterKey && !keys.geminiKey))
    ) {
      const isNanoBanana = model.includes("nano-banana");
      const endpoint = isNanoBanana
        ? referenceImages.length > 0
          ? "google/nano-banana-2.1/edit"
          : "google/nano-banana-2.1"
        : model;

      const falPayload: Record<string, unknown> = {
        prompt: styledPrompt,
        aspect_ratio: aspectRatio,
      };
      if (isNanoBanana) {
        falPayload.resolution = resolution;
        falPayload.thinking_level = thinkingLevel;
        if (referenceImages.length > 0) {
          falPayload.image_urls = referenceImages.slice(0, 14);
        }
      }

      const falRes = await fetch(`https://fal.run/${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Key ${keys.falKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(falPayload),
      });

      if (!falRes.ok) {
        const errText = await falRes.text();
        return NextResponse.json(
          { error: `خطأ من fal.ai: ${errText.slice(0, 300)}` },
          { status: falRes.status }
        );
      }

      const falData = await falRes.json();
      const urls: string[] = Array.isArray(falData?.images)
        ? falData.images
            .map((img: { url?: string }) => img?.url)
            .filter((u: unknown): u is string => typeof u === "string")
        : [];

      if (urls.length > 0) {
        return NextResponse.json({
          images: urls,
          caption: "",
          provider: "fal.ai",
          model: endpoint,
          isDemo: false,
        });
      }
    }

    // Route 2: OpenRouter Unified Key (Primary — runs google/gemini-nano-banana-2.1 with 1 key!)
    if (keys.openrouterKey) {
      const orPayload = buildOpenRouterNanoBananaBody({
        prompt,
        model,
        aspectRatio,
        resolution,
        thinkingLevel,
        referenceImages,
        stylePreset,
      });

      const orRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://personal-ai-studio.vercel.app",
          "X-Title": "Personal AI Studio",
        },
        body: JSON.stringify(orPayload),
      });

      if (orRes.ok) {
        const orData = await orRes.json();
        const extracted = extractImagesFromOpenRouterResponse(orData);
        if (extracted.images.length > 0) {
          return NextResponse.json({
            images: extracted.images,
            caption: extracted.captionText,
            provider: "OpenRouter",
            model,
            isDemo: false,
          });
        }
      } else {
        // Fallback attempt on OpenRouter dedicated /api/v1/images endpoint
        const imgEndpointRes = await fetch("https://openrouter.ai/api/v1/images", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${keys.openrouterKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://personal-ai-studio.vercel.app",
            "X-Title": "Personal AI Studio",
          },
          body: JSON.stringify({
            model,
            prompt: styledPrompt,
            aspect_ratio: aspectRatio,
            ...(referenceImages.length > 0
              ? {
                  input_references: referenceImages
                    .slice(0, 14)
                    .map((url) => ({ image_url: { url } })),
                }
              : {}),
          }),
        });

        if (imgEndpointRes.ok) {
          const imgData = await imgEndpointRes.json();
          const extracted = extractImagesFromOpenRouterResponse(imgData);
          if (extracted.images.length > 0) {
            return NextResponse.json({
              images: extracted.images,
              caption: extracted.captionText,
              provider: "OpenRouter Images",
              model,
              isDemo: false,
            });
          }
        }

        const errDetail = await orRes.text();
        return NextResponse.json(
          {
            error: `تعذر توليد الصورة عبر OpenRouter (${orRes.status}): ${errDetail.slice(0, 260)}`,
          },
          { status: orRes.status }
        );
      }
    }

    // Route 3: Direct Google AI Studio Gemini API (gemini-nano-banana-2.1)
    if (keys.geminiKey) {
      const inlineRefs = referenceImages.slice(0, 14).flatMap((dataUrl) => {
        const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) return [];
        return [{ inlineData: { mimeType: match[1], data: match[2] } }];
      });

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-2.1:generateContent?key=${encodeURIComponent(keys.geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [...inlineRefs, { text: styledPrompt }],
              },
            ],
            generationConfig: {
              responseModalities: ["TEXT", "IMAGE"],
            },
          }),
        }
      );

      if (!geminiRes.ok) {
        const errText = await geminiRes.text();
        return NextResponse.json(
          { error: `خطأ من Gemini API: ${errText.slice(0, 260)}` },
          { status: geminiRes.status }
        );
      }

      const geminiData = await geminiRes.json();
      const parts = geminiData?.candidates?.[0]?.content?.parts || [];
      const outImages: string[] = [];
      let caption = "";

      for (const p of parts) {
        if (p?.inlineData?.data) {
          const mime = p.inlineData.mimeType || "image/png";
          outImages.push(`data:${mime};base64,${p.inlineData.data}`);
        } else if (typeof p?.text === "string") {
          caption += p.text;
        }
      }

      if (outImages.length > 0) {
        return NextResponse.json({
          images: outImages,
          caption: caption.trim(),
          provider: "Google Gemini API",
          model: "gemini-nano-banana-2.1",
          isDemo: false,
        });
      }
    }

    // Route 4: Demo Preview Mode (when no API keys have been entered yet)
    const sampleUrl = aspectRatio === "16:9" || aspectRatio === "21:9"
      ? "/demo/showcase-1.jpg"
      : "/demo/showcase-2.jpg";

    return NextResponse.json({
      images: [sampleUrl],
      caption:
        "معاينة تجريبية جاهزة — أضف مفتاح OPENROUTER_API_KEY من زر الإعدادات لتشغيل رندر Nano Banana 2.1 الحقيقي فوراً.",
      provider: "وضع المعاينة التجريبي",
      model: "google/gemini-nano-banana-2.1",
      isDemo: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطأ غير متوقع أثناء توليد الصورة";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
