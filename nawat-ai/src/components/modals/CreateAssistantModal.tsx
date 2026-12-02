"use client";

import React, { useState } from "react";
import { Bot, X } from "lucide-react";
import { ASSISTANT_ICONS, CustomAssistant } from "@/lib/assistants";
import { CHAT_MODELS } from "@/lib/models";
import { makeId, nowMs } from "@/lib/id";

interface CreateAssistantModalProps {
  open: boolean;
  editingAssistant?: CustomAssistant | null;
  onClose: () => void;
  onSave: (assistant: CustomAssistant) => void;
}

export default function CreateAssistantModal({
  open,
  editingAssistant,
  onClose,
  onSave,
}: CreateAssistantModalProps) {
  const [icon, setIcon] = useState(editingAssistant?.icon || "🤖");
  const [name, setName] = useState(editingAssistant?.name || "");
  const [specialty, setSpecialty] = useState(editingAssistant?.specialty || "");
  const [systemPrompt, setSystemPrompt] = useState(editingAssistant?.systemPrompt || "");
  const [model, setModel] = useState(
    editingAssistant?.model || "anthropic/claude-haiku-5.5"
  );

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPrompt = systemPrompt.trim();
    if (!cleanName || !cleanPrompt) return;

    const now = nowMs();
    const assistant: CustomAssistant = {
      id: editingAssistant?.id || makeId("asst"),
      name: cleanName,
      specialty: specialty.trim() || "مساعد مخصص",
      icon,
      systemPrompt: cleanPrompt,
      model,
      createdAt: editingAssistant?.createdAt || now,
      updatedAt: now,
    };
    onSave(assistant);
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-assistant-title"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Bot size={20} style={{ color: "var(--accent)" }} />
            <h2 id="create-assistant-title" style={{ fontSize: "17px", fontWeight: 700 }}>
              {editingAssistant ? "تعديل المساعد المخصص" : "أنشئ المساعد المخصص"}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <label
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "6px",
                color: "var(--text-secondary)",
              }}
            >
              الأيقونة
            </label>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {ASSISTANT_ICONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(emoji)}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "10px",
                    fontSize: "18px",
                    display: "grid",
                    placeItems: "center",
                    background: icon === emoji ? "var(--accent-soft)" : "var(--bg-elevated)",
                    border:
                      icon === emoji
                        ? "1px solid var(--accent)"
                        : "1px solid var(--border-subtle)",
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="assistant-name-input"
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "6px",
                color: "var(--text-secondary)",
              }}
            >
              اسم المساعد
            </label>
            <input
              id="assistant-name-input"
              type="text"
              className="input-base"
              placeholder="مثال: مختص عروض الأسعار، مهندس الديكور، باحث مراجع..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label
              htmlFor="assistant-specialty-input"
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "6px",
                color: "var(--text-secondary)",
              }}
            >
              التخصص (وصف مختصر)
            </label>
            <input
              id="assistant-specialty-input"
              type="text"
              className="input-base"
              placeholder="مثال: صياغة عروض الأسعار والردود الاحترافية للعملاء"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="assistant-prompt-input"
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "6px",
                color: "var(--text-secondary)",
              }}
            >
              تعليمات المساعد واختصاصه (System Prompt)
            </label>
            <textarea
              id="assistant-prompt-input"
              className="input-base"
              rows={4}
              style={{ resize: "vertical", minHeight: "100px" }}
              placeholder="اشرح للمساعد دوره بدقة، أسلوب الرد، والقواعد التي يلتزم بها دائماً..."
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              required
            />
          </div>

          <div>
            <label
              htmlFor="assistant-model-select"
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "6px",
                color: "var(--text-secondary)",
              }}
            >
              الموديل المفضل
            </label>
            <select
              id="assistant-model-select"
              className="input-base"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {CHAT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
              marginTop: "6px",
            }}
          >
            <button type="button" className="btn btn-surface" onClick={onClose}>
              إلغاء
            </button>
            <button
              id="save-assistant-btn"
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || !systemPrompt.trim()}
            >
              {editingAssistant ? "حفظ التعديلات" : "إنشاء وبدء المحادثة"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
