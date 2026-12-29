// Les lieux de la carte d'Igor sur le PC : les mêmes familles, couleurs, sortes et règles que sur le téléphone
// (igor-android : `FamilleBloc`, `GenresLieux`, `PoisMapbox`, `ReperesBloc`) ; un essai compare. Fonctions pures.
(function () {
  "use strict";
  // Les six premières ont leurs sortes ; les suivantes prennent le reste de leur genre.
  var FAMILLES = [
    { cle: "voir", nom: "À voir", rvb: "176, 144, 232", sortes: ["museum", "attraction", "theatre", "cinema", "art_gallery", "castle", "zoo", "aquarium", "theme_park", "monument", "viewpoint"] },
    { cle: "transports", nom: "Transports", rvb: "240, 189, 99", sortes: ["station", "subway", "tram_stop", "bus_station", "ferry_terminal", "airport"] },
    { cle: "manger", nom: "Manger", rvb: "236, 140, 104", sortes: ["restaurant", "fast_food", "cafe", "bar", "pub", "bakery", "ice_cream"] },
    { cle: "stations", nom: "Stations", rvb: "37, 169, 220", sortes: ["fuel", "charging_station"] },
    { cle: "parkings", nom: "Parkings", rvb: "110, 170, 235", sortes: ["parking"] },
    { cle: "parcs", nom: "Parcs", rvb: "130, 196, 146", sortes: ["park", "garden", "playground"] },
    { cle: "commerces", nom: "Commerces", rvb: "104, 190, 200", reste: "courses" },
    { cle: "sante", nom: "Santé", rvb: "120, 200, 160", reste: "sante" },
    { cle: "hotels", nom: "Hôtels", rvb: "190, 150, 220", reste: "hebergement" },
    { cle: "loisirs", nom: "Loisirs", rvb: "150, 200, 120", reste: "nature" },
    { cle: "services", nom: "Services", rvb: "150, 176, 196", reste: "services" },
    { cle: "auto", nom: "Auto", rvb: "110, 160, 225", reste: "voiture" }
  ];
  var GENRES = {
    restaurant: "manger", fast_food: "manger", food_court: "manger", cafe: "manger", bar: "manger", pub: "manger", beer: "manger",
    biergarten: "manger", ice_cream: "manger", bakery: "manger", pastry: "manger", confectionery: "manger", shop: "courses", mall: "courses",
    department_store: "courses", grocery: "courses", supermarket: "courses", convenience: "courses", greengrocer: "courses",
    clothing_store: "courses", clothes: "courses", shoes: "courses", alcohol_shop: "courses", wine: "courses", butcher: "courses", books: "courses",
    library_shop: "courses", florist: "courses", garden_centre: "courses", hairdresser: "courses", beauty: "courses", bicycle: "courses",
    music: "courses", laundry: "courses", dry_cleaning: "courses", hospital: "sante", clinic: "sante", pharmacy: "sante", chemist: "sante",
    doctors: "sante", doctor: "sante", dentist: "sante", veterinary: "sante", parking: "voiture", car: "voiture", car_repair: "voiture",
    car_wash: "voiture", charging_station: "voiture", car_rental: "voiture", car_parts: "voiture", tyres: "voiture", railway: "transport",
    station: "transport", halt: "transport", bus: "transport", bus_station: "transport", bus_stop: "transport", aerialway: "transport",
    airport: "transport", aerodrome: "transport", harbor: "transport", ferry_terminal: "transport", subway: "transport", tram_stop: "transport",
    bicycle_rental: "transport", attraction: "tourisme", viewpoint: "tourisme", museum: "tourisme", art_gallery: "tourisme", gallery: "tourisme",
    castle: "tourisme", monument: "tourisme", memorial: "tourisme", ruins: "tourisme", archaeological_site: "tourisme", theatre: "tourisme",
    cinema: "tourisme", zoo: "tourisme", aquarium: "tourisme", theme_park: "tourisme", artwork: "tourisme", arts_centre: "tourisme",
    information: "tourisme", music_venue: "tourisme", park: "nature", garden: "nature", nature_reserve: "nature", campsite: "nature",
    camp_site: "nature", caravan_site: "nature", picnic_site: "nature", playground: "nature", swimming: "nature", swimming_pool: "nature",
    water_park: "nature", golf: "nature", stadium: "nature", sports_centre: "nature", pitch: "nature", beach: "nature", dog_park: "nature",
    lodging: "hebergement", hotel: "hebergement", hostel: "hebergement", guest_house: "hebergement", motel: "hebergement", apartment: "hebergement",
    chalet: "hebergement", bank: "services", atm: "services", post: "services", post_office: "services", police: "services",
    fire_station: "services", town_hall: "services", townhall: "services", library: "services", school: "services", college: "services",
    university: "services", kindergarten: "services", place_of_worship: "services", cemetery: "services", grave_yard: "services",
    toilets: "services", drinking_water: "services", water_point: "services", spring: "nature", shelter: "nature", alpine_hut: "hebergement",
    wilderness_hut: "nature", recycling: "services"
  };
  var NOMS = {
    alpine_hut: "Refuge", wilderness_hut: "Cabane", shelter: "Abri", spring: "Source", water_point: "Point d'eau", drinking_water: "Eau potable",
    peak: "Sommet", restaurant: "Restaurant", fast_food: "Restauration rapide", cafe: "Café", bar: "Bar", pub: "Pub", bakery: "Boulangerie",
    ice_cream: "Glacier", supermarket: "Supermarché", convenience: "Supérette", pharmacy: "Pharmacie", hospital: "Hôpital", doctors: "Médecin",
    dentist: "Dentiste", parking: "Parking", car_repair: "Garage", car_wash: "Lavage", charging_station: "Borne de recharge", station: "Gare",
    bus_stop: "Arrêt de bus", viewpoint: "Point de vue", attraction: "Attraction", museum: "Musée", castle: "Château", monument: "Monument",
    memorial: "Mémorial", ruins: "Ruines", theatre: "Théâtre", cinema: "Cinéma", zoo: "Zoo", theme_park: "Parc d'attractions",
    artwork: "Œuvre d'art", information: "Office de tourisme", park: "Parc", campsite: "Camping", picnic_site: "Aire de pique-nique",
    playground: "Aire de jeux", swimming_pool: "Piscine", beach: "Plage", hotel: "Hôtel", bank: "Banque", atm: "Distributeur", post: "Poste",
    police: "Police", town_hall: "Mairie", library: "Bibliothèque", school: "École", place_of_worship: "Lieu de culte", toilets: "Toilettes"
  };
  // Le nom de l'icône de Mapbox, sinon sa classe -> la sorte de lieu d'Igor.
  var MAKI = {
    restaurant: "restaurant", "restaurant-pizza": "restaurant", "restaurant-noodle": "restaurant", "restaurant-seafood": "restaurant",
    "fast-food": "fast_food", cafe: "cafe", bar: "bar", beer: "pub", "ice-cream": "ice_cream", bakery: "bakery", confectionery: "confectionery",
    grocery: "supermarket", shop: "shop", "clothing-store": "clothes", shoe: "shoes", "alcohol-shop": "alcohol_shop", florist: "florist",
    hairdresser: "hairdresser", laundry: "laundry", music: "music", bicycle: "bicycle", pharmacy: "pharmacy", hospital: "hospital",
    doctor: "doctors", dentist: "dentist", veterinary: "veterinary", parking: "parking", "parking-garage": "parking", car: "car",
    "car-repair": "car_repair", "car-rental": "car_rental", "charging-station": "charging_station", rail: "station", "rail-metro": "subway",
    "rail-light": "tram_stop", bus: "bus_station", airport: "airport", ferry: "ferry_terminal", "bicycle-share": "bicycle_rental",
    attraction: "attraction", landmark: "attraction", monument: "monument", museum: "museum", "art-gallery": "art_gallery", castle: "castle",
    theatre: "theatre", cinema: "cinema", zoo: "zoo", aquarium: "aquarium", "amusement-park": "theme_park", information: "information",
    viewpoint: "viewpoint", park: "park", garden: "garden", campsite: "campsite", "picnic-site": "picnic_site", playground: "playground",
    swimming: "swimming_pool", golf: "golf", stadium: "stadium", "fitness-centre": "sports_centre", beach: "beach", "dog-park": "dog_park",
    lodging: "hotel", bank: "bank", post: "post", police: "police", "fire-station": "fire_station", "town-hall": "town_hall", library: "library",
    school: "school", college: "college", "place-of-worship": "place_of_worship", "religious-christian": "place_of_worship",
    "religious-jewish": "place_of_worship", "religious-muslim": "place_of_worship", cemetery: "cemetery", toilet: "toilets",
    "drinking-water": "drinking_water", recycling: "recycling", fuel: "fuel"
  };
  var CLASSES = {
    food_and_drink: "restaurant", food_and_drink_stores: "supermarket", store_like: "shop", lodging: "hotel", medical: "clinic", park_like: "park",
    education: "school", religion: "place_of_worship", sport_and_leisure: "sports_centre", arts_and_entertainment: "attraction",
    historic: "monument", landmark: "attraction", visitor_amenities: "information", commercial_services: "shop", public_facilities: "town_hall"
  };
  var ZOOM_LIEUX = 13.4, MEME_NOM_M = 120, LIEUX_MAX = 40, NOMS_MAX = 24;

  function dans(table, cle) { return typeof cle === "string" && Object.prototype.hasOwnProperty.call(table, cle) ? table[cle] : ""; }
  function trouver(cle) { return FAMILLES.filter(function (f) { return f.cle === cle; })[0] || null; }
  function familleDe(sorte) {
    var prise = FAMILLES.filter(function (f) { return f.sortes && f.sortes.indexOf(sorte) >= 0; })[0], genre = dans(GENRES, sorte);
    return prise || FAMILLES.filter(function (f) { return f.reste && f.reste === genre; })[0] || null;
  }
  function metres(a, b) { var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 6371000; }
  function norme(nom) { return nom.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function court(nom) { return nom.length > 24 ? nom.slice(0, 23).trim() + "…" : nom; }
  function mot(v) { return typeof v === "string" ? v.trim().slice(0, 80) : ""; }
  function rang(v) { return typeof v === "number" && isFinite(v) ? v : 9; }

  // Ce que portent les tuiles de Mapbox : { p: propriétés, lon, lat }.
  function lieux(brut) {
    var vus = {}, l = [];
    brut.forEach(function (x) {
      var nom = mot(x.p.name_fr) || mot(x.p.name), sorte = dans(MAKI, x.p.maki) || dans(CLASSES, x.p["class"]), f = sorte && familleDe(sorte), cle = x.lat.toFixed(5) + "," + x.lon.toFixed(5);
      if (!nom || !f || vus[cle]) return;
      vus[cle] = true;
      l.push({ cle: "mbx:" + cle, nom: nom, lat: x.lat, lon: x.lon, sorte: sorte, famille: f.cle, rang: rang(x.p.filterrank) });
    });
    return l;
  }
  function noms(brut) {
    var vus = {}, l = [];
    brut.forEach(function (x) {
      var nom = mot(x.p.name_fr) || mot(x.p.name), k = nom + "|" + Math.trunc(x.lat * 20);
      if (!nom || vus[k]) return;
      vus[k] = true;
      l.push({ cle: "nom:" + k, nom: nom, lat: x.lat, lon: x.lon, classe: mot(x.p["class"]), rang: rang(x.p.symbolrank) });
    });
    return l;
  }
  // Les lieux de Mapbox, puis ceux d'Igor qu'ils n'ont pas. Le même des deux côtés : un seul, avec ce que les deux en savent.
  function reunis(carte, geo) {
    var tous = carte.map(function (l) { return Object.assign({}, l); }), parNom = {};
    tous.forEach(function (l) { (parNom[norme(l.nom)] = parNom[norme(l.nom)] || []).push(l); });
    geo.forEach(function (g) {
      var n = norme(g.nom), meme = (parNom[n] || []).filter(function (l) { return metres(l, g) < MEME_NOM_M; })[0];
      if (meme) { ["id", "horaires", "adresse"].forEach(function (k) { if (!meme[k] && g[k]) meme[k] = g[k]; }); return; }
      var neuf = Object.assign({ rang: 3 }, g); tous.push(neuf); (parNom[n] = parNom[n] || []).push(neuf);
    });
    return tous;
  }
  // Ceux qu'on montre : les plus connus puis les plus proches du centre, jamais deux l'un sur l'autre.
  // ecran(lieu) -> {x, y}, ou null s'il n'est pas à l'écran ; pris : les places déjà occupées (les repères, le lieu choisi).
  function choisir(tous, o) {
    var places = (o.pris || []).slice(), g = [];
    tous.filter(function (l) { return !o.famille || l.famille === o.famille; })
      .map(function (l) { return { l: l, d: l.rang * 400 + metres(l, o.centre) }; }).sort(function (a, b) { return a.d - b.d; })
      .some(function (x) {
        var e = o.ecran(x.l);
        if (e && places.every(function (q) { return q.nom !== x.l.nom && (Math.abs(q.y - e.y) > 36 || Math.abs(q.x - e.x) > 178); })) { places.push({ x: e.x, y: e.y, nom: x.l.nom }); g.push(x.l); }
        return g.length >= LIEUX_MAX;
      });
    return g;
  }
  // Vu de haut : les quartiers d'une ville, puis les villes d'un pays.
  function deHaut(tous, o) {
    if (o.zoom < 2.5) return [];
    var places = (o.pris || []).slice(), g = [];
    tous.filter(function (n) { return n.classe === (o.zoom > 10 ? "settlement_subdivision" : "settlement"); })
      .sort(function (a, b) { return a.rang - b.rang || (a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0); })
      .some(function (n) {
        var e = o.ecran(n);
        if (e && places.every(function (q) { return q.nom !== n.nom && (Math.abs(q.y - e.y) > 36 || Math.abs(q.x - e.x) > 168); })) { places.push({ x: e.x, y: e.y, nom: n.nom }); g.push(n); }
        return g.length >= NOMS_MAX;
      });
    return g;
  }
  window.IgorFamilles = {
    FAMILLES: FAMILLES, GENRES: GENRES, NOMS: NOMS, MAKI: MAKI, CLASSES: CLASSES, ZOOM_LIEUX: ZOOM_LIEUX,
    trouver: trouver, familleDe: familleDe, nomDeSorte: function (s) { return dans(NOMS, s); }, metres: metres, court: court, lieux: lieux, noms: noms, reunis: reunis, choisir: choisir, deHaut: deHaut
  };
})();
