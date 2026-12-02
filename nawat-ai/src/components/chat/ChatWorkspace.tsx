"use client";

import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  Paperclip,
  FileText,
  Image as ImageIcon,
  X,
  Copy,
  Check,
  Code2,
  Sparkles,
  Bot,
  Wand2,
  FolderCode,
} from "lucide-react";
import { CHAT_MODELS, estimateTurnCostUsd } from "@/lib/models";
import { ChatAttachment, ChatMessage, ChatThread } from "@/lib/storage";
import { buildApiKeyHeaders } from "@/lib/client-keys";
import { makeId, nowMs } from "@/lib/id";

interface ChatWorkspaceProps {
  thread: ChatThread;
  userRole: "owner" | "assistant";
  cloudSyncEnabled: boolean;
  onThreadChange: (updated: ChatThread) => void;
  onSyncMessage?: (thread: ChatThread, message: ChatMessage) => void;
  onSendCodeToStudio: (filename: string, code: string) => void;
  onEditImageInBanana: (imageUrl: string) => void;
}

const STARTER_PROMPTS = [
  {
    title: "إنشاء ملف Sheet / Excel جاهز",
    desc: "ينشئ جدولاً منظماً للميزانية أو المهام أو البيانات جاهزاً للتصدير.",
    prompt:
      "اعمل لي جدول منظم لميزانية ومصاريف مشروع صغير شهرياً مع الإجمالي والملاحظات.",
    icon: FileText,
  },
  {
    title: "مراجعة وبناء كود احترافي",
    desc: "اكتب لي مكون ويب متكامل مع شرح المعمارية وأفضل الممارسات الأمنية.",
    prompt:
      "صمم لي صفحة هبوط عربية عصرية لمنتج تقني باستخدام HTML و CSS مع نموذج تفاعلي نظيف.",
    icon: Code2,
  },
  {
    title: "رندر صورة عبر Nano Banana 2.1",
    desc: "يوجّه طلبك تلقائياً لموديل Google Nano Banana 2.1 داخل الشات.",
    prompt:
      "ارسم صورة مكتب مبرمج عصري يطل على مدينة مستقبلية عند الفجر بإضاءة دافئة وتفاصيل واقعية 4K",
    icon: Wand2,
  },
  {
    title: "هندسة الأنظمة وتوفير التكلفة",
    desc: "استشارة تقنية حول بناء وتأمين المشاريع السحابية بأقل تكلفة.",
    prompt:
      "اقترح لي معمارية SaaS آمنة وعالية الأداء تبدأ بتكلفة 0$ شهرياً وقابلة للتوسع لاحقاً.",
    icon: FolderCode,
  },
];

