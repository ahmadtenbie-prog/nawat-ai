"use client";

import React, { useRef, useState } from "react";
import {
  Wand2,
  Sparkles,
  ImagePlus,
  Download,
  Trash2,
  X,
  Copy,
  Check,
  SlidersHorizontal,
  Layers,
} from "lucide-react";
import { IMAGE_MODELS } from "@/lib/models";
import {
  ImageAspectRatio,
  ImageResolution,
  ThinkingLevel,
} from "@/lib/nano-banana";
import { GalleryImage } from "@/lib/storage";
import { buildApiKeyHeaders } from "@/lib/client-keys";
import { makeId, nowMs } from "@/lib/id";

interface ImageStudioProps {
  images: GalleryImage[];
  referenceImages: string[];
  onReferenceImagesChange: (next: string[]) => void;
  onImageSaved: (img: GalleryImage) => void;
  onImageDeleted: (id: string) => void;
}

const ASPECT_OPTIONS: { value: ImageAspectRatio; label: string }[] = [
  { value: "1:1", label: "1:1 مربع" },
  { value: "16:9", label: "16:9 عريض" },
  { value: "9:16", label: "9:16 موبايل" },
  { value: "4:3", label: "4:3 كلاسيك" },
  { value: "21:9", label: "21:9 سينمائي" },
];

const STYLE_OPTIONS = [
  { value: "none", label: "تلقائي طبيعي" },
  { value: "photorealistic", label: "فوتوغرافي واقعي" },
  { value: "cinematic", label: "إضاءة سينمائية" },
  { value: "product", label: "تصوير منتجات" },
  { value: "illustration", label: "رسم رقمي فني" },
  { value: "ui_design", label: "تصميم واجهات وشعارات" },
];

