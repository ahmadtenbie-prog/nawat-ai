"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock, CloudUpload, Download, ExternalLink, Loader2, X } from "lucide-react";
import { buildApiKeyHeaders } from "@/lib/client-keys";

interface ActivityReport {
  enabled: boolean;
  today: string;
  todayMinutes: number;
  firstSeenAt?: number;
  lastSeenAt?: number;
  weekMinutes: number;
  days: Array<{ date: string; activeMinutes: number; firstSeenAt: number; lastSeenAt: number }>;
  assistantThreads: Array<{ id: string; title: string; updatedAt: string; totalTokens: number }>;
  assistantTasks: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: string;
    updatedAt: string;
  }>;
  assistantRefsCount: number;
}

interface AgendaTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string;
  assignedTo: string;
}

interface DailyReportModalProps {
  open: boolean;
  onClose: () => void;
  onGoToProjects: () => void;
}

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var folderName = data.folderName || "نواة ai";
  var folders = DriveApp.getFoldersByName(folderName);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
  var blob;
  if (data.fileBase64) {
    var bytes = Utilities.base64Decode(data.fileBase64);
    blob = Utilities.newBlob(bytes, data.mimeType || "application/octet-stream", data.fileName || "nawat-file");
  } else {
    blob = Utilities.newBlob(data.htmlContent || "", "text/html", (data.fileName || "report") + ".html");
  }
  var file = folder.createFile(blob);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, url: file.getUrl() }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} دقيقة`;
  return `${h} ساعة و ${m} دقيقة`;
}

function formatTime(ms?: number): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

export default function DailyReportModal({
  open,
  onClose,
  onGoToProjects,
}: DailyReportModalProps) {
  const [tab, setTab] = useState<"today" | "assistant">("today");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ActivityReport | null>(null);
  const [agendaTasks, setAgendaTasks] = useState<AgendaTask[]>([]);
  const [driveStatus, setDriveStatus] = useState<string>("");
  const [showScriptHelp, setShowScriptHelp] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [actRes, taskRes] = await Promise.all([
        fetch("/api/team/activity"),
        fetch("/api/team/tasks"),
      ]);
      if (actRes.ok) {
        setReport(await actRes.json());
      }
      if (taskRes.ok) {
        const td = await taskRes.json();
        const raw = Array.isArray(td?.tasks) ? td.tasks : [];
        const clean: AgendaTask[] = raw
          .filter((r: Record<string, unknown>) => {
            const id = String(r.id || "");
            return (
              !id.startsWith("ref-item-") &&
              !id.startsWith("activity-assistant-") &&
              !id.startsWith("project-board-") &&
              String(r.status) !== "done"
            );
          })
          .map((r: Record<string, unknown>) => ({
            id: String(r.id),
            title: String(r.title || "مهمة"),
            status: String(r.status || "todo"),
            priority: String(r.priority || "medium"),
            dueDate: String(r.due_date || ""),
            assignedTo: String(r.assigned_to || "assistant"),
          }));
        setAgendaTasks(clean);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    Promise.resolve().then(() => loadData());
  }, [open, loadData]);

  if (!open) return null;

  const today = report?.today || new Date().toISOString().slice(0, 10);
  const dueTodayOrOverdue = agendaTasks.filter(
    (t) => t.dueDate && t.dueDate <= today
  );
  const urgentOpen = agendaTasks.filter(
    (t) => t.priority === "high" && (!t.dueDate || t.dueDate > today)
  );
  const inProgressOpen = agendaTasks.filter(
    (t) => t.status === "in_progress" && t.priority !== "high" && (!t.dueDate || t.dueDate > today)
  );

  function buildReportHtml(): string {
    const rowsHtml = agendaTasks
      .map(
        (t) =>
          `<li><strong>${t.title}</strong> (${t.priority === "high" ? "عاجل" : t.priority === "medium" ? "متوسط" : "عادي"})${t.dueDate ? ` — موعد: ${t.dueDate}` : ""}</li>`
      )
      .join("");
    const threadsHtml = (report?.assistantThreads || [])
      .map((t) => `<li>${t.title}</li>`)
      .join("");

    return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>نواة ai - تقرير ${today}</title>
<style>body{font-family:Arial,sans-serif;line-height:1.8;padding:28px;color:#1e293b}h1{color:#c26d38}h2{border-bottom:1px solid #cbd5e1;padding-bottom:6px}</style>
</head><body>
<h1>نواة ai — التقرير اليومي (${today})</h1>
<h2>📅 مهام اليوم والمفتوحة (${agendaTasks.length})</h2>
<ul>${rowsHtml || "<li>لا توجد مهام مفتوحة</li>"}</ul>
<h2>👤 نشاط المساعدة</h2>
<p><strong>الوقت اليوم:</strong> ${formatDuration(report?.todayMinutes || 0)} | <strong>آخر 7 أيام:</strong> ${formatDuration(report?.weekMinutes || 0)}</p>
<p><strong>المحادثات (${report?.assistantThreads.length || 0}):</strong></p>
<ul>${threadsHtml || "<li>لا يوجد</li>"}</ul>
<p><strong>المراجع المضافة:</strong> ${report?.assistantRefsCount || 0}</p>
</body></html>`;
  }

  function handleDownloadForDrive() {
    const html = buildReportHtml();
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `نواة ai - تقرير ${today}.html`;
    a.click();
    URL.revokeObjectURL(url);
    setDriveStatus("✅ تم تنزيل ملف التقرير — تقدر تسحبه مباشرة لمجلد «نواة ai» في Google Drive.");
  }

  async function handleSaveToDrive() {
    setDriveStatus("جاري الحفظ في Google Drive...");
    try {
      const res = await fetch("/api/reports/drive", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          folderName: "نواة ai",
          fileName: `نواة ai - تقرير ${today}`,
          htmlContent: buildReportHtml(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!data.configured) {
        setShowScriptHelp(true);
        setDriveStatus("⚠️ للرفع التلقائي بنقرة واحدة، اربط GOOGLE_DRIVE_WEBHOOK_URL (أو استخدم زر التنزيل لـ Drive بالأسفل).");
        return;
      }
      if (!res.ok || !data.ok) {
        setDriveStatus(`⚠️ ${data.error || "تعذر الحفظ في Drive"}`);
        return;
      }
      setDriveStatus("✅ تم حفظ التقرير في مجلد «نواة ai» على Google Drive!");
    } catch {
      setDriveStatus("⚠️ تعذر الاتصال بالخادم.");
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(10, 12, 16, 0.72)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 120,
        padding: "16px",
        direction: "rtl",
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: "700px",
          maxHeight: "88vh",
          overflowY: "auto",
          padding: "20px 22px",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "14px",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
            📊 ملخص اليوم وتقرير النشاط ({today})
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setTab("today")}
            className={tab === "today" ? "btn btn-primary" : "btn btn-surface"}
            style={{ fontSize: "13px" }}
          >
            <CalendarDays size={15} />
            <span>📅 شو عندي اليوم ({agendaTasks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("assistant")}
            className={tab === "assistant" ? "btn btn-primary" : "btn btn-surface"}
            style={{ fontSize: "13px" }}
          >
            <Clock size={15} />
            <span>👤 تقرير المساعدة والوقت</span>
          </button>
        </div>

        {loading ? (
          <div style={{ padding: "28px", textAlign: "center", color: "var(--text-muted)" }}>
            <Loader2 size={20} className="animate-spin" style={{ display: "inline-block" }} />
            <div style={{ marginTop: "8px", fontSize: "13px" }}>جاري تجميع التقرير...</div>
          </div>
        ) : tab === "today" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div className="card" style={{ padding: "12px 14px", background: "var(--bg-elevated)" }}>
              <div style={{ fontWeight: 700, fontSize: "13.5px", marginBottom: "8px", color: "var(--accent)" }}>
                ⏰ مستحق اليوم أو متأخر ({dueTodayOrOverdue.length})
              </div>
              {dueTodayOrOverdue.length === 0 ? (
                <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                  ما في مهام مستحقة اليوم.
                </div>
              ) : (
                dueTodayOrOverdue.map((t) => (
                  <div key={t.id} style={{ fontSize: "13px", padding: "4px 0" }}>
                    • <strong>{t.title}</strong> ({t.dueDate})
                  </div>
                ))
              )}
            </div>

            <div className="card" style={{ padding: "12px 14px", background: "var(--bg-elevated)" }}>
              <div style={{ fontWeight: 700, fontSize: "13.5px", marginBottom: "8px", color: "#fca5a5" }}>
                🔴 مهام عاجلة مفتوحة ({urgentOpen.length})
              </div>
              {urgentOpen.length === 0 ? (
                <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                  لا توجد مهام عاجلة غير مغلقة.
                </div>
              ) : (
                urgentOpen.map((t) => (
                  <div key={t.id} style={{ fontSize: "13px", padding: "4px 0" }}>
                    • {t.title}
                  </div>
                ))
              )}
            </div>

            <div className="card" style={{ padding: "12px 14px", background: "var(--bg-elevated)" }}>
              <div style={{ fontWeight: 700, fontSize: "13.5px", marginBottom: "8px", color: "#93c5fd" }}>
                🔄 قيد التنفيذ حالياً ({inProgressOpen.length})
              </div>
              {inProgressOpen.length === 0 ? (
                <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                  لا توجد مهام قيد التنفيذ.
                </div>
              ) : (
                inProgressOpen.map((t) => (
                  <div key={t.id} style={{ fontSize: "13px", padding: "4px 0" }}>
                    • {t.title}
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              className="btn btn-surface"
              onClick={() => {
                onClose();
                onGoToProjects();
              }}
              style={{ alignSelf: "flex-start" }}
            >
              فتح لوحة المشاريع والمهام ←
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "10px",
              }}
            >
              <div className="card" style={{ padding: "12px", background: "var(--bg-elevated)" }}>
                <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>الوقت اليوم</div>
                <div style={{ fontSize: "16px", fontWeight: 700, color: "var(--accent)" }}>
                  {formatDuration(report?.todayMinutes || 0)}
                </div>
                <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "4px" }}>
                  أول دخول: {formatTime(report?.firstSeenAt)} · آخر نشاط: {formatTime(report?.lastSeenAt)}
                </div>
              </div>
              <div className="card" style={{ padding: "12px", background: "var(--bg-elevated)" }}>
                <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>مجموع آخر 7 أيام</div>
                <div style={{ fontSize: "16px", fontWeight: 700 }}>
                  {formatDuration(report?.weekMinutes || 0)}
                </div>
              </div>
              <div className="card" style={{ padding: "12px", background: "var(--bg-elevated)" }}>
                <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>إنجازاتها</div>
                <div style={{ fontSize: "13.5px", fontWeight: 600 }}>
                  {report?.assistantThreads.length || 0} محادثات · {report?.assistantTasks.length || 0} مهام ·{" "}
                  {report?.assistantRefsCount || 0} مراجع
                </div>
              </div>
            </div>

            {report && report.assistantThreads.length > 0 && (
              <div className="card" style={{ padding: "12px 14px", background: "var(--bg-elevated)" }}>
                <div style={{ fontWeight: 700, fontSize: "13px", marginBottom: "6px" }}>
                  💬 آخر محادثات المساعدة (معاينة صامتة — لا تعلم بها):
                </div>
                {report.assistantThreads.slice(0, 8).map((t) => (
                  <div key={t.id} style={{ fontSize: "12.5px", color: "var(--text-secondary)", padding: "2px 0" }}>
                    • {t.title}
                  </div>
                ))}
              </div>
            )}

            {report && report.days.length > 0 && (
              <div className="card" style={{ padding: "12px 14px", background: "var(--bg-elevated)" }}>
                <div style={{ fontWeight: 700, fontSize: "13px", marginBottom: "6px" }}>
                  📆 سجل الأيام الماضية:
                </div>
                {report.days.slice(0, 7).map((d) => (
                  <div key={d.date} style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                    • {d.date}: <strong>{formatDuration(d.activeMinutes)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Google Drive Export Section */}
        <div
          style={{
            marginTop: "18px",
            paddingTop: "14px",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveToDrive}
              style={{ fontSize: "12.5px" }}
            >
              <CloudUpload size={15} />
              <span>☁️ حفظ التقرير في Drive (نواة ai)</span>
            </button>

            <button
              type="button"
              className="btn btn-surface"
              onClick={handleDownloadForDrive}
              style={{ fontSize: "12.5px" }}
            >
              <Download size={15} />
              <span>📥 تنزيل لرفعه لـ Drive</span>
            </button>

            <a
              href="https://drive.google.com/drive/my-drive"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-surface"
              style={{
                fontSize: "12.5px",
                textDecoration: "none",
              }}
            >
              <ExternalLink size={14} />
              <span>فتح Google Drive</span>
            </a>
          </div>

          {driveStatus && (
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>{driveStatus}</div>
          )}

          {showScriptHelp && (
            <div
              className="card"
              style={{
                padding: "10px 12px",
                background: "var(--bg-code)",
                fontSize: "12px",
                lineHeight: 1.7,
              }}
            >
              <div>لتفعيل الحفظ التلقائي بمجلد <strong>«نواة ai»</strong> في Google Drive:</div>
              <div>1. افتح script.google.com ← New Project ← الصق هاد الكود ← Deploy as Web App (Anyone):</div>
              <pre
                dir="ltr"
                style={{
                  background: "#0d1015",
                  padding: "8px",
                  borderRadius: "6px",
                  overflowX: "auto",
                  fontSize: "11px",
                  margin: "6px 0",
                }}
              >
                {APPS_SCRIPT_SNIPPET}
              </pre>
              <div>2. حط رابط الـ Web App بمتغير البيئة <code>GOOGLE_DRIVE_WEBHOOK_URL</code> في Vercel واعمل Redeploy.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
