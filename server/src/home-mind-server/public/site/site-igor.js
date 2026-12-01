// Talking to Igor on the site, and the screen that answers.
//
// The eye in the corner opens it (or ?ecoute=1 in the address, for a button
// on a head unit or a phone's shortcut). Igor listens, answers aloud, and the
// screen shows the cards he picked among those of the visitor's dashboards:
// the very same cards, never a drawing of his own. Without a microphone, or
// without speech services on the server, the question is typed.
(function () {
  "use strict";
  var S, root, box, state = "closed", audio = null, recorder = null, stream = null, closeTimer = null, stopWatch = null, cards = [];

  var CSS = [
    ":host { all: initial; font-family: var(--igor-font, var(--primary-font-family, sans-serif)); color: var(--primary-text-color, #ece7de); --red: var(--igor-signal, #e5323b); }",
    ".fab { position: fixed; right: 18px; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); width: 58px; height: 58px; border-radius: 50%; border: 6px solid var(--red); background: var(--primary-background-color, #131211); display: grid; place-items: center; cursor: pointer; z-index: 40; padding: 0; box-sizing: border-box; box-shadow: 0 8px 26px rgba(0,0,0,.5); }",
    ".fab i, .eye i { width: 28%; height: 28%; border-radius: 50%; background: var(--red); display: block; }",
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
    "@media (max-width: 700px) { .scene { grid-template-columns: 1fr !important; } .veil { padding: 3vh 5vw; } }"
  ].join("\n");

  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function post(path, body, type) {
    return fetch(S.api + path, { method: "POST", credentials: "same-origin", headers: Object.assign({ "X-Igor-Site": "1" }, type ? { "Content-Type": type } : {}), body: body });
  }
  function set(next, center) {
    state = next;
    box.className = "veil on " + next + (center ? " center" : "");
  }
  function clearScene() {
    if (stopWatch) { stopWatch(); stopWatch = null; }
    cards = [];
    box.scene.replaceChildren();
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
  function later(ms) { clearTimeout(closeTimer); closeTimer = setTimeout(close, ms); }

  function show(answer) {
    set("answer");
    box.a.textContent = answer.answer || "…";
    box.hint.textContent = "";
    (answer.actions || []).forEach(function (act) { el("span", "", box.acts, act.label); });
    var scene = answer.scene || [];
    box.scene.style.gridTemplateColumns = "repeat(" + Math.min(scene.length, 3) + ", minmax(0, 1fr))";
    var hass = S.hass();
    scene.forEach(function (cfg) {
      var card = S.createCard(cfg);
      card.hass = hass;
      el("div", "", box.scene).appendChild(card);
      cards.push(card);
    });
    stopWatch = S.onHass(function (h) { cards.forEach(function (c) { c.hass = h; }); });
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
    clearTimeout(closeTimer);
    stopSound();
    clearScene();
    box.q.textContent = "« " + text + " »";
    box.a.textContent = "";
    box.hint.textContent = "Igor réfléchit…";
    set("thinking", true);
    post("/igor/ask", JSON.stringify({ text: text }), "application/json").then(function (r) {
      if (r.status === 403) throw new Error("Votre rôle ne permet pas de parler à Igor.");
      if (!r.ok) throw new Error("Igor ne répond pas pour l'instant.");
      return r.json();
    }).then(show).catch(function (e) {
      set("answer");
      box.a.textContent = e.message || "Igor ne répond pas pour l'instant.";
      later(8000);
    });
  }

  // Listening: until a silence follows the words, or twelve seconds, or a tap.
  function listen() {
    clearTimeout(closeTimer);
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
    var fab = el("button", "fab", sh);
    fab.setAttribute("aria-label", "Parler à Igor");
    el("i", "", fab);
    fab.addEventListener("click", listen);
    box = el("div", "veil", sh);
    var head = el("div", "head", box), eye = el("div", "eye", head);
    el("i", "", eye);
    var words = el("div", "", head);
    box.q = el("div", "q", words);
    box.a = el("div", "a", words);
    box.hint = el("div", "hint", words);
    box.acts = el("div", "acts", words);
    box.scene = el("div", "scene", box);
    var foot = el("form", "foot", box);
    box.input = el("input", "", foot);
    box.input.placeholder = "Écrire à Igor…";
    box.input.setAttribute("enterkeyhint", "send");
    var again = el("button", "b", foot, "Parler"), shut = el("button", "b x", foot, "Fermer");
    again.type = shut.type = "button";
    foot.addEventListener("submit", function (e) { e.preventDefault(); var v = box.input.value; box.input.value = ""; ask(v); });
    box.input.addEventListener("input", function () { clearTimeout(closeTimer); });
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
