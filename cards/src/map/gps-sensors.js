  // ----- The phone's motion sensors, with its GPS -----
  // Igor Explorer open: beside the GPS, the accelerometer, the gyroscope and
  // the compass (read by the page itself). They tell how you move: still, on
  // foot (the steps counted), in a vehicle; which way the phone looks. Still:
  // the GPS's wandering is not followed. On foot and slow: the arrow faces
  // where the phone looks. On foot without GPS (a station, a covered street):
  // the dot goes on with the steps, 30 s at most. All of it given to Home
  // Assistant with the position. iPhone: allowed at the first touch.
  var SENS_STEP_M = 0.72;
  Object.assign(IgorGpsCard.prototype, {
    sensorsStart() {
      if (this.sensOn || !this.phoneGps()) return;
      this.sensOn = true;
      var S = this.sens = { acc: [], yaw: [], steps: 0, stepAt: 0, lastPeak: 0, hd: null, hdAt: 0, still: 0, motionAt: 0, activity: null, cadence: 0, base: 9.81, above: false };
      this.sensMotion = (e) => {
        var a = e.accelerationIncludingGravity;
        if (!a || a.x == null) return;
        var now = performance.now(), m = Math.hypot(a.x, a.y, a.z);
        S.motionAt = now;
        S.base += (m - S.base) * 0.02;               // gravity, slowly
        // The turn felt (the gyroscope), around the vertical whatever way the
        // phone is held in its support: its rotation projected on gravity.
        S.g = S.g ? [S.g[0] + (a.x - S.g[0]) * 0.05, S.g[1] + (a.y - S.g[1]) * 0.05, S.g[2] + (a.z - S.g[2]) * 0.05] : [a.x, a.y, a.z];
        var rr = e.rotationRate;
        if (rr && rr.alpha != null) {
          var gn = Math.hypot(S.g[0], S.g[1], S.g[2]) || 1;
          var yaw = ((rr.beta || 0) * S.g[0] + (rr.gamma || 0) * S.g[1] + (rr.alpha || 0) * S.g[2]) / gn;   // °/s, left positive
          if (S.activity === "immobile") S.bias = S.bias == null ? yaw : S.bias + (yaw - S.bias) * 0.02;
          var dt = Math.min(0.2, Math.max(0.005, (e.interval > 1 ? e.interval / 1000 : e.interval) || (S.lastM ? (now - S.lastM) / 1000 : 0.02)));
          var dh = -(yaw - (S.bias || 0)) * dt;
          if (Math.abs(yaw - (S.bias || 0)) < 0.6) dh = 0;   // the noise of a straight road
          S.yaw.push([now, dh]); S.gyroAt = now; S.sinceFix = (S.sinceFix || 0) + dh;
          while (S.yaw.length && now - S.yaw[0][0] > 30000) S.yaw.shift();
          this.sensGyroHeading(dh);
        }
        S.lastM = now;
        var d = m - S.base;
        S.acc.push([now, d]);
        while (S.acc.length && now - S.acc[0][0] > 2500) S.acc.shift();
        // A step: the bump above 1.3 m/s², a quarter of a second at least apart.
        if (!S.above && d > 1.3 && now - S.lastPeak > 260) {
          S.above = true;
          if (S.lastPeak && now - S.lastPeak < 1500) { S.steps++; S.stepAt = now; S.cadence = 1000 / (now - S.lastPeak); this.sensStep(); }
          S.lastPeak = now;
        } else if (S.above && d < 0.4) S.above = false;
        if (!S.judgedAt || now - S.judgedAt > 1000) { S.judgedAt = now; this.sensJudge(); }
      };
      this.sensOrient = (e) => {
        var hd = null;
        if (e.webkitCompassHeading != null) hd = e.webkitCompassHeading;
        else if (e.alpha != null && (e.absolute || e.type === "deviceorientationabsolute")) hd = arLook(e.alpha, e.beta || 0, e.gamma || 0).heading;
        if (hd == null || isNaN(hd)) return;
        var sc = window.screen && window.screen.orientation && window.screen.orientation.angle;
        if (e.webkitCompassHeading != null && sc) hd = (hd + sc) % 360;
        S.hd = S.hd == null ? hd : (S.hd + (((hd - S.hd + 540) % 360) - 180) * 0.2 + 360) % 360;
        S.hdAt = performance.now();
      };
      var go = () => {
        window.removeEventListener("devicemotion", this.sensMotion);
        window.removeEventListener("deviceorientationabsolute", this.sensOrient);
        window.removeEventListener("deviceorientation", this.sensOrient);
        window.addEventListener("devicemotion", this.sensMotion);
        window.addEventListener("ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation", this.sensOrient);
      };
      var M = window.DeviceMotionEvent, O = window.DeviceOrientationEvent;
      if ((M && typeof M.requestPermission === "function") || (O && typeof O.requestPermission === "function")) {
        // Asked at the first touch (a browser that asks wants a gesture).
        var ask = () => {
          this.removeEventListener("pointerdown", ask, true);
          Promise.all([M && M.requestPermission ? M.requestPermission().catch(() => "denied") : "granted", O && O.requestPermission ? O.requestPermission().catch(() => "denied") : "granted"]).then(go, go);
        };
        this.addEventListener("pointerdown", ask, true);
        go();  // some browsers give them without asking anyway
      } else go();
    },
    sensorsStop() {
      if (!this.sensOn) return;
      this.sensOn = false;
      window.removeEventListener("devicemotion", this.sensMotion);
      window.removeEventListener("deviceorientationabsolute", this.sensOrient);
      window.removeEventListener("deviceorientation", this.sensOrient);
    },
    // Still, on foot, or in a vehicle: the shaking of the last 2.5 s, the
    // steps, and the GPS's speed.
    sensJudge() {
      var S = this.sens, now = performance.now();
      if (!S || !S.acc.length) return;
      var n = S.acc.length, mean = S.acc.reduce((t, x) => t + x[1], 0) / n;
      var v = S.acc.reduce((t, x) => t + (x[1] - mean) * (x[1] - mean), 0) / n;
      var gps = this.fix && this.fix.gpsSpeed || 0, walking = now - S.stepAt < 2500 && S.cadence > 1.2 && S.cadence < 3.2;
      var act = gps > 4.5 || (!walking && v > 0.04 && gps > 2) ? "vehicule" : walking ? "pied" : v < 0.015 ? "immobile" : S.activity === "vehicule" && v < 0.6 ? "vehicule" : "immobile";
      if (act === "immobile") { if (!S.stillSince) S.stillSince = now; } else S.stillSince = 0;
      S.activity = act;
    },
    // The degrees turned in the last `ms` (signed, right positive); null
    // without a gyroscope.
    sensTurn(ms) {
      var S = this.sens, now = performance.now();
      if (!S || !S.gyroAt || now - S.gyroAt > 2000) return null;
      var t = 0; for (var i = S.yaw.length - 1; i >= 0 && now - S.yaw[i][0] <= ms; i--) t += S.yaw[i][1];
      return t;
    },
    // On the head unit's support (display_only), rolling: the arrow turns
    // with the car in the bend itself, the GPS then only corrects it.
    sensGyroHeading(dh) {
      if (!dh || !this.config.display_only || this.heading == null) return;
      var S = this.sens, v = this.speedMps ? this.speedMps() : 0;
      if (!(S.activity === "vehicule" || v > 3) || !S.sign) return;
      dh *= S.sign;
      this.heading = (this.heading + dh + 360) % 360;
      if (this.hstate && this.hstate.heading != null) this.hstate.heading = (this.hstate.heading + dh + 360) % 360;
    },
    // Which way the phone's gyroscope counts (phones differ): learnt from the
    // bends the GPS saw too (fast, its course turned 15° or more between two
    // fixes); known after three that agree. Until then the arrow is not
    // turned by it.
    sensLearn(course, gpsSpeed) {
      var S = this.sens;
      if (!S) return;
      var felt = S.sinceFix || 0; S.sinceFix = 0;
      var prev = S.lastCourse; S.lastCourse = isFinite(course) && gpsSpeed > 6 ? course : null;
      if (prev == null || S.lastCourse == null) return;
      var seen = ((S.lastCourse - prev + 540) % 360) - 180;
      if (Math.abs(seen) < 15 || Math.abs(felt) < 8) return;
      S.signVotes = (S.signVotes || 0) + ((seen > 0) === (felt > 0) ? 1 : -1);
      if (S.signVotes >= 3) S.sign = 1; else if (S.signVotes <= -3) S.sign = -1;
    },
    sensStill() { var S = this.sens; return !!(S && S.activity === "immobile" && S.stillSince && performance.now() - S.stillSince > 4000 && performance.now() - S.motionAt < 2000); },
    sensCompass() { var S = this.sens; return S && S.hd != null && performance.now() - S.hdAt < 2000 ? S.hd : null; },
    // A step without GPS for a while: the dot goes on, the way the phone looks.
    sensStep() {
      var S = this.sens, hd = this.sensCompass();
      if (!S || this.config.display_only || S.activity !== "pied" || hd == null || !this.fix || !this.localAt) return;
      var quiet = performance.now() - this.localAt;
      if (quiet < 3000 || quiet > 33000) return;
      var p = this.fix.point, r = hd * Math.PI / 180, k = SENS_STEP_M / 111320;
      var q = [p[0] + Math.sin(r) * k / Math.cos(p[1] * Math.PI / 180), p[1] + Math.cos(r) * k];
      this.sensDR = true;
      try { this.onFix(q, hd, 1.3, new Date().toISOString()); } finally { this.sensDR = false; }
    },
    sensReport() {
      var S = this.sens;
      if (!S) return {};
      return { activity: S.activity || null, steps: S.steps, compass: this.sensCompass() != null ? Math.round(this.sensCompass()) : null };
    }
  });
