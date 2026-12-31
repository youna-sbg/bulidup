import { eq } from "drizzle-orm";
import { z } from "zod";
import { authorized, Denied } from "@/server/auth/access";
import { authOrigin } from "@/server/auth";
import { organization } from "@/server/db/schema";

type Params = { params: Promise<{ id: string }> };

async function respond(operation: () => Promise<unknown>) {
  try {
    return Response.json(await operation(), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Denied) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export async function GET(_: Request, { params }: Params) {
  const { id } = await params;
  return respond(() => authorized(id, "workspace.read", async (_, context) => context));
}

export async function PATCH(request: Request, { params }: Params) {
  if (request.headers.get("origin") !== authOrigin()) return new Response(null, { status: 403 });
  const result = z.strictObject({ name: z.string().trim().min(1).max(120) })
    .safeParse(await request.json().catch(() => null));
  if (!result.success) return new Response(null, { status: 400 });
  const { id } = await params;
  return respond(() => authorized(id, "organization.rename", async (tx, { orgId }) => {
    const [updated] = await tx.update(organization).set(result.data)
      .where(eq(organization.id, orgId)).returning({ name: organization.name });
    if (!updated) throw new Denied(403);
    return updated;
  }));
}
