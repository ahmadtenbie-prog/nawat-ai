export interface ModelOption {
  id: string;
  label: string;
  shortLabel: string;
  provider: "Smart Router" | "Anthropic" | "OpenAI" | "Google" | "DeepSeek";
  descriptionAr: string;
  tier: "auto" | "fast" | "flagship" | "reasoning" | "image";
  inputPer1M: number;
  outputPer1M: number;
  supportsVision: boolean;
  supportsCaching?: boolean;
}

export const CHAT_MODELS: ModelOption[] = [
  {
    id: "auto",
    label: "التوجيه الذكي الموفّر (Auto Smart Router)",
    shortLabel: "تلقائي ذكي",
    provider: "Smart Router",
    descriptionAr:
      "يختار تلقائياً بين Claude Haiku 5.5 السريع للمهام الخفيفة و Claude Sonnet 5.5 للكود والتحليل لتوفير التكلفة.",
    tier: "auto",
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    supportsVision: true,
    supportsCaching: true,
  },
  {
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5 (الأحدث للبرمجة والكتابة)",
    shortLabel: "Claude Sonnet 5.5",
    provider: "Anthropic",
    descriptionAr: "أقوى توازن بين الذكاء الفائق والسرعة وكتابة الكود الاحترافي مع دعم Prompt Caching.",
    tier: "flagship",
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    supportsVision: true,
    supportsCaching: true,
  },
  {
    id: "anthropic/claude-opus-5.5",
    label: "Claude Opus 5.5 (للمهام المعقدة والمعمارية)",
    shortLabel: "Claude Opus 5.5",
    provider: "Anthropic",
    descriptionAr: "أعلى قدرة استنتاجية وهندسية للمشاريع الضخمة والمسائل الصعبة.",
    tier: "flagship",
    inputPer1M: 5.0,
    outputPer1M: 25.0,
    supportsVision: true,
    supportsCaching: true,
  },
  {
    id: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5 (فائق السرعة واقتصادي)",
    shortLabel: "Claude Haiku 5.5",
    provider: "Anthropic",
    descriptionAr: "مثالي للأسئلة اليومية والترجمة والتلخيص بتكلفة شبه معدومة.",
    tier: "fast",
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    supportsVision: true,
    supportsCaching: true,
  },
  {
    id: "openai/gpt-5.3-codex",
    label: "OpenAI GPT-5.3 Codex (وكيل الكود والهندسة)",
    shortLabel: "GPT-5.3 Codex",
    provider: "OpenAI",
    descriptionAr: "مخصص لهندسة البرمجيات وتصحيح الأخطاء وبناء المشاريع المتكاملة.",
    tier: "flagship",
    inputPer1M: 1.75,
    outputPer1M: 14.0,
    supportsVision: true,
  },
  {
    id: "deepseek/deepseek-v4.1-flash",
    label: "DeepSeek V4.1 Flash (سريع واقتصادي جداً)",
    shortLabel: "DeepSeek V4.1",
    provider: "DeepSeek",
    descriptionAr: "أداء ممتاز وسرعة عالية جداً بسعر منخفض.",
    tier: "reasoning",
    inputPer1M: 0.3,
    outputPer1M: 1.2,
    supportsVision: false,
  },
  {
    id: "google/gemini-nano-banana-2.1",
    label: "Nano Banana 2.1 (توليد وتعديل الصور بالمحادثة)",
    shortLabel: "Nano Banana 2.1",
    provider: "Google",
    descriptionAr: "ارسم صوراً جديدة أو ارفع صورة واطلب تعديلها مباشرة داخل المحادثة.",
    tier: "image",
    inputPer1M: 1.5,
    outputPer1M: 30.0,
    supportsVision: true,
  },
];

export interface ImageModelOption {
  id: string;
  label: string;
  providerLabel: string;
  badge: string;
  supportsEdit: boolean;
  supportsResolution: boolean;
  supportsThinking: boolean;
  estimatedCostLabel: string;
}

