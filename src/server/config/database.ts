import { z } from "zod";

const connection = z.url({ protocol: /^postgres(ql)?$/ }).refine(value => {
  const url = URL.parse(value);
  return Boolean(url?.hostname && url.pathname.length > 1);
});

export function databaseUrl(value = process.env.DATABASE_URL) {
  const result = connection.safeParse(value);
  if (!result.success) {
    throw new Error("Set DATABASE_URL to a PostgreSQL URI with a host and database name.");
  }
  return result.data;
}
