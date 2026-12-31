import { databaseUrl } from "@/server/config/database";
import { findModule, modules } from "@/application/catalog";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { LanguageProvider } from "@/i18n/provider";
import { Shell } from "@/components/shell";

let mockPath="/";
jest.mock("next/navigation",()=>({usePathname:()=>mockPath}));

test("the shared workspace navigation exposes all five destinations and marks exactly the active route",()=>{
  const routes=modules.map(m=>"/"+m.slug);
  expect(new Set(routes).size).toBe(5);
  for(const route of routes) {
    mockPath=route;
    const html=renderToStaticMarkup(jsx(LanguageProvider,{initial:"en",sync:false,children:jsx(Shell,{organization:"Test",children:"Workspace"})}));
    const nav=html.match(/<nav\b[^>]*>(.*?)<\/nav>/s)![1];
    for(const target of routes) expect(nav).toContain(`href="${target}"`);
    const active=nav.match(/<a\b[^>]*aria-current="page"[^>]*>/g);
    expect(active).toHaveLength(1);expect(active![0]).toContain(`href="${route}"`);
  }
});

test("every module has a unique route and a planned scope", () => {
  expect(modules).toHaveLength(5);
  for (const entry of modules) {
    expect(findModule(entry.slug)).toBe(entry);
    expect(entry.planned.length).toBeGreaterThan(0);
  }
  expect(findModule("toString")).toBeUndefined();
});

test.each(["", "invalid", "https://localhost/db", "postgres://localhost/"])(
  "reject invalid database configuration (%s)", value => {
    expect(() => databaseUrl(value)).toThrow(/^Set DATABASE_URL/);
  }
);

test("validate a URI without opening a connection", () => {
  const uri = "postgresql://localhost/test";
  expect(databaseUrl(uri)).toEqual(uri);
});
