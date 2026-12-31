import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { membership, organization, rolePermission } from "@/server/db/schema";
import { identity } from ".";

export const selection = "last-piece-org";
export type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Access = "workspace.read" | "organization.rename" | "invitations.read" | "model.write" | "simulation.write" | "decision.write";
type Context = { orgId: string; userId: string; role: string; name: string };

export class Denied extends Error {
  constructor(public status: 401 | 403) { super("Access denied"); }
}

async function scoped<T>(orgId: string, operation: (tx: Transaction, actor: string) => Promise<T>, consistentSnapshot = false) {
  const session = await identity();
  if (!session) throw new Denied(401);
  const actor = session.user.id;
  return getDb().transaction(async tx => {
    await tx.execute(sql`select set_config('app.actor', ${actor}, true), set_config('app.org', ${orgId}, true)`);
    return operation(tx, actor);
  }, consistentSnapshot ? { isolationLevel: "repeatable read" } : undefined);
}

const fields = { orgId: organization.id, role: membership.roleId, name: organization.name };

export function choices() {
  return scoped("", (tx, actor) => tx.select(fields).from(membership)
    .innerJoin(organization, eq(organization.id, membership.orgId))
    .where(and(eq(membership.userId, actor), isNull(membership.revokedAt)))
    .orderBy(organization.name, organization.id));
}

export async function authorized<T>(
  orgId: string, permission: Access, operation: (tx: Transaction, context: Context) => Promise<T>, consistentSnapshot = false,
) {
  if (!z.uuid().safeParse(orgId).success) throw new Denied(403);
  return scoped(orgId, async (tx, actor) => {
    const [context] = await tx.select(fields).from(membership)
      .innerJoin(organization, eq(organization.id, membership.orgId))
      .innerJoin(rolePermission, eq(rolePermission.roleId, membership.roleId))
      .where(and(eq(membership.userId, actor), eq(membership.orgId, orgId),
        isNull(membership.revokedAt), eq(rolePermission.permissionId, permission)));
    if (!context) throw new Denied(403);
    return operation(tx, { ...context, userId: actor });
  }, consistentSnapshot);
}

export async function currentWorkspace() {
  const orgId = (await cookies()).get(selection)?.value;
  if (!orgId) {
    if (!(await identity())) redirect("/login");
    redirect("/organizations");
  }
  try {
    return await authorized(orgId, "workspace.read", async (_, context) => context);
  } catch (error) {
    if (error instanceof Denied) redirect(error.status === 401 ? "/login" : "/forbidden");
    throw error;
  }
}
