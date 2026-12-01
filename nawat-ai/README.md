# نواة AI (Nawat AI) — منصتك الشخصية للذكاء الاصطناعي

منصة ذكاء اصطناعي شخصية متكاملة مصممة للنشر المجاني على **Vercel** والعمل على الموبايل والكمبيوتر:

- **الشات الذكي (Claude Sonnet 4 / Opus 4 / Haiku + Codex):** مع الموجّه الذكي لتوفير التكلفة ودعم `Prompt Caching` ورفع ملفات `PDF` والصور والكود.
- **المساعد البرمجي (وضع Claude Code / Codex):** مساحة عمل متعددة الملفات مع **معاينة حية معزولة** وتشغيل Python (`Pyodide WASM`) و JavaScript بأمان تام.
- **استوديو Nano Banana 2.1 (`google/gemini-nano-banana-2.1`):** توليد صور حتى دقة `4K` وتعديل/دمج حتى 14 صورة مرجعية مع محسّن الوصف الذكي بالعربية عبر نفس مفتاح `OpenRouter`.
- **حماية المالك:** قفل مشفر للمنصة بتوقيع `HMAC-SHA256` وجلسة `HttpOnly` محمية ضد التخمين.

## النشر على Vercel مجاناً

أضف متغيري البيئة التاليين في إعدادات المشروع على Vercel قبل الضغط على **Deploy**:

1. `ACCESS_PASSWORD`: كلمة السر الخاصة لفتح موقعك.
2. `OPENROUTER_API_KEY`: مفتاحك الموحد من [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys).
