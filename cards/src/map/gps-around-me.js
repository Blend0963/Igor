  // ----- « Autour de moi »: the view at a walker's eyes -----
  // The camera comes down to the street, the map blurs, and only the places
  // worth it stay sharp: each says where it lies from here (its direction on
  // the compass strip, its distance, the minutes on foot). The phone's own
  // sensors turn the view (compass, gyroscope: the way the back of the phone
  // looks), the finger too; the phone laid flat brings the map back. A touch
  // on a place: the map opens out, the way there is drawn, its vignette shows.
  // Mountains far off stand on the horizon with their height.
  var AR_FILTERS = [["tout", "Tout", null], ["manger", "Manger", ["manger"]], ["voir", "À voir", ["tourisme", "nature"]], ["transport", "Transports", ["transport"]],
    ["courses", "Commerces", ["courses"]], ["argent", "Distributeurs", null, ["atm", "bank", "post", "post_office"]], ["sante", "Santé", ["sante", "services"]],
    ["rando", "Rando", null, ["viewpoint", "drinking_water", "water_point", "spring", "shelter", "alpine_hut", "wilderness_hut", "camp_site", "picnic_site", "toilets", "information"]]];
  var AR_PEAK = "M14,6L10.25,11L13.1,14.8L11.5,16C9.81,13.75 7,10 7,10L1,18H23L14,6Z";
  // Where the back of the phone looks (compass degrees), and how far up from
  // the ground (0: straight down, 90: the horizon) — the W3C's formula.
  function arLook(a, b, g) {
    var r = Math.PI / 180, cA = Math.cos(a * r), sA = Math.sin(a * r), cB = Math.cos(b * r), sB = Math.sin(b * r), cG = Math.cos(g * r), sG = Math.sin(g * r);
    var vx = -cA * sG - sA * sB * cG, vy = -sA * sG + cA * sB * cG, up = Math.acos(Math.max(-1, Math.min(1, cB * cG))) / r;
    // Held flat, the back looks at the ground: the top edge gives the way.
    var hd = Math.hypot(vx, vy) > 0.3 ? (Math.atan2(vx, vy) / r + 360) % 360 : (360 - a) % 360;
    return { heading: hd, up: up };
  }
