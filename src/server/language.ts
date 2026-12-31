import "server-only";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { identity } from "@/server/auth";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";
import { languageCookie, isLocale, type Locale } from "@/i18n/format";

export async function language(): Promise<{initial: Locale; sync: boolean}> {
  const jar = await cookies();
  const guest = jar.get(languageCookie)?.value;
  const session = jar.getAll().some(c => c.name.endsWith("better-auth.session_token")) ? await identity() : null;
  const [account] = session ? await getDb().select({locale:user.locale}).from(user)
    .where(eq(user.id, session.user.id)).limit(1) : [];
  const initial = account?.locale ?? (isLocale(guest) ? guest : "en");
  return {initial, sync: !!account && (!account.locale || guest !== initial)};
}
