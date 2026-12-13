  // ----- les mots du clavier flottant (croquis 129) -----
  // Trois mots proposés pendant la frappe : les mots de la maison d'abord (noms des pièces et des appareils
  // que la page lit, window.IgorMotsMaison), puis une liste de mots français légère livrée avec la page.
  // Champ vide : les phrases fréquentes et les dernières demandes, gardées sur le mur (localStorage, 30 jours,
  // 40 au plus) ; jamais envoyées ailleurs.
  var CLAVIER_MOTS = ("allume allumer allumez éteins éteindre éteignez ouvre ouvrir ferme fermer monte monter baisse baisser " +
    "lumière lumières lampe lampes volet volets store stores chauffage température télé télévision musique radio son volume " +
    "salon cuisine chambre chambres bureau entrée couloir garage jardin terrasse salle bain douche toilettes cave grenier escalier " +
    "maison porte portail fenêtre fenêtres alarme caméra caméras serrure aspirateur machine lave linge vaisselle four frigo " +
    "météo pluie soleil vent neige demain aujourd'hui ce soir matin midi après-midi semaine week-end lundi mardi mercredi jeudi vendredi samedi dimanche " +
    "heure heures minute minutes seconde secondes minuteur réveil rappel rappelle-moi rappelez-moi alerte agenda rendez-vous " +
    "quel quelle quels quelles quoi qui où quand comment combien pourquoi est-ce est sont il elle on nous vous ils elles " +
    "le la les un une des du de au aux et ou mais donc car ni pour par avec sans sous sur dans chez vers entre " +
    "mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs ce cet cette ces tout tous toute toutes " +
    "je tu fait faire mets mettre lance lancer joue jouer arrête arrêter pause reprends suivant précédent " +
    "montre montrer affiche afficher cherche chercher trouve trouver dis dire explique expliquer calcule calculer " +
    "bus train tram métro gare arrêt passage passages prochain prochains départ départs trajet itinéraire carte plan " +
    "restaurant boulangerie pharmacie supermarché magasin courses liste ajoute ajouter enlève retire note notes " +
    "combien temps fait-il fera-t-il va-t-il pleuvoir chaud froid degrés pourcent consommation énergie électricité " +
    "oui non merci bonjour bonsoir bonne nuit s'il te plaît plaît encore plus moins très trop assez bien mal " +
    "premier première deuxième troisième dernier dernière autre autres même ici là-bas maintenant bientôt tard tôt").split(" ");
  var CLAVIER_FREQUENTES = ["Quel temps fera-t-il demain ?", "Éteins tout", "Les prochains passages", "Mets un minuteur de 10 minutes", "Qu'est-ce que j'ai aujourd'hui ?"];
  var CLAVIER_HISTO = "igor.mur.demandes";
  var CLAVIER_HISTO_JOURS = 30;
  function clavierPlier(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  // Les mots de la maison : chaque mot (3 lettres et plus) des noms donnés par la page.
  function clavierMotsMaison() {
    var src = Array.isArray(window.IgorMotsMaison) ? window.IgorMotsMaison : [], vus = {}, mots = [];
    src.slice(0, 400).forEach(function (nom) {
      String(nom || "").toLowerCase().split(/[\s,.;:()/_-]+/).forEach(function (m) {
        if (m.length >= 3 && m.length <= 24 && !vus[m]) { vus[m] = 1; mots.push(m); }
      });
    });
    return mots;
  }
  // Trois mots qui commencent par `debut` (sans casse ni accents) : maison d'abord, puis la liste.
  function clavierPropositions(debut) {
    var d = clavierPlier(debut);
    if (!d) return [];
    var out = [], vus = {};
    [clavierMotsMaison(), CLAVIER_MOTS].forEach(function (liste) {
      for (var i = 0; i < liste.length && out.length < 3; i++) {
        var m = liste[i], p = clavierPlier(m);
        if (p.indexOf(d) === 0 && p !== d && !vus[p]) { vus[p] = 1; out.push(m); }
      }
    });
    return out;
  }
  function clavierHistorique() {
    var l = [];
    try { l = JSON.parse(localStorage.getItem(CLAVIER_HISTO) || "[]"); } catch (e) { l = []; }
    var limite = Date.now() - CLAVIER_HISTO_JOURS * 86400000;
    return (Array.isArray(l) ? l : []).filter(function (x) { return x && typeof x.t === "string" && typeof x.a === "number" && x.a >= limite; });
  }
  // Une demande envoyée : en tête de l'historique (une même phrase compte une fois de plus).
  function clavierNoter(texte) {
    var t = String(texte || "").trim().slice(0, 200);
    if (!t) return;
    var l = clavierHistorique(), p = clavierPlier(t), avant = l.filter(function (x) { return clavierPlier(x.t) === p; })[0];
    l = l.filter(function (x) { return clavierPlier(x.t) !== p; });
    l.unshift({ t: t, a: Date.now(), n: ((avant && avant.n) || 0) + 1 });
    try { localStorage.setItem(CLAVIER_HISTO, JSON.stringify(l.slice(0, 40))); } catch (e) { /* plein : tant pis */ }
  }
  // Champ vide : les phrases fréquentes (les plus redites, puis celles de la page) et les 3 dernières demandes.
  function clavierSuggestions() {
    var l = clavierHistorique();
    var frequentes = l.filter(function (x) { return (x.n || 1) >= 2; }).sort(function (a, b) { return (b.n || 1) - (a.n || 1); }).map(function (x) { return x.t; });
    CLAVIER_FREQUENTES.forEach(function (f) { if (frequentes.length < 3 && frequentes.indexOf(f) < 0) frequentes.push(f); });
    var dernieres = l.map(function (x) { return x.t; }).filter(function (t) { return frequentes.indexOf(t) < 0; }).slice(0, 3);
    return { frequentes: frequentes.slice(0, 3), dernieres: dernieres };
  }
