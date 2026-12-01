export type ImageResolution = "1K" | "2K" | "4K";
export type ImageAspectRatio = "1:1" | "16:9" | "9:16" | "4:3" | "3:4" | "21:9";
export type ThinkingLevel = "minimal" | "medium" | "high";

export interface NanoBananaRequestInput {
  prompt: string;
  model?: string;
  aspectRatio?: ImageAspectRatio;
  resolution?: ImageResolution;
  thinkingLevel?: ThinkingLevel;
  referenceImages?: string[]; // Up to 14 base64 data URLs or HTTP URLs
  stylePreset?: string;
}

const STYLE_MODIFIERS: Record<string, string> = {
  none: "",
  photorealistic:
    "Editorial photography, natural lighting, medium format camera, realistic textures, crisp depth of field.",
  cinematic:
    "Cinematic film still, anamorphic lens, dramatic volumetric lighting, rich color grading, atmospheric mood.",
  product:
    "Commercial studio product photography, clean minimalist backdrop, precision rim lighting, ultra-sharp material fidelity.",
  illustration:
    "Refined editorial digital illustration, expressive brushwork, harmonious warm palette, crisp composition.",
  ui_design:
    "Clean modern interface design presentation, crisp typography, balanced spacing, high-DPI display clarity.",
};

export function composeStyledPrompt(prompt: string, stylePreset?: string): string {
  const trimmed = prompt.trim();
  const mod = stylePreset ? STYLE_MODIFIERS[stylePreset] : "";
  if (!mod) return trimmed;
  return `${trimmed}\n\nVisual style: ${mod}`;
}

export function buildOpenRouterNanoBananaBody(input: NanoBananaRequestInput) {
  const model = input.model || "google/gemini-nano-banana-2.1";
  const refs = (input.referenceImages || []).slice(0, 14);
  const finalPrompt = composeStyledPrompt(input.prompt, input.stylePreset);

  const contentParts: Array<
    | { type: "image_url"; image_url: { url: string } }
    | { type: "text"; text: string }
  > = [
    ...refs.map((url) => ({
      type: "image_url" as const,
      image_url: { url },
    })),
    {
      type: "text" as const,
      text: finalPrompt,
    },
  ];

  const body: Record<string, unknown> = {
    model,
    modalities: ["image", "text"],
    messages: [
      {
        role: "user",
        content: contentParts,
      },
    ],
    image_config: {
      aspect_ratio: input.aspectRatio || "1:1",
      image_size: input.resolution || "1K",
    },
  };

  if (input.thinkingLevel) {
    body.reasoning = {
      effort: input.thinkingLevel === "minimal" ? "low" : input.thinkingLevel,
    };
  }

  return body;
}

export function extractImagesFromOpenRouterResponse(data: unknown): {
  images: string[];
  captionText: string;
} {
  const images: string[] = [];
  let captionText = "";

  if (!data || typeof data !== "object") {
    return { images, captionText };
  }

  const obj = data as Record<string, unknown>;

  // Case 1: /api/v1/images style { data: [{ url, b64_json }] }
  if (Array.isArray(obj.data)) {
    for (const item of obj.data) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (typeof rec.url === "string") images.push(rec.url);
        else if (typeof rec.b64_json === "string") {
          const mime = typeof rec.media_type === "string" ? rec.media_type : "image/png";
          images.push(`data:${mime};base64,${rec.b64_json}`);
        }
      }
    }
  }

  // Case 2: /api/v1/chat/completions style { choices: [{ message: { images: [...], content: ... } }] }
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as Record<string, unknown>;
    const msg = first?.message as Record<string, unknown> | undefined;
    if (msg) {
      if (typeof msg.content === "string") {
        captionText = msg.content;
        // Also check markdown data URLs if embedded
        const dataUrlMatches = msg.content.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g);
        if (dataUrlMatches) {
          images.push(...dataUrlMatches);
        }
      } else if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part && typeof part === "object") {
            const p = part as Record<string, unknown>;
            if (p.type === "text" && typeof p.text === "string") {
              captionText += p.text;
            } else if (p.type === "image_url" && p.image_url && typeof p.image_url === "object") {
              const u = (p.image_url as Record<string, unknown>).url;
              if (typeof u === "string") images.push(u);
            }
          }
        }
      }

      if (Array.isArray(msg.images)) {
        for (const img of msg.images) {
          if (typeof img === "string") {
            images.push(img);
          } else if (img && typeof img === "object") {
            const rec = img as Record<string, unknown>;
            if (typeof rec.url === "string") {
              images.push(rec.url);
            } else if (rec.image_url && typeof rec.image_url === "object") {
              const u = (rec.image_url as Record<string, unknown>).url;
              if (typeof u === "string") images.push(u);
            }
          }
        }
      }
    }
  }

  return {
    images: Array.from(new Set(images)),
    captionText: captionText.trim(),
  };
}
