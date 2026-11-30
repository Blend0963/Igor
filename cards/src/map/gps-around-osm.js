  // ----- what is around the car: OpenStreetMap's points (Overpass) -----
  // Each kind: its colour on the map, its name.
  var GPS_POI = {
    camera: { color: "#e5323b", name: "Radars" },
    fuel: {  color: "#d9a441", name: "Stations-service" },
    charging: {  color: "#5cc28f", name: "Bornes de recharge" },
    parking: {  color: "#3b8cff", name: "Parkings" },
    rest: {  color: "#5cc28f", name: "Aires de repos" },
    toilets: {  color: "#9aa0a8", name: "Toilettes" },
    hospital: {  color: "#e9e4da", name: "Hôpitaux" },
    pharmacy: {  color: "#2fbf71", name: "Pharmacies" },
    atm: {  color: "#8d7bf0", name: "Distributeurs" },
    restaurant: {  color: "#e0784a", name: "Restaurants" },
    cafe: {  color: "#a9714b", name: "Cafés" },
    supermarket: {  color: "#39b8c4", name: "Supermarchés" },
    car_wash: {  color: "#5aa9e6", name: "Lavages" },
    car_repair: {  color: "#a8434a", name: "Garages" },
    hotel: {  color: "#7e57c2", name: "Hôtels" },
    camping: {  color: "#7cb342", name: "Campings" },
    bakery: {  color: "#f2c14e", name: "Boulangeries" },
    bank: {  color: "#5c6bc0", name: "Banques" },
    post: {  color: "#f4d35e", name: "Postes" },
    police: {  color: "#2646a8", name: "Police" },
    attraction: {  color: "#d81b60", name: "Attractions" },
    museum: {  color: "#8d6e63", name: "Musées" },
    cinema: {  color: "#5e35b1", name: "Cinémas" },
    theme_park: {  color: "#f4511e", name: "Parcs d'attractions" },
    zoo: {  color: "#9ccc65", name: "Zoos" },
    beach: {  color: "#00acc1", name: "Plages" },
    station: {  color: "#78909c", name: "Gares" },
    airport: {  color: "#607d8b", name: "Aéroports" },
    car_rental: {  color: "#a1887f", name: "Locations de voitures" }
  };
  // Every kind by default (the owner's choice: all the places matter). They
  // come from the local SQLite base, one symbol layer, squares cached on the
  // screen; `pois:` in the card config can still list fewer.
  // The places drawn as full icons: the nearest GPS_ICON_MAX within
  // GPS_ICON_M of the car (and every camera); the others are coloured dots.
  var GPS_ICON_MAX = 25, GPS_ICON_M = 1500;
  var GPS_POI_DEFAULT = Object.keys(GPS_POI).filter(function (k) { return k !== "camera"; });
