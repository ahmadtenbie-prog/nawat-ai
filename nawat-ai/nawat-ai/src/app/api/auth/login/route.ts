import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  UserRole,
  checkLoginRateLimit,
  clearFailedLogins,
  createSessionToken,
  getAssistantPassword,
  getConfiguredPassword,
  recordFailedLogin,
  timingSafeEqualStrings,
} from "@/lib/auth";

export async function GET() {
  const { isDefaultFallback } = getConfiguredPassword();
  return NextResponse.json({
    isDefaultFallback,
    hasAssistantLogin: Boolean(getAssistantPassword()),
  });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";

  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار ${rate.retryAfterSec} ثانية.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const submitted = typeof body?.password === "string" ? body.password.trim() : "";
    const { password: ownerPass } = getConfiguredPassword();
    const assistantPass = getAssistantPassword();

    let role: UserRole | null = null;
    if (submitted && timingSafeEqualStrings(submitted, ownerPass)) {
      role = "owner";
    } else if (
      submitted &&
      assistantPass &&
      timingSafeEqualStrings(submitted, assistantPass)
    ) {
      role = "assistant";
    }

    if (!role) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "كلمة المرور غير صحيحة. تأكد من إدخال كلمة السر الخاصة بك." },
        { status: 401 }
      );
    }

    clearFailedLogins(ip);
    const token = await createSessionToken(undefined, role);
    const res = NextResponse.json({ ok: true, role });

    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return res;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
