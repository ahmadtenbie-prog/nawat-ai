export interface CustomAssistant {
  id: string;
  name: string;
  specialty: string;
  icon: string;
  systemPrompt: string;
  model: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = "nawat_custom_assistants_v1";

export const ASSISTANT_ICONS = ["🤖", "🏛️", "📝", "💻", "🎨", "📊", "🔍", "📚"];

export function loadCustomAssistants(): CustomAssistant[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomAssistant(assistant: CustomAssistant): CustomAssistant[] {
  const list = loadCustomAssistants();
  const idx = list.findIndex((a) => a.id === assistant.id);
  const next =
    idx >= 0
      ? list.map((a) => (a.id === assistant.id ? assistant : a))
      : [assistant, ...list];
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function deleteCustomAssistant(id: string): CustomAssistant[] {
  const next = loadCustomAssistants().filter((a) => a.id !== id);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}
