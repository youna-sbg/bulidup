import { eq } from "drizzle-orm";
import { authorized, Denied } from "@/server/auth/access";
import { invitation } from "@/server/db/schema";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const rows = await authorized(id, "invitations.read", (tx, { orgId }) =>
      tx.select({
        id: invitation.id, email: invitation.email, role: invitation.roleId,
        expiresAt: invitation.expiresAt, acceptedAt: invitation.acceptedAt,
        revokedAt: invitation.revokedAt,
      }).from(invitation).where(eq(invitation.orgId, orgId)));
    return Response.json(rows, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Denied) return new Response(null, { status: error.status });
    throw error;
  }
}
