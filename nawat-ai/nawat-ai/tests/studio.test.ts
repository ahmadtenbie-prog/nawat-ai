import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSessionToken,
  getSessionRole,
  recordFailedLogin,
  timingSafeEqualStrings,
  verifySessionToken,
} from "../src/lib/auth";
import { resolveSmartModel } from "../src/lib/models";
import {
  buildOpenRouterNanoBananaBody,
  extractImagesFromOpenRouterResponse,
} from "../src/lib/nano-banana";
import {
  applyFileActionsToWorkspace,
  parseAgentResponse,
} from "../src/lib/agent-parser";

describe("Security & Encrypted Session Auth", () => {
  it("signs and verifies HMAC-SHA256 session tokens for owner and assistant roles", async () => {
    const ownerToken = await createSessionToken("my-secret-key", "owner");
    const assistantToken = await createSessionToken("my-secret-key", "assistant");

    assert.equal(await verifySessionToken(ownerToken, "my-secret-key"), true);
    assert.equal(await verifySessionToken(assistantToken, "my-secret-key"), true);
    assert.equal(await getSessionRole(ownerToken, "my-secret-key"), "owner");
    assert.equal(await getSessionRole(assistantToken, "my-secret-key"), "assistant");

    assert.equal(await verifySessionToken(ownerToken, "wrong-secret"), false);
    assert.equal(await getSessionRole(ownerToken, "wrong-secret"), null);
    assert.equal(await verifySessionToken(`${ownerToken}a`, "my-secret-key"), false);
    assert.equal(await verifySessionToken("", "my-secret-key"), false);
  });

  it("performs constant-time string comparison accurately", () => {
    assert.equal(timingSafeEqualStrings("secret-123", "secret-123"), true);
    assert.equal(timingSafeEqualStrings("secret-123", "secret-124"), false);
    assert.equal(timingSafeEqualStrings("short", "longer-string"), false);
  });

  it("rate limits brute-force login attempts", () => {
    const testIp = "198.51.100.42";
    clearFailedLogins(testIp);
    for (let i = 0; i < 8; i++) {
      assert.equal(checkLoginRateLimit(testIp).allowed, true);
      recordFailedLogin(testIp);
    }
    const blocked = checkLoginRateLimit(testIp);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec > 0);
    clearFailedLogins(testIp);
    assert.equal(checkLoginRateLimit(testIp).allowed, true);
  });
});

describe("Smart Cost Auto-Router", () => {
  it("routes quick conversational queries to economical Claude Haiku 5.5", () => {
    const res = resolveSmartModel({
      requestedModel: "auto",
      promptText: "مرحبا كيف حالك اليوم؟",
      hasImages: false,
      hasLargeAttachment: false,
    });
    assert.equal(res.resolvedModel, "anthropic/claude-haiku-5.5");
  });

  it("routes coding and architecture tasks to Claude Sonnet 5.5", () => {
    const res = resolveSmartModel({
      requestedModel: "auto",
      promptText: "برمج لي تطبيق Next.js مع خوارزمية بحث سريعة وأصلح هذا الخطأ",
      hasImages: false,
      hasLargeAttachment: false,
    });
    assert.equal(res.resolvedModel, "anthropic/claude-sonnet-5.5");
  });

  it("routes Arabic image drawing requests directly to Nano Banana 2.1", () => {
    const res = resolveSmartModel({
      requestedModel: "auto",
      promptText: "ارسم صورة قلعة صحراوية عند الغروب بدقة عالية",
      hasImages: false,
      hasLargeAttachment: false,
    });
    assert.equal(res.resolvedModel, "google/gemini-nano-banana-2.1");
  });
});

describe("Nano Banana 2.1 Integration", () => {
  it("builds valid OpenRouter multimodal payload with reference images and 4K config", () => {
    const payload = buildOpenRouterNanoBananaBody({
      prompt: "Change background to rainy neon street",
      aspectRatio: "16:9",
      resolution: "4K",
      thinkingLevel: "high",
      referenceImages: ["data:image/png;base64,AAA", "data:image/png;base64,BBB"],
      stylePreset: "cinematic",
    });

    assert.equal(payload.model, "google/gemini-nano-banana-2.1");
    assert.deepEqual(payload.modalities, ["image", "text"]);
    assert.deepEqual(payload.image_config, {
      aspect_ratio: "16:9",
      image_size: "4K",
    });
    const messages = payload.messages as Array<{ content: unknown[] }>;
    assert.equal(messages[0].content.length, 3); // 2 reference images + 1 text prompt
  });

  it("extracts base64 and URL images from OpenRouter responses", () => {
    const mockChatResp = {
      choices: [
        {
          message: {
            content: "Here is your rendered image.",
            images: [{ image_url: { url: "data:image/png;base64,XYZ123" } }],
          },
        },
      ],
    };
    const res1 = extractImagesFromOpenRouterResponse(mockChatResp);
    assert.deepEqual(res1.images, ["data:image/png;base64,XYZ123"]);
    assert.equal(res1.captionText, "Here is your rendered image.");

    const mockImagesApiResp = {
      data: [{ b64_json: "RAWBASE64", media_type: "image/jpeg" }],
    };
    const res2 = extractImagesFromOpenRouterResponse(mockImagesApiResp);
    assert.deepEqual(res2.images, ["data:image/jpeg;base64,RAWBASE64"]);
  });
});

describe("Claude Code / Codex Agent Workspace Parser", () => {
  it("parses write, patch, delete file actions and python code runs", () => {
    const sample = `تم بناء التحديث بنجاح!
<file_action path="index.html" action="write">
<h1>Hello</h1>
</file_action>
<file_action path="app.js" action="patch">
<search>const x = 1;</search>
<replace>const x = 42;</replace>
</file_action>
<file_action path="legacy.js" action="delete"></file_action>
<run_code lang="python">
print(21 * 2)
</run_code>`;

    const parsed = parseAgentResponse(sample);
    assert.equal(parsed.cleanExplanation, "تم بناء التحديث بنجاح!");
    assert.equal(parsed.fileActions.length, 3);
    assert.equal(parsed.codeRuns.length, 1);
    assert.equal(parsed.codeRuns[0].lang, "python");

    const updated = applyFileActionsToWorkspace(
      {
        "app.js": "const x = 1;\nconsole.log(x);",
        "legacy.js": "// old",
      },
      parsed.fileActions
    );

    assert.equal(updated["index.html"], "<h1>Hello</h1>");
    assert.equal(updated["app.js"], "const x = 42;\nconsole.log(x);");
    assert.equal("legacy.js" in updated, false);
  });
});
