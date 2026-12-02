import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSessionRole } from "@/lib/auth";
import { isValidHttpUrl } from "@/lib/references";

const MAX_REMOTE_BYTES = 15 * 1024 * 1024; // 15 MB

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 120) || "nawat-file";
}

function buildReferenceHtmlCard(params: {
  title: string;
  url: string;
  note?: string;
  source?: string;
}): string {
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${params.title}</title>
<style>body{font-family:Arial,sans-serif;padding:28px;color:#1e293b;line-height:1.8}a{color:#c26d38;word-break:break-all}</style>
</head><body>
<h1>${params.title}</h1>
${params.source ? `<p><strong>المصدر:</strong> ${params.source}</p>` : ""}
${params.note ? `<p><strong>ملاحظة:</strong> ${params.note}</p>` : ""}
<p><strong>الرابط المباشر:</strong> <a href="${params.url}" target="_blank" rel="noopener noreferrer">${params.url}</a></p>
</body></html>`;
}

export async function POST(req: NextRequest) {
  const role = await getSessionRole(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!role) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const headerWebhook = (req.headers.get("x-drive-webhook") || "").trim();
  const webhookUrl = headerWebhook || (process.env.GOOGLE_DRIVE_WEBHOOK_URL || "").trim();

  if (!webhookUrl) {
    return NextResponse.json({
      configured: false,
      error: "رابط Google Drive Webhook غير مضبوط بعد (أضفه في الإعدادات أو Vercel)",
    });
  }

  try {
    const body = (await req.json()) as {
      sourceUrl?: string;
      title?: string;
      note?: string;
      source?: string;
      fileName?: string;
      folderName?: string;
      htmlContent?: string;
      fileBase64?: string;
      mimeType?: string;
    };

    const folderName = (body.folderName || "نواة ai").trim();
    const title = (body.title || body.fileName || "مرجع نواة AI").trim();
    let fileName = sanitizeFilename(body.fileName || title);
    let htmlContent = body.htmlContent || "";
    let fileBase64 = body.fileBase64 || "";
    let mimeType = body.mimeType || "";

    // If a remote sourceUrl was provided, try to fetch the file directly (e.g. PDF / image / doc)
    if (body.sourceUrl && isValidHttpUrl(body.sourceUrl) && !fileBase64 && !htmlContent) {
      let fetchedBinary = false;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        const remoteRes = await fetch(body.sourceUrl, {
          signal: controller.signal,
          headers: { "User-Agent": "NawatAI-DriveSync/1.0" },
        });
        clearTimeout(timeout);

        if (remoteRes.ok) {
          const ct = (remoteRes.headers.get("content-type") || "").toLowerCase();
          const isBinaryFile =
            ct.includes("application/pdf") ||
            ct.startsWith("image/") ||
            ct.includes("application/zip") ||
            ct.includes("application/vnd.") ||
            ct.includes("application/msword") ||
            ct.includes("application/octet-stream");

          if (isBinaryFile) {
            const buf = await remoteRes.arrayBuffer();
            if (buf.byteLength > 0 && buf.byteLength <= MAX_REMOTE_BYTES) {
              fileBase64 = Buffer.from(buf).toString("base64");
              mimeType = ct.split(";")[0].trim() || "application/octet-stream";
              if (mimeType === "application/pdf" && !fileName.toLowerCase().endsWith(".pdf")) {
                fileName = `${fileName}.pdf`;
              }
              fetchedBinary = true;
            }
          }
        }
      } catch {
        // Remote server blocked or timed out; fall back to HTML reference card
      }

      if (!fetchedBinary) {
        htmlContent = buildReferenceHtmlCard({
          title,
          url: body.sourceUrl,
          note: body.note,
          source: body.source,
        });
      }
    }

    const drivePayload: Record<string, string> = {
      folderName,
      fileName,
    };
    if (fileBase64) {
      drivePayload.fileBase64 = fileBase64;
      drivePayload.mimeType = mimeType || "application/octet-stream";
    } else {
      drivePayload.htmlContent = htmlContent;
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(drivePayload),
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
      uploadedAs: fileBase64 ? "file" : "html",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر الإرسال إلى Google Drive";
    return NextResponse.json({ configured: true, ok: false, error: message }, { status: 500 });
  }
}
