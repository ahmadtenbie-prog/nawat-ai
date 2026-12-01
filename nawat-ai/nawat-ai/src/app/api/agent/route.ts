import { NextRequest } from "next/server";
import { assertAuthenticatedRequest, resolveApiKeys } from "@/lib/keys";

const AGENT_SYSTEM_PROMPT = `أنت مهندس برمجيات خبير ومساعد ذكي يعمل بنفس أسلوب Claude Code و OpenAI Codex داخل بيئة تطوير متكاملة.
مهمتك قراءة ملفات المشروع الحالية وتنفيذ طلب المستخدم بدقة واحترافية عالية.

قواعد تعديل الملفات وتشغيل الكود (مهمة جداً):
1. لإنشاء ملف جديد أو تحديث ملف بالكامل، استخدم الصيغة الدقيقة التالية:
<file_action path="index.html" action="write">
...الكود الكامل هنا...
</file_action>

2. لتعديل جزء محدد فقط داخل ملف موجود (Patch)، استخدم:
<file_action path="app.js" action="patch">
<search>الكود القديم حرفياً</search>
<replace>الكود الجديد</replace>
</file_action>

3. لحذف ملف لم يعد مطلوباً:
<file_action path="old.js" action="delete"></file_action>

4. إذا طلب المستخدم حسابات برمجية أو تحليل بيانات أو اختبار خوارزمية بـ Python أو JavaScript، أضف كتلة تشغيل تلقائية:
<run_code lang="python">
...كود بايثون...
</run_code>

5. عند بناء واجهات أو أدوات ويب (HTML/CSS/JS)، اجعل التصميم عصرياً وأنيقاً ومتجاوباً، وتأكد أن الملف الرئيسي اسمه index.html ويرتبط بـ styles.css و app.js بسلاسة، ويدعم اللغة العربية (RTL) عند الحاجة.
6. اشرح للمستخدم بالعربية باختصار ووضوح ما قمت ببنائه أو إصلاحه خارج وسوم <file_action>.`;

