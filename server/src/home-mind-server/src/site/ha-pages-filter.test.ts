import { describe, it, expect } from "vitest";
import { isHaPage, withoutHaPageButtons, filterHaPages } from "./ha-pages-filter.js";
import type { Dashboard } from "./router.js";

const buttons = (...list: Record<string, unknown>[]) => ({ type: "custom:igor-buttons-card", buttons: list });

describe("isHaPage", () => {
  it.each(["/config", "/config/automation/dashboard", "/hassio/addon/x", "/developer-tools/state", "/history", "/logbook",
    "/energy", "/profile/general", "/media-browser/browser", "/lovelace-maison/0?edit=1", "/lovelace/edit", "/CONFIG/backup"])("%s → page de HA", (p) => {
    expect(isHaPage(p)).toBe(true);
  });
  it.each(["/igor-mur/accueil", "/lovelace-maison/0", "/configuration-igor", "https://example.invalid/config", "", 42, undefined])("%s → pas une page de HA", (p) => {
    expect(isHaPage(p)).toBe(false);
  });
});

describe("withoutHaPageButtons (tableaux envoyés au site et à l'application)", () => {
  const dash: Dashboard = {
    title: "Admin",
    views: [
      {
        path: "accueil",
        cards: [
          buttons(
            { icon: "mdi:cog", name: "Réglages", navigate: "/config" },
            { icon: "mdi:update", name: "Mises à jour", navigate: "/config/updates" },
            { icon: "mdi:monitor", name: "PC", service: "nives.screen" },
            { icon: "mdi:history", name: "Historique", tap_action: { action: "navigate", navigation_path: "/history" } },
            { icon: "mdi:pencil", name: "Modifier", navigate: "/lovelace-admin/0?edit=1" },
            { icon: "mdi:home", name: "Maison", navigate: "/igor-maison/0" },
          ),
          { type: "grid", cards: [buttons({ icon: "mdi:puzzle", name: "Modules", navigate: "/hassio/dashboard" }), { type: "custom:igor-mini-card", entity: "sensor.x" }] },
          { type: "conditional", conditions: [], card: buttons({ icon: "mdi:console", name: "Console", navigate: "/developer-tools/yaml" }) },
        ],
      },
      { path: "sections", sections: [{ cards: [buttons({ icon: "mdi:flash", name: "Énergie", navigate: "/energy" })] }] },
    ],
  };

  it("retire les boutons vers HA, garde « Mises à jour » (mdi:update) et le reste", () => {
    const out = withoutHaPageButtons(dash);
    const view = out.views[0] as { cards: Record<string, unknown>[] };
    const names = (view.cards[0].buttons as { name: string }[]).map((b) => b.name);
    expect(names).toEqual(["Mises à jour", "PC", "Maison"]);
  });

  it("une carte de boutons vidée disparaît (le site ne sait pas dessiner une carte vide), conditionnelle comprise", () => {
    const out = withoutHaPageButtons(dash);
    const view = out.views[0] as { cards: Record<string, unknown>[] };
    expect(view.cards).toHaveLength(2);
    expect((view.cards[1].cards as unknown[])).toEqual([{ type: "custom:igor-mini-card", entity: "sensor.x" }]);
    expect((out.views[1] as { sections: { cards: unknown[] }[] }).sections[0].cards).toEqual([]);
  });

  it("ne touche pas l'original (le tableau gardé en cache, l'éditeur)", () => {
    const before = JSON.stringify(dash);
    withoutHaPageButtons(dash);
    expect(JSON.stringify(dash)).toBe(before);
  });
});

describe("filterHaPages (enveloppe de liveDashboards)", () => {
  it("filtre chaque tableau et garde invalidate()", async () => {
    let invalidated = 0;
    const map = new Map<string, Dashboard>([["igor-admin", { views: [{ cards: [buttons({ name: "R", navigate: "/config" }, { name: "PC", service: "nives.screen" })] }] }]]);
    const live = Object.assign(async () => map, { invalidate: () => { invalidated++; } });
    const filtered = filterHaPages(live);
    const got = await filtered();
    const card = (got.get("igor-admin")!.views[0] as { cards: { buttons: { name: string }[] }[] }).cards[0];
    expect(card.buttons.map((b) => b.name)).toEqual(["PC"]);
    expect(await filtered()).toBe(got);
    filtered.invalidate();
    expect(invalidated).toBe(1);
  });
});
