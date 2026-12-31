import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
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
type Context = { orgId: string; userId: string; role: string; name: string; demo: boolean };

// An atomic setup can call several application services before publishing its tenant.
// Each service still checks its own permission on the same authenticated transaction.
const unit = new AsyncLocalStorage<{tx:Transaction; actor:string; orgId:string}>();
export async function provisionWorkspace<T>(
  allocate:(tx:Transaction,actor:string)=>Promise<{orgId:string;fresh:boolean}>,
  populate:(tx:Transaction,orgId:string)=>Promise<T>,
) {
  return scoped("", async (tx,actor)=>{
    const {orgId,fresh}=await allocate(tx,actor);
    await tx.execute(sql`select set_config('app.org',${orgId},true)`);
    return unit.run({tx,actor,orgId},async()=>{
      await authorized(orgId,"workspace.read",async (_,ctx)=>{
        if(!ctx.demo || ctx.role!=="owner") throw new Denied(403);
      });
      return {orgId,fresh,result:fresh?await populate(tx,orgId):null};
    });
  });
}

export class Denied extends Error {
  constructor(public status: 401 | 403) { super("Access denied"); }
}

async function scoped<T>(orgId: string, operation: (tx: Transaction, actor: string) => Promise<T>, consistentSnapshot = false) {
  const bound=unit.getStore();
  if(bound){
    if(bound.orgId!==orgId) throw new Denied(403);
    return operation(bound.tx,bound.actor);
  }
  const session = await identity();
  if (!session) throw new Denied(401);
  const actor = session.user.id;
  return getDb().transaction(async tx => {
    await tx.execute(sql`select set_config('app.actor', ${actor}, true), set_config('app.org', ${orgId}, true)`);
    return operation(tx, actor);
  }, consistentSnapshot ? { isolationLevel: "repeatable read" } : undefined);
}

const fields = { orgId: organization.id, role: membership.roleId, name: organization.name,
  demo:sql<boolean>`${organization.demoOwner} is not null` };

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
