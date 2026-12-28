  // ===== relancer le tunnel d'internet =====
  // Le routeur ne sait pas qu'un tunnel WireGuard traîne après une coupure : on l'arrête et on le remet. La commande est un
  // script de Home Assistant, que chacun écrit pour son routeur ; Igor n'en montre le bouton que s'il existe sous l'un de ces
  // noms. Pendant qu'il tourne, l'état du script est « on » ; `last_triggered` dit la dernière relance, automatique comprise.
  var RELANCES_TUNNEL = ["script.relancer_tunnel", "script.relancer_vpn", "script.relancer_wireguard"];
  function relanceTunnel(states) {
    var id = RELANCES_TUNNEL.find(function (x) { return states && states[x] && states[x].state !== "unavailable"; });
    if (!id) return null;
    var s = states[id], a = s.attributes || {}, t = Date.parse(a.last_triggered || "");
    return { id: id, nom: String(a.friendly_name || "Relancer le tunnel").slice(0, 60), encours: s.state === "on", quand: isNaN(t) ? null : t };
  }
  function cleRelance(r) { return r ? [r.id, r.nom, r.encours, r.quand].join() : ""; }
  function lancerRelance(hass, id) { return hass.callService("script", "turn_on", {}, { entity_id: id }); }
