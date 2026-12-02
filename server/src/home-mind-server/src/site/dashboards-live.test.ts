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
});