function encodeSse(payload: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function buildDemoAgentOutput(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes("python") || lower.includes("بايثون") || lower.includes("تحليل") || lower.includes("حساب")) {
    return `قمت بكتابة سكريبت تحليل بيانات وإحصاءات بلغة **Python** جاهز للتشغيل المباشر داخل بيئة \`Pyodide\` المعزولة في المتصفح:

<file_action path="analysis.py" action="write">
import math

sales = [1420, 1890, 2150, 1760, 2640, 3120]
months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو"]

total = sum(sales)
avg = total / len(sales)
growth = ((sales[-1] - sales[0]) / sales[0]) * 100

print("=== تقرير الأداء النصفي ===")
for m, val in zip(months, sales):
    bar = "█" * int(val / 200)
    print(f"{m:<8} | \${val:>5} | {bar}")

print(f"\\nالإجمالي: \${total:,.2f} | المتوسط: \${avg:,.2f} | نسبة النمو: +{growth:.1f}%")
</file_action>

<run_code lang="python">
sales = [1420, 1890, 2150, 1760, 2640, 3120]
months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو"]
total = sum(sales)
avg = total / len(sales)
growth = ((sales[-1] - sales[0]) / sales[0]) * 100
print("=== تقرير الأداء النصفي (Pyodide Sandbox) ===")
for m, val in zip(months, sales):
    print(f"{m}: $" + str(val))
print(f"الإجمالي: $" + str(total) + f" | النمو: +{growth:.1f}%")
</run_code>

تم تحديث ملف \`analysis.py\` وتشغيله تلقائياً في التيرمينال المعزول بالأسفل!`;
  }

  return `قمت ببناء تطبيق **مؤقت التركيز وإدارة المهام (Pomodoro & Tasks Studio)** بتصميم عربي أنيق في 3 ملفات مترابطة، وهو يعمل الآن مباشرة في **المعاينة الحية (Live Preview)**:

<file_action path="index.html" action="write">
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مؤقت الإنجاز الذكي</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header class="top">
      <span class="tag">بيئة المعاينة الحية</span>
      <h1>مؤقت التركيز والمهام</h1>
    </header>

    <section class="timer-box">
      <div id="clock" class="clock">25:00</div>
      <div class="actions">
        <button id="toggleBtn" class="btn primary">ابدأ الجلسة</button>
        <button id="resetBtn" class="btn">إعادة ضبط</button>
      </div>
    </section>

    <section class="tasks">
      <form id="taskForm" class="task-form">
        <input id="taskInput" type="text" placeholder="أضف مهمة سريعة للتركيز عليها..." required />
        <button type="submit" class="btn primary">إضافة</button>
      </form>
      <ul id="taskList" class="task-list"></ul>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>
</file_action>

<file_action path="styles.css" action="write">
* { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
body { background: #12100e; color: #f5efe6; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
.shell { width: 100%; max-width: 460px; background: #1c1916; border: 1px solid rgba(245,239,230,0.1); border-radius: 18px; padding: 28px; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
.top { text-align: center; margin-bottom: 22px; }
.tag { font-size: 12px; color: #e5854b; letter-spacing: 0.04em; display: block; margin-bottom: 6px; }
h1 { font-size: 22px; font-weight: 700; }
.timer-box { background: #141210; border-radius: 14px; padding: 24px; text-align: center; margin-bottom: 20px; border: 1px solid rgba(245,239,230,0.06); }
.clock { font-size: 54px; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: 2px; margin-bottom: 16px; color: #f7b955; direction: ltr; }
.actions { display: flex; gap: 10px; justify-content: center; }
.btn { background: #292420; color: #f5efe6; border: 1px solid rgba(245,239,230,0.12); padding: 10px 18px; border-radius: 10px; cursor: pointer; font-weight: 600; transition: 0.18s ease; }
.btn:hover { background: #352f2a; }
.btn.primary { background: #df7638; color: #12100e; border-color: transparent; }
.btn.primary:hover { background: #eb8649; }
.task-form { display: flex; gap: 8px; margin-bottom: 14px; }
.task-form input { flex: 1; background: #141210; border: 1px solid rgba(245,239,230,0.12); border-radius: 10px; padding: 10px 14px; color: #fff; outline: none; }
.task-list { list-style: none; display: flex; flex-direction: column; gap: 8px; }
.task-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #24201c; border-radius: 10px; font-size: 14px; cursor: pointer; }
.task-item.done span { text-decoration: line-through; opacity: 0.5; }
</file_action>

<file_action path="app.js" action="write">
let remaining = 25 * 60;
let timerId = null;

const clockEl = document.getElementById("clock");
const toggleBtn = document.getElementById("toggleBtn");
const resetBtn = document.getElementById("resetBtn");
const taskForm = document.getElementById("taskForm");
const taskInput = document.getElementById("taskInput");
const taskList = document.getElementById("taskList");

const initialTasks = ["مراجعة معمارية المشروع", "تجربة رندر صور Nano Banana 2.1"];

function renderTime() {
  const m = String(Math.floor(remaining / 60)).padStart(2, "0");
  const s = String(remaining % 60).padStart(2, "0");
  clockEl.textContent = m + ":" + s;
}

toggleBtn.addEventListener("click", () => {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
    toggleBtn.textContent = "استئناف";
  } else {
    toggleBtn.textContent = "إيقاف مؤقت";
    timerId = setInterval(() => {
      if (remaining > 0) {
        remaining--;
        renderTime();
      } else {
        clearInterval(timerId);
        timerId = null;
      }
    }, 1000);
  }
});

resetBtn.addEventListener("click", () => {
  clearInterval(timerId);
  timerId = null;
  remaining = 25 * 60;
  toggleBtn.textContent = "ابدأ الجلسة";
  renderTime();
});

function addTask(text) {
  const li = document.createElement("li");
  li.className = "task-item";
  li.innerHTML = "<span>" + text + "</span><small>✓</small>";
  li.addEventListener("click", () => li.classList.toggle("done"));
  taskList.prepend(li);
}

initialTasks.forEach(addTask);

taskForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = taskInput.value.trim();
  if (!val) return;
  addTask(val);
  taskInput.value = "";
});

renderTime();
</file_action>

يمكنك الآن تجربة المؤقت وإضافة المهام مباشرة في شاشة المعاينة، أو تعديل أي ملف من القائمة! *(ملاحظة: أضف مفتاح \`OPENROUTER_API_KEY\` لتفعيل التوليد الحر غير المحدود عبر Claude Sonnet 4 و Codex).*`;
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
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const files: Record<string, string> =
      body?.files && typeof body.files === "object" ? body.files : {};
    const selectedModel =
      typeof body?.model === "string" && body.model !== "auto"
        ? body.model
        : "anthropic/claude-sonnet-5.5";
    const runtimeError = typeof body?.runtimeError === "string" ? body.runtimeError : "";

    if (!prompt) {
      return new Response(JSON.stringify({ error: "يرجى كتابة المهمة البرمجية" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const keys = resolveApiKeys(req);

    // Format current project workspace files for the agent
    const workspaceSnapshot = Object.entries(files)
      .map(([path, content]) => `=== FILE: ${path} ===\n${content}\n=== END FILE ===`)
      .join("\n\n");

    const userTaskContent = `${
      runtimeError
        ? `⚠️ ظهر الخطأ البرمجي التالي أثناء التشغيل في المعاينة المعزولة، يرجى تحليله وإصلاحه:\n\`\`\`\n${runtimeError}\n\`\`\`\n\n`
        : ""
    }طلب المستخدم:\n${prompt}`;

    if (keys.openrouterKey) {
      const isAnthropic = selectedModel.startsWith("anthropic/");
      const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://personal-ai-studio.vercel.app",
          "X-Title": "Personal AI Studio — Agent",
        },
        body: JSON.stringify({
          model: selectedModel,
          stream: true,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content: isAnthropic
                ? [
                    {
                      type: "text",
                      text: AGENT_SYSTEM_PROMPT,
                      cache_control: { type: "ephemeral" },
                    },
                  ]
                : AGENT_SYSTEM_PROMPT,
            },
            {
              role: "user",
              content: isAnthropic
                ? [
                    {
                      type: "text",
                      text: `ملفات المشروع الحالية في مساحة العمل:\n\n${workspaceSnapshot || "(مساحة عمل فارغة)"}`,
                      cache_control: { type: "ephemeral" },
                    },
                    {
                      type: "text",
                      text: userTaskContent,
                    },
                  ]
                : `ملفات المشروع الحالية:\n\n${workspaceSnapshot}\n\n${userTaskContent}`,
            },
          ],
        }),
      });

      if (!upstream.ok || !upstream.body) {
        const errText = await upstream.text();
        return new Response(
          JSON.stringify({ error: `خطأ من الوكيل البرمجي: ${errText.slice(0, 260)}` }),
          { status: upstream.status, headers: { "Content-Type": "application/json" } }
        );
      }

      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encodeSse({ type: "meta", model: selectedModel, isDemo: false })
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
                const dataStr = line.slice(5).trim();
                if (!dataStr || dataStr === "[DONE]") continue;
                try {
                  const parsed = JSON.parse(dataStr);
                  const delta = parsed?.choices?.[0]?.delta?.content;
                  if (typeof delta === "string" && delta.length > 0) {
                    controller.enqueue(encodeSse({ type: "delta", text: delta }));
                  }
                } catch {
                  // skip partial chunk
                }
              }
            }
          } finally {
            controller.enqueue(encodeSse({ type: "done" }));
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }

    // Interactive Demo Mode when no API key is set yet
    const demoResponse = buildDemoAgentOutput(prompt);
    const chunks = demoResponse.match(/[\s\S]{1,36}/g) || [demoResponse];

    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encodeSse({ type: "meta", model: selectedModel, isDemo: true })
        );
        for (const chunk of chunks) {
          controller.enqueue(encodeSse({ type: "delta", text: chunk }));
          await new Promise((r) => setTimeout(r, 12));
        }
        controller.enqueue(encodeSse({ type: "done" }));
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطأ غير متوقع";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
