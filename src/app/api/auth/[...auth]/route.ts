import { auth, authOrigin } from "@/server/auth";
import { selection } from "@/server/auth/access";
import { NextResponse } from "next/server";

const paths = new Set(["/api/auth/sign-in/email", "/api/auth/sign-up/email", "/api/auth/sign-out"]);

export async function POST(request: Request) {
  if (!paths.has(new URL(request.url).pathname)) return new Response(null, { status: 404 });
  try {
    if (request.headers.get("origin") !== authOrigin() ||
        request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return new Response(null, { status: 403 });
    }
    const result = await auth().handler(request);
    // Send session credentials exclusively through Better Auth's HttpOnly cookies.
    const response = new NextResponse(null, { status: result.status, headers: { "Cache-Control": "no-store" } });
    if (result.ok) response.cookies.delete(selection);
    for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    return Response.json({ error: "Authentication unavailable" }, { status: 503 });
  }
}
