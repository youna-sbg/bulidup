import { T } from "@/i18n/provider";
import Link from "next/link";

export default function NotFound() {
  return <section><h1>{<T id={"Page not found"}/>}</h1><Link className="back" href="/">{<T id={"Back to overview"}/>}</Link></section>;
}
