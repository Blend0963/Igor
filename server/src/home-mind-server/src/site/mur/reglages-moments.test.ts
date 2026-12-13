import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lecteurReglagesMoments, lireReglagesMoments, VIDES } from "./reglages-moments.js";

let dossier: string;
beforeEach(() => { dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mur-reg-")); });
afterEach(() => fs.rmSync(dossier, { recursive: true, force: true }));

describe("mur-moments.json", () => {
  it("sans fichier : aucune sonnette, les alertes par défaut", () => {
    expect(lecteurReglagesMoments(dossier)()).toEqual(VIDES);
    expect(lecteurReglagesMoments(undefined)()).toEqual(VIDES);
  });

  it("lit les sonnettes, les alertes et les fins", () => {
    const f = path.join(dossier, "mur-moments.json");
    fs.writeFileSync(f, JSON.stringify({ sonnettes: ["binary_sensor.sonnette"], fins: ["switch.lave_linge"] }));
    expect(lireReglagesMoments(f)).toEqual({ sonnettes: ["binary_sensor.sonnette"], fins: ["switch.lave_linge"] });
  });

  it("un fichier cassé ou mal formé donne des réglages vides, sans erreur", () => {
    const f = path.join(dossier, "mur-moments.json");
    fs.writeFileSync(f, "{ cassé");
    expect(lireReglagesMoments(f)).toEqual(VIDES);
    fs.writeFileSync(f, JSON.stringify({ sonnettes: ["pas un identifiant"] }));
    expect(lireReglagesMoments(f)).toEqual(VIDES);
  });
});
