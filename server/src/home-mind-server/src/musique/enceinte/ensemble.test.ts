import { describe, expect, it, vi, afterEach } from "vitest";
import { Ensemble, formatBrut } from "./ensemble.js";

const TYPE = "audio/pcm;rate=44100;bitrate=16;channels=2";
const IMAGE_MP3 = 1152, OCTETS_IMAGE = 192_000 / 8 / 44_100 * IMAGE_MP3;
afterEach(() => { vi.useRealTimers(); });

/** Du son brut, une seconde. */
const seconde = () => { const b = Buffer.alloc(44_100 * 4); for (let i = 0; i < 44_100; i++) { const v = Math.round(8000 * Math.sin(i / 10)); b.writeInt16LE(v, i * 4); b.writeInt16LE(v, i * 4 + 2); } return b; };
function monte() {
  vi.useFakeTimers({ now: 1_000_000 });
  let octets = 0;
  const e = new Ensemble((d) => { octets += d.length; });
  // Ce que l'appareil a reçu, en secondes de musique.
  return { e, secondes: () => (octets / OCTETS_IMAGE) * IMAGE_MP3 / 44_100 };
}

describe("Le son brut d'un groupe", () => {
  it("n'est lu que dans un format que le MP3 sait porter", () => {
    expect(formatBrut(TYPE)).toEqual({ images: 44_100, bits: 16, voies: 2 });
    expect(formatBrut("audio/pcm;rate=48000;bitrate=24;channels=1")).toEqual({ images: 48_000, bits: 24, voies: 1 });
    expect(formatBrut("audio/pcm;rate=96000;bitrate=24;channels=2")).toBeUndefined();
    expect(formatBrut("audio/mpeg")).toBeUndefined();
    expect(new Ensemble(() => {}).ouvre("audio/mpeg")).toBe(false);
  });
});

describe("Tenir l'heure", () => {
  it("donne du silence en attendant, et rien de Music Assistant avant l'heure dite", () => {
    const { e, secondes } = monte();
    e.ouvre(TYPE);
    expect(secondes()).toBeCloseTo(1.2, 1);
    e.recoit(seconde());
    expect(secondes()).toBeCloseTo(1.2, 1);
    expect(e.ms).toBe(0);
    vi.advanceTimersByTime(300); e.entend(0);
    vi.advanceTimersByTime(2_000);
    expect(secondes()).toBeCloseTo(3.2, 1);
    e.ferme();
  });
  it("pose la musique là où elle s'entendra à l'heure : le début, encore muet, passe sous le silence", () => {
    const { e, secondes } = monte();
    e.ouvre(TYPE); e.recoit(seconde());
    vi.advanceTimersByTime(500); e.entend(0);          // l'appareil joue depuis 485 ms (trajet et encodeur compris)
    e.part(Date.now() + 500);
    vi.advanceTimersByTime(1);                         // le son en attente se convertit au tour d'après
    // L'image 0 s'entendra 515 ms après le début : la fin de cette seconde est à 1,515 s, et non à 1,2 + 1.
    expect(secondes()).toBeCloseTo(1.515, 1);
    e.recoit(seconde());
    expect(secondes()).toBeCloseTo(2.515, 1);
    e.ferme();
  });
  it("dit à Music Assistant l'heure exacte, sans dépasser ce qui est reçu", () => {
    const { e } = monte();
    e.ouvre(TYPE); e.recoit(seconde()); e.part(Date.now() + 200);
    vi.advanceTimersByTime(700);
    expect(e.ms).toBe(500);
    vi.advanceTimersByTime(5_000);
    expect(e.ms).toBe(1_000);
    e.ferme();
  });
  it("recale un appareil en retard, sans croire un seul mot arrivé tard", () => {
    const { e, secondes } = monte();
    e.ouvre(TYPE); e.entend(0); e.part(Date.now());
    for (let i = 0; i < 4; i++) e.recoit(seconde());
    const avant = secondes();
    vi.advanceTimersByTime(3_000);
    expect(e.entend(2_000)).toBe(true);                // une seconde de retard, d'après un mot : le premier, à l'heure, l'emporte
    e.recoit(seconde());
    expect(secondes()).toBeCloseTo(avant + 1, 1);
    for (let i = 0; i < 4; i++) { vi.advanceTimersByTime(1_000); e.entend(2_000 + (i + 1) * 1_000); }
    e.recoit(seconde()); e.recoit(seconde());
    expect(secondes()).toBeCloseTo(avant + 2, 1);      // une seconde a été passée
    e.ferme();
  });
  it("renonce quand l'appareil est trop loin des autres", () => {
    const { e } = monte();
    e.ouvre(TYPE); e.part(Date.now()); e.recoit(seconde());
    vi.advanceTimersByTime(60_000);
    expect(e.entend(0)).toBe(true);
    expect(e.entend(5)).toBe(false);
    e.ferme();
  });
  it("se tait une fois fermé", () => {
    const { e, secondes } = monte();
    e.ouvre(TYPE); e.ferme();
    const s = secondes();
    e.recoit(seconde()); e.part(Date.now()); vi.advanceTimersByTime(1_000);
    expect(secondes()).toBe(s);
    expect(e.ferme()).toHaveLength(0);
  });

  it("ne croit pas un appareil qui dit jouer plus loin que ce qu'il a reçu", () => {
    vi.useFakeTimers();
    let octets = 0; const e = new Ensemble((b) => (octets += b.length));
    e.ouvre(TYPE); vi.advanceTimersByTime(300); const avant = octets;
    e.entend(3_600_000); e.entend(86_400_000); vi.advanceTimersByTime(1_000);
    expect(octets - avant).toBeLessThan(24_000 * 3); e.ferme(true);
  });

  it("fait attendre la source, puis convertit par tranches", () => {
    vi.useFakeTimers();
    let octets = 0, libres = 0; const e = new Ensemble((b) => (octets += b.length)); e.libre = () => libres++;
    e.ouvre(TYPE); for (let i = 0; i < 9; i++) e.recoit(seconde());
    expect(e.plein).toBe(false); for (let i = 0; i < 4; i++) e.recoit(seconde()); expect(e.plein).toBe(true);
    const avant = octets; e.part(Date.now() + 200);
    // D'une traite, deux secondes environ ; le reste vient ensuite.
    expect(octets - avant).toBeLessThan(24_000 * 2.5);
    vi.advanceTimersByTime(50); expect(octets - avant).toBeGreaterThan(24_000 * 11); expect(e.plein).toBe(false); expect(libres).toBe(1); e.ferme(true);
  });

  it("rend tout ce qui reste quand le son finit", () => {
    let octets = 0; const e = new Ensemble((b) => (octets += b.length));
    e.ouvre(TYPE); for (let i = 0; i < 5; i++) e.recoit(seconde());
    e.part(Date.now() + 200); const fin = e.ferme().length; octets += fin; expect(octets).toBeGreaterThan(24_000 * 4.5);
  });
});
