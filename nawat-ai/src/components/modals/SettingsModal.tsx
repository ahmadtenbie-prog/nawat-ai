"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X,
  CheckCircle2,
  KeyRound,
  Download,
  Upload,
  Cloud,
  Shield,
} from "lucide-react";
import {
  LocalCustomKeys,
  buildApiKeyHeaders,
  loadOwnerCustomKeys,
  saveOwnerCustomKeys,
} from "@/lib/client-keys";
import { exportStudioBackup, importStudioBackup } from "@/lib/storage";

interface OpenRouterUsageSummary {
  usage: number;
  limit: number | null;
  limitRemaining: number | null;
  limitReset: string | null;
  label?: string;
}

interface ServerStatus {
  hasServerOpenRouter: boolean;
  hasServerAnthropic: boolean;
  hasServerGemini: boolean;
  hasServerFal: boolean;
  hasAssistantPassword?: boolean;
  hasSupabase?: boolean;
  isDefaultPassword: boolean;
  openRouterUsage?: OpenRouterUsageSummary | null;
  supabaseDiag?: {
    ok: boolean;
    host: string;
    keyType: string;
    tables: Record<string, string>;
    hints: string[];
  } | null;
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onKeysUpdated: () => void;
  onBackupRestored: () => void;
}

export default function SettingsModal({
  open,
  onClose,
  onKeysUpdated,
  onBackupRestored,
}: SettingsModalProps) {
  const [keys, setKeys] = useState<LocalCustomKeys>(() => loadOwnerCustomKeys());
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchStatusAndUsage = React.useCallback(async () => {
    setLoadingUsage(true);
    try {
      const r = await fetch("/api/status?usage=1", {
        headers: buildApiKeyHeaders(),
      });
      if (r.ok) {
        const d = await r.json();
        setStatus(d);
      }
    } catch {
      // ignore
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/status?usage=1", { headers: buildApiKeyHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setStatus(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveOwnerCustomKeys(keys);
    onKeysUpdated();
    setSavedNotice("تم حفظ المفاتيح محلياً بنجاح وتفعيل الاتصال الحي!");
  }

  async function handleExportBackup() {
    const json = await exportStudioBackup();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nawat-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const counts = await importStudioBackup(text);
      setSavedNotice(
        `تمت استعادة النسخة الاحتياطية (${counts.threads} محادثة، ${counts.projects} مشروع، ${counts.images} صورة)`
      );
      onBackupRestored();
    } catch {
      setSavedNotice("ملف النسخة الاحتياطية غير صالح.");
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "18px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <KeyRound size={20} style={{ color: "var(--accent)" }} />
            <h2 id="settings-modal-title" style={{ fontSize: "18px", fontWeight: 700 }}>
              إعدادات المفاتيح والنسخ الاحتياطي والرفع السحابي
            </h2>
          </div>
          <button
            id="close-settings-modal-btn"
            className="icon-btn"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={18} />
          </button>
        </div>

        {/* Live OpenRouter Usage & Assistant Status */}
        <div
          style={{
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-sm)",
            padding: "14px",
            marginBottom: "14px",
            fontSize: "13px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "10px",
              gap: "8px",
            }}
          >
            <strong style={{ fontSize: "14px", color: "var(--text-primary)" }}>
              📊 رصيد واستهلاك OpenRouter
            </strong>
            <button
              type="button"
              className="btn btn-surface"
              style={{ fontSize: "11.5px", padding: "4px 10px" }}
              onClick={fetchStatusAndUsage}
              disabled={loadingUsage}
            >
              {loadingUsage ? "جاري التحديث..." : "🔄 تحديث الرصيد"}
            </button>
          </div>

          {status?.openRouterUsage ? (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: "8px",
                  marginBottom: "10px",
                }}
              >
                <div
                  style={{
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>المُستهلك</div>
                  <div dir="ltr" style={{ fontSize: "15px", fontWeight: 700, color: "var(--accent)" }}>
                    ${status.openRouterUsage.usage.toFixed(4)}
                  </div>
                </div>
                <div
                  style={{
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>المتبقي من السقف</div>
                  <div dir="ltr" style={{ fontSize: "15px", fontWeight: 700, color: "#86efac" }}>
                    {status.openRouterUsage.limitRemaining != null
                      ? `$${status.openRouterUsage.limitRemaining.toFixed(4)}`
                      : "غير محدود"}
                  </div>
                </div>
                <div
                  style={{
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>السقف / التجديد</div>
                  <div dir="ltr" style={{ fontSize: "14px", fontWeight: 700 }}>
                    {status.openRouterUsage.limit != null
                      ? `$${status.openRouterUsage.limit.toFixed(2)}`
                      : "—"}
                    {status.openRouterUsage.limitReset
                      ? ` (${
                          status.openRouterUsage.limitReset === "monthly"
                            ? "شهري"
                            : status.openRouterUsage.limitReset === "weekly"
                              ? "أسبوعي"
                              : status.openRouterUsage.limitReset === "daily"
                                ? "يومي"
                                : status.openRouterUsage.limitReset
                        })`
                      : ""}
                  </div>
                </div>
              </div>
              {status.openRouterUsage.limit != null && status.openRouterUsage.limit > 0 && (
                <div
                  style={{
                    width: "100%",
                    height: "7px",
                    borderRadius: "999px",
                    background: "var(--bg-surface)",
                    overflow: "hidden",
                    marginBottom: "10px",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(
                        100,
                        (status.openRouterUsage.usage / status.openRouterUsage.limit) * 100
                      ).toFixed(1)}%`,
                      height: "100%",
                      background: "linear-gradient(90deg, #e5854b, #facc15)",
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <p style={{ fontSize: "12.5px", color: "var(--text-muted)", marginBottom: "10px" }}>
              {loadingUsage
                ? "جاري جلب الرصيد المباشر من OpenRouter..."
                : "تأكد من إضافة مفتاح OpenRouter صالح في Vercel أو بالأسفل لعرض الاستهلاك والمتبقي."}
            </p>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: "8px",
              borderTop: "1px solid var(--border-subtle)",
              fontSize: "12px",
            }}
          >
            <span>👤 حالة دخول المساعدة (`ASSISTANT_PASSWORD`):</span>
            {status?.hasAssistantPassword ? (
              <span className="badge-success" style={{ padding: "2px 8px" }}>
                ✅ مفعّل وجاهز
              </span>
            ) : (
              <span className="badge-gold" style={{ padding: "2px 8px" }}>
                ⚠️ غير مضبوط في Vercel (أضفه ثم اعمل Redeploy)
              </span>
            )}
          </div>

          {status?.supabaseDiag && (
            <div
              style={{
                marginTop: "10px",
                paddingTop: "8px",
                borderTop: "1px solid var(--border-subtle)",
                fontSize: "12px",
                lineHeight: 1.7,
                direction: "rtl",
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: "4px" }}>
                🗄️ فحص Supabase:{" "}
                {status.supabaseDiag.ok ? (
                  <span className="badge-success" style={{ padding: "2px 8px" }}>شغّال ✅</span>
                ) : (
                  <span className="badge-gold" style={{ padding: "2px 8px" }}>فيه مشكلة ⚠️</span>
                )}
              </div>
              <div style={{ color: "var(--text-muted)", direction: "ltr", textAlign: "left" }}>
                {status.supabaseDiag.host || "—"} · key: {status.supabaseDiag.keyType || "—"}
              </div>
              {Object.entries(status.supabaseDiag.tables).map(([t, v]) => (
                <div key={t} style={{ direction: "ltr", textAlign: "left", color: v === "OK" ? "#4ade80" : "#f87171" }}>
                  {t}: {v}
                </div>
              ))}
              {status.supabaseDiag.hints.map((h) => (
                <div key={h} style={{ marginTop: "4px" }}>👉 {h}</div>
              ))}
            </div>
          )}
        </div>

        <div
          style={{
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-sm)",
            padding: "13px 14px",
            marginBottom: "18px",
            fontSize: "13px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "7px", fontWeight: 600, marginBottom: "5px" }}>
            <Shield size={15} style={{ color: "var(--accent)" }} />
            <span>مفتاح واحد يكفي لكل شيء!</span>
          </div>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
            مفتاح <code dir="ltr">OPENROUTER_API_KEY</code> وحده يشغّل <strong>Claude Sonnet / Opus</strong> +{" "}
            <strong>Codex</strong> + <strong>Nano Banana 2.1</strong> معاً من نفس الرصيد. عند الرفع على{" "}
            <strong>Vercel</strong>، أضفه في <em>Environment Variables</em> ليبقى مخفياً 100% على السيرفر، أو ضعه هنا للتجربة الفورية.
          </p>
        </div>

        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div className="field-group">
            <label htmlFor="openrouter-key-input" className="field-label">
              <span>مفتاح OpenRouter الموحد (موصى به للكل)</span>
              {status?.hasServerOpenRouter && (
                <span className="badge-success">مفعّل على السيرفر</span>
              )}
            </label>
            <input
              id="openrouter-key-input"
              type="password"
              dir="ltr"
              placeholder={
                status?.hasServerOpenRouter
                  ? "مربوط تلقائياً من متغيرات البيئة في السيرفر"
                  : "sk-or-v1-..."
              }
              value={keys.openrouterKey}
              onChange={(e) => setKeys({ ...keys, openrouterKey: e.target.value })}
              className="field-input"
            />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: "12px",
            }}
          >
            <div className="field-group">
              <label htmlFor="gemini-key-input" className="field-label">
                <span>Google Gemini API (اختياري)</span>
                {status?.hasServerGemini && <span className="badge-success">بالسيرفر</span>}
              </label>
              <input
                id="gemini-key-input"
                type="password"
                dir="ltr"
                placeholder="AIzaSy... (لـ Nano Banana 2.1 مباشر)"
                value={keys.geminiKey}
                onChange={(e) => setKeys({ ...keys, geminiKey: e.target.value })}
                className="field-input"
              />
            </div>

            <div className="field-group">
              <label htmlFor="fal-key-input" className="field-label">
                <span>مفتاح fal.ai (اختياري لـ Flux)</span>
                {status?.hasServerFal && <span className="badge-success">بالسيرفر</span>}
              </label>
              <input
                id="fal-key-input"
                type="password"
                dir="ltr"
                placeholder="key_id:key_secret"
                value={keys.falKey}
                onChange={(e) => setKeys({ ...keys, falKey: e.target.value })}
                className="field-input"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="drive-webhook-input" className="field-label">
              <span>رابط Google Drive Webhook (Apps Script) — لحفظ الملفات والمراجع والتقارير في Drive</span>
            </label>
            <input
              id="drive-webhook-input"
              type="url"
              dir="ltr"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={keys.driveWebhookUrl || ""}
              onChange={(e) => setKeys({ ...keys, driveWebhookUrl: e.target.value })}
              className="field-input"
            />
          </div>

          {savedNotice && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "9px 12px",
                borderRadius: "var(--radius-xs)",
                background: "var(--success-soft)",
                color: "var(--success)",
                fontSize: "13px",
              }}
            >
              <CheckCircle2 size={15} />
              <span>{savedNotice}</span>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button id="save-keys-btn" type="submit" className="btn btn-primary">
              حفظ وتفعيل المفاتيح
            </button>
          </div>
        </form>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-subtle)", margin: "20px 0" }} />

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ fontSize: "14px", fontWeight: 600 }}>
            نقل الأرشيف بين الكمبيوتر والموبايل (نسخة احتياطية كاملة)
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              id="export-backup-btn"
              type="button"
              onClick={handleExportBackup}
              className="btn btn-surface"
            >
              <Download size={15} />
              <span>تصدير المحادثات والمشاريع والصور (JSON)</span>
            </button>
            <button
              id="import-backup-btn"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-surface"
            >
              <Upload size={15} />
              <span>استيراد نسخة احتياطية</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: "none" }}
              onChange={handleImportBackup}
            />
          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-subtle)", margin: "20px 0" }} />

        <div style={{ fontSize: "12.5px", color: "var(--text-muted)", lineHeight: 1.7 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--text-secondary)", fontWeight: 600, marginBottom: "4px" }}>
            <Cloud size={14} />
            <span>ملخص متغيرات Vercel المجانية عند النشر:</span>
          </div>
          ضع في إعدادات مشروعك على Vercel المتغيرين فقط:{" "}
          <code dir="ltr">ACCESS_PASSWORD</code> (كلمة سر دخولك الخاصة) و{" "}
          <code dir="ltr">OPENROUTER_API_KEY</code> (مفتاحك الموحد)، وسيعمل موقعك أونلاين 24/7 من الموبايل والكمبيوتر مجاناً.
        </div>
      </div>
    </div>
  );
}
