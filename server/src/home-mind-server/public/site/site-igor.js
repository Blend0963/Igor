// Talking to Igor on the site, and the screen that answers.
//
// The eye in the middle of the bar at the bottom opens it (or ?ecoute=1 in the address, for a button
// on a head unit or a phone's shortcut). Igor listens, answers aloud, and the
// screen shows the cards he picked among those of the visitor's dashboards:
// the very same cards, never a drawing of his own. Without a microphone, or
// without speech services on the server, the question is typed.
(function () {
  "use strict";
  var S, root, box, state = "closed", audio = null, recorder = null, stream = null, closeTimer = null, stopWatch = null, cards = [], wave = [];

  var CSS = [
    ":host { all: initial; --dock-h: 56px; font-family: var(--igor-font, var(--primary-font-family, sans-serif)); color: var(--primary-text-color, #ece7de); --red: var(--igor-signal, #e5323b); }",
    // The bar at the bottom: Igor's eye in its middle, on a strip of its own, never over the cards (croquis 54, 3).
    ".dock { position: fixed; left: 0; right: 0; bottom: 0; height: calc(var(--dock-h) + env(safe-area-inset-bottom, 0px)); padding-bottom: env(safe-area-inset-bottom, 0px); box-sizing: border-box; background: var(--primary-background-color, #131211); border-top: 1px solid var(--divider-color, rgba(236, 231, 222, .08)); display: flex; align-items: center; justify-content: center; z-index: 40; }",
    ".fab { width: 44px; height: 44px; border-radius: 50%; border: 5px solid var(--red); background: none; display: grid; place-items: center; cursor: pointer; padding: 0; box-sizing: border-box; transition: transform .15s; }",
    ".fab:hover { transform: scale(1.06); } .fab:active { transform: scale(.94); } .fab:focus-visible { outline: 2px solid var(--red); outline-offset: 3px; }",
    ".fab i { width: 36%; height: 36%; } .eye i { width: 28%; height: 28%; }",
    ".fab i, .eye i { border-radius: 50%; background: var(--red); display: block; }",
    ".veil { position: fixed; inset: 0; z-index: 50; background: var(--primary-background-color, #131211); display: none; flex-direction: column; padding: 4vh 4vw calc(3vh + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; opacity: 0; transition: opacity .25s; }",
    ".veil.on { display: flex; opacity: 1; }",
    ".head { display: flex; gap: 3vh; align-items: center; flex: none; }",
    ".eye { flex: none; width: 9vh; height: 9vh; min-width: 54px; min-height: 54px; border-radius: 50%; border: 1.1vh solid var(--red); display: grid; place-items: center; box-sizing: border-box; transition: transform .3s; }",
    ".listening .eye { animation: breathe 1.4s ease-in-out infinite; } .thinking .eye { animation: breathe .7s ease-in-out infinite; opacity: .7; }",
    "@keyframes breathe { 50% { transform: scale(1.12); box-shadow: 0 0 0 1.6vh color-mix(in srgb, var(--red) 18%, transparent); } }",
    ".listening.center .head, .thinking.center .head { flex: 1; flex-direction: column; justify-content: center; text-align: center; }",
    ".listening.center .eye, .thinking.center .eye { width: 20vh; height: 20vh; border-width: 2.4vh; }",
    ".q { color: var(--secondary-text-color, #9a948a); font-size: clamp(14px, 2.2vh, 20px); margin-bottom: .8vh; min-height: 1em; }",
    ".a { font-size: clamp(19px, 4vh, 40px); font-weight: 300; line-height: 1.22; }",
    ".hint { color: var(--disabled-text-color, #6b665e); font-size: clamp(12px, 1.8vh, 16px); margin-top: 1.2vh; }",
    ".scene { flex: 1; min-height: 0; display: grid; gap: var(--igor-gap, 14px); margin-top: 3vh; grid-auto-rows: minmax(220px, auto); align-content: start; overflow: auto; }",
    ".scene > div { min-height: 180px; min-width: 0; display: flex; flex-direction: column; } .scene > div > * { flex: 1; min-height: 0; }",
    ".acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 1.6vh; } .acts span { background: var(--card-background-color, #1b1a18); border-radius: 16px; padding: 6px 12px; font-size: 13px; color: var(--secondary-text-color); }",
    ".foot { display: flex; gap: 10px; margin-top: 2vh; flex: none; }",
    "input { flex: 1; min-width: 0; background: var(--card-background-color, #1b1a18); color: inherit; border: 0; border-radius: 22px; padding: 13px 18px; font: inherit; font-size: 16px; outline: none; }",
    "button.b { background: var(--card-background-color, #1b1a18); color: inherit; border: 0; border-radius: 22px; padding: 0 18px; font: inherit; font-size: 15px; cursor: pointer; min-height: 46px; }",
    "button.b.x { color: var(--secondary-text-color); }",
    // What moves: the voice's bars while Igor listens, the words that come one
    // by one, the cards that rise one after the other, the thread of time left.
    ".wave { display: none; gap: .7vh; align-items: center; height: 7vh; margin: 2.4vh 0 0; justify-content: center; } .listening .wave { display: flex; }",
    ".wave i { width: .7vh; min-width: 4px; height: 12%; border-radius: 1vh; background: currentColor; transition: height .12s ease-out; }",
    ".w { display: inline-block; opacity: 0; transform: translateY(.3em); animation: word .35s ease-out forwards; white-space: pre; }",
    "@keyframes word { to { opacity: 1; transform: none; } }",
    ".scene > div { animation: rise .55s cubic-bezier(.2,.7,.2,1) backwards; border-radius: var(--ha-card-border-radius, 14px); }",
    "@keyframes rise { from { opacity: 0; transform: translateY(4vh) scale(.97); } }",
    ".scene > div.gone { animation: leave .3s ease-in forwards; }",
    "@keyframes leave { to { opacity: 0; transform: translateY(2vh); } }",
    ".scene > div.new { box-shadow: 0 0 0 2px var(--primary-text-color, #ece7de); animation: rise .55s cubic-bezier(.2,.7,.2,1) backwards, ring 2.4s ease-out 1s forwards; }",
    "@keyframes ring { to { box-shadow: 0 0 0 2px transparent; } }",
    ".scene { transition: opacity .3s; } .scene.wait { opacity: .45; }",
    ".left { position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--disabled-text-color, #6b665e); transform-origin: left; transform: scaleX(0); }",
    "@keyframes left { from { transform: scaleX(1); } to { transform: scaleX(0); } }",
    "@media (max-width: 700px) { .scene { grid-template-columns: 1fr !important; } .veil { padding: 3vh 5vw; } }",
    "@media (prefers-reduced-motion: reduce) { .w, .scene > div, .scene > div.new, .scene > div.gone { animation: none; opacity: 1; transform: none; } .left { display: none; } }"
  ].join("\n");

  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function post(path, body, type) {
    return fetch(S.api + path, { method: "POST", credentials: "same-origin", headers: Object.assign({ "X-Igor-Site": "1" }, type ? { "Content-Type": type } : {}), body: body });
  }
  // A sentence written word by word.
  function words(node, text, step) {
    node.replaceChildren();
    String(text || "").split(/ +/).filter(Boolean).forEach(function (w, i, all) {
      el("span", "w", node, w + (i < all.length - 1 ? " " : "")).style.animationDelay = (i * step).toFixed(2) + "s";
    });
  }
  function set(next, center) {
    state = next;
    box.className = "veil on " + next + (center ? " center" : "");
  }
  function clearScene() {
    if (stopWatch) { stopWatch(); stopWatch = null; }
    cards = [];
    box.scene.replaceChildren();
    box.scene.classList.remove("wait");
    box.acts.replaceChildren();
  }
  function stopSound() {
    if (audio) { try { audio.pause(); } catch (e) { /* */ } audio = null; }
    if (recorder && recorder.state !== "inactive") { recorder.onstop = null; try { recorder.stop(); } catch (e) { /* */ } }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    recorder = null;
  }
  function close() {
    clearTimeout(closeTimer);
    stopSound();
    clearScene();
    state = "closed";
    box.className = "veil";
  }
  // The screen goes back to what it showed, and a thread says how long is left.
  function hold() { clearTimeout(closeTimer); box.left.style.animation = "none"; }
  function later(ms) {
    hold();
    closeTimer = setTimeout(close, ms);
    void box.left.offsetWidth;
    box.left.style.animation = "left " + ms + "ms linear forwards";
  }

  function show(answer) {
    set("answer");
    words(box.a, answer.answer || "…", 0.06);
    box.hint.textContent = "";
    box.acts.replaceChildren();
    (answer.actions || []).forEach(function (act) { el("span", "", box.acts, act.label); });
    var scene = answer.scene || [], hass = S.hass();
    // The cards already there that still serve stay where they are (the very
    // same ones) and slide to their new place; the others leave; the new ones
    // rise one after the other, ringed for a moment when they join others.
    var before = cards.map(function (c) { return { c: c, box: c.wrap.getBoundingClientRect() }; });
    var next = scene.map(function (cfg) {
      var key = JSON.stringify(cfg), old = null;
      cards.forEach(function (c) { if (!old && c.key === key && !c.taken) { old = c; c.taken = true; } });
      return old || { key: key, cfg: cfg, fresh: true };
    });
    cards.forEach(function (c) { if (!c.taken) { var w = c.wrap; w.classList.add("gone"); setTimeout(function () { w.remove(); }, 320); } });
    var kept = next.filter(function (c) { return !c.fresh; }).length, rank = 0;
    box.scene.classList.remove("wait");
    box.scene.style.gridTemplateColumns = "repeat(" + Math.max(1, Math.min(scene.length, 3)) + ", minmax(0, 1fr))";
    next.forEach(function (c) {
      c.taken = false;
      if (c.fresh) {
        c.fresh = false;
        c.card = S.createCard(c.cfg);
        c.card.hass = hass;
        c.wrap = el("div", kept ? "new" : "");
        c.wrap.style.animationDelay = (rank++ * 0.25) + "s";
        c.wrap.appendChild(c.card);
      } else c.wrap.classList.remove("new");
      box.scene.appendChild(c.wrap);
    });
    cards = next;
    before.forEach(function (b) {
      if (cards.indexOf(b.c) < 0) return;
      var now = b.c.wrap.getBoundingClientRect(), w = b.c.wrap;
      if (!b.box.width || !now.width) return;
      w.style.animation = "none";
      w.style.transformOrigin = "0 0";
      w.style.transform = "translate(" + (b.box.left - now.left) + "px," + (b.box.top - now.top) + "px) scale(" + (b.box.width / now.width) + "," + (b.box.height / now.height) + ")";
      void w.offsetWidth;
      w.style.transition = "transform .5s cubic-bezier(.2,.7,.2,1)";
      w.style.transform = "";
      setTimeout(function () { w.style.transition = ""; w.style.transformOrigin = ""; }, 520);
    });
    if (stopWatch) stopWatch();
    stopWatch = S.onHass(function (h) { cards.forEach(function (c) { c.card.hass = h; }); });
    if (S.me().voice && answer.answer) {
      post("/igor/tts", JSON.stringify({ text: answer.answer }), "application/json").then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
        if (!b || state !== "answer") return;
        audio = new Audio(URL.createObjectURL(b));
        audio.play().catch(function () { /* the browser wants a tap first */ });
      }).catch(function () {});
    }
    later(scene.length ? 60000 : 25000);
  }
  function ask(text) {
    text = String(text || "").trim();
    if (!text) { close(); return; }
    hold();
    stopSound();
    // A second question while cards are shown: they stay, dimmed, until the
    // answer says which ones still serve.
    var follow = state === "answer" && cards.length > 0;
    if (follow) box.scene.classList.add("wait"); else clearScene();
    words(box.q, "«\u00a0" + text + "\u00a0»", 0.07);
    box.a.textContent = "";
    box.hint.textContent = "Igor réfléchit…";
    set("thinking", !follow);
    post("/igor/ask", JSON.stringify({ text: text }), "application/json").then(function (r) {
      if (r.status === 403) throw new Error("Votre rôle ne permet pas de parler à Igor.");
      if (!r.ok) throw new Error("Igor ne répond pas pour l'instant.");
      return r.json();
    }).then(show).catch(function (e) {
      clearScene();
      set("answer");
      box.a.textContent = e.message || "Igor ne répond pas pour l'instant.";
      later(8000);
    });
  }

  // Listening: until a silence follows the words, or twelve seconds, or a tap.
  function listen() {
    hold();
    stopSound();
    clearScene();
    box.q.textContent = "";
    box.a.textContent = "";
    set("listening", true);
    if (!S.me().voice || !navigator.mediaDevices || !window.MediaRecorder) {
      box.hint.textContent = "Écrivez votre demande.";
      box.input.focus();
      return;
    }
    box.hint.textContent = "Igor écoute… touchez l'œil quand vous avez fini.";
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      if (state !== "listening") { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      var chunks = [], rec = recorder = new MediaRecorder(s);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        s.getTracks().forEach(function (t) { t.stop(); });
        stream = recorder = null;
        if (blob.size < 1200) { close(); return; }
        box.hint.textContent = "Igor transcrit…";
        set("thinking", true);
        post("/igor/stt", blob, (blob.type || "audio/webm").split(";")[0]).then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
          .then(function (j) { ask(j.text); })
          .catch(function () { set("answer"); box.a.textContent = "Je n'ai pas compris."; later(6000); });
      };
      rec.start();
      var stop = function () { if (rec.state !== "inactive") rec.stop(); };
      setTimeout(stop, 12000);
      try {
        var ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(), data = new Uint8Array(512), spoke = 0, quiet = 0;
        ctx.createMediaStreamSource(s).connect(an);
        var watch = setInterval(function () {
          if (rec.state === "inactive") { clearInterval(watch); ctx.close(); return; }
          an.getByteTimeDomainData(data);
          var peak = 0;
          for (var i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128));
          // The bars follow the voice: the newest level in the middle, the older ones outwards.
          wave.push(Math.min(1, peak / 60)); if (wave.length > 5) wave.shift();
          box.bars.forEach(function (b, k) { var v = wave[wave.length - 1 - Math.abs(k - 4)] || 0; b.style.height = Math.round(12 + v * 88) + "%"; });
          if (peak > 14) { spoke++; quiet = 0; } else if (spoke > 3) quiet++;
          if (quiet > 14) stop(); // about a second and a half of silence after the words
        }, 100);
      } catch (e) { /* no level meter: the tap or the twelve seconds end it */ }
    }).catch(function () {
      box.hint.textContent = "Le micro n'est pas disponible : écrivez votre demande.";
      box.input.focus();
    });
  }

  function start() {
    S = window.IgorSite;
    if (!S || !S.me().talk || root) return;
    root = el("div", "", document.body);
    var sh = root.attachShadow({ mode: "open" });
    el("style", "", sh, CSS);
    var dock = el("div", "dock", sh), fab = el("button", "fab", dock);
    // The pages leave the bar its room (igor-wall reads it), and redraw at once.
    document.documentElement.style.setProperty("--igor-dock", "56px");
    document.body.style.paddingBottom = "calc(56px + env(safe-area-inset-bottom, 0px))";
    window.dispatchEvent(new Event("resize"));
    fab.setAttribute("aria-label", "Parler à Igor");
    el("i", "", fab);
    fab.addEventListener("click", listen);
    box = el("div", "veil", sh);
    var head = el("div", "head", box), eye = el("div", "eye", head);
    el("i", "", eye);
    var text = el("div", "", head);
    box.q = el("div", "q", text);
    box.a = el("div", "a", text);
    box.hint = el("div", "hint", text);
    box.acts = el("div", "acts", text);
    var bars = el("div", "wave", text);
    box.bars = [];
    for (var k = 0; k < 9; k++) box.bars.push(el("i", "", bars));
    box.left = el("div", "left", box);
    box.scene = el("div", "scene", box);
    var foot = el("form", "foot", box);
    box.input = el("input", "", foot);
    box.input.placeholder = "Écrire à Igor…";
    box.input.setAttribute("enterkeyhint", "send");
    var again = el("button", "b", foot, "Parler"), shut = el("button", "b x", foot, "Fermer");
    again.type = shut.type = "button";
    foot.addEventListener("submit", function (e) { e.preventDefault(); var v = box.input.value; box.input.value = ""; ask(v); });
    box.input.addEventListener("input", hold);
    again.addEventListener("click", listen);
    shut.addEventListener("click", close);
    eye.addEventListener("click", function () {
      if (state === "listening" && recorder && recorder.state !== "inactive") recorder.stop();
      else if (state === "answer") listen();
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state !== "closed") close(); });
    if (/[?&]ecoute=1\b/.test(window.location.search)) listen();
  }
  window.IgorVoice = { start: start, listen: function () { if (root) listen(); }, ask: function (t) { if (root) ask(t); } };
})();
