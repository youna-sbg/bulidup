const loopback = new Set(["localhost","127.0.0.1","[::1]","::1","::ffff:127.0.0.1"]);

export function demoEnabled(headers: Headers, env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "development" || env.LAST_PIECE_DEMO !== "true") return false;
  const origin = URL.parse(env.BETTER_AUTH_URL ?? "");
  const database = URL.parse(env.DATABASE_URL ?? "");
  if (!origin || !database || !loopback.has(database.hostname) || database.searchParams.has("host") ||
      !loopback.has(origin.hostname) || headers.get("host")!==origin.host) return false;
  const forwarded = headers.get("x-forwarded-host");
  if (forwarded && forwarded !== origin.host) return false;
  const addresses = [headers.get("x-forwarded-for"),headers.get("x-real-ip")];
  return !headers.has("forwarded") && addresses.every(list=>!list || list.split(",").every(ip=>loopback.has(ip.trim())));
}
