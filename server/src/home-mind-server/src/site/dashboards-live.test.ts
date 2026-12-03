import { describe, expect, it } from "vitest";
import { liveDashboards } from "./dashboards.js";

describe("the site's copy of the dashboards", () => {
  it("is read again at once after invalidate(), not only after its minute", async () => {
    let reads = 0;
    const ask = async (m: readonly Record<string, unknown>[]) => m.map((q) => {
      if (q.type === "lovelace/dashboards/list") { reads++; return [{ url_path: "igor-admin", title: "Igor" }]; }
      return { views: [{ path: `v${reads}` }] };
    });
    const live = liveDashboards(ask);
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v1" }]);
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v1" }]);
    live.invalidate();
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v2" }]);
  });
  it("once read, an old copy answers at once while Home Assistant is read behind it", async () => {
    let reads = 0;
    let release: () => void = () => {};
    const ask = async (m: readonly Record<string, unknown>[]) => {
      if (m[0]?.type === "lovelace/dashboards/list" && ++reads > 1) await new Promise<void>((r) => { release = r; });
      return m.map((q) => (q.type === "lovelace/dashboards/list" ? [{ url_path: "igor-admin" }] : { views: [{ path: `v${reads}` }] }));
    };
    const live = liveDashboards(ask, new Map(), 0);
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v1" }]);
    // Home Assistant slow to answer: the copy kept answers without waiting.
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v1" }]);
    release();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect((await live()).get("igor-admin")?.views).toEqual([{ path: "v2" }]);
  });
});
