import { NextRequest } from "next/server";
import { assertAuthenticatedRequest, resolveApiKeys } from "@/lib/keys";
import { resolveSmartModel } from "@/lib/models";
import {
  buildOpenRouterNanoBananaBody,
  extractImagesFromOpenRouterResponse,
} from "@/lib/nano-banana";

interface IncomingAttachment {
  name: string;
  kind: "image" | "pdf" | "text";
  content: string; // data URL for image, extracted text for pdf/text
  pages?: number;
  lines?: number;
}

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: IncomingAttachment[];
}

function encodeSseEvent(payload: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(req: NextRequest) {
  const authed = await assertAuthenticatedRequest(req);
  if (!authed) {
    return new Response(JSON.stringify({ error: "غير مصرح بالدخول" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const rawMessages: IncomingMessage[] = Array.isArray(body?.messages) ? body.messages : [];
    // Never forward private Owner->Assistant coaching notes to AI providers
    const messages = rawMessages.filter((m) => m.role === "user" || m.role === "assistant" || m.role === "system");
    const requestedModel = typeof body?.model === "string" ? body.model : "auto";
    const webSearch = Boolean(body?.webSearch);
    const thinking = Boolean(body?.thinking);
    const systemPersona =
      typeof body?.systemPrompt === "string" && body.systemPrompt.trim()
        ? body.systemPrompt.trim()
        : "أنت مساعد شخصي خبير وذكي جداً. تجيب بالعربية الواضحة والسلسة (أو بلغة السؤال)، وعند طلب جدول أو ملف Sheet اعرضه كجدول Markdown منظم، وعند طلب تطبيق تفاعلي اكتبه كاملاً داخل ```html.";

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const lastText = lastUser?.content || "";
    const lastAttachments = lastUser?.attachments || [];
    const hasImages = lastAttachments.some((a) => a.kind === "image");
    const hasLargeAttachment = lastAttachments.some(
      (a) => a.kind !== "image" && a.content.length > 1500
    );

    const { resolvedModel, reasonAr } = resolveSmartModel({
      requestedModel,
      promptText: lastText,
      hasImages,
      hasLargeAttachment,
    });

    const keys = resolveApiKeys(req);

    // Special path: Conversational image generation / editing via Nano Banana 2.1 right inside Chat
    if (resolvedModel === "google/gemini-nano-banana-2.1") {
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encodeSseEvent({
              type: "meta",
              resolvedModel,
              reasonAr,
              isDemo: !keys.openrouterKey,
            })
          );

          if (keys.openrouterKey) {
            const refImages = lastAttachments
              .filter((a) => a.kind === "image")
              .map((a) => a.content);

            const payload = buildOpenRouterNanoBananaBody({
              prompt: lastText,
              model: "google/gemini-nano-banana-2.1",
              referenceImages: refImages,
              resolution: "1K",
              aspectRatio: "1:1",
            });

            const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${keys.openrouterKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": "https://personal-ai-studio.vercel.app",
                "X-Title": "Nawat AI Studio",
              },
              body: JSON.stringify({ ...payload, usage: { include: true } }),
            });

            if (res.ok) {
              const data = await res.json();
              const extracted = extractImagesFromOpenRouterResponse(data);
              if (data?.usage) {
                controller.enqueue(
                  encodeSseEvent({
                    type: "usage",
                    costUsd: Number(data.usage.cost || 0.036),
                    totalTokens: Number(data.usage.total_tokens || 0),
                  })
                );
              }
              if (extracted.captionText) {
                controller.enqueue(
                  encodeSseEvent({ type: "delta", text: extracted.captionText + "\n\n" })
                );
              }
              for (const imgUrl of extracted.images) {
                controller.enqueue(encodeSseEvent({ type: "image", url: imgUrl }));
              }
              if (extracted.images.length === 0 && !extracted.captionText) {
                controller.enqueue(
                  encodeSseEvent({
                    type: "delta",
                    text: "تم استلام الطلب ولكن لم يُرجع الموديل صورة لهذه الصياغة. جرب توضيح الوصف البصري أكثر.",
                  })
                );
              }
            } else {
              const errText = await res.text();
              controller.enqueue(
                encodeSseEvent({
                  type: "delta",
                  text: `تعذر الاتصال بـ Nano Banana 2.1: ${errText.slice(0, 220)}`,
                })
              );
            }
          } else {
            controller.enqueue(
              encodeSseEvent({
                type: "delta",
                text: "تم تحويل طلبك تلقائياً إلى **Nano Banana 2.1** (وضع المعاينة التجريبي — أضف `OPENROUTER_API_KEY` من الإعدادات لتوليد صور حقيقية):\n\n",
              })
            );
            controller.enqueue(encodeSseEvent({ type: "image", url: "/demo/showcase-1.jpg" }));
          }

          controller.enqueue(encodeSseEvent({ type: "done" }));
          controller.close();
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    // Live OpenRouter Streaming Path (supports Claude + Prompt Caching + Web Search + Exact Usage)
    if (keys.openrouterKey) {
      const isAnthropic = resolvedModel.startsWith("anthropic/");
      const finalSystem = webSearch
        ? `${systemPersona}\n- تم تفعيل البحث الحي بالإنترنت: اذكر أهم الروابط والمصادر بصيغة [اسم المصدر](https://...).`
        : systemPersona;

      const formattedMessages = [
        {
          role: "system",
          content: isAnthropic
            ? [
                {
                  type: "text",
                  text: finalSystem,
                  cache_control: { type: "ephemeral" },
                },
              ]
            : finalSystem,
        },
        ...messages.map((m) => {
          const atts = m.attachments || [];
          if (atts.length === 0) {
            return { role: m.role, content: m.content };
          }

          const parts: Array<Record<string, unknown>> = [];
          for (const att of atts) {
            if (att.kind === "image") {
              parts.push({
                type: "image_url",
                image_url: { url: att.content },
              });
            } else {
              const docBlock: Record<string, unknown> = {
                type: "text",
                text: `\n--- محتوى الملف المرفق: ${att.name} ---\n${att.content}\n--- نهاية الملف ---\n`,
              };
              if (isAnthropic && att.content.length > 2000) {
                docBlock.cache_control = { type: "ephemeral" };
              }
              parts.push(docBlock);
            }
          }
          parts.push({ type: "text", text: m.content || "حلل المرفقات أعلاه." });
          return { role: m.role, content: parts };
        }),
      ];

      const orBody: Record<string, unknown> = {
        model: resolvedModel,
        messages: formattedMessages,
        stream: true,
        usage: { include: true },
      };
      if (webSearch) {
        orBody.plugins = [{ id: "web", max_results: 5 }];
      }
      if (thinking) {
        orBody.reasoning = { effort: "medium" };
      } else if (isAnthropic) {
        orBody.reasoning = { effort: "low" };
      }

      const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://personal-ai-studio.vercel.app",
          "X-Title": "Nawat AI Studio",
        },
        body: JSON.stringify(orBody),
      });

      if (!upstream.ok || !upstream.body) {
        const errBody = await upstream.text();
        return new Response(
          JSON.stringify({
            error: `خطأ من مزود الذكاء الاصطناعي (${upstream.status}): ${errBody.slice(0, 260)}`,
          }),
          { status: upstream.status, headers: { "Content-Type": "application/json" } }
        );
      }

      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encodeSseEvent({
              type: "meta",
              resolvedModel,
              reasonAr,
              isDemo: false,
            })
          );

          const reader = upstream.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith("data:")) continue;
                const payloadStr = line.slice(5).trim();
                if (!payloadStr || payloadStr === "[DONE]") continue;
                try {
                  const json = JSON.parse(payloadStr);
                  if (json?.usage) {
                    controller.enqueue(
                      encodeSseEvent({
                        type: "usage",
                        costUsd: Number(json.usage.cost || 0),
                        totalTokens: Number(json.usage.total_tokens || 0),
                      })
                    );
                  }
                  const choice = json?.choices?.[0];
                  const anns =
                    choice?.delta?.annotations ||
                    choice?.message?.annotations ||
                    json?.annotations;
                  if (Array.isArray(anns)) {
                    const sources = anns
                      .map((a: { url_citation?: { url?: string; title?: string }; url?: string; title?: string }) => {
                        const cit = a?.url_citation || a;
                        return cit?.url
                          ? { url: cit.url, title: cit.title || cit.url }
                          : null;
                      })
                      .filter(Boolean);
                    if (sources.length > 0) {
                      controller.enqueue(encodeSseEvent({ type: "sources", sources }));
                    }
                  }
                  const delta = choice?.delta?.content;
                  if (typeof delta === "string" && delta.length > 0) {
                    controller.enqueue(encodeSseEvent({ type: "delta", text: delta }));
                  }
                } catch {
                  // Ignore partial SSE comment frames
                }
              }
            }
          } finally {
            controller.enqueue(encodeSseEvent({ type: "done" }));
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    // Direct Anthropic API Key fallback if user entered ANTHROPIC_API_KEY directly
    if (keys.anthropicKey) {
      const claudeModel = resolvedModel.includes("opus")
        ? "claude-opus-4-20250514"
        : resolvedModel.includes("haiku")
          ? "claude-3-5-haiku-latest"
          : "claude-sonnet-4-20250514";

      const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": keys.anthropicKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: claudeModel,
          max_tokens: 4096,
          system: [{ type: "text", text: systemPersona, cache_control: { type: "ephemeral" } }],
          messages: messages.map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content:
              (m.attachments || [])
                .filter((a) => a.kind !== "image")
                .map((a) => `\n[ملف: ${a.name}]\n${a.content}\n`)
                .join("") + m.content,
          })),
        }),
      });

      if (anthropicRes.ok) {
        const data = await anthropicRes.json();
        const replyText = data?.content?.[0]?.text || "";
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encodeSseEvent({ type: "meta", resolvedModel: claudeModel, reasonAr, isDemo: false })
            );
            controller.enqueue(encodeSseEvent({ type: "delta", text: replyText }));
            controller.enqueue(encodeSseEvent({ type: "done" }));
            controller.close();
          },
        });
        return new Response(stream, {
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        });
      }
    }

    // Interactive Demo Streaming Mode (when no API key is configured yet)
    const attachmentSummary =
      lastAttachments.length > 0
        ? `\n\n**المرفقات التي استلمتها وجاهزة للتحليل:**\n${lastAttachments
            .map(
              (a) =>
                `- \`${a.name}\` (${
                  a.kind === "pdf"
                    ? `ملف PDF — ${a.pages || 1} صفحة`
                    : a.kind === "image"
                      ? "صورة مرفقة للرؤية البصرية"
                      : `ملف نصي/برمجي — ${a.lines || 1} سطر`
                })`
            )
            .join("\n")}\n`
        : "";

    const demoReply = `أهلاً بك في منصتك الخاصة! تم استلام رسالتك وتفعيل **${reasonAr}** بنجاح.${attachmentSummary}

أنت حالياً تتصفح **وضع المعاينة التجريبي** لأن مفتاح \`OPENROUTER_API_KEY\` غير مضاف بعد. بمجرد وضع مفتاحك في **الإعدادات** (أو في متغيرات Vercel السرية)، سيتصل هذا الشات مباشرة بـ **Claude Sonnet 4 / Opus 4** و **Codex** و **Nano Banana 2.1** بنفس الحساب!

جرّب الآن أيضاً:
1. الانتقال إلى تبويب **المساعد البرمجي (Claude Code)** لبناء تطبيقات حية وتشغيل كود Python و JavaScript داخل البيئة المعزولة.
2. فتح **استوديو Nano Banana 2.1** لتجربة تحسين الأوامر بالعربية ومعرض الصور.`;

    const words = demoReply.split(/(?= )/);
    const demoStream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encodeSseEvent({ type: "meta", resolvedModel, reasonAr, isDemo: true })
        );
        for (const chunk of words) {
          controller.enqueue(encodeSseEvent({ type: "delta", text: chunk }));
          await new Promise((r) => setTimeout(r, 14));
        }
        controller.enqueue(encodeSseEvent({ type: "done" }));
        controller.close();
      },
    });

    return new Response(demoStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطأ في الخادم";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
