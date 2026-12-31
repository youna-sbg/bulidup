import { T, Ui } from "@/i18n/provider";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authorized, choices, Denied, selection } from "@/server/auth/access";
import { authOrigin } from "@/server/auth";
import { Logout } from "@/components/logout";

function failed(error: unknown): never {
  if (error instanceof Denied) redirect(error.status === 401 ? "/login" : "/forbidden");
  throw error;
}

async function choose(form: FormData) {
  "use server";
  const id = String(form.get("id"));
  await authorized(id, "workspace.read", async () => true).catch(failed);
  (await cookies()).set(selection, id, {
    httpOnly: true, secure: authOrigin().startsWith("https:"), sameSite: "lax", path: "/",
  });
  redirect("/");
}

export default async function Organizations() {
  const list = await choices().catch(failed);
  return <main className="account">
    <div className="eyebrow">{<T id={"Last Piece"}/>}</div><h1>{<T id={"Choose organization"}/>}</h1>
    {!list.length && <p>{<T id={"No active memberships. Contact an organization owner."}/>}</p>}
    <form action={choose}>
      {list.map(item => <button className="primary" key={item.orgId} name="id" value={item.orgId}>
        {item.name} · {<Ui value={item.role}/>}
      </button>)}
    </form>
    <Logout/>
  </main>;
}
