  // ===== Igor · thèmes de la carte : la liste, sans éditeur =====
  // L'éditeur de thème (croquis 75) est retiré le 10 décembre 2026 : il ne
  // marchait pas. Reste la liste : les thèmes d'Igor (par usage : Conduite,
  // Ville, Randonnée, Transports, puis les autres), qui ne se suppriment pas, et
  // les thèmes de la personne, gardés par igor-geo (`/geo/themes`), chacun avec
  // « Supprimer » et une confirmation. Le thème se CHOISIT dans Explorer, sur le
  // téléphone (Calques) : le choix est propre à chaque appareil.
  //
  //   custom:igor-theme-editor   (le nom d'avant, gardé pour les tableaux de bord)
  //   custom:igor-map-themes     (le même, sous un nom juste)
  var MTH_USAGES = { conduite: "Conduite", ville: "Ville", randonnee: "Randonnée", transports: "Transports" };
  class IgorMapThemes extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._S = { defauts: [], miens: [], lu: false, msg: "", confirme: null, occupe: false }; }
    setConfig(c) { this._cfg = c || {}; }
    getCardSize() { return 6; }
    set hass(h) { var premier = !this._hass; this._hass = h; if (premier) this._charger(); }
    get hass() { return this._hass; }
    connectedCallback() { this._dessine(); }

    // Le site (nivesBase : /site/geo) ou Home Assistant (nives/geo) ; jamais de clé ici.
    _geo(method, sub) {
      var h = this._hass;
      if (h && h.nivesBase) {
        var opt = { method: method, headers: {} };
        if (method !== "GET") opt.headers["X-Igor-Site"] = "1";
        return fetch(String(h.nivesBase).replace(/\/$/, "") + "/themes" + sub, opt).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error((j && j.error) || "http " + r.status); return j; });
        });
      }
      if (h && h.callApi) return Promise.resolve(h.callApi(method, "nives/geo/themes" + sub));
      return Promise.reject(new Error("hors ligne"));
    }
    _charger() {
      var self = this, S = this._S;
      this._geo("GET", "/defauts").then(function (d) { S.defauts = (d && d.defauts) || []; self._dessine(); }).catch(function () {});
      this._geo("GET", "").then(function (l) { S.miens = (l && l.themes) || []; S.lu = true; self._dessine(); })
        .catch(function (e) { S.lu = true; S.msg = "Vos thèmes ne se lisent pas : " + (e && e.message || "erreur"); self._dessine(); });
    }
    // Seul un thème de la personne (12 chiffres hexadécimaux) se supprime ; un thème d'Igor (« depart:… ») jamais.
    static supprimable(id) { return typeof id === "string" && /^[0-9a-f]{12}$/.test(id); }
    _supprime(id) {
      var self = this, S = this._S;
      if (!IgorMapThemes.supprimable(id) || S.occupe) return;
      var t = S.miens.find(function (x) { return x.id === id; });
      S.occupe = true; S.msg = ""; this._dessine();
      this._geo("DELETE", "/" + id).then(function () {
        S.miens = S.miens.filter(function (x) { return x.id !== id; });
        S.msg = "« " + (t ? t.nom : "Thème") + " » est supprimé.";
      }).catch(function (e) { S.msg = "Pas supprimé : " + (e && e.message || "erreur"); })
        .then(function () { S.occupe = false; S.confirme = null; self._dessine(); });
    }
    _dessine() {
      var S = this._S, r = this.shadowRoot;
      var esc = function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); };
      var usage = function (u, nom) { return MTH_USAGES[u] && MTH_USAGES[u] !== nom ? "<span class='u'>" + MTH_USAGES[u] + "</span>" : ""; };
      var igor = S.defauts.map(function (d) {
        var t = d.theme || {};
        return "<li><div class='n'><b>" + esc(t.nom) + "</b>" + usage(t.usage, t.nom) + "<small>" + esc(d.ligne) + "</small></div><span class='i'>Thème d'Igor</span></li>";
      }).join("");
      var miens = S.miens.map(function (t) {
        var ok = IgorMapThemes.supprimable(t.id);
        var droite = !ok ? "" : S.confirme === t.id
          ? "<span class='q'>Supprimer ?</span><button class='oui' data-oui='" + t.id + "'" + (S.occupe ? " disabled" : "") + ">Oui, supprimer</button><button class='non' data-non='1'>Non</button>"
          : "<button class='sup' data-sup='" + t.id + "'>Supprimer</button>";
        return "<li><div class='n'><b>" + esc(t.nom) + "</b>" + usage(t.usage, t.nom) + "<small>" + (t.base === "standard" ? "Mapbox Standard" : "Style d'Igor") +
          ((Number(t.versions) | 0) > 1 ? " · " + (Number(t.versions) | 0) + " versions" : "") + "</small></div>" + droite + "</li>";
      }).join("");
      r.innerHTML = "<style>" +
        ":host{display:block;font-family:'Igor Barlow',Barlow,'Igor Rubik',Rubik,sans-serif;color:#ece7de}" +
        ".c{background:#1b1a18;border:1px solid #2c2a27;border-radius:16px;padding:16px}" +
        "h2{margin:0 0 4px;font-size:20px;font-weight:600}h3{margin:16px 0 6px;font-size:13px;color:#9a948a;font-weight:500;text-transform:uppercase;letter-spacing:.06em}" +
        "p{margin:0;color:#9a948a;font-size:14px}ul{list-style:none;margin:0;padding:0}" +
        "li{display:flex;align-items:center;gap:8px;padding:10px 12px;margin-bottom:6px;background:#22201e;border:1px solid #2c2a27;border-radius:12px}" +
        ".n{flex:1;min-width:0}.n b{font-size:16px;font-weight:500}.n small{display:block;color:#9a948a;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
        ".u{margin-left:8px;padding:1px 8px;border-radius:9px;font-size:12px;background:color-mix(in srgb,#5cc28f 22%,#22201e);color:#5cc28f}" +
        ".i{color:#6b665e;font-size:13px}.q{color:#e2a94a;font-size:14px}" +
        "button{font:inherit;font-size:14px;border-radius:10px;padding:7px 12px;cursor:pointer;border:1px solid #2c2a27;background:#22201e;color:#ece7de}" +
        "button.sup{color:#e0372f;border-color:#e0372f66}button.oui{background:#e0372f;border-color:#e0372f;color:#131211}button[disabled]{opacity:.5}" +
        ".m{margin-top:10px;color:#e2a94a;font-size:14px}" +
        "</style><div class='c'><h2>Thèmes de la carte</h2>" +
        "<p>Le thème se choisit dans Explorer, sur le téléphone (Calques). Ici, vous voyez ceux d'Igor et supprimez les vôtres.</p>" +
        "<h3>Thèmes d'Igor</h3><ul id='igor'>" + (igor || "<li><div class='n'><small>Lecture…</small></div></li>") + "</ul>" +
        "<h3>Vos thèmes</h3><ul id='miens'>" + (miens || "<li><div class='n'><small>" + (S.lu ? "Aucun thème à vous." : "Lecture…") + "</small></div></li>") + "</ul>" +
        (S.msg ? "<div class='m' id='msg'>" + esc(S.msg) + "</div>" : "") + "</div>";
      var self = this;
      r.querySelectorAll("[data-sup]").forEach(function (b) { b.addEventListener("click", function () { S.confirme = b.getAttribute("data-sup"); S.msg = ""; self._dessine(); }); });
      r.querySelectorAll("[data-non]").forEach(function (b) { b.addEventListener("click", function () { S.confirme = null; self._dessine(); }); });
      r.querySelectorAll("[data-oui]").forEach(function (b) { b.addEventListener("click", function () { self._supprime(b.getAttribute("data-oui")); }); });
    }
  }
