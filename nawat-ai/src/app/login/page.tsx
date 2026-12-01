"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowLeft, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "22px" }}>
          <div className="brand-mark" style={{ width: 42, height: 42 }}>
            <Lock size={20} />
          </div>
          <div>
            <h1 id="login-heading" style={{ fontSize: "20px", fontWeight: 700 }}>
              نواة AI
            </h1>
            <p style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
              مساحة العمل الذكية
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div className="field-group">
            <label htmlFor="access-password-input" className="field-label">
              كلمة المرور
            </label>
            <input
              id="access-password-input"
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
            <span>{loading ? "جاري التحقق..." : "دخول"}</span>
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
          <span>دخول آمن ومشفّر</span>
        </div>
      </section>
    </main>
  );
}
