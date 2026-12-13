/** Une réponse de `route` en transports, de la forme du README d'igor-geo (5 options, arrêts intermédiaires, tracés fournis) : pour les essais. */
export function transportsRealiste(options = 5): Record<string, unknown> {
  const trace = (n: number, lon: number, lat: number): [number, number][] => Array.from({ length: n }, (_, i) => [lon + i * 0.0007, lat + i * 0.0004]);
  const arret = (i: number) => ({ name: `Arrêt numéro ${i} de la ligne`, lat: 48.85 + i * 0.002, lon: 2.35 + i * 0.002, time: "2026-12-12T14:08:00+01:00", hhmm: "14:08" });
  const option = (k: number) => {
    const legs = [
      { mode: "pedestrian", kind: "à pied", duration: 240, distance: 320, coords: trace(60, 2.3638, 48.8675), from: "", to: "Gare Saint-Lazare", dep: "14:02", arr: "14:06", stops: 0, color: "", line: "", intermediate: [] },
      { mode: "subway", kind: "métro", name: "M7", line: "7", headsign: "Mairie d'Ivry", color: "#F3A4BA", text_color: "#000000", color_source: "idfm", duration: 660, distance: 3400,
        departure: { ...arret(0), platform: "1" }, arrival: arret(80), intermediate: Array.from({ length: 80 }, (_, i) => arret(i + 1)), stops: 80,
        coords: trace(400, 2.3858, 48.8977), from: "Gare Saint-Lazare", to: "Gare de l'Est", dep: "14:06", arr: "14:17" },
      { mode: "cityTrain", kind: "RER", name: "RER J", line: "J", headsign: "Pontoise", color: "#CEC73D", text_color: "#000000", color_source: "here", duration: 900, distance: 12000,
        departure: arret(0), arrival: arret(80), intermediate: Array.from({ length: 80 }, (_, i) => arret(i + 1)), stops: 80,
        coords: trace(400, 2.3258, 48.8760), from: "Gare de l'Est", to: "Pontoise", dep: "14:20", arr: "14:35" },
      { mode: "pedestrian", kind: "à pied", duration: 330, distance: 400, coords: trace(60, 2.29, 48.9), from: "Pontoise", to: "", dep: "14:35", arr: "14:41", stops: 0, color: "", line: "", intermediate: [] },
    ];
    return {
      mode: "transit", dep: "14:02", arr: "14:41", dep_time: "2026-12-12T14:02:00+01:00", arr_time: "2026-12-12T14:41:00+01:00", trip_s: 2340 + k * 60, transfers: 1, walk_s: 570, walk_m: 720,
      lines: [{ mode: "subway", kind: "métro", line: "7", color: "#F3A4BA", text_color: "#000000" }, { mode: "cityTrain", kind: "RER", line: "J", color: "#CEC73D", text_color: "#000000" }],
      duration: 2130, distance: 16000, coords: trace(920, 2.3638, 48.8675), steps: Array.from({ length: 30 }, (_, i) => `Consigne ${i} : prenez le métro M7 direction Mairie d'Ivry`), legs,
    };
  };
  const routes = Array.from({ length: options }, (_, k) => option(k));
  return { enabled: true, ok: true, source: "here", route: routes[0], routes };
}
