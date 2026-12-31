import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { headers } from "next/headers";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";

export function authOrigin() {
  const url = new URL(process.env.BETTER_AUTH_URL ?? "");
  if (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("Authentication requires HTTPS outside local development");
  }
  return url.origin;
}

function configure() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing authentication secret");
  const baseURL = authOrigin();
  return betterAuth({
    baseURL, secret,
    database: drizzleAdapter(getDb(), { provider: "pg", schema, transaction: true }),
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: {
      expiresIn: 60 * 60 * 12,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: baseURL.startsWith("https:"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
    },
    rateLimit: { enabled: true, window: 60, max: 60 },
    telemetry: { enabled: false },
  });
}

let instance: ReturnType<typeof configure> | undefined;
export function auth() {
  return instance ??= configure();
}

export async function identity() {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie")) return null;
  return auth().api.getSession({ headers: requestHeaders });
}
