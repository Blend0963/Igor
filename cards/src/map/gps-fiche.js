  // ----- La fiche d'un lieu (croquis 59, images 3 et 5) -----
  // La fiche de gps-layers-igor-warnings.js (placeVignette) reste celle qui cherche
  // et remplit ; ici, sa présentation : des puces sous le nom (« Ouvert · ferme à
  // 23 h », la note, le prix, le genre), les actions en tuiles — Y aller · Appeler
  // (s'il y a un numéro) · Site (s'il y en a un) · Garder · Partager — et le reste
  // (Wikipédia, Réserver, Avis, Uber, Citymapper, Billet…) au second rang.
  // Une gare ou un arrêt : ses lignes en pastilles en tête, ses prochains passages,
  // et À pied · Garder · Partager.
  gpsWrap("placeVignette", function (orig, args) {
    var out = orig.apply(this, args);
    try { this.ficheDress(args[0]); } catch (e) { console.warn("igor-gps-card: fiche", e); }
    return out;
  });
  Object.assign(IgorGpsCard.prototype, {
    ficheDress(osm) {
      var el = this._pick && this._pick.getElement && this._pick.getElement();
      if (!el || !el.classList.contains("pvig") || !osm || !osm.ll) return;
      var p = osm.props || {};
      if (p.car || p.home) return;
      var name = (el.querySelector(".pv-n b") || {}).textContent || "Lieu", kindEl = el.querySelector(".pv-n small"), kind = kindEl ? kindEl.textContent : "";
      var at = { lat: osm.ll[1], lon: osm.ll[0] }, acts = el.querySelector(".pv-a"), links = el.querySelector(".pv-l"), kv = el.querySelector(".pv-kv"), dep = el.querySelector(".pv-dep");
      var sub = String(p.subclass || p.class || ""), of = GPS_PLACE_OF[p.subclass] || GPS_PLACE_OF[p.class];
      var isStop = of && of[0] === "transport" && /station|halt|subway|tram_stop|bus_stop|bus_station|train|platform|stop_position|railway|ferry/.test(sub + " " + (p.class || ""));
      el.classList.add("c59f");
      var btn = (label) => Array.prototype.find.call(acts.querySelectorAll("button"), (b) => (b.querySelector("span") || {}).textContent === label);
      var tile = (icon, label, fn) => { var b = gpsBtn(icon, label); b.addEventListener("click", (ev) => { ev.stopPropagation(); fn(b); }); acts.appendChild(b); return b; };
      // Le second rang : Wikipédia et le billet de train y vont, en puces.
      var toLinks = (b) => { if (!b) return; b.classList.add("pv-lb"); links.appendChild(b); links.hidden = false; };
      toLinks(btn("Wikipédia"));
      toLinks(btn("Billet"));
      var call = btn("Appeler");
      // Site : la tuile apparaît quand la fiche en trouve un (OpenStreetMap ou Foursquare).
      var site = tile("mdi:web", "Site", () => { if (site.dataset.href) window.open(site.dataset.href, "_blank", "noopener"); });
      site.hidden = true;
      // Garder : dans mes lieux (le site : partagé avec le téléphone).
      var keep = tile("mdi:bookmark-outline", "Garder", () => {
        var had = this.savedFind(at.lat, at.lon, name);
        var addr = this.ficheKv(kv, "Adresse");
        (had ? this.savedDrop(had.id) : this.savedKeep({ name: name, lat: at.lat, lon: at.lon, address: addr, kind: kind }))
          .then(() => { this.toast((had ? "Retiré de vos lieux · " : "Gardé dans vos lieux · ") + name, 2500); drawKeep(); })
          .catch((e) => this.toast("Garder · " + ((e && e.message) || "impossible pour l'instant"), 5000));
      });
      var drawKeep = () => { var on = !!this.savedFind(at.lat, at.lon, name); keep.classList.toggle("kept", on); keep.querySelector("ha-icon").setAttribute("icon", on ? "mdi:bookmark-check" : "mdi:bookmark-outline"); keep.querySelector("span").textContent = on ? "Gardé" : "Garder"; };
      drawKeep();
      this.savedLoad().then(drawKeep);
      tile("mdi:share-variant", "Partager", () => this.sharePlace(name, at.lat, at.lon, kind));
      // Une gare : À pied (le trajet à pied), Garder, Partager.
      if (isStop) {
        el.classList.add("pv-gare");
        var go = btn("Y aller");
        if (go) {
          var walk = gpsBtn("mdi:walk", "À pied", "on");
          walk.addEventListener("click", (ev) => { ev.stopPropagation(); this.travelMode = "pedestrian"; try { localStorage.setItem("igor-travel-mode", "pedestrian"); } catch (e) { /* */ } this.closePick(); this.chooseNext = true; this.setDestination({ lat: at.lat, lon: at.lon, name: name }, true); });
          go.replaceWith(walk);
        }
        if (call) call.classList.add("pv-never");
        site.classList.add("pv-never");
      }
      // Les puces : l'état d'ouverture d'après les horaires (OpenStreetMap), avant la note et le prix.
      var chips = document.createElement("div");
      chips.className = "pv-chips"; chips.hidden = true;
      var head = el.querySelector(".pv-h");
      head.parentNode.insertBefore(chips, head.nextSibling);
      var lines = null;
      var watch = () => {
        // Le site trouvé : la tuile ; ses puces en double au second rang s'en vont.
        Array.prototype.forEach.call(links.querySelectorAll("a"), (a) => {
          var t = (a.querySelector("span") || {}).textContent;
          if (t === "Site" && !site.dataset.href) { site.dataset.href = a.href; site.hidden = isStop; a.remove(); }
          else if (t === "Partager") a.remove();
        });
        links.hidden = !links.children.length;
        var oh = this.ficheKv(kv, "Horaires"), st = oh && gpsOpenState(oh);
        if (st && !chips.dataset.oh) {
          chips.dataset.oh = "1"; el.classList.add("pv-hasoh");
          var c = document.createElement("span"); c.className = "pv-chip k"; c.style.setProperty("--k", GPS_DA[st.k]);
          c.innerHTML = '<ha-icon icon="mdi:clock-outline"></ha-icon><span></span>'; c.lastChild.textContent = st.text;
          chips.insertBefore(c, chips.firstChild); chips.hidden = false;
        }
        // Une gare : ses lignes en pastilles, et « Gare · RER A, métro 1 » sous le nom.
        if (isStop && dep && !dep.hidden && !lines) {
          var seen = {}, pills = [];
          dep.querySelectorAll(".dp i").forEach((i) => { var t = i.textContent.trim(); if (t && !seen[t]) { seen[t] = 1; pills.push(i); } });
          if (pills.length) {
            lines = document.createElement("div"); lines.className = "pv-lines";
            pills.slice(0, 6).forEach((i) => { var q = i.cloneNode(true); lines.appendChild(q); });
            var n = el.querySelector(".pv-n"); n.insertBefore(lines, n.firstChild);
            if (kindEl) kindEl.textContent = (kind || "Gare") + " · " + pills.slice(0, 6).map((i) => i.textContent.trim()).join(", ");
          }
        }
      };
      watch();
      var mo = new MutationObserver(watch);
      [links, kv, dep].forEach((n) => { if (n) mo.observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); });
      el.addEventListener("igor-gone", () => mo.disconnect());
      setTimeout(() => mo.disconnect(), 120000);
    },
    // Une ligne de la fiche d'OpenStreetMap (Horaires, Adresse…) : sa valeur.
    ficheKv(kv, label) {
      var row = kv && Array.prototype.find.call(kv.querySelectorAll(":scope > div"), (d) => (d.querySelector("span") || {}).textContent === label);
      return row && row.querySelector("b") ? row.querySelector("b").textContent : "";
    }
  });
  GPS_C59_CSS.push([
    // Les puces sous le nom : l'état, la note, le prix, le genre (la ligne de Foursquare, en puces aussi).
    "#card .pv-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 8px; } #card .pv-chips[hidden] { display: none; }",
    "#card .pv-chip, #card .c59f .pv-r > span, #card .c59f .pv-r > b { display: inline-flex; align-items: center; gap: 6px; border-radius: 10px; padding: 5px 10px; font-size: 13px; font-weight: 400; background: " + GPS_DA.carte2 + "; color: " + GPS_DA.pale + "; white-space: nowrap; --mdc-icon-size: 14px; }",
    "#card .pv-chip.k { background: color-mix(in srgb, var(--k) 17%, " + GPS_DA.carte2 + "); color: var(--k); border: 1px solid color-mix(in srgb, var(--k) 45%, transparent); }",
    "#card .c59f .pv-r { padding: 0 16px 8px; gap: 6px; align-items: center; } #card .c59f .pv-r > i, #card .c59f .pv-r > small { display: none; }",
    "#card .c59f .pv-r > b.pv-star { color: " + GPS_DA.ambre + "; } #card .c59f .pv-r > b.pv-star::after { content: '/10'; color: " + GPS_DA.pale + "; margin-left: -2px; }",
    "#card .c59f .pv-r > .pv-open { color: " + GPS_DA.vert + "; } #card .c59f .pv-r > .pv-shut { color: " + GPS_DA.rouge + "; } #card .c59f.pv-hasoh .pv-r > .pv-open, #card .c59f.pv-hasoh .pv-r > .pv-shut { display: none; }",
    // Les tuiles : la principale un peu plus large, en couleur.
    "#card .c59f .pv-a { display: flex; gap: 8px; } #card .c59f .pv-a button { flex: 1 1 0; min-width: 0; } #card .c59f .pv-a button.on { flex: 1.3 1 0; } #card .c59f .pv-a button[hidden], #card .c59f .pv-a .pv-never { display: none !important; }",
    "#card .c59f .pv-a button.kept { color: " + GPS_DA.ambre + "; border-color: color-mix(in srgb, " + GPS_DA.ambre + " 50%, transparent); } #card .c59f .pv-a button.kept ha-icon { color: " + GPS_DA.ambre + "; }",
    "#card .c59f .pv-a button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }",
    // Le second rang : des puces, Wikipédia et Billet comme les liens.
    "#card .c59f .pv-l { order: 9; } #card .c59f .pv-l .pv-lb { flex: none; display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px; border-radius: 10px; border: 1px solid " + GPS_DA.trait + "; background: " + GPS_DA.carte2 + "; color: " + GPS_DA.texte + "; font: inherit; font-size: 12.5px; cursor: pointer; --mdc-icon-size: 16px; }",
    "#card .c59f .pv-l a { border-radius: 10px; color: " + GPS_DA.texte + "; } #card .c59f .pv-l ha-icon { color: " + GPS_DA.pale + "; }",
    // Une gare : les pastilles des lignes (leurs couleurs officielles) devant le nom.
    "#card .pv-lines { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; } #card .pv-lines i { min-width: 24px; height: 24px; padding: 0 6px; border-radius: 12px; display: inline-grid; place-items: center; font: 500 12px/1 'Igor Barlow', Barlow, sans-serif; font-style: normal; box-sizing: border-box; }",
    "#card .pv-gare .pv-h > i { display: none; } #card .pv-gare .pv-dep { margin: 0 16px 8px; padding: 0 12px; border-radius: 14px; background: " + GPS_DA.carte2 + "; } #card .pv-gare .pv-dep .pv-src { display: block; padding: 10px 0 4px; font-size: 12px; color: " + GPS_DA.sourd + "; text-transform: uppercase; }",
    "#card .pv-gare .pv-dep .dp { padding: 9px 0; font-size: 15px; } #card .pv-gare .pv-dep .dp i { border-radius: 12px; } #card .pv-gare .pv-dep .dp b.rt { color: " + GPS_DA.vert + "; font-family: inherit; }"
  ].join("\n"));
