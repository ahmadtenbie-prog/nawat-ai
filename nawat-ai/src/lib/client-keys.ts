export interface LocalCustomKeys {
  openrouterKey: string;
  anthropicKey: string;
  geminiKey: string;
  falKey: string;
  driveWebhookUrl?: string;
}

const STORAGE_KEY = "ai_studio_owner_keys_v1";

export function loadOwnerCustomKeys(): LocalCustomKeys {
  if (typeof window === "undefined") {
    return { openrouterKey: "", anthropicKey: "", geminiKey: "", falKey: "", driveWebhookUrl: "" };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { openrouterKey: "", anthropicKey: "", geminiKey: "", falKey: "", driveWebhookUrl: "" };
    }
    const parsed = JSON.parse(raw);
    return {
      openrouterKey: parsed.openrouterKey || "",
      anthropicKey: parsed.anthropicKey || "",
      geminiKey: parsed.geminiKey || "",
      falKey: parsed.falKey || "",
      driveWebhookUrl: parsed.driveWebhookUrl || "",
    };
  } catch {
    return { openrouterKey: "", anthropicKey: "", geminiKey: "", falKey: "", driveWebhookUrl: "" };
  }
}

export function saveOwnerCustomKeys(keys: LocalCustomKeys): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
}

export function buildApiKeyHeaders(): Record<string, string> {
  const keys = loadOwnerCustomKeys();
  const headers: Record<string, string> = {};
  if (keys.openrouterKey) headers["x-custom-openrouter-key"] = keys.openrouterKey;
  if (keys.anthropicKey) headers["x-custom-anthropic-key"] = keys.anthropicKey;
  if (keys.geminiKey) headers["x-custom-gemini-key"] = keys.geminiKey;
  if (keys.falKey) headers["x-custom-fal-key"] = keys.falKey;
  if (keys.driveWebhookUrl) headers["x-drive-webhook"] = keys.driveWebhookUrl;
  return headers;
}