export default function ImageStudio({
  images,
  referenceImages,
  onReferenceImagesChange,
  onImageSaved,
  onImageDeleted,
}: ImageStudioProps) {
  const [prompt, setPrompt] = useState("");
  const [enhancedPrompt, setEnhancedPrompt] = useState("");
  const [useEnhanced, setUseEnhanced] = useState(true);
  const [selectedModel, setSelectedModel] = useState("google/gemini-nano-banana-2.1");
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>("1:1");
  const [resolution, setResolution] = useState<ImageResolution>("1K");
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>("medium");
  const [stylePreset, setStylePreset] = useState("none");

  const [enhancing, setEnhancing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [lightboxImg, setLightboxImg] = useState<GalleryImage | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const refInputRef = useRef<HTMLInputElement>(null);

  const currentModelMeta =
    IMAGE_MODELS.find((m) => m.id === selectedModel) || IMAGE_MODELS[0];

  async function handleAddReferenceFiles(files: FileList | null) {
    if (!files) return;
    const loaded: string[] = [];
    for (const file of Array.from(files).slice(0, 14 - referenceImages.length)) {
      if (!file.type.startsWith("image/")) continue;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      loaded.push(dataUrl);
    }
    onReferenceImagesChange([...referenceImages, ...loaded].slice(0, 14));
    if (refInputRef.current) refInputRef.current.value = "";
  }

  async function handleEnhancePrompt() {
    if (!prompt.trim() || enhancing) return;
    setEnhancing(true);
    setError("");
    try {
      const res = await fetch("/api/enhance-prompt", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          prompt,
          isEditMode: referenceImages.length > 0,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.enhancedPrompt) {
        setEnhancedPrompt(data.enhancedPrompt);
        setUseEnhanced(true);
      } else {
        setError(data?.error || "تعذر تحسين الوصف");
      }
    } catch {
      setError("خطأ في الشبكة أثناء تحسين الوصف");
    } finally {
      setEnhancing(false);
    }
  }

  async function handleGenerateImage() {
    const finalPrompt =
      useEnhanced && enhancedPrompt.trim() ? enhancedPrompt.trim() : prompt.trim();
    if (!finalPrompt || generating) return;

    setGenerating(true);
    setError("");

    try {
      const res = await fetch("/api/image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildApiKeyHeaders(),
        },
        body: JSON.stringify({
          prompt: finalPrompt,
          model: selectedModel,
          aspectRatio,
          resolution,
          thinkingLevel,
          stylePreset,
          referenceImages,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "تعذر توليد الصورة");
        setGenerating(false);
        return;
      }

      const outUrls: string[] = Array.isArray(data?.images) ? data.images : [];
      for (const url of outUrls) {
        const entry: GalleryImage = {
          id: makeId("img"),
          url,
          prompt: prompt.trim() || finalPrompt,
          enhancedPrompt: enhancedPrompt.trim() || undefined,
          model: data.model || selectedModel,
          aspectRatio,
          resolution,
          referenceCount: referenceImages.length,
          isDemo: Boolean(data.isDemo),
          createdAt: nowMs(),
        };
        onImageSaved(entry);
      }
    } catch {
      setError("تعذر الاتصال بخادم الرندر");
    } finally {
      setGenerating(false);
    }
  }

  function handleLoadForEdit(imgUrl: string) {
    onReferenceImagesChange(
      referenceImages.includes(imgUrl)
        ? referenceImages
        : [imgUrl, ...referenceImages].slice(0, 14)
    );
    setLightboxImg(null);
  }

  return (
    <div className="studio-layout">
      {/* Left Controls Column */}
      <aside className="studio-controls">
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
            <h1 style={{ fontSize: "18px", fontWeight: 700 }}>
              استوديو Nano Banana 2.1
            </h1>
            <span className="badge-gold">{currentModelMeta.badge}</span>
          </div>
          <p style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
            توليد صور احترافية حتى 4K أو تعديل ودمج حتى 14 صورة مرجعية بنفس مفتاح OpenRouter.
          </p>
        </div>

        {/* Model Selector */}
        <div className="field-group">
          <label htmlFor="image-model-select" className="field-label">
            <span>موديل الرندر البصري</span>
            <span dir="ltr" style={{ fontSize: "11px", color: "var(--text-muted)" }}>
              {currentModelMeta.estimatedCostLabel}
            </span>
          </label>
          <select
            id="image-model-select"
            className="select-pill"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
          >
            {IMAGE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        {/* Prompt + AI Enhancer */}
        <div className="field-group">
          <div className="field-label">
            <label htmlFor="banana-prompt-input">
              {referenceImages.length > 0
                ? "اشرح التعديل المطلوب على الصور المرجعية"
                : "فكرة الصورة (بالعربي أو الإنجليزي)"}
            </label>
            <button
              id="enhance-prompt-btn"
              type="button"
              className="btn-ghost"
              style={{ fontSize: "12px", color: "var(--accent)", padding: "2px 8px" }}
              disabled={enhancing || !prompt.trim()}
              onClick={handleEnhancePrompt}
            >
              <Wand2 size={13} style={{ marginInlineEnd: 4, verticalAlign: "middle" }} />
              {enhancing ? "يحسّن الوصف..." : "تحسين الوصف ذكياً"}
            </button>
          </div>

          <textarea
            id="banana-prompt-input"
            className="field-textarea"
            rows={3}
            placeholder={
              referenceImages.length > 0
                ? "مثال: حوّل الإضاءة إلى ليل ممطر وأضف لوحة نيون مكتوب عليها NAWAT AI..."
                : "مثال: رائد فضاء يتأمل واحة خضراء على سطح المريخ بإضاءة سينمائية دافئة..."
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </div>

        {enhancedPrompt && (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 12px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "6px",
                fontSize: "12px",
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={useEnhanced}
                  onChange={(e) => setUseEnhanced(e.target.checked)}
                />
                <span style={{ color: "var(--gold)", fontWeight: 600 }}>
                  اعتماد الوصف المحسّن عند الرندر
                </span>
              </label>
              <button
                type="button"
                onClick={() => setEnhancedPrompt("")}
                style={{ color: "var(--text-muted)" }}
              >
                <X size={13} />
              </button>
            </div>
            <textarea
              id="enhanced-prompt-preview"
              className="field-textarea"
              dir="ltr"
              rows={3}
              style={{ width: "100%", fontSize: "12px" }}
              value={enhancedPrompt}
              onChange={(e) => setEnhancedPrompt(e.target.value)}
            />
          </div>
        )}

        {/* Reference Images for Conversational Editing / Fusion */}
        {currentModelMeta.supportsEdit && (
          <div className="field-group">
            <div className="field-label">
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Layers size={14} style={{ color: "var(--gold)" }} />
                صور مرجعية للتعديل أو الدمج ({referenceImages.length}/14)
              </span>
              {referenceImages.length > 0 && (
                <button
                  type="button"
                  onClick={() => onReferenceImagesChange([])}
                  style={{ fontSize: "11.5px", color: "var(--text-muted)" }}
                >
                  مسح الكل
                </button>
              )}
            </div>

            <div className="ref-images-grid">
              {referenceImages.map((src, i) => (
                <div key={i} className="ref-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`مرجع ${i + 1}`} />
                  <button
                    type="button"
                    onClick={() =>
                      onReferenceImagesChange(
                        referenceImages.filter((_, idx) => idx !== i)
                      )
                    }
                    style={{
                      position: "absolute",
                      top: 4,
                      right: 4,
                      width: 20,
                      height: 20,
                      borderRadius: "999px",
                      background: "rgba(0,0,0,0.7)",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}

              {referenceImages.length < 14 && (
                <button
                  id="upload-reference-image-btn"
                  type="button"
                  onClick={() => refInputRef.current?.click()}
                  style={{
                    aspectRatio: "1",
                    borderRadius: "var(--radius-xs)",
                    border: "1px dashed var(--border-strong)",
                    background: "var(--bg-surface)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    fontSize: "11px",
                    color: "var(--text-muted)",
                  }}
                >
                  <ImagePlus size={16} />
                  <span>إضافة مرجع</span>
                </button>
              )}
            </div>
            <input
              ref={refInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={(e) => handleAddReferenceFiles(e.target.files)}
            />
          </div>
        )}

        {/* Aspect Ratio */}
        <div className="field-group">
          <span className="field-label">أبعاد الصورة (Aspect Ratio)</span>
          <div className="segmented-row">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`seg-pill ${aspectRatio === opt.value ? "active" : ""}`}
                onClick={() => setAspectRatio(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Resolution & Thinking Level (Nano Banana 2.1 Specific) */}
        {currentModelMeta.supportsResolution && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
            <div className="field-group">
              <span className="field-label">الدقة (Resolution)</span>
              <div className="segmented-row">
                {(["1K", "2K", "4K"] as ImageResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    className={`seg-pill ${resolution === res ? "active" : ""}`}
                    onClick={() => setResolution(res)}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>

            {currentModelMeta.supportsThinking && (
              <div className="field-group">
                <span className="field-label">عمق التفكير</span>
                <div className="segmented-row">
                  {(
                    [
                      { v: "minimal", l: "سريع" },
                      { v: "medium", l: "متوازن" },
                      { v: "high", l: "عميق" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.v}
                      type="button"
                      className={`seg-pill ${thinkingLevel === t.v ? "active" : ""}`}
                      onClick={() => setThinkingLevel(t.v)}
                    >
                      {t.l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Style Preset */}
        <div className="field-group">
          <label htmlFor="style-preset-select" className="field-label">
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <SlidersHorizontal size={13} /> الطابع الفني
            </span>
          </label>
          <select
            id="style-preset-select"
            className="select-pill"
            value={stylePreset}
            onChange={(e) => setStylePreset(e.target.value)}
          >
            {STYLE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: "var(--danger-soft)",
              color: "hsl(4, 85%, 82%)",
              padding: "9px 12px",
              borderRadius: "var(--radius-xs)",
              fontSize: "12.5px",
            }}
          >
            {error}
          </div>
        )}

        <button
          id="generate-banana-image-btn"
          type="button"
          className="btn btn-primary"
          style={{ width: "100%", padding: "12px 16px" }}
          disabled={generating || (!prompt.trim() && !enhancedPrompt.trim())}
          onClick={handleGenerateImage}
        >
          <Sparkles size={16} />
          <span>
            {generating
              ? "جاري الرندر عبر Nano Banana 2.1..."
              : referenceImages.length > 0
                ? "تطبيق التعديل وتوليد الصورة"
                : "توليد الصورة الآن"}
          </span>
        </button>
      </aside>

      {/* Gallery Pane */}
      <section className="studio-gallery-pane">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "18px",
          }}
        >
          <div>
            <h2 style={{ fontSize: "17px", fontWeight: 700 }}>معرض أعمالك المحفوظة</h2>
            <p style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
              محفوظة محلياً بدقتها الكاملة — اضغط على أي صورة لتكبيرها أو التعديل عليها بالمحادثة.
            </p>
          </div>
          <span className="badge-subtle">{images.length} صورة</span>
        </div>

        <div className="gallery-grid">
          {images.map((img) => (
            <article key={img.id} className="gallery-card">
              <div
                className="gallery-img-wrap"
                style={{ cursor: "pointer" }}
                onClick={() => setLightboxImg(img)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.prompt} loading="lazy" />
                <div
                  style={{
                    position: "absolute",
                    top: 10,
                    insetInlineStart: 10,
                    display: "flex",
                    gap: 6,
                  }}
                >
                  <span className="badge-gold">{img.resolution}</span>
                  {img.referenceCount > 0 && (
                    <span className="badge-accent">تعديل مرجعي ({img.referenceCount})</span>
                  )}
                </div>
              </div>

              <div className="gallery-card-body">
                <p className="gallery-prompt-text">{img.prompt}</p>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    paddingTop: "6px",
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: "12px", padding: "4px 8px", color: "var(--accent)" }}
                    onClick={() => handleLoadForEdit(img.url)}
                  >
                    عدّل بـ Nano Banana
                  </button>

                  <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      title="نسخ الوصف"
                      onClick={() => {
                        navigator.clipboard.writeText(img.enhancedPrompt || img.prompt);
                        setCopiedId(img.id);
                        setTimeout(() => setCopiedId(null), 1500);
                      }}
                    >
                      {copiedId === img.id ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                    <a
                      href={img.url}
                      download={`nano-banana-${img.id}.png`}
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      title="تنزيل الصورة"
                    >
                      <Download size={13} />
                    </a>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      title="حذف من المعرض"
                      onClick={() => onImageDeleted(img.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Fullscreen Lightbox */}
      {lightboxImg && (
        <div className="modal-backdrop" onClick={() => setLightboxImg(null)}>
          <div
            className="modal-card"
            style={{ maxWidth: 820 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
              }}
            >
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <span className="badge-gold">Nano Banana 2.1</span>
                <span className="badge-subtle" dir="ltr">
                  {lightboxImg.aspectRatio} • {lightboxImg.resolution}
                </span>
              </div>
              <button className="icon-btn" onClick={() => setLightboxImg(null)}>
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                borderRadius: "var(--radius-md)",
                overflow: "hidden",
                background: "#090807",
                marginBottom: "14px",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxImg.url}
                alt={lightboxImg.prompt}
                style={{ width: "100%", maxHeight: "65vh", objectFit: "contain", display: "block" }}
              />
            </div>

            <p style={{ fontSize: "14px", marginBottom: "8px" }}>{lightboxImg.prompt}</p>
            {lightboxImg.enhancedPrompt && (
              <p
                dir="ltr"
                style={{
                  fontSize: "12px",
                  color: "var(--text-muted)",
                  background: "var(--bg-elevated)",
                  padding: "8px 10px",
                  borderRadius: "var(--radius-xs)",
                  marginBottom: "14px",
                }}
              >
                {lightboxImg.enhancedPrompt}
              </p>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-surface"
                onClick={() => handleLoadForEdit(lightboxImg.url)}
              >
                استخدام كمرجع للتعديل
              </button>
              <a
                href={lightboxImg.url}
                download={`nano-banana-${lightboxImg.id}.png`}
                className="btn btn-primary"
              >
                <Download size={15} />
                <span>تنزيل بجودة كاملة</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
