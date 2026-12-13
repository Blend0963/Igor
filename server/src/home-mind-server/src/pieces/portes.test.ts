import { describe, expect, it } from "vitest";
import { demandeDeLAppareil, demandeDuSite } from "./portes.js";
import type { Role } from "../site/roles.js";
import type { Device } from "../site/devices.js";
import type { DeviceReach } from "../llm/device-turn.js";

const role = (geo: "none" | "carte" | "tout", o: Record<string, unknown> = {}): Role => ({ name: "r", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: true, device: false, geo, ...o }) as unknown as Role;

describe("le droit geo du rôle suit la demande de pièces (I-2)", () => {
  it("la porte du site", () => {
    const d = (g: "none" | "carte" | "tout") => demandeDuSite({ entete: "explorer", personne: "alice", role: role(g) });
    expect(d("none")?.geo).toBe("none");
    expect(d("tout")?.geo).toBe("tout");
  });

  it("la porte des applications", () => {
    const reach = { mayRead: () => true, mayCall: () => false } as unknown as DeviceReach;
    const d = (g: "none" | "carte" | "tout") => demandeDeLAppareil({ entete: "explorer", device: { id: "d1", owner: "alice" } as unknown as Device, role: role(g, { device: true }), reach });
    expect(d("none")?.geo).toBe("none");
    expect(d("carte")?.geo).toBe("carte");
  });
});