export default function ChatWorkspace({
  thread,
  userRole,
  cloudSyncEnabled,
  onThreadChange,
  onSyncMessage,
  onSendCodeToStudio,
  onEditImageInBanana,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.messages.length, streaming]);

  function sendCoachNote() {
    const note = input.trim();
    if (!note || userRole !== "owner") return;
    const coachMsg: ChatMessage = {
      id: makeId("coach"),
      role: "coach",
      senderRole: "owner",
      content: note,
      costUsd: 0,
      createdAt: nowMs(),
    };
    const updated: ChatThread = {
      ...thread,
      messages: [...thread.messages, coachMsg],
      updatedAt: nowMs(),
    };
    onThreadChange(updated);
    onSyncMessage?.(updated, coachMsg);
    setInput("");
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingFile(true);

    const added: ChatAttachment[] = [];
    for (const file of Array.from(files)) {
      if (file.type.startsWith("image/")) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        added.push({
          id: makeId("att"),
          name: file.name,
          kind: "image",
          content: dataUrl,
        });
      } else {
        const formData = new FormData();
        formData.append("file", file);
        try {
          const res = await fetch("/api/parse-file", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          if (res.ok && data?.content !== undefined) {
            added.push({
              id: makeId("att"),
              name: data.name || file.name,
              kind: data.kind === "pdf" ? "pdf" : "text",
              content: data.content,
              pages: data.pages,
              lines: data.lines,
            });
          }
        } catch {
          // ignore failed parse
        }
      }
    }

    setAttachments((prev) => [...prev, ...added]);
    setUploadingFile(false);
    if (filePickerRef.current) filePickerRef.current.value = "";
  }

  async function sendMessage(overrideText?: string) {
    const textToSend = (overrideText ?? input).trim();
    if ((!textToSend && attachments.length === 0) || streaming) return;

    const userMsg: ChatMessage = {
      id: makeId("msg"),
      role: "user",
      senderRole: userRole,
      content: textToSend,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      createdAt: nowMs(),
    };

    const assistantId = makeId("msg");
    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: "assistant",
      senderRole: "ai",
      content: "",
      images: [],
      sources: [],
      createdAt: nowMs(),
    };

    const nextTitle =
      thread.messages.length === 0 && textToSend
        ? textToSend.slice(0, 46)
        : thread.title;

    const updatedMessages = [...thread.messages, userMsg, placeholderAssistant];
    const resolvedId =
      thread.id === "thread-initial" ? makeId("thread") : thread.id;
    const workingThread: ChatThread = {
      ...thread,
      id: resolvedId,
      title: nextTitle,
      createdBy: thread.createdBy || userRole,
      isPrivate:
        typeof thread.isPrivate === "boolean"
          ? thread.isPrivate
          : (thread.createdBy || userRole) === "owner",
      messages: updatedMessages,
      updatedAt: nowMs(),
    };

    onThreadChange(workingThread);
    onSyncMessage?.(workingThread, userMsg);
    setInput("");
    setAttachments([]);
    setStreaming(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          model: thread.model,
          webSearch,
          systemPrompt: thread.systemPrompt,
          messages: [...thread.messages, userMsg]
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({
              role: m.role,
              content: m.content,
              attachments: m.attachments,
            })),
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        const errMsg = errJson?.error || `تعذر الاتصال (${res.status})`;
        onThreadChange({
          ...workingThread,
          messages: updatedMessages.map((m) =>
            m.id === assistantId ? { ...m, content: `⚠️ ${errMsg}` } : m
          ),
          updatedAt: nowMs(),
        });
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accText = "";
      let accImages: string[] = [];
      let accSources: Array<{ url: string; title: string }> = [];
      let resolvedModel = thread.model;
      let reasonAr = "";
      let exactCostUsd = 0;
      let exactTokens = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === "meta") {
              resolvedModel = evt.resolvedModel || resolvedModel;
              reasonAr = evt.reasonAr || "";
            } else if (evt.type === "usage") {
              if (evt.costUsd != null) exactCostUsd = Number(evt.costUsd);
              if (evt.totalTokens != null) exactTokens = Number(evt.totalTokens);
            } else if (evt.type === "sources" && Array.isArray(evt.sources)) {
              for (const s of evt.sources) {
                if (s?.url && !accSources.some((x) => x.url === s.url)) {
                  accSources = [...accSources, { url: s.url, title: s.title || s.url }];
                }
              }
            } else if (evt.type === "delta" && typeof evt.text === "string") {
              accText += evt.text;
            } else if (evt.type === "image" && typeof evt.url === "string") {
              accImages = [...accImages, evt.url];
            }

            onThreadChange({
              ...workingThread,
              messages: updatedMessages.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: accText,
                      images: accImages,
                      sources: accSources,
                      resolvedModel,
                      reasonAr,
                      costUsd: exactCostUsd || undefined,
                      totalTokens: exactTokens || undefined,
                    }
                  : m
              ),
              updatedAt: nowMs(),
            });
          } catch {
            // ignore incomplete frame
          }
        }
      }

      const finalAiMsg: ChatMessage = {
        ...placeholderAssistant,
        content: accText,
        images: accImages,
        sources: accSources,
        resolvedModel,
        reasonAr,
        costUsd: exactCostUsd || estimateTurnCostUsd(resolvedModel, 400, accText.length),
        totalTokens: exactTokens || undefined,
      };
      const finalThread: ChatThread = {
        ...workingThread,
        messages: updatedMessages.map((m) => (m.id === assistantId ? finalAiMsg : m)),
        updatedAt: nowMs(),
      };
      onThreadChange(finalThread);
      onSyncMessage?.(finalThread, finalAiMsg);
    } catch (err) {
      const message = err instanceof Error ? err.message : "خطأ في الشبكة";
      onThreadChange({
        ...workingThread,
        messages: updatedMessages.map((m) =>
          m.id === assistantId ? { ...m, content: `⚠️ ${message}` } : m
        ),
        updatedAt: nowMs(),
      });
    } finally {
      setStreaming(false);
    }
  }

  function handleCopyCode(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="chat-layout">
      <div className="chat-scroll">
        {thread.messages.length === 0 ? (
          <section className="empty-hero" aria-labelledby="chat-welcome-heading">
            <div
              style={{
                width: 48,
                height: 48,
                margin: "0 auto 16px",
                borderRadius: "14px",
                background: "var(--bg-surface)",
                border: "1px solid var(--border-strong)",
                display: "grid",
                placeItems: "center",
                color: "var(--accent)",
              }}
            >
              <Sparkles size={22} />
            </div>
            <h1 id="chat-welcome-heading">شو حابب نبني أو نحلل اليوم؟</h1>
            <p>
              اكتب سؤالك، الصق صورة بـ <code dir="ltr">Ctrl+V</code>، أو ارفع ملفات PDF وكود — والموجّه الذكي يختار{" "}
              <strong>Claude 5.5</strong> و <strong>Nano Banana 2.1</strong> تلقائياً بأقل تكلفة.
            </p>

            <div className="starter-grid">
              {STARTER_PROMPTS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <button
                    key={idx}
                    id={`starter-prompt-${idx}`}
                    type="button"
                    className="starter-card"
                    onClick={() => sendMessage(item.prompt)}
                  >
                    <div className="starter-card-title">
                      <Icon size={16} style={{ color: "var(--accent)" }} />
                      <span>{item.title}</span>
                    </div>
                    <div className="starter-card-desc">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="chat-container">
            {thread.messages.map((msg) => {
              if (msg.role === "coach") {
                return (
                  <div
                    key={msg.id}
                    style={{
                      background: "var(--gold-soft)",
                      border: "1px solid hsla(42, 84%, 58%, 0.4)",
                      borderRadius: "var(--radius-md)",
                      padding: "12px 16px",
                      color: "var(--text-primary)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "var(--gold)",
                        marginBottom: "4px",
                      }}
                    >
                      🟡 توجيه مباشر من المدير (داخلي — لا يُرسل للذكاء الاصطناعي)
                    </div>
                    <div style={{ whiteSpace: "pre-wrap", fontSize: "14px" }}>{msg.content}</div>
                  </div>
                );
              }

              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="msg-row user">
                    {cloudSyncEnabled && (
                      <span style={{ fontSize: "11px", color: "var(--text-muted)", paddingInline: 4 }}>
                        {msg.senderRole === "assistant" ? "👤 المساعدة" : "👑 المدير"}
                      </span>
                    )}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="attachment-strip" style={{ marginBottom: 4 }}>
                        {msg.attachments.map((att) =>
                          att.kind === "image" ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={att.id}
                              src={att.content}
                              alt={att.name}
                              style={{
                                maxWidth: 160,
                                maxHeight: 120,
                                borderRadius: 10,
                                border: "1px solid var(--border-strong)",
                                objectFit: "cover",
                              }}
                            />
                          ) : (
                            <div key={att.id} className="attachment-chip">
                              <FileText size={13} style={{ color: "var(--accent)" }} />
                              <span>{att.name}</span>
                              {att.pages && <span>({att.pages} ص)</span>}
                            </div>
                          )
                        )}
                      </div>
                    )}
                    {msg.content && <div className="msg-user-bubble">{msg.content}</div>}
                  </div>
                );
              }

              const costEst =
                msg.costUsd ??
                estimateTurnCostUsd(
                  msg.resolvedModel || thread.model,
                  400,
                  msg.content.length
                );

              return (
                <div key={msg.id} className="msg-row assistant">
                  <article className="msg-assistant-card">
                    <div className="msg-meta-bar">
                      <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
                        <Bot size={15} style={{ color: "var(--accent)" }} />
                        <span style={{ fontWeight: 600, color: "var(--text-secondary)" }}>
                          {CHAT_MODELS.find((m) => m.id === msg.resolvedModel)?.shortLabel ||
                            msg.resolvedModel ||
                            "Claude"}
                        </span>
                        {msg.reasonAr && <span className="badge-subtle">{msg.reasonAr}</span>}
                      </div>
                      {msg.content.length > 0 && (
                        <span dir="ltr" style={{ fontSize: "11px" }}>
                          ~${costEst.toFixed(4)}
                        </span>
                      )}
                    </div>

                    <div className="markdown-body">
                      {msg.content ? (
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            code({ className, children, ...props }) {
                              const match = /language-(\w+)/.exec(className || "");
                              const rawCode = String(children).replace(/\n$/, "");
                              const isBlock = Boolean(match) || rawCode.includes("\n");
                              if (!isBlock) {
                                return (
                                  <code className={className} {...props}>
                                    {children}
                                  </code>
                                );
                              }
                              const lang = match?.[1] || "code";
                              const blockId = `${msg.id}-${rawCode.length}`;
                              const ext =
                                lang === "python"
                                  ? "script.py"
                                  : lang === "html"
                                    ? "index.html"
                                    : lang === "css"
                                      ? "styles.css"
                                      : "app.js";

                              return (
                                <div className="code-block-shell">
                                  <div className="code-block-header">
                                    <span>{lang}</span>
                                    <div style={{ display: "flex", gap: "8px" }}>
                                      <button
                                        type="button"
                                        className="btn-ghost"
                                        style={{ fontSize: "11.5px", padding: "3px 8px" }}
                                        onClick={() => onSendCodeToStudio(ext, rawCode)}
                                      >
                                        <Code2 size={13} style={{ marginInlineEnd: 4, verticalAlign: "middle" }} />
                                        فتح بالمساعد البرمجي
                                      </button>
                                      <button
                                        type="button"
                                        className="btn-ghost"
                                        style={{ fontSize: "11.5px", padding: "3px 8px" }}
                                        onClick={() => handleCopyCode(blockId, rawCode)}
                                      >
                                        {copiedId === blockId ? (
                                          <>
                                            <Check size={13} style={{ marginInlineEnd: 4, verticalAlign: "middle" }} />
                                            تم النسخ
                                          </>
                                        ) : (
                                          <>
                                            <Copy size={13} style={{ marginInlineEnd: 4, verticalAlign: "middle" }} />
                                            نسخ
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                  <pre className="code-block-pre">
                                    <code>{rawCode}</code>
                                  </pre>
                                </div>
                              );
                            },
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>جاري التفكير والكتابة...</span>
                      )}
                    </div>

                    {msg.sources && msg.sources.length > 0 && (
                      <div
                        style={{
                          marginTop: "12px",
                          paddingTop: "10px",
                          borderTop: "1px solid var(--border-subtle)",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "6px",
                          alignItems: "center",
                        }}
                      >
                        <span style={{ fontSize: "11.5px", color: "var(--text-muted)", fontWeight: 600 }}>
                          🌐 المصادر:
                        </span>
                        {msg.sources.map((src, idx) => (
                          <a
                            key={`${msg.id}-src-${idx}`}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="attachment-chip"
                            style={{
                              textDecoration: "none",
                              color: "var(--accent)",
                              fontSize: "11.5px",
                              maxWidth: "240px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={src.url}
                          >
                            🔗 {src.title || src.url}
                          </a>
                        ))}
                      </div>
                    )}

                    {msg.images && msg.images.length > 0 && (
                      <div
                        style={{
                          marginTop: "14px",
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                          gap: "12px",
                        }}
                      >
                        {msg.images.map((imgUrl, idx) => (
                          <div
                            key={idx}
                            style={{
                              borderRadius: "var(--radius-md)",
                              overflow: "hidden",
                              border: "1px solid var(--border-strong)",
                              background: "#0c0b09",
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imgUrl}
                              alt="صورة مولدة عبر Nano Banana 2.1"
                              style={{ width: "100%", display: "block" }}
                            />
                            <div
                              style={{
                                padding: "8px 12px",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                background: "var(--bg-elevated)",
                              }}
                            >
                              <span className="badge-gold">Nano Banana 2.1</span>
                              <button
                                type="button"
                                className="btn-ghost"
                                style={{ fontSize: "12px" }}
                                onClick={() => onEditImageInBanana(imgUrl)}
                              >
                                تعديل بالاستوديو
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                </div>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Composer (hidden in read-only preview of assistant threads) */}
      {userRole === "owner" && thread.createdBy === "assistant" ? (
        <div
          className="composer-dock"
          style={{
            padding: "12px 16px",
            textAlign: "center",
            color: "var(--text-secondary)",
            fontSize: "13px",
            background: "var(--bg-sidebar)",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          👁️ وضع المعاينة فقط (للقراءة) — المساعدة لا ترى أنك تشاهد هذه المحادثة ولا يمكن التعديل عليها.
        </div>
      ) : (
      <div className="composer-dock">
        <div
          className="composer-box"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilesSelected(e.dataTransfer.files);
          }}
        >
          {attachments.length > 0 && (
            <div className="attachment-strip">
              {attachments.map((att) => (
                <div key={att.id} className="attachment-chip">
                  {att.kind === "image" ? (
                    <ImageIcon size={13} style={{ color: "var(--gold)" }} />
                  ) : (
                    <FileText size={13} style={{ color: "var(--accent)" }} />
                  )}
                  <span>{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                    }
                    aria-label="حذف المرفق"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <textarea
            id="chat-composer-textarea"
            className="composer-textarea"
            placeholder="اكتب رسالتك لكلود، أو الصق صورة بـ Ctrl+V، أو اسحب ملف PDF / كود... (Enter للإرسال)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const dt = new DataTransfer();
              for (const item of Array.from(items)) {
                if (item.kind === "file") {
                  const f = item.getAsFile();
                  if (f) dt.items.add(f);
                }
              }
              if (dt.files.length > 0) {
                e.preventDefault();
                handleFilesSelected(dt.files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
          />

          <div className="composer-actions">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <button
                id="attach-file-btn"
                type="button"
                className="btn btn-surface"
                style={{ padding: "6px 11px", fontSize: "12.5px" }}
                onClick={() => filePickerRef.current?.click()}
                disabled={uploadingFile}
              >
                <Paperclip size={14} />
                <span>{uploadingFile ? "جاري القراءة..." : "إرفاق ملف / صورة"}</span>
              </button>
              <input
                ref={filePickerRef}
                type="file"
                multiple
                accept="image/*,.pdf,.txt,.md,.json,.csv,.js,.ts,.tsx,.py,.html,.css"
                style={{ display: "none" }}
                onChange={(e) => handleFilesSelected(e.target.files)}
              />

              <button
                id="web-search-toggle-btn"
                type="button"
                className={webSearch ? "btn btn-primary" : "btn btn-surface"}
                style={{ padding: "6px 11px", fontSize: "12.5px" }}
                onClick={() => setWebSearch((v) => !v)}
              >
                <span>🌐 بحث بالنت</span>
              </button>

              <select
                id="chat-model-select"
                className="select-pill"
                value={thread.model}
                onChange={(e) =>
                  onThreadChange({
                    ...thread,
                    model: e.target.value,
                    updatedAt: nowMs(),
                  })
                }
                aria-label="اختيار موديل الذكاء الاصطناعي"
              >
                {CHAT_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              {userRole === "owner" && cloudSyncEnabled && (
                <button
                  id="send-coach-note-btn"
                  type="button"
                  className="btn btn-surface"
                  style={{
                    padding: "7px 12px",
                    fontSize: "12.5px",
                    color: "var(--gold)",
                    borderColor: "hsla(42, 84%, 58%, 0.35)",
                  }}
                  disabled={!input.trim()}
                  onClick={sendCoachNote}
                  title="إرسال ملاحظة توجيهية للمساعدة داخل الشات بدون استهلاك توكنز"
                >
                  🟡 توجيه للمساعدة
                </button>
              )}

              <button
                id="send-chat-btn"
                type="button"
                className="btn btn-primary"
                disabled={streaming || (!input.trim() && attachments.length === 0)}
                onClick={() => sendMessage()}
              >
                <span>{streaming ? "جاري الرد..." : "إرسال"}</span>
                <Send size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
