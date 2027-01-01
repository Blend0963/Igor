/**
 * The gateway's own line to Home Assistant: plain REST with a token, and
 * nothing of the assistant's tools. What a role may do is decided by the
 * roles file alone (router.ts), not by what is exposed to the assistant.
 */
import type { HaGate, SiteState } from "./router.js";

/** States are read at most this often, however many pages are open. */
const STATES_TTL_MS = 1500;

export function createHaGate(haUrl: string, token: string, fetcher: typeof fetch = fetch): HaGate {
  const base = haUrl.replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  let cached: { at: number; states: SiteState[] } | undefined;
  let reading: Promise<SiteState[]> | undefined;

  async function read(): Promise<SiteState[]> {
    const res = await fetcher(`${base}/api/states`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
    const states = (await res.json()) as SiteState[];
    cached = { at: Date.now(), states };
    return states;
  }

  return {
    async states() {
      if (cached && Date.now() - cached.at < STATES_TTL_MS) return cached.states;
      reading ??= read().finally(() => {
        reading = undefined;
      });
      return reading;
    },
    async call(domain, service, entityIds, data, wantResponse, delaiMs = 8000) {
      const res = await fetcher(`${base}/api/services/${domain}/${service}${wantResponse ? "?return_response" : ""}`, {
        method: "POST",
        headers,
        body: JSON.stringify(entityIds.length ? { ...data, entity_id: entityIds } : data),
        signal: AbortSignal.timeout(delaiMs),
      });
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
      cached = undefined; // the next page read sees the result
      return wantResponse ? ((await res.json()) as { service_response?: unknown }).service_response : undefined;
    },
    async history(start, entityIds) {
      const url = `${base}/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${entityIds.join(",")}&minimal_response&no_attributes`;
      const res = await fetcher(url, { headers, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
      return res.json();
    },
    async picture(path) {
      // Le chemin vient d'un attribut d'entité : jamais une remontée ni un encodage qui en cacherait une.
      if (!path.startsWith("/") || path.startsWith("//") || /\.\.|[%\\\s]/.test(path.split("?")[0])) throw new Error("chemin d'image refusé");
      const res = await fetcher(base + path, { headers: { Authorization: headers.Authorization }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
      return { type: res.headers.get("content-type") ?? "application/octet-stream", body: Buffer.from(await res.arrayBuffer()) };
    },
  };
}
