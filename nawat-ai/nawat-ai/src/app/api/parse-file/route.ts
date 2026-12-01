import { NextRequest, NextResponse } from "next/server";
import { assertAuthenticatedRequest } from "@/lib/keys";
import { extractText } from "unpdf";

const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12MB limit for serverless safety

export async function POST(req: NextRequest) {
  const authed = await assertAuthenticatedRequest(req);
  if (!authed) {
    return NextResponse.json({ error: "غير مصرح بالدخول" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "لم يتم إرفاق ملف صالح" }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "حجم الملف يتجاوز الحد الأقصى المسموح (12 ميغابايت)" },
        { status: 413 }
      );
    }

    const name = file.name;
    const lower = name.toLowerCase();

    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      const arrayBuffer = await file.arrayBuffer();
      const { text, totalPages } = await extractText(new Uint8Array(arrayBuffer), {
        mergePages: true,
      });

      const cleaned = (typeof text === "string" ? text : String(text || "")).trim();
      return NextResponse.json({
        name,
        kind: "pdf",
        pages: totalPages || 1,
        content: cleaned.slice(0, 120_000),
        truncated: cleaned.length > 120_000,
      });
    }

    // Code / Markdown / CSV / JSON / Text files
    const rawText = await file.text();
    return NextResponse.json({
      name,
      kind: "text",
      lines: rawText.split("\n").length,
      content: rawText.slice(0, 120_000),
      truncated: rawText.length > 120_000,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "فشل قراءة الملف";
    return NextResponse.json(
      { error: `تعذر استخراج النص من الملف: ${message}` },
      { status: 500 }
    );
  }
}
