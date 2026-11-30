  // ----- igor-messages-card: the phone's messages (and the call, above them) -----
  //   type: custom:igor-messages-card
  //   entity: sensor.historique_notifications_ia   # attribute `liste`: [{date, app, titre, message}]
  //   count: 5
  //   read: input_boolean.telephone_lire_messages   # the header's « Igor lit les nouveaux » switch
  //   call: { state: sensor.phone_state, caller: sensor.caller, answer: script.x, hangup: script.y, sms: script.y, sms_text: "…" }
  //   max_age_h: 12                                # only the messages of the last 12 hours (0: all)
  //   say: script.voiture_dire                     # « Lire »: Igor says it aloud
  //   reply: script.telephone_repondre             # « Répondre »: fields paquet, titre, texte
  //   callback: script.telephone_rappeler          # a missed call: « Rappeler »
  //   sms_callback: script.telephone_sms_rappel    # … « SMS » (field texte)
  //   eta: input_text.car_guide                    # « J'arrive à 18:27 » from the guidance
  //   replies: [ "Je conduis, je te rappelle", "OK 👍" ]
  //   dictate_target: input_text.reply_to          # « Dicter à Igor »: the message answered, kept there
  var MSG_APPS = { whatsapp: ["#5cc28f", "W"], sms: ["#6cc4f5", "S"], messaging: ["#6cc4f5", "S"], gmail: ["#e5a04c", "@"], gm: ["#e5a04c", "@"], telegram: ["#4fa3e0", "T"],
    teams: ["#c792ea", "T"], agenda: ["#f4d35e", "A"], calendar: ["#f4d35e", "A"], téléphone: ["#e5323b", "✆"], dialer: ["#e5323b", "✆"], messenger: ["#4f7df3", "M"], instagram: ["#e1306c", "I"], signal: ["#3a76f0", "S"] };
  // One message, whatever wrote it: Igor's own list, the old Node-RED one, or
  // Tasker's relay « HA_NOTIF · %anapp|package|title|text ».
  function msgOf(n) {
    n = n || {};
    var app = String(n.app || n.appli || ""), titre = String(n.titre || ""), txt = String(n.message || n.texte || ""), date = String(n.date || n.heure || "");
    var pkg = String(n.paquet || "");
    if (/^HA_NOTIF$/i.test(titre) && txt.indexOf("|") >= 0) {
      var p = txt.split("|");
      pkg = String(p[1] || ""); app = pkg.split(".").pop() || app; titre = p[2] || ""; txt = p.slice(3).join("|");
    }
    // The application named from its package first (« Android » or « App »
    // said nothing), then from the name given.
    var PKG = { "com.whatsapp": "whatsapp", "com.whatsapp.w4b": "whatsapp", "com.google.android.apps.messaging": "sms", "com.samsung.android.messaging": "sms",
      "org.telegram.messenger": "telegram", "org.forkclient.messenger.beta": "telegram", "org.thoughtcrime.securesms": "signal", "com.facebook.orca": "messenger",
      "com.microsoft.teams": "teams", "com.google.android.gm": "gmail", "com.google.android.dialer": "téléphone", "com.instagram.android": "instagram" };
    var low = (PKG[pkg] || app).toLowerCase(), key = Object.keys(MSG_APPS).find((k) => low.indexOf(k) >= 0);
    var look = key ? MSG_APPS[key] : ["#8a9099", (app[0] || "•").toUpperCase()];
    var NAMES = { whatsapp: "WhatsApp", gmail: "Gmail", gm: "Gmail", sms: "SMS", messaging: "SMS", telegram: "Telegram", signal: "Signal", messenger: "Messenger", teams: "Teams", instagram: "Instagram", "téléphone": "Téléphone" };
    var name = key && NAMES[key] ? NAMES[key] : app ? app[0].toUpperCase() + app.slice(1) : "";
    var call = /appel|dialer|téléphone/i.test(app) && /manqu|missed/i.test(titre + " " + txt);
    // A conversation (one can answer it) or a notification (franceinfo, a
    // parcel, an app): only a conversation gets « Répondre ».
    var chat = /whatsapp|messaging|\.mms|sms|telegram|securesms|signal|facebook\.orca|messenger|teams|instagram|discord|slack|viber|skype/i.test(pkg + " " + app) && !/fork/i.test(pkg + app);
    return { app: name, pkg: pkg, titre: titre, txt: txt, time: (date.match(/\d{1,2}:\d{2}/) || [""])[0], color: call ? "#e5323b" : look[0], letter: call ? "✆" : look[1], call: call, chat: chat };
  }
  // « 24/11/2026 18:03 », « 24/11/2026 18:03:12 », ISO… → milliseconds, or NaN.
  function msgWhen(n) {
    var d = String((n && (n.date || n.heure)) || "");
    var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})[ T,]+(\d{1,2}):(\d{2})/.exec(d);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
    var t = Date.parse(d);
    return isNaN(t) ? NaN : t;
  }
  class IgorMessagesCard extends IgorCard {
    setConfig(config) { if (!config || !config.entity) throw new Error("igor-messages-card: entity est requis"); this.config = config; }
    getCardSize() { return 6; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; padding: 12px 16px; overflow: hidden; }",
        ".top { display: flex; align-items: center; justify-content: space-between; } .rd { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--dim); cursor: pointer; } .rd.on { color: " + "#59d0e0" + "; }",
        // All the messages, scrolled inside the box only (the page does not move).
        ".list { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; }",
        ".m { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 12px; padding: 10px 6px; border-bottom: 1px solid var(--line); align-items: start; }",
        ".m.new { background: rgba(89,208,224,.07); box-shadow: inset 3px 0 " + "#59d0e0" + "; }",
        ".a { width: 32px; height: 32px; border-radius: 7px; display: grid; place-items: center; color: #08090b; font-weight: 700; font-size: 15px; }",
        ".w { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .w span { font-size: 12px; color: var(--dim); }",
        ".t { font-size: 14px; color: #c2c6cc; margin-top: 3px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
        ".hr { font-size: 12px; color: var(--dim); white-space: nowrap; } .empty { color: var(--dim); padding: 14px 4px; }",
        // CarPlay: who and which app, Lire / Répondre — never the text.
        ".cp { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 9px 6px; border-bottom: 1px solid var(--line); }",
        ".cp.new { background: rgba(89,208,224,.07); box-shadow: inset 3px 0 " + "#59d0e0" + "; }",
        ".cp .a { width: 42px; height: 42px; border-radius: 10px; font-size: 19px; }",
        ".cp .w { font-size: 19px; } .cp .w small { display: block; font-size: 12px; color: var(--dim); letter-spacing: .06em; margin-top: 2px; }",
        ".cnt { display: inline-block; min-width: 20px; padding: 0 5px; border-radius: 10px; background: #e5323b; color: #fff !important; font-weight: 700; line-height: 20px; font-size: 12px; text-align: center; margin-left: 8px; vertical-align: 3px; }",
        ".cp button.b { flex-direction: row; gap: 6px; min-height: 46px; padding: 0 14px; --mdc-icon-size: 18px; }",
        ".cp .l { border-color: " + "#59d0e0" + "; color: " + "#59d0e0" + "; } .cp .l ha-icon { color: " + "#59d0e0" + "; } .cp .r { border-color: " + CAR_OK + "; color: " + CAR_OK + "; } .cp .r ha-icon { color: " + CAR_OK + "; }",
        // Narrow (a folded phone, big text): the buttons keep their icon only, the name gets the room.
        ":host(.narrow) .cp { grid-template-columns: 38px minmax(0, 1fr) auto auto; gap: 8px; } :host(.narrow) .cp .a { width: 36px; height: 36px; font-size: 16px; }",
        ":host(.narrow) .cp button.b { padding: 0 12px; min-width: 52px; justify-content: center; } :host(.narrow) .cp button.b span { display: none; } :host(.narrow) .cp button.b { --mdc-icon-size: 22px; }",
        ":host(.narrow) .top { flex-wrap: wrap; } :host(.narrow) .rd { font-size: 10px; }",
        ".rep { position: fixed; inset: 0; z-index: 2147482000; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; }",
        ".rep .dl { width: min(760px, 90vw); background: #0d0f12; border: 1px solid var(--line); padding: 16px 18px; color: var(--fg); }",
        ".rep .q { display: flex; align-items: center; gap: 12px; padding: 15px 14px; border: 1px solid var(--line); margin-top: 10px; font-size: 19px; cursor: pointer; } .rep .q small { margin-left: auto; font-size: 12px; color: var(--dim); letter-spacing: .08em; }",
        ".rep .q.v { border-color: " + "#59d0e0" + "; color: " + "#59d0e0" + "; } .rep .x { cursor: pointer; color: var(--dim); }",
        ".call { display: grid; grid-template-columns: minmax(0, 1fr) 46%; gap: 14px; border: 1px solid var(--line); border-left: 3px solid " + CAR_OK + "; padding: 12px 14px; margin-bottom: 10px; }",
        ".call .who { display: flex; align-items: center; gap: 14px; } .av { width: 62px; height: 62px; border-radius: 50%; border: 3px solid " + CAR_OK + "; color: " + CAR_OK + "; display: grid; place-items: center; font-size: 28px; flex: none; }",
        ".call .n { font-size: 30px; line-height: 1.1; } .call .st { font-size: 11px; letter-spacing: .2em; text-transform: uppercase; color: " + CAR_OK + "; margin-bottom: 6px; }",
        ".cb { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr auto; gap: 8px; } .cb button.b { min-height: 64px; --mdc-icon-size: 28px; flex-direction: column; gap: 4px; }",
        ".cb .y { border-color: " + CAR_OK + "; color: " + CAR_OK + "; } .cb .y ha-icon { color: " + CAR_OK + "; } .cb .x { border-color: #e5323b; color: #e5323b; } .cb .x ha-icon { color: #e5323b; }",
        ".cb .s { grid-column: 1 / 3; min-height: 42px !important; flex-direction: row !important; gap: 8px; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var c = this.config, cl = c.call || {};
      // Narrow below 620 px of card: icon-only buttons (the Fold folded, big text).
      if (window.ResizeObserver) { this.ro = new ResizeObserver((en) => { var w = en[0] && en[0].contentRect.width; if (w) this.classList.toggle("narrow", w < 620); }); this.ro.observe(this); }
      this.callEl = el("div", "call", card); this.callEl.hidden = true;
      var who = el("div", "", this.callEl); this.callSt = el("div", "st", who);
      var w = el("div", "who", who); this.av = el("div", "av", w); this.callN = el("div", "n", w);
      var cb = el("div", "cb", this.callEl);
      var btn = (cls, ic, label, fn) => { var b = el("button", "b " + cls, cb); b.type = "button"; icon(b, ic); el("span", "", b, label); b.addEventListener("click", fn); return b; };
      var run = (svc, data) => { if (!svc || !this._hass) return; var p = String(svc).split("."); this._hass.callService(p[0], p[1], data || {}); };
      btn("y", "mdi:phone", "décrocher", () => run(cl.answer));
      btn("x", "mdi:phone-hangup", "refuser", () => run(cl.hangup));
      btn("s", "mdi:message-text-outline", "refuser + « je conduis »", () => run(cl.sms || cl.hangup, { sms: cl.sms_text || "Je conduis, je vous rappelle dès que possible." }));
      var top = el("div", "top", card);
      this.head = el("div", "h", top, "messages");
      this.rd = el("div", "rd", top, "● lecture auto");
      this.rd.hidden = !c.read;
      this.rd.addEventListener("click", () => { if (c.read && this._hass) this._hass.callService("input_boolean", "toggle", { entity_id: c.read }); });
      this.list = el("div", "list", card);
    }
    run(svc, data) { if (!svc || !this._hass) return; var p = String(svc).split("."); this._hass.callService(p[0], p[1], data || {}); }
    readOut(m) {
      // Igor says it (the head unit's voice): who, which app, the message.
      this.run(this.config.say || "script.voiture_dire", { message: (m.titre ? "Message de " + m.titre : "Message") + (m.app ? " sur " + m.app : "") + " : " + (m.txt || "sans texte") });
    }
    reply(m, sms) {
      var c = this.config, h = this._hass;
      if (this.repEl) this.repEl.remove();
      var ov = this.repEl = el("div", "rep", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) ov.remove(); });
      var top = el("div", "top", dl); el("div", "h", top, "répondre à " + (m.titre || "") + (m.app ? " · " + m.app : ""));
      var x = el("div", "x", top, "✕"); x.addEventListener("click", () => ov.remove());
      var g = c.eta && h && h.states[c.eta], eta = g ? String(g.state || "").split("|")[0] : "";
      var send = (text) => {
        ov.remove();
        if (sms) this.run(c.sms_callback, { texte: text });
        else this.run(c.reply || "script.telephone_repondre", { paquet: m.pkg || "", titre: m.titre || "", texte: text });
      };
      var opts = (c.replies || ["Je conduis, je te rappelle", "OK 👍"]).slice();
      if (/^\d{1,2}:\d{2}$/.test(eta)) opts.unshift("J'arrive à " + eta);
      opts.forEach((t, i) => { var q = el("div", "q", dl, "« " + t + " »"); if (!i && /^J'arrive/.test(t)) el("small", "", q, "heure du GPS"); q.addEventListener("click", () => send(t)); });
      // Dictated: the target is kept, Igor's voice asked; « réponds-lui que… »
      // reaches script.telephone_repondre, which answers the kept one.
      if (!sms && c.dictate_target) {
        var v = el("div", "q v", dl); icon(v, "mdi:microphone"); el("span", "", v, "Dicter à Igor"); el("small", "", v, "appuyer, puis parler");
        v.addEventListener("click", () => {
          ov.remove();
          h.callService("input_text", "set_value", { entity_id: c.dictate_target, value: ((m.pkg || "") + "|" + (m.titre || "")).slice(0, 250) });
          haAction(this, { action: "assist", pipeline_id: "preferred", start_listening: true });
        });
      }
    }
    update() {
      var h = this._hass, c = this.config, cl = c.call || {};
      if (!h || !this.list) return;
      var ps = cl.state && h.states[cl.state], ph = ps ? ps.state : "idle";
      var inCall = ph === "ringing" || ph === "offhook";
      this.callEl.hidden = !inCall;
      if (inCall) {
        var cs = cl.caller && h.states[cl.caller], n = cs ? String(cs.state) : "";
        if (!n || ["—", "unknown", "unavailable"].indexOf(n) >= 0) n = "Numéro inconnu";
        this.callN.textContent = n; this.av.textContent = n === "Numéro inconnu" ? "?" : n[0].toUpperCase();
        this.callSt.textContent = ph === "ringing" ? "appel entrant" : "en communication";
      }
      if (this.rd && c.read) { var on = h.states[c.read] && h.states[c.read].state === "on"; this.rd.classList.toggle("on", on); this.rd.textContent = on ? "● lecture auto" : "lecture auto coupée"; }
      // The phone away (`present`: in the car, by Bluetooth): its messages are not news here.
      var pr = c.present && h.states[c.present];
      if (pr && pr.state !== "on") {
        if (this.sig !== "away") { this.sig = "away"; this.list.innerHTML = ""; this.head.textContent = "messages";
          var w = el("div", "", this.list); w.style.cssText = "height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:20px 0";
          el("div", "", w, "✉").style.cssText = "font-size:28px;color:var(--faint)"; el("div", "", w, "Téléphone hors de la voiture").style.fontSize = "16px";
          el("div", "", w, "les messages reviennent dès qu'il se connecte").style.cssText = "font-size:13px;color:var(--dim)"; }
        return;
      }
      var st = h.states[c.entity], l = (st && st.attributes && st.attributes.liste) || [];
      // Only what is recent (`max_age_h`, 12 h by default): a message of
      // last month is not news on the road. Undated ones are dropped too.
      var maxAge = (c.max_age_h != null ? Number(c.max_age_h) : 12) * 3600000, all = l;
      if (maxAge > 0) { var nowMs = Date.now(); l = l.filter((n) => { var t = msgWhen(n); return !isNaN(t) && nowMs - t <= maxAge; }); }
      // Empty: why — nothing ever came (the relay from the phone is not
      // running), or only old ones (the last one's date).
      var lastAt = all.length ? msgWhen(all[0]) : NaN;
      this.emptyWhy = !st ? "l'entité " + c.entity + " n'existe pas" : !all.length ? "rien reçu du téléphone : vérifiez le relais des notifications (Tasker)" : "le dernier date du " + (isNaN(lastAt) ? String(all[0].date || all[0].heure || "?") : new Date(lastAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));
      var sig = JSON.stringify(l).length + "|" + (l[0] && JSON.stringify(l[0])) + "|" + inCall;
      if (sig === this.sig) return;
      this.sig = sig;
      this.head.textContent = "messages · " + l.length;
      this.list.innerHTML = "";
      if (!l.length) { el("div", "empty", this.list, "Aucun message récent"); if (this.emptyWhy) { var ew = el("div", "", this.list, this.emptyWhy); ew.style.cssText = "font-size:12px;color:var(--dim);margin-top:4px;line-height:1.4"; } return; }
      // One row a sender (and app): the newest first, the count of its messages.
      var groups = [], byKey = {};
      l.forEach((raw) => {
        var m = msgOf(raw), k = m.app + "|" + m.titre;
        if (byKey[k]) { byKey[k].n++; return; }
        m.n = 1; byKey[k] = m; groups.push(m);
      });
      var others = groups.filter((m) => !m.chat && !m.call);
      groups = groups.filter((m) => m.chat || m.call);
      this.head.textContent = "messages · " + groups.reduce((t, m) => t + m.n, 0);
      var max = (inCall ? Math.min(3, c.count || 5) : (c.count || 5)) - (others.length ? 1 : 0);
      if (!groups.length) el("div", "empty", this.list, "Aucun message");
      groups.slice(0, c.scroll === false ? Math.max(1, max) : 20).forEach((m, i) => {
        var row = el("div", "cp" + (i ? "" : " new"), this.list);
        var a = el("div", "a", row, m.letter); a.style.background = m.color;
        var w = el("div", "w", row); w.appendChild(document.createTextNode(m.titre || m.app));
        if (m.n > 1) el("span", "cnt", w, String(m.n));
        el("small", "", w, [m.call ? "appel manqué" : m.app, m.time].filter(Boolean).join(" · "));
        var b1 = el("button", "b l", row); b1.type = "button";
        var b2 = el("button", "b r", row); b2.type = "button";
        if (m.call) {
          icon(b1, "mdi:phone"); el("span", "", b1, "rappeler"); b1.addEventListener("click", () => this.run(c.callback));
          icon(b2, "mdi:message-text-outline"); el("span", "", b2, "sms"); b2.addEventListener("click", () => this.reply(m, true));
        } else {
          icon(b1, "mdi:play"); el("span", "", b1, "lire"); b1.addEventListener("click", () => this.readOut(m));
          icon(b2, "mdi:reply"); el("span", "", b2, "répondre"); b2.addEventListener("click", () => this.reply(m));
        }
      });
      // Everything else in one quiet line: no answer to give, Igor reads it if asked.
      if (others.length) {
        var row = el("div", "cp", this.list); row.style.opacity = "0.85";
        var ic = el("div", "a", row, "🔔"); ic.style.background = "#2a2f36"; ic.style.color = "var(--fg)";
        var w = el("div", "w", row), n = others.reduce((t, m) => t + m.n, 0);
        w.appendChild(document.createTextNode(n + (n > 1 ? " autres notifications" : " autre notification")));
        el("small", "", w, others.slice(0, 4).map((m) => m.app || m.titre).filter((v, i, a) => v && a.indexOf(v) === i).join(" · "));
        var b1 = el("button", "b l", row); b1.type = "button"; icon(b1, "mdi:play"); el("span", "", b1, "lire");
        b1.addEventListener("click", () => this.run(this.config.say || "script.voiture_dire", { message: others.slice(0, 3).map((m) => (m.app ? m.app + " : " : "") + (m.titre || "") + (m.txt ? ". " + m.txt : "")).join(". ") }));
        el("div", "", row);
      }
    }
  }

