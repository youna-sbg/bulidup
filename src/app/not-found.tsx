import Link from "next/link";

export default function NotFound() {
  return <section><h1>Page not found</h1><Link className="back" href="/">Back to overview</Link></section>;
}
