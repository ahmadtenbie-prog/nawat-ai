"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import JSZip from "jszip";
import {
  Play,
  Eye,
  FileCode2,
  Terminal,
  Plus,
  Trash2,
  Download,
  RefreshCw,
  Smartphone,
  Monitor,
  Wrench,
  Send,
  Sparkles,
} from "lucide-react";
import { CodeProject } from "@/lib/storage";
import {
  applyFileActionsToWorkspace,
  parseAgentResponse,
} from "@/lib/agent-parser";
import { buildApiKeyHeaders } from "@/lib/client-keys";

interface CodingStudioProps {
  project: CodeProject;
  onProjectChange: (updated: CodeProject) => void;
}

const AGENT_MODELS = [
  { id: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5 (الأساسي • اقتصادي)" },
  { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5 (اختياري)" },
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5 (للمشاريع الضخمة)" },
  { id: "openai/gpt-5.3-codex", label: "OpenAI GPT-5.3 Codex" },
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash" },
];

export default function CodingStudio({
  project,
  onProjectChange,
}: CodingStudioProps) {
  const fileNames = useMemo(() => Object.keys(project.files), [project.files]);
  const [selectedFile, setSelectedFile] = useState<string>(
    fileNames[0] || "index.html"
  );
  const [activeRightTab, setActiveRightTab] = useState<"preview" | "code">(
    "preview"
  );
  const [mobilePane, setMobilePane] = useState<"chat" | "ide">("ide");
  const [viewportMode, setViewportMode] = useState<"desktop" | "mobile">(
    "desktop"
  );
  const [showTerminal, setShowTerminal] = useState(true);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    "بيئة التشغيل المعزولة جاهزة (Browser Sandbox + Pyodide Python WASM).",
  ]);
  const [runningCode, setRunningCode] = useState(false);
  const [runtimeError, setRuntimeError] = useState("");
  const [previewKey, setPreviewKey] = useState(0);

  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentModel, setAgentModel] = useState("anthropic/claude-haiku-5.5");
  const [agentStreaming, setAgentStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const pyWorkerRef = useRef<Worker | null>(null);

  const activeFile =
    project.files[selectedFile] !== undefined
      ? selectedFile
      : fileNames[0] || "index.html";

  // Listen for runtime errors or console logs inside the sandboxed preview iframe
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!e.data || typeof e.data !== "object") return;
      if (e.data.source === "madar-sandbox-error") {
        setRuntimeError(String(e.data.message || "Runtime Error"));
        setTerminalLogs((prev) => [
          ...prev,
          `[خطأ معاينة]: ${e.data.message}`,
        ]);
      } else if (e.data.source === "madar-sandbox-log") {
        setTerminalLogs((prev) => [...prev, `[Console]: ${e.data.message}`]);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Build isolated srcDoc combining index.html + CSS + JS files + error listener
  const previewSrcDoc = useMemo(() => {
    const htmlRaw =
      project.files["index.html"] ||
      `<!DOCTYPE html><html lang="ar" dir="rtl"><body><h2 style="font-family:sans-serif;padding:24px">لا يوجد ملف index.html في هذا المشروع بعد</h2></body></html>`;

    const cssContent = Object.entries(project.files)
      .filter(([name]) => name.endsWith(".css"))
      .map(([, code]) => code)
      .join("\n");

    const jsContent = Object.entries(project.files)
      .filter(([name]) => name.endsWith(".js") && !name.endsWith(".test.js"))
      .map(([, code]) => code)
      .join("\n;\n");

    const errorBridge = `<script>
      window.addEventListener('error', function(ev) {
        parent.postMessage({ source: 'madar-sandbox-error', message: ev.message + ' (line ' + ev.lineno + ')' }, '*');
      });
      const _origLog = console.log;
      console.log = function(...args) {
        _origLog.apply(console, args);
        parent.postMessage({ source: 'madar-sandbox-log', message: args.map(String).join(' ') }, '*');
      };
    </script>`;

    let assembled = htmlRaw
      .replace(/<link[^>]+href=["'][^"']*\.css["'][^>]*>/gi, "")
      .replace(/<script[^>]+src=["'][^"']*\.js["'][^>]*><\/script>/gi, "");

    if (assembled.includes("</head>")) {
      assembled = assembled.replace(
        "</head>",
        `<style>${cssContent}</style>${errorBridge}</head>`
      );
    } else {
      assembled = `<style>${cssContent}</style>${errorBridge}` + assembled;
    }

    if (assembled.includes("</body>")) {
      assembled = assembled.replace(
        "</body>",
        `<script>${jsContent}</script></body>`
      );
    } else {
      assembled += `<script>${jsContent}</script>`;
    }

    return assembled;
  }, [project.files]);

  function runIsolatedJavaScript(code: string) {
    setRunningCode(true);
    setShowTerminal(true);
    setTerminalLogs((prev) => [...prev, "▶ تشغيل JavaScript داخل Web Worker معزول..."]);

    const workerScript = `
      self.onmessage = async function(e) {
        const logs = [];
        const customConsole = {
          log: (...a) => logs.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')),
          error: (...a) => logs.push('ERROR: ' + a.map(String).join(' '))
        };
        try {
          const fn = new Function('console', e.data);
          const out = await fn(customConsole);
          if (out !== undefined) logs.push('=> ' + String(out));
          self.postMessage({ ok: true, output: logs.join('\\n') || '(اكتمل التنفيذ بنجاح بدون مخرجات)' });
        } catch (err) {
          self.postMessage({ ok: false, output: err && err.message ? err.message : String(err) });
        }
      };
    `;

    const blob = new Blob([workerScript], { type: "application/javascript" });
    const worker = new Worker(URL.createObjectURL(blob));
    const timeout = setTimeout(() => {
      worker.terminate();
      setTerminalLogs((prev) => [...prev, "⏱️ انتهت مهلة التنفيذ (5 ثوانٍ لحماية المتصفح)."]);
      setRunningCode(false);
    }, 5000);

    worker.onmessage = (ev) => {
      clearTimeout(timeout);
      worker.terminate();
      setTerminalLogs((prev) => [...prev, ev.data.output]);
      if (!ev.data.ok) setRuntimeError(ev.data.output);
      setRunningCode(false);
    };

    worker.postMessage(code);
  }

  function runIsolatedPython(code: string) {
    setRunningCode(true);
    setShowTerminal(true);
    setTerminalLogs((prev) => [
      ...prev,
      "▶ تشغيل Python 3 عبر Pyodide WebAssembly المعزول...",
    ]);

    if (!pyWorkerRef.current) {
      const pyWorkerCode = `
        let pyodideReadyPromise = null;
        async function ensurePyodide() {
          if (!pyodideReadyPromise) {
            importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js");
            pyodideReadyPromise = loadPyodide();
          }
          return pyodideReadyPromise;
        }
        self.onmessage = async (event) => {
          try {
            const pyodide = await ensurePyodide();
            let stdout = "";
            pyodide.setStdout({ batched: (msg) => { stdout += msg + "\\n"; } });
            pyodide.setStderr({ batched: (msg) => { stdout += "ERR: " + msg + "\\n"; } });
            const result = await pyodide.runPythonAsync(event.data);
            if (result !== undefined && result !== null && String(result) !== "None") {
              stdout += "=> " + String(result);
            }
            self.postMessage({ ok: true, output: stdout.trim() || "(اكتمل تشغيل سكريبت بايثون بنجاح)" });
          } catch (err) {
            self.postMessage({ ok: false, output: err && err.message ? err.message : String(err) });
          }
        };
      `;
      const blob = new Blob([pyWorkerCode], { type: "application/javascript" });
      pyWorkerRef.current = new Worker(URL.createObjectURL(blob));
    }

    pyWorkerRef.current.onmessage = (ev) => {
      setTerminalLogs((prev) => [...prev, ev.data.output]);
      if (!ev.data.ok) setRuntimeError(ev.data.output);
      setRunningCode(false);
    };

    pyWorkerRef.current.postMessage(code);
  }

  function handleRunCurrentFile() {
    const code = project.files[activeFile] || "";
    if (activeFile.endsWith(".py")) {
      runIsolatedPython(code);
    } else if (activeFile.endsWith(".js")) {
      runIsolatedJavaScript(code);
    } else {
      setActiveRightTab("preview");
      setPreviewKey((k) => k + 1);
    }
  }

  async function sendAgentInstruction(overridePrompt?: string, fixError?: string) {
    const instruction = (overridePrompt ?? agentPrompt).trim();
    if (!instruction || agentStreaming) return;

    setAgentPrompt("");
    setAgentStreaming(true);
    setStreamingText("");
    if (fixError) setRuntimeError("");

    const userEntry = {
      id: `ag-u-${Date.now()}`,
      role: "user" as const,
      content: instruction,
      createdAt: Date.now(),
    };

    const historyWithUser = [...project.history, userEntry];
    onProjectChange({
      ...project,
      history: historyWithUser,
      updatedAt: Date.now(),
    });

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          prompt: instruction,
          files: project.files,
          model: agentModel,
          runtimeError: fixError || "",
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData?.error || `خطأ (${res.status})`;
        onProjectChange({
          ...project,
          history: [
            ...historyWithUser,
            {
              id: `ag-a-${Date.now()}`,
              role: "assistant",
              content: `⚠️ ${msg}`,
              createdAt: Date.now(),
            },
          ],
          updatedAt: Date.now(),
        });
        setAgentStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullRaw = "";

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
            if (evt.type === "delta" && typeof evt.text === "string") {
              fullRaw += evt.text;
              setStreamingText(fullRaw);
            }
          } catch {
            // skip partial chunk
          }
        }
      }

      const parsed = parseAgentResponse(fullRaw);
      const nextFiles =
        parsed.fileActions.length > 0
          ? applyFileActionsToWorkspace(project.files, parsed.fileActions)
          : project.files;

      const touched = parsed.fileActions.map((f) => f.path);
      if (touched.length > 0) {
        setSelectedFile(touched[0]);
        if (touched.some((t) => t.endsWith(".html") || t.endsWith(".css"))) {
          setActiveRightTab("preview");
          setPreviewKey((k) => k + 1);
        } else {
          setActiveRightTab("code");
        }
      }

      onProjectChange({
        ...project,
        files: nextFiles,
        history: [
          ...historyWithUser,
          {
            id: `ag-a-${Date.now()}`,
            role: "assistant",
            content:
              parsed.cleanExplanation ||
              "تم تحديث ملفات المشروع بنجاح وتطبيق التغييرات.",
            touchedFiles: touched,
            createdAt: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      });

      // Automatically execute any <run_code> blocks returned by the agent
      for (const run of parsed.codeRuns) {
        if (run.lang === "python") {
          runIsolatedPython(run.code);
        } else {
          runIsolatedJavaScript(run.code);
        }
      }
    } finally {
      setAgentStreaming(false);
      setStreamingText("");
    }
  }

  async function handleDownloadZip() {
    const zip = new JSZip();
    for (const [name, content] of Object.entries(project.files)) {
      zip.file(name, content);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name || "ai-studio-project"}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleAddFile() {
    const name = window.prompt("اسم الملف الجديد (مثال: utils.js أو main.py):");
    if (!name || !name.trim()) return;
    const clean = name.trim().replace(/^\/+/, "");
    onProjectChange({
      ...project,
      files: {
        ...project.files,
        [clean]: "",
      },
      updatedAt: Date.now(),
    });
    setSelectedFile(clean);
    setActiveRightTab("code");
  }

  function handleDeleteFile(name: string) {
    if (Object.keys(project.files).length <= 1) return;
    const copy = { ...project.files };
    delete copy[name];
    onProjectChange({
      ...project,
      files: copy,
      updatedAt: Date.now(),
    });
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {/* Mobile Switcher Bar */}
      <div
        className="mobile-only"
        style={{
          padding: "8px 12px",
          borderBottom: "1px solid var(--border-subtle)",
          gap: "8px",
          background: "var(--bg-sidebar)",
        }}
      >
        <button
          id="mobile-switch-agent-chat"
          type="button"
          className={`seg-pill ${mobilePane === "chat" ? "active" : ""}`}
          onClick={() => setMobilePane("chat")}
        >
          محادثة الوكيل البرمجي
        </button>
        <button
          id="mobile-switch-agent-ide"
          type="button"
          className={`seg-pill ${mobilePane === "ide" ? "active" : ""}`}
          onClick={() => setMobilePane("ide")}
        >
          الكود والمعاينة الحية
        </button>
      </div>

      <div className={`coding-studio-grid mobile-view-${mobilePane}`}>
        {/* Agent Chat Column */}
        <aside className="agent-chat-pane">
          <div
            style={{
              padding: "12px 14px",
              borderBottom: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 700, fontSize: "14px", display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={15} style={{ color: "var(--accent)" }} />
                مساعد الكود (وضع Claude Code)
              </span>
              <span className="badge-accent">{Object.keys(project.files).length} ملفات</span>
            </div>
            <select
              id="agent-model-select"
              className="select-pill"
              value={agentModel}
              onChange={(e) => setAgentModel(e.target.value)}
              style={{ width: "100%", fontSize: "12.5px" }}
            >
              {AGENT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="agent-history">
            {project.history.map((h) => (
              <div key={h.id} className={`agent-msg ${h.role}`}>
                <div className="markdown-body" style={{ fontSize: "13.5px" }}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{h.content}</ReactMarkdown>
                </div>
                {h.touchedFiles && h.touchedFiles.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "8px" }}>
                    {h.touchedFiles.map((f) => (
                      <button
                        key={f}
                        type="button"
                        className="badge-subtle"
                        dir="ltr"
                        onClick={() => {
                          setSelectedFile(f);
                          setActiveRightTab("code");
                        }}
                      >
                        ✓ {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {agentStreaming && (
              <div className="agent-msg assistant">
                <div style={{ color: "var(--accent)", fontWeight: 600, marginBottom: 4 }}>
                  جاري كتابة وتحديث ملفات المشروع...
                </div>
                <div
                  style={{
                    fontSize: "12px",
                    color: "var(--text-muted)",
                    maxHeight: 120,
                    overflow: "hidden",
                    direction: "ltr",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {streamingText.slice(-260)}
                </div>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "4px" }}>
              <button
                id="quick-agent-pomodoro"
                type="button"
                className="badge-subtle"
                style={{ cursor: "pointer", padding: "5px 9px" }}
                onClick={() =>
                  sendAgentInstruction("ابني تطبيق مؤقت تركيز وإدارة مهام عصري بالعربي")
                }
              >
                + بناء مؤقت ومهام
              </button>
              <button
                id="quick-agent-python"
                type="button"
                className="badge-subtle"
                style={{ cursor: "pointer", padding: "5px 9px" }}
                onClick={() =>
                  sendAgentInstruction("اكتب سكريبت بايثون لتحليل المبيعات والنمو وشغّله")
                }
              >
                + تحليل بيانات بـ Python
              </button>
            </div>
          </div>

          <div style={{ padding: "12px", borderTop: "1px solid var(--border-subtle)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <textarea
                id="agent-instruction-input"
                className="field-textarea"
                rows={3}
                placeholder="اطلب بناء موقع أو تعديل ميزة أو كتابة سكريبت Python..."
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendAgentInstruction();
                  }
                }}
              />
              <button
                id="agent-send-btn"
                type="button"
                className="btn btn-primary"
                disabled={agentStreaming || !agentPrompt.trim()}
                onClick={() => sendAgentInstruction()}
              >
                <span>{agentStreaming ? "ينفذ التعديلات..." : "تنفيذ المهمة البرمجية"}</span>
                <Send size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* IDE + Live Preview + Sandbox Terminal Column */}
        <section className="ide-pane">
          <div className="ide-toolbar">
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                id="tab-live-preview-btn"
                type="button"
                className={`btn ${activeRightTab === "preview" ? "btn-primary" : "btn-ghost"}`}
                style={{ padding: "5px 12px", fontSize: "12.5px" }}
                onClick={() => setActiveRightTab("preview")}
              >
                <Eye size={14} />
                <span>المعاينة الحية</span>
              </button>
              <button
                id="tab-code-editor-btn"
                type="button"
                className={`btn ${activeRightTab === "code" ? "btn-primary" : "btn-ghost"}`}
                style={{ padding: "5px 12px", fontSize: "12.5px" }}
                onClick={() => setActiveRightTab("code")}
              >
                <FileCode2 size={14} />
                <span>الملفات والكود</span>
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {activeRightTab === "preview" && (
                <>
                  <button
                    id="viewport-desktop-btn"
                    type="button"
                    className="icon-btn"
                    title="عرض سطح المكتب"
                    onClick={() => setViewportMode("desktop")}
                    style={{
                      color: viewportMode === "desktop" ? "var(--accent)" : undefined,
                    }}
                  >
                    <Monitor size={15} />
                  </button>
                  <button
                    id="viewport-mobile-btn"
                    type="button"
                    className="icon-btn"
                    title="عرض الموبايل"
                    onClick={() => setViewportMode("mobile")}
                    style={{
                      color: viewportMode === "mobile" ? "var(--accent)" : undefined,
                    }}
                  >
                    <Smartphone size={15} />
                  </button>
                  <button
                    id="refresh-preview-btn"
                    type="button"
                    className="icon-btn"
                    title="تحديث المعاينة"
                    onClick={() => {
                      setRuntimeError("");
                      setPreviewKey((k) => k + 1);
                    }}
                  >
                    <RefreshCw size={15} />
                  </button>
                </>
              )}

              <button
                id="run-sandbox-code-btn"
                type="button"
                className="btn btn-surface"
                style={{ padding: "5px 11px", fontSize: "12px" }}
                disabled={runningCode}
                onClick={handleRunCurrentFile}
              >
                <Play size={13} style={{ color: "var(--success)" }} />
                <span>
                  {activeFile.endsWith(".py")
                    ? "تشغيل Python"
                    : activeFile.endsWith(".js")
                      ? "تشغيل JS"
                      : "تحديث"}
                </span>
              </button>

              <button
                id="toggle-terminal-btn"
                type="button"
                className="icon-btn"
                title="إظهار / إخفاء التيرمينال المعزول"
                onClick={() => setShowTerminal((v) => !v)}
              >
                <Terminal size={15} />
              </button>

              <button
                id="download-project-zip-btn"
                type="button"
                className="btn btn-surface"
                style={{ padding: "5px 10px", fontSize: "12px" }}
                onClick={handleDownloadZip}
              >
                <Download size={13} />
                <span>ZIP</span>
              </button>
            </div>
          </div>

          {activeRightTab === "preview" ? (
            <div className="preview-frame-wrap">
              <iframe
                key={previewKey}
                title="Sandboxed Live App Preview"
                sandbox="allow-scripts allow-forms"
                srcDoc={previewSrcDoc}
                className={`preview-iframe ${
                  viewportMode === "mobile" ? "mobile-viewport" : ""
                }`}
              />

              {runtimeError && (
                <div className="runtime-error-banner">
                  <span dir="ltr" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                    ⚠️ {runtimeError}
                  </span>
                  <button
                    id="auto-fix-error-btn"
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: "5px 12px", fontSize: "12px" }}
                    onClick={() =>
                      sendAgentInstruction(
                        "أصلح الخطأ البرمجي الذي ظهر في المعاينة وتأكد من عمل الكود بسلاسة.",
                        runtimeError
                      )
                    }
                  >
                    <Wrench size={13} />
                    <span>إصلاح تلقائي عبر Claude</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="ide-body">
              <div className="file-tree">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "8px",
                    padding: "0 4px",
                    fontSize: "11px",
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                  }}
                >
                  <span>Project Files</span>
                  <button
                    id="add-new-file-btn"
                    type="button"
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={handleAddFile}
                    title="ملف جديد"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {fileNames.map((fname) => (
                  <div
                    key={fname}
                    className={`file-item ${activeFile === fname ? "active" : ""}`}
                    onClick={() => setSelectedFile(fname)}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      {fname}
                    </span>
                    {fileNames.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteFile(fname);
                        }}
                        style={{ color: "var(--text-muted)" }}
                        title="حذف الملف"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
                <textarea
                  id="ide-code-editor"
                  className="code-editor-textarea"
                  spellCheck={false}
                  value={project.files[activeFile] ?? ""}
                  onChange={(e) =>
                    onProjectChange({
                      ...project,
                      files: {
                        ...project.files,
                        [activeFile]: e.target.value,
                      },
                      updatedAt: Date.now(),
                    })
                  }
                />
              </div>
            </div>
          )}

          {showTerminal && (
            <div className="sandbox-terminal">
              <div className="sandbox-terminal-header">
                <span>Isolated Sandbox Console (Python Pyodide WASM & JS Worker)</span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: "11px", padding: "2px 7px" }}
                    onClick={() => {
                      const pyFile =
                        fileNames.find((f) => f.endsWith(".py")) || activeFile;
                      if (pyFile.endsWith(".py")) {
                        runIsolatedPython(project.files[pyFile] || "");
                      }
                    }}
                  >
                    ▶ Run .py
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: "11px", padding: "2px 7px" }}
                    onClick={() => setTerminalLogs([])}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="sandbox-terminal-output">
                {terminalLogs.length === 0
                  ? "// المخرجات فارغة حالياً"
                  : terminalLogs.join("\n")}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
