import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { identity, authOrigin } from "@/server/auth";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";
import { languageCookie, isLocale } from "@/i18n/format";

export async function POST(request: Request) {
  const origin = authOrigin();
  if (request.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!isLocale(body?.locale)) return new Response(null, { status: 400 });
  const session = await identity();
  if (session) {
    await getDb().update(user).set({locale:body.locale}).where(eq(user.id,session.user.id));
  }
  const response = NextResponse.json({locale:body.locale});
  response.cookies.set(languageCookie,body.locale,{
    path:"/", maxAge:31536000, secure:origin.startsWith("https:"), httpOnly:true, sameSite:"lax",
  });
  return response;
}
