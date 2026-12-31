import { T } from "@/i18n/provider";
import Link from "next/link";
import { Logout } from "@/components/logout";

export default function Forbidden() {
  return <main className="account"><h1>{<T id={"Access denied"}/>}</h1>
    <p>{<T id={"Your membership does not allow access to this workspace."}/>}</p>
    <Link href="/organizations" className="back">{<T id={"Choose organization"}/>}</Link><Logout/>
  </main>;
}
