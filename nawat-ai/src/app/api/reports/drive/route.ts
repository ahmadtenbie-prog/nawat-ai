import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (role !== "owner") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const headerWebhook = (req.headers.get("x-drive-webhook") || "").trim();
  const webhookUrl = headerWebhook || (process.env.GOOGLE_DRIVE_WEBHOOK_URL || "").trim();
  if (!webhookUrl) {
    return NextResponse.json({
      configured: false,
      error: "GOOGLE_DRIVE_WEBHOOK_URL غير مضبوط في الإعدادات أو Vercel بعد",
    });
  }

  try {
    const body = (await req.json()) as {
      fileName?: string;
      htmlContent?: string;
      folderName?: string;
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folderName: body.folderName || "نواة ai",
        fileName: body.fileName || `تقرير نواة ai - ${new Date().toISOString().slice(0, 10)}`,
        htmlContent: body.htmlContent || "",
      }),
    });

    if (!res.ok) {
      const txt = (await res.text()).slice(0, 180);
      return NextResponse.json(
        { configured: true, ok: false, error: `خطأ من Google Drive (${res.status}): ${txt}` },
        { status: 502 }
      );
    }

    const data = await res.json().catch(() => ({}));
    return NextResponse.json({
      configured: true,
      ok: true,
      url: data?.url || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر الإرسال إلى Google Drive";
    return NextResponse.json({ configured: true, ok: false, error: message }, { status: 500 });
  }
}
