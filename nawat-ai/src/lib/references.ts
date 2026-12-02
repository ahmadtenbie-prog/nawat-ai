import { nowMs } from "./id";

export type ReferenceCategory = "books" | "graduation" | "other";

export interface SavedReference {
  id: string;
  title: string;
  url: string;
  category: ReferenceCategory;
  language: string;
  country: string;
  source: string;
  note: string;
  favorite: boolean;
  createdBy: "owner" | "assistant";
  updatedAt: number;
}

export const REF_ID_PREFIX = "ref-item-";
const REF_META_NOTE_ID = "__ref_meta__";

export function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function packReferencePayload(ref: SavedReference) {
  return {
    id: ref.id.startsWith(REF_ID_PREFIX) ? ref.id : `${REF_ID_PREFIX}${ref.id}`,
    title: ref.title.slice(0, 200),
    description: ref.url.slice(0, 2000),
    status: "todo" as const,
    priority: ref.favorite ? ("high" as const) : ("medium" as const),
    assigned_to: "owner" as const,
    due_date: ref.category,
    notes: [
      {
        id: REF_META_NOTE_ID,
        author: ref.createdBy,
        text: JSON.stringify({
          language: ref.language,
          country: ref.country,
          source: ref.source,
          note: ref.note,
          favorite: ref.favorite,
          category: ref.category,
        }),
        createdAt: ref.updatedAt || nowMs(),
      },
    ],
    created_by: ref.createdBy,
  };
}

export function unpackReferenceRows(
  rows: Array<Record<string, unknown>>
): SavedReference[] {
  const out: SavedReference[] = [];
  for (const row of rows) {
    const id = String(row.id || "");
    if (!id.startsWith(REF_ID_PREFIX)) continue;
    const url = String(row.description || "").trim();
    if (!isValidHttpUrl(url)) continue;

    const rawNotes = Array.isArray(row.notes)
      ? (row.notes as Array<{ id?: string; text?: string }>)
      : [];
    const metaNote = rawNotes.find((n) => n.id === REF_META_NOTE_ID);
    let meta: {
      language?: string;
      country?: string;
      source?: string;
      note?: string;
      favorite?: boolean;
      category?: ReferenceCategory;
    } = {};
    if (metaNote?.text) {
      try {
        meta = JSON.parse(metaNote.text);
      } catch {
        meta = {};
      }
    }

    const catRaw = meta.category || String(row.due_date || "other");
    const category: ReferenceCategory =
      catRaw === "books" || catRaw === "graduation" ? catRaw : "other";

    out.push({
      id,
      title: String(row.title || extractDomain(url) || "مرجع معماري"),
      url,
      category,
      language: String(meta.language || ""),
      country: String(meta.country || ""),
      source: String(meta.source || extractDomain(url)),
      note: String(meta.note || ""),
      favorite: Boolean(meta.favorite ?? row.priority === "high"),
      createdBy: row.created_by === "assistant" ? "assistant" : "owner",
      updatedAt: row.updated_at
        ? new Date(String(row.updated_at)).getTime()
        : nowMs(),
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}