export const IMAGE_MODELS: ImageModelOption[] = [
  {
    id: "google/gemini-nano-banana-2.1",
    label: "Nano Banana 2.1 (موصى به)",
    providerLabel: "OpenRouter / Gemini / fal",
    badge: "الأحدث 2.1",
    supportsEdit: true,
    supportsResolution: true,
    supportsThinking: true,
    estimatedCostLabel: "~$0.036 للصورة (1K)",
  },
  {
    id: "google/gemini-3-pro-image",
    label: "Nano Banana Pro (Gemini 3 Pro Image)",
    providerLabel: "OpenRouter",
    badge: "دقة الطباعة",
    supportsEdit: true,
    supportsResolution: true,
    supportsThinking: false,
    estimatedCostLabel: "~$0.06 للصورة",
  },
  {
    id: "fal-ai/flux/schnell",
    label: "Flux Schnell (سريع واقتصادي عبر fal.ai)",
    providerLabel: "fal.ai",
    badge: "أقل من سنت",
    supportsEdit: false,
    supportsResolution: false,
    supportsThinking: false,
    estimatedCostLabel: "~$0.003 للصورة",
  },
];

const COMPLEX_CODE_REGEX =
  /(```|function\s+|class\s+|import\s+|export\s+|async\s+|await\s+|SELECT\s+|CREATE\s+TABLE|docker|kubernetes|nextjs|react|python|typescript|خوارزمية|معمارية|برمج|كود|تطبيق|موقع|بايثون|أصلح|خطأ|bug|refactor|debug|architecture)/i;

const IMAGE_INTENT_REGEX =
  /^(ارسم|صمم صورة|ولد صورة|انشئ صورة|رندر|generate an? image|draw |render an? image)/i;

export function resolveSmartModel(params: {
  requestedModel: string;
  promptText: string;
  hasImages: boolean;
  hasLargeAttachment: boolean;
}): { resolvedModel: string; reasonAr: string } {
  const { requestedModel, promptText, hasImages, hasLargeAttachment } = params;

  if (requestedModel && requestedModel !== "auto") {
    const found = CHAT_MODELS.find((m) => m.id === requestedModel);
    return {
      resolvedModel: requestedModel,
      reasonAr: found ? found.shortLabel : requestedModel,
    };
  }

  if (IMAGE_INTENT_REGEX.test(promptText.trim())) {
    return {
      resolvedModel: "google/gemini-nano-banana-2.1",
      reasonAr: "تم التحويل تلقائياً لـ Nano Banana 2.1 لطلب رسم صورة",
    };
  }

  if (
    COMPLEX_CODE_REGEX.test(promptText) ||
    promptText.length > 700 ||
    hasLargeAttachment
  ) {
    return {
      resolvedModel: "anthropic/claude-sonnet-5.5",
      reasonAr: "تم اختيار Claude Sonnet 5.5 تلقائياً (مهمة برمجية / تحليل عميق)",
    };
  }

  if (hasImages) {
    return {
      resolvedModel: "anthropic/claude-haiku-5.5",
      reasonAr: "تم اختيار Claude Haiku 5.5 لتحليل الصورة بتكلفة منخفضة",
    };
  }

  return {
    resolvedModel: "anthropic/claude-haiku-5.5",
    reasonAr: "تم اختيار Claude Haiku 5.5 السريع لتوفير التكلفة",
  };
}

export function estimateTurnCostUsd(
  modelId: string,
  inputChars: number,
  outputChars: number
): number {
  const model =
    CHAT_MODELS.find((m) => m.id === modelId) || CHAT_MODELS[0];
  const inTokens = Math.ceil(inputChars / 3.8);
  const outTokens = Math.ceil(outputChars / 3.8);
  return (
    (inTokens / 1_000_000) * model.inputPer1M +
    (outTokens / 1_000_000) * model.outputPer1M
  );
}
