"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowLeft, ShieldCheck, KeyRound } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isDefaultFallback, setIsDefaultFallback] = useState(false);

  useEffect(() => {
    fetch("/api/auth/login")
      .then((r) => r.json())
      .then((data) => {
        if (data?.isDefaultFallback) {
          setIsDefaultFallback(true);
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "كلمة المرور غير صحيحة");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم، حاول مجدداً.");
      setLoading(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card" aria-labelledby="login-heading">
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "20px" }}>
          <div className="brand-mark" style={{ width: 42, height: 42 }}>
            <Lock size={20} />
          </div>
          <div>
            <h1 id="login-heading" style={{ fontSize: "20px", fontWeight: 700 }}>
              نواة AI — بوابة المالك
            </h1>
            <p style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
              منصتك الخاصة للذكاء الاصطناعي والبرمجة والصور
            </p>
          </div>
        </div>

        <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginBottom: "20px" }}>
          أدخل كلمة المرور المشفرة للوصول إلى محادثات Claude، مساحة العمل البرمجية، واستوديو Nano Banana 2.1.
        </p>

        {isDefaultFallback && (
          <div
            style={{
              background: "var(--gold-soft)",
              border: "1px solid hsla(42, 84%, 58%, 0.3)",
              borderRadius: "var(--radius-sm)",
              padding: "11px 13px",
              marginBottom: "18px",
              fontSize: "12.5px",
              color: "var(--gold)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 600, marginBottom: "3px" }}>
              <KeyRound size={14} /> وضع التشغيل المحلي الأولي
            </div>
            كلمة المرور الافتراضية للتجربة الآن هي <code dir="ltr">admin123</code> — عند الرفع على Vercel ضع متغير{" "}
            <code dir="ltr">ACCESS_PASSWORD</code> بكلمتك السرية الخاصة.
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div className="field-group">
            <label htmlFor="owner-password-input" className="field-label">
              كلمة المرور السرية
            </label>
            <input
              id="owner-password-input"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field-input"
              dir="ltr"
              required
            />
          </div>

          {error && (
            <div
              role="alert"
              style={{
                background: "var(--danger-soft)",
                color: "hsl(4, 85%, 80%)",
                padding: "9px 12px",
                borderRadius: "var(--radius-xs)",
                fontSize: "13px",
              }}
            >
              {error}
            </div>
          )}

          <button
            id="login-submit-btn"
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: "100%", padding: "11px 16px", marginTop: "4px" }}
          >
            <span>{loading ? "جاري التحقق..." : "فتح المنصة"}</span>
            <ArrowLeft size={16} />
          </button>
        </form>

        <div
          style={{
            marginTop: "22px",
            paddingTop: "14px",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7px",
            fontSize: "12px",
            color: "var(--text-muted)",
          }}
        >
          <ShieldCheck size={14} style={{ color: "var(--success)" }} />
          <span>جلسة مشفرة بتوقيع HMAC-SHA256 ومحمية ضد التخمين</span>
        </div>
      </section>
    </main>
  );
}
