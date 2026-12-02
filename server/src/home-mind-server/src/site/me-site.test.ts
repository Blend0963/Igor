import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import { createSiteRouter } from "./router.js";
import { DashboardWriter } from "./dashboard-writer.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], dashboards: ["igor-pc", "igor-admin"], home: "/igor-pc", home_narrow: "/igor-admin", edit: ["igor-pc", "igor-admin"] },
] });
async function me(writer: boolean) {
  const app = express();
  const editor = { read: async () => undefined, refresh: () => {}, ...(writer ? { writer: new DashboardWriter({ ask: async (m) => m.map(() => null) }) } : {}) };
  app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => ({}) } as never, editor }));
  const s = app.listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/site/api/me`, { headers: { "remote-user": "corentin", "remote-groups": "admins" } });
  s.close();
  return (await res.json()) as Record<string, unknown>;
}

describe("/me on the site", () => {
  it("gives home_narrow and the dashboards the role may edit", async () => {
    expect(await me(true)).toMatchObject({ home: "/igor-pc", home_narrow: "/igor-admin", edit: ["igor-pc", "igor-admin"] });
  });
  it("gives no dashboard to edit while the editor is off", async () => {
    expect(await me(false)).toMatchObject({ edit: [] });
  });
  it("home_narrow must be one of the role's dashboards, like home", () => {
    expect(() => parseRoles({ roles: [{ name: "x", groups: ["g"], dashboards: ["igor-pc"], home_narrow: "/igor-admin" }] })).toThrow(/home_narrow/);
  });
  it("home_narrow has the shape of home", () => {
    expect(() => parseRoles({ roles: [{ name: "x", groups: ["g"], home_narrow: "javascript:alert(1)" }] })).toThrow();
  });
});
