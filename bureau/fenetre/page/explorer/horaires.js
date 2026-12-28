// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/map/gps-horaires.js : ne pas modifier à la main.
window.IgorHoraires = (function () {
  // ----- Les horaires d'OpenStreetMap, lus simplement -----
  // « Mo-Fr 08:00-19:00; Sa 09:00-12:00 », « Mo-Su 18:00-02:00 », « 24/7 »,
  // « Tu-Sa 12:00-14:00,19:00-22:30; Mo off ». Une règle plus loin l'emporte sur
  // les jours qu'elle nomme. Ce qui n'est pas compris (mois, semaines, fêtes
  // « PH », lever du soleil…) : null, et la fiche ne dit rien plutôt que faux.
  var GPS_OH_DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  var GPS_OH_JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  // Les intervalles de chaque jour (lundi = 0), en minutes ; la fin peut passer minuit (> 1440).
  function gpsOhParse(oh) {
    var s = String(oh || "").trim();
    if (!s || s.length > 300) return null;
    if (/^24\/7$/.test(s)) return GPS_OH_DAYS.map(() => [[0, 1440]]);
    var week = GPS_OH_DAYS.map(() => null), any = false;
    var rules = s.split(/\s*;\s*/).filter(Boolean);
    for (var r = 0; r < rules.length; r++) {
      var rule = rules[r].replace(/"[^"]*"/g, "").trim();
      if (/^(PH|SH)\b/.test(rule)) continue;                 // les jours fériés : laissés de côté
      var m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)?(.*)$/.exec(rule);
      var daysTxt = (m[1] || "").trim().replace(/\s*,$/, ""), rest = (m[2] || "").replace(/^,?\s*PH\s*(off)?\s*,?/, "").trim();
      var days = [];
      if (!daysTxt) days = [0, 1, 2, 3, 4, 5, 6];
      else daysTxt.split(/\s*,\s*/).forEach((part) => {
        var ab = part.split(/\s*-\s*/), a = GPS_OH_DAYS.indexOf(ab[0]), b = ab[1] ? GPS_OH_DAYS.indexOf(ab[1]) : a;
        for (var i = a, n = 0; n < 7; i = (i + 1) % 7, n++) { days.push(i); if (i === b) break; }
      });
      var spans;
      if (/^(off|closed)$/i.test(rest)) spans = [];
      else if (/^24\/7$/.test(rest) || /^00:00-24:00$/.test(rest)) spans = [[0, 1440]];
      else {
        spans = [];
        var parts = rest.split(/\s*,\s*/);
        for (var k = 0; k < parts.length; k++) {
          var t = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/.exec(parts[k]);
          if (!t) return null;
          var from = +t[1] * 60 + +t[2], to = +t[3] * 60 + +t[4];
          if (from > 1440 || to > 2880) return null;
          if (to <= from) to += 1440;
          spans.push([from, to]);
        }
      }
      days.forEach((d) => { week[d] = spans; });
      any = true;
    }
    return any ? week.map((w) => w || []) : null;
  }
  // « 23 h », « 20 h 30 ».
  function gpsOhHour(min) { min = ((min % 1440) + 1440) % 1440; var h = Math.floor(min / 60), m = min % 60; return h + " h" + (m ? " " + String(m).padStart(2, "0") : ""); }
  // L'état à l'instant `date` : {open, text, k} (k : vert ouvert, ambre bientôt fermé, sourd fermé), ou null.
  function gpsOpenState(oh, date) {
    var week = gpsOhParse(oh);
    if (!week) return null;
    var d = date || new Date(), wd = (d.getDay() + 6) % 7, now = d.getHours() * 60 + d.getMinutes();
    if (week.every((w) => w.length === 1 && w[0][0] === 0 && w[0][1] >= 1440)) return { open: true, text: "Ouvert 24 h/24", k: "vert" };
    var closes = null;
    week[wd].forEach((sp) => { if (now >= sp[0] && now < sp[1]) closes = Math.max(closes || 0, sp[1]); });
    week[(wd + 6) % 7].forEach((sp) => { if (sp[1] > 1440 && now + 1440 < sp[1]) closes = Math.max(closes || 0, sp[1] - 1440); });
    if (closes != null) {
      var soon = closes - now <= 45;
      return { open: true, text: (soon ? "Ferme bientôt" : "Ouvert") + " · ferme à " + gpsOhHour(closes), k: soon ? "ambre" : "vert" };
    }
    for (var n = 0; n < 7; n++) {
      var day = (wd + n) % 7, next = null;
      week[day].forEach((sp) => { if ((n > 0 || sp[0] > now) && (next == null || sp[0] < next)) next = sp[0]; });
      if (next != null) return { open: false, text: "Fermé · ouvre " + (n === 0 ? "à " : n === 1 ? "demain à " : GPS_OH_JOURS[day] + " à ") + gpsOhHour(next), k: "sourd" };
    }
    return { open: false, text: "Fermé", k: "sourd" };
  }
  return { etat: gpsOpenState };
})();
