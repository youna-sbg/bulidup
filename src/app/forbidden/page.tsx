import Link from "next/link";
import { Logout } from "@/components/logout";

export default function Forbidden() {
  return <main className="account"><h1>Access denied</h1>
    <p>Your membership does not allow access to this workspace.</p>
    <Link href="/organizations" className="back">Choose organization</Link><Logout/>
  </main>;
}
